// Opritor Digital - "placa virtuala" pentru testele de conformitate.
//
// Ruleaza nucleul real al firmware-ului (PositionController + Protocol + Config +
// License) peste simulatorul fizic din teste (SimMachine: motor + curea, senzor home
// la capatul dinspre panza, limita la capatul opus, E-STOP, CONFIRM, interlock, DIAG)
// cu ceas virtual de 1 ms. Citeste de pe stdin cate o linie JSON si scrie pe stdout
// fiecare mesaj trimis de placa (o linie JSON per mesaj), exact ca pe WebSocket.
//
// Linii de intrare:
//   {"t":"...", ...}                     comanda din PROTOCOL.md (client WebSocket)
//   {"_boot":{"token":"..","pro":false,"cfg":{..},"startReal":220}}  (optional, prima linie)
//   {"_advance":500}                     avanseaza timpul cu 500 ms
//   {"_wait":{"state":"idle","timeout":60000}}   avanseaza pana la starea data, in repaus
//   {"_input":{"estop":true,"confirm":false,"interlock":false,"driverFault":false}}
//   {"_disconnect":true}                 clientul se deconecteaza si se reconecteaza (sesiune noua)
//   {"_trace":true}                      porneste urmarirea pozitiei min/max (raportata in _snapshot)
//   {"_snapshot":true}                   stare interna -> {"t":"_snapshot",...}
// Raspunsurile la directive au "t" care incepe cu "_".
//
// Ca pe placa (main.cpp): status la schimbare si la 100 ms, iar status/event/log
// ajung doar la clientii autentificati.
#include <ArduinoJson.h>

#include <cmath>
#include <cstdio>
#include <iostream>
#include <string>
#include <vector>

#include "License.h"
#include "Protocol.h"
#include "SimMachine.h"

using namespace opritor;

namespace {

void out(const std::string& s) {
  std::fwrite(s.data(), 1, s.size(), stdout);
  std::fputc('\n', stdout);
}

struct HostServices : IDeviceServices {
  bool pro = false;
  std::string labelToken;
  Protocol* proto = nullptr;
  License lic;
  std::vector<std::string>* safety = nullptr;
  std::string chipId() const override { return "HOST0001"; }
  std::string fwVersion() const override { return "1.0.0-host"; }
  std::string hwVersion() const override { return "HOST"; }
  bool isPro() const override { return pro; }
  bool activateLicense(const std::string& key) override {
    if (!lic.verify(chipId(), key)) return false;
    pro = true;
    return true;
  }
  void saveConfig(const Config& cfg) override {
    // ca in main.cpp: tokenul = apPass daca e setata, altfel parola de pe eticheta
    if (proto && !labelToken.empty()) proto->setAuthToken(cfg.apPass.empty() ? labelToken : cfg.apPass);
    if (safety)
      safety->push_back(std::string("config salvata (requireConfirm=") + (cfg.requireConfirm ? "1" : "0") + ")");
  }
  std::vector<std::string> safetyLog() const override { return safety ? *safety : std::vector<std::string>{}; }
};

// Ca DeviceListener din main.cpp: protocol + jurnal de siguranta
struct HostListener : IControllerListener {
  Protocol* proto = nullptr;
  std::vector<std::string> safety;
  void onEvent(const ControllerEvent& e) override {
    proto->onEvent(e);
    if (e.type != EventType::Arrived && e.type != EventType::Homed && e.type != EventType::ConfirmPressed)
      safety.push_back(std::string("event ") + to_cstr(e.type) + " " + (e.detail ? e.detail : ""));
  }
  void onLog(LogLevel lvl, const char* msg) override {
    proto->onLog(lvl, msg);
    if (lvl == LogLevel::Error) safety.push_back(msg);
  }
  void onStateChanged(State from, State to) override {
    proto->onStateChanged(from, to);
    if (from == State::EStop || from == State::Fault) safety.push_back(std::string("reset din ") + to_cstr(from));
  }
};

class Host {
 public:
  sim::SimMachine m;
  HostServices svc;
  HostListener listener;
  Protocol proto{m.ctl, m.cfg, svc};
  Session session;
  uint32_t lastStatus = 0;
  bool booted = false;

  void boot(JsonObjectConst o) {
    // geometria reala (implicitele hardware rev. A), nu cea simplificata din teste
    m.cfg = Config{};
    if (!o["cfg"].isNull()) m.cfg.apply(o["cfg"].as<JsonObjectConst>());
    m.trueStepsPerMm = m.cfg.stepsPerMm;
    m.backlashMm = 0.0;
    m.homeAtMm = m.cfg.homeOffset;      // senzorul home: fata opritorului la homeOffset
    m.limitAtMm = m.cfg.maxPos + 15.0;  // limita hardware la capatul opus
    m.faceMm = o["startReal"].is<double>() ? o["startReal"].as<double>() : m.cfg.homeOffset + 90.0;
    svc.pro = o["pro"] | false;
    svc.labelToken = o["token"].is<const char*>() ? o["token"].as<const char*>() : "";
    svc.proto = &proto;
    svc.safety = &listener.safety;
    listener.proto = &proto;
    m.ctl.setListener(&listener);
    proto.setAuthToken(svc.labelToken);
    proto.setBroadcast([this](const std::string& s) {
      if (authed()) out(s);
    });
    m.boot(0.0f);
    booted = true;
  }

  bool authed() const { return !proto.authRequired() || session.authed; }

  double traceMin = 1e9, traceMax = -1e9;

  void tick() {
    m.tick(1);
    const double p = m.ctl.positionMm();
    if (p < traceMin) traceMin = p;
    if (p > traceMax) traceMax = p;
    if (proto.takeStatusDirty() || m.ms - lastStatus >= 100) {
      lastStatus = m.ms;
      if (authed()) out(proto.buildStatus());
    }
  }

  bool settled(const char* state) const {
    return std::string(to_cstr(m.ctl.state())) == state && !m.stepper.isRunning();
  }

  void line(const std::string& text) {
    JsonDocument d;
    if (deserializeJson(d, text) || !d.is<JsonObject>()) {
      if (!booted) boot(JsonObjectConst());
      proto.handle(text, out, &session);
      return;
    }
    JsonObjectConst o = d.as<JsonObjectConst>();
    if (!o["_boot"].isNull()) {
      if (!booted) boot(o["_boot"].as<JsonObjectConst>());
      return;
    }
    if (!booted) boot(JsonObjectConst());
    if (!o["_advance"].isNull()) {
      const long n = o["_advance"].as<long>();
      for (long i = 0; i < n; ++i) tick();
      return;
    }
    if (!o["_wait"].isNull()) {
      JsonObjectConst w = o["_wait"];
      const std::string st = w["state"] | "idle";
      const long timeout = w["timeout"] | 60000L;
      long i = 0;
      for (; i < timeout && !settled(st.c_str()); ++i) tick();
      JsonDocument r;
      r["t"] = "_wait";
      r["ok"] = settled(st.c_str());
      r["state"] = to_cstr(m.ctl.state());
      std::string s;
      serializeJson(r, s);
      out(s);
      return;
    }
    if (!o["_input"].isNull()) {
      JsonObjectConst in = o["_input"];
      if (in["estop"].is<bool>()) m.estopBtn = in["estop"];
      if (in["confirm"].is<bool>()) m.confirmBtn = in["confirm"];
      if (in["interlock"].is<bool>()) m.sawOn = in["interlock"];
      if (in["driverFault"].is<bool>()) m.diag = in["driverFault"];
      return;
    }
    if (!o["_trace"].isNull()) {  // urmarirea pozitiei minime/maxime de acum inainte
      traceMin = traceMax = m.ctl.positionMm();
      return;
    }
    if (!o["_disconnect"].isNull()) {
      m.ctl.clientDisconnected();
      session = Session{};
      return;
    }
    if (!o["_snapshot"].isNull()) {
      JsonDocument r;
      r["t"] = "_snapshot";
      r["state"] = to_cstr(m.ctl.state());
      r["homed"] = m.ctl.homed();
      r["pos"] = m.ctl.positionMm();
      if (m.ctl.hasTarget())
        r["target"] = m.ctl.targetMm();
      else
        r["target"] = nullptr;
      r["confirmRequired"] = m.ctl.confirmRequired();
      r["stepsPerMm"] = m.cfg.stepsPerMm;
      r["homeOffset"] = m.cfg.homeOffset;
      r["real"] = m.faceMm;
      r["min"] = traceMin;
      r["max"] = traceMax;
      std::string s;
      serializeJson(r, s);
      out(s);
      return;
    }
    proto.handle(text, out, &session);
  }
};

}  // namespace

int main() {
  std::ios::sync_with_stdio(false);
  Host host;
  std::string l;
  while (std::getline(std::cin, l)) {
    if (l.empty()) continue;
    host.line(l);
    std::fflush(stdout);
  }
  return 0;
}

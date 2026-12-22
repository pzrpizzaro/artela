// Transporturi multiple: incadrare pe linii (RS485) si mai multi clienti (ClientHub).
#include <ArduinoJson.h>

#include <map>
#include <string>
#include <vector>

#include "ClientHub.h"
#include "LineFramer.h"
#include "Protocol.h"
#include "SimMachine.h"
#include "doctest.h"

using namespace opritor;
using sim::SimMachine;

namespace {

std::vector<std::string> feedAll(LineFramer& f, const std::string& bytes, std::vector<LineFramer::Result>* res = nullptr) {
  std::vector<std::string> out;
  for (char ch : bytes) {
    const auto r = f.feed(static_cast<uint8_t>(ch));
    if (r == LineFramer::Result::Line) out.push_back(f.line());
    if (r != LineFramer::Result::None && res) res->push_back(r);
  }
  return out;
}

struct Svc : IDeviceServices {
  std::string chipId() const override { return "A1B2C3D4E5F6"; }
  std::string fwVersion() const override { return "1.1.0"; }
  std::string hwVersion() const override { return "A"; }
  bool isPro() const override { return false; }
  bool activateLicense(const std::string&) override { return false; }
  void saveConfig(const Config&) override {}
};

constexpr uint32_t kWs = 1;
constexpr uint32_t kRs = 0x80000001u;  // id-ul canalului RS485 (ca pe placa)
const ChannelOptions kWsOpt{100, 0};
const ChannelOptions kRsOpt{100, 1000};  // ca pe placa: 10 Hz, legatura pierduta > 1 s

struct Hub {
  SimMachine m;
  Svc svc;
  Protocol proto{m.ctl, m.cfg, svc};
  ClientHub hub{proto, m.ctl};
  std::map<uint32_t, std::vector<std::string>> rx;
  Hub() {
    m.ctl.setListener(&proto);
    proto.setBroadcast([this](const std::string& s) { hub.broadcast(s); });
    proto.setAuthToken("parola1234");
    hub.setSender([this](uint32_t id, const std::string& s) { rx[id].push_back(s); });
    m.boot();
    m.cfg.requireConfirm = false;
  }
  void ws(const std::string& j) { hub.receive(kWs, j, m.ms); }
  void rs(const std::string& bytes) {
    hub.receiveBytes(kRs, reinterpret_cast<const uint8_t*>(bytes.data()), bytes.size(), kRsOpt, m.ms);
  }
  // avanseaza timpul cu ClientHub::tick la fiecare ms (ca motionTask)
  void run(int msCount) {
    for (int i = 0; i < msCount; ++i) {
      m.tick(1);
      hub.tick(m.ms);
    }
  }
  JsonDocument lastOf(uint32_t id, const char* t) {
    auto& v = rx[id];
    for (auto it = v.rbegin(); it != v.rend(); ++it) {
      JsonDocument d;
      deserializeJson(d, *it);
      if (d["t"] == t) return d;
    }
    return JsonDocument();
  }
  int countOf(uint32_t id, const char* t) {
    int n = 0;
    for (auto& s : rx[id]) {
      JsonDocument d;
      deserializeJson(d, s);
      if (d["t"] == t) ++n;
    }
    return n;
  }
};

}  // namespace

TEST_CASE("LineFramer: linii partiale, CRLF, linii goale") {
  LineFramer f;
  auto a = feedAll(f, R"({"t":"pi)");
  CHECK(a.empty());
  a = feedAll(f, "ng\"}\r\n\n\r\n{\"t\":\"x\"}\n");
  REQUIRE(a.size() == 2);
  CHECK(a[0] == R"({"t":"ping"})");
  CHECK(a[1] == R"({"t":"x"})");
}

TEST_CASE("LineFramer: linie > 512 octeti respinsa, apoi revine") {
  LineFramer f;
  std::vector<LineFramer::Result> res;
  std::string big = "{\"t\":\"" + std::string(LineFramer::kMaxLine + 10, 'a') + "\"}\n";
  auto a = feedAll(f, big + "{\"t\":\"ping\"}\n", &res);
  REQUIRE(res.size() == 2);
  CHECK(res[0] == LineFramer::Result::Oversize);
  CHECK(res[1] == LineFramer::Result::Line);
  REQUIRE(a.size() == 1);
  CHECK(a[0] == R"({"t":"ping"})");
  // exact kMaxLine octeti este acceptat
  std::string edge(LineFramer::kMaxLine, 'b');
  a = feedAll(f, edge + "\n");
  REQUIRE(a.size() == 1);
  CHECK(a[0].size() == LineFramer::kMaxLine);
}

TEST_CASE("LineFramer: zgomot binar => Garbage, fara a strica linia urmatoare") {
  LineFramer f;
  std::vector<LineFramer::Result> res;
  std::string junk("\x00\x01\xff\x7f{\x1b", 6);
  auto a = feedAll(f, junk + "\n{\"t\":\"ping\"}\n", &res);
  REQUIRE(res.size() == 2);
  CHECK(res[0] == LineFramer::Result::Garbage);
  REQUIRE(a.size() == 1);
  CHECK(a[0] == R"({"t":"ping"})");
}

TEST_CASE("ClientHub RS485: autentificare, BAD_REQUEST la linie lunga/binara, status 10 Hz") {
  Hub h;
  h.rs(R"({"t":"home","id":1})" "\n");
  CHECK((h.lastOf(kRs, "ack")["err"] == "AUTH"));
  h.run(1000);
  CHECK(h.countOf(kRs, "status") == 0);  // neautentificat: fara status
  h.rs(R"({"t":"hello","id":2,"token":"parola1234"})" "\r\n");
  CHECK((h.lastOf(kRs, "ack")["ok"] == true));
  CHECK((h.lastOf(kRs, "info")["proto"] == 1));
  CHECK(h.hub.authed(kRs));
  h.rx.clear();
  std::string big(LineFramer::kMaxLine + 1, 'x');
  h.rs(big + "\n");
  JsonDocument a = h.lastOf(kRs, "ack");
  CHECK((a["err"] == "BAD_REQUEST"));
  CHECK(a["id"].isNull());
  h.rs(std::string("\x00\x02\xfe\n", 4));
  CHECK((h.lastOf(kRs, "ack")["err"] == "BAD_REQUEST"));
  h.rx.clear();
  for (int i = 0; i < 10; ++i) {
    h.rs(R"({"t":"ping"})" "\n");  // keep-alive fara id: fara raspuns
    h.run(100);
  }
  // 1 s la 10 Hz => ~10 status (plus cele imediate dupa comenzi)
  const int n = h.countOf(kRs, "status");
  CHECK(n >= 10);
  CHECK(n <= 22);
  CHECK(h.countOf(kRs, "ack") == 0);
}

TEST_CASE("ClientHub RS485: nicio linie valida > 1 s => deconectat, trebuie hello din nou") {
  Hub h;
  h.rs(R"({"t":"hello","id":1,"token":"parola1234"})" "\n");
  REQUIRE(h.hub.authed(kRs));
  h.run(950);
  CHECK(h.hub.connected(kRs));
  h.rs(R"({"t":"ping"})" "\n");
  h.run(950);
  CHECK(h.hub.connected(kRs));  // ping-ul a reimprospatat termenul
  h.rs("garbage-not-json\n");    // cadru invalid: NU reimprospateaza
  h.run(200);
  CHECK_FALSE(h.hub.connected(kRs));
  h.rs(R"({"t":"home","id":3})" "\n");  // reconectat automat, dar neautentificat
  CHECK(h.hub.connected(kRs));
  CHECK((h.lastOf(kRs, "ack")["err"] == "AUTH"));
}

TEST_CASE("ClientHub: doi clienti autentificati primesc ack-urile proprii si status/event") {
  Hub h;
  h.hub.connect(kWs, kWsOpt, h.m.ms);
  h.ws(R"({"t":"hello","id":1,"token":"parola1234"})");
  h.rs(R"({"t":"hello","id":1,"token":"parola1234"})" "\n");
  REQUIRE(h.hub.authed(kWs));
  REQUIRE(h.hub.authed(kRs));
  h.rx.clear();
  h.ws(R"({"t":"home","id":10})");
  CHECK((h.lastOf(kWs, "ack")["id"] == 10));
  CHECK(h.countOf(kRs, "ack") == 0);  // ack-ul merge doar la cel care a trimis
  for (int i = 0; i < 60 && h.m.ctl.state() != State::Idle; ++i) {
    h.rs(R"({"t":"ping"})" "\n");
    h.run(500);
  }
  REQUIRE(h.m.ctl.state() == State::Idle);
  CHECK((h.lastOf(kWs, "event")["ev"] == "homed"));
  CHECK((h.lastOf(kRs, "event")["ev"] == "homed"));  // evenimentele: tuturor
  CHECK((h.lastOf(kRs, "status")["homed"] == true));
  h.rx.clear();
  h.rs(R"({"t":"move","id":20,"pos":400})" "\n");
  CHECK((h.lastOf(kRs, "ack")["ok"] == true));
  CHECK((h.lastOf(kRs, "ack")["id"] == 20));
  CHECK(h.countOf(kWs, "ack") == 0);
  h.run(100);
  CHECK(h.countOf(kWs, "status") >= 1);
  CHECK(h.countOf(kRs, "status") >= 1);
}

TEST_CASE("ClientHub: jog-ul continuu e oprit de deconectarea PROPRIULUI client, nu a altuia") {
  Hub h;
  h.hub.connect(kWs, kWsOpt, h.m.ms);
  h.ws(R"({"t":"hello","id":1,"token":"parola1234"})");
  h.rs(R"({"t":"hello","id":1,"token":"parola1234"})" "\n");
  h.ws(R"({"t":"home","id":2})");
  for (int i = 0; i < 60 && h.m.ctl.state() != State::Idle; ++i) {
    h.rs(R"({"t":"ping"})" "\n");
    h.run(500);
  }
  REQUIRE(h.m.ctl.state() == State::Idle);

  // jog pornit de RS485; clientul WebSocket se deconecteaza => jog-ul continua
  h.rs(R"({"t":"jogStart","id":3,"dir":1})" "\n");
  REQUIRE((h.lastOf(kRs, "ack")["ok"] == true));
  h.run(50);
  REQUIRE(h.m.ctl.state() == State::Jogging);
  h.hub.disconnect(kWs);
  h.rs(R"({"t":"ping"})" "\n");
  h.run(100);
  CHECK(h.m.ctl.state() == State::Jogging);
  // clientul RS485 tace (cablu scos): fara ping, watchdog-ul jog (500 ms) opreste oricum,
  // iar dupa 1 s canalul e deconectat
  h.run(1100);
  CHECK_FALSE(h.hub.connected(kRs));
  REQUIRE(h.m.settle());
  CHECK(h.m.ctl.state() == State::Idle);

  // jog pornit de WebSocket, oprit de deconectarea lui (cu ping-uri RS485 care hranesc watchdog-ul)
  h.hub.connect(kWs, kWsOpt, h.m.ms);
  h.ws(R"({"t":"hello","id":5,"token":"parola1234"})");
  h.rs(R"({"t":"hello","id":5,"token":"parola1234"})" "\n");
  h.ws(R"({"t":"jogStart","id":6,"dir":-1})");
  REQUIRE((h.lastOf(kWs, "ack")["ok"] == true));
  h.run(100);
  REQUIRE(h.m.ctl.state() == State::Jogging);
  h.hub.disconnect(kWs);
  CHECK(h.proto.motionOwner() == 0u);
  for (int i = 0; i < 10 && h.m.ctl.state() != State::Idle; ++i) {
    h.rs(R"({"t":"ping"})" "\n");
    h.run(100);
  }
  CHECK(h.m.ctl.state() == State::Idle);  // oprit de deconectare, nu de watchdog
}

TEST_CASE("ClientHub: miscarea in asteptare e anulata de deconectarea celui care a cerut-o") {
  Hub h;
  h.m.cfg.requireConfirm = true;
  h.hub.connect(kWs, kWsOpt, h.m.ms);
  h.ws(R"({"t":"hello","id":1,"token":"parola1234"})");
  h.rs(R"({"t":"hello","id":1,"token":"parola1234"})" "\n");
  h.ws(R"({"t":"home","id":2})");
  for (int i = 0; i < 60 && h.m.ctl.state() != State::Idle; ++i) {
    h.rs(R"({"t":"ping"})" "\n");
    h.run(500);
  }
  REQUIRE(h.m.ctl.state() == State::Idle);
  h.ws(R"({"t":"move","id":3,"pos":600})");
  REQUIRE(h.m.ctl.confirmRequired());
  h.rs(R"({"t":"ping"})" "\n");
  h.run(1000);
  h.rs(R"({"t":"ping"})" "\n");
  h.run(1000);
  CHECK(h.m.ctl.confirmRequired());  // RS485 vorbeste in continuare: nimic nu se schimba
  h.hub.disconnect(kWs);
  CHECK_FALSE(h.m.ctl.confirmRequired());
}

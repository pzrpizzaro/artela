#include <ArduinoJson.h>

#include <string>
#include <vector>

#include "License.h"
#include "Protocol.h"
#include "SimMachine.h"
#include "doctest.h"

using namespace opritor;
using sim::SimMachine;

namespace {

struct FakeServices : IDeviceServices {
  bool pro = false;
  int saves = 0;
  float vin = NAN;
  float vinVolts() const override { return vin; }
  Config saved;
  License lic{"test-secret"};
  std::string chipId() const override { return "A1B2C3D4E5F6"; }
  std::string fwVersion() const override { return "1.0.0"; }
  std::string hwVersion() const override { return "A"; }
  bool isPro() const override { return pro; }
  bool activateLicense(const std::string& key) override {
    if (!lic.verify(chipId(), key)) return false;
    pro = true;
    return true;
  }
  void saveConfig(const Config& c) override {
    ++saves;
    saved = c;
  }
};

struct Fixture {
  SimMachine m;
  FakeServices svc;
  Protocol proto{m.ctl, m.cfg, svc};
  std::vector<std::string> replies;
  std::vector<std::string> bcast;
  Fixture() {
    m.ctl.setListener(&proto);
    proto.setBroadcast([this](const std::string& s) { bcast.push_back(s); });
    m.boot();
  }
  void send(const std::string& json) {
    replies.clear();
    proto.handle(json, [this](const std::string& s) { replies.push_back(s); });
  }
  JsonDocument reply(size_t i = 0) {
    JsonDocument d;
    REQUIRE(i < replies.size());
    REQUIRE(!deserializeJson(d, replies[i]));
    return d;
  }
  JsonDocument ack() {
    for (size_t i = 0; i < replies.size(); ++i) {
      JsonDocument d = reply(i);
      if (d["t"] == "ack") return d;
    }
    FAIL("lipseste ack");
    return JsonDocument();
  }
  JsonDocument find(const std::vector<std::string>& v, const char* t, const char* ev = nullptr) {
    for (auto it = v.rbegin(); it != v.rend(); ++it) {
      JsonDocument d;
      deserializeJson(d, *it);
      if (d["t"] == t && (!ev || d["ev"] == ev)) return d;
    }
    return JsonDocument();
  }
  void okHomed() {
    send(R"({"t":"home","id":1})");
    REQUIRE((ack()["ok"] == true));
    REQUIRE(m.runUntil([&] { return m.ctl.state() != State::Homing; }));
    REQUIRE(m.ctl.homed());
  }
};

}  // namespace

TEST_CASE("protocol: hello => ack + info cu fw, hw, chipId, pro, cfg") {
  Fixture f;
  f.send(R"({"t":"hello","id":7,"app":"opritor-pwa","ver":"1.0"})");
  REQUIRE(f.replies.size() == 2);
  auto a = f.ack();
  CHECK((a["id"] == 7));
  CHECK((a["ok"] == true));
  CHECK_FALSE((a["err"].is<const char*>()));
  auto info = f.reply(1);
  CHECK((info["t"] == "info"));
  CHECK((info["fw"] == "1.0.0"));
  CHECK((info["hw"] == "A"));
  CHECK((info["chipId"] == "A1B2C3D4E5F6"));
  CHECK((info["pro"] == false));
  CHECK((info["cfg"]["stepsPerMm"] == 80));
  CHECK((info["cfg"]["maxSpeed"] == 250));
  CHECK((info["cfg"]["units"] == "mm"));
  CHECK((info["cfg"]["requireConfirm"] == false));  // SimMachine il dezactiveaza
}

TEST_CASE("protocol: status contine toate campurile") {
  Fixture f;
  JsonDocument s;
  REQUIRE(!deserializeJson(s, f.proto.buildStatus()));
  CHECK((s["t"] == "status"));
  CHECK((s["state"] == "needsHoming"));
  CHECK((s["pos"].is<double>()));
  CHECK((s["target"].isNull()));
  CHECK((s["homed"] == false));
  CHECK(s["interlock"].isNull());  // eliminat in v1.1
  CHECK((s["confirmRequired"] == false));
  CHECK_FALSE((s["encPos"].is<double>()));  // doar cu encoder
  CHECK_FALSE(s["vin"].is<double>());
  f.svc.vin = 24.13f;
  f.m.ctl.setTemperature(21.37f);
  REQUIRE(!deserializeJson(s, f.proto.buildStatus()));
  CHECK(s["vin"].as<double>() == doctest::Approx(24.1));
  CHECK(s["temp"].as<double>() == doctest::Approx(21.4));
  f.m.cfg.useEncoder = true;
  REQUIRE(!deserializeJson(s, f.proto.buildStatus()));
  CHECK((s["encPos"].is<double>()));
  CHECK((s["err"].is<double>()));
}

TEST_CASE("protocol: move inainte de homing => NOT_HOMED; dupa => ok + arrived") {
  Fixture f;
  f.send(R"({"t":"move","id":2,"pos":500})");
  auto a = f.ack();
  CHECK((a["ok"] == false));
  CHECK((a["err"] == "NOT_HOMED"));
  CHECK((a["msg"].is<const char*>()));
  f.okHomed();
  CHECK((f.find(f.bcast, "event", "homed")["data"]["pos"] == 0));
  f.send(R"({"t":"move","id":3,"pos":500.25,"speed":100})");
  CHECK((f.ack()["ok"] == true));
  JsonDocument s;
  deserializeJson(s, f.proto.buildStatus());
  CHECK((s["state"] == "moving"));
  CHECK((s["target"].as<double>() == doctest::Approx(500.25)));
  REQUIRE(f.m.settle());
  auto ev = f.find(f.bcast, "event", "arrived");
  CHECK((ev["data"]["pos"].as<double>() == doctest::Approx(500.25)));
  deserializeJson(s, f.proto.buildStatus());
  CHECK((s["pos"].as<double>() == doctest::Approx(500.25)));
  CHECK((s["target"].isNull()));
  CHECK((s["state"] == "idle"));
}

TEST_CASE("protocol: OUT_OF_RANGE, BAD_REQUEST, BUSY") {
  Fixture f;
  f.okHomed();
  f.send(R"({"t":"move","id":4,"pos":2500})");
  CHECK((f.ack()["err"] == "OUT_OF_RANGE"));
  f.send(R"({"t":"move","id":5})");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
  f.send(R"({"t":"move","id":6,"pos":"100"})");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
  f.send(R"({"t":"zbor","id":8})");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
  f.send(R"({"id":9})");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
  f.send("{nu e json");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
  CHECK((f.ack()["id"].isNull()));
  f.send(R"({"t":"move","id":10,"pos":1500})");
  f.m.tick(100);
  f.send(R"({"t":"home","id":11})");
  CHECK((f.ack()["err"] == "BUSY"));
  f.send(R"({"t":"setConfig","id":12,"cfg":{"maxSpeed":100}})");
  CHECK((f.ack()["err"] == "BUSY"));
}

TEST_CASE("protocol: jog, jogStart/jogStop, ping, stop") {
  Fixture f;
  f.okHomed();
  f.send(R"({"t":"jog","id":20,"dist":12.5})");
  CHECK((f.ack()["ok"] == true));
  REQUIRE(f.m.settle());
  CHECK(f.m.ctl.positionMm() == doctest::Approx(12.5));
  f.send(R"({"t":"jog","id":21})");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
  f.send(R"({"t":"jogStart","id":22,"dir":1,"speed":30})");
  CHECK((f.ack()["ok"] == true));
  for (int i = 0; i < 5; ++i) {
    f.m.tick(200);
    f.send(R"({"t":"ping"})");
    CHECK(f.replies.empty());  // ping fara id: fara raspuns
  }
  CHECK(f.m.ctl.state() == State::Jogging);
  f.send(R"({"t":"jogStop","id":23,"dir":1})");
  CHECK((f.ack()["ok"] == true));
  REQUIRE(f.m.settle());
  CHECK(f.m.ctl.state() == State::Idle);
  f.send(R"({"t":"jogStart","id":24,"dir":0})");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
  f.send(R"({"t":"ping","id":25})");
  CHECK((f.ack()["ok"] == true));
  f.send(R"({"t":"move","id":26,"pos":1000})");
  f.m.tick(100);
  f.send(R"({"t":"stop","id":27})");
  CHECK((f.ack()["ok"] == true));
  REQUIRE(f.m.settle());
  CHECK(f.m.ctl.positionMm() < 1000);
}

TEST_CASE("protocol: estop software, estopReset, event estop") {
  Fixture f;
  f.okHomed();
  f.send(R"({"t":"estop","id":30})");
  CHECK((f.ack()["ok"] == true));
  auto ev = f.find(f.bcast, "event", "estop");
  CHECK((ev["data"]["src"] == "sw"));
  f.send(R"({"t":"move","id":31,"pos":100})");
  CHECK((f.ack()["err"] == "ESTOP"));
  JsonDocument s;
  deserializeJson(s, f.proto.buildStatus());
  CHECK((s["state"] == "estop"));
  f.send(R"({"t":"estopReset","id":32})");
  CHECK((f.ack()["ok"] == true));
  deserializeJson(s, f.proto.buildStatus());
  CHECK((s["state"] == "idle"));  // E-STOP in repaus: referinta pastrata
  f.m.estopBtn = true;
  f.m.tick(1);
  f.send(R"({"t":"estopReset","id":33})");
  CHECK((f.ack()["err"] == "ESTOP"));
  CHECK((f.find(f.bcast, "event", "estop")["data"]["src"] == "hw"));
}

TEST_CASE("protocol: confirmare (requireConfirm) + event confirmPressed") {
  Fixture f;
  f.okHomed();
  f.send(R"({"t":"setConfig","id":40,"cfg":{"requireConfirm":true}})");
  CHECK((f.ack()["ok"] == true));
  f.send(R"({"t":"move","id":41,"pos":300})");
  auto a = f.ack();
  CHECK((a["ok"] == true));
  CHECK((a["msg"].is<const char*>()));
  JsonDocument s;
  deserializeJson(s, f.proto.buildStatus());
  CHECK((s["confirmRequired"] == true));
  CHECK((s["target"].as<double>() == doctest::Approx(300)));
  f.m.confirmBtn = true;
  f.m.tick(1);
  f.m.confirmBtn = false;
  CHECK((f.find(f.bcast, "event", "confirmPressed")["data"]["pending"] == true));
  REQUIRE(f.m.settle());
  f.send(R"({"t":"move","id":42,"pos":100})");
  f.send(R"({"t":"confirm","id":43})");
  CHECK((f.ack()["ok"] == true));
  REQUIRE(f.m.settle());
  CHECK(f.m.ctl.positionMm() == doctest::Approx(100));
  f.send(R"({"t":"confirm","id":44})");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
}

TEST_CASE("protocol: fara interlock (v1.1) - cheia veche e ignorata, status fara camp") {
  // Opritorul nu citeste si nu comanda fierastraul: panza se porneste manual.
  Fixture f;
  f.okHomed();
  f.send(R"({"t":"setConfig","id":50,"cfg":{"interlockEnabled":true}})");
  CHECK((f.ack()["ok"] == true));  // cheie necunoscuta => ignorata
  f.send(R"({"t":"getConfig","id":52})");
  CHECK(f.ack()["cfg"]["interlockEnabled"].isNull());
  f.send(R"({"t":"move","id":51,"pos":300})");
  CHECK((f.ack()["ok"] == true));
  JsonDocument s;
  deserializeJson(s, f.proto.buildStatus());
  CHECK(s["interlock"].isNull());
}

TEST_CASE("protocol: getConfig / setConfig (clamp, persistare, NOT_PRO)") {
  Fixture f;
  f.send(R"({"t":"getConfig","id":60})");
  CHECK((f.ack()["ok"] == true));
  CHECK((f.ack()["cfg"]["maxSpeed"] == 250));
  CHECK((f.ack()["id"] == 60));
  CHECK((f.reply(1)["t"] == "info"));
  f.send(R"({"t":"setConfig","id":61,"cfg":{"maxSpeed":9999,"backlash":0.08}})");
  CHECK((f.ack()["ok"] == true));
  CHECK((f.reply(1)["cfg"]["maxSpeed"] == 350));
  CHECK((f.reply(1)["cfg"]["backlash"].as<double>() == doctest::Approx(0.08)));
  CHECK(f.svc.saves == 1);
  CHECK(f.svc.saved.maxSpeed == 350);
  f.send(R"({"t":"setConfig","id":62,"cfg":{"useEncoder":true}})");
  CHECK((f.ack()["err"] == "NOT_PRO"));
  CHECK_FALSE(f.m.cfg.useEncoder);
  f.send(R"({"t":"setConfig","id":63,"cfg":{"invertDir":1}})");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
  f.send(R"({"t":"setConfig","id":64})");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
  CHECK(f.svc.saves == 1);
}

TEST_CASE("protocol: license (cheie valida / invalida) => pro in info") {
  Fixture f;
  f.send(R"({"t":"license","id":70,"key":"AAAA-BBBB-CCCC-DDDD"})");
  CHECK((f.ack()["ok"] == false));
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
  const std::string key = f.svc.lic.generate("A1B2C3D4E5F6");
  f.send(R"({"t":"license","id":71,"key":")" + key + R"("})");
  CHECK((f.ack()["ok"] == true));
  CHECK((f.reply(1)["pro"] == true));
  f.send(R"({"t":"setConfig","id":72,"cfg":{"useEncoder":true}})");
  CHECK((f.ack()["ok"] == true));
}

TEST_CASE("protocol: setZero si calibrate => persistare + info") {
  Fixture f;
  f.okHomed();
  f.send(R"({"t":"move","id":80,"pos":1000})");
  REQUIRE(f.m.settle());
  f.send(R"({"t":"calibrate","id":81,"commanded":1000,"measured":1002})");
  auto a = f.ack();
  CHECK((a["ok"] == true));
  CHECK((std::string(a["msg"].as<const char*>()).find("stepsPerMm=") == 0));
  CHECK((f.reply(1)["cfg"]["stepsPerMm"].as<double>() == doctest::Approx(80.0 * 1000 / 1002).epsilon(1e-5)));
  CHECK(f.svc.saves == 1);
  f.send(R"({"t":"calibrate","id":82,"commanded":1000})");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
  f.send(R"({"t":"setZero","id":83,"pos":1001.5})");
  CHECK((f.ack()["ok"] == true));
  CHECK(f.svc.saves == 2);
  CHECK(f.m.ctl.positionMm() == doctest::Approx(1001.5).epsilon(1e-5));
  f.send(R"({"t":"setZero","id":84})");
  CHECK((f.ack()["err"] == "BAD_REQUEST"));
}

TEST_CASE("protocol: serializare evenimente (toate tipurile) si log") {
  Fixture f;
  struct C {
    ControllerEvent e;
    const char* ev;
    const char* key;
  };
  C cases[] = {
      {{EventType::Arrived, 12.3456f, nullptr, false}, "arrived", "pos"},
      {{EventType::Homed, 0.0f, nullptr, false}, "homed", "pos"},
      {{EventType::Limit, 5.0f, "far", false}, "limit", "sw"},
      {{EventType::EStop, 0.0f, "hw", false}, "estop", "src"},
      {{EventType::Stall, 1.0f, "diag", false}, "stall", "src"},
      {{EventType::FollowingError, 0.41f, nullptr, false}, "followingError", "err"},
      {{EventType::ConfirmPressed, 0.0f, nullptr, true}, "confirmPressed", "pending"},
  };
  for (auto& c : cases) {
    JsonDocument d;
    REQUIRE(!deserializeJson(d, f.proto.buildEvent(c.e)));
    CHECK((d["t"] == "event"));
    CHECK((d["ev"] == c.ev));
    CHECK_FALSE((d["data"][c.key].isNull()));
  }
  JsonDocument d;
  deserializeJson(d, f.proto.buildEvent(cases[0].e));
  CHECK((d["data"]["pos"].as<double>() == doctest::Approx(12.346)));  // rotunjit la 3 zecimale
  deserializeJson(d, Protocol::buildLog(LogLevel::Warn, "atentie"));
  CHECK((d["t"] == "log"));
  CHECK((d["level"] == "warn"));
  CHECK((d["msg"] == "atentie"));
  // logurile controlerului ajung pe broadcast
  f.m.ctl.softEStop();
  CHECK((f.find(f.bcast, "log")["level"] == "warn"));
}

TEST_CASE("protocol: ack - format pentru toate codurile de eroare") {
  const ErrorCode codes[] = {ErrorCode::NOT_HOMED, ErrorCode::OUT_OF_RANGE, ErrorCode::ESTOP,
                             ErrorCode::BUSY,      ErrorCode::BAD_REQUEST,  ErrorCode::FAULT,
                             ErrorCode::NOT_PRO};
  const char* names[] = {"NOT_HOMED", "OUT_OF_RANGE", "ESTOP", "BUSY", "BAD_REQUEST", "FAULT", "NOT_PRO"};
  for (int i = 0; i < 7; ++i) {
    JsonDocument d;
    REQUIRE(!deserializeJson(d, Protocol::buildAck(99, true, codes[i])));
    CHECK((d["t"] == "ack"));
    CHECK((d["id"] == 99));
    CHECK((d["ok"] == false));
    CHECK((d["err"] == names[i]));
    CHECK((std::string(d["msg"].as<const char*>()).size() > 0));
  }
}

TEST_CASE("protocol: status dirty la schimbarea starii") {
  Fixture f;
  f.proto.takeStatusDirty();
  CHECK_FALSE(f.proto.takeStatusDirty());
  f.m.ctl.home();
  CHECK(f.proto.takeStatusDirty());
}

TEST_CASE("protocol: autentificare cu token in hello") {
  Fixture f;
  f.proto.setAuthToken("ccnx6cykpf");
  Session s;
  auto sendS = [&](const std::string& j) {
    f.replies.clear();
    f.proto.handle(j, [&](const std::string& r) { f.replies.push_back(r); }, &s);
  };
  sendS(R"({"t":"home","id":1})");
  CHECK((f.ack()["err"] == "AUTH"));
  CHECK(f.m.ctl.state() == State::NeedsHoming);
  sendS(R"({"t":"ping","id":2})");
  CHECK((f.ack()["ok"] == true));
  sendS(R"({"t":"hello","id":3,"app":"x","ver":"1"})");
  CHECK((f.ack()["err"] == "AUTH"));
  CHECK(f.replies.size() == 1);  // fara info
  sendS(R"({"t":"hello","id":4,"token":"gresit"})");
  CHECK((f.ack()["err"] == "AUTH"));
  CHECK_FALSE(s.authed);
  sendS(R"({"t":"hello","id":5,"token":"ccnx6cykpf"})");
  CHECK((f.ack()["ok"] == true));
  CHECK((f.reply(1)["t"] == "info"));
  CHECK(s.authed);
  sendS(R"({"t":"home","id":6})");
  CHECK((f.ack()["ok"] == true));
  // alta sesiune ramane neautentificata
  Session other;
  f.replies.clear();
  f.proto.handle(R"({"t":"stop","id":7})", [&](const std::string& r) { f.replies.push_back(r); }, &other);
  CHECK((f.ack()["err"] == "AUTH"));
}

TEST_CASE("protocol: getLog => safetyLog") {
  struct LogSvc : FakeServices {
    std::vector<std::string> safetyLog() const override { return {"#1 0ms boot", "#1 5000ms estop hw"}; }
  };
  SimMachine m;
  LogSvc svc;
  Protocol p(m.ctl, m.cfg, svc);
  std::vector<std::string> out;
  p.handle(R"({"t":"getLog","id":9})", [&](const std::string& r) { out.push_back(r); });
  REQUIRE(out.size() == 2);
  JsonDocument d;
  deserializeJson(d, out[1]);
  CHECK((d["t"] == "safetyLog"));
  CHECK(d["entries"].size() == 2);
  CHECK((d["entries"][1] == "#1 5000ms estop hw"));
}

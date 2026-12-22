#include "Messages.h"

#include <ArduinoJson.h>

#include <cmath>
#include <cstring>

namespace hmi {

namespace {
struct StateName {
  DevState s;
  const char* n;
};
constexpr StateName kStates[] = {
    {DevState::Boot, "boot"},       {DevState::NeedsHoming, "needsHoming"}, {DevState::Homing, "homing"},
    {DevState::Idle, "idle"},       {DevState::Moving, "moving"},           {DevState::Jogging, "jogging"},
    {DevState::EStop, "estop"},     {DevState::Fault, "fault"},
};

void readCfg(JsonObjectConst c, DevConfig& cfg) {
  if (c["minPos"].is<double>()) cfg.minPos = c["minPos"].as<double>();
  if (c["maxPos"].is<double>()) cfg.maxPos = c["maxPos"].as<double>();
  if (c["maxSpeed"].is<double>()) cfg.maxSpeed = c["maxSpeed"].as<double>();
  if (c["homingSpeed"].is<double>()) cfg.homingSpeed = c["homingSpeed"].as<double>();
  if (c["requireConfirm"].is<bool>()) cfg.requireConfirm = c["requireConfirm"].as<bool>();
  if (c["units"].is<const char*>()) cfg.units = c["units"].as<const char*>();
  if (c["installSide"].is<const char*>()) cfg.installSide = c["installSide"].as<const char*>();
}

std::string dump(const JsonDocument& d) {
  std::string s;
  serializeJson(d, s);
  return s;
}
}  // namespace

const char* toStr(DevState s) {
  for (const auto& x : kStates)
    if (x.s == s) return x.n;
  return "unknown";
}

DevState parseState(const char* s) {
  if (!s) return DevState::Unknown;
  for (const auto& x : kStates)
    if (std::strcmp(x.n, s) == 0) return x.s;
  return DevState::Unknown;
}

const char* toStr(EventType e) {
  switch (e) {
    case EventType::Arrived: return "arrived";
    case EventType::Homed: return "homed";
    case EventType::Limit: return "limit";
    case EventType::EStop: return "estop";
    case EventType::Stall: return "stall";
    case EventType::FollowingError: return "followingError";
    case EventType::ConfirmPressed: return "confirmPressed";
    default: return "unknown";
  }
}

Incoming parseIncoming(const std::string& line) {
  Incoming in;
  JsonDocument d;
  if (deserializeJson(d, line) || !d.is<JsonObject>()) return in;
  JsonObjectConst o = d.as<JsonObjectConst>();
  const char* t = o["t"] | "";
  if (!*t) return in;
  if (!std::strcmp(t, "status")) {
    in.kind = Incoming::Kind::Status;
    Status& s = in.status;
    s.state = parseState(o["state"] | "");
    s.pos = o["pos"] | 0.0;
    s.hasTarget = o["target"].is<double>();
    if (s.hasTarget) s.target = o["target"].as<double>();
    s.homed = o["homed"] | false;
    s.confirmRequired = o["confirmRequired"] | false;
    s.hasVin = o["vin"].is<double>();
    if (s.hasVin) s.vin = o["vin"].as<double>();
    s.hasTemp = o["temp"].is<double>();
    if (s.hasTemp) s.temp = o["temp"].as<double>();
    s.hasEnc = o["encPos"].is<double>();
    if (s.hasEnc) {
      s.encPos = o["encPos"].as<double>();
      s.encErr = o["err"] | 0.0;
    }
    if (o["msg"].is<const char*>()) s.msg = o["msg"].as<const char*>();
  } else if (!std::strcmp(t, "info")) {
    in.kind = Incoming::Kind::Info;
    Info& i = in.info;
    i.valid = true;
    i.fw = o["fw"] | "";
    i.hw = o["hw"] | "";
    i.chipId = o["chipId"] | "";
    i.pro = o["pro"] | false;
    i.proto = o["proto"] | 0;
    if (o["cfg"].is<JsonObjectConst>()) readCfg(o["cfg"].as<JsonObjectConst>(), i.cfg);
  } else if (!std::strcmp(t, "ack")) {
    in.kind = Incoming::Kind::Ack;
    Ack& a = in.ack;
    a.hasId = o["id"].is<int32_t>();
    a.id = o["id"] | 0;
    a.ok = o["ok"] | false;
    a.err = o["err"] | "";
    a.msg = o["msg"] | "";
    if (o["cfg"].is<JsonObjectConst>()) {
      in.ackHasCfg = true;
      readCfg(o["cfg"].as<JsonObjectConst>(), in.ackCfg);
    }
  } else if (!std::strcmp(t, "event")) {
    in.kind = Incoming::Kind::Event;
    Event& e = in.event;
    e.name = o["ev"] | "";
    const char* ev = e.name.c_str();
    if (!std::strcmp(ev, "arrived")) e.type = EventType::Arrived;
    else if (!std::strcmp(ev, "homed")) e.type = EventType::Homed;
    else if (!std::strcmp(ev, "limit")) e.type = EventType::Limit;
    else if (!std::strcmp(ev, "estop")) e.type = EventType::EStop;
    else if (!std::strcmp(ev, "stall")) e.type = EventType::Stall;
    else if (!std::strcmp(ev, "followingError")) e.type = EventType::FollowingError;
    else if (!std::strcmp(ev, "confirmPressed")) e.type = EventType::ConfirmPressed;
    JsonObjectConst data = o["data"];
    if (!data.isNull()) {
      e.hasPos = data["pos"].is<double>();
      e.pos = data["pos"] | 0.0;
      e.pending = data["pending"] | true;
      if (data["sw"].is<const char*>()) e.detail = data["sw"].as<const char*>();
      if (data["src"].is<const char*>()) e.detail = data["src"].as<const char*>();
    }
  } else if (!std::strcmp(t, "log")) {
    in.kind = Incoming::Kind::Log;
    in.logLevel = o["level"] | "info";
    in.logMsg = o["msg"] | "";
  } else if (!std::strcmp(t, "safetyLog")) {
    in.kind = Incoming::Kind::SafetyLog;
    for (JsonVariantConst v : o["entries"].as<JsonArrayConst>())
      if (v.is<const char*>()) in.entries.emplace_back(v.as<const char*>());
  } else {
    in.kind = Incoming::Kind::Other;
  }
  return in;
}

double round3(double v) { return std::round(v * 1000.0) / 1000.0; }

std::string cmdHello(const std::string& token, const std::string& ver) {
  JsonDocument d;
  d["t"] = "hello";
  d["app"] = "opritor-digital-hmi";
  d["ver"] = ver;
  d["token"] = token;
  return dump(d);
}

std::string cmdSimple(const char* t) {
  JsonDocument d;
  d["t"] = t;
  return dump(d);
}

std::string cmdMove(double pos, double speed) {
  JsonDocument d;
  d["t"] = "move";
  d["pos"] = round3(pos);
  if (speed > 0) d["speed"] = round3(speed);
  return dump(d);
}

std::string cmdJog(double dist, double speed) {
  JsonDocument d;
  d["t"] = "jog";
  d["dist"] = round3(dist);
  if (speed > 0) d["speed"] = round3(speed);
  return dump(d);
}

std::string cmdJogStart(int dir, double speed) {
  JsonDocument d;
  d["t"] = "jogStart";
  d["dir"] = dir < 0 ? -1 : 1;
  if (speed > 0) d["speed"] = round3(speed);
  return dump(d);
}

bool isIdempotent(const std::string& t) {
  return t == "move" || t == "stop" || t == "jogStop" || t == "estop" || t == "confirm" || t == "ping" ||
         t == "getConfig";
}

}  // namespace hmi

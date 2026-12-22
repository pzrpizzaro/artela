#include "Protocol.h"

#include <cmath>
#include <cstring>

namespace opritor {

namespace {

double r3(double v) { return std::round(v * 1000.0) / 1000.0; }

bool isNum(JsonVariantConst v) { return v.is<double>() || v.is<long>() || v.is<int>() || v.is<float>(); }

float optSpeed(JsonObjectConst o) {
  JsonVariantConst s = o["speed"];
  return isNum(s) ? s.as<float>() : 0.0f;
}

}  // namespace

Protocol::Protocol(PositionController& ctl, Config& cfg, IDeviceServices& svc)
    : ctl_(ctl), cfg_(cfg), svc_(svc) {}

const char* Protocol::defaultMessage(ErrorCode e) {
  switch (e) {
    case ErrorCode::OK: return "";
    case ErrorCode::NOT_HOMED: return "este necesara referentierea (home)";
    case ErrorCode::OUT_OF_RANGE: return "pozitie in afara limitelor";
    case ErrorCode::ESTOP: return "E-STOP activ";
    case ErrorCode::BUSY: return "ocupat: miscare in curs";
    case ErrorCode::BAD_REQUEST: return "cerere invalida";
    case ErrorCode::FAULT: return "defect: resetati (estopReset) si refaceti referentierea";
    case ErrorCode::NOT_PRO: return "functie disponibila doar in versiunea Pro";
    case ErrorCode::AUTH: return "autentificare necesara: trimiteti hello cu token (parola de pe eticheta)";
  }
  return "";
}

std::string Protocol::buildAck(long id, bool hasId, ErrorCode err, const std::string& msg) {
  JsonDocument d;
  d["t"] = "ack";
  if (hasId)
    d["id"] = id;
  else
    d["id"] = nullptr;
  d["ok"] = err == ErrorCode::OK;
  if (err != ErrorCode::OK) {
    d["err"] = to_cstr(err);
    d["msg"] = msg.empty() ? defaultMessage(err) : msg;
  } else if (!msg.empty()) {
    d["msg"] = msg;
  }
  std::string s;
  serializeJson(d, s);
  return s;
}

std::string Protocol::buildLog(LogLevel lvl, const char* msg) {
  JsonDocument d;
  d["t"] = "log";
  d["level"] = to_cstr(lvl);
  d["msg"] = msg;
  std::string s;
  serializeJson(d, s);
  return s;
}

std::string Protocol::buildStatus() const {
  JsonDocument d;
  d["t"] = "status";
  d["state"] = to_cstr(ctl_.state());
  d["pos"] = r3(ctl_.positionMm());
  if (ctl_.hasTarget())
    d["target"] = r3(ctl_.targetMm());
  else
    d["target"] = nullptr;
  d["homed"] = ctl_.homed();
  if (ctl_.encoderActive()) {
    d["encPos"] = r3(ctl_.encoderPosMm());
    d["err"] = r3(ctl_.followingErrorMm());
  }
  d["confirmRequired"] = ctl_.confirmRequired();
  {
    const float v = svc_.vinVolts();
    if (std::isfinite(v)) d["vin"] = std::round(v * 10.0f) / 10.0f;
  }
  if (std::isfinite(ctl_.temperature())) d["temp"] = std::round(ctl_.temperature() * 10.0f) / 10.0f;
  if ((ctl_.state() == State::Fault || ctl_.state() == State::EStop) && !ctl_.lastError().empty())
    d["msg"] = ctl_.lastError();
  std::string s;
  serializeJson(d, s);
  return s;
}

std::string Protocol::buildInfo() const {
  JsonDocument d;
  d["t"] = "info";
  d["fw"] = svc_.fwVersion();
  d["hw"] = svc_.hwVersion();
  d["chipId"] = svc_.chipId();
  d["pro"] = svc_.isPro();
  d["proto"] = kProtocolVersion;
  cfg_.toJson(d["cfg"].to<JsonObject>(), false);
  std::string s;
  serializeJson(d, s);
  return s;
}

std::string Protocol::buildEvent(const ControllerEvent& e) const {
  JsonDocument d;
  d["t"] = "event";
  d["ev"] = to_cstr(e.type);
  JsonObject data = d["data"].to<JsonObject>();
  switch (e.type) {
    case EventType::Arrived:
    case EventType::Homed:
      data["pos"] = r3(e.value);
      break;
    case EventType::Limit:
      data["sw"] = e.detail ? e.detail : "far";
      data["pos"] = r3(e.value);
      break;
    case EventType::EStop:
      data["src"] = e.detail ? e.detail : "hw";
      break;
    case EventType::Stall:
      data["src"] = e.detail ? e.detail : "diag";
      data["pos"] = r3(e.value);
      break;
    case EventType::FollowingError:
      data["err"] = r3(e.value);
      break;
    case EventType::ConfirmPressed:
      data["pending"] = e.flag;
      break;
  }
  std::string s;
  serializeJson(d, s);
  return s;
}

void Protocol::onEvent(const ControllerEvent& e) {
  statusDirty_ = true;
  send(broadcast_, buildEvent(e));
}

void Protocol::onLog(LogLevel lvl, const char* msg) {
  if (lvl == LogLevel::Debug) return;
  send(broadcast_, buildLog(lvl, msg));
}

void Protocol::onStateChanged(State, State) { statusDirty_ = true; }

bool Protocol::handle(const char* data, size_t len, const SendFn& reply, Session* session) {
  JsonDocument doc;
  DeserializationError de = deserializeJson(doc, data, len);
  if (de || !doc.is<JsonObject>()) {
    send(reply, buildAck(0, false, ErrorCode::BAD_REQUEST, "JSON invalid"));
    return false;
  }
  JsonObjectConst o = doc.as<JsonObjectConst>();
  const bool hasId = o["id"].is<long>();
  const long id = hasId ? o["id"].as<long>() : 0;
  const char* t = o["t"].is<const char*>() ? o["t"].as<const char*>() : nullptr;
  auto ack = [&](ErrorCode e, const std::string& msg = "") {
    send(reply, buildAck(id, hasId, e, msg));
    return true;  // mesaj JSON valid
  };
  auto own = [&](ErrorCode e) {
    if (e == ErrorCode::OK) motionOwner_ = session ? session->id : 0;
    return e;
  };
  if (!t) {
    ack(ErrorCode::BAD_REQUEST, "lipseste campul t");
    return true;
  }

  ErrorCode e = ErrorCode::OK;
  statusDirty_ = true;  // orice comanda => status proaspat

  if (!std::strcmp(t, "hello")) {
    if (authRequired()) {
      const char* tok = o["token"].is<const char*>() ? o["token"].as<const char*>() : "";
      const size_t n = std::strlen(tok);
      unsigned diff = n == token_.size() ? 0u : 1u;
      for (size_t i = 0; i < n && i < token_.size(); ++i) diff |= static_cast<unsigned>(tok[i] ^ token_[i]);
      if (diff != 0) {
        if (session) session->authed = false;
        return ack(ErrorCode::AUTH, n ? "token invalid" : "token lipsa");
      }
      if (session) session->authed = true;
    }
    ack(ErrorCode::OK);
    send(reply, buildInfo());
    return true;
  }
  if (!std::strcmp(t, "ping")) {
    ctl_.ping();
    if (hasId) ack(ErrorCode::OK);
    return true;
  }
  if (authRequired() && !(session && session->authed)) return ack(ErrorCode::AUTH);
  if (!std::strcmp(t, "getLog")) {
    ack(ErrorCode::OK);
    JsonDocument d;
    d["t"] = "safetyLog";
    JsonArray a = d["entries"].to<JsonArray>();
    for (const auto& line : svc_.safetyLog()) a.add(line);
    std::string out;
    serializeJson(d, out);
    send(reply, out);
    return true;
  }
  if (!std::strcmp(t, "home")) {
    ack(own(ctl_.home()));
    return true;
  }
  if (!std::strcmp(t, "move")) {
    if (!isNum(o["pos"])) return ack(ErrorCode::BAD_REQUEST, "pos lipsa");
    e = own(ctl_.moveTo(o["pos"].as<float>(), optSpeed(o)));
    if (e == ErrorCode::OK && ctl_.confirmRequired()) return ack(e, "asteapta confirmare");
    return ack(e);
  }
  if (!std::strcmp(t, "jog")) {
    if (!isNum(o["dist"])) return ack(ErrorCode::BAD_REQUEST, "dist lipsa");
    return ack(own(ctl_.jog(o["dist"].as<float>(), optSpeed(o))));
  }
  if (!std::strcmp(t, "jogStart")) {
    if (!isNum(o["dir"])) return ack(ErrorCode::BAD_REQUEST, "dir lipsa");
    const float d = o["dir"].as<float>();
    return ack(own(ctl_.jogStart(d > 0 ? 1 : (d < 0 ? -1 : 0), optSpeed(o))));
  }
  if (!std::strcmp(t, "jogStop")) return ack(ctl_.jogStop());
  if (!std::strcmp(t, "stop")) return ack(ctl_.stop());
  if (!std::strcmp(t, "estop")) return ack(ctl_.softEStop());
  if (!std::strcmp(t, "estopReset")) return ack(ctl_.estopReset());
  if (!std::strcmp(t, "confirm")) return ack(own(ctl_.confirm()));
  if (!std::strcmp(t, "setZero")) {
    if (!isNum(o["pos"])) return ack(ErrorCode::BAD_REQUEST, "pos lipsa");
    e = ctl_.setZero(o["pos"].as<float>());
    ack(e);
    if (e == ErrorCode::OK) {
      svc_.saveConfig(cfg_);
      send(reply, buildInfo());
    }
    return true;
  }
  if (!std::strcmp(t, "getConfig")) {
    JsonDocument d;
    d["t"] = "ack";
    if (hasId)
      d["id"] = id;
    else
      d["id"] = nullptr;
    d["ok"] = true;
    cfg_.toJson(d["cfg"].to<JsonObject>(), false);
    std::string out;
    serializeJson(d, out);
    send(reply, out);
    send(reply, buildInfo());
    return true;
  }
  if (!std::strcmp(t, "setConfig")) {
    JsonObjectConst c = o["cfg"];
    if (c.isNull()) return ack(ErrorCode::BAD_REQUEST, "cfg lipsa");
    e = ctl_.canReconfigure();
    if (e != ErrorCode::OK) return ack(e);
    if (c["useEncoder"].is<bool>() && c["useEncoder"].as<bool>() && !svc_.isPro())
      return ack(ErrorCode::NOT_PRO, "encoderul (bucla inchisa) necesita licenta Pro");
    Config old = cfg_;
    std::string msg;
    e = cfg_.apply(c, &msg);
    if (e != ErrorCode::OK) return ack(e, msg);
    ctl_.onConfigChanged(old);
    svc_.saveConfig(cfg_);
    ack(ErrorCode::OK);
    send(reply, buildInfo());
    return true;
  }
  if (!std::strcmp(t, "calibrate")) {
    if (!isNum(o["commanded"]) || !isNum(o["measured"]))
      return ack(ErrorCode::BAD_REQUEST, "commanded/measured lipsa");
    float spm = 0;
    e = ctl_.calibrate(o["commanded"].as<float>(), o["measured"].as<float>(), &spm);
    if (e != ErrorCode::OK) return ack(e);
    svc_.saveConfig(cfg_);
    ack(ErrorCode::OK, "stepsPerMm=" + std::to_string(spm));
    send(reply, buildInfo());
    return true;
  }
  if (!std::strcmp(t, "license")) {
    if (!o["key"].is<const char*>()) return ack(ErrorCode::BAD_REQUEST, "key lipsa");
    if (!svc_.activateLicense(o["key"].as<const char*>()))
      return ack(ErrorCode::BAD_REQUEST, "cheie de licenta invalida pentru acest dispozitiv");
    ack(ErrorCode::OK, "Pro activat");
    send(reply, buildInfo());
    return true;
  }
  ack(ErrorCode::BAD_REQUEST, std::string("tip necunoscut: ") + t);
  return true;
}

}  // namespace opritor

#include "Config.h"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace opritor {

namespace {

float clampf(float v, float lo, float hi) {
  if (std::isnan(v)) return lo;
  return std::min(std::max(v, lo), hi);
}

int8_t sign1(float v) { return v < 0 ? -1 : 1; }

uint16_t nearestPow2Microsteps(long v) {
  static const uint16_t allowed[] = {1, 2, 4, 8, 16, 32, 64, 128, 256};
  uint16_t best = 16;
  long bestDiff = 1L << 30;
  for (uint16_t a : allowed) {
    long d = std::labs(static_cast<long>(a) - v);
    if (d < bestDiff) {
      bestDiff = d;
      best = a;
    }
  }
  return best;
}

bool isNum(JsonVariantConst v) { return v.is<float>() || v.is<int>() || v.is<long>() || v.is<double>(); }

}  // namespace

void Config::clampAll() {
  stepsPerMm = clampf(stepsPerMm, 1.0f, 2000.0f);
  maxSpeed = clampf(maxSpeed, 1.0f, 350.0f);
  accel = clampf(accel, 10.0f, 10000.0f);
  homingSpeed = clampf(homingSpeed, 1.0f, 100.0f);
  if (homingSpeed > maxSpeed) homingSpeed = maxSpeed;
  homingDir = homingDir < 0 ? -1 : 1;
  minPos = clampf(minPos, -500.0f, 5000.0f);
  maxPos = clampf(maxPos, -500.0f, 5000.0f);
  if (maxPos < minPos + 1.0f) maxPos = minPos + 1.0f;
  homeOffset = clampf(homeOffset, -1000.0f, 6000.0f);
  backlash = clampf(backlash, 0.0f, 2.0f);
  approachDir = approachDir < 0 ? -1 : 1;
  approachDist = clampf(approachDist, 0.0f, 20.0f);
  motorCurrent = static_cast<uint16_t>(std::min<int>(std::max<int>(motorCurrent, 100), 2000));
  microsteps = nearestPow2Microsteps(microsteps);
  {
    float m = std::fabs(encoderMmPerCount);
    m = clampf(m, 1e-5f, 1.0f);
    encoderMmPerCount = encoderMmPerCount < 0 ? -m : m;
  }
  maxFollowingError = clampf(maxFollowingError, 0.01f, 50.0f);
  tempCal = clampf(tempCal, -20.0f, 60.0f);
  if (units != "mm" && units != "in") units = "mm";
  if (installSide != "left" && installSide != "right") installSide = "left";
  if (staSsid.size() > 32) staSsid.resize(32);
  if (staPass.size() > 63) staPass.resize(63);
  if (!apPass.empty() && apPass.size() < 8) apPass.clear();  // WPA2: minim 8
  if (apPass.size() > 63) apPass.resize(63);
}

ErrorCode Config::apply(JsonObjectConst in, std::string* errMsg) {
  if (in.isNull()) {
    if (errMsg) *errMsg = "cfg lipsa";
    return ErrorCode::BAD_REQUEST;
  }
  Config n = *this;
  bool stepsGiven = false;
  for (JsonPairConst kv : in) {
    const char* k = kv.key().c_str();
    JsonVariantConst v = kv.value();
    auto bad = [&](const char* why) {
      if (errMsg) *errMsg = std::string(k) + ": " + why;
      return ErrorCode::BAD_REQUEST;
    };
    auto numF = [&](float& dst) -> bool {
      if (!isNum(v)) return false;
      dst = v.as<float>();
      return !std::isnan(dst) && !std::isinf(dst);
    };
    auto boolV = [&](bool& dst) -> bool {
      if (!v.is<bool>()) return false;
      dst = v.as<bool>();
      return true;
    };
    auto strV = [&](std::string& dst, bool secret) -> bool {
      if (!v.is<const char*>()) return false;
      const char* s = v.as<const char*>();
      if (secret && std::strcmp(s, kSecretMask) == 0) return true;  // neschimbat
      dst = s;
      return true;
    };
    float f = 0;
    bool ok = true;
    if (!std::strcmp(k, "stepsPerMm")) {
      ok = numF(n.stepsPerMm);
      stepsGiven = true;
    } else if (!std::strcmp(k, "maxSpeed")) ok = numF(n.maxSpeed);
    else if (!std::strcmp(k, "accel")) ok = numF(n.accel);
    else if (!std::strcmp(k, "homingSpeed")) ok = numF(n.homingSpeed);
    else if (!std::strcmp(k, "homingDir")) {
      ok = numF(f) && f != 0;
      n.homingDir = sign1(f);
    } else if (!std::strcmp(k, "homeOffset")) ok = numF(n.homeOffset);
    else if (!std::strcmp(k, "minPos")) ok = numF(n.minPos);
    else if (!std::strcmp(k, "maxPos")) ok = numF(n.maxPos);
    else if (!std::strcmp(k, "backlash")) ok = numF(n.backlash);
    else if (!std::strcmp(k, "approachDir")) {
      ok = numF(f) && f != 0;
      n.approachDir = sign1(f);
    } else if (!std::strcmp(k, "approachDist")) ok = numF(n.approachDist);
    else if (!std::strcmp(k, "invertDir")) ok = boolV(n.invertDir);
    else if (!std::strcmp(k, "motorCurrent")) {
      ok = numF(f);
      n.motorCurrent = static_cast<uint16_t>(clampf(f, 0.0f, 60000.0f));
    } else if (!std::strcmp(k, "microsteps")) {
      ok = numF(f) && f >= 1;
      n.microsteps = nearestPow2Microsteps(static_cast<long>(clampf(f, 1.0f, 256.0f)));
    } else if (!std::strcmp(k, "useEncoder")) ok = boolV(n.useEncoder);
    else if (!std::strcmp(k, "encoderMmPerCount")) ok = numF(n.encoderMmPerCount) && n.encoderMmPerCount != 0;
    else if (!std::strcmp(k, "maxFollowingError")) ok = numF(n.maxFollowingError);
    else if (!std::strcmp(k, "requireConfirm")) ok = boolV(n.requireConfirm);
    else if (!std::strcmp(k, "units")) {
      ok = strV(n.units, false) && (n.units == "mm" || n.units == "in");
    } else if (!std::strcmp(k, "installSide")) {
      ok = strV(n.installSide, false) && (n.installSide == "left" || n.installSide == "right");
    } else if (!std::strcmp(k, "staSsid")) ok = strV(n.staSsid, false);
    else if (!std::strcmp(k, "staPass")) ok = strV(n.staPass, true);
    else if (!std::strcmp(k, "apPass")) {
      ok = strV(n.apPass, true) && (n.apPass.empty() || n.apPass.size() >= 8);
    } else if (!std::strcmp(k, "tempComp")) ok = boolV(n.tempComp);
    else if (!std::strcmp(k, "tempCal")) ok = numF(n.tempCal);
    else if (!std::strcmp(k, "stallGuard")) ok = boolV(n.stallGuard);
    else if (!std::strcmp(k, "stallThreshold")) {
      ok = numF(f);
      n.stallThreshold = static_cast<uint8_t>(clampf(f, 0.0f, 255.0f));
    }
    // alte chei: ignorate (compatibilitate inainte)
    if (!ok) return bad("valoare invalida");
  }
  // Schimbarea micropasilor scaleaza pasii/mm (daca nu au fost dati explicit)
  if (!stepsGiven && n.microsteps != microsteps) {
    n.stepsPerMm = stepsPerMm * static_cast<float>(n.microsteps) / static_cast<float>(microsteps);
  }
  n.clampAll();
  *this = n;
  return ErrorCode::OK;
}

void Config::toJson(JsonObject o, bool includeSecrets) const {
  o["stepsPerMm"] = stepsPerMm;
  o["maxSpeed"] = maxSpeed;
  o["accel"] = accel;
  o["homingSpeed"] = homingSpeed;
  o["homingDir"] = homingDir;
  o["homeOffset"] = homeOffset;
  o["minPos"] = minPos;
  o["maxPos"] = maxPos;
  o["backlash"] = backlash;
  o["approachDir"] = approachDir;
  o["approachDist"] = approachDist;
  o["invertDir"] = invertDir;
  o["motorCurrent"] = motorCurrent;
  o["microsteps"] = microsteps;
  o["useEncoder"] = useEncoder;
  o["encoderMmPerCount"] = encoderMmPerCount;
  o["maxFollowingError"] = maxFollowingError;
  o["requireConfirm"] = requireConfirm;
  o["units"] = units;
  o["installSide"] = installSide;
  o["staSsid"] = staSsid;
  if (includeSecrets) {
    o["staPass"] = staPass;
    o["apPass"] = apPass;
  } else {
    o["staPass"] = staPass.empty() ? "" : kSecretMask;
    o["apPass"] = apPass.empty() ? "" : kSecretMask;
  }
  o["tempComp"] = tempComp;
  o["tempCal"] = tempCal;
  o["stallGuard"] = stallGuard;
  o["stallThreshold"] = stallThreshold;
}

std::string Config::toJsonString(bool includeSecrets) const {
  JsonDocument d;
  toJson(d.to<JsonObject>(), includeSecrets);
  std::string s;
  serializeJson(d, s);
  return s;
}

bool Config::fromJsonString(const std::string& s) {
  JsonDocument d;
  if (deserializeJson(d, s)) return false;
  if (!d.is<JsonObject>()) return false;
  // la incarcare din NVS nu aplicam regula de scalare micropasi
  Config tmp = *this;
  JsonObjectConst o = d.as<JsonObjectConst>();
  if (o["microsteps"].is<int>()) tmp.microsteps = nearestPow2Microsteps(o["microsteps"].as<int>());
  if (tmp.apply(o) != ErrorCode::OK) return false;
  *this = tmp;
  return true;
}

}  // namespace opritor

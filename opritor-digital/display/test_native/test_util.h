// Utilitare comune testelor hmi_core.
#pragma once
#include <ArduinoJson.h>

#include <string>
#include <vector>

#include "Link.h"

namespace testutil {

inline std::string field(const std::string& line, const char* key) {
  JsonDocument d;
  if (deserializeJson(d, line)) return "";
  JsonVariantConst v = d[key];
  if (v.isNull()) return "";
  if (v.is<const char*>()) return v.as<const char*>();
  std::string s;
  serializeJson(v, s);
  return s;
}

inline int idOf(const std::string& line) {
  JsonDocument d;
  deserializeJson(d, line);
  return d["id"] | -1;
}

inline std::string status(const char* state = "idle", double pos = 500, bool homed = true, bool confirm = false,
                          const char* extra = "") {
  char buf[256];
  snprintf(buf, sizeof buf,
           "{\"t\":\"status\",\"state\":\"%s\",\"pos\":%.3f,\"target\":null,\"homed\":%s,\"confirmRequired\":%s%s}",
           state, pos, homed ? "true" : "false", confirm ? "true" : "false", extra);
  return buf;
}

inline std::string ack(int id, bool ok = true, const char* err = nullptr, const char* msg = nullptr) {
  std::string s = "{\"t\":\"ack\",\"id\":" + std::to_string(id) + ",\"ok\":" + (ok ? "true" : "false");
  if (err) s += std::string(",\"err\":\"") + err + "\"";
  if (msg) s += std::string(",\"msg\":\"") + msg + "\"";
  return s + "}";
}

inline const char* kInfo =
    "{\"t\":\"info\",\"fw\":\"1.1.0\",\"hw\":\"A\",\"chipId\":\"ABCD\",\"pro\":false,\"proto\":1,"
    "\"cfg\":{\"minPos\":130,\"maxPos\":2130,\"maxSpeed\":250,\"homingSpeed\":40,\"requireConfirm\":true}}";

// Captureaza ce trimite Link-ul (fara '\n').
struct Wire {
  std::vector<std::string> lines;
  std::vector<uint32_t> at;
  uint32_t* clock = nullptr;
  void attach(hmi::Link& l, uint32_t* clk) {
    clock = clk;
    l.setTx([this](const std::string& s) {
      lines.push_back(s.substr(0, s.size() - 1));
      at.push_back(clock ? *clock : 0);
    });
  }
  std::string last() const { return lines.empty() ? "" : lines.back(); }
  size_t count(const char* t) const {
    size_t n = 0;
    for (const auto& l : lines)
      if (field(l, "t") == t) ++n;
    return n;
  }
};

}  // namespace testutil

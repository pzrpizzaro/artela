#include "Projects.h"

#include <ArduinoJson.h>

#include <algorithm>
#include <cstdio>

namespace hmi {

CutSettings Project::settings() const {
  CutSettings s;
  s.kerf = kerf;
  s.dimensionMode = mode;
  s.allowance = allowance;
  s.calibrationOffset = calibrationOffset;
  s.flipOffset = 0;
  return s;
}

int Project::pieces() const {
  int n = 0;
  for (const auto& p : parts) n += p.quantity;
  return n;
}

int Project::piecesDone() const {
  int n = 0;
  for (const auto& p : parts) n += std::min(p.done, p.quantity);
  return n;
}

bool MemoryStorage::read(const char* path, std::string& out) {
  for (auto& f : files)
    if (f.first == path) {
      out = f.second;
      return true;
    }
  return false;
}

bool MemoryStorage::write(const char* path, const std::string& data) {
  ++writes;
  for (auto& f : files)
    if (f.first == path) {
      f.second = data;
      return true;
    }
  files.emplace_back(path, data);
  return true;
}

std::string utf8Truncate(const std::string& s, size_t maxBytes) {
  if (s.size() <= maxBytes) return s;
  size_t n = maxBytes;
  while (n > 0 && (static_cast<unsigned char>(s[n]) & 0xC0) == 0x80) --n;
  return s.substr(0, n);
}

namespace {
std::string trimmed(const std::string& s) {
  size_t a = 0, b = s.size();
  while (a < b && (s[a] == ' ' || s[a] == '\t')) ++a;
  while (b > a && (s[b - 1] == ' ' || s[b - 1] == '\t')) --b;
  return s.substr(a, b - a);
}
}  // namespace

std::string ProjectStore::toJson() const {
  JsonDocument d;
  d["v"] = 1;
  d["seq"] = seq_;
  d["ids"] = idCounter_;
  JsonArray arr = d["projects"].to<JsonArray>();
  for (const auto& p : projects_) {
    JsonObject o = arr.add<JsonObject>();
    o["id"] = p.id;
    o["name"] = p.name;
    o["kerf"] = p.kerf;
    o["mode"] = p.mode == DimensionMode::Final ? "final" : "cut";
    o["allowance"] = p.allowance;
    o["cal"] = p.calibrationOffset;
    o["sort"] = toStr(p.sort);
    o["seq"] = p.seq;
    JsonArray parts = o["parts"].to<JsonArray>();
    for (const auto& x : p.parts) {
      JsonObject q = parts.add<JsonObject>();
      q["id"] = x.id;
      q["name"] = x.name;
      q["len"] = x.length;
      q["qty"] = x.quantity;
      q["done"] = x.done;
      if (x.bandA) q["bandA"] = x.bandA;
      if (x.bandB) q["bandB"] = x.bandB;
      if (x.priority != 3) q["prio"] = x.priority;
    }
  }
  std::string s;
  serializeJson(d, s);
  return s;
}

bool ProjectStore::fromJson(const std::string& json) {
  JsonDocument d;
  if (deserializeJson(d, json) || !d.is<JsonObject>()) return false;
  std::vector<Project> out;
  for (JsonObjectConst o : d["projects"].as<JsonArrayConst>()) {
    if (out.size() >= kMaxProjects) break;
    Project p;
    p.id = o["id"] | "";
    p.name = utf8Truncate(o["name"] | "", kMaxName);
    if (p.id.empty()) continue;
    p.kerf = o["kerf"] | 3.2;
    p.mode = std::string(o["mode"] | "final") == "cut" ? DimensionMode::Cut : DimensionMode::Final;
    p.allowance = o["allowance"] | 0.0;
    p.calibrationOffset = o["cal"] | 0.0;
    p.sort = parseSort(o["sort"] | "longToShort");
    p.seq = o["seq"] | 0u;
    for (JsonObjectConst q : o["parts"].as<JsonArrayConst>()) {
      if (p.parts.size() >= kMaxParts) break;
      Part x;
      x.id = q["id"] | "";
      x.name = utf8Truncate(q["name"] | "", kMaxName);
      x.length = q["len"] | 0.0;
      x.quantity = q["qty"] | 1;
      x.done = q["done"] | 0;
      x.bandA = q["bandA"] | 0.0;
      x.bandB = q["bandB"] | 0.0;
      x.priority = q["prio"] | 3;
      if (x.id.empty() || x.length <= 0) continue;
      p.parts.push_back(x);
    }
    out.push_back(std::move(p));
  }
  projects_ = std::move(out);
  seq_ = d["seq"] | 0u;
  idCounter_ = d["ids"] | 0u;
  for (const auto& p : projects_) seq_ = std::max(seq_, p.seq);
  dirty_ = false;
  return true;
}

bool ProjectStore::load() {
  std::string s;
  if (!storage_ || !storage_->read(kPath, s)) return false;
  return fromJson(s);
}

bool ProjectStore::save() {
  if (!storage_) return false;
  const bool ok = storage_->write(kPath, toJson());
  if (ok) dirty_ = false;
  return ok;
}

Project* ProjectStore::find(const std::string& id) {
  for (auto& p : projects_)
    if (p.id == id) return &p;
  return nullptr;
}

const Project* ProjectStore::find(const std::string& id) const {
  for (const auto& p : projects_)
    if (p.id == id) return &p;
  return nullptr;
}

std::vector<const Project*> ProjectStore::sorted() const {
  std::vector<const Project*> v;
  for (const auto& p : projects_) v.push_back(&p);
  std::stable_sort(v.begin(), v.end(), [](const Project* a, const Project* b) { return a->seq > b->seq; });
  return v;
}

std::string ProjectStore::create(const std::string& name, double kerf) {
  const std::string n = utf8Truncate(trimmed(name), kMaxName);
  if (n.empty() || projects_.size() >= kMaxProjects) return "";
  Project p;
  char buf[16];
  std::snprintf(buf, sizeof buf, "p%u", ++idCounter_);
  p.id = buf;
  p.name = n;
  p.kerf = kerf;
  touch(p);
  projects_.push_back(p);
  dirty_ = true;
  return p.id;
}

bool ProjectStore::rename(const std::string& id, const std::string& name) {
  Project* p = find(id);
  const std::string n = utf8Truncate(trimmed(name), kMaxName);
  if (!p || n.empty()) return false;
  p->name = n;
  touch(*p);
  dirty_ = true;
  return true;
}

bool ProjectStore::remove(const std::string& id) {
  const auto it = std::find_if(projects_.begin(), projects_.end(), [&](const Project& p) { return p.id == id; });
  if (it == projects_.end()) return false;
  projects_.erase(it);
  dirty_ = true;
  return true;
}

std::string ProjectStore::addPart(const std::string& projectId, const Part& part) {
  Project* p = find(projectId);
  if (!p || p->parts.size() >= kMaxParts || part.length <= 0 || part.quantity <= 0) return "";
  Part x = part;
  x.name = utf8Truncate(trimmed(x.name), kMaxName);
  if (x.name.empty()) x.name = "Piesa " + std::to_string(p->parts.size() + 1);
  char buf[16];
  std::snprintf(buf, sizeof buf, "q%u", ++idCounter_);
  x.id = buf;
  x.done = std::min(std::max(0, x.done), x.quantity);
  p->parts.push_back(x);
  touch(*p);
  dirty_ = true;
  return x.id;
}

bool ProjectStore::updatePart(const std::string& projectId, const Part& part) {
  Project* p = find(projectId);
  if (!p || part.length <= 0 || part.quantity <= 0) return false;
  for (auto& x : p->parts)
    if (x.id == part.id) {
      const std::string id = x.id;
      x = part;
      x.id = id;
      x.name = utf8Truncate(trimmed(x.name), kMaxName);
      x.done = std::min(std::max(0, x.done), x.quantity);
      touch(*p);
      dirty_ = true;
      return true;
    }
  return false;
}

bool ProjectStore::removePart(const std::string& projectId, const std::string& partId) {
  Project* p = find(projectId);
  if (!p) return false;
  const auto it = std::find_if(p->parts.begin(), p->parts.end(), [&](const Part& x) { return x.id == partId; });
  if (it == p->parts.end()) return false;
  p->parts.erase(it);
  touch(*p);
  dirty_ = true;
  return true;
}

}  // namespace hmi

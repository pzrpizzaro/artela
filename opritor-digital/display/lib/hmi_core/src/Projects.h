// Opritor Digital HMI - proiectele memorate pe afisaj (introduse direct pe ecran).
// Persistenta: un singur fisier JSON (LittleFS pe placa, memorie pe PC), scris atomic
// (fisier temporar + redenumire) de implementarea IStorage.
#pragma once
#include <cstdint>
#include <string>
#include <vector>

#include "Cutting.h"

namespace hmi {

struct Project {
  std::string id;
  std::string name;
  double kerf = 3.2;  // latimea taieturii panzei (consum de material)
  DimensionMode mode = DimensionMode::Final;
  double allowance = 0;
  double calibrationOffset = 0;
  SortStrategy sort = SortStrategy::LongToShort;
  std::vector<Part> parts;
  uint32_t seq = 0;  // ordinea crearii / modificarii (cel mai recent primul in lista)

  CutSettings settings() const;
  int pieces() const;
  int piecesDone() const;
};

class IStorage {
 public:
  virtual ~IStorage() = default;
  virtual bool read(const char* path, std::string& out) = 0;
  virtual bool write(const char* path, const std::string& data) = 0;
};

class MemoryStorage : public IStorage {
 public:
  bool read(const char* path, std::string& out) override;
  bool write(const char* path, const std::string& data) override;
  std::vector<std::pair<std::string, std::string>> files;
  uint32_t writes = 0;
};

class ProjectStore {
 public:
  static constexpr size_t kMaxProjects = 40;
  static constexpr size_t kMaxParts = 80;
  static constexpr size_t kMaxName = 48;  // octeti UTF-8
  static constexpr const char* kPath = "/projects.json";

  explicit ProjectStore(IStorage* st = nullptr) : storage_(st) {}
  void setStorage(IStorage* st) { storage_ = st; }

  bool load();
  bool save();
  std::string toJson() const;
  bool fromJson(const std::string& json);

  const std::vector<Project>& all() const { return projects_; }
  Project* find(const std::string& id);
  const Project* find(const std::string& id) const;
  // Lista ordonata: cel mai recent modificat primul.
  std::vector<const Project*> sorted() const;

  // Intorc id-ul nou sau "" (limita atinsa / nume gol).
  std::string create(const std::string& name, double kerf);
  bool rename(const std::string& id, const std::string& name);
  bool remove(const std::string& id);
  std::string addPart(const std::string& projectId, const Part& p);
  bool updatePart(const std::string& projectId, const Part& p);
  bool removePart(const std::string& projectId, const std::string& partId);
  void touch(Project& p) { p.seq = ++seq_; }
  bool dirty() const { return dirty_; }
  void markDirty() { dirty_ = true; }

 private:
  IStorage* storage_;
  std::vector<Project> projects_;
  uint32_t seq_ = 0;
  uint32_t idCounter_ = 0;
  bool dirty_ = false;
};

// Taie un sir UTF-8 la cel mult `maxBytes` fara a rupe un caracter.
std::string utf8Truncate(const std::string& s, size_t maxBytes);

}  // namespace hmi

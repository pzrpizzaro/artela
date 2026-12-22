// Opritor Digital HMI - mesajele protocolului v1.1 (PROTOCOL.md) vazute de afisaj.
// Doar decodare (controler -> afisaj) si construirea comenzilor (afisaj -> controler).
#pragma once
#include <cstdint>
#include <string>
#include <vector>

namespace hmi {

enum class DevState : uint8_t { Unknown, Boot, NeedsHoming, Homing, Idle, Moving, Jogging, EStop, Fault };
const char* toStr(DevState s);
DevState parseState(const char* s);

struct Status {
  DevState state = DevState::Unknown;
  double pos = 0;
  bool hasTarget = false;
  double target = 0;
  bool homed = false;
  bool confirmRequired = false;
  bool hasVin = false;
  double vin = 0;
  bool hasTemp = false;
  double temp = 0;
  bool hasEnc = false;
  double encPos = 0, encErr = 0;
  std::string msg;  // doar in fault/estop
};

// Subsetul din cfg folosit de afisaj (restul cheilor se ignora).
struct DevConfig {
  double minPos = 130, maxPos = 2130;
  double maxSpeed = 250, homingSpeed = 40;
  bool requireConfirm = false;
  std::string units = "mm";
  std::string installSide = "left";
};

struct Info {
  bool valid = false;
  std::string fw, hw, chipId;
  bool pro = false;
  int proto = 0;
  DevConfig cfg;
};

struct Ack {
  bool hasId = false;
  int32_t id = 0;
  bool ok = false;
  std::string err, msg;
};

enum class EventType : uint8_t { Unknown, Arrived, Homed, Limit, EStop, Stall, FollowingError, ConfirmPressed };
const char* toStr(EventType e);

struct Event {
  EventType type = EventType::Unknown;
  std::string name;  // `ev` ca text
  double pos = 0;
  bool hasPos = false;
  bool pending = true;  // confirmPressed
  std::string detail;   // sw / src
};

struct Incoming {
  enum class Kind : uint8_t { Invalid, Status, Info, Ack, Event, Log, SafetyLog, Other } kind = Kind::Invalid;
  Status status;
  Info info;
  Ack ack;
  bool ackHasCfg = false;
  DevConfig ackCfg;
  Event event;
  std::string logLevel, logMsg;
  std::vector<std::string> entries;
};

// Decodeaza o linie JSON primita. Kind::Invalid daca nu e un obiect JSON cu `t`.
Incoming parseIncoming(const std::string& line);

// Constructori de comenzi (fara `id`; Link adauga id-ul). Rezultat: obiect JSON compact.
std::string cmdHello(const std::string& token, const std::string& ver);
std::string cmdSimple(const char* t);  // ping, home, confirm, stop, estop, estopReset, jogStop, getConfig, getLog
std::string cmdMove(double pos, double speed = 0);
std::string cmdJog(double dist, double speed = 0);
std::string cmdJogStart(int dir, double speed = 0);

// Comenzile idempotente (se pot retrimite fara ack in 300 ms) — PROTOCOL.md.
bool isIdempotent(const std::string& t);

// Rotunjire la 3 zecimale (cotele trimise / afisate).
double round3(double v);

}  // namespace hmi

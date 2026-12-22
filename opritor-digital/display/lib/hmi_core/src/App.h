// Opritor Digital HMI - view-model + actiuni (fara Arduino, fara LVGL).
//
// Leaga Link (RS485) de starea afisata si de sesiunea de debitare:
//  * ultima stare a controlerului (status/info/cfg), evenimente, jurnal de siguranta;
//  * urmarirea unei mutari cerute de pe afisaj (MUTĂ -> [CONFIRM] -> în mișcare -> ajuns);
//  * sesiunea de debitare: proiect, ordinea pieselor, piesa curenta, contoare;
//  * jog tinut apasat (jogStart / keep-alive / jogStop).
// Reguli: nicio mutare nu porneste singura — doar la o atingere explicita; dupa pierderea
// legaturii mutarea urmarita se abandoneaza si se cere o noua atingere („Legătură pierdută”).
// Afisajul nu are rol de siguranta: CONFIRM fizic si E-STOP-ul raman pe controler.
// Thread-safety: apelantul serializeaza accesul (pe placa: un mutex intre task-ul RS485 si LVGL).
#pragma once
#include <cstdint>
#include <deque>
#include <string>
#include <vector>

#include "Cutting.h"
#include "Link.h"
#include "Messages.h"
#include "Projects.h"

namespace hmi {

enum class Phase : uint8_t { Ready, Sending, AwaitConfirm, Moving, Arrived, Error };
const char* toStr(Phase p);
enum class MoveSource : uint8_t { None, Exec, Manual };

struct MoveTracker {
  MoveSource src = MoveSource::None;
  Phase phase = Phase::Ready;
  double target = 0;
  int32_t cmdId = -1;
  std::string partId;  // pentru Exec: piesa pentru care s-a cerut mutarea
  std::string err;     // cod eroare (ack / eveniment)
  std::string errMsg;
};

// Motivul pentru care MUTĂ nu e permis acum (UI afiseaza textul tradus).
enum class Block : uint8_t { None, NoLink, NotHomed, Busy, EStop, Fault, OutOfRange, NoStep };

struct LogLine {
  uint32_t ms = 0;
  std::string text;
};

struct ExecState {
  std::string projectId;
  std::vector<std::string> order;  // partId in ordinea de executie (inghetata la start)
  int index = 0;
  int sessionCuts = 0;          // piese marcate taiate in aceasta sesiune
  double sessionLength = 0;     // mm debitati in aceasta sesiune
};

class App : public LinkListener {
 public:
  explicit App(IStorage* storage = nullptr, LinkOptions opt = LinkOptions{});

  Link& link() { return link_; }
  const Link& link() const { return link_; }
  ProjectStore& projects() { return store_; }
  const ProjectStore& projects() const { return store_; }

  // ---- intrari
  void onBytes(const uint8_t* data, size_t len, uint32_t nowMs) { now_ = nowMs; link_.onBytes(data, len, nowMs); }
  void onLine(const std::string& line, uint32_t nowMs) { now_ = nowMs; link_.onLine(line, nowMs); }
  void tick(uint32_t nowMs);
  uint32_t now() const { return now_; }
  void setToken(const std::string& t) { link_.setToken(t, now_); }

  // ---- stare pentru UI
  uint32_t version() const { return version_; }  // creste la orice schimbare
  LinkState linkState() const { return link_.state(); }
  bool online() const { return link_.online(); }
  bool linkLostNotice() const { return linkLostNotice_; }
  void clearLinkLostNotice() { linkLostNotice_ = false, ++version_; }
  bool haveStatus() const { return haveStatus_; }
  const Status& status() const { return status_; }
  const Info& info() const { return info_; }
  const DevConfig& cfg() const { return info_.cfg; }
  const MoveTracker& move() const { return move_; }
  const std::vector<std::string>& safetyLog() const { return safetyLog_; }
  bool safetyLogLoading() const { return safetyLogLoading_; }
  const std::deque<LogLine>& events() const { return events_; }
  const std::string& lastError() const { return lastErr_; }  // ultima comanda refuzata (cod)
  bool homed() const { return haveStatus_ && status_.homed; }
  bool holdActive() const { return holdActive_; }

  // ---- sesiunea de debitare
  bool startProject(const std::string& id);
  void stopProject();
  const Project* execProject() const;
  std::vector<CutStep> execSteps() const;
  const ExecState& exec() const { return exec_; }
  int execIndex() const { return exec_.index; }
  bool execAllDone() const;
  void execSetIndex(int i);
  void execNext() { execSetIndex(exec_.index + 1); }
  void execPrev() { execSetIndex(exec_.index - 1); }
  void execSkip();
  void execMarkDone(int delta);
  // Faza afisata pe ecranul Debitare pentru piesa curenta (inclusiv „ajuns” cand opritorul
  // e deja la cota, in repaus).
  Phase execPhase() const;
  Block execBlock() const;

  // ---- comenzi (intorc false daca nu s-au putut trimite)
  bool moveToStep();
  bool moveTo(double pos);  // ecranul Manual (tastatura numerica)
  bool confirm();
  bool cancelMove();  // stop + abandon
  bool stop();
  bool home();
  bool estopReset();
  bool jog(double dist);
  bool holdStart(int dir);
  void holdEnd();
  bool requestLog();
  Block moveBlock(double pos) const;
  Phase manualPhase() const;

 private:
  void onLinkState(LinkState from, LinkState to) override;
  void onMessage(const Incoming& m, uint32_t nowMs) override;
  void onResult(int32_t id, const std::string& type, const Ack& ack) override;
  void addEvent(const std::string& s);
  bool startMove(double pos, MoveSource src, const std::string& partId);
  int firstPending(int from, const std::vector<CutStep>& list) const;
  void changed() { ++version_; }

  Link link_;
  ProjectStore store_;
  uint32_t now_ = 0;
  uint32_t version_ = 0;
  bool haveStatus_ = false;
  Status status_;
  Info info_;
  MoveTracker move_;
  ExecState exec_;
  bool linkLostNotice_ = false;
  std::vector<std::string> safetyLog_;
  bool safetyLogLoading_ = false;
  std::deque<LogLine> events_;
  std::string lastErr_;
  bool holdActive_ = false;
  int32_t holdId_ = -1;
  uint32_t holdStartMs_ = 0;
  uint32_t dirtySinceMs_ = 0;
  bool dirtyPending_ = false;
};

}  // namespace hmi

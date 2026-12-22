#include "App.h"

#include <algorithm>
#include <cmath>

namespace hmi {

namespace {
constexpr double kNear = 0.05;  // mm: „la cota” (ca in aplicatie)
bool near(double a, double b) { return std::fabs(a - b) < kNear; }
bool active(Phase p) { return p == Phase::Sending || p == Phase::AwaitConfirm || p == Phase::Moving; }
constexpr uint32_t kHoldMaxMs = 60000;  // jog tinut apasat: oprire de siguranta dupa 60 s
constexpr uint32_t kSaveDelayMs = 1500;  // scriere in flash grupata (uzura)
constexpr size_t kMaxEvents = 40;
}  // namespace

const char* toStr(Phase p) {
  switch (p) {
    case Phase::Ready: return "ready";
    case Phase::Sending: return "sending";
    case Phase::AwaitConfirm: return "awaitConfirm";
    case Phase::Moving: return "moving";
    case Phase::Arrived: return "arrived";
    case Phase::Error: return "error";
  }
  return "?";
}

App::App(IStorage* storage, LinkOptions opt) : link_(opt), store_(storage) {
  link_.setListener(this);
  store_.load();
}

void App::tick(uint32_t nowMs) {
  now_ = nowMs;
  link_.tick(nowMs);
  if (holdActive_ && nowMs - holdStartMs_ > kHoldMaxMs) holdEnd();
  if (store_.dirty()) {
    if (!dirtyPending_) {
      dirtyPending_ = true;
      dirtySinceMs_ = nowMs;
    } else if (nowMs - dirtySinceMs_ >= kSaveDelayMs) {
      store_.save();
      dirtyPending_ = false;
    }
  } else {
    dirtyPending_ = false;
  }
}

void App::addEvent(const std::string& s) {
  events_.push_front(LogLine{now_, s});
  while (events_.size() > kMaxEvents) events_.pop_back();
  changed();
}

// ------------------------------------------------------------------ Link
void App::onLinkState(LinkState from, LinkState to) {
  if (from == LinkState::Online && to != LinkState::Online) {
    // regula: nimic nu se reia automat; o mutare urmarita se abandoneaza
    if (active(move_.phase)) {
      move_.phase = Phase::Ready;
      move_.src = MoveSource::None;
      move_.cmdId = -1;
    }
    linkLostNotice_ = true;
    holdActive_ = false;
    link_.setFastKeepAlive(false);
    safetyLogLoading_ = false;
    addEvent(to == LinkState::Lost ? "link lost" : std::string("link ") + toStr(to));
  }
  if (to == LinkState::Online) addEvent("link online");
  if (to == LinkState::AuthFailed) addEvent("AUTH");
  changed();
}

void App::onMessage(const Incoming& m, uint32_t nowMs) {
  now_ = nowMs;
  switch (m.kind) {
    case Incoming::Kind::Status: {
      const Status& s = m.status;
      status_ = s;
      haveStatus_ = true;
      if (active(move_.phase)) {
        const Phase before = move_.phase;
        if (s.confirmRequired) {
          move_.phase = Phase::AwaitConfirm;
        } else if (s.state == DevState::Moving) {
          move_.phase = Phase::Moving;
        } else if (s.state == DevState::EStop || s.state == DevState::Fault) {
          move_.phase = Phase::Error;
          move_.err = toStr(s.state);
          move_.errMsg = s.msg;
        } else if (s.state == DevState::Idle && before == Phase::Moving) {
          move_.phase = near(s.pos, move_.target) ? Phase::Arrived : Phase::Ready;  // ajuns / oprit
        } else if (s.state == DevState::Idle && before == Phase::AwaitConfirm) {
          move_.phase = near(s.pos, move_.target) ? Phase::Arrived : Phase::Ready;  // anulat (STOP)
        }
      }
      changed();
      break;
    }
    case Incoming::Kind::Info:
      info_ = m.info;
      if (info_.proto != 1) addEvent("proto != 1");
      changed();
      break;
    case Incoming::Kind::Ack:
      if (m.ackHasCfg) {
        info_.cfg = m.ackCfg;
        changed();
      }
      break;
    case Incoming::Kind::Event: {
      const Event& e = m.event;
      switch (e.type) {
        case EventType::Arrived:
          if (active(move_.phase) && (!e.hasPos || near(e.pos, move_.target))) move_.phase = Phase::Arrived;
          break;
        case EventType::ConfirmPressed:
          if (e.pending && move_.phase == Phase::AwaitConfirm) move_.phase = Phase::Moving;
          break;
        case EventType::EStop:
        case EventType::Limit:
        case EventType::Stall:
        case EventType::FollowingError:
          if (move_.phase != Phase::Ready) {
            move_.phase = Phase::Error;
            move_.err = e.name;
            move_.errMsg = e.detail;
          }
          break;
        default:
          break;
      }
      addEvent("event " + e.name + (e.detail.empty() ? "" : " " + e.detail));
      break;
    }
    case Incoming::Kind::Log:
      if (m.logLevel != "info") addEvent(m.logLevel + ": " + m.logMsg);
      break;
    case Incoming::Kind::SafetyLog:
      safetyLog_ = m.entries;
      safetyLogLoading_ = false;
      changed();
      break;
    default:
      break;
  }
}

void App::onResult(int32_t id, const std::string& type, const Ack& ack) {
  if (id == move_.cmdId) {
    move_.cmdId = -1;
    if (!ack.ok) {
      if (ack.err == "LINK") {
        move_.phase = Phase::Ready;
        move_.src = MoveSource::None;
      } else {
        move_.phase = Phase::Error;
        move_.err = ack.err;
        move_.errMsg = ack.msg;
      }
    } else if (move_.phase == Phase::Sending) {
      if ((haveStatus_ && status_.confirmRequired) || ack.msg.find("confirm") != std::string::npos)
        move_.phase = Phase::AwaitConfirm;
      else if (haveStatus_ && status_.state == DevState::Idle && near(status_.pos, move_.target))
        move_.phase = Phase::Arrived;
      else if (info_.cfg.requireConfirm)
        move_.phase = Phase::AwaitConfirm;
      else
        move_.phase = Phase::Moving;
    }
  }
  if (type == "jogStart" && id == holdId_) {
    holdId_ = -1;
    if (!ack.ok) {
      holdActive_ = false;
      link_.setFastKeepAlive(false);
    }
  }
  if (type == "getLog" && !ack.ok) safetyLogLoading_ = false;
  if (!ack.ok && ack.err != "LINK") {
    lastErr_ = ack.err;
    addEvent(type + ": " + ack.err + (ack.msg.empty() ? "" : " (" + ack.msg + ")"));
  }
  changed();
}

// ------------------------------------------------------------------ debitare
const Project* App::execProject() const { return exec_.projectId.empty() ? nullptr : store_.find(exec_.projectId); }

std::vector<CutStep> App::execSteps() const {
  const Project* p = execProject();
  if (!p) return {};
  const auto steps = buildSteps(p->parts, p->settings());
  std::vector<CutStep> out;
  for (const auto& id : exec_.order)
    for (const auto& s : steps)
      if (s.partId == id) out.push_back(s);
  // piesele adaugate dupa start merg la sfarsit
  for (const auto& s : steps)
    if (std::find(exec_.order.begin(), exec_.order.end(), s.partId) == exec_.order.end()) out.push_back(s);
  return out;
}

int App::firstPending(int from, const std::vector<CutStep>& list) const {
  const int n = static_cast<int>(list.size());
  for (int k = 0; k < n; ++k) {
    const int i = (from + k) % n;
    if (list[i].done < list[i].quantity) return i;
  }
  return -1;
}

bool App::startProject(const std::string& id) {
  const Project* p = store_.find(id);
  if (!p || p->parts.empty()) return false;
  if (exec_.projectId == id && !exec_.order.empty()) {  // reluare
    changed();
    return true;
  }
  const double from = haveStatus_ ? status_.pos : 0;
  const auto steps = sortSteps(buildSteps(p->parts, p->settings()), p->sort, from);
  exec_ = ExecState{};
  exec_.projectId = id;
  for (const auto& s : steps) exec_.order.push_back(s.partId);
  const int i = firstPending(0, execSteps());
  exec_.index = std::max(0, i);
  if (move_.src == MoveSource::Exec && !active(move_.phase)) move_ = MoveTracker{};
  changed();
  return true;
}

void App::stopProject() {
  exec_ = ExecState{};
  changed();
}

bool App::execAllDone() const {
  const auto steps = execSteps();
  if (steps.empty()) return false;
  for (const auto& s : steps)
    if (s.done < s.quantity) return false;
  return true;
}

void App::execSetIndex(int i) {
  const int n = static_cast<int>(execSteps().size());
  if (n == 0) return;
  exec_.index = std::max(0, std::min(n - 1, i));
  if (move_.src == MoveSource::Exec && !active(move_.phase)) move_ = MoveTracker{};
  changed();
}

void App::execSkip() {
  const auto steps = execSteps();
  if (steps.empty()) return;
  const int nxt = firstPending(exec_.index + 1, steps);
  execSetIndex(nxt >= 0 && nxt != exec_.index ? nxt : exec_.index + 1);
}

void App::execMarkDone(int delta) {
  Project* p = store_.find(exec_.projectId);
  auto steps = execSteps();
  if (!p || exec_.index >= static_cast<int>(steps.size())) return;
  const CutStep& s = steps[exec_.index];
  for (auto& part : p->parts) {
    if (part.id != s.partId) continue;
    const int done = std::max(0, std::min(part.quantity, part.done + (delta > 0 ? 1 : -1)));
    if (done == part.done) return;
    part.done = done;
    store_.touch(*p);
    store_.markDirty();
    if (delta > 0) {
      ++exec_.sessionCuts;
      exec_.sessionLength += s.cut;
    } else if (exec_.sessionCuts > 0) {
      --exec_.sessionCuts;
      exec_.sessionLength = std::max(0.0, exec_.sessionLength - s.cut);
    }
    if (delta > 0 && done >= part.quantity) {
      // piesa terminata: se selecteaza urmatoarea, dar opritorul NU se misca singur
      const auto after = execSteps();
      const int nxt = firstPending(exec_.index + 1, after);
      if (nxt >= 0) {
        exec_.index = nxt;
        if (!active(move_.phase)) move_ = MoveTracker{};
      }
    }
    changed();
    return;
  }
}

Phase App::execPhase() const {
  const auto steps = execSteps();
  if (exec_.index >= static_cast<int>(steps.size())) return Phase::Ready;
  const CutStep& s = steps[exec_.index];
  const bool atTarget = online() && haveStatus_ && status_.homed && status_.state == DevState::Idle &&
                        near(status_.pos, s.position);
  if (move_.src == MoveSource::Exec && move_.partId == s.partId && move_.phase != Phase::Ready) {
    if (move_.phase == Phase::Arrived && !atTarget) return Phase::Ready;
    return move_.phase;
  }
  return atTarget ? Phase::Arrived : Phase::Ready;
}

Phase App::manualPhase() const {
  if (move_.src != MoveSource::Manual) return Phase::Ready;
  return move_.phase;
}

Block App::moveBlock(double pos) const {
  if (!online() || !haveStatus_) return Block::NoLink;
  if (status_.state == DevState::EStop) return Block::EStop;
  if (status_.state == DevState::Fault) return Block::Fault;
  if (!status_.homed) return Block::NotHomed;
  if (status_.state != DevState::Idle || active(move_.phase)) return Block::Busy;
  if (info_.valid && (pos < info_.cfg.minPos - 1e-6 || pos > info_.cfg.maxPos + 1e-6)) return Block::OutOfRange;
  return Block::None;
}

Block App::execBlock() const {
  const auto steps = execSteps();
  if (exec_.index >= static_cast<int>(steps.size())) return Block::NoStep;
  return moveBlock(steps[exec_.index].position);
}

// ------------------------------------------------------------------ comenzi
bool App::startMove(double pos, MoveSource src, const std::string& partId) {
  if (moveBlock(pos) != Block::None) return false;
  const int32_t id = link_.send(cmdMove(pos), now_);
  if (id < 0) return false;
  move_ = MoveTracker{};
  move_.src = src;
  move_.phase = Phase::Sending;
  move_.target = round3(pos);
  move_.cmdId = id;
  move_.partId = partId;
  linkLostNotice_ = false;  // atingerea noua confirma ca operatorul a vazut pierderea
  changed();
  return true;
}

bool App::moveToStep() {
  const auto steps = execSteps();
  if (exec_.index >= static_cast<int>(steps.size())) return false;
  return startMove(steps[exec_.index].position, MoveSource::Exec, steps[exec_.index].partId);
}

bool App::moveTo(double pos) { return startMove(pos, MoveSource::Manual, ""); }

bool App::confirm() {
  if (!online() || move_.phase != Phase::AwaitConfirm) return false;
  return link_.send(cmdSimple("confirm"), now_) >= 0;
}

bool App::cancelMove() {
  const bool ok = stop();
  if (move_.phase != Phase::Ready) {
    move_.phase = Phase::Ready;
    move_.src = MoveSource::None;
    move_.cmdId = -1;
  }
  changed();
  return ok;
}

bool App::stop() {
  if (!online()) return false;
  if (holdActive_) {
    holdActive_ = false;
    link_.setFastKeepAlive(false);
  }
  if (move_.phase == Phase::Sending || move_.phase == Phase::AwaitConfirm) {
    move_.phase = Phase::Ready;
    move_.src = MoveSource::None;
    move_.cmdId = -1;
  }
  changed();
  return link_.send(cmdSimple("stop"), now_) >= 0;
}

bool App::home() {
  if (!online() || !haveStatus_) return false;
  if (status_.state == DevState::EStop || status_.state == DevState::Fault) return false;
  return link_.send(cmdSimple("home"), now_) >= 0;
}

bool App::estopReset() {
  if (!online()) return false;
  return link_.send(cmdSimple("estopReset"), now_) >= 0;
}

bool App::jog(double dist) {
  if (!online() || !haveStatus_ || dist == 0) return false;
  if (status_.state != DevState::Idle && status_.state != DevState::NeedsHoming) return false;
  return link_.send(cmdJog(dist), now_) >= 0;
}

bool App::holdStart(int dir) {
  if (!online() || !haveStatus_ || holdActive_ || dir == 0) return false;
  if (status_.state != DevState::Idle && status_.state != DevState::NeedsHoming) return false;
  const double speed = status_.homed ? std::min(60.0, info_.cfg.maxSpeed) : std::min(20.0, info_.cfg.homingSpeed);
  const int32_t id = link_.send(cmdJogStart(dir, speed), now_);
  if (id < 0) return false;
  holdId_ = id;
  holdActive_ = true;
  holdStartMs_ = now_;
  link_.setFastKeepAlive(true);  // ping in fiecare fereastra: watchdog-ul jog (500 ms)
  changed();
  return true;
}

void App::holdEnd() {
  if (!holdActive_) return;
  holdActive_ = false;
  link_.setFastKeepAlive(false);
  if (online()) link_.send(cmdSimple("jogStop"), now_);
  changed();
}

bool App::requestLog() {
  if (!online()) return false;
  if (link_.send(cmdSimple("getLog"), now_) < 0) return false;
  safetyLogLoading_ = true;
  changed();
  return true;
}

}  // namespace hmi

#include "Link.h"

#include <ArduinoJson.h>

#include <algorithm>
#include <vector>

namespace hmi {

const char* toStr(LinkState s) {
  switch (s) {
    case LinkState::Offline: return "offline";
    case LinkState::Connecting: return "connecting";
    case LinkState::AuthFailed: return "authFailed";
    case LinkState::Online: return "online";
    case LinkState::Lost: return "lost";
  }
  return "?";
}

void Link::setState(LinkState s) {
  if (s == state_) return;
  const LinkState from = state_;
  state_ = s;
  if (listener_) listener_->onLinkState(from, s);
}

void Link::setToken(const std::string& token, uint32_t nowMs) {
  token_ = token;
  // sesiune noua cu tokenul nou: comenzile in curs se abandoneaza
  if (state_ == LinkState::Online) failAll("LINK");
  windowValid_ = false;
  helloNow_ = true;
  helloSent_ = false;
  if (state_ != LinkState::Lost) setState(LinkState::Offline);
  tick(nowMs);
}

uint32_t Link::txDurationMs(size_t n) const {
  // 8N1 = 10 biti / octet, + '\n'
  const uint64_t bits = static_cast<uint64_t>(n + 1) * 10u;
  return static_cast<uint32_t>((bits * 1000u + opt_.baud - 1) / opt_.baud);
}

bool Link::windowOpen(uint32_t nowMs, size_t lineBytes) const {
  if (!windowValid_ || windowUsed_) return false;
  return (nowMs - lastStatusMs_) + txDurationMs(lineBytes) <= opt_.windowMs;
}

size_t Link::inFlight() const {
  size_t n = 0;
  for (const auto& kv : pending_)
    if (kv.second.tries > 0) ++n;
  return n;
}

int32_t Link::nextId() {
  if (++idCounter_ >= 1000000000) idCounter_ = 1;
  return idCounter_;
}

void Link::transmit(const std::string& line, uint32_t nowMs) {
  if (!txLineValid(line)) return;  // nu se intampla: comenzile sunt construite intern
  lastTxMs_ = nowMs;
  ++stats_.txLines;
  if (tx_) tx_(line + "\n");
}

void Link::onBytes(const uint8_t* data, size_t len, uint32_t nowMs) {
  for (size_t i = 0; i < len; ++i) {
    const LineFramer::Result r = framer_.feed(data[i]);
    if (r == LineFramer::Result::Line) onLine(framer_.line(), nowMs);
  }
}

void Link::onLine(const std::string& line, uint32_t nowMs) {
  const Incoming in = parseIncoming(line);
  if (in.kind == Incoming::Kind::Invalid) {
    ++stats_.rxInvalid;
    return;
  }
  ++stats_.rxLines;
  lastRxMs_ = nowMs;
  everRx_ = true;
  if (in.kind == Incoming::Kind::Status) {
    ++stats_.rxStatus;
    lastStatusMs_ = nowMs;
    windowValid_ = true;
    windowUsed_ = false;
  }
  if (in.kind == Incoming::Kind::Ack) {
    const Ack& a = in.ack;
    if (a.hasId && a.id == helloId_ && helloSent_) {
      helloSent_ = false;
      helloId_ = -1;
      stats_.lastRttMs = nowMs - helloAt_;
      if (a.ok) {
        setState(LinkState::Online);
      } else {
        ++stats_.authFails;
        authFailAt_ = nowMs;
        setState(LinkState::AuthFailed);
      }
    } else if (a.hasId) {
      const bool sessionGone = !a.ok && a.err == "AUTH" && state_ == LinkState::Online;
      finish(a.id, a);
      if (sessionGone) {  // controlerul a inchis sesiunea (ex.: > 1 s fara linii de la noi)
        failAll("LINK");
        helloNow_ = true;
        helloSent_ = false;
        windowValid_ = false;
        setState(LinkState::Offline);
        tick(nowMs);
      }
    }
  }
  if (listener_) listener_->onMessage(in, nowMs);
  // raspunde cat mai repede in fereastra deschisa de acest status
  if (in.kind == Incoming::Kind::Status && state_ == LinkState::Online) trySendInWindow(nowMs);
}

void Link::sendHello(uint32_t nowMs) {
  helloId_ = nextId();
  JsonDocument d;
  deserializeJson(d, cmdHello(token_, ver_));
  d["id"] = helloId_;
  std::string line;
  serializeJson(d, line);
  helloAt_ = nowMs;
  helloSent_ = true;
  helloNow_ = false;
  // Inainte de autentificare controlerul nu trimite status => nu exista fereastra; magistrala
  // e libera (controlerul tace). Daca totusi exista o fereastra deschisa, o folosim.
  if (windowOpen(nowMs, line.size()))
    windowUsed_ = true;
  else
    ++stats_.outOfWindow;
  transmit(line, nowMs);
  // „Legătură pierdută” ramane afisat pana la reconectare
  if (state_ != LinkState::Lost) setState(LinkState::Connecting);
}

void Link::tick(uint32_t nowMs) {
  // 1) legatura pierduta
  if (state_ == LinkState::Online && nowMs - lastRxMs_ > opt_.lostMs) {
    ++stats_.lostCount;
    windowValid_ = false;
    failAll("LINK");
    helloNow_ = true;
    setState(LinkState::Lost);
  }
  // 2) hello fara raspuns
  if (helloSent_ && nowMs - helloAt_ > opt_.connectTimeoutMs) {
    helloSent_ = false;
    helloId_ = -1;
    if (state_ == LinkState::Connecting) setState(LinkState::Offline);
  }
  // 3) hello periodic
  if (state_ == LinkState::Offline || state_ == LinkState::Lost) {
    if (!helloSent_ && (helloNow_ || nowMs - helloAt_ >= opt_.helloEveryMs)) sendHello(nowMs);
    return;
  }
  if (state_ == LinkState::AuthFailed) {
    if (helloNow_ || nowMs - authFailAt_ >= opt_.authRetryMs) sendHello(nowMs);
    return;
  }
  if (state_ == LinkState::Connecting) return;
  if (state_ != LinkState::Online) return;
  // 4) comenzi fara ack
  std::vector<int32_t> failed;
  for (auto& kv : pending_) {
    Pending& p = kv.second;
    if (p.tries == 0 || p.queued || nowMs - p.sentAt < opt_.ackTimeoutMs) continue;
    if (p.idempotent && p.tries <= opt_.maxRetries) {
      p.queued = true;
      queue_.push_front(kv.first);
      ++stats_.retries;
    } else {
      failed.push_back(kv.first);
    }
  }
  for (int32_t id : failed) {
    ++stats_.timeouts;
    Ack a;
    a.hasId = true;
    a.id = id;
    a.ok = false;
    a.err = "TIMEOUT";
    finish(id, a);
  }
  // 5) transmisie in fereastra
  trySendInWindow(nowMs);
}

bool Link::trySendInWindow(uint32_t nowMs) {
  if (!windowValid_ || windowUsed_) return false;
  if (!queue_.empty()) {
    const int32_t id = queue_.front();
    auto it = pending_.find(id);
    if (it == pending_.end()) {
      queue_.pop_front();
      return trySendInWindow(nowMs);
    }
    Pending& p = it->second;
    if (!windowOpen(nowMs, p.line.size())) return false;  // asteapta fereastra urmatoare
    queue_.pop_front();
    p.queued = false;
    p.sentAt = nowMs;
    ++p.tries;
    windowUsed_ = true;
    transmit(p.line, nowMs);
    return true;
  }
  if (fastKeepAlive_ || nowMs - lastTxMs_ >= opt_.pingEveryMs) {
    static const std::string kPing = "{\"t\":\"ping\"}";
    if (!windowOpen(nowMs, kPing.size())) return false;
    windowUsed_ = true;
    ++stats_.txPings;
    transmit(kPing, nowMs);
    return true;
  }
  return false;
}

int32_t Link::send(const std::string& cmdJson, uint32_t nowMs) {
  if (state_ != LinkState::Online) return -1;
  JsonDocument d;
  if (deserializeJson(d, cmdJson) || !d.is<JsonObject>()) return -1;
  Pending p;
  p.type = d["t"] | "";
  if (p.type.empty()) return -1;
  const int32_t id = nextId();
  d["id"] = id;
  serializeJson(d, p.line);
  if (!txLineValid(p.line)) return -1;
  p.idempotent = isIdempotent(p.type);
  p.queued = true;
  const bool urgent = p.type == "stop" || p.type == "estop" || p.type == "jogStop";
  pending_[id] = std::move(p);
  if (urgent)
    queue_.push_front(id);
  else
    queue_.push_back(id);
  trySendInWindow(nowMs);
  return id;
}

void Link::dropQueued(const std::string& type) {
  for (auto it = queue_.begin(); it != queue_.end();) {
    auto p = pending_.find(*it);
    if (p != pending_.end() && p->second.type == type && p->second.tries == 0) {
      pending_.erase(p);
      it = queue_.erase(it);
    } else {
      ++it;
    }
  }
}

void Link::finish(int32_t id, const Ack& a) {
  auto it = pending_.find(id);
  if (it == pending_.end()) return;  // ack duplicat (dupa o retrimitere) sau necunoscut
  const std::string type = it->second.type;
  stats_.lastRttMs = lastRxMs_ - it->second.sentAt;
  pending_.erase(it);
  queue_.erase(std::remove(queue_.begin(), queue_.end(), id), queue_.end());
  if (listener_) listener_->onResult(id, type, a);
}

void Link::failAll(const char* err) {
  std::map<int32_t, Pending> old;
  old.swap(pending_);
  queue_.clear();
  for (auto& kv : old) {
    Ack a;
    a.hasId = true;
    a.id = kv.first;
    a.ok = false;
    a.err = err;
    if (listener_) listener_->onResult(kv.first, kv.second.type, a);
  }
}

}  // namespace hmi

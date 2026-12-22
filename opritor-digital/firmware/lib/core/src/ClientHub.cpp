#include "ClientHub.h"

namespace opritor {

ClientHub::ClientHub(Protocol& proto, PositionController& ctl) : proto_(proto), ctl_(ctl) {}

void ClientHub::connect(uint32_t id, const ChannelOptions& opt, uint32_t nowMs) {
  Client& c = clients_[id];
  c = Client{};
  c.session.id = id;
  c.opt = opt;
  c.lastRxMs = nowMs;
  c.lastStatusMs = nowMs;
}

void ClientHub::disconnect(uint32_t id) {
  if (!clients_.erase(id)) return;
  if (proto_.motionOwner() == id) {
    proto_.clearMotionOwner();
    ctl_.clientDisconnected();
  }
}

bool ClientHub::authed(uint32_t id) const {
  auto it = clients_.find(id);
  return it != clients_.end() && (it->second.session.authed || !proto_.authRequired());
}

bool ClientHub::anyAuthed() const {
  for (const auto& kv : clients_)
    if (kv.second.session.authed || !proto_.authRequired()) return true;
  return false;
}

void ClientHub::receive(uint32_t id, const std::string& text, uint32_t nowMs) {
  auto it = clients_.find(id);
  if (it == clients_.end()) return;
  const bool valid = proto_.handle(
      text, [this, id](const std::string& s) { out(id, s); }, &it->second.session);
  // handle() poate deconecta indirect alti clienti? nu: iteratorul ramane valid
  if (valid) it->second.lastRxMs = nowMs;
}

void ClientHub::receiveBytes(uint32_t id, const uint8_t* data, size_t len, const ChannelOptions& opt,
                             uint32_t nowMs) {
  if (!connected(id)) connect(id, opt, nowMs);
  for (size_t i = 0; i < len; ++i) {
    auto it = clients_.find(id);
    if (it == clients_.end()) return;
    switch (it->second.framer.feed(data[i])) {
      case LineFramer::Result::None: break;
      case LineFramer::Result::Line: {
        const std::string line = it->second.framer.line();
        receive(id, line, nowMs);
        break;
      }
      case LineFramer::Result::Oversize:
        out(id, Protocol::buildAck(0, false, ErrorCode::BAD_REQUEST, "linie prea lunga (max 512 octeti)"));
        break;
      case LineFramer::Result::Garbage:
        out(id, Protocol::buildAck(0, false, ErrorCode::BAD_REQUEST, "JSON invalid"));
        break;
    }
  }
}

void ClientHub::broadcast(const std::string& text) {
  for (const auto& kv : clients_)
    if (kv.second.session.authed || !proto_.authRequired()) out(kv.first, text);
}

void ClientHub::tick(uint32_t nowMs) {
  // termene de inactivitate (RS485: nicio linie valida > 1 s => legatura pierduta)
  for (auto it = clients_.begin(); it != clients_.end();) {
    const uint32_t id = it->first;
    const Client& c = it->second;
    ++it;
    if (c.opt.idleTimeoutMs && nowMs - c.lastRxMs > c.opt.idleTimeoutMs) disconnect(id);
  }
  const bool dirty = proto_.takeStatusDirty();
  std::string status;
  for (auto& kv : clients_) {
    Client& c = kv.second;
    if (!(c.session.authed || !proto_.authRequired())) continue;
    if (dirty || nowMs - c.lastStatusMs >= c.opt.statusPeriodMs) {
      if (status.empty()) status = proto_.buildStatus();
      c.lastStatusMs = nowMs;
      out(kv.first, status);
    }
  }
}

}  // namespace opritor

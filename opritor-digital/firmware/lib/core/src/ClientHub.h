// Opritor Digital - clienti multipli peste orice transport (WebSocket, RS485, ...).
//
// Nucleul ramane independent de transport: fiecare canal/conexiune are un id de client
// (uint32_t, 0 rezervat). ClientHub tine sesiunile (autentificare per client), trimite
// status periodic cu perioada proprie fiecarui canal (implicit 10 Hz pe ambele) si
// imediat la schimbare, difuzeaza event/log doar clientilor autentificati si trateaza
// deconectarea: explicita (WebSocket) sau prin tacere > idleTimeoutMs (RS485: 1 s).
// Deconectarea clientului care a comandat ultima miscare (move/jog/jogStart/home/confirm)
// opreste jog-ul continuu si anuleaza miscarea in asteptare (PROTOCOL.md, regula 9);
// deconectarea altui client nu afecteaza miscarea.
#pragma once
#include <cstdint>
#include <functional>
#include <map>
#include <string>

#include "LineFramer.h"
#include "PositionController.h"
#include "Protocol.h"

namespace opritor {

struct ChannelOptions {
  uint32_t statusPeriodMs = 100;  // status periodic
  uint32_t idleTimeoutMs = 0;     // 0 = fara (conexiune cu deconectare explicita)
};

class ClientHub {
 public:
  using SendFn = std::function<void(uint32_t client, const std::string& text)>;

  ClientHub(Protocol& proto, PositionController& ctl);

  // Functia de trimitere catre transport (apelata din acelasi task).
  void setSender(SendFn fn) { send_ = std::move(fn); }

  void connect(uint32_t id, const ChannelOptions& opt, uint32_t nowMs);
  void disconnect(uint32_t id);
  bool connected(uint32_t id) const { return clients_.count(id) != 0; }
  bool authed(uint32_t id) const;
  bool anyAuthed() const;
  size_t count() const { return clients_.size(); }

  // Un mesaj complet de la client (cadru WebSocket sau linie RS485).
  // Un mesaj JSON valid reimprospateaza termenul de inactivitate.
  void receive(uint32_t id, const std::string& text, uint32_t nowMs);
  // Octeti bruti de pe un canal serial: incadrare pe linii (LineFramer). Linie > 512 octeti
  // / binara => ack BAD_REQUEST. Un canal necunoscut se conecteaza automat cu `opt`.
  void receiveBytes(uint32_t id, const uint8_t* data, size_t len, const ChannelOptions& opt, uint32_t nowMs);

  // Difuzare catre toti clientii autentificati (event, log).
  void broadcast(const std::string& text);
  // Apelat periodic (1 kHz): termene de inactivitate + status (la schimbare / periodic).
  void tick(uint32_t nowMs);

 private:
  struct Client {
    Session session;
    ChannelOptions opt;
    uint32_t lastRxMs = 0;
    uint32_t lastStatusMs = 0;
    LineFramer framer;
  };
  void out(uint32_t id, const std::string& s) {
    if (send_) send_(id, s);
  }

  Protocol& proto_;
  PositionController& ctl_;
  SendFn send_;
  std::map<uint32_t, Client> clients_;
};

}  // namespace opritor

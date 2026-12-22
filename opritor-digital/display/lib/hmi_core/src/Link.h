// Opritor Digital HMI - legatura RS485 cu controlerul (PROTOCOL.md, „Transporturi”, RS485).
//
// Reguli implementate:
//  * Controlerul este MASTER: trimite `status` la 10 Hz (si la fiecare schimbare). Afisajul
//    transmite CEL MULT o linie si doar in fereastra de 50 ms de dupa fiecare linie `status`
//    primita; o linie incepe doar daca se termina tot in fereastra (durata la 115200 baud).
//  * Inainte de autentificare controlerul nu trimite nimic (nici status), deci `hello` se trimite
//    nesolicitat, cel mult o data pe secunda (magistrala e libera: controlerul tace).
//  * hello + token: ack ok => Online (urmeaza `info`); ack AUTH => AuthFailed (reincercare rara).
//  * Legatura pierduta: nicio linie valida > 1 s => Lost; coada se goleste, comenzile in curs
//    esueaza cu err "LINK", se reia `hello`. Mutarile NU se reiau niciodata automat.
//  * Keep-alive: `ping` (fara id, fara raspuns) cand nu e altceva de trimis, cel putin la 300 ms;
//    in timpul jog-ului tinut apasat (`fastKeepAlive`) in fiecare fereastra (watchdog 500 ms).
//  * O comanda fara ack in 300 ms se retrimite (acelasi id) doar daca e idempotenta
//    (move, stop, jogStop, estop, confirm, ping, getConfig); altfel esueaza cu err "TIMEOUT".
//  * stop / estop / jogStop sar in fata cozii.
// Fara Arduino: timpul (ms) si transmisia vin din exterior => testabil nativ.
#pragma once
#include <cstdint>
#include <deque>
#include <functional>
#include <map>
#include <string>

#include "Framer.h"
#include "Messages.h"

namespace hmi {

enum class LinkState : uint8_t {
  Offline,     // nicio legatura inca (se trimite hello periodic)
  Connecting,  // hello trimis, se asteapta ack
  AuthFailed,  // token gresit / lipsa
  Online,      // autentificat, status primit
  Lost,        // a fost Online, apoi > 1 s fara linii valide (se reia hello)
};
const char* toStr(LinkState s);

struct LinkOptions {
  uint32_t baud = 115200;
  uint32_t windowMs = 50;      // fereastra de transmisie dupa un status
  uint32_t lostMs = 1000;      // legatura pierduta
  uint32_t ackTimeoutMs = 300;  // retrimitere comenzi idempotente
  uint8_t maxRetries = 3;
  uint32_t pingEveryMs = 300;   // keep-alive (controlerul inchide sesiunea dupa 1 s)
  uint32_t helloEveryMs = 1000;  // hello nesolicitat cand nu e legatura
  uint32_t authRetryMs = 5000;   // dupa AUTH
  uint32_t connectTimeoutMs = 600;  // hello fara raspuns
};

struct LinkStats {
  uint32_t rxLines = 0, rxInvalid = 0, rxStatus = 0;
  uint32_t txLines = 0, txPings = 0, retries = 0, timeouts = 0;
  uint32_t lostCount = 0, authFails = 0;
  uint32_t lastRttMs = 0;
  uint32_t outOfWindow = 0;  // linii nesolicitate (doar hello inainte de autentificare)
};

class LinkListener {
 public:
  virtual ~LinkListener() = default;
  virtual void onLinkState(LinkState /*from*/, LinkState /*to*/) {}
  // Orice mesaj valid de la controler (status, info, event, log, safetyLog, ack)
  virtual void onMessage(const Incoming& /*m*/, uint32_t /*nowMs*/) {}
  // Rezultatul unei comenzi trimise cu send(): ack de la controler sau esec local
  // (err "TIMEOUT" = fara ack, "LINK" = legatura pierduta / sesiune inchisa).
  virtual void onResult(int32_t /*id*/, const std::string& /*type*/, const Ack& /*ack*/) {}
};

class Link {
 public:
  using TxFn = std::function<void(const std::string& bytes)>;  // linia + '\n'

  explicit Link(LinkOptions opt = LinkOptions{}) : opt_(opt) {}

  void setTx(TxFn fn) { tx_ = std::move(fn); }
  void setListener(LinkListener* l) { listener_ = l; }
  void setVersion(const std::string& v) { ver_ = v; }
  // Token nou => sesiunea se reia (hello imediat la urmatorul tick).
  void setToken(const std::string& token, uint32_t nowMs);
  const std::string& token() const { return token_; }

  // Octeti bruti de pe UART.
  void onBytes(const uint8_t* data, size_t len, uint32_t nowMs);
  // O linie completa (fara '\n').
  void onLine(const std::string& line, uint32_t nowMs);
  // Apelat des (>= 200 Hz): termene, retrimiteri, transmisie in fereastra.
  void tick(uint32_t nowMs);

  // Pune o comanda in coada (JSON fara `id`). Intoarce id-ul alocat sau -1 daca nu e
  // autentificat (comanda nu se trimite; Online e obligatoriu, in afara de hello).
  int32_t send(const std::string& cmdJson, uint32_t nowMs);
  // Anuleaza comenzile de un anumit tip inca netransmise (ex.: un jog dublu).
  void dropQueued(const std::string& type);

  void setFastKeepAlive(bool on) { fastKeepAlive_ = on; }
  LinkState state() const { return state_; }
  bool online() const { return state_ == LinkState::Online; }
  const LinkStats& stats() const { return stats_; }
  const LineFramer& framer() const { return framer_; }
  size_t queued() const { return queue_.size(); }
  size_t inFlight() const;
  uint32_t lastRxMs() const { return lastRxMs_; }
  // Fereastra de transmisie deschisa acum? (pentru teste / diagnoza)
  bool windowOpen(uint32_t nowMs, size_t lineBytes = 0) const;
  // Durata transmisiei unei linii de n octeti (+ '\n'), in ms, rotunjita in sus.
  uint32_t txDurationMs(size_t n) const;

 private:
  struct Pending {
    std::string type;
    std::string line;  // cu id
    uint32_t sentAt = 0;
    uint8_t tries = 0;  // de cate ori a fost transmisa
    bool idempotent = false;
    bool queued = false;
  };

  void setState(LinkState s);
  void transmit(const std::string& line, uint32_t nowMs);
  bool trySendInWindow(uint32_t nowMs);
  void sendHello(uint32_t nowMs);
  void failAll(const char* err);
  void finish(int32_t id, const Ack& a);
  int32_t nextId();

  LinkOptions opt_;
  TxFn tx_;
  LinkListener* listener_ = nullptr;
  LineFramer framer_;
  std::string token_;
  std::string ver_ = "1.0.0";
  LinkState state_ = LinkState::Offline;
  LinkStats stats_;

  uint32_t lastRxMs_ = 0;      // ultima linie valida
  bool everRx_ = false;
  uint32_t lastStatusMs_ = 0;  // inceputul ferestrei
  bool windowValid_ = false;
  bool windowUsed_ = true;
  uint32_t lastTxMs_ = 0;
  uint32_t helloAt_ = 0;
  bool helloSent_ = false;
  int32_t helloId_ = -1;
  uint32_t authFailAt_ = 0;
  bool helloNow_ = true;
  bool fastKeepAlive_ = false;

  int32_t idCounter_ = 0;
  std::map<int32_t, Pending> pending_;
  std::deque<int32_t> queue_;
};

}  // namespace hmi

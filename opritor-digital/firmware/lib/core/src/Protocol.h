// Opritor Digital - protocol WebSocket JSON (PROTOCOL.md): parsare, dispecerizare
// catre PositionController si construirea mesajelor status/ack/event/info/log.
#pragma once
#include <ArduinoJson.h>

#include <cmath>
#include <functional>
#include <string>
#include <vector>

#include "Config.h"
#include "PositionController.h"

namespace opritor {

// Servicii furnizate de platforma (NVS, licenta, identificare).
class IDeviceServices {
 public:
  virtual ~IDeviceServices() = default;
  virtual std::string chipId() const = 0;
  virtual std::string fwVersion() const = 0;
  virtual std::string hwVersion() const = 0;
  virtual bool isPro() const = 0;
  // Verifica si (daca e valida) persista cheia. true = Pro activat.
  virtual bool activateLicense(const std::string& key) = 0;
  virtual void saveConfig(const Config& cfg) = 0;
  // Jurnal local al evenimentelor de siguranta (cele mai noi la final).
  virtual std::vector<std::string> safetyLog() const { return {}; }
  // Tensiunea de alimentare [V] (NAN = necunoscuta)
  virtual float vinVolts() const { return NAN; }
};

// Starea unei conexiuni (un client: WebSocket, RS485, ...). `id` = id-ul clientului
// in ClientHub (0 = necunoscut / client unic).
struct Session {
  bool authed = false;
  uint32_t id = 0;
};

class Protocol : public IControllerListener {
 public:
  using SendFn = std::function<void(const std::string&)>;
  static constexpr int kProtocolVersion = 1;

  Protocol(PositionController& ctl, Config& cfg, IDeviceServices& svc);

  // Mesajele catre toti clientii (event, log, status la schimbare).
  void setBroadcast(SendFn fn) { broadcast_ = std::move(fn); }

  // Token de imperechere. Gol = autentificare dezactivata (doar teste/dezvoltare).
  // Cu token setat, un client trebuie sa trimita intai {"t":"hello","token":"..."};
  // pana atunci sunt permise doar hello si ping (restul => ack err AUTH).
  void setAuthToken(std::string token) { token_ = std::move(token); }
  bool authRequired() const { return !token_.empty(); }

  // Proceseaza un mesaj primit; raspunsurile directe (ack, info) merg pe `reply`.
  // Intoarce true daca mesajul era un obiect JSON valid (orice `t`).
  bool handle(const char* data, size_t len, const SendFn& reply, Session* session = nullptr);
  bool handle(const std::string& s, const SendFn& reply, Session* session = nullptr) {
    return handle(s.data(), s.size(), reply, session);
  }

  // Clientul (Session::id) care a pornit ultima miscare acceptata (move, jog, jogStart,
  // home, confirm). Deconectarea lui opreste jog-ul / anuleaza miscarea in asteptare.
  uint32_t motionOwner() const { return motionOwner_; }
  void clearMotionOwner() { motionOwner_ = 0; }

  std::string buildStatus() const;
  std::string buildInfo() const;
  static std::string buildAck(long id, bool hasId, ErrorCode err, const std::string& msg = "");
  static std::string buildLog(LogLevel lvl, const char* msg);
  std::string buildEvent(const ControllerEvent& e) const;

  // true daca starea s-a schimbat de la ultimul apel (pentru status imediat)
  bool takeStatusDirty() {
    bool d = statusDirty_;
    statusDirty_ = false;
    return d;
  }
  void markStatusDirty() { statusDirty_ = true; }

  // IControllerListener
  void onEvent(const ControllerEvent& e) override;
  void onLog(LogLevel lvl, const char* msg) override;
  void onStateChanged(State from, State to) override;

  static const char* defaultMessage(ErrorCode e);

 private:
  void send(const SendFn& fn, const std::string& s) const {
    if (fn) fn(s);
  }

  PositionController& ctl_;
  Config& cfg_;
  IDeviceServices& svc_;
  SendFn broadcast_;
  bool statusDirty_ = true;
  std::string token_;
  uint32_t motionOwner_ = 0;
};

}  // namespace opritor

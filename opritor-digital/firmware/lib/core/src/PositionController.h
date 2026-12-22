// Opritor Digital - automat de stare pentru axa opritorului (PROTOCOL.md).
//
// Conventii:
//  * pasi "logici" = pozitia fetei opritorului in pasi, 0 = punctul de comutare
//    al senzorului home (dupa referentiere). pos_mm = homeOffset + pasi/stepsPerMm
//  * pozitia motorului (IStepper) = pasi logici + compensare joc (backlash) cand
//    ultima miscare a fost impotriva approachDir.
//  * Toate verificarile de siguranta sunt facute aici, nu in aplicatie.
#pragma once
#include <cmath>
#include <cstdint>
#include <string>

#include "Config.h"
#include "Hal.h"
#include "Types.h"

namespace opritor {

struct ControllerEvent {
  EventType type;
  float value = 0.0f;           // pos (arrived/homed), err (followingError)
  const char* detail = nullptr;  // ex. "far"/"home" (limit), "hw"/"sw" (estop)
  bool flag = false;             // confirmPressed: exista miscare in asteptare
};

class IControllerListener {
 public:
  virtual ~IControllerListener() = default;
  virtual void onEvent(const ControllerEvent& e) = 0;
  virtual void onLog(LogLevel lvl, const char* msg) = 0;
  virtual void onStateChanged(State from, State to) { (void)from; (void)to; }
};

class PositionController {
 public:
  // Constante de siguranta / referentiere
  static constexpr uint32_t kJogWatchdogMs = 500;
  static constexpr float kHomeBackoffMm = 3.0f;
  static constexpr float kHomeReleaseMm = 20.0f;
  static constexpr float kHomeSlowSpeed = 2.0f;  // mm/s, trecerea a doua (CALCULE.md)
  static constexpr double kThermalAlpha = 11.5e-6;  // 1/K, cord otel curea
  static constexpr uint32_t kHomingTimeoutMs = 90000;
  static constexpr float kMaxStepRate = 100000.0f;  // pasi/s
  static constexpr float kLostHomeToleranceMm = 2.0f;
  static constexpr float kUnhomedJogMaxSpeed = 20.0f;  // mm/s, jog inainte de homing
  static constexpr int kMaxEncoderCorrections = 2;

  PositionController(IHal& hal, IStepper& stepper, Config& cfg);

  void setListener(IControllerListener* l) { listener_ = l; }

  // Initializare dupa pornire. lastKnownMm = pozitie din NVS (NETRUSTATA).
  void begin(float lastKnownMm = 0.0f);
  // Apelati des (>= 200 Hz).
  void update();

  // --- comenzi (intorc OK sau codul de eroare din PROTOCOL.md) ---
  ErrorCode home();
  ErrorCode moveTo(float mm, float speed = 0.0f);
  ErrorCode jog(float distMm, float speed = 0.0f);
  ErrorCode jogStart(int dir, float speed = 0.0f);
  ErrorCode jogStop();
  void ping();
  ErrorCode stop();
  ErrorCode softEStop();
  ErrorCode estopReset();
  ErrorCode setZero(float mm);
  ErrorCode calibrate(float commanded, float measured, float* newStepsPerMm = nullptr);
  ErrorCode confirm();  // confirmare din aplicatie (echivalent buton CONFIRM)
  void clientDisconnected();
  // Temperatura (DS18B20) pentru compensare termica (cfg.tempComp). NAN = lipsa.
  void setTemperature(float celsius);
  float temperature() const { return temperature_; }
  float stepsPerMmEffective() const { return spm(); }

  // Defect semnalat de platforma (ex. subtensiune 24 V). Oprire imediata.
  void externalFault(const char* reason);

  // Configurare: verificati canReconfigure() inainte, apoi apelati
  // onConfigChanged(vechi) dupa aplicarea noii configuratii.
  ErrorCode canReconfigure() const;
  void onConfigChanged(const Config& old);

  // --- stare ---
  State state() const { return state_; }
  bool homed() const { return homed_; }
  float positionMm() const;
  bool hasTarget() const;
  float targetMm() const;
  bool confirmRequired() const { return pending_; }
  bool interlockActive() const { return inputs_.interlock; }
  const Inputs& inputs() const { return inputs_; }
  bool encoderActive() const { return cfg_.useEncoder; }
  float encoderPosMm() const;
  float followingErrorMm() const;
  const std::string& lastError() const { return lastError_; }
  int32_t logicalSteps() const;
  int32_t backlashOffsetSteps() const { return blOffset_; }

 private:
  enum class HomePhase : uint8_t { None, Release, FastSeek, FastStop, Backoff, SlowSeek };

  struct Segment {
    int32_t target = 0;  // pasi logici
    float speed = 0.0f;  // mm/s
  };

  float spm() const;  // pasi/mm efectivi (cu compensare termica)
  int32_t stepsFromMm(float mm) const;
  float mmFromSteps(int32_t s) const;
  int32_t backlashSteps() const;
  float clampSpeed(float s, float def) const;
  void setState(State s);
  State restState() const { return homed_ ? State::Idle : State::NeedsHoming; }
  void emit(EventType t, float v = 0.0f, const char* detail = nullptr, bool flag = false);
  void log(LogLevel lvl, const std::string& msg);

  ErrorCode checkCanMove(bool needHomed) const;
  void planMove(int32_t targetSteps, float speed, bool antiBacklash);
  void startSegment(int idx);
  void driveTo(int32_t logicalTarget, float speedMmS);
  void startPending();
  void enterFault(const char* reason, bool loseHome = true);
  void enterEStop(bool hardware);
  void onArrived();
  void updateHoming();
  void finishHoming();
  void homingFail(const char* why);

  IHal& hal_;
  IStepper& stepper_;
  Config& cfg_;
  IControllerListener* listener_ = nullptr;

  State state_ = State::Boot;
  bool homed_ = false;
  Inputs inputs_{};
  Inputs prevInputs_{};
  int32_t blOffset_ = 0;  // pozitie motor - pozitie logica

  // miscare
  Segment segs_[2];
  int segCount_ = 0;
  int segIdx_ = 0;
  bool hasTarget_ = false;
  int32_t finalTarget_ = 0;
  float moveSpeed_ = 0.0f;
  bool antiBacklash_ = true;
  int corrections_ = 0;
  bool stopping_ = false;

  // jog continuu
  bool continuousJog_ = false;
  uint32_t lastFeedMs_ = 0;

  // confirmare
  bool pending_ = false;
  float pendingMm_ = 0.0f;
  float pendingSpeed_ = 0.0f;

  // homing
  HomePhase homePhase_ = HomePhase::None;
  uint32_t homeStartMs_ = 0;

  // encoder
  int32_t encAtHome_ = 0;

  std::string lastError_;
  double tempFactor_ = 1.0;
  float temperature_ = NAN;
};

}  // namespace opritor

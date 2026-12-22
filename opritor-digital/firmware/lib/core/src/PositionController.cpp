#include "PositionController.h"

#include <algorithm>
#include <cmath>

#include "MotionPlanner.h"

namespace opritor {

namespace {
inline int sgn(double v) { return v > 0 ? 1 : (v < 0 ? -1 : 0); }
inline int sgn64(int64_t v) { return v > 0 ? 1 : (v < 0 ? -1 : 0); }
}  // namespace

PositionController::PositionController(IHal& hal, IStepper& stepper, Config& cfg)
    : hal_(hal), stepper_(stepper), cfg_(cfg) {}

// ---------------------------------------------------------------- utilitare

int32_t PositionController::stepsFromMm(float mm) const {
  return static_cast<int32_t>(std::lround((static_cast<double>(mm) - cfg_.homeOffset) * spm()));
}

float PositionController::mmFromSteps(int32_t s) const {
  return static_cast<float>(cfg_.homeOffset + static_cast<double>(s) / spm());
}

float PositionController::spm() const {
  return static_cast<float>(cfg_.stepsPerMm * tempFactor_);
}

void PositionController::setTemperature(float celsius) {
  temperature_ = celsius;
  double f = 1.0;
  if (cfg_.tempComp && std::isfinite(celsius) && celsius > -40.0f && celsius < 85.0f) {
    // otelul din curea se dilata: mm/pas creste => pasi/mm efectivi scad
    f = 1.0 / (1.0 + kThermalAlpha * (static_cast<double>(celsius) - cfg_.tempCal));
  }
  // se aplica doar in repaus ca sa nu modifice o miscare in curs
  if (state_ == State::Moving || state_ == State::Jogging || state_ == State::Homing) return;
  tempFactor_ = f;
}

int32_t PositionController::backlashSteps() const {
  return static_cast<int32_t>(std::lround(cfg_.backlash * spm()));
}

int32_t PositionController::logicalSteps() const { return stepper_.position() - blOffset_; }

float PositionController::positionMm() const { return mmFromSteps(logicalSteps()); }

bool PositionController::hasTarget() const { return hasTarget_ || pending_; }

float PositionController::targetMm() const {
  if (pending_) return pendingMm_;
  return mmFromSteps(finalTarget_);
}

float PositionController::encoderPosMm() const {
  return static_cast<float>(cfg_.homeOffset +
                            static_cast<double>(hal_.encoderCount() - encAtHome_) * cfg_.encoderMmPerCount);
}

float PositionController::followingErrorMm() const { return encoderPosMm() - positionMm(); }

float PositionController::clampSpeed(float s, float def) const {
  if (!(s > 0.0f) || std::isnan(s)) s = def;
  return std::min(std::max(s, 0.5f), cfg_.maxSpeed);
}

void PositionController::setState(State s) {
  if (s == state_) return;
  State from = state_;
  state_ = s;
  if (listener_) listener_->onStateChanged(from, s);
}

void PositionController::emit(EventType t, float v, const char* detail, bool flag) {
  if (!listener_) return;
  ControllerEvent e{t, v, detail, flag};
  listener_->onEvent(e);
}

void PositionController::log(LogLevel lvl, const std::string& msg) {
  if (lvl >= LogLevel::Warn) lastError_ = msg;
  if (listener_) listener_->onLog(lvl, msg.c_str());
}

// ---------------------------------------------------------------- ciclu de viata

void PositionController::begin(float lastKnownMm) {
  stepper_.setInvertDir(cfg_.invertDir);
  inputs_ = hal_.readInputs();
  prevInputs_ = inputs_;
  blOffset_ = 0;
  if (std::isfinite(lastKnownMm)) stepper_.setPosition(stepsFromMm(lastKnownMm));
  homed_ = false;
  if (inputs_.estop) {
    enterEStop(true);
    return;
  }
  stepper_.enable(true);
  if (inputs_.limit) {
    emit(EventType::Limit, 0, "far");
    enterFault("limita capat activa la pornire (sau fir intrerupt)");
    return;
  }
  if (inputs_.driverFault) {
    emit(EventType::Stall, 0, "driver");
    enterFault("eroare driver (DIAG) la pornire");
    return;
  }
  setState(State::NeedsHoming);
}

void PositionController::enterFault(const char* reason, bool loseHome) {
  // Referinta se pierde doar daca defectul apare in miscare (comportament identic
  // cu simulatorul aplicatiei); in repaus pozitia ramane valida.
  const bool wasMoving = stepper_.isRunning() || state_ == State::Moving || state_ == State::Jogging ||
                         state_ == State::Homing;
  if (!wasMoving) loseHome = false;
  stepper_.forceStop();
  pending_ = false;
  continuousJog_ = false;
  hasTarget_ = false;
  stopping_ = false;
  homePhase_ = HomePhase::None;
  if (loseHome) homed_ = false;
  log(LogLevel::Error, std::string("FAULT: ") + reason);
  setState(State::Fault);
}

void PositionController::enterEStop(bool hardware) {
  const bool wasMoving = stepper_.isRunning() || state_ == State::Moving || state_ == State::Jogging ||
                         state_ == State::Homing;
  stepper_.forceStop();
  stepper_.enable(false);
  pending_ = false;
  continuousJog_ = false;
  hasTarget_ = false;
  stopping_ = false;
  homePhase_ = HomePhase::None;
  // E-STOP hardware: releul taie alimentarea motorului (VM + EN) => pozitia in
  // micropasi se poate deplasa la disparitia curentului: referinta se pierde MEREU,
  // chiar si in repaus. E-STOP software (driverul ramane alimentat): referinta se
  // pastreaza doar daca nu era nimic in miscare.
  if (wasMoving || hardware) homed_ = false;
  emit(EventType::EStop, 0, hardware ? "hw" : "sw");
  log(LogLevel::Warn, hardware ? "E-STOP hardware activ" : "E-STOP software");
  setState(State::EStop);
}

void PositionController::update() {
  const uint32_t now = hal_.millis();
  prevInputs_ = inputs_;
  inputs_ = hal_.readInputs();

  // 1. E-STOP hardware: prioritate maxima
  if (inputs_.estop && state_ != State::EStop) {
    enterEStop(true);
    return;
  }
  // butonul hardware apasat peste un E-STOP software deja activ: releul taie
  // alimentarea motorului => referinta se pierde si aici
  if (inputs_.estop && !prevInputs_.estop && state_ == State::EStop) {
    homed_ = false;
    emit(EventType::EStop, 0, "hw");
    log(LogLevel::Warn, "E-STOP hardware activ");
  }
  if (state_ == State::EStop || state_ == State::Boot) return;

  const bool running = stepper_.isRunning();
  const float spd = stepper_.speed();

  if (state_ != State::Fault) {
    // 2. limita hardware capat opus (fata de home) => fault
    const bool limitRise = inputs_.limit && !prevInputs_.limit;
    const bool towardLimit = running && sgn(spd) == -cfg_.homingDir;
    if (inputs_.limit && (limitRise || towardLimit)) {
      stepper_.forceStop();
      emit(EventType::Limit, positionMm(), "far");
      enterFault("limita hardware atinsa");
      return;
    }
    // 3. driver: StallGuard / eroare (DIAG)
    if (inputs_.driverFault && !prevInputs_.driverFault) {
      stepper_.forceStop();
      emit(EventType::Stall, positionMm(), "diag");
      enterFault("blocare motor / eroare driver (DIAG)");
      return;
    }
    // 4. encoder: abatere de urmarire
    if (cfg_.useEncoder && homed_ && state_ != State::Homing) {
      const float err = followingErrorMm();
      if (std::fabs(err) > cfg_.maxFollowingError) {
        stepper_.forceStop();
        emit(EventType::FollowingError, err);
        enterFault("abatere encoder peste maxFollowingError");
        return;
      }
    }
    // 5. senzor home activ mult inainte de referinta => pasi pierduti
    if (homed_ && state_ != State::Homing && inputs_.home && running && sgn(spd) == cfg_.homingDir) {
      const float beforeRef = static_cast<float>(-logicalSteps() * cfg_.homingDir) / spm();
      if (beforeRef > kLostHomeToleranceMm) {
        stepper_.forceStop();
        emit(EventType::Limit, positionMm(), "home");
        enterFault("senzor home activ in afara pozitiei asteptate (pasi pierduti)");
        return;
      }
    }
  }

  // 6. interlock (panza pornita) in timpul miscarii => oprire cu decelerare
  if (cfg_.interlockEnabled && inputs_.interlock && !stopping_ &&
      (state_ == State::Moving || state_ == State::Jogging || state_ == State::Homing)) {
    stepper_.stop();
    stopping_ = true;
    continuousJog_ = false;
    log(LogLevel::Warn, "panza pornita (interlock): miscare oprita");
  }

  // 7. butonul fizic CONFIRM (front crescator)
  if (inputs_.confirm && !prevInputs_.confirm) {
    emit(EventType::ConfirmPressed, 0, nullptr, pending_);
    if (pending_ && state_ == State::Idle) startPending();
  }

  // 8. watchdog jog continuu
  if (continuousJog_ && state_ == State::Jogging && !stopping_ &&
      static_cast<uint32_t>(now - lastFeedMs_) > kJogWatchdogMs) {
    stepper_.stop();
    stopping_ = true;
    continuousJog_ = false;
    log(LogLevel::Warn, "jog oprit: lipsa keep-alive (watchdog 500 ms)");
  }

  // 9. automat de stare
  switch (state_) {
    case State::Homing:
      if (stopping_) {
        if (!stepper_.isRunning()) {
          stopping_ = false;
          homePhase_ = HomePhase::None;
          homed_ = false;
          setState(State::NeedsHoming);
        }
      } else if (static_cast<uint32_t>(now - homeStartMs_) > kHomingTimeoutMs) {
        homingFail("timeout referentiere");
      } else {
        updateHoming();
      }
      break;
    case State::Moving:
    case State::Jogging:
      if (!stepper_.isRunning()) {
        if (stopping_ || continuousJog_) {
          stopping_ = false;
          continuousJog_ = false;
          hasTarget_ = false;
          setState(restState());
        } else if (segIdx_ + 1 < segCount_) {
          startSegment(segIdx_ + 1);
        } else {
          onArrived();
        }
      }
      break;
    default:
      break;
  }
}

// ---------------------------------------------------------------- miscare

ErrorCode PositionController::checkCanMove(bool needHomed) const {
  if (state_ == State::EStop) return ErrorCode::ESTOP;
  if (state_ == State::Fault) return ErrorCode::FAULT;
  if (state_ == State::Boot) return ErrorCode::BUSY;
  if (needHomed && !homed_) return ErrorCode::NOT_HOMED;
  if (state_ == State::Homing) return ErrorCode::BUSY;
  if (cfg_.interlockEnabled && inputs_.interlock) return ErrorCode::INTERLOCK;
  return ErrorCode::OK;
}

void PositionController::driveTo(int32_t logicalTarget, float speedMmS) {
  const float sps = std::min(speedMmS * spm(), kMaxStepRate);
  const float acc = std::min(cfg_.accel * spm(), kMaxStepRate * 20.0f);
  stepper_.setSpeedAccel(sps, acc);
  stepper_.moveTo(logicalTarget + blOffset_);
}

void PositionController::planMove(int32_t target, float speed, bool antiBacklash) {
  finalTarget_ = target;
  moveSpeed_ = speed;
  antiBacklash_ = antiBacklash;
  hasTarget_ = true;
  stopping_ = false;
  segCount_ = 0;

  const int32_t cur = logicalSteps();
  const double accSteps = static_cast<double>(cfg_.accel) * spm();
  const float v = stepper_.isRunning() ? stepper_.speed() : 0.0f;
  const int32_t eff = cur + sgn(v) * static_cast<int32_t>(MotionPlanner::stoppingSteps(v, accSteps));

  if (antiBacklash && cfg_.approachDist > 0.0f) {
    const int32_t viaDist = static_cast<int32_t>(std::lround(cfg_.approachDist * spm()));
    const int64_t rel = (static_cast<int64_t>(target) - eff) * cfg_.approachDir;
    const bool wrongSide = rel < 0 || (rel == 0 && blOffset_ != 0);
    if (wrongSide && viaDist > 0) {
      int32_t via = target - cfg_.approachDir * viaDist;
      if (homed_) {
        const int32_t lo = stepsFromMm(cfg_.minPos);
        const int32_t hi = stepsFromMm(cfg_.maxPos);
        via = std::min(std::max(via, lo), hi);
      }
      if (via != target) segs_[segCount_++] = Segment{via, speed};
    }
  }
  segs_[segCount_++] = Segment{target, speed};
  startSegment(0);
}

void PositionController::startSegment(int idx) {
  segIdx_ = idx;
  const Segment& s = segs_[idx];
  const int32_t cur = logicalSteps();
  const double accSteps = static_cast<double>(cfg_.accel) * spm();
  const float v = stepper_.isRunning() ? stepper_.speed() : 0.0f;
  const int32_t eff = cur + sgn(v) * static_cast<int32_t>(MotionPlanner::stoppingSteps(v, accSteps));
  const int dir = sgn64(static_cast<int64_t>(s.target) - eff);
  if (dir != 0) {
    const int32_t newOff = (dir == cfg_.approachDir) ? 0 : -cfg_.approachDir * backlashSteps();
    blOffset_ = newOff;
  }
  driveTo(s.target, s.speed);
}

void PositionController::onArrived() {
  if (cfg_.useEncoder && homed_ && antiBacklash_ && corrections_ < kMaxEncoderCorrections) {
    const float err = followingErrorMm();
    const float tol = std::max(2.0f * std::fabs(cfg_.encoderMmPerCount), 0.02f);
    if (std::fabs(err) > tol) {
      // bucla inchisa: resincronizare cu encoderul si reapropiere
      ++corrections_;
      const int32_t real = stepsFromMm(encoderPosMm());
      stepper_.setPosition(real + blOffset_);
      log(LogLevel::Info, "corectie encoder " + std::to_string(err) + " mm");
      planMove(finalTarget_, moveSpeed_, true);
      return;
    }
  }
  hasTarget_ = false;
  const float p = positionMm();
  setState(restState());
  emit(EventType::Arrived, p);
}

ErrorCode PositionController::moveTo(float mm, float speed) {
  if (!std::isfinite(mm)) return ErrorCode::BAD_REQUEST;
  ErrorCode e = checkCanMove(true);
  if (e != ErrorCode::OK) return e;
  if (state_ == State::Jogging) return ErrorCode::BUSY;
  if (mm < cfg_.minPos - 1e-3f || mm > cfg_.maxPos + 1e-3f) return ErrorCode::OUT_OF_RANGE;
  if (state_ == State::Moving) return ErrorCode::BUSY;  // fara re-tintire (identic cu aplicatia)
  const float sp = clampSpeed(speed, cfg_.maxSpeed);
  if (cfg_.requireConfirm) {
    pending_ = true;
    pendingMm_ = mm;
    pendingSpeed_ = sp;
    return ErrorCode::OK;
  }
  pending_ = false;
  corrections_ = 0;
  planMove(stepsFromMm(mm), sp, true);
  setState(State::Moving);
  return ErrorCode::OK;
}

void PositionController::startPending() {
  pending_ = false;
  corrections_ = 0;
  planMove(stepsFromMm(pendingMm_), pendingSpeed_, true);
  setState(State::Moving);
}

ErrorCode PositionController::confirm() {
  if (!pending_) return ErrorCode::BAD_REQUEST;
  ErrorCode e = checkCanMove(true);
  if (e != ErrorCode::OK) return e;
  if (state_ != State::Idle) return ErrorCode::BUSY;
  startPending();
  return ErrorCode::OK;
}

ErrorCode PositionController::jog(float dist, float speed) {
  if (!std::isfinite(dist) || dist == 0.0f) return ErrorCode::BAD_REQUEST;
  ErrorCode e = checkCanMove(false);
  if (e != ErrorCode::OK) return e;
  if (state_ == State::Moving || state_ == State::Jogging) return ErrorCode::BUSY;
  if (inputs_.limit && sgn(dist) == -cfg_.homingDir) return ErrorCode::OUT_OF_RANGE;
  pending_ = false;
  continuousJog_ = false;
  corrections_ = kMaxEncoderCorrections;  // fara corectii pe jog
  if (homed_) {
    float t = positionMm() + dist;
    t = std::min(std::max(t, cfg_.minPos), cfg_.maxPos);
    const int32_t ts = stepsFromMm(t);
    if (ts == logicalSteps()) return ErrorCode::OUT_OF_RANGE;
    planMove(ts, clampSpeed(speed, cfg_.maxSpeed), true);
  } else {
    const float lim = std::min(cfg_.homingSpeed, kUnhomedJogMaxSpeed);
    const float sp = std::min(clampSpeed(speed, lim), lim);
    const int32_t ts = logicalSteps() + static_cast<int32_t>(std::lround(dist * spm()));
    planMove(ts, sp, false);
  }
  setState(State::Jogging);
  return ErrorCode::OK;
}

ErrorCode PositionController::jogStart(int dir, float speed) {
  if (dir != 1 && dir != -1) return ErrorCode::BAD_REQUEST;
  ErrorCode e = checkCanMove(false);
  if (e != ErrorCode::OK) return e;
  if (state_ == State::Moving) return ErrorCode::BUSY;
  if (state_ == State::Jogging && !continuousJog_) return ErrorCode::BUSY;
  if (inputs_.limit && dir == -cfg_.homingDir) return ErrorCode::OUT_OF_RANGE;
  lastFeedMs_ = hal_.millis();
  int32_t ts;
  float sp;
  if (homed_) {
    ts = stepsFromMm(dir > 0 ? cfg_.maxPos : cfg_.minPos);
    if ((static_cast<int64_t>(ts) - logicalSteps()) * dir <= 0) return ErrorCode::OUT_OF_RANGE;
    sp = clampSpeed(speed, cfg_.maxSpeed * 0.2f);
  } else {
    const float range = (cfg_.maxPos - cfg_.minPos) + 100.0f;
    ts = logicalSteps() + dir * static_cast<int32_t>(std::lround(range * spm()));
    const float lim = std::min(cfg_.homingSpeed, kUnhomedJogMaxSpeed);
    sp = std::min(clampSpeed(speed, lim), lim);
  }
  pending_ = false;
  corrections_ = kMaxEncoderCorrections;
  planMove(ts, sp, false);
  hasTarget_ = false;  // jog continuu: fara tinta in status
  continuousJog_ = true;
  setState(State::Jogging);
  return ErrorCode::OK;
}

ErrorCode PositionController::jogStop() {
  lastFeedMs_ = hal_.millis();
  if (state_ == State::Jogging) {
    stepper_.stop();
    stopping_ = true;
    continuousJog_ = false;
  }
  return ErrorCode::OK;
}

void PositionController::ping() { lastFeedMs_ = hal_.millis(); }

void PositionController::clientDisconnected() {
  // nicio miscare nu porneste dupa o reconectare: miscarea in asteptare se anuleaza
  pending_ = false;
  if (state_ == State::Jogging && continuousJog_) {
    stepper_.stop();
    stopping_ = true;
    continuousJog_ = false;
    log(LogLevel::Warn, "conexiune pierduta in timpul jog: oprire");
  }
}

void PositionController::externalFault(const char* reason) {
  if (state_ == State::Fault || state_ == State::EStop) return;
  enterFault(reason);
}

ErrorCode PositionController::stop() {
  pending_ = false;
  if (state_ == State::Moving || state_ == State::Jogging || state_ == State::Homing) {
    stepper_.stop();
    stopping_ = true;
    continuousJog_ = false;
  }
  return ErrorCode::OK;
}

ErrorCode PositionController::softEStop() {
  if (state_ != State::EStop) enterEStop(false);
  return ErrorCode::OK;
}

ErrorCode PositionController::estopReset() {
  inputs_ = hal_.readInputs();
  if (state_ != State::EStop && state_ != State::Fault) return ErrorCode::OK;
  if (inputs_.estop) {
    log(LogLevel::Warn, "eliberati butonul E-STOP inainte de reset");
    return ErrorCode::ESTOP;
  }
  if (inputs_.driverFault) return ErrorCode::FAULT;
  stepper_.forceStop();
  stepper_.enable(true);
  lastError_.clear();
  prevInputs_ = inputs_;
  setState(restState());
  return ErrorCode::OK;
}

// ---------------------------------------------------------------- homing

ErrorCode PositionController::home() {
  if (state_ == State::EStop) return ErrorCode::ESTOP;
  if (state_ == State::Fault) return ErrorCode::FAULT;
  if (state_ == State::Moving || state_ == State::Jogging || state_ == State::Homing ||
      state_ == State::Boot)
    return ErrorCode::BUSY;
  if (cfg_.interlockEnabled && inputs_.interlock) return ErrorCode::INTERLOCK;
  pending_ = false;
  continuousJog_ = false;
  hasTarget_ = false;
  stopping_ = false;
  homed_ = false;
  // pozitia logica curenta se pastreaza; jocul nu se compenseaza la homing
  const int32_t cur = logicalSteps();
  blOffset_ = 0;
  stepper_.setPosition(cur);
  homeStartMs_ = hal_.millis();
  inputs_ = hal_.readInputs();
  if (inputs_.home) {
    homePhase_ = HomePhase::Release;
    driveTo(cur - cfg_.homingDir * static_cast<int32_t>(std::lround(kHomeReleaseMm * spm())),
            cfg_.homingSpeed);
  } else {
    homePhase_ = HomePhase::FastSeek;
    const float travel = (cfg_.maxPos - cfg_.minPos) + 100.0f;
    driveTo(cur + cfg_.homingDir * static_cast<int32_t>(std::lround(travel * spm())),
            cfg_.homingSpeed);
  }
  setState(State::Homing);
  return ErrorCode::OK;
}

void PositionController::homingFail(const char* why) {
  enterFault((std::string("referentiere esuata: ") + why).c_str());
}

void PositionController::updateHoming() {
  const bool running = stepper_.isRunning();
  const int32_t cur = logicalSteps();
  const int32_t backoff = static_cast<int32_t>(std::lround(kHomeBackoffMm * spm()));
  const float slow = std::min(kHomeSlowSpeed, cfg_.homingSpeed);
  switch (homePhase_) {
    case HomePhase::Release:
      if (!inputs_.home) {
        homePhase_ = HomePhase::Backoff;
        driveTo(cur - cfg_.homingDir * backoff, cfg_.homingSpeed);
      } else if (!running) {
        homingFail("senzorul home nu se elibereaza");
      }
      break;
    case HomePhase::FastSeek:
      if (inputs_.home) {
        stepper_.stop();
        homePhase_ = HomePhase::FastStop;
      } else if (!running) {
        homingFail("senzorul home nu a fost gasit");
      }
      break;
    case HomePhase::FastStop:
      if (!running) {
        homePhase_ = HomePhase::Backoff;
        driveTo(cur - cfg_.homingDir * backoff, cfg_.homingSpeed);
      }
      break;
    case HomePhase::Backoff:
      if (!running) {
        if (inputs_.home) {
          homingFail("senzorul home ramane activ dupa retragere");
        } else {
          homePhase_ = HomePhase::SlowSeek;
          driveTo(cur + cfg_.homingDir * (3 * backoff + static_cast<int32_t>(spm() * 2)), slow);
        }
      }
      break;
    case HomePhase::SlowSeek:
      if (inputs_.home) {
        stepper_.forceStop();
        finishHoming();
      } else if (!running) {
        homingFail("senzorul home nu a fost regasit la viteza mica");
      }
      break;
    case HomePhase::None:
      break;
  }
}

void PositionController::finishHoming() {
  homePhase_ = HomePhase::None;
  // ultima miscare a fost in sensul homingDir
  blOffset_ = (cfg_.homingDir == cfg_.approachDir) ? 0 : -cfg_.approachDir * backlashSteps();
  stepper_.setPosition(0 + blOffset_);
  encAtHome_ = hal_.encoderCount();
  homed_ = true;
  hasTarget_ = false;
  setState(State::Idle);
  emit(EventType::Homed, positionMm());
  log(LogLevel::Info, "referentiere reusita");
}

// ---------------------------------------------------------------- calibrare

ErrorCode PositionController::setZero(float mm) {
  if (!std::isfinite(mm)) return ErrorCode::BAD_REQUEST;
  if (state_ == State::EStop) return ErrorCode::ESTOP;
  if (state_ == State::Fault) return ErrorCode::FAULT;
  if (!homed_) return ErrorCode::NOT_HOMED;
  if (state_ != State::Idle) return ErrorCode::BUSY;
  const double off = static_cast<double>(mm) - static_cast<double>(logicalSteps()) / spm();
  if (off < -1000.0 || off > 6000.0) return ErrorCode::OUT_OF_RANGE;
  cfg_.homeOffset = static_cast<float>(off);
  pending_ = false;
  log(LogLevel::Info, "pozitie declarata: " + std::to_string(mm) + " mm");
  return ErrorCode::OK;
}

ErrorCode PositionController::calibrate(float commanded, float measured, float* newSpm) {
  if (!std::isfinite(commanded) || !std::isfinite(measured) || commanded <= 0 || measured <= 0)
    return ErrorCode::BAD_REQUEST;
  if (state_ == State::EStop) return ErrorCode::ESTOP;
  if (state_ == State::Fault) return ErrorCode::FAULT;
  if (!homed_) return ErrorCode::NOT_HOMED;
  if (state_ != State::Idle) return ErrorCode::BUSY;
  // Distantele se masoara fata de referinta (homeOffset). Cu homeOffset = 0
  // formula este exact cea din PROTOCOL.md: stepsPerMm *= commanded/measured.
  const double dc = static_cast<double>(commanded) - cfg_.homeOffset;
  const double dm = static_cast<double>(measured) - cfg_.homeOffset;
  if (dc < 10.0 || dm < 10.0) return ErrorCode::BAD_REQUEST;
  const double ratio = dc / dm;
  if (ratio < 0.8 || ratio > 1.25) return ErrorCode::OUT_OF_RANGE;
  const double spm = cfg_.stepsPerMm * ratio;
  if (spm < 1.0 || spm > 2000.0) return ErrorCode::OUT_OF_RANGE;
  cfg_.stepsPerMm = static_cast<float>(spm);
  pending_ = false;
  if (newSpm) *newSpm = cfg_.stepsPerMm;
  log(LogLevel::Info, "calibrare: stepsPerMm = " + std::to_string(cfg_.stepsPerMm));
  return ErrorCode::OK;
}

// ---------------------------------------------------------------- configurare

ErrorCode PositionController::canReconfigure() const {
  switch (state_) {
    case State::Idle:
    case State::NeedsHoming:
    case State::EStop:
    case State::Fault:
    case State::Boot:
      return ErrorCode::OK;
    default:
      return ErrorCode::BUSY;
  }
}

void PositionController::onConfigChanged(const Config& old) {
  stepper_.setInvertDir(cfg_.invertDir);
  bool loseHome = false;
  if (cfg_.microsteps != old.microsteps) {
    const double k = static_cast<double>(cfg_.microsteps) / old.microsteps;
    stepper_.setPosition(static_cast<int32_t>(std::lround(stepper_.position() * k)));
    blOffset_ = static_cast<int32_t>(std::lround(blOffset_ * k));
    loseHome = true;
  }
  if (cfg_.invertDir != old.invertDir || cfg_.homingDir != old.homingDir) loseHome = true;
  if (loseHome && homed_) {
    homed_ = false;
    log(LogLevel::Warn, "configuratie schimbata: este necesara o noua referentiere");
    if (state_ == State::Idle) setState(State::NeedsHoming);
  }
  if (cfg_.approachDir != old.approachDir) blOffset_ = 0;
  // la activarea/rescalarea encoderului, se sincronizeaza cu pozitia curenta
  if (cfg_.useEncoder && (!old.useEncoder || cfg_.encoderMmPerCount != old.encoderMmPerCount)) {
    const double counts = (static_cast<double>(positionMm()) - cfg_.homeOffset) / cfg_.encoderMmPerCount;
    encAtHome_ = hal_.encoderCount() - static_cast<int32_t>(std::lround(counts));
  }
  if (pending_ && (pendingMm_ < cfg_.minPos || pendingMm_ > cfg_.maxPos)) pending_ = false;
  if (cfg_.tempComp != old.tempComp || cfg_.tempCal != old.tempCal) setTemperature(temperature_);
}

}  // namespace opritor

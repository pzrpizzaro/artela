// Simulator fizic pentru testele native: motor + curea cu joc mecanic, senzor
// home, limita capat, E-STOP, CONFIRM, interlock, DIAG si encoder liniar.
#pragma once
#include <cmath>
#include <functional>
#include <string>
#include <vector>

#include "Config.h"
#include "Hal.h"
#include "PlannerStepper.h"
#include "PositionController.h"

namespace sim {

using namespace opritor;

struct Recorder : IControllerListener {
  std::vector<ControllerEvent> events;
  std::vector<std::string> logs;
  std::vector<State> states;
  void onEvent(const ControllerEvent& e) override { events.push_back(e); }
  void onLog(LogLevel, const char* m) override { logs.push_back(m); }
  void onStateChanged(State, State to) override { states.push_back(to); }
  int count(EventType t) const {
    int n = 0;
    for (auto& e : events)
      if (e.type == t) ++n;
    return n;
  }
  const ControllerEvent* last(EventType t) const {
    for (auto it = events.rbegin(); it != events.rend(); ++it)
      if (it->type == t) return &*it;
    return nullptr;
  }
};

class SimMachine : public IHal {
 public:
  // --- "adevarul" fizic ---
  double trueStepsPerMm = 80.0;  // scara mecanica reala (pentru calibrare)
  double backlashMm = 0.05;      // joc real
  double homeAtMm = 0.0;         // fata opritorului la comutarea senzorului home
  double limitAtMm = 2050.0;     // limita hardware capat
  double faceMm = 700.0;         // pozitia reala a fetei
  double encOriginMm = -123.4;   // encoder: origine arbitrara
  double encMmPerCount = 0.005;
  bool slip = false;             // pasi pierduti: motorul se roteste, fata nu
  bool homeSensorPresent = true;

  // intrari
  bool estopBtn = false, confirmBtn = false, sawOn = false, diag = false;

  uint32_t ms = 0;
  Config cfg;
  PlannerStepper stepper;
  PositionController ctl{*this, stepper, cfg};
  Recorder rec;

  // jurnale miscare
  double minFace = 1e9, maxFace = -1e9;
  int dirChanges = 0;
  int lastDir = 0;

  SimMachine() {
    cfg.requireConfirm = false;  // majoritatea testelor; confirmarea e testata separat
    // geometrie simpla pentru teste (implicitele reale: homeOffset 120, 130..2130, approachDir -1
    // sunt testate separat)
    cfg.homeOffset = 0.0f;
    cfg.minPos = 0.0f;
    cfg.maxPos = 2000.0f;
    cfg.approachDir = +1;
    ctl.setListener(&rec);
    stepper.onStep([this](int dir) { onMotorStep(stepper.inverted() ? -dir : dir); });
    // pozitia "motorului" initial corespunde fetei (relatie arbitrara)
    motorMm_ = faceMm;
  }

  void boot(float lastKnown = 0.0f) {
    motorMm_ = faceMm;
    ctl.begin(lastKnown);
  }

  // IHal
  uint32_t millis() const override { return ms; }
  Inputs readInputs() override {
    Inputs in;
    in.estop = estopBtn;
    in.home = homeSensorPresent && faceMm <= homeAtMm;
    in.limit = faceMm >= limitAtMm;
    in.confirm = confirmBtn;
    in.interlock = sawOn;
    in.driverFault = diag;
    return in;
  }
  int32_t encoderCount() const override {
    return static_cast<int32_t>(std::lround((faceMm - encOriginMm) / encMmPerCount)) + encZero_;
  }
  void setEncoderCount(int32_t c) override {
    encZero_ = 0;
    encZero_ = c - encoderCount();
  }

  // Avans timp: pasi de 1 ms, cu update() dupa fiecare.
  void tick(int msCount = 1) {
    for (int i = 0; i < msCount; ++i) {
      stepper.advanceUs(1000.0);
      ++ms;
      ctl.update();
    }
  }
  // Ruleaza pana la predicat sau timeout (ms). true = predicat indeplinit.
  bool runUntil(const std::function<bool()>& pred, int timeoutMs = 120000) {
    for (int i = 0; i < timeoutMs; ++i) {
      if (pred()) return true;
      tick();
    }
    return pred();
  }
  bool runUntilState(State s, int timeoutMs = 120000) {
    return runUntil([&] { return ctl.state() == s; }, timeoutMs);
  }
  bool settle(int timeoutMs = 120000) {
    return runUntil(
        [&] {
          State s = ctl.state();
          return !stepper.isRunning() && s != State::Moving && s != State::Jogging && s != State::Homing;
        },
        timeoutMs);
  }
  bool homeAndWait() {
    if (ctl.home() != ErrorCode::OK) return false;
    return runUntil([&] { return ctl.state() != State::Homing; }) && ctl.homed();
  }
  // deplaseaza fizic ansamblul (curea sarita, impins cu mana)
  void displace(double mm) {
    faceMm += mm;
    motorMm_ += mm;
  }
  void resetTrace() {
    minFace = maxFace = faceMm;
    dirChanges = 0;
    lastDir = 0;
  }

 private:
  void onMotorStep(int dir) {
    if (dir != lastDir && lastDir != 0) ++dirChanges;
    lastDir = dir;
    motorMm_ += dir / trueStepsPerMm;
    if (slip) return;
    // joc: fata urmeaza motorul cu o zona moarta de latime backlashMm
    const double half = backlashMm / 2.0;
    if (motorMm_ > faceMm + half) faceMm = motorMm_ - half;
    if (motorMm_ < faceMm - half) faceMm = motorMm_ + half;
    if (faceMm < minFace) minFace = faceMm;
    if (faceMm > maxFace) maxFace = faceMm;
  }
  double motorMm_ = 0.0;
  int32_t encZero_ = 0;
};

}  // namespace sim

// IStepper implementat software peste MotionPlanner. Folosit de simulatorul din
// teste si ca generator de rezerva. advanceUs() avanseaza timpul si executa
// pasii scadenti (optional printr-un callback de impuls).
#pragma once
#include <functional>

#include "Hal.h"
#include "MotionPlanner.h"

namespace opritor {

class PlannerStepper : public IStepper {
 public:
  using StepFn = std::function<void(int dir)>;

  void setSpeedAccel(float sps, float sps2) override { planner_.setLimits(sps, sps2); }
  void moveTo(int32_t target) override {
    if (!enabled_) return;
    planner_.moveTo(target);
    schedule();
  }
  void stop() override { planner_.stop(); }
  void forceStop() override {
    // pasul deja planificat dar neexecutat se anuleaza
    if (pending_) {
      planner_.setPosition(planner_.position() - pendingCmd_.dir);
      pending_ = false;
    }
    planner_.halt();
  }
  int32_t position() const override {
    return planner_.position() - (pending_ ? pendingCmd_.dir : 0);
  }
  void setPosition(int32_t steps) override {
    pending_ = false;
    planner_.setPosition(steps);
  }
  bool isRunning() const override { return pending_ || planner_.running(); }
  float speed() const override { return static_cast<float>(planner_.speed()); }
  void enable(bool on) override {
    enabled_ = on;
    if (!on) forceStop();
  }
  void setInvertDir(bool inv) override { inverted_ = inv; }
  bool inverted() const { return inverted_; }
  bool enabled() const { return enabled_; }

  void onStep(StepFn fn) { stepFn_ = std::move(fn); }

  // Avanseaza ceasul simulat cu dtUs microsecunde.
  void advanceUs(double dtUs) {
    nowUs_ += dtUs;
    for (int guard = 0; guard < 100000; ++guard) {
      if (!pending_) {
        if (!schedule()) break;
      }
      if (nextStepAtUs_ > nowUs_) break;
      pending_ = false;
      ++stepsDone_;
      double v = pendingCmd_.intervalUs > 0 ? 1e6 / pendingCmd_.intervalUs : 0;
      if (v > peakSps_) peakSps_ = v;
      if (stepFn_) stepFn_(pendingCmd_.dir);
    }
  }

  double nowUs() const { return nowUs_; }
  uint64_t stepsDone() const { return stepsDone_; }
  double peakStepRate() const { return peakSps_; }
  const MotionPlanner& planner() const { return planner_; }

 private:
  bool schedule() {
    if (pending_) return true;
    if (!enabled_) return false;
    StepCmd c;
    if (!planner_.next(c)) {
      idle_ = true;
      return false;
    }
    if (idle_) {  // pornire din repaus: primul pas se masoara de acum
      lastStepUs_ = nowUs_;
      idle_ = false;
    }
    nextStepAtUs_ = lastStepUs_ + c.intervalUs;
    lastStepUs_ = nextStepAtUs_;
    pendingCmd_ = c;
    pending_ = true;
    return true;
  }

  MotionPlanner planner_;
  StepFn stepFn_;
  bool enabled_ = true;
  bool inverted_ = false;
  bool pending_ = false;
  bool idle_ = true;
  StepCmd pendingCmd_;
  double nowUs_ = 0.0;
  double nextStepAtUs_ = 0.0;
  double lastStepUs_ = 0.0;
  uint64_t stepsDone_ = 0;
  double peakSps_ = 0.0;
};

}  // namespace opritor

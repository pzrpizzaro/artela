#include "MotionPlanner.h"

#include <algorithm>
#include <cmath>

namespace opritor {

void MotionPlanner::setLimits(double maxSpeed, double accel) {
  vmax_ = maxSpeed > 1.0 ? maxSpeed : 1.0;
  accel_ = accel > 1.0 ? accel : 1.0;
}

void MotionPlanner::setPosition(int32_t p) {
  pos_ = p;
  target_ = p;
  v_ = 0.0;
}

void MotionPlanner::moveTo(int32_t target) { target_ = target; }

int64_t MotionPlanner::stoppingSteps(double speed, double accel) {
  const double v = std::fabs(speed);
  if (v <= 0.0 || accel <= 0.0) return 0;
  // ultimul pas pana la v=0 este numarat intreg
  return static_cast<int64_t>(std::ceil(v * v / (2.0 * accel) - 1e-9));
}

void MotionPlanner::stop() {
  if (v_ == 0.0) {
    target_ = pos_;
    return;
  }
  const int dir = v_ > 0 ? 1 : -1;
  target_ = pos_ + dir * static_cast<int32_t>(stoppingSteps(v_, accel_));
}

void MotionPlanner::halt() {
  v_ = 0.0;
  target_ = pos_;
}

bool MotionPlanner::next(StepCmd& cmd) {
  if (v_ == 0.0 && pos_ == target_) return false;
  const double a = accel_;
  const double vs = std::fabs(v_);
  int dir;
  if (v_ > 0)
    dir = 1;
  else if (v_ < 0)
    dir = -1;
  else
    dir = target_ > pos_ ? 1 : -1;

  const int64_t r = (static_cast<int64_t>(target_) - pos_) * dir;  // pasi ramasi in sensul curent
  const double down = std::sqrt(std::max(vs * vs - 2.0 * a, 0.0));
  double ve;
  if (r > 0 && vs * vs <= 2.0 * a * static_cast<double>(r) * (1.0 + 1e-12) + 1e-9) {
    const double cap = std::sqrt(2.0 * a * static_cast<double>(r - 1));
    const double up = std::sqrt(vs * vs + 2.0 * a);
    ve = std::max(down, std::min(up, vmax_));
    ve = std::min(ve, cap);
  } else {
    // Tinta e in spate sau prea aproape pentru a opri: franare maxima in sensul
    // curent; dupa oprire sensul se inverseaza spre tinta.
    ve = down;
  }
  const double sum = vs + ve;
  cmd.dir = static_cast<int8_t>(dir);
  cmd.intervalUs = (sum > 0.0 ? 2.0 / sum : 2.0 / std::sqrt(a)) * 1e6;
  pos_ += dir;
  v_ = dir * ve;
  return true;
}

double MotionPlanner::peakSpeed(int64_t steps, double vmax, double accel) {
  if (steps <= 0) return 0.0;
  const double vtri = std::sqrt(accel * static_cast<double>(steps));
  return std::min(vmax, vtri);
}

double MotionPlanner::moveTimeSec(int64_t steps, double vmax, double accel) {
  if (steps <= 0) return 0.0;
  const double d = static_cast<double>(steps);
  if (d >= vmax * vmax / accel) return d / vmax + vmax / accel;
  return 2.0 * std::sqrt(d / accel);
}

}  // namespace opritor

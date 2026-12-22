#include <algorithm>
#include <cmath>
#include <vector>

#include "MotionPlanner.h"
#include "PlannerStepper.h"
#include "doctest.h"

using namespace opritor;

namespace {
struct Run {
  std::vector<double> intervals;  // us
  std::vector<int> dirs;
  double totalUs = 0;
  int32_t endPos = 0;
};
Run runPlanner(MotionPlanner& p, int maxSteps = 10000000) {
  Run r;
  StepCmd c;
  while (maxSteps-- > 0 && p.next(c)) {
    r.intervals.push_back(c.intervalUs);
    r.dirs.push_back(c.dir);
    r.totalUs += c.intervalUs;
  }
  r.endPos = p.position();
  return r;
}
}  // namespace

TEST_CASE("planner: numar exact de pasi in ambele sensuri") {
  for (int32_t d : {1, 2, 3, 7, 100, 999, 12345, 160000, -1, -2, -50, -160000}) {
    MotionPlanner p;
    p.setLimits(20000, 64000);
    p.setPosition(1000);
    p.moveTo(1000 + d);
    Run r = runPlanner(p);
    CHECK(r.endPos == 1000 + d);
    CHECK(static_cast<int64_t>(r.intervals.size()) == std::llabs(d));
    for (int dir : r.dirs) CHECK(dir == (d > 0 ? 1 : -1));
    CHECK_FALSE(p.running());
    CHECK(p.speed() == 0.0);
  }
}

TEST_CASE("planner: viteza maxima nu este niciodata depasita") {
  MotionPlanner p;
  const double vmax = 20000, acc = 64000;  // 250 mm/s, 800 mm/s^2 la 80 pasi/mm
  p.setLimits(vmax, acc);
  p.setPosition(0);
  p.moveTo(160000);
  Run r = runPlanner(p);
  double minInt = *std::min_element(r.intervals.begin(), r.intervals.end());
  CHECK(minInt >= 1e6 / vmax - 1e-6);
  CHECK(minInt == doctest::Approx(1e6 / vmax).epsilon(1e-9));  // ajunge la vmax (cursa lunga)
}

TEST_CASE("planner: rampa de accelerare simetrica cu decelerarea") {
  MotionPlanner p;
  p.setLimits(20000, 64000);
  p.setPosition(0);
  p.moveTo(50000);
  Run r = runPlanner(p);
  const size_t n = r.intervals.size();
  for (size_t i = 0; i < n / 2; ++i) {
    CHECK(r.intervals[i] == doctest::Approx(r.intervals[n - 1 - i]).epsilon(1e-6));
  }
  // numarul de pasi de accelerare = v^2/(2a)
  size_t accelSteps = 0;
  while (accelSteps + 1 < n && r.intervals[accelSteps] > 1e6 / 20000 + 1e-6) ++accelSteps;
  CHECK(std::fabs(static_cast<double>(accelSteps) - 20000.0 * 20000.0 / (2 * 64000.0)) <= 1.0);
}

TEST_CASE("planner: deplasare scurta => profil triunghiular") {
  MotionPlanner p;
  const double vmax = 20000, acc = 64000;
  p.setLimits(vmax, acc);
  p.setPosition(0);
  const int32_t d = 800;  // 10 mm: varf teoretic sqrt(a*d) = 7155 pasi/s < vmax
  p.moveTo(d);
  Run r = runPlanner(p);
  double minInt = *std::min_element(r.intervals.begin(), r.intervals.end());
  double peak = 1e6 / minInt;
  CHECK(peak < vmax);
  CHECK(peak == doctest::Approx(MotionPlanner::peakSpeed(d, vmax, acc)).epsilon(0.01));
  // varful este la mijloc
  size_t idx = std::min_element(r.intervals.begin(), r.intervals.end()) - r.intervals.begin();
  CHECK(std::fabs(static_cast<double>(idx) - d / 2.0) <= 1.5);
}

TEST_CASE("planner: timpul total corespunde formulei analitice") {
  for (int32_t d : {800, 8000, 80000, 160000}) {
    MotionPlanner p;
    p.setLimits(20000, 64000);
    p.setPosition(0);
    p.moveTo(d);
    Run r = runPlanner(p);
    CHECK(r.totalUs / 1e6 == doctest::Approx(MotionPlanner::moveTimeSec(d, 20000, 64000)).epsilon(0.01));
  }
}

TEST_CASE("planner: stop() decelereaza exact cu distanta de franare") {
  MotionPlanner p;
  p.setLimits(20000, 64000);
  p.setPosition(0);
  p.moveTo(160000);
  StepCmd c;
  for (int i = 0; i < 20000; ++i) p.next(c);  // la vmax
  const double v = p.speed();
  CHECK(v == doctest::Approx(20000));
  const int32_t at = p.position();
  p.stop();
  Run r = runPlanner(p);
  CHECK(r.endPos - at == MotionPlanner::stoppingSteps(v, 64000));
  CHECK(r.endPos < 160000);
  for (size_t i = 1; i < r.intervals.size(); ++i) CHECK(r.intervals[i] >= r.intervals[i - 1] - 1e-9);
}

TEST_CASE("planner: re-tintire in spate => franare, o singura inversare, pozitie exacta") {
  MotionPlanner p;
  p.setLimits(20000, 64000);
  p.setPosition(0);
  p.moveTo(100000);
  StepCmd c;
  for (int i = 0; i < 10000; ++i) p.next(c);
  p.moveTo(5000);  // in spate
  Run r = runPlanner(p);
  CHECK(r.endPos == 5000);
  int changes = 0;
  for (size_t i = 1; i < r.dirs.size(); ++i) changes += r.dirs[i] != r.dirs[i - 1];
  CHECK(changes == 1);
  for (double iv : r.intervals) CHECK(iv >= 1e6 / 20000 - 1e-6);
}

TEST_CASE("planner: re-tintire mai departe in acelasi sens fara oprire") {
  MotionPlanner p;
  p.setLimits(20000, 64000);
  p.setPosition(0);
  p.moveTo(10000);
  StepCmd c;
  for (int i = 0; i < 6000; ++i) p.next(c);
  p.moveTo(30000);
  bool stoppedEarly = false;
  while (p.next(c)) {
    if (p.speed() == 0.0 && p.position() != 30000) stoppedEarly = true;
  }
  CHECK_FALSE(stoppedEarly);
  CHECK(p.position() == 30000);
}

TEST_CASE("planner: reducerea vitezei maxime in miscare") {
  MotionPlanner p;
  p.setLimits(20000, 64000);
  p.setPosition(0);
  p.moveTo(200000);
  StepCmd c;
  for (int i = 0; i < 20000; ++i) p.next(c);
  p.setLimits(5000, 64000);
  Run r = runPlanner(p);
  CHECK(r.endPos == 200000);
  // dupa franare, la vmax nou
  CHECK(r.intervals[r.intervals.size() / 2] == doctest::Approx(1e6 / 5000).epsilon(1e-6));
}

TEST_CASE("planner: un singur pas din repaus") {
  MotionPlanner p;
  p.setLimits(20000, 64000);
  p.setPosition(0);
  p.moveTo(1);
  StepCmd c;
  REQUIRE(p.next(c));
  CHECK(c.dir == 1);
  CHECK(c.intervalUs == doctest::Approx(2.0 / std::sqrt(64000.0) * 1e6));
  CHECK_FALSE(p.next(c));
}

TEST_CASE("PlannerStepper: timp real si forceStop") {
  PlannerStepper s;
  s.setSpeedAccel(20000, 64000);
  s.setPosition(0);
  s.moveTo(16000);
  double t = 0;
  while (s.isRunning() && t < 10e6) {
    s.advanceUs(100);
    t += 100;
  }
  CHECK(s.position() == 16000);
  CHECK(t / 1e6 == doctest::Approx(MotionPlanner::moveTimeSec(16000, 20000, 64000)).epsilon(0.01));
  s.moveTo(0);
  s.advanceUs(100000);
  const int32_t p = s.position();
  s.forceStop();
  s.advanceUs(100000);
  CHECK(s.position() == p);
  CHECK_FALSE(s.isRunning());
}

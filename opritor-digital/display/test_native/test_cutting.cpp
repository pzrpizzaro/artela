// Paritate cu aplicatia: aceleasi cazuri si aceleasi rezultate ca in
// app/src/domain/cutting.test.ts, sequence.test.ts, expr.test.ts, units.ts.
#include <algorithm>
#include <cmath>
#include <functional>

#include "Cutting.h"
#include "doctest.h"

using namespace hmi;

static Part part(double length = 742.5, int qty = 4, double bandA = 0, double bandB = 0, bool flip = false) {
  Part p;
  p.id = "p";
  p.name = "Raft";
  p.length = length;
  p.quantity = qty;
  p.bandA = bandA;
  p.bandB = bandB;
  p.priority = 3;
  p.flip = flip;
  return p;
}

TEST_CASE("cut length (cutting.test.ts)") {
  CHECK(cutLength(600, 2, 2, DimensionMode::Cut, 0) == 600);
  CHECK(cutLength(600, 2, 0.4, DimensionMode::Final, 0) == 597.6);
  CHECK(cutLength(600, 1, 1, DimensionMode::Final, 0) == 598);
  CHECK(cutLength(600, 0, 0, DimensionMode::Cut, 1.5) == 601.5);
  CHECK(cutLength(600, 2, 2, DimensionMode::Final, 1) == 597);
}

TEST_CASE("stop position (cutting.test.ts)") {
  CutSettings s{3.2, DimensionMode::Final, 0, 0, 0};
  CHECK(partStopPosition(part(), s) == 742.5);
  CutSettings s5 = s;
  s5.kerf = 5;
  CHECK(partStopPosition(part(), s5) == 742.5);  // kerf-ul nu se scade din piesa
  CHECK(stopPosition(500, CutSettings{0, DimensionMode::Final, 0, 0.3, 0}) == 500.3);
  CHECK(stopPosition(500, CutSettings{0, DimensionMode::Final, 0, -0.25, 0}) == 499.75);
  CHECK(stopPosition(500, CutSettings{0, DimensionMode::Final, 0, 0, 50}, true) == 450);
  CHECK(stopPosition(500, CutSettings{0, DimensionMode::Final, 0, 0, 50}, false) == 500);
  CutSettings f = s;
  f.flipOffset = 20;
  CHECK(partStopPosition(part(742.5, 4, 0, 0, true), f) == 722.5);
  Part p = part(800, 1, 2, 2);
  CutSettings a{3.2, DimensionMode::Final, 0.5, 0, 0};
  CHECK(partCutLength(p, a) == 796.5);
  a.calibrationOffset = 0.1;
  CHECK(partStopPosition(p, a) == 796.6);
}

TEST_CASE("sequential cutting from one board (cutting.test.ts)") {
  auto p = planSequential(2440, {600, 600, 600}, 3, 10);
  CHECK(p.cuts[0].position == 600);
  CHECK(p.consumed == 13 + 3 * 603);
  CHECK(p.remaining == 2440 - 13 - 1809);
  CHECK(p.fits);
  CHECK(p.cuts[0].boardOffset == 613);
  CHECK(p.cuts[1].boardOffset == 1216);
  auto q = planSequential(1000, {400, 400, 400}, 3, 0);
  CHECK_FALSE(q.fits);
  CHECK(q.fitCount == 2);
  auto r = planSequential(1206, {600, 603}, 3, 0);
  CHECK(r.cuts[1].lastWithoutKerf);
  CHECK(r.fits);
  CHECK(r.remaining == 0);
  auto c = planSequential(1000, {300}, 3, 0, CutSettings{0, DimensionMode::Final, 0, 0.2, 0});
  CHECK(c.cuts[0].position == 300.2);
  CHECK(travelDistance({100, 50, 300}, 0) == 400);
  CHECK(travelDistance({}, 10) == 0);
}

namespace {
Part mk(const char* name, double length, int qty = 1, int prio = 3) {
  Part p;
  p.id = name;
  p.name = name;
  p.length = length;
  p.quantity = qty;
  p.priority = prio;
  return p;
}
const CutSettings kSeq{3, DimensionMode::Cut, 0, 0, 0};
std::vector<CutStep> steps() {
  return buildSteps({mk("A", 500), mk("B", 1200), mk("C", 300), mk("D", 1200, 2, 1), mk("E", 500, 1, 2), mk("F", 800)},
                    kSeq);
}
std::vector<double> positions(const std::vector<CutStep>& s) {
  std::vector<double> v;
  for (auto& x : s) v.push_back(x.position);
  return v;
}
std::string names(const std::vector<CutStep>& s) {
  std::string v;
  for (auto& x : s) v += x.name;
  return v;
}
}  // namespace

TEST_CASE("sequence sorting (sequence.test.ts)") {
  CHECK(positions(sortSteps(steps(), SortStrategy::LongToShort)) == std::vector<double>{1200, 1200, 800, 500, 500, 300});
  CHECK(positions(sortSteps(steps(), SortStrategy::ShortToLong)) == std::vector<double>{300, 500, 500, 800, 1200, 1200});
  CHECK(names(sortSteps(steps(), SortStrategy::Priority)) == "DEBFAC");
  CHECK(names(sortSteps(steps(), SortStrategy::AsEntered)) == "AEBDCF");
}

TEST_CASE("minTravel is optimal (brute force) for several start positions") {
  auto s = steps();
  for (double from : {0.0, 400.0, 700.0, 1000.0, 2000.0}) {
    std::vector<int> idx{0, 1, 2, 3, 4, 5};
    double best = 1e18;
    do {
      std::vector<CutStep> perm;
      for (int i : idx) perm.push_back(s[i]);
      best = std::min(best, sequenceTravel(perm, from));
    } while (std::next_permutation(idx.begin(), idx.end()));
    CHECK(sequenceTravel(sortSteps(s, SortStrategy::MinTravel, from), from) == doctest::Approx(best));
  }
}

TEST_CASE("totals, zero quantity skipped, done clamped") {
  auto t = totals(steps());
  CHECK(t.pieces == 7);
  CHECK(t.totalLength == 500 + 1200 + 300 + 2400 + 500 + 800);
  Part y = mk("Y", 100, 2);
  y.done = 5;
  auto s = buildSteps({mk("Z", 100, 0), y}, kSeq);
  REQUIRE(s.size() == 1);
  CHECK(s[0].done == 2);
}

TEST_CASE("expression parser (expr.test.ts)") {
  auto v = [](const char* e, bool inch = false) {
    auto r = evaluate(e, inch);
    REQUIRE_MESSAGE(r.ok, e);
    return r.value;
  };
  CHECK(v("600-2*18") == 564);
  CHECK(v("600 - 2 × 18") == 564);
  CHECK(v("(800+18)/2") == 409);
  CHECK(v("1/2") == 0.5);
  CHECK(v("742,5") == 742.5);
  CHECK(v("10*3+2") == 32);
  CHECK(v("-5+10") == 5);
  CHECK(v("2*(3+4)") == 14);
  CHECK(v("100÷4") == 25);
  CHECK(v("600−18") == 582);  // minus tipografic (tastatura afisajului)
  CHECK(v("1in") == doctest::Approx(25.4));
  CHECK(v("2\"") == doctest::Approx(50.8));
  CHECK(v("1ft") == doctest::Approx(304.8));
  CHECK(v("60cm") == 600);
  CHECK(v("1,2m") == 1200);
  CHECK(v("1m - 18mm") == 982);
  CHECK(v("600mm - 1in") == doctest::Approx(574.6));
  CHECK(v("3 1/2", true) == doctest::Approx(88.9));
  CHECK(v("29 3/16", true) == doctest::Approx(29.1875 * 25.4));
  CHECK(v("1/2", true) == doctest::Approx(12.7));
  CHECK(v("-3 1/2", true) == doctest::Approx(-88.9));
  CHECK(v("3 1/2\"") == doctest::Approx(88.9));
  CHECK(v("10 - 1/4", true) == doctest::Approx(9.75 * 25.4));
  CHECK(v("2*18", true) == doctest::Approx(36 * 25.4));
  CHECK(v("10in/2") == doctest::Approx(127));
  for (const char* bad : {"", "2+", "(2+3", "5/0", "1.2.3", "abc", "2**"}) CHECK_FALSE(evaluate(bad).ok);
  CHECK(evaluate("5/0").err == "Împărțire la zero");
  CHECK(evaluate("12").value == 12);
}

TEST_CASE("number formatting with decimal comma (units.ts)") {
  CHECK(formatNumber(742.5) == "742,5");
  CHECK(formatNumber(742.5, 1, false) == "742.5");
  CHECK(formatNumber(718, 2) == "718");
  CHECK(formatNumber(594.44, 1) == "594,4");
  CHECK(formatNumber(-0.01, 1) == "0");
  CHECK(formatNumber(0.1 + 0.2, 2) == "0,3");
  CHECK(formatNumber(1.005, 2) == "1,01");  // fara zgomot binar (ca round() din units.ts)
  CHECK(roundTo(2.675, 2) == 2.68);
}

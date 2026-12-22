#include <cmath>

#include "SimMachine.h"
#include "doctest.h"

using namespace opritor;
using sim::SimMachine;

namespace {
// pozitie reala (fizica) asteptata pentru o cota comandata: homeOffset = fata la senzor
double expectFace(const SimMachine& m, double cmdMm) { return m.homeAtMm + (cmdMm - m.cfg.homeOffset); }
}  // namespace

TEST_CASE("pornire: needsHoming, move refuzat cu NOT_HOMED") {
  SimMachine m;
  CHECK(m.ctl.state() == State::Boot);
  m.boot();
  CHECK(m.ctl.state() == State::NeedsHoming);
  CHECK_FALSE(m.ctl.homed());
  CHECK(m.ctl.moveTo(100) == ErrorCode::NOT_HOMED);
  CHECK(m.ctl.setZero(10) == ErrorCode::NOT_HOMED);
  CHECK(m.ctl.calibrate(100, 100) == ErrorCode::NOT_HOMED);
}

TEST_CASE("pornire: pozitia din NVS e afisata dar netrustata") {
  SimMachine m;
  m.boot(733.5f);
  CHECK(m.ctl.positionMm() == doctest::Approx(733.5).epsilon(1e-4));
  CHECK(m.ctl.state() == State::NeedsHoming);
}

TEST_CASE("pornire cu E-STOP apasat => estop; cu limita activa => fault") {
  SimMachine a;
  a.estopBtn = true;
  a.boot();
  CHECK(a.ctl.state() == State::EStop);
  SimMachine b;
  b.faceMm = 2060;
  b.boot();
  CHECK(b.ctl.state() == State::Fault);
}

TEST_CASE("homing: cautare rapida, retragere, cautare lenta, pozitie = homeOffset") {
  SimMachine m;
  m.cfg.homeOffset = 12.5f;
  m.homeAtMm = 0.0;
  m.faceMm = 900;
  m.boot();
  m.resetTrace();
  REQUIRE(m.ctl.home() == ErrorCode::OK);
  CHECK(m.ctl.state() == State::Homing);
  CHECK(m.ctl.moveTo(100) == ErrorCode::NOT_HOMED);
  REQUIRE(m.runUntil([&] { return m.ctl.state() != State::Homing; }));
  CHECK(m.ctl.state() == State::Idle);
  CHECK(m.ctl.homed());
  CHECK(m.ctl.positionMm() == doctest::Approx(12.5).epsilon(1e-6));
  CHECK(m.rec.count(EventType::Homed) == 1);
  // senzorul a fost depasit doar cu distanta de franare (40mm/s, 800mm/s^2 => 1 mm)
  CHECK(m.minFace > -1.2);
  // fast seek -> stop -> backoff -> slow seek: 2 inversari
  CHECK(m.dirChanges == 2);
  // fata e fix la punctul de comutare (precizie < 1 pas la viteza lenta)
  CHECK(std::fabs(m.faceMm - m.homeAtMm) < 0.02);
}

TEST_CASE("homing repetabil: precizie < 0.02 mm pornind din pozitii diferite") {
  for (double start : {50.0, 400.0, 1999.0, 3.0}) {
    SimMachine m;
    m.faceMm = start;
    m.boot();
    REQUIRE(m.homeAndWait());
    CHECK(std::fabs(m.faceMm - m.homeAtMm) < 0.02);
  }
}

TEST_CASE("homing pornind de pe senzor: eliberare apoi referentiere") {
  SimMachine m;
  m.faceMm = -0.5;  // deja pe senzor
  m.boot();
  REQUIRE(m.ctl.home() == ErrorCode::OK);
  REQUIRE(m.runUntil([&] { return m.ctl.state() != State::Homing; }));
  CHECK(m.ctl.state() == State::Idle);
  CHECK(std::fabs(m.faceMm - m.homeAtMm) < 0.02);
}

TEST_CASE("homing fara senzor => fault") {
  SimMachine m;
  m.homeSensorPresent = false;
  m.limitAtMm = 1e9;
  m.boot();
  REQUIRE(m.ctl.home() == ErrorCode::OK);
  REQUIRE(m.runUntil([&] { return m.ctl.state() != State::Homing; }, 200000));
  CHECK(m.ctl.state() == State::Fault);
  CHECK_FALSE(m.ctl.homed());
  CHECK(m.ctl.moveTo(10) == ErrorCode::FAULT);
  CHECK(m.ctl.home() == ErrorCode::FAULT);
  CHECK(m.ctl.estopReset() == ErrorCode::OK);
  CHECK(m.ctl.state() == State::NeedsHoming);
}

TEST_CASE("move: ajunge exact, eveniment arrived, target null dupa sosire") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(1234.567f) == ErrorCode::OK);
  CHECK(m.ctl.state() == State::Moving);
  CHECK(m.ctl.hasTarget());
  CHECK(m.ctl.targetMm() == doctest::Approx(1234.567).epsilon(1e-5));
  REQUIRE(m.settle());
  CHECK(m.ctl.state() == State::Idle);
  CHECK_FALSE(m.ctl.hasTarget());
  CHECK(m.ctl.positionMm() == doctest::Approx(1234.5625).epsilon(1e-6));  // rotunjire la 1/80 mm
  CHECK(std::fabs(m.faceMm - expectFace(m, 1234.567)) < 0.0126);
  REQUIRE(m.rec.last(EventType::Arrived));
  CHECK(m.rec.last(EventType::Arrived)->value == doctest::Approx(1234.5625).epsilon(1e-6));
}

TEST_CASE("anti-backlash: apropiere finala mereu din approachDir (+)") {
  SimMachine m;
  m.backlashMm = 0.05;
  m.cfg.backlash = 0.05f;
  m.boot();
  REQUIRE(m.homeAndWait());
  // de jos in sus: fara depasire
  REQUIRE(m.ctl.moveTo(500) == ErrorCode::OK);
  REQUIRE(m.settle());
  m.resetTrace();
  REQUIRE(m.ctl.moveTo(800) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(m.maxFace <= expectFace(m, 800) + 0.013);
  CHECK(m.dirChanges == 0);
  const double faceUp = m.faceMm;
  // de sus in jos: depaseste cu approachDist si revine
  REQUIRE(m.ctl.moveTo(1500) == ErrorCode::OK);
  REQUIRE(m.settle());
  m.resetTrace();
  REQUIRE(m.ctl.moveTo(800) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(m.minFace == doctest::Approx(expectFace(m, 800) - 2.0).epsilon(0.001));
  CHECK(m.dirChanges == 1);
  // aceeasi pozitie fizica indiferent de sensul din care s-a venit
  CHECK(std::fabs(m.faceMm - faceUp) < 1e-9);
  CHECK(std::fabs(m.faceMm - expectFace(m, 800)) < 0.013);
}

TEST_CASE("anti-backlash: punctul intermediar respecta minPos") {
  SimMachine m;
  m.cfg.minPos = 10;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(300) == ErrorCode::OK);
  REQUIRE(m.settle());
  m.resetTrace();
  REQUIRE(m.ctl.moveTo(11) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(m.minFace >= expectFace(m, 10) - 0.02);
}

TEST_CASE("compensare joc la jog impotriva approachDir") {
  SimMachine m;
  m.backlashMm = 0.2;
  m.cfg.backlash = 0.2f;
  m.cfg.approachDist = 0.0f;  // fara depasire: se bazeaza pe compensare
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(600) == ErrorCode::OK);
  REQUIRE(m.settle());
  REQUIRE(m.ctl.moveTo(400) == ErrorCode::OK);  // in jos, cu compensare
  REQUIRE(m.settle());
  CHECK(std::fabs(m.faceMm - expectFace(m, 400)) < 0.013);
  REQUIRE(m.ctl.moveTo(500) == ErrorCode::OK);  // inversare in sus
  REQUIRE(m.settle());
  CHECK(std::fabs(m.faceMm - expectFace(m, 500)) < 0.013);
}

TEST_CASE("limite software: OUT_OF_RANGE") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  CHECK(m.ctl.moveTo(2000.5f) == ErrorCode::OUT_OF_RANGE);
  CHECK(m.ctl.moveTo(-0.5f) == ErrorCode::OUT_OF_RANGE);
  CHECK(m.ctl.moveTo(NAN) == ErrorCode::BAD_REQUEST);
  CHECK(m.ctl.moveTo(2000.0f) == ErrorCode::OK);
  REQUIRE(m.settle());
  // jog-ul este limitat la maxPos; la capat => OUT_OF_RANGE
  CHECK(m.ctl.jog(+5) == ErrorCode::OUT_OF_RANGE);
  CHECK(m.ctl.jogStart(+1) == ErrorCode::OUT_OF_RANGE);
  CHECK(m.ctl.jog(-5) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(m.ctl.positionMm() == doctest::Approx(1995).epsilon(1e-6));
  CHECK(m.ctl.jog(+50) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(m.ctl.positionMm() == doctest::Approx(2000).epsilon(1e-6));
}

TEST_CASE("BUSY: comenzi incompatibile in timpul miscarii (inclusiv move)") {
  SimMachine m;
  m.boot();
  REQUIRE(m.ctl.home() == ErrorCode::OK);
  m.tick(10);
  CHECK(m.ctl.home() == ErrorCode::BUSY);
  CHECK(m.ctl.jog(5) == ErrorCode::BUSY);
  REQUIRE(m.runUntil([&] { return m.ctl.state() != State::Homing; }));
  REQUIRE(m.ctl.moveTo(1500) == ErrorCode::OK);
  m.tick(300);
  CHECK(m.ctl.home() == ErrorCode::BUSY);
  CHECK(m.ctl.jog(5) == ErrorCode::BUSY);
  CHECK(m.ctl.setZero(3) == ErrorCode::BUSY);
  CHECK(m.ctl.canReconfigure() == ErrorCode::BUSY);
  CHECK(m.ctl.moveTo(200) == ErrorCode::BUSY);  // fara re-tintire
  REQUIRE(m.settle());
  CHECK(m.ctl.positionMm() == doctest::Approx(1500).epsilon(1e-6));
  CHECK(m.ctl.moveTo(200) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(std::fabs(m.faceMm - expectFace(m, 200)) < 0.013);
}

TEST_CASE("stop: decelerare, stare idle, target anulat") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(1800) == ErrorCode::OK);
  m.tick(1000);
  CHECK(m.ctl.stop() == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(m.ctl.state() == State::Idle);
  CHECK(m.ctl.positionMm() < 1800);
  CHECK(m.rec.count(EventType::Arrived) == 0);
  CHECK_FALSE(m.ctl.hasTarget());
}

TEST_CASE("E-STOP hardware: latch si reguli de reset") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(1500) == ErrorCode::OK);
  m.tick(500);
  m.estopBtn = true;
  m.tick(1);
  CHECK(m.ctl.state() == State::EStop);
  CHECK_FALSE(m.ctl.homed());
  CHECK_FALSE(m.stepper.enabled());
  CHECK_FALSE(m.stepper.isRunning());
  REQUIRE(m.rec.last(EventType::EStop));
  CHECK(std::string(m.rec.last(EventType::EStop)->detail) == "hw");
  CHECK(m.ctl.moveTo(100) == ErrorCode::ESTOP);
  CHECK(m.ctl.jog(1) == ErrorCode::ESTOP);
  CHECK(m.ctl.home() == ErrorCode::ESTOP);
  // reset refuzat cat timp butonul este apasat
  CHECK(m.ctl.estopReset() == ErrorCode::ESTOP);
  CHECK(m.ctl.state() == State::EStop);
  // butonul eliberat: inca latch-uit pana la reset explicit
  m.estopBtn = false;
  m.tick(50);
  CHECK(m.ctl.state() == State::EStop);
  CHECK(m.ctl.estopReset() == ErrorCode::OK);
  CHECK(m.ctl.state() == State::NeedsHoming);
  CHECK(m.stepper.enabled());
  CHECK(m.ctl.moveTo(100) == ErrorCode::NOT_HOMED);
  REQUIRE(m.homeAndWait());
}

TEST_CASE("E-STOP software in repaus pastreaza referinta; in miscare o pierde; hardware o pierde mereu") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  CHECK(m.ctl.softEStop() == ErrorCode::OK);
  CHECK(m.ctl.state() == State::EStop);
  CHECK(std::string(m.rec.last(EventType::EStop)->detail) == "sw");
  CHECK(m.ctl.moveTo(500) == ErrorCode::ESTOP);
  m.tick(10);
  CHECK(m.ctl.state() == State::EStop);
  CHECK(m.ctl.estopReset() == ErrorCode::OK);
  CHECK(m.ctl.state() == State::Idle);  // repaus: referinta pastrata
  CHECK(m.ctl.homed());
  // E-STOP hardware in repaus: releul taie alimentarea motorului => referinta
  // se pierde MEREU (pozitia in micropasi se poate deplasa)
  m.estopBtn = true;
  m.tick(5);
  CHECK(m.ctl.state() == State::EStop);
  CHECK_FALSE(m.ctl.homed());
  CHECK(std::string(m.rec.last(EventType::EStop)->detail) == "hw");
  m.estopBtn = false;
  m.tick(5);
  CHECK(m.ctl.estopReset() == ErrorCode::OK);
  CHECK(m.ctl.state() == State::NeedsHoming);
  CHECK(m.ctl.moveTo(500) == ErrorCode::NOT_HOMED);
  // butonul hardware apasat peste un E-STOP software deja activ: tot pierdere
  REQUIRE(m.homeAndWait());
  CHECK(m.ctl.softEStop() == ErrorCode::OK);
  CHECK(m.ctl.homed());
  const int nEstop = m.rec.count(EventType::EStop);
  m.estopBtn = true;
  m.tick(5);
  CHECK(m.ctl.state() == State::EStop);
  CHECK_FALSE(m.ctl.homed());
  CHECK(m.rec.count(EventType::EStop) == nEstop + 1);
  CHECK(std::string(m.rec.last(EventType::EStop)->detail) == "hw");
  m.estopBtn = false;
  m.tick(5);
  CHECK(m.ctl.estopReset() == ErrorCode::OK);
  CHECK(m.ctl.state() == State::NeedsHoming);
  REQUIRE(m.homeAndWait());
  // in miscare: referinta pierduta
  REQUIRE(m.ctl.moveTo(900) == ErrorCode::OK);
  m.tick(200);
  m.ctl.softEStop();
  CHECK_FALSE(m.ctl.homed());
  CHECK(m.ctl.estopReset() == ErrorCode::OK);
  CHECK(m.ctl.state() == State::NeedsHoming);
}

TEST_CASE("fault in repaus (ex. subtensiune) pastreaza referinta") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  m.ctl.externalFault("subtensiune");
  CHECK(m.ctl.state() == State::Fault);
  CHECK(m.ctl.homed());
  CHECK(m.ctl.moveTo(500) == ErrorCode::FAULT);
  CHECK(m.ctl.estopReset() == ErrorCode::OK);
  CHECK(m.ctl.state() == State::Idle);
}

TEST_CASE("jog continuu: watchdog 500 ms opreste fara keep-alive") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.jogStart(+1, 50) == ErrorCode::OK);
  CHECK(m.ctl.state() == State::Jogging);
  CHECK_FALSE(m.ctl.hasTarget());
  m.tick(450);
  CHECK(m.stepper.isRunning());
  m.tick(100);  // > 500 ms fara ping
  REQUIRE(m.settle());
  CHECK(m.ctl.state() == State::Idle);
  CHECK(m.ctl.positionMm() < 50 * 0.6 + 2);
}

TEST_CASE("jog continuu: ping mentine miscarea, jogStop opreste") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.jogStart(+1, 50) == ErrorCode::OK);
  for (int i = 0; i < 10; ++i) {
    m.tick(200);
    m.ctl.ping();
  }
  CHECK(m.stepper.isRunning());
  CHECK(m.ctl.positionMm() > 90);
  CHECK(m.ctl.jogStop() == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(m.ctl.state() == State::Idle);
}

TEST_CASE("jog continuu: deconectarea clientului opreste") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.jogStart(+1, 50) == ErrorCode::OK);
  m.tick(100);
  m.ctl.clientDisconnected();
  REQUIRE(m.settle(2000));
  CHECK(m.ctl.state() == State::Idle);
}

TEST_CASE("jog fara referentiere: permis, limitat la 20 mm/s, fara limite software") {
  SimMachine m;
  m.boot();
  REQUIRE(m.ctl.jog(-30, 250) == ErrorCode::OK);
  m.tick(5);
  REQUIRE(m.runUntil([&] { return std::fabs(m.stepper.speed()) > 0; }));
  double peak = 0;
  m.runUntil([&] {
    peak = std::max(peak, static_cast<double>(std::fabs(m.stepper.speed())));
    return !m.stepper.isRunning();
  });
  REQUIRE(m.settle());
  CHECK(peak <= 20.0 * m.cfg.stepsPerMm + 1);
  CHECK(peak > 15.0 * m.cfg.stepsPerMm);
  CHECK(m.ctl.state() == State::NeedsHoming);
  CHECK(m.faceMm == doctest::Approx(670).epsilon(0.001));
}

TEST_CASE("confirmare: miscarea asteapta butonul CONFIRM") {
  SimMachine m;
  m.cfg.requireConfirm = true;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(600) == ErrorCode::OK);
  CHECK(m.ctl.confirmRequired());
  CHECK(m.ctl.hasTarget());
  CHECK(m.ctl.targetMm() == doctest::Approx(600));
  m.tick(1000);
  CHECK(m.ctl.state() == State::Idle);
  CHECK_FALSE(m.stepper.isRunning());
  m.confirmBtn = true;
  m.tick(1);
  m.confirmBtn = false;
  CHECK(m.ctl.state() == State::Moving);
  CHECK_FALSE(m.ctl.confirmRequired());
  REQUIRE(m.rec.last(EventType::ConfirmPressed));
  CHECK(m.rec.last(EventType::ConfirmPressed)->flag == true);
  REQUIRE(m.settle());
  CHECK(m.ctl.positionMm() == doctest::Approx(600));
  // al doilea move: BUSY cat timp se misca (cu requireConfirm)
  REQUIRE(m.ctl.moveTo(100) == ErrorCode::OK);
  REQUIRE(m.ctl.confirm() == ErrorCode::OK);  // confirmare din aplicatie
  m.tick(50);
  CHECK(m.ctl.moveTo(300) == ErrorCode::BUSY);
  REQUIRE(m.settle());
  CHECK(m.ctl.positionMm() == doctest::Approx(100));
}

TEST_CASE("confirmare: stop anuleaza; confirm fara miscare in asteptare") {
  SimMachine m;
  m.cfg.requireConfirm = true;
  m.boot();
  REQUIRE(m.homeAndWait());
  CHECK(m.ctl.confirm() == ErrorCode::BAD_REQUEST);
  REQUIRE(m.ctl.moveTo(600) == ErrorCode::OK);
  REQUIRE(m.ctl.moveTo(700) == ErrorCode::OK);  // inlocuieste
  CHECK(m.ctl.targetMm() == doctest::Approx(700));
  m.ctl.stop();
  CHECK_FALSE(m.ctl.confirmRequired());
  m.confirmBtn = true;
  m.tick(1);
  CHECK(m.ctl.state() == State::Idle);
  REQUIRE(m.rec.last(EventType::ConfirmPressed));
  CHECK(m.rec.last(EventType::ConfirmPressed)->flag == false);
}

TEST_CASE("interlock: panza pornita blocheaza miscarea; oprire daca porneste in miscare") {
  SimMachine m;
  m.cfg.interlockEnabled = true;
  m.boot();
  REQUIRE(m.homeAndWait());
  m.sawOn = true;
  m.tick(1);
  CHECK(m.ctl.interlockActive());
  CHECK(m.ctl.moveTo(500) == ErrorCode::INTERLOCK);
  CHECK(m.ctl.jog(5) == ErrorCode::INTERLOCK);
  CHECK(m.ctl.jogStart(1) == ErrorCode::INTERLOCK);
  CHECK(m.ctl.home() == ErrorCode::INTERLOCK);
  m.sawOn = false;
  m.tick(1);
  REQUIRE(m.ctl.moveTo(1500) == ErrorCode::OK);
  m.tick(500);
  m.sawOn = true;
  REQUIRE(m.settle());
  CHECK(m.ctl.state() == State::Idle);
  CHECK(m.ctl.positionMm() < 1500);
  CHECK(m.rec.count(EventType::Arrived) == 0);
}

TEST_CASE("interlock dezactivat: intrarea e raportata dar ignorata") {
  SimMachine m;
  m.cfg.interlockEnabled = false;
  m.boot();
  REQUIRE(m.homeAndWait());
  m.sawOn = true;
  m.tick(1);
  CHECK(m.ctl.interlockActive());
  CHECK(m.ctl.moveTo(500) == ErrorCode::OK);
}

TEST_CASE("encoder: abatere de urmarire => stop + fault + eveniment") {
  SimMachine m;
  m.cfg.useEncoder = true;
  m.cfg.encoderMmPerCount = 0.005f;
  m.encMmPerCount = 0.005;
  m.boot();
  REQUIRE(m.homeAndWait());
  CHECK(std::fabs(m.ctl.followingErrorMm()) < 0.03);
  REQUIRE(m.ctl.moveTo(1000) == ErrorCode::OK);
  m.tick(300);
  m.slip = true;  // curea sare / motor blocat
  REQUIRE(m.runUntil([&] { return m.ctl.state() == State::Fault; }, 5000));
  REQUIRE(m.rec.last(EventType::FollowingError));
  CHECK(std::fabs(m.rec.last(EventType::FollowingError)->value) > m.cfg.maxFollowingError);
  CHECK_FALSE(m.ctl.homed());
  CHECK_FALSE(m.stepper.isRunning());
}

TEST_CASE("encoder: bucla inchisa corecteaza eroarea de scara la sosire") {
  SimMachine m;
  m.trueStepsPerMm = 80.0 * 1.0002;  // eroare de scara 0.02% (0.2 mm la 1 m)
  m.cfg.useEncoder = true;
  m.cfg.maxFollowingError = 1.0f;
  m.encMmPerCount = 0.001953125;  // AS5311 (implicit)
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(1500) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(m.ctl.state() == State::Idle);
  CHECK(std::fabs(m.faceMm - expectFace(m, 1500)) < 0.03);
  CHECK(m.rec.logs.size() > 0);
}

TEST_CASE("limita hardware atinsa => fault, eveniment limit") {
  SimMachine m;
  m.limitAtMm = 1000;  // limita fizica mai aproape decat maxPos (montaj gresit)
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(1500) == ErrorCode::OK);
  REQUIRE(m.runUntil([&] { return m.ctl.state() == State::Fault; }, 20000));
  REQUIRE(m.rec.last(EventType::Limit));
  CHECK(std::string(m.rec.last(EventType::Limit)->detail) == "far");
  CHECK_FALSE(m.ctl.homed());
  // reset permis (limita inca activa), apoi homing se departeaza de limita
  CHECK(m.ctl.estopReset() == ErrorCode::OK);
  CHECK(m.ctl.jog(+1) == ErrorCode::OUT_OF_RANGE);
  REQUIRE(m.homeAndWait());
}

TEST_CASE("DIAG (StallGuard / eroare driver) => fault + eveniment stall") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(1500) == ErrorCode::OK);
  m.tick(200);
  m.diag = true;
  m.tick(1);
  CHECK(m.ctl.state() == State::Fault);
  CHECK(m.rec.count(EventType::Stall) == 1);
  CHECK(m.ctl.estopReset() == ErrorCode::FAULT);  // DIAG inca activ
  m.diag = false;
  CHECK(m.ctl.estopReset() == ErrorCode::OK);
}

TEST_CASE("calibrare: stepsPerMm *= commanded/measured (homeOffset = 0)") {
  SimMachine m;
  m.trueStepsPerMm = 79.6;  // fulie/curea reala
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(1000) == ErrorCode::OK);
  REQUIRE(m.settle());
  const double measured = m.faceMm - m.homeAtMm;  // masurat cu ruleta fata de panza
  CHECK(measured == doctest::Approx(1000 * 80 / 79.6).epsilon(1e-4));
  float spm = 0;
  REQUIRE(m.ctl.calibrate(1000, static_cast<float>(measured), &spm) == ErrorCode::OK);
  CHECK(spm == doctest::Approx(80.0 * 1000.0 / measured).epsilon(1e-6));
  CHECK(spm == doctest::Approx(79.6).epsilon(1e-4));
  CHECK(m.ctl.positionMm() == doctest::Approx(measured).epsilon(1e-5));
  REQUIRE(m.ctl.moveTo(1800) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(std::fabs(m.faceMm - 1800) < 0.03);
}

TEST_CASE("calibrare cu homeOffset: distantele fata de referinta") {
  SimMachine m;
  m.trueStepsPerMm = 80.4;
  m.cfg.homeOffset = 50.0f;
  m.cfg.minPos = 50.0f;
  m.homeAtMm = 50.0;  // fata la 50 mm de panza cand comuta senzorul
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(1050) == ErrorCode::OK);
  REQUIRE(m.settle());
  const float measured = static_cast<float>(m.faceMm);
  REQUIRE(m.ctl.calibrate(1050, measured) == ErrorCode::OK);
  CHECK(m.cfg.stepsPerMm == doctest::Approx(80.4).epsilon(2e-4));
  REQUIRE(m.ctl.moveTo(1950) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(std::fabs(m.faceMm - 1950) < 0.03);
}

TEST_CASE("calibrare: valori invalide respinse") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  CHECK(m.ctl.calibrate(0, 100) == ErrorCode::BAD_REQUEST);
  CHECK(m.ctl.calibrate(100, -1) == ErrorCode::BAD_REQUEST);
  CHECK(m.ctl.calibrate(5, 5) == ErrorCode::BAD_REQUEST);  // prea aproape de referinta
  CHECK(m.ctl.calibrate(1000, 500) == ErrorCode::OUT_OF_RANGE);
  CHECK(m.cfg.stepsPerMm == doctest::Approx(80));
}

TEST_CASE("setZero: declara pozitia curenta (ajusteaza homeOffset)") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(100) == ErrorCode::OK);
  REQUIRE(m.settle());
  REQUIRE(m.ctl.setZero(103.2f) == ErrorCode::OK);
  CHECK(m.ctl.positionMm() == doctest::Approx(103.2).epsilon(1e-5));
  CHECK(m.cfg.homeOffset == doctest::Approx(3.2).epsilon(1e-4));
  REQUIRE(m.ctl.moveTo(503.2f) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(std::fabs((m.faceMm - m.homeAtMm) - 500.0) < 0.013);
  // dupa o noua referentiere pozitia ramane consecventa
  REQUIRE(m.homeAndWait());
  CHECK(m.ctl.positionMm() == doctest::Approx(3.2).epsilon(1e-4));
}

TEST_CASE("configurare: schimbarea micropasilor / sensului cere referentiere") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  Config old = m.cfg;
  m.cfg.microsteps = 32;
  m.cfg.stepsPerMm = 160;
  m.ctl.onConfigChanged(old);
  CHECK(m.ctl.state() == State::NeedsHoming);
  CHECK_FALSE(m.ctl.homed());
  REQUIRE(m.homeAndWait());
  old = m.cfg;
  m.cfg.maxSpeed = 100;  // nu afecteaza referinta
  m.ctl.onConfigChanged(old);
  CHECK(m.ctl.homed());
  old = m.cfg;
  m.cfg.invertDir = true;
  m.ctl.onConfigChanged(old);
  CHECK_FALSE(m.ctl.homed());
  CHECK(m.stepper.inverted());
}

TEST_CASE("pasi pierduti detectati prin senzorul home") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(500) == ErrorCode::OK);
  REQUIRE(m.settle());
  m.displace(-499);  // opritorul a fost impins fizic / curea sarita (simulare)
  m.resetTrace();
  REQUIRE(m.ctl.moveTo(100) == ErrorCode::OK);
  REQUIRE(m.runUntil([&] { return m.ctl.state() != State::Moving; }, 20000));
  CHECK(m.ctl.state() == State::Fault);
  REQUIRE(m.rec.last(EventType::Limit));
  CHECK(std::string(m.rec.last(EventType::Limit)->detail) == "home");
}

TEST_CASE("implicite hardware rev. A: approachDir -1, cursa 130..2130, apropiere spre panza") {
  SimMachine m;
  m.cfg = Config();  // implicitele reale
  m.cfg.requireConfirm = false;
  m.limitAtMm = 2160.0;
  m.homeAtMm = 130.0;  // fata la 130 mm de panza cand comuta senzorul (= homeOffset implicit)
  m.faceMm = 900;
  m.boot();
  REQUIRE(m.homeAndWait());
  CHECK(m.ctl.positionMm() == doctest::Approx(130));
  CHECK(m.ctl.moveTo(129) == ErrorCode::OUT_OF_RANGE);
  CHECK(m.ctl.moveTo(2131) == ErrorCode::OUT_OF_RANGE);
  // de jos in sus: depaseste cu 2 mm si revine spre panza
  m.resetTrace();
  REQUIRE(m.ctl.moveTo(1000) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(m.maxFace == doctest::Approx(1002.0).epsilon(1e-4));
  CHECK(m.dirChanges == 1);
  CHECK(std::fabs(m.faceMm - 1000.0) < 0.013);
  const double f1 = m.faceMm;
  // de sus in jos: direct, fara depasire
  REQUIRE(m.ctl.moveTo(2130) == ErrorCode::OK);
  REQUIRE(m.settle());
  m.resetTrace();
  REQUIRE(m.ctl.moveTo(1000) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(m.dirChanges == 0);
  CHECK(std::fabs(m.faceMm - f1) < 1e-9);
}

TEST_CASE("homing: a doua trecere la 2 mm/s") {
  SimMachine m;
  m.faceMm = 300;
  m.boot();
  REQUIRE(m.ctl.home() == ErrorCode::OK);
  // asteapta faza lenta: dupa retragere, viteza nu depaseste 2 mm/s pana la final
  double maxSlow = 0;
  int reversals = 0;
  int lastSign = 0;
  REQUIRE(m.runUntil([&] {
    const float v = m.stepper.speed();
    const int sg = v > 0 ? 1 : (v < 0 ? -1 : 0);
    if (sg != 0 && sg != lastSign) {
      if (lastSign != 0) ++reversals;
      lastSign = sg;
    }
    if (reversals >= 2) maxSlow = std::max(maxSlow, static_cast<double>(std::fabs(v)) / 80.0);
    return m.ctl.state() != State::Homing;
  }));
  CHECK(reversals == 2);
  CHECK(maxSlow > 1.0);
  CHECK(maxSlow <= 2.0 + 1e-3);
}

TEST_CASE("compensare termica: scara corectata cu 11.5e-6/K") {
  SimMachine m;
  m.cfg.tempComp = true;
  m.cfg.tempCal = 20.0f;
  m.boot();
  REQUIRE(m.homeAndWait());
  m.ctl.setTemperature(30.0f);  // +10 K
  // mecanica: la +10 K cureaua e mai lunga => un pas misca mai mult
  m.trueStepsPerMm = 80.0 / (1.0 + 11.5e-6 * 10.0);
  REQUIRE(m.ctl.moveTo(2000) == ErrorCode::OK);
  REQUIRE(m.settle());
  CHECK(std::fabs(m.faceMm - 2000.0) < 0.013);
  CHECK(m.ctl.stepsPerMmEffective() == doctest::Approx(80.0 / (1 + 11.5e-5)).epsilon(1e-7));
  // fara compensare eroarea ar fi fost ~0.23 mm
  Config old = m.cfg;
  m.cfg.tempComp = false;
  m.ctl.onConfigChanged(old);
  CHECK(m.ctl.stepsPerMmEffective() == doctest::Approx(80.0));
  // temperatura nu se aplica in timpul miscarii
  old = m.cfg;
  m.cfg.tempComp = true;
  m.ctl.onConfigChanged(old);
  REQUIRE(m.ctl.moveTo(500) == ErrorCode::OK);
  m.tick(50);
  m.ctl.setTemperature(40.0f);
  CHECK(m.ctl.stepsPerMmEffective() == doctest::Approx(80.0 / (1 + 11.5e-5)).epsilon(1e-7));
}

TEST_CASE("nicio reluare automata: deconectarea anuleaza miscarea in asteptare") {
  SimMachine m;
  m.cfg.requireConfirm = true;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(600) == ErrorCode::OK);
  CHECK(m.ctl.confirmRequired());
  m.ctl.clientDisconnected();
  CHECK_FALSE(m.ctl.confirmRequired());
  m.confirmBtn = true;
  m.tick(30);
  CHECK(m.ctl.state() == State::Idle);
  CHECK_FALSE(m.stepper.isRunning());
}

TEST_CASE("subtensiune / defect extern => fault") {
  SimMachine m;
  m.boot();
  REQUIRE(m.homeAndWait());
  REQUIRE(m.ctl.moveTo(1000) == ErrorCode::OK);
  m.tick(100);
  m.ctl.externalFault("subtensiune");
  CHECK(m.ctl.state() == State::Fault);
  CHECK_FALSE(m.stepper.isRunning());
  CHECK(m.ctl.lastError().find("subtensiune") != std::string::npos);
}

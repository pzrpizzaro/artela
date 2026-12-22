// View-model: actualizari din status/evenimente, fluxul MUTĂ -> CONFIRM -> ajuns,
// pierderea legaturii, sesiunea de debitare, jog tinut apasat.
#include "App.h"
#include "doctest.h"
#include "test_util.h"

using namespace hmi;
using namespace testutil;

namespace {
struct Fx {
  uint32_t now = 5000;
  MemoryStorage st;
  App app{&st};
  Wire wire;
  std::string pid;
  Fx() {
    wire.attach(app.link(), &now);
    app.setToken("tok-12345");
    app.onLine(ack(idOf(wire.last())), now);
    app.onLine(kInfo, now);
    REQUIRE(app.online());
    wire.lines.clear();
    pid = app.projects().create("Corp bucătărie 60", 3.2);
    add("Lateral", 720, 2, 1, 1);  // final 720 - cant 2 = 718
    add("Ușă", 712, 1);
    add("Plintă", 594.4, 1);
  }
  void add(const char* n, double len, int qty, double a = 0, double b = 0) {
    Part p;
    p.name = n;
    p.length = len;
    p.quantity = qty;
    p.bandA = a;
    p.bandB = b;
    app.projects().addPart(pid, p);
  }
  void rx(const std::string& l) { app.onLine(l, now); }
  void step(uint32_t ms = 1) {
    for (uint32_t i = 0; i < ms; ++i) app.tick(++now);
  }
  std::string sent(size_t back = 0) const { return wire.lines.size() > back ? wire.lines[wire.lines.size() - 1 - back] : ""; }
};
}  // namespace

TEST_CASE("view-model: status, info and events update the state") {
  Fx fx;
  CHECK_FALSE(fx.app.haveStatus());
  const uint32_t v0 = fx.app.version();
  fx.rx(status("needsHoming", 220, false, false, ",\"vin\":24.1,\"temp\":21.5"));
  CHECK(fx.app.haveStatus());
  CHECK(fx.app.version() > v0);
  CHECK(fx.app.status().state == DevState::NeedsHoming);
  CHECK(fx.app.status().pos == 220);
  CHECK(fx.app.status().vin == doctest::Approx(24.1));
  CHECK(fx.app.status().temp == doctest::Approx(21.5));
  CHECK(fx.app.info().fw == "1.1.0");
  CHECK(fx.app.cfg().maxPos == 2130);
  CHECK(fx.app.moveBlock(700) == Block::NotHomed);
  fx.rx("{\"t\":\"event\",\"ev\":\"homed\",\"data\":{\"pos\":130}}");
  fx.rx(status("idle", 130, true));
  CHECK(fx.app.events().front().text == "event homed");
  CHECK(fx.app.moveBlock(700) == Block::None);
  CHECK(fx.app.moveBlock(2500) == Block::OutOfRange);
  fx.rx(status("fault", 130, true, false, ",\"msg\":\"subtensiune\""));
  CHECK(fx.app.status().msg == "subtensiune");
  CHECK(fx.app.moveBlock(700) == Block::Fault);
}

TEST_CASE("debitare: order long to short, MOVE -> await CONFIRM -> moving -> arrived -> counter") {
  Fx fx;
  fx.rx(status("idle", 130, true));
  REQUIRE(fx.app.startProject(fx.pid));
  auto steps = fx.app.execSteps();
  REQUIRE(steps.size() == 3);
  CHECK(steps[0].name == "Lateral");
  CHECK(steps[0].position == 718);
  CHECK(steps[1].position == 712);
  CHECK(steps[2].position == 594.4);
  CHECK(fx.app.execPhase() == Phase::Ready);
  // nimic nu se trimite fara atingere
  for (int i = 0; i < 5; ++i) {
    fx.rx(status("idle", 130, true));
    fx.step(100);
  }
  CHECK(fx.wire.count("move") == 0);

  REQUIRE(fx.app.moveToStep());
  CHECK(fx.app.execPhase() == Phase::Sending);
  fx.rx(status("idle", 130, true));
  REQUIRE(field(fx.sent(), "t") == "move");
  CHECK(field(fx.sent(), "pos") == "718");
  const int id = idOf(fx.sent());
  fx.rx(ack(id, true, nullptr, "asteapta confirmare"));
  CHECK(fx.app.execPhase() == Phase::AwaitConfirm);
  fx.rx(status("idle", 130, true, true));
  CHECK(fx.app.execPhase() == Phase::AwaitConfirm);
  // butonul fizic CONFIRM
  fx.rx("{\"t\":\"event\",\"ev\":\"confirmPressed\",\"data\":{\"pending\":true}}");
  CHECK(fx.app.execPhase() == Phase::Moving);
  fx.rx(status("moving", 400, true));
  CHECK(fx.app.execPhase() == Phase::Moving);
  CHECK(fx.app.execBlock() == Block::Busy);
  fx.rx("{\"t\":\"event\",\"ev\":\"arrived\",\"data\":{\"pos\":718}}");
  fx.rx(status("idle", 718, true));
  CHECK(fx.app.execPhase() == Phase::Arrived);

  fx.app.execMarkDone(+1);
  CHECK(fx.app.execSteps()[0].done == 1);
  CHECK(fx.app.execIndex() == 0);  // mai e o bucata din aceeasi piesa
  CHECK(fx.app.execPhase() == Phase::Arrived);
  fx.app.execMarkDone(+1);
  CHECK(fx.app.execIndex() == 1);  // piesa terminata -> urmatoarea selectata...
  CHECK(fx.app.execPhase() == Phase::Ready);
  fx.step(200);
  CHECK(fx.wire.count("move") == 1);  // ...dar opritorul NU se misca singur
  CHECK(fx.app.exec().sessionCuts == 2);
  CHECK(fx.app.exec().sessionLength == 1436);
  // contorul se salveaza (grupat) in memorie
  fx.step(2000);
  CHECK(fx.st.writes >= 1);
  ProjectStore again(&fx.st);
  REQUIRE(again.load());
  CHECK(again.find(fx.pid)->parts[0].done == 2);
}

TEST_CASE("debitare: confirm from the display, refused move, skip/back") {
  Fx fx;
  fx.rx(status("idle", 130, true));
  fx.app.startProject(fx.pid);
  CHECK_FALSE(fx.app.confirm());  // nimic in asteptare
  fx.app.moveToStep();
  fx.rx(status("idle", 130, true));
  fx.rx(ack(idOf(fx.sent()), true, nullptr, "asteapta confirmare"));
  REQUIRE(fx.app.confirm());
  fx.rx(status("idle", 130, true, true));
  CHECK(field(fx.sent(), "t") == "confirm");
  fx.rx(ack(idOf(fx.sent())));
  fx.rx(status("moving", 150, true));
  CHECK(fx.app.execPhase() == Phase::Moving);
  fx.rx(status("idle", 718, true));
  CHECK(fx.app.execPhase() == Phase::Arrived);

  fx.app.execSkip();
  CHECK(fx.app.execIndex() == 1);
  fx.app.execPrev();
  CHECK(fx.app.execIndex() == 0);
  fx.app.execNext();
  REQUIRE(fx.app.moveToStep());
  fx.rx(status("idle", 718, true));
  fx.rx(ack(idOf(fx.sent()), false, "BUSY", "miscare in curs"));
  CHECK(fx.app.execPhase() == Phase::Error);
  CHECK(fx.app.move().err == "BUSY");
  CHECK(fx.app.lastError() == "BUSY");
}

TEST_CASE("debitare: link lost during await-confirm abandons the move and needs a new tap") {
  Fx fx;
  fx.rx(status("idle", 130, true));
  fx.app.startProject(fx.pid);
  fx.app.moveToStep();
  fx.rx(status("idle", 130, true));
  fx.rx(ack(idOf(fx.sent()), true, nullptr, "asteapta confirmare"));
  fx.rx(status("idle", 130, true, true));
  CHECK(fx.app.execPhase() == Phase::AwaitConfirm);
  fx.step(1001);  // cablul rupt: nicio linie > 1 s
  CHECK(fx.app.linkState() == LinkState::Lost);
  CHECK(fx.app.linkLostNotice());
  CHECK(fx.app.execPhase() == Phase::Ready);
  CHECK(fx.app.execBlock() == Block::NoLink);
  CHECK_FALSE(fx.app.moveToStep());
  // reconectare: hello, ack, status — tot nicio mutare automata
  fx.rx(ack(idOf(fx.sent())));
  fx.rx(status("idle", 130, true));
  fx.step(300);
  CHECK(fx.app.online());
  CHECK(fx.wire.count("move") == 1);
  CHECK(fx.app.linkLostNotice());  // ramane pana la o atingere noua
  REQUIRE(fx.app.moveToStep());
  CHECK_FALSE(fx.app.linkLostNotice());
}

TEST_CASE("debitare: E-STOP during a move -> error") {
  Fx fx;
  fx.rx(status("idle", 130, true));
  fx.app.startProject(fx.pid);
  fx.app.moveToStep();
  fx.rx(status("idle", 130, true));
  fx.rx(ack(idOf(fx.sent())));
  fx.rx(status("moving", 300, true));
  fx.rx("{\"t\":\"event\",\"ev\":\"estop\",\"data\":{\"src\":\"hw\"}}");
  CHECK(fx.app.execPhase() == Phase::Error);
  CHECK(fx.app.move().err == "estop");
  fx.rx(status("estop", 300, false, false, ",\"msg\":\"E-STOP hardware\""));
  CHECK(fx.app.execBlock() == Block::EStop);
  REQUIRE(fx.app.estopReset());
  fx.rx(status("estop", 300, false));
  CHECK(field(fx.sent(), "t") == "estopReset");
}

TEST_CASE("manual: hold-to-jog sends jogStart, keep-alive every window, jogStop on release") {
  Fx fx;
  fx.rx(status("idle", 500, true));
  REQUIRE(fx.app.holdStart(+1));
  fx.rx(status("idle", 500, true));
  CHECK(field(fx.sent(), "t") == "jogStart");
  CHECK(field(fx.sent(), "dir") == "1");
  CHECK(field(fx.sent(), "speed") == "60");
  fx.rx(ack(idOf(fx.sent())));
  fx.wire.lines.clear();
  for (int i = 0; i < 5; ++i) {
    fx.step(100);
    fx.rx(status("jogging", 500 + i * 6, true));
  }
  CHECK(fx.wire.count("ping") == 5);  // 10 Hz < watchdog 500 ms
  fx.app.holdEnd();
  fx.rx(status("jogging", 530, true));
  CHECK(field(fx.sent(), "t") == "jogStop");
  CHECK_FALSE(fx.app.holdActive());
}

TEST_CASE("manual: jog unhomed is slow, go-to keypad move, getLog") {
  Fx fx;
  fx.rx(status("needsHoming", 220, false));
  REQUIRE(fx.app.holdStart(-1));
  fx.rx(status("needsHoming", 220, false));
  CHECK(field(fx.sent(), "speed") == "20");
  fx.app.holdEnd();
  fx.rx(status("needsHoming", 220, false));
  CHECK_FALSE(fx.app.moveTo(600));  // nereferentiat
  REQUIRE(fx.app.home());
  fx.rx(status("homing", 200, false));
  CHECK(field(fx.sent(), "t") == "home");
  fx.rx(status("idle", 130, true));
  REQUIRE(fx.app.moveTo(564));
  fx.rx(status("idle", 130, true));
  CHECK(field(fx.sent(), "pos") == "564");
  CHECK(fx.app.manualPhase() == Phase::Sending);
  fx.rx(ack(idOf(fx.sent()), true, nullptr, "asteapta confirmare"));
  CHECK(fx.app.manualPhase() == Phase::AwaitConfirm);
  REQUIRE(fx.app.cancelMove());
  fx.rx(status("idle", 130, true));
  CHECK(field(fx.sent(), "t") == "stop");
  CHECK(fx.app.manualPhase() == Phase::Ready);
  REQUIRE(fx.app.requestLog());
  CHECK(fx.app.safetyLogLoading());
  fx.rx(status("idle", 130, true));
  fx.rx(ack(idOf(fx.sent())));
  fx.rx("{\"t\":\"safetyLog\",\"entries\":[\"boot\",\"estop hw\"]}");
  CHECK_FALSE(fx.app.safetyLogLoading());
  REQUIRE(fx.app.safetyLog().size() == 2);
  CHECK(fx.app.safetyLog()[1] == "estop hw");
}

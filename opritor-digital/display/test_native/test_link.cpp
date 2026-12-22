// Link RS485: autentificare, fereastra de 50 ms, o linie pe fereastra, legatura pierduta,
// retrimiteri doar pentru comenzi idempotente, prioritatea STOP, keep-alive.
#include "Link.h"
#include "doctest.h"
#include "test_util.h"

using namespace hmi;
using namespace testutil;

namespace {
struct Rec : LinkListener {
  std::vector<std::pair<LinkState, LinkState>> states;
  std::vector<std::pair<std::string, Ack>> results;
  std::vector<Incoming::Kind> msgs;
  void onLinkState(LinkState f, LinkState t) override { states.emplace_back(f, t); }
  void onMessage(const Incoming& m, uint32_t) override { msgs.push_back(m.kind); }
  void onResult(int32_t, const std::string& type, const Ack& a) override { results.emplace_back(type, a); }
};

struct Fx {
  uint32_t now = 1000;
  Link link;
  Wire wire;
  Rec rec;
  Fx() {
    wire.attach(link, &now);
    link.setListener(&rec);
    link.setToken("secret1234", now);
  }
  void rx(const std::string& l) { link.onLine(l, now); }
  void advance(uint32_t ms) {
    for (uint32_t i = 0; i < ms; ++i) {
      ++now;
      link.tick(now);
    }
  }
  // hello -> ack ok -> info: Online
  void connect() {
    REQUIRE(wire.count("hello") >= 1);
    const int id = idOf(wire.last());
    rx(ack(id));
    rx(kInfo);
    REQUIRE(link.state() == LinkState::Online);
    wire.lines.clear();
    wire.at.clear();
  }
};
}  // namespace

TEST_CASE("link: hello with token is sent unsolicited (controller is silent before auth)") {
  Fx fx;
  REQUIRE(fx.wire.lines.size() == 1);
  CHECK(field(fx.wire.last(), "t") == "hello");
  CHECK(field(fx.wire.last(), "token") == "secret1234");
  CHECK(field(fx.wire.last(), "app") == "opritor-digital-hmi");
  CHECK(idOf(fx.wire.last()) > 0);
  CHECK(fx.link.state() == LinkState::Connecting);
  CHECK(fx.link.stats().outOfWindow == 1);
  // fara raspuns: dupa 600 ms revine in Offline, apoi reincearca la 1 s
  fx.advance(700);
  CHECK(fx.link.state() == LinkState::Offline);
  fx.advance(400);
  CHECK(fx.wire.count("hello") == 2);
}

TEST_CASE("link: auth ok -> Online; commands refused before") {
  Fx fx;
  CHECK(fx.link.send(cmdSimple("home"), fx.now) == -1);
  fx.connect();
  CHECK(fx.rec.states.back().second == LinkState::Online);
}

TEST_CASE("link: wrong token -> AuthFailed, retried rarely, token change retries at once") {
  Fx fx;
  fx.rx(ack(idOf(fx.wire.last()), false, "AUTH", "token invalid"));
  CHECK(fx.link.state() == LinkState::AuthFailed);
  CHECK(fx.link.stats().authFails == 1);
  fx.advance(4000);
  CHECK(fx.wire.count("hello") == 1);
  fx.advance(1100);
  CHECK(fx.wire.count("hello") == 2);
  fx.rx(ack(idOf(fx.wire.last()), false, "AUTH"));
  fx.link.setToken("other-token", fx.now);
  CHECK(fx.wire.count("hello") == 3);
  CHECK(field(fx.wire.last(), "token") == "other-token");
}

TEST_CASE("link: transmits only inside the 50 ms window after a status line, one line per window") {
  Fx fx;
  fx.connect();
  const int a = fx.link.send(cmdSimple("home"), fx.now);
  const int b = fx.link.send(cmdSimple("getConfig"), fx.now);
  CHECK(a > 0);
  CHECK(b > a);
  CHECK(fx.wire.lines.empty());  // nicio fereastra inca
  fx.advance(30);
  CHECK(fx.wire.lines.empty());
  fx.rx(status());  // deschide fereastra -> prima comanda imediat
  REQUIRE(fx.wire.lines.size() == 1);
  CHECK(field(fx.wire.lines[0], "t") == "home");
  CHECK(fx.wire.at[0] == fx.now);
  fx.advance(49);
  CHECK(fx.wire.lines.size() == 1);  // a doua asteapta fereastra urmatoare
  fx.rx(ack(a));                     // un ack NU deschide fereastra
  fx.advance(20);
  CHECK(fx.wire.lines.size() == 1);
  fx.rx(status());
  REQUIRE(fx.wire.lines.size() == 2);
  CHECK(field(fx.wire.lines[1], "t") == "getConfig");
}

TEST_CASE("link: a line starts only if it also ends inside the window") {
  Fx fx;
  fx.connect();
  CHECK(fx.link.txDurationMs(11) == 2);    // {"t":"ping"} + \n = 12 octeti = 1,04 ms
  CHECK(fx.link.txDurationMs(511) == 45);  // 512 octeti la 115200 = 44,4 ms
  fx.rx(status());
  fx.wire.lines.clear();                   // ping-ul de keep-alive a folosit fereastra
  fx.advance(100);
  fx.rx(status());
  CHECK(fx.wire.lines.empty());            // ping la >= 300 ms, nu acum
  CHECK(fx.link.windowOpen(fx.now, 400));
  fx.advance(16);                          // 16 + 35 ms > 50: 400 octeti nu mai incap
  CHECK_FALSE(fx.link.windowOpen(fx.now, 400));
  CHECK(fx.link.windowOpen(fx.now, 100));
  std::string longCmd = "{\"t\":\"setConfig\",\"cfg\":{\"staSsid\":\"" + std::string(400, 'w') + "\"}}";
  fx.link.send(longCmd, fx.now);
  CHECK(fx.wire.lines.empty());            // asteapta fereastra urmatoare
  fx.advance(84);
  fx.rx(status());
  REQUIRE(fx.wire.lines.size() == 1);
  CHECK(field(fx.wire.lines[0], "t") == "setConfig");
  CHECK(fx.link.stats().outOfWindow == 1); // doar hello-ul initial
}

TEST_CASE("link: lines over 512 bytes are never queued") {
  Fx fx;
  fx.connect();
  CHECK(fx.link.send("{\"t\":\"setConfig\",\"cfg\":{\"x\":\"" + std::string(600, 'a') + "\"}}", fx.now) == -1);
}

TEST_CASE("link: ping keep-alive every 300 ms, every window while holding jog") {
  Fx fx;
  fx.connect();
  for (int i = 0; i < 10; ++i) {  // 1 s de status la 10 Hz
    fx.rx(status());
    fx.advance(100);
  }
  CHECK(fx.wire.count("ping") >= 3);
  CHECK(fx.wire.count("ping") <= 4);
  CHECK(idOf(fx.wire.last()) == -1);  // ping fara id => fara raspuns
  fx.wire.lines.clear();
  fx.link.setFastKeepAlive(true);
  for (int i = 0; i < 10; ++i) {
    fx.rx(status());
    fx.advance(100);
  }
  CHECK(fx.wire.count("ping") == 10);
}

TEST_CASE("link: no valid line for > 1 s => Lost, pending commands fail, hello again") {
  Fx fx;
  fx.connect();
  fx.rx(status());
  const int id = fx.link.send(cmdMove(742.5), fx.now);
  fx.advance(60);
  fx.rx("garbage not json");  // linie invalida: nu conteaza ca „valida”
  fx.advance(930);
  CHECK(fx.link.state() == LinkState::Online);
  fx.advance(20);
  CHECK(fx.link.state() == LinkState::Lost);
  CHECK(fx.link.stats().lostCount == 1);
  REQUIRE_FALSE(fx.rec.results.empty());
  CHECK(fx.rec.results.back().first == "move");
  CHECK(fx.rec.results.back().second.err == "LINK");
  CHECK(fx.rec.results.back().second.id == id);
  CHECK(field(fx.wire.last(), "t") == "hello");
  CHECK(fx.link.state() == LinkState::Lost);  // ramane afisat pana la reconectare
  // nimic nu se retrimite automat dupa reconectare
  fx.rx(ack(idOf(fx.wire.last())));
  CHECK(fx.link.state() == LinkState::Online);
  fx.wire.lines.clear();
  fx.rx(status());
  fx.advance(50);
  CHECK(fx.wire.count("move") == 0);
}

TEST_CASE("link: idempotent commands are retried with the same id, others time out") {
  Fx fx;
  fx.connect();
  const int mv = fx.link.send(cmdMove(600), fx.now);
  fx.rx(status());
  REQUIRE(fx.wire.count("move") == 1);
  for (int i = 0; i < 4; ++i) {  // fara ack
    fx.advance(100);
    fx.rx(status());
  }
  CHECK(fx.wire.count("move") == 2);
  CHECK(idOf(fx.wire.lines.back()) == mv);
  fx.rx(ack(mv));
  fx.rx(ack(mv));  // ack duplicat ignorat
  CHECK(fx.rec.results.size() == 1);
  CHECK(fx.link.stats().retries == 1);

  // jog relativ: niciodata retrimis
  const int jg = fx.link.send(cmdJog(10), fx.now);
  for (int i = 0; i < 6; ++i) {
    fx.rx(status());
    fx.advance(100);
  }
  CHECK(fx.wire.count("jog") == 1);
  CHECK(fx.rec.results.back().first == "jog");
  CHECK(fx.rec.results.back().second.err == "TIMEOUT");
  CHECK(fx.rec.results.back().second.id == jg);

  // idempotent fara raspuns: 1 + 3 retrimiteri, apoi TIMEOUT
  fx.wire.lines.clear();
  fx.link.send(cmdSimple("getConfig"), fx.now);
  for (int i = 0; i < 20; ++i) {
    fx.rx(status());
    fx.advance(100);
  }
  CHECK(fx.wire.count("getConfig") == 4);
  CHECK(fx.rec.results.back().second.err == "TIMEOUT");
}

TEST_CASE("link: stop jumps ahead of queued commands") {
  Fx fx;
  fx.connect();
  fx.link.send(cmdSimple("getConfig"), fx.now);
  fx.link.send(cmdSimple("getLog"), fx.now);
  fx.link.send(cmdSimple("stop"), fx.now);
  fx.rx(status());
  REQUIRE(fx.wire.lines.size() == 1);
  CHECK(field(fx.wire.lines[0], "t") == "stop");
}

TEST_CASE("link: AUTH on a command means the controller closed the session -> hello again") {
  Fx fx;
  fx.connect();
  fx.rx(status());
  const int id = fx.link.send(cmdSimple("home"), fx.now);
  fx.rx(ack(id, false, "AUTH", "neautentificat"));
  CHECK(fx.link.state() == LinkState::Connecting);
  CHECK(field(fx.wire.last(), "t") == "hello");
}

TEST_CASE("link: bytes path, controller lines and stats") {
  Fx fx;
  const std::string hello = fx.wire.last();
  const std::string bytes = ack(idOf(hello)) + "\r\n" + kInfo + "\n" + status("needsHoming", 220, false) + "\n";
  fx.link.onBytes(reinterpret_cast<const uint8_t*>(bytes.data()), bytes.size(), fx.now);
  CHECK(fx.link.state() == LinkState::Online);
  CHECK(fx.link.stats().rxLines == 3);
  CHECK(fx.link.stats().rxStatus == 1);
  REQUIRE(fx.rec.msgs.size() == 3);
  CHECK(fx.rec.msgs[1] == Incoming::Kind::Info);
}

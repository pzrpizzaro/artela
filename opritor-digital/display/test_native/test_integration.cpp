// Integrare: hmi_core (afisajul) <-> nucleul REAL al controlerului (firmware/lib/core) prin
// `protocol_host` (firmware/test_native/protocol_host.cpp), legate printr-o „magistrala RS485”
// simulata cu ceas virtual comun:
//   * timpul avanseaza in pasi de 2 ms (`{"_advance":2}`), apoi `{"_snapshot":true}` ca marcaj
//     de sincronizare; fiecare linie a controlerului primeste ora virtuala curenta;
//   * liniile afisajului sunt trimise controlerului imediat (in acelasi pas) si se verifica
//     regula ferestrei: in afara hello-ului initial, orice linie transmisa de afisaj incepe in
//     <= 50 ms dupa ultimul `status` primit si e singura in acea fereastra;
//   * CONFIRM fizic: `{"_input":{"confirm":true}}`.
// Scenariu: hello -> home -> MUTĂ (cu CONFIRM) -> ajuns, verificat in view-model; apoi
// cablu intrerupt (> 1 s) -> „Legătură pierdută”, reconectare fara nicio mutare automata.
#include <fcntl.h>
#include <signal.h>
#include <sys/wait.h>
#include <unistd.h>

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

#include "App.h"
#include "doctest.h"

using namespace hmi;

namespace {

class Host {
 public:
  Host() {
    const char* bin = std::getenv("PROTOCOL_HOST");
    REQUIRE_MESSAGE(bin != nullptr, "PROTOCOL_HOST nu e setat (rulati: make -C display/test_native integration)");
    int in[2], out[2];
    REQUIRE(pipe(in) == 0);
    REQUIRE(pipe(out) == 0);
    pid_ = fork();
    REQUIRE(pid_ >= 0);
    if (pid_ == 0) {
      dup2(in[0], 0);
      dup2(out[1], 1);
      close(in[1]);
      close(out[0]);
      execl(bin, bin, static_cast<char*>(nullptr));
      _exit(127);
    }
    close(in[0]);
    close(out[1]);
    w_ = fdopen(in[1], "w");
    r_ = fdopen(out[0], "r");
    REQUIRE(w_);
    REQUIRE(r_);
  }
  ~Host() {
    if (w_) fclose(w_);
    if (r_) fclose(r_);
    if (pid_ > 0) {
      kill(pid_, SIGTERM);
      waitpid(pid_, nullptr, 0);
    }
  }
  void send(const std::string& line) {
    fputs(line.c_str(), w_);
    fputc('\n', w_);
    fflush(w_);
  }
  // Trimite o directiva si citeste toate liniile pana la raspunsul care incepe cu `marker`.
  std::vector<std::string> until(const std::string& directive, const char* marker) {
    send(directive);
    std::vector<std::string> lines;
    char buf[8192];
    while (fgets(buf, sizeof buf, r_)) {
      std::string s(buf);
      while (!s.empty() && (s.back() == '\n' || s.back() == '\r')) s.pop_back();
      if (s.find(marker) != std::string::npos) {
        last_ = s;
        return lines;
      }
      lines.push_back(s);
    }
    FAIL("protocol_host s-a oprit");
    return lines;
  }
  const std::string& lastMarker() const { return last_; }

 private:
  pid_t pid_ = -1;
  FILE* w_ = nullptr;
  FILE* r_ = nullptr;
  std::string last_;
};

struct Bus {
  Host host;
  App app;
  uint32_t now = 0;
  bool cableCut = false;
  std::vector<std::string> fromHmi;  // linii transmise de afisaj
  std::vector<uint32_t> fromHmiAt;
  uint32_t lastStatusAt = 0;
  bool haveStatusWindow = false;
  uint32_t windowViolations = 0;
  uint32_t lastWindowUsed = UINT32_MAX;
  std::vector<std::string> events;

  Bus() {
    host.send("{\"_boot\":{\"token\":\"TOKEN12345\",\"cfg\":{\"requireConfirm\":true}}}");
    app.link().setTx([this](const std::string& bytes) {
      const std::string line = bytes.substr(0, bytes.size() - 1);
      fromHmi.push_back(line);
      fromHmiAt.push_back(now);
      const bool isHello = line.find("\"t\":\"hello\"") != std::string::npos;
      if (!isHello) {
        // regula RS485: doar in fereastra de 50 ms dupa un status, o singura linie pe fereastra
        const uint32_t dur = app.link().txDurationMs(line.size());
        if (!haveStatusWindow || now - lastStatusAt + dur > 50 || lastWindowUsed == lastStatusAt) ++windowViolations;
        lastWindowUsed = lastStatusAt;
      }
      if (!cableCut) host.send(line);
    });
    app.setToken("TOKEN12345");
  }

  // Avanseaza ceasul virtual comun cu `ms` (pasi de 2 ms).
  void run(uint32_t ms) {
    for (uint32_t t = 0; t < ms; t += 2) {
      const auto lines = host.until("{\"_advance\":2}\n{\"_snapshot\":true}", "\"_snapshot\"");
      now += 2;
      for (const auto& l : lines) {
        if (cableCut) continue;
        if (l.find("\"t\":\"status\"") != std::string::npos) {
          lastStatusAt = now;
          haveStatusWindow = true;
        }
        if (l.find("\"t\":\"event\"") != std::string::npos) events.push_back(l);
        app.onLine(l, now);
      }
      app.tick(now);
    }
  }
  // Ruleaza pana cand cond() devine adevarata (max `limitMs`).
  template <class F>
  bool runUntil(F cond, uint32_t limitMs) {
    for (uint32_t t = 0; t < limitMs; t += 10) {
      if (cond()) return true;
      run(10);
    }
    return cond();
  }
  size_t sentCount(const char* type) const {
    const std::string k = std::string("\"t\":\"") + type + "\"";
    size_t n = 0;
    for (const auto& l : fromHmi)
      if (l.find(k) != std::string::npos) ++n;
    return n;
  }
};

}  // namespace

TEST_CASE("integration: hmi_core <-> real controller core over simulated RS485") {
  Bus bus;
  // 1) hello + token -> Online, info, status needsHoming
  REQUIRE(bus.runUntil([&] { return bus.app.online() && bus.app.haveStatus(); }, 2000));
  CHECK(bus.app.info().proto == 1);
  CHECK(bus.app.cfg().minPos == 130);
  CHECK(bus.app.cfg().maxPos == 2130);
  CHECK(bus.app.status().state == DevState::NeedsHoming);
  CHECK_FALSE(bus.app.homed());
  CHECK(bus.app.moveBlock(742.5) == Block::NotHomed);

  // 2) referentiere
  REQUIRE(bus.app.home());
  REQUIRE(bus.runUntil([&] { return bus.app.homed() && bus.app.status().state == DevState::Idle; }, 120000));
  CHECK(bus.app.status().pos == doctest::Approx(130).epsilon(0.0001));

  // 3) proiect introdus pe afisaj: final 744,5 cu cant 1+1 => cota 742,5
  const std::string pid = bus.app.projects().create("Test integrare", 3.2);
  Part p;
  p.name = "Raft";
  p.length = 744.5;
  p.quantity = 2;
  p.bandA = p.bandB = 1;
  bus.app.projects().addPart(pid, p);
  REQUIRE(bus.app.startProject(pid));
  REQUIRE(bus.app.execSteps().size() == 1);
  CHECK(bus.app.execSteps()[0].position == 742.5);

  // nicio mutare fara atingere
  bus.run(500);
  CHECK(bus.sentCount("move") == 0);
  CHECK(bus.app.status().pos == doctest::Approx(130).epsilon(0.0001));

  // 4) MUTĂ -> controlerul cere CONFIRM
  REQUIRE(bus.app.moveToStep());
  REQUIRE(bus.runUntil([&] { return bus.app.execPhase() == Phase::AwaitConfirm; }, 1000));
  REQUIRE(bus.runUntil([&] { return bus.app.status().confirmRequired; }, 500));
  CHECK(bus.app.status().hasTarget);
  CHECK(bus.app.status().target == doctest::Approx(742.5));
  bus.run(300);  // fara CONFIRM nu se misca
  CHECK(bus.app.status().pos == doctest::Approx(130).epsilon(0.0001));

  // 5) CONFIRM fizic pe pupitru
  bus.host.send("{\"_input\":{\"confirm\":true}}");
  bus.run(60);
  bus.host.send("{\"_input\":{\"confirm\":false}}");
  REQUIRE(bus.runUntil([&] { return bus.app.execPhase() == Phase::Moving || bus.app.execPhase() == Phase::Arrived; }, 1000));
  REQUIRE(bus.runUntil([&] { return bus.app.execPhase() == Phase::Arrived; }, 30000));
  CHECK(bus.app.status().state == DevState::Idle);
  CHECK(bus.app.status().pos == doctest::Approx(742.5).epsilon(0.00002));
  CHECK(bus.app.move().phase == Phase::Arrived);
  bool sawArrived = false;
  for (const auto& e : bus.events) sawArrived |= e.find("\"ev\":\"arrived\"") != std::string::npos;
  CHECK(sawArrived);

  // 6) contor: o bucata taiata (fara mutare)
  bus.app.execMarkDone(+1);
  CHECK(bus.app.execSteps()[0].done == 1);
  CHECK(bus.app.execPhase() == Phase::Arrived);

  // 7) a doua mutare confirmata de pe afisaj (comanda `confirm`) la o cota din tastatura
  REQUIRE(bus.app.moveTo(564));
  REQUIRE(bus.runUntil([&] { return bus.app.manualPhase() == Phase::AwaitConfirm; }, 1000));
  REQUIRE(bus.app.confirm());
  REQUIRE(bus.runUntil([&] { return bus.app.manualPhase() == Phase::Arrived; }, 30000));
  CHECK(bus.app.status().pos == doctest::Approx(564).epsilon(0.00002));

  // 8) regula ferestrei de 50 ms respectata pe tot parcursul
  CHECK(bus.windowViolations == 0);
  CHECK(bus.app.link().stats().timeouts == 0);
  CHECK(bus.app.link().stats().lostCount == 0);
  CHECK(bus.sentCount("ping") > 10);

  // 9) cablu intrerupt in timp ce se asteapta CONFIRM -> legatura pierduta
  REQUIRE(bus.app.moveTo(1000));
  REQUIRE(bus.runUntil([&] { return bus.app.manualPhase() == Phase::AwaitConfirm; }, 1000));
  bus.cableCut = true;
  bus.run(1100);
  CHECK(bus.app.linkState() == LinkState::Lost);
  CHECK(bus.app.linkLostNotice());
  CHECK(bus.app.manualPhase() == Phase::Ready);
  bus.cableCut = false;
  // controlerul vede tacere doar ca WebSocket in protocol_host: inchidem sesiunea explicit
  // (pe RS485 ClientHub o inchide singur dupa 1 s) -> mutarea in asteptare se anuleaza
  bus.host.send("{\"_disconnect\":true}");
  const size_t movesBefore = bus.sentCount("move");
  REQUIRE(bus.runUntil([&] { return bus.app.online() && bus.app.haveStatus(); }, 3000));
  bus.run(1500);
  CHECK(bus.sentCount("move") == movesBefore);  // nimic reluat automat
  CHECK_FALSE(bus.app.status().confirmRequired);
  CHECK(bus.app.status().pos == doctest::Approx(564).epsilon(0.00002));
  CHECK(bus.app.linkLostNotice());
}

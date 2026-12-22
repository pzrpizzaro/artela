#include "Projects.h"
#include "doctest.h"

using namespace hmi;

TEST_CASE("projects: create, parts, JSON round trip through storage") {
  MemoryStorage st;
  ProjectStore s(&st);
  const std::string id = s.create("  Corp bucătărie 60  ", 3.2);
  REQUIRE(!id.empty());
  CHECK(s.find(id)->name == "Corp bucătărie 60");
  Part p;
  p.name = "Lateral";
  p.length = 720;
  p.quantity = 2;
  p.bandA = 1;
  p.bandB = 1;
  const std::string pid = s.addPart(id, p);
  REQUIRE(!pid.empty());
  p.name = "Ușă";
  p.length = 712;
  p.quantity = 1;
  p.bandA = p.bandB = 0;
  s.addPart(id, p);
  CHECK(s.dirty());
  REQUIRE(s.save());
  CHECK_FALSE(s.dirty());

  ProjectStore t(&st);
  REQUIRE(t.load());
  const Project* q = t.find(id);
  REQUIRE(q);
  REQUIRE(q->parts.size() == 2);
  CHECK(q->parts[0].name == "Lateral");
  CHECK(q->parts[0].bandA == 1);
  CHECK(q->parts[1].name == "Ușă");
  CHECK(q->pieces() == 3);
  // cota pentru final 720 cu cant 1+1 = 718 (ca in captura aplicatiei)
  CHECK(partStopPosition(q->parts[0], q->settings()) == 718);
  // id-urile noi nu se suprapun cu cele incarcate
  const std::string id2 = t.create("Al doilea", 2.8);
  CHECK(id2 != id);
  CHECK(t.sorted().front()->id == id2);
}

TEST_CASE("projects: validation and limits") {
  ProjectStore s;
  CHECK(s.create("   ", 3).empty());
  const std::string id = s.create(std::string(60, 'a'), 3);
  CHECK(s.find(id)->name.size() == ProjectStore::kMaxName);
  Part bad;
  bad.length = 0;
  CHECK(s.addPart(id, bad).empty());
  Part ok;
  ok.length = 100;
  ok.quantity = 1;
  for (size_t i = 0; i < ProjectStore::kMaxParts; ++i) CHECK(!s.addPart(id, ok).empty());
  CHECK(s.addPart(id, ok).empty());
  CHECK(s.find(id)->parts.front().name == "Piesa 1");
  CHECK(s.removePart(id, s.find(id)->parts.front().id));
  CHECK(s.remove(id));
  CHECK(s.all().empty());
  CHECK_FALSE(s.fromJson("not json"));
}

TEST_CASE("utf8 truncation never splits a character") {
  CHECK(utf8Truncate("ăăă", 5) == "ăă");
  CHECK(utf8Truncate("ăăă", 4) == "ăă");
  CHECK(utf8Truncate("ăăă", 3) == "ă");
  CHECK(utf8Truncate("abc", 10) == "abc");
}

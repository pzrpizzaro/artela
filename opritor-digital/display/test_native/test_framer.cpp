#include <string>
#include <vector>

#include "Framer.h"
#include "doctest.h"

using hmi::LineFramer;

static std::vector<std::string> feedAll(LineFramer& f, const std::string& s, std::vector<LineFramer::Result>* res = nullptr) {
  std::vector<std::string> out;
  for (unsigned char c : s) {
    auto r = f.feed(c);
    if (r == LineFramer::Result::Line) out.push_back(f.line());
    if (res && r != LineFramer::Result::None) res->push_back(r);
  }
  return out;
}

TEST_CASE("framer: lines, CRLF, empty lines") {
  LineFramer f;
  auto v = feedAll(f, "{\"t\":\"a\"}\n\r\n\n{\"t\":\"b\"}\r\n{\"t\":");
  REQUIRE(v.size() == 2);
  CHECK(v[0] == "{\"t\":\"a\"}");
  CHECK(v[1] == "{\"t\":\"b\"}");
  v = feedAll(f, "\"c\"}\n");
  REQUIRE(v.size() == 1);
  CHECK(v[0] == "{\"t\":\"c\"}");
}

TEST_CASE("framer: controller lines up to 2048 bytes accepted, longer dropped whole") {
  LineFramer f;
  std::string ok(2048, 'x');
  auto v = feedAll(f, ok + "\n");
  REQUIRE(v.size() == 1);
  CHECK(v[0].size() == 2048);
  std::vector<LineFramer::Result> res;
  v = feedAll(f, std::string(3000, 'y') + "\n{\"t\":\"z\"}\n", &res);
  REQUIRE(v.size() == 1);
  CHECK(v[0] == "{\"t\":\"z\"}");
  CHECK(res.front() == LineFramer::Result::Oversize);
  CHECK(f.oversize() == 1);
}

TEST_CASE("framer: binary noise marks the line as garbage, UTF-8 is fine") {
  LineFramer f;
  std::vector<LineFramer::Result> res;
  std::string noisy = "{\"t\":";
  noisy.push_back('\x01');
  noisy.push_back('\xff');
  auto v = feedAll(f, noisy + "\n{\"msg\":\"Legătură\"}\n", &res);
  REQUIRE(v.size() == 1);
  CHECK(v[0] == "{\"msg\":\"Legătură\"}");
  CHECK(res.front() == LineFramer::Result::Garbage);
  CHECK(f.garbage() == 1);
}

TEST_CASE("framer: tx line validation (512 bytes max, no control chars)") {
  CHECK(hmi::txLineValid("{\"t\":\"ping\"}"));
  CHECK(hmi::txLineValid(std::string(512, 'a')));
  CHECK_FALSE(hmi::txLineValid(std::string(513, 'a')));
  CHECK_FALSE(hmi::txLineValid("{\"t\":\"x\"}\n"));
  CHECK_FALSE(hmi::txLineValid(""));
}

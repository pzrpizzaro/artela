#include <ArduinoJson.h>

#include "Config.h"
#include "doctest.h"

using namespace opritor;

namespace {
ErrorCode applyJson(Config& c, const char* json, std::string* msg = nullptr) {
  JsonDocument d;
  REQUIRE(!deserializeJson(d, json));
  return c.apply(d.as<JsonObjectConst>(), msg);
}
}  // namespace

TEST_CASE("config: valorile implicite din PROTOCOL.md") {
  Config c;
  CHECK(c.stepsPerMm == 80);
  CHECK(c.maxSpeed == 250);
  CHECK(c.accel == 800);
  CHECK(c.homingSpeed == 40);
  CHECK(c.homingDir == -1);
  // modificate fata de PROTOCOL.md (hardware rev. A)
  CHECK(c.homeOffset == 130);
  CHECK(c.minPos == 130);
  CHECK(c.maxPos == 2130);
  CHECK(c.backlash == doctest::Approx(0.05));
  CHECK(c.approachDir == -1);
  CHECK(c.approachDist == 2);
  CHECK(c.tempComp == false);
  CHECK(c.tempCal == 20);
  CHECK(c.invertDir == false);
  CHECK(c.motorCurrent == 900);
  CHECK(c.microsteps == 16);
  CHECK(c.useEncoder == false);
  CHECK(c.encoderMmPerCount == doctest::Approx(0.001953125));
  CHECK(c.maxFollowingError == doctest::Approx(0.3));
  CHECK(c.requireConfirm == false);
  CHECK(c.units == "mm");
  CHECK(c.installSide == "left");
}

TEST_CASE("config: installSide (geometrie montaj) - doar left/right, persistat") {
  Config c;
  REQUIRE(applyJson(c, R"({"installSide":"right"})") == ErrorCode::OK);
  CHECK(c.installSide == "right");
  CHECK(applyJson(c, R"({"installSide":"middle"})") == ErrorCode::BAD_REQUEST);
  CHECK(applyJson(c, R"({"installSide":1})") == ErrorCode::BAD_REQUEST);
  CHECK(c.installSide == "right");
  Config d;
  REQUIRE(d.fromJsonString(c.toJsonString(true)));
  CHECK(d.installSide == "right");
  // cheia veche interlockEnabled (v1.0) din NVS e ignorata
  Config e;
  CHECK(e.fromJsonString(R"({"interlockEnabled":true,"maxSpeed":100})"));
  CHECK(e.maxSpeed == 100);
}

TEST_CASE("config: limitare (clamp) a valorilor in afara domeniului") {
  Config c;
  REQUIRE(applyJson(c, R"({"maxSpeed":5000,"accel":1,"homingSpeed":999,"motorCurrent":5000,
     "backlash":-3,"approachDist":100,"maxFollowingError":0,"stepsPerMm":0.01})") == ErrorCode::OK);
  CHECK(c.maxSpeed == 350);
  CHECK(c.accel == 10);
  CHECK(c.homingSpeed == 100);
  CHECK(c.motorCurrent == 2000);
  CHECK(c.backlash == 0);
  CHECK(c.approachDist == 20);
  CHECK(c.maxFollowingError == doctest::Approx(0.01));
  CHECK(c.stepsPerMm == 1);
  REQUIRE(applyJson(c, R"({"maxSpeed":20})") == ErrorCode::OK);
  CHECK(c.homingSpeed == 20);  // homingSpeed <= maxSpeed
  REQUIRE(applyJson(c, R"({"minPos":100,"maxPos":50})") == ErrorCode::OK);
  CHECK(c.maxPos == 101);
  REQUIRE(applyJson(c, R"({"homingDir":5,"approachDir":-0.5})") == ErrorCode::OK);
  CHECK(c.homingDir == 1);
  CHECK(c.approachDir == -1);
  REQUIRE(applyJson(c, R"({"microsteps":20})") == ErrorCode::OK);
  CHECK(c.microsteps == 16);
}

TEST_CASE("config: tip gresit => BAD_REQUEST si nimic nu se schimba") {
  Config c;
  std::string msg;
  CHECK(applyJson(c, R"({"maxSpeed":100,"invertDir":"da"})", &msg) == ErrorCode::BAD_REQUEST);
  CHECK(msg.find("invertDir") != std::string::npos);
  CHECK(c.maxSpeed == 250);
  CHECK(applyJson(c, R"({"stepsPerMm":"80"})") == ErrorCode::BAD_REQUEST);
  CHECK(applyJson(c, R"({"units":"cm"})") == ErrorCode::BAD_REQUEST);
  CHECK(applyJson(c, R"({"homingDir":0})") == ErrorCode::BAD_REQUEST);
  CHECK(applyJson(c, R"({"apPass":"scurt"})") == ErrorCode::BAD_REQUEST);
  CHECK(applyJson(c, R"({"necunoscut":1,"units":"in"})") == ErrorCode::OK);
  CHECK(c.units == "in");
}

TEST_CASE("config: schimbarea micropasilor scaleaza pasii/mm") {
  Config c;
  REQUIRE(applyJson(c, R"({"microsteps":32})") == ErrorCode::OK);
  CHECK(c.stepsPerMm == doctest::Approx(160));
  REQUIRE(applyJson(c, R"({"microsteps":8,"stepsPerMm":41})") == ErrorCode::OK);
  CHECK(c.stepsPerMm == doctest::Approx(41));  // explicit => fara scalare
}

TEST_CASE("config: secretele sunt mascate la citire si pastrate la masca") {
  Config c;
  REQUIRE(applyJson(c, R"({"staSsid":"Atelier","staPass":"parola123"})") == ErrorCode::OK);
  JsonDocument d;
  c.toJson(d.to<JsonObject>(), false);
  CHECK(std::string(d["staPass"].as<const char*>()) == Config::kSecretMask);
  CHECK(std::string(d["apPass"].as<const char*>()) == "");
  // aplicatia retrimite masca => parola ramane neschimbata
  REQUIRE(applyJson(c, R"({"staPass":"********"})") == ErrorCode::OK);
  CHECK(c.staPass == "parola123");
}

TEST_CASE("config: serializare / deserializare (NVS) fara pierderi") {
  Config a;
  REQUIRE(applyJson(a, R"({"stepsPerMm":79.87,"homeOffset":12.25,"approachDir":-1,"microsteps":32,
      "stepsPerMm":159.5,"useEncoder":true,"units":"in","staPass":"xyzxyzxyz","apPass":"abcdefgh"})") ==
          ErrorCode::OK);
  std::string s = a.toJsonString(true);
  Config b;
  REQUIRE(b.fromJsonString(s));
  CHECK(b.stepsPerMm == doctest::Approx(159.5));
  CHECK(b.microsteps == 32);
  CHECK(b.homeOffset == doctest::Approx(12.25));
  CHECK(b.approachDir == -1);
  CHECK(b.useEncoder);
  CHECK(b.units == "in");
  CHECK(b.staPass == "xyzxyzxyz");
  CHECK(b.apPass == "abcdefgh");
  CHECK(b.toJsonString(true) == s);
  Config z;
  CHECK_FALSE(z.fromJsonString("nu e json"));
  CHECK(z.stepsPerMm == 80);
}

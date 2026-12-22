// Opritor Digital - configurare (chei si valori implicite conform PROTOCOL.md)
#pragma once
#include <ArduinoJson.h>

#include <cstdint>
#include <string>

#include "Types.h"

namespace opritor {

struct Config {
  // --- chei din PROTOCOL.md ---
  float stepsPerMm = 80.0f;
  float maxSpeed = 250.0f;  // mm/s (maxim 350)
  float accel = 800.0f;     // mm/s^2
  float homingSpeed = 40.0f;
  int8_t homingDir = -1;
  // Implicite modificate fata de PROTOCOL.md (cerinta hardware rev. A, vezi README):
  // homeOffset 130, minPos 130, maxPos 2130, approachDir -1.
  float homeOffset = 130.0f;  // mm: pozitia fetei opritorului cand senzorul home comuta
  float minPos = 130.0f;
  float maxPos = 2130.0f;
  float backlash = 0.05f;  // mm
  int8_t approachDir = -1;  // apropiere finala spre panza (CALCULE.md §3.3)
  float approachDist = 2.0f;  // mm
  bool invertDir = false;
  uint16_t motorCurrent = 900;  // mA RMS
  uint16_t microsteps = 16;
  bool useEncoder = false;
  float encoderMmPerCount = 0.001953125f;  // AS5311 (2 mm/1024); negativ = sens encoder inversat
  float maxFollowingError = 0.3f;
  bool requireConfirm = false;
  std::string units = "mm";
  // v1.1: partea pe care e montat opritorul fata de panza ("left" | "right"). Sir OPAC pentru
  // firmware (doar afisare/desen in aplicatie si pe afisaj): montajul stanga/dreapta NU schimba
  // miscarea (X creste mereu dinspre panza, home la capatul dinspre panza, limita la capatul opus).
  // Singura varianta fizica este pozitia motorului: la capatul opus panzei => invertDir = true.
  std::string installSide = "left";

  // --- extensii (aditive, nu sunt in tabelul din PROTOCOL.md) ---
  std::string staSsid;  // retea Wi-Fi atelier (gol = doar AP)
  std::string staPass;  // write-only: citit inapoi ca "********"
  std::string apPass;   // gol = parola de pe eticheta (derivata din chipId)
  bool tempComp = false;     // compensare termica cu DS18B20
  float tempCal = 20.0f;     // temperatura la calibrare [C]
  bool stallGuard = false;   // oprire la StallGuard (DIAG) - necesita reglaj
  uint8_t stallThreshold = 60;  // SGTHRS TMC2209

  static constexpr const char* kSecretMask = "********";

  // Aplica un obiect partial. Valorile in afara domeniului sunt limitate
  // (clamp). Tip gresit / cheie cunoscuta cu valoare invalida => BAD_REQUEST
  // (iar nimic nu se modifica). Chei necunoscute sunt ignorate.
  // `changedMotion` = s-a modificat ceva ce afecteaza scara/pozitia.
  ErrorCode apply(JsonObjectConst in, std::string* errMsg = nullptr);

  // Serializare. includeSecrets=true doar pentru persistenta NVS.
  void toJson(JsonObject out, bool includeSecrets = false) const;
  std::string toJsonString(bool includeSecrets) const;
  bool fromJsonString(const std::string& s);  // pentru NVS; clamp inclus

  void clampAll();
};

}  // namespace opritor

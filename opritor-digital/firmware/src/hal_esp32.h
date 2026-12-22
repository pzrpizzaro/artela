// Opritor Digital - HAL ESP32-S3: FastAccelStepper (MCPWM/PCNT hardware),
// TMC2209 prin UART, encoder prin PCNT, intrari debounce, LED WS2812, buzzer.
#pragma once
#include <Arduino.h>
#include <FastAccelStepper.h>
#include <TMCStepper.h>
#include <driver/pulse_cnt.h>

#include "Config.h"
#include "Hal.h"

namespace opritor {

// ---------------------------------------------------------------- intrari + encoder
class Esp32Hal : public IHal {
 public:
  void begin();
  // Esantionare + debounce. Apelati la 1 kHz din task-ul de miscare.
  void poll();

  uint32_t millis() const override { return ::millis(); }
  Inputs readInputs() override { return state_; }
  int32_t encoderCount() const override;
  void setEncoderCount(int32_t c) override;

  bool encoderOk() const { return pcnt_ != nullptr; }
  bool encoderIndex() const;
  float vinVolts() const { return vin_; }

 private:
  struct Deb {
    uint8_t pin;
    bool activeHigh;
    uint8_t samples;  // esantioane consecutive pentru schimbare
    uint8_t cnt;
    bool state;
  };
  bool sample(Deb& d);

  Deb estop_{}, home_{}, limit_{}, confirm_{}, interlock_{}, diag_{};
  Inputs state_{};
  pcnt_unit_handle_t pcnt_ = nullptr;
  int32_t encOffset_ = 0;
  float vin_ = 0.0f;
  uint32_t lastVinMs_ = 0;
};

// ---------------------------------------------------------------- motor
class Esp32Stepper : public IStepper {
 public:
  // false daca nu s-a putut aloca generatorul de pasi
  bool begin(const Config& cfg);
  // (Re)scrie registrele TMC2209 din configuratie. Intoarce true daca driverul raspunde.
  bool configureDriver(const Config& cfg);
  bool driverOk() const { return driverOk_; }
  uint16_t stallResult();
  // IHOLD: 100% din IRUN in pozitie (rigiditate), 50% dupa inactivitate prelungita
  void setHoldReduced(bool reduced);

  void setSpeedAccel(float stepsPerSec, float stepsPerSec2) override;
  void moveTo(int32_t target) override;
  void stop() override;
  void forceStop() override;
  int32_t position() const override;
  void setPosition(int32_t steps) override;
  bool isRunning() const override;
  float speed() const override;
  void enable(bool on) override;
  void setInvertDir(bool invert) override;

 private:
  FastAccelStepperEngine engine_;
  FastAccelStepper* s_ = nullptr;
  TMC2209Stepper* drv_ = nullptr;
  const Config* cfg_ = nullptr;
  bool driverOk_ = false;
  bool enabled_ = false;
  bool inverted_ = false;
  bool holdReduced_ = false;
  uint32_t lastSpeed_ = 0;
  int32_t lastAccel_ = 0;
};

// ---------------------------------------------------------------- semnalizare
class StatusLed {
 public:
  void begin();
  void set(uint8_t idx, uint8_t r, uint8_t g, uint8_t b);
  void show();

 private:
  uint8_t rgb_[3 * 3] = {0};
  uint8_t shown_[3 * 3] = {1};
  bool ok_ = false;
};

class Buzzer {
 public:
  void begin();
  // Secventa de beep-uri nebocanta: n impulsuri de onMs, pauza offMs
  void beep(uint8_t n = 1, uint16_t onMs = 60, uint16_t offMs = 80, uint32_t freq = 2700);
  void loop();

 private:
  uint8_t left_ = 0;
  uint16_t onMs_ = 0, offMs_ = 0;
  uint32_t freq_ = 2700;
  bool on_ = false;
  uint32_t nextMs_ = 0;
};

}  // namespace opritor

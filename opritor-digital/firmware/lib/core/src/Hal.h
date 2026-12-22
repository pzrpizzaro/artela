// Opritor Digital - abstractizare hardware (implementata de hal_esp32.cpp pe placa
// si de simulatorul din teste pe PC).
#pragma once
#include <cstdint>

namespace opritor {

// Stare intrari, deja debounce-uite si normalizate: true = semnal ACTIV
// (indiferent de polaritatea electrica, tratata in HAL).
struct Inputs {
  bool estop = false;      // lant E-STOP intrerupt (buton apasat sau fir rupt)
  bool home = false;       // senzor de referinta activ
  bool limit = false;      // limita hardware capat opus (NC: fir rupt => activ)
  bool confirm = false;    // buton fizic CONFIRM apasat
  bool interlock = false;  // panza pornita
  bool driverFault = false;  // DIAG TMC2209 (stall / eroare driver)
};

// Generator de pasi (FastAccelStepper pe placa, MotionPlanner in simulare).
// Unitati: pasi, pasi/s, pasi/s^2. Pozitia este pozitia MOTORULUI.
class IStepper {
 public:
  virtual ~IStepper() = default;
  virtual void setSpeedAccel(float stepsPerSec, float stepsPerSec2) = 0;
  virtual void moveTo(int32_t target) = 0;  // poate fi apelat si in miscare (re-tintire)
  virtual void stop() = 0;                  // oprire cu decelerare
  virtual void forceStop() = 0;             // oprire imediata (fara rampa)
  virtual int32_t position() const = 0;
  virtual void setPosition(int32_t steps) = 0;  // doar in repaus
  virtual bool isRunning() const = 0;
  virtual float speed() const = 0;  // pasi/s cu semn (viteza curenta)
  virtual void enable(bool on) = 0;
  virtual void setInvertDir(bool invert) = 0;
};

class IHal {
 public:
  virtual ~IHal() = default;
  virtual uint32_t millis() const = 0;
  virtual Inputs readInputs() = 0;
  virtual int32_t encoderCount() const = 0;
  virtual void setEncoderCount(int32_t c) = 0;
};

}  // namespace opritor

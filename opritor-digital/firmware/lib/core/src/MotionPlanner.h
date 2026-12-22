// Opritor Digital - planificator de miscare trapezoidal in domeniul pasilor.
//
// Model: acceleratie constanta pe fiecare pas. Viteza la capatul pasului k este
//   v_end = min( vmax, sqrt(v_start^2 + 2a), sqrt(2a*(r-1)) )   (r = pasi ramasi)
// iar durata pasului este 2/(v_start+v_end) (exacta pentru acceleratie constanta).
// Rezultat: numar exact de pasi, rampa de urcare simetrica cu cea de coborare,
// profil triunghiular automat pentru deplasari scurte, viteza maxima niciodata
// depasita, re-tintire in miscare (inclusiv inversare cu franare) si oprire cu
// decelerare.
#pragma once
#include <cstdint>

namespace opritor {

struct StepCmd {
  int8_t dir = 0;           // +1 / -1
  double intervalUs = 0.0;  // timpul pana la acest pas (de la pasul anterior)
};

class MotionPlanner {
 public:
  // vmax [pasi/s] > 0, accel [pasi/s^2] > 0
  void setLimits(double maxSpeed, double accel);
  double maxSpeed() const { return vmax_; }
  double accel() const { return accel_; }

  void setPosition(int32_t p);  // reseteaza si viteza (doar in repaus)
  void moveTo(int32_t target);  // re-tintire; pastreaza viteza curenta
  void stop();                  // decelerare pana la repaus, cat mai repede
  void halt();                  // viteza = 0 imediat (oprire de urgenta)

  // Calculeaza urmatorul pas. Intoarce false daca planificatorul e in repaus
  // la tinta. Pozitia interna avanseaza imediat cu cmd.dir.
  bool next(StepCmd& cmd);

  int32_t position() const { return pos_; }
  int32_t target() const { return target_; }
  double speed() const { return v_; }  // pasi/s, cu semn
  bool running() const { return v_ != 0.0 || pos_ != target_; }

  // Utilitare analitice
  static int64_t stoppingSteps(double speed, double accel);
  static double moveTimeSec(int64_t steps, double vmax, double accel);
  static double peakSpeed(int64_t steps, double vmax, double accel);

 private:
  double vmax_ = 1000.0;
  double accel_ = 1000.0;
  int32_t pos_ = 0;
  int32_t target_ = 0;
  double v_ = 0.0;
};

}  // namespace opritor

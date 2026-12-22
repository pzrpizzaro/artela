#include "hal_esp32.h"

#include <esp32-hal-rmt.h>

#include "pins.h"

namespace opritor {

// ======================================================================= Esp32Hal

void Esp32Hal::begin() {
  auto mk = [](uint8_t pin, bool hi, uint8_t samples) {
    pinMode(pin, INPUT);  // pull-up/pull-down externe pe placa
    Deb d{pin, hi, samples, 0, false};
    d.state = (digitalRead(pin) == HIGH) == hi;  // starea initiala fara debounce
    return d;
  };
  // numar de esantioane la 1 kHz (filtrul RC hardware ~0.1 ms e pe placa)
  estop_ = mk(pins::ESTOP_SENSE, pins::ESTOP_ACTIVE_HIGH, 2);
  home_ = mk(pins::HOME, pins::HOME_ACTIVE_HIGH, 1);  // latenta minima la homing
  limit_ = mk(pins::LIMIT_FAR, pins::LIMIT_ACTIVE_HIGH, 5);
  confirm_ = mk(pins::CONFIRM_BTN, pins::CONFIRM_ACTIVE_HIGH, 25);
  diag_ = mk(pins::DIAG, pins::DIAG_ACTIVE_HIGH, 3);
  pinMode(pins::ENC_Z, INPUT);
  poll();

  // --- encoder cuadratura x4 pe PCNT (driver nou IDF5, alocare dinamica) ---
  pcnt_unit_config_t ucfg = {};
  ucfg.low_limit = -30000;
  ucfg.high_limit = 30000;
  ucfg.flags.accum_count = 1;  // acumulare peste limitele hardware de 16 biti
  if (pcnt_new_unit(&ucfg, &pcnt_) != ESP_OK) {
    pcnt_ = nullptr;
    return;
  }
  pcnt_glitch_filter_config_t fcfg = {};
  fcfg.max_glitch_ns = 1000;
  pcnt_unit_set_glitch_filter(pcnt_, &fcfg);
  pcnt_chan_config_t ca = {};
  ca.edge_gpio_num = pins::ENC_A;
  ca.level_gpio_num = pins::ENC_B;
  pcnt_chan_config_t cb = {};
  cb.edge_gpio_num = pins::ENC_B;
  cb.level_gpio_num = pins::ENC_A;
  pcnt_channel_handle_t chA = nullptr, chB = nullptr;
  pcnt_new_channel(pcnt_, &ca, &chA);
  pcnt_new_channel(pcnt_, &cb, &chB);
  pcnt_channel_set_edge_action(chA, PCNT_CHANNEL_EDGE_ACTION_DECREASE, PCNT_CHANNEL_EDGE_ACTION_INCREASE);
  pcnt_channel_set_level_action(chA, PCNT_CHANNEL_LEVEL_ACTION_KEEP, PCNT_CHANNEL_LEVEL_ACTION_INVERSE);
  pcnt_channel_set_edge_action(chB, PCNT_CHANNEL_EDGE_ACTION_INCREASE, PCNT_CHANNEL_EDGE_ACTION_DECREASE);
  pcnt_channel_set_level_action(chB, PCNT_CHANNEL_LEVEL_ACTION_KEEP, PCNT_CHANNEL_LEVEL_ACTION_INVERSE);
  pcnt_unit_add_watch_point(pcnt_, ucfg.low_limit);
  pcnt_unit_add_watch_point(pcnt_, ucfg.high_limit);
  pcnt_unit_enable(pcnt_);
  pcnt_unit_clear_count(pcnt_);
  pcnt_unit_start(pcnt_);
}

bool Esp32Hal::sample(Deb& d) {
  const bool raw = (digitalRead(d.pin) == HIGH) == d.activeHigh;
  if (raw == d.state) {
    d.cnt = 0;
  } else if (++d.cnt >= d.samples) {
    d.state = raw;
    d.cnt = 0;
  }
  return d.state;
}

void Esp32Hal::poll() {
  state_.estop = sample(estop_);
  state_.home = sample(home_);
  state_.limit = sample(limit_);
  state_.confirm = sample(confirm_);
  state_.driverFault = sample(diag_);

  const uint32_t now = ::millis();
  if (now - lastVinMs_ >= 50) {
    lastVinMs_ = now;
    const float v = analogReadMilliVolts(pins::VIN_SENSE) * pins::VIN_DIVIDER / 1000.0f;
    vin_ = vin_ <= 0.0f ? v : vin_ * 0.8f + v * 0.2f;
  }
}

int32_t Esp32Hal::encoderCount() const {
  if (!pcnt_) return encOffset_;
  int c = 0;
  pcnt_unit_get_count(pcnt_, &c);
  return static_cast<int32_t>(c) + encOffset_;
}

void Esp32Hal::setEncoderCount(int32_t c) {
  encOffset_ = 0;
  encOffset_ = c - encoderCount();
}

bool Esp32Hal::encoderIndex() const { return digitalRead(pins::ENC_Z) == HIGH; }

// ======================================================================= Esp32Stepper

bool Esp32Stepper::begin(const Config& cfg) {
  cfg_ = &cfg;
  // EN = dezactivat cat mai devreme (si pull-down hardware)
  pinMode(pins::EN, OUTPUT);
  digitalWrite(pins::EN, pins::EN_ACTIVE_HIGH ? LOW : HIGH);

  Serial1.begin(pins::TMC_BAUD, SERIAL_8N1, pins::TMC_UART_RX, pins::TMC_UART_TX);
  drv_ = new TMC2209Stepper(&Serial1, pins::TMC_RSENSE, pins::TMC_ADDR);
  configureDriver(cfg);

  engine_.init();
#if defined(SUPPORT_SELECT_DRIVER_TYPE) && defined(SUPPORT_ESP32_MCPWM_PCNT)
  s_ = engine_.stepperConnectToPin(pins::STEP, DRIVER_MCPWM_PCNT);  // RMT ramane liber pentru LED
#else
  s_ = engine_.stepperConnectToPin(pins::STEP);
#endif
  if (!s_) return false;
  inverted_ = cfg.invertDir;
  s_->setDirectionPin(pins::DIR, !inverted_, 50);  // 50 us intre schimbarea DIR si STEP
  // EN activ HIGH => low_active_enables_stepper = false
  s_->setEnablePin(pins::EN, !pins::EN_ACTIVE_HIGH);
  s_->setAutoEnable(false);
  s_->disableOutputs();
  enabled_ = false;
  return true;
}

bool Esp32Stepper::configureDriver(const Config& cfg) {
  if (!drv_) return false;
  drv_->begin();
  drv_->pdn_disable(true);       // UART pe PDN_UART
  drv_->mstep_reg_select(true);  // micropasi din registru, nu din MS1/MS2
  drv_->I_scale_analog(false);   // referinta interna: curent doar din UART
  drv_->toff(4);
  drv_->blank_time(24);
  // IHOLD = 100% din IRUN: opritorul trebuie sa ramana rigid la impingere (CALCULE.md §3)
  holdReduced_ = false;
  drv_->rms_current(cfg.motorCurrent, 1.0f);
  drv_->iholddelay(8);
  drv_->microsteps(cfg.microsteps);
  drv_->en_spreadCycle(false);  // StealthChop: silentios in atelier
  drv_->pwm_autoscale(true);
  drv_->pwm_autograd(true);
  drv_->TPOWERDOWN(20);
  drv_->shaft(false);  // sensul e tratat de pinul DIR (invertDir)
  if (cfg.stallGuard) {
    drv_->TCOOLTHRS(0xFFFFF);
    drv_->SGTHRS(cfg.stallThreshold);
  } else {
    drv_->TCOOLTHRS(0);
    drv_->SGTHRS(0);
  }
  driverOk_ = drv_->test_connection() == 0;
  return driverOk_;
}

void Esp32Stepper::setHoldReduced(bool reduced) {
  if (!drv_ || !cfg_ || reduced == holdReduced_) return;
  holdReduced_ = reduced;
  drv_->rms_current(cfg_->motorCurrent, reduced ? 0.5f : 1.0f);
}

uint16_t Esp32Stepper::stallResult() { return drv_ ? drv_->SG_RESULT() : 0; }

void Esp32Stepper::setSpeedAccel(float sps, float acc) {
  if (!s_) return;
  const uint32_t hz = sps < 1.0f ? 1u : static_cast<uint32_t>(sps);
  const int32_t a = acc < 1.0f ? 1 : static_cast<int32_t>(acc);
  if (hz == lastSpeed_ && a == lastAccel_) return;
  lastSpeed_ = hz;
  lastAccel_ = a;
  s_->setSpeedInHz(hz);
  s_->setAcceleration(a);
  if (s_->isRunning()) s_->applySpeedAcceleration();
}

void Esp32Stepper::moveTo(int32_t target) {
  if (s_ && enabled_) s_->moveTo(target);
}

void Esp32Stepper::stop() {
  if (s_) s_->stopMove();
}

void Esp32Stepper::forceStop() {
  if (s_) s_->forceStop();
}

int32_t Esp32Stepper::position() const { return s_ ? s_->getCurrentPosition() : 0; }

void Esp32Stepper::setPosition(int32_t steps) {
  if (s_) s_->setCurrentPosition(steps);
}

bool Esp32Stepper::isRunning() const { return s_ && s_->isRunning(); }

float Esp32Stepper::speed() const {
  return s_ ? static_cast<float>(s_->getCurrentSpeedInMilliHz()) / 1000.0f : 0.0f;
}

void Esp32Stepper::enable(bool on) {
  if (!s_) return;
  if (on) {
    // dupa E-STOP, VM a fost intrerupt (K1-A): registrele TMC revin la implicit
    if (cfg_) configureDriver(*cfg_);
    s_->enableOutputs();
  } else {
    s_->forceStop();
    s_->disableOutputs();
  }
  enabled_ = on;
}

void Esp32Stepper::setInvertDir(bool invert) {
  if (!s_ || invert == inverted_) return;
  if (s_->isRunning()) return;  // schimbat doar in repaus (configurare)
  inverted_ = invert;
  s_->setDirectionPin(pins::DIR, !inverted_, 50);
}

// ======================================================================= StatusLed

namespace {
constexpr uint32_t kRmtHz = 10000000;  // 0.1 us / tic
}

void StatusLed::begin() {
  ok_ = rmtInit(pins::STATUS_LED, RMT_TX_MODE, RMT_MEM_NUM_BLOCKS_1, kRmtHz);
  show();
}

void StatusLed::set(uint8_t idx, uint8_t r, uint8_t g, uint8_t b) {
  if (idx >= pins::STATUS_LED_COUNT) return;
  rgb_[idx * 3 + 0] = r;
  rgb_[idx * 3 + 1] = g;
  rgb_[idx * 3 + 2] = b;
}

void StatusLed::show() {
  if (!ok_) return;
  if (memcmp(rgb_, shown_, sizeof(rgb_)) == 0) return;
  memcpy(shown_, rgb_, sizeof(rgb_));
  rmt_data_t bits[pins::STATUS_LED_COUNT * 24];
  size_t n = 0;
  for (uint8_t i = 0; i < pins::STATUS_LED_COUNT; ++i) {
    // ordinea WS2812B: G, R, B
    const uint8_t grb[3] = {rgb_[i * 3 + 1], rgb_[i * 3 + 0], rgb_[i * 3 + 2]};
    for (uint8_t c = 0; c < 3; ++c) {
      for (int b = 7; b >= 0; --b) {
        const bool one = (grb[c] >> b) & 1;
        bits[n].level0 = 1;
        bits[n].duration0 = one ? 8 : 4;  // 0.8 / 0.4 us
        bits[n].level1 = 0;
        bits[n].duration1 = one ? 4 : 8;  // 0.4 / 0.8 us
        ++n;
      }
    }
  }
  rmtWrite(pins::STATUS_LED, bits, n, 20);
}

// ======================================================================= Buzzer

void Buzzer::begin() {
  if (pins::BUZZER_ACTIVE_TYPE) {
    pinMode(pins::BUZZER, OUTPUT);
    digitalWrite(pins::BUZZER, LOW);
    return;
  }
  ledcAttach(pins::BUZZER, pins::BUZZER_FREQ, 8);
  ledcWrite(pins::BUZZER, 0);
}

void Buzzer::beep(uint8_t n, uint16_t onMs, uint16_t offMs, uint32_t freq) {
  left_ = n;
  onMs_ = onMs;
  offMs_ = offMs;
  freq_ = freq;
  on_ = false;
  nextMs_ = ::millis();
}

void Buzzer::loop() {
  if (left_ == 0 && !on_) return;
  const uint32_t now = ::millis();
  if (static_cast<int32_t>(now - nextMs_) < 0) return;
  if (on_) {
    if (pins::BUZZER_ACTIVE_TYPE) digitalWrite(pins::BUZZER, LOW);
    else ledcWrite(pins::BUZZER, 0);
    on_ = false;
    nextMs_ = now + offMs_;
  } else if (left_ > 0) {
    if (pins::BUZZER_ACTIVE_TYPE) digitalWrite(pins::BUZZER, HIGH);  // buzzer activ: ton fix
    else ledcWriteTone(pins::BUZZER, freq_);  // 50% factor de umplere
    on_ = true;
    --left_;
    nextMs_ = now + onMs_;
  }
}

}  // namespace opritor

// Opritor Digital - alocare pini, rev. hardware A
// SURSA: hardware/pinout.json + hardware/pinout_meta.json + hardware/PINOUT.md
// (placa ESP32-S3-DevKitC-1-N8R8). Nu modificati aici fara a modifica si acolo.
#pragma once
#include <stdint.h>

namespace pins {

// --- driver TMC2209 ---
constexpr uint8_t STEP = 4;          // OUT, impuls pe front crescator
constexpr uint8_t DIR = 5;           // OUT, HIGH = +X (departe de panza) cu invertDir=false
constexpr uint8_t EN = 6;            // OUT, HIGH = driver ACTIVAT (prin Q5 -> EN_N); pull-down pe placa
constexpr uint8_t DIAG = 7;          // IN,  HIGH = stall / eroare driver (pull-down extern)
constexpr uint8_t TMC_UART_TX = 17;  // UART1 TX -> 1k -> PDN_UART (single-wire)
constexpr uint8_t TMC_UART_RX = 18;  // UART1 RX (vede si ecoul TX)

// --- intrari optocuplate (pull-up/down externe) ---
constexpr uint8_t HOME = 8;           // IN, LOW  = la home
constexpr uint8_t LIMIT_FAR = 9;      // IN, HIGH = limita atinsa SAU fir rupt (NC, fail-safe)
constexpr uint8_t ESTOP_SENSE = 10;   // IN, HIGH = E-STOP apasat / lant intrerupt (fail-safe)
constexpr uint8_t CONFIRM_BTN = 11;   // IN, LOW  = buton CONFIRM apasat
constexpr uint8_t SAW_INTERLOCK = 13; // IN, LOW  = panza PORNITA

// --- iesiri ---
constexpr uint8_t CONFIRM_LED = 12;  // OUT, HIGH = LED buton aprins (PWM LEDC)
constexpr uint8_t BUZZER = 21;       // OUT, buzzer PASIV prin MOSFET, LEDC ~2.7 kHz
constexpr uint8_t STATUS_LED = 47;   // WS2812B x3 (GRB) prin 74AHCT1G125

// --- encoder liniar (cuadratura, 74LVC3G17) ---
constexpr uint8_t ENC_A = 14;
constexpr uint8_t ENC_B = 15;
constexpr uint8_t ENC_Z = 16;  // index optional, HIGH activ

// --- analogic / rezervat ---
constexpr uint8_t VIN_SENSE = 1;   // ADC1_CH0, Vin = Vadc * 11
constexpr uint8_t TEMP_1WIRE = 2;  // DS18B20 optional
constexpr uint8_t I2C_SDA = 41;    // rezervat display
constexpr uint8_t I2C_SCL = 42;

// --- niveluri active (true = HIGH activ) ---
constexpr bool HOME_ACTIVE_HIGH = false;
constexpr bool LIMIT_ACTIVE_HIGH = true;
constexpr bool ESTOP_ACTIVE_HIGH = true;
constexpr bool CONFIRM_ACTIVE_HIGH = false;
constexpr bool INTERLOCK_ACTIVE_HIGH = false;
constexpr bool DIAG_ACTIVE_HIGH = true;
constexpr bool EN_ACTIVE_HIGH = true;

// --- parametri hardware ---
constexpr float TMC_RSENSE = 0.11f;
constexpr uint8_t TMC_ADDR = 0;
constexpr uint32_t TMC_BAUD = 115200;
constexpr float VIN_DIVIDER = 11.0f;
constexpr float VIN_WARN_V = 20.0f;
constexpr float VIN_FAULT_V = 18.0f;
constexpr uint8_t STATUS_LED_COUNT = 3;
constexpr uint32_t BUZZER_FREQ = 2700;

}  // namespace pins

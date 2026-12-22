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
// (GPIO 13 nu mai este intrare: fosta intrare „panza pornita” a fost eliminata in v1.1 -
//  opritorul NU comanda si NU citeste fierastraul; acum este DE/RE pentru RS485, mai jos.)

// --- iesiri ---
constexpr uint8_t CONFIRM_LED = 12;  // OUT, HIGH = LED buton aprins (PWM LEDC)
constexpr uint8_t BUZZER = 21;       // OUT, buzzer PASIV prin MOSFET, LEDC ~2.7 kHz
constexpr uint8_t STATUS_LED = 47;   // WS2812B x3 (GRB) prin 74AHCT1G125

// --- encoder liniar (cuadratura, 74LVC3G17) ---
constexpr uint8_t ENC_A = 14;
constexpr uint8_t ENC_B = 15;
constexpr uint8_t ENC_Z = 16;  // index optional, HIGH activ

// --- RS485 catre afisajul local (Waveshare ESP32-S3-Touch-LCD-4.3), half-duplex ---
// UART2, 115200 8N1, JSON pe linii (PROTOCOL.md, „Transporturi”). Transceiver 3,3 V
// (ex. MAX3485 / SP3485): DE si /RE legate impreuna, comandate de UART ca RTS
// (UART_MODE_RS485_HALF_DUPLEX: activ doar cat se transmite).
constexpr uint8_t RS485_TX = 39;  // UART2 TX -> DI  (GPIO39 = MTCK; JTAG pe USB ramane disponibil)
constexpr uint8_t RS485_RX = 40;  // UART2 RX <- RO  (GPIO40 = MTDO)
constexpr uint8_t RS485_DE = 13;  // OUT (RTS UART2), HIGH = transmisie, LOW = receptie; pull-down pe placa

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
constexpr bool DIAG_ACTIVE_HIGH = true;
// Varianta hardware: PCB (implicit) sau DIY din module (env esp32-s3-diy => -DHW_VARIANT_DIY).
// DIY (hardware/CABLARE-MODULE.md): EN direct la TMC2209 => activ LOW (pull-up 10k => oprit la boot);
// E-STOP taie doar VM; VIN_SENSE masoara VM dupa K1; buzzer ACTIV 5 V prin modul D4184.
#ifdef HW_VARIANT_DIY
constexpr bool HW_DIY = true;
constexpr bool EN_ACTIVE_HIGH = false;
constexpr bool BUZZER_ACTIVE_TYPE = true;   // buzzer activ: HIGH = suna, un singur ton
constexpr bool VIN_AFTER_ESTOP = true;      // VIN_SENSE ~0 V cand E-STOP e apasat
#else
constexpr bool HW_DIY = false;
constexpr bool EN_ACTIVE_HIGH = true;
constexpr bool BUZZER_ACTIVE_TYPE = false;  // buzzer pasiv, LEDC
constexpr bool VIN_AFTER_ESTOP = false;     // VIN_SENSE pe +24V_P, inainte de K1
#endif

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

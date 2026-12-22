// Opritor Digital - afisaj tactil (HMI) pe Waveshare ESP32-S3-Touch-LCD-4.3.
//
// Doua task-uri:
//  * „rs485” (prioritate mare, nucleul 0): citeste UART1, hraneste hmi::App (protocol, legatura,
//    fereastra de 50 ms dupa fiecare status), trimite liniile. Tine lacatul App doar cateva
//    microsecunde, ca sa raspunda mereu in fereastra.
//  * „lvgl” (nucleul 1): lv_timer_handler() + ui::update(); interfata ia lacatul App doar cand
//    citeste modelul sau executa o actiune (vezi lib/ui/src/ui.h).
// Afisajul NU are rol de siguranta: E-STOP, CONFIRM si limitele sunt pe opritor.
#include <Arduino.h>
#include <FS.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <esp_display_panel.hpp>
#include <lvgl.h>

#include <string>

#include "App.h"
#include "lvgl_port.h"
#include "ui.h"

#ifndef HMI_VERSION
#define HMI_VERSION "1.0.0"
#endif
#ifndef HMI_RS485_RX
#define HMI_RS485_RX 15
#endif
#ifndef HMI_RS485_TX
#define HMI_RS485_TX 16
#endif
#ifndef HMI_RS485_BAUD
#define HMI_RS485_BAUD 115200
#endif

using namespace esp_panel::board;

namespace {

SemaphoreHandle_t gAppMux = nullptr;
hmi::App* gApp = nullptr;
HardwareSerial& gBus = Serial1;

// ------------------------------------------------------------------ stocare proiecte (LittleFS)
class FsStorage : public hmi::IStorage {
 public:
  bool read(const char* path, std::string& out) override {
    File f = LittleFS.open(path, "r");
    if (!f) {
      // fisier temporar ramas de la o scriere intrerupta de o cadere de tensiune
      const std::string tmp = std::string(path) + ".tmp";
      if (!LittleFS.exists(tmp.c_str())) return false;
      f = LittleFS.open(tmp.c_str(), "r");
      if (!f) return false;
    }
    out.clear();
    out.reserve(f.size());
    uint8_t buf[256];
    while (f.available()) {
      const int n = f.read(buf, sizeof buf);
      if (n <= 0) break;
      out.append(reinterpret_cast<const char*>(buf), static_cast<size_t>(n));
    }
    f.close();
    return true;
  }
  // Scriere atomica: .tmp, apoi redenumire peste original.
  bool write(const char* path, const std::string& data) override {
    const std::string tmp = std::string(path) + ".tmp";
    File f = LittleFS.open(tmp.c_str(), "w");
    if (!f) return false;
    const size_t n = f.write(reinterpret_cast<const uint8_t*>(data.data()), data.size());
    f.close();
    if (n != data.size()) return false;
    LittleFS.remove(path);
    return LittleFS.rename(tmp.c_str(), path);
  }
};
FsStorage gStorage;

// ------------------------------------------------------------------ platforma pentru UI
class DevicePlatform : public ui::Platform {
 public:
  void lock() override { xSemaphoreTakeRecursive(gAppMux, portMAX_DELAY); }
  void unlock() override { xSemaphoreGiveRecursive(gAppMux); }
  void saveSettings(const ui::Settings& s) override {
    Preferences p;
    if (!p.begin("hmi", false)) return;
    p.putString("token", s.token.c_str());
    p.putUChar("lang", static_cast<uint8_t>(s.lang));
    p.putUChar("bright", static_cast<uint8_t>(s.brightness));
    p.end();
  }
  // Iluminarea de fundal a placii (CH422G EXIO2) este doar pornit/oprit; luminozitatea este
  // simulata de UI printr-un strat negru semi-transparent.
  void applyBrightness(int) override {}
  const char* version() const override { return HMI_VERSION; }
};
DevicePlatform gPlatform;

ui::Settings loadSettings() {
  ui::Settings s;
  Preferences p;
  if (p.begin("hmi", true)) {
    s.token = p.getString("token", "").c_str();
    s.lang = p.getUChar("lang", 0) == 1 ? 1 : 0;
    s.brightness = p.getUChar("bright", 100);
    p.end();
  }
  if (s.brightness < 20 || s.brightness > 100) s.brightness = 100;
  return s;
}

// ------------------------------------------------------------------ task RS485
void rs485Task(void*) {
  uint8_t buf[256];
  for (;;) {
    int avail = gBus.available();
    xSemaphoreTakeRecursive(gAppMux, portMAX_DELAY);
    const uint32_t now = millis();
    while (avail > 0) {
      const int n = gBus.read(buf, avail > static_cast<int>(sizeof buf) ? sizeof buf : static_cast<size_t>(avail));
      if (n <= 0) break;
      gApp->onBytes(buf, static_cast<size_t>(n), now);
      avail = gBus.available();
    }
    gApp->tick(now);
    xSemaphoreGiveRecursive(gAppMux);
    vTaskDelay(pdMS_TO_TICKS(2));
  }
}

void uiLoop() {
  static uint32_t last = 0;
  const uint32_t now = millis();
  if (now - last >= 30) {
    last = now;
    ui::update();
  }
}

void halt(const char* why) {
  Serial.printf("[HMI] EROARE: %s\n", why);
  for (;;) delay(1000);
}

}  // namespace

void setup() {
  Serial.begin(115200);
  Serial.printf("[HMI] Opritor Digital afisaj %s\n", HMI_VERSION);

  gAppMux = xSemaphoreCreateRecursiveMutex();

  // Panou + touch + expandor IO (configuratia placii din include/esp_panel_board_supported_conf.h)
  Board* board = new Board();
  if (!board->init()) halt("init placa");
  esp_panel::drivers::LCD* lcd = board->getLCD();
  if (!lcd) halt("LCD");
  lcd->configFrameBufferNumber(2);  // doua frame-buffere in PSRAM (fara tearing)
  auto* bus = lcd->getBus();
  if (bus->getBasicAttributes().type == ESP_PANEL_BUS_TYPE_RGB)
    static_cast<esp_panel::drivers::BusRGB*>(bus)->configRGB_BounceBufferSize(lcd->getFrameWidth() * 10);
  if (!board->begin()) halt("pornire placa");

  if (!LittleFS.begin(true)) Serial.println("[HMI] LittleFS indisponibil - proiectele nu se salveaza");

  const ui::Settings settings = loadSettings();
  gApp = new hmi::App(&gStorage);

  // RS485: SP3485 cu directie automata pe placa; nimic de comutat din software.
  gBus.setRxBufferSize(4096);
  gBus.begin(HMI_RS485_BAUD, SERIAL_8N1, HMI_RS485_RX, HMI_RS485_TX);
  gApp->link().setTx([](const std::string& bytes) { gBus.write(reinterpret_cast<const uint8_t*>(bytes.data()), bytes.size()); });
  gApp->setToken(settings.token);

  if (!port::begin(board)) halt("LVGL");
  port::lock();
  ui::init(gApp, &gPlatform, settings);
  port::unlock();
  if (auto* bl = board->getBacklight()) bl->on();

  port::start(uiLoop, 1, 2, 16 * 1024);
  xTaskCreatePinnedToCore(rs485Task, "rs485", 8 * 1024, nullptr, 5, nullptr, 0);
  Serial.printf("[HMI] pornit; RS485 RX=%d TX=%d %d baud; PSRAM liber %u KB\n", HMI_RS485_RX, HMI_RS485_TX,
                HMI_RS485_BAUD, static_cast<unsigned>(ESP.getFreePsram() / 1024));
}

void loop() { vTaskDelay(pdMS_TO_TICKS(1000)); }

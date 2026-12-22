// Opritor Digital - firmware ESP32-S3 (Arduino / PlatformIO)
//
// Arhitectura:
//  * motionTask (core 1, 1 kHz): esantionare intrari, comenzi WebSocket (coada) si RS485
//    (citire UART2 + incadrare pe linii), PositionController::update(), ClientHub (sesiuni,
//    status 10 Hz pe WebSocket si RS485). Singurul task care atinge controlerul.
//  * loop() (core 1, prioritate mica): trimitere mesaje WebSocket si RS485, NVS, Wi-Fi,
//    LED, buzzer, OTA, watchdog.
//  * AsyncTCP (core 0): server HTTP/WebSocket; doar pune mesajele in coada.
#include <Arduino.h>
#include <AsyncTCP.h>
#include <ESPAsyncWebServer.h>
#include <ESPmDNS.h>
#include <LittleFS.h>
#include <Preferences.h>
#include <Update.h>
#include <WiFi.h>
#include <esp_task_wdt.h>

#include <OneWire.h>
#include <esp_system.h>

#include <atomic>
#include <deque>
#include <map>
#include <string>
#include <vector>

#include "ClientHub.h"
#include "Config.h"
#include "License.h"
#include "PositionController.h"
#include "Protocol.h"
#include "hal_esp32.h"
#include "pins.h"

#ifndef FW_VERSION
#define FW_VERSION "1.1.0"
#endif
#ifndef HW_VERSION
#define HW_VERSION "A"
#endif

using namespace opritor;

namespace {

// Transporturi (PROTOCOL.md, „Transporturi”): fiecare client are un id in ClientHub.
// WebSocket: id-urile AsyncWebSocket (1, 2, ...). RS485 (afisaj local): un singur client fix.
// Pe RS485 placa este MASTER: trimite status la 10 Hz, iar afisajul transmite cel mult o linie
// in fereastra de 50 ms de dupa fiecare linie status primita (firmware-ul tolereaza si altfel).
constexpr uint32_t kRs485Client = 0x80000001u;
const ChannelOptions kWsChannel{100, 0};       // status 10 Hz, deconectare explicita
const ChannelOptions kRs485Channel{100, 1000};  // status 10 Hz, nicio linie valida > 1 s = legatura pierduta
constexpr uint32_t kRs485Baud = 115200;
constexpr size_t kMaxWsFrame = 2048;
constexpr uint32_t kWdtTimeoutMs = 3000;
constexpr uint32_t kHoldReduceAfterMs = 5UL * 60UL * 1000UL;  // IHOLD redus dupa 5 min inactivitate
constexpr size_t kSafetyLogRam = 200;                          // intrari pastrate in RAM
constexpr size_t kSafetyLogFileMax = 24 * 1024;                // octeti, apoi rescriere compacta
const char* kSafetyLogPath = "/safety.log";

// ---------------------------------------------------------------- obiecte globale
Config gCfg;
Esp32Hal gHal;
Esp32Stepper gStepper;
PositionController gCtl(gHal, gStepper, gCfg);
StatusLed gLed;
Buzzer gBuzzer;
Preferences gPrefs;
AsyncWebServer gServer(80);
AsyncWebSocket gWs("/ws");
License gLicense;

std::string gChipId;
std::string gApSsid;

// cozi intre task-uri (pointeri; proprietarul e consumatorul)
struct InMsg {
  enum Kind : uint8_t { Data, Connect, Disconnect } kind;
  uint32_t client;
  std::string text;
};
struct OutMsg {
  uint32_t client;  // 0 = toti
  std::string text;
};
QueueHandle_t gInQ = nullptr;
QueueHandle_t gOutQ = nullptr;

// starea vizibila din loop() (scrisa de motionTask)
std::atomic<uint8_t> gStateSnap{static_cast<uint8_t>(State::Boot)};
std::atomic<bool> gPendingSnap{false};
std::atomic<bool> gOtaActive{false};
std::atomic<bool> gOtaRequestEstop{false};
std::atomic<uint32_t> gRestartAtMs{0};

// persistenta ceruta de motionTask, executata de loop()
SemaphoreHandle_t gNvsMutex = nullptr;
std::string gCfgToSave;
bool gCfgSaveReq = false;
float gPosToSave = NAN;
bool gNetReconfigReq = false;


// temperatura DS18B20 (scrisa de loop, citita de motionTask)
std::atomic<float> gTempC{NAN};
OneWire gOneWire(pins::TEMP_1WIRE);
uint32_t gBootCount = 0;

// ---------------------------------------------------------------- jurnal de siguranta
// Inel in RAM + fisier LittleFS (persistent). Adaugarea e permisa din orice task;
// scrierea in flash se face doar din loop().
class SafetyLog {
 public:
  void begin() {
    File f = LittleFS.open(kSafetyLogPath, "r");
    if (!f) return;
    while (f.available()) {
      String line = f.readStringUntil('\n');
      if (line.length()) push(line.c_str());
    }
    f.close();
  }
  void add(const std::string& text) {
    char head[40];
    snprintf(head, sizeof(head), "#%lu %lus ", static_cast<unsigned long>(gBootCount),
             static_cast<unsigned long>(millis() / 1000));
    const std::string line = head + text;
    xSemaphoreTake(gNvsMutex, portMAX_DELAY);
    push(line);
    pending_.push_back(line);
    xSemaphoreGive(gNvsMutex);
    Serial.printf("SAFETY %s\n", line.c_str());
  }
  std::vector<std::string> entries() {
    xSemaphoreTake(gNvsMutex, portMAX_DELAY);
    std::vector<std::string> v(ring_.begin(), ring_.end());
    xSemaphoreGive(gNvsMutex);
    return v;
  }
  void flush() {  // doar din loop()
    std::vector<std::string> lines;
    std::vector<std::string> all;
    xSemaphoreTake(gNvsMutex, portMAX_DELAY);
    lines.swap(pending_);
    xSemaphoreGive(gNvsMutex);
    if (lines.empty()) return;
    File f = LittleFS.open(kSafetyLogPath, "a");
    if (!f) return;
    for (auto& l : lines) f.printf("%s\n", l.c_str());
    const size_t size = f.size();
    f.close();
    if (size > kSafetyLogFileMax) {
      all = entries();
      File w = LittleFS.open(kSafetyLogPath, "w");
      if (!w) return;
      for (auto& l : all) w.printf("%s\n", l.c_str());
      w.close();
    }
  }

 private:
  void push(const std::string& l) {
    ring_.push_back(l);
    while (ring_.size() > kSafetyLogRam) ring_.pop_front();
  }
  std::deque<std::string> ring_;
  std::vector<std::string> pending_;
};
SafetyLog gSafety;

void logSerial(const char* lvl, const char* msg) { Serial.printf("[%8lu] %-5s %s\n", millis(), lvl, msg); }

void queueOut(uint32_t client, const std::string& s) {
  if (!gOutQ || client == 0) return;
  auto* m = new OutMsg{client, s};
  if (xQueueSend(gOutQ, &m, 0) != pdTRUE) delete m;  // coada plina: mesaj pierdut (status-ul se reface)
}


// ---------------------------------------------------------------- servicii dispozitiv
class DeviceServices;
extern DeviceServices gSvc;
Protocol& proto();

class DeviceServices : public IDeviceServices {
 public:
  void begin() {
    std::string key = gPrefs.getString("lic", "").c_str();
    pro_ = !key.empty() && gLicense.verify(gChipId, key);
  }
  std::string chipId() const override { return gChipId; }
  std::string fwVersion() const override { return FW_VERSION; }
  std::string hwVersion() const override { return pins::HW_DIY ? std::string(HW_VERSION) + "-DIY" : std::string(HW_VERSION); }
  bool isPro() const override { return pro_; }
  bool activateLicense(const std::string& key) override {
    if (!gLicense.verify(gChipId, key)) return false;
    pro_ = true;
    xSemaphoreTake(gNvsMutex, portMAX_DELAY);
    licToSave_ = License::normalize(key);
    xSemaphoreGive(gNvsMutex);
    gSafety.add("licenta Pro activata");
    return true;
  }
  void saveConfig(const Config& cfg) override {
    // registrele driverului se aplica imediat (doar in repaus - verificat de Protocol)
    gStepper.configureDriver(cfg);
    xSemaphoreTake(gNvsMutex, portMAX_DELAY);
    gCfgToSave = cfg.toJsonString(true);
    gCfgSaveReq = true;
    if (cfg.staSsid != netSsid_ || cfg.staPass != netPass_ || cfg.apPass != netAp_) {
      gNetReconfigReq = true;
      netSsid_ = cfg.staSsid;
      netPass_ = cfg.staPass;
      netAp_ = cfg.apPass;
    }
    xSemaphoreGive(gNvsMutex);
    proto().setAuthToken(cfg.apPass.empty() ? gLicense.apPassword(gChipId) : cfg.apPass);
    gSafety.add(std::string("config salvata (requireConfirm=") + (cfg.requireConfirm ? "1" : "0") + ")");
  }
  std::vector<std::string> safetyLog() const override { return gSafety.entries(); }
  float vinVolts() const override { return gHal.vinVolts(); }
  void rememberNet(const Config& cfg) {
    netSsid_ = cfg.staSsid;
    netPass_ = cfg.staPass;
    netAp_ = cfg.apPass;
  }
  // apelat din loop()
  void flushLicense() {
    std::string k;
    xSemaphoreTake(gNvsMutex, portMAX_DELAY);
    k.swap(licToSave_);
    xSemaphoreGive(gNvsMutex);
    if (!k.empty()) gPrefs.putString("lic", k.c_str());
  }

 private:
  bool pro_ = false;
  std::string licToSave_;
  std::string netSsid_, netPass_, netAp_;
};
DeviceServices gSvc;
Protocol gProto(gCtl, gCfg, gSvc);
Protocol& proto() { return gProto; }
// sesiunile tuturor clientilor: WebSocket + RS485 (accesat DOAR din motionTask)
ClientHub gHub(gProto, gCtl);

// Asculta controlerul: protocol (WebSocket) + jurnal serial + buzzer
class DeviceListener : public IControllerListener {
 public:
  void onEvent(const ControllerEvent& e) override {
    gProto.onEvent(e);
    if (e.type != EventType::Arrived && e.type != EventType::Homed && e.type != EventType::ConfirmPressed) {
      char b[96];
      snprintf(b, sizeof(b), "event %s %s pos/err=%.3f", to_cstr(e.type), e.detail ? e.detail : "", e.value);
      gSafety.add(b);
    }
    Serial.printf("[%8lu] EVENT %s %.3f %s\n", millis(), to_cstr(e.type), e.value, e.detail ? e.detail : "");
    switch (e.type) {
      case EventType::Arrived: gBuzzer.beep(1, 40); break;
      case EventType::Homed: gBuzzer.beep(2, 50, 60); break;
      case EventType::EStop: gBuzzer.beep(3, 150, 100, 2000); break;
      case EventType::Limit:
      case EventType::Stall:
      case EventType::FollowingError: gBuzzer.beep(4, 200, 120, 1800); break;
      case EventType::ConfirmPressed: gBuzzer.beep(1, 20); break;
    }
  }
  void onLog(LogLevel lvl, const char* msg) override {
    gProto.onLog(lvl, msg);
    logSerial(to_cstr(lvl), msg);
    if (lvl == LogLevel::Error) gSafety.add(msg);
  }
  void onStateChanged(State from, State to) override {
    gProto.onStateChanged(from, to);
    gStateSnap = static_cast<uint8_t>(to);
    Serial.printf("[%8lu] STATE %s -> %s\n", millis(), to_cstr(from), to_cstr(to));
    if (to == State::Idle && (from == State::Moving || from == State::Jogging || from == State::Homing)) {
      xSemaphoreTake(gNvsMutex, portMAX_DELAY);
      gPosToSave = gCtl.positionMm();
      xSemaphoreGive(gNvsMutex);
    }
    if (to == State::Fault) gBuzzer.beep(4, 200, 120, 1800);
    if (from == State::EStop || from == State::Fault) gSafety.add(std::string("reset din ") + to_cstr(from));
  }
};
DeviceListener gListener;

// ---------------------------------------------------------------- task miscare
void motionTask(void*) {
  esp_task_wdt_add(nullptr);
  TickType_t last = xTaskGetTickCount();
  uint32_t lastVinWarn = 0;
  uint32_t lastActivity = millis();
  uint32_t lastTemp = 0;
  bool holdReduced = false;
  for (;;) {
    vTaskDelayUntil(&last, 1);
    esp_task_wdt_reset();
    gHal.poll();

    // comenzi primite (max 8 pe ciclu)
    InMsg* m = nullptr;
    for (int i = 0; i < 8 && xQueueReceive(gInQ, &m, 0) == pdTRUE; ++i) {
      const uint32_t cid = m->client;
      switch (m->kind) {
        case InMsg::Data:
          // curent de mentinere complet inainte de orice comanda
          if (holdReduced) {
            gStepper.setHoldReduced(false);
            holdReduced = false;
          }
          lastActivity = millis();
          gHub.receive(cid, m->text, millis());
          break;
        case InMsg::Connect:
          gHub.connect(cid, kWsChannel, millis());  // clientul trebuie sa trimita hello + token
          break;
        case InMsg::Disconnect:
          gHub.disconnect(cid);
          break;
      }
      delete m;
    }

    // RS485 (afisaj local): octeti -> linii JSON; max. 256 octeti pe ciclu de 1 ms
    {
      uint8_t buf[256];
      size_t n = 0;
      while (n < sizeof(buf) && Serial2.available() > 0) buf[n++] = static_cast<uint8_t>(Serial2.read());
      if (n) {
        if (holdReduced) {
          gStepper.setHoldReduced(false);
          holdReduced = false;
        }
        gHub.receiveBytes(kRs485Client, buf, n, kRs485Channel, millis());
      }
    }

    if (gOtaRequestEstop.exchange(false)) gCtl.softEStop();

    // tensiune de alimentare 24 V
    const float vin = gHal.vinVolts();
    const uint32_t now = millis();
    static uint32_t vinWeldSince = 0;
    static bool vinWeldReported = false;
    const bool inEstop = gCtl.state() == State::EStop;
    if (pins::VIN_AFTER_ESTOP && inEstop) {
      // DIY: VIN_SENSE masoara VM dupa contactul K1. Cu E-STOP apasat trebuie sa fie ~0 V;
      // tensiune prezenta > 2 s => contact K1 posibil sudat => avertizare in jurnal (verificare releu).
      if (vin > 12.0f) {
        if (vinWeldSince == 0) vinWeldSince = now ? now : 1;
        else if (now - vinWeldSince > 2000 && !vinWeldReported) {
          vinWeldReported = true;
          gListener.onLog(LogLevel::Error, "K1 E-STOP: VM prezent cu E-STOP apasat (contact sudat?) - verificati releul");
        }
      } else {
        vinWeldSince = 0;
      }
    } else if (vin > 5.0f && vin < pins::VIN_FAULT_V) {
      gCtl.externalFault("subtensiune alimentare 24 V");
    } else if (vin > 5.0f && vin < pins::VIN_WARN_V && now - lastVinWarn > 30000) {
      lastVinWarn = now;
      gListener.onLog(LogLevel::Warn, ("tensiune scazuta: " + std::to_string(vin) + " V").c_str());
    }

    if (now - lastTemp >= 1000) {
      lastTemp = now;
      gCtl.setTemperature(gTempC.load());
    }

    gCtl.update();
    gPendingSnap = gCtl.confirmRequired();

    // IHOLD 100% cat timp opritorul e pozitionat; 50% doar dupa 5 min de inactivitate
    const State st = gCtl.state();
    if (st != State::Idle && st != State::NeedsHoming) lastActivity = now;
    if (holdReduced && (st == State::Moving || st == State::Jogging || st == State::Homing)) {
      gStepper.setHoldReduced(false);
      holdReduced = false;
    } else if (!holdReduced && now - lastActivity > kHoldReduceAfterMs) {
      gStepper.setHoldReduced(true);
      holdReduced = true;
    }

    // status (imediat la schimbare, altfel cu perioada canalului) + termene RS485
    gHub.tick(now);
  }
}

// ---------------------------------------------------------------- retea
std::string makeChipId() {
  const uint64_t mac = ESP.getEfuseMac();
  char buf[13];
  snprintf(buf, sizeof(buf), "%02X%02X%02X%02X%02X%02X", static_cast<unsigned>(mac & 0xff),
           static_cast<unsigned>((mac >> 8) & 0xff), static_cast<unsigned>((mac >> 16) & 0xff),
           static_cast<unsigned>((mac >> 24) & 0xff), static_cast<unsigned>((mac >> 32) & 0xff),
           static_cast<unsigned>((mac >> 40) & 0xff));
  return buf;
}

std::string apPassword() { return gCfg.apPass.empty() ? gLicense.apPassword(gChipId) : gCfg.apPass; }

void startWifi() {
  WiFi.persistent(false);
  WiFi.disconnect(true, false);
  WiFi.softAPdisconnect(true);
  const bool sta = !gCfg.staSsid.empty();
  WiFi.mode(sta ? WIFI_AP_STA : WIFI_AP);
  WiFi.setSleep(false);  // latenta mica pentru WebSocket
  WiFi.softAPConfig(IPAddress(192, 168, 4, 1), IPAddress(192, 168, 4, 1), IPAddress(255, 255, 255, 0));
  WiFi.softAP(gApSsid.c_str(), apPassword().c_str(), 6, 0, 4);
  if (sta) {
    WiFi.setHostname("opritor");
    WiFi.begin(gCfg.staSsid.c_str(), gCfg.staPass.c_str());
  }
  MDNS.end();
  if (MDNS.begin("opritor")) {
    MDNS.addService("http", "tcp", 80);
    MDNS.addServiceTxt("http", "tcp", "fw", FW_VERSION);
  }
  Serial.printf("Wi-Fi AP: %s (192.168.4.1)%s%s\n", gApSsid.c_str(), sta ? ", STA: " : "",
                sta ? gCfg.staSsid.c_str() : "");
}

void onWsEvent(AsyncWebSocket*, AsyncWebSocketClient* client, AwsEventType type, void* arg, uint8_t* data,
               size_t len) {
  InMsg* m = nullptr;
  if (type == WS_EVT_CONNECT) {
    client->setCloseClientOnQueueFull(false);
    m = new InMsg{InMsg::Connect, client->id(), {}};
  } else if (type == WS_EVT_DISCONNECT) {
    m = new InMsg{InMsg::Disconnect, client->id(), {}};
  } else if (type == WS_EVT_DATA) {
    auto* info = static_cast<AwsFrameInfo*>(arg);
    // doar cadre text complete (mesajele aplicatiei sunt mici)
    if (info->final && info->index == 0 && info->len == len && info->opcode == WS_TEXT && len <= kMaxWsFrame) {
      m = new InMsg{InMsg::Data, client->id(), std::string(reinterpret_cast<const char*>(data), len)};
    }
  }
  if (m && xQueueSend(gInQ, &m, 0) != pdTRUE) delete m;
}

bool otaAuthorized(AsyncWebServerRequest* r) {
  std::string tok;
  if (r->hasHeader("X-OTA-Token"))
    tok = r->getHeader("X-OTA-Token")->value().c_str();
  else if (r->hasParam("token"))
    tok = r->getParam("token")->value().c_str();
  const std::string expect = apPassword();
  if (tok.size() != expect.size()) return false;
  unsigned d = 0;
  for (size_t i = 0; i < tok.size(); ++i) d |= static_cast<unsigned>(tok[i] ^ expect[i]);
  return d == 0;
}

bool machineAllowsOta() {
  const State s = static_cast<State>(gStateSnap.load());
  return s != State::Moving && s != State::Jogging && s != State::Homing;
}

const char kOtaPage[] PROGMEM = R"HTML(<!doctype html><html lang="ro"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Opritor - actualizare</title>
<style>body{font-family:system-ui;margin:2rem;max-width:32rem}input,button{font-size:1rem;margin:.4rem 0}</style>
<h2>Actualizare firmware</h2>
<form method="POST" action="/update" enctype="multipart/form-data" onsubmit="this.action='/update?type='+t.value+'&token='+encodeURIComponent(k.value)">
<label>Parola dispozitiv (eticheta)<br><input id="k" type="password" required></label><br>
<label>Tip<br><select id="t"><option value="fw">firmware.bin</option><option value="fs">littlefs.bin (aplicatie)</option></select></label><br>
<input type="file" name="update" required><br><button>Incarca</button></form>
<p>Opritorul este oprit (E-STOP software) pe durata actualizarii.</p></html>)HTML";

void setupWeb() {
  gWs.onEvent(onWsEvent);
  gServer.addHandler(&gWs);

  gServer.on("/update", HTTP_GET, [](AsyncWebServerRequest* r) { r->send(200, "text/html", kOtaPage); });
  gServer.on(
      "/update", HTTP_POST,
      [](AsyncWebServerRequest* r) {
        const bool ok = gOtaActive && !Update.hasError();
        gOtaActive = false;
        if (!ok) {
          r->send(Update.hasError() ? 500 : 403, "text/plain",
                  Update.hasError() ? Update.errorString() : "neautorizat sau masina in miscare");
          return;
        }
        r->send(200, "text/plain", "OK - repornire");
        gSafety.add("OTA reusit, repornire");
        gRestartAtMs = millis() + 800;
      },
      [](AsyncWebServerRequest* r, const String&, size_t index, uint8_t* data, size_t len, bool final) {
        if (index == 0) {
          gOtaActive = false;
          if (!otaAuthorized(r) || !machineAllowsOta()) return;
          const bool fs = r->hasParam("type") && r->getParam("type")->value() == "fs";
          gOtaRequestEstop = true;  // motorul se dezactiveaza pe durata scrierii
          gSafety.add(fs ? "OTA littlefs inceput" : "OTA firmware inceput");
          if (fs) LittleFS.end();
          if (!Update.begin(UPDATE_SIZE_UNKNOWN, fs ? U_SPIFFS : U_FLASH)) return;
          gOtaActive = true;
          Serial.printf("OTA %s inceput\n", fs ? "littlefs" : "firmware");
        }
        if (!gOtaActive) return;
        if (Update.write(data, len) != len) gOtaActive = false;
        if (final && !Update.end(true)) gOtaActive = false;
      });

  gServer.serveStatic("/assets/", LittleFS, "/assets/").setCacheControl("public, max-age=31536000, immutable");
  gServer.serveStatic("/", LittleFS, "/").setDefaultFile("index.html").setCacheControl("no-cache");
  gServer.onNotFound([](AsyncWebServerRequest* r) {
    // SPA: rutele aplicatiei se servesc din index.html
    if (r->method() == HTTP_GET && LittleFS.exists("/index.html")) {
      r->send(LittleFS, "/index.html", "text/html");
    } else if (r->method() == HTTP_GET) {
      r->send(200, "text/html",
              "<meta charset=utf-8><h3>Opritor Digital</h3><p>Aplicatia nu este incarcata in LittleFS "
              "(pio run -t uploadfs). WebSocket: /ws, actualizare: <a href=/update>/update</a></p>");
    } else {
      r->send(404, "text/plain", "negasit");
    }
  });
  DefaultHeaders::Instance().addHeader("Access-Control-Allow-Origin", "*");
  gServer.begin();
}

// ---------------------------------------------------------------- LED / semnalizare
void updateIndicators() {
  static uint32_t lastMs = 0;
  const uint32_t now = millis();
  if (now - lastMs < 40) return;
  lastMs = now;
  const State s = static_cast<State>(gStateSnap.load());
  const bool blink = (now / 250) % 2;
  const uint8_t pulse = static_cast<uint8_t>(40 + 40 * (1 + sinf(now / 160.0f)) / 2 * 5);  // 40..240
  uint8_t r = 0, g = 0, b = 0;
  const bool pending = gPendingSnap;
  switch (s) {
    case State::Boot: r = 60; b = 60; break;
    case State::NeedsHoming: r = 160; g = 110; break;  // galben
    case State::Homing: b = blink ? 200 : 30; break;
    case State::Idle:
      if (pending) {
        r = g = b = blink ? 200 : 0;  // alb clipit: asteapta CONFIRM
      } else {
        g = 160;
      }
      break;
    case State::Moving: b = pulse; break;
    case State::Jogging: g = pulse / 2; b = pulse; break;
    case State::EStop: r = 255; break;
    case State::Fault: r = blink ? 255 : 40; break;
  }
  gLed.set(0, r, g, b);
  gLed.set(1, r, g, b);
  // LED 3: retea (verde = client conectat, albastru = Wi-Fi atelier, mov = doar AP)
  if (gWs.count() > 0)
    gLed.set(2, 0, 120, 0);
  else if (WiFi.status() == WL_CONNECTED)
    gLed.set(2, 0, 0, 120);
  else
    gLed.set(2, 60, 0, 60);
  gLed.show();
  // LED-ul butonului CONFIRM clipeste cand exista o miscare in asteptare
  ledcWrite(pins::CONFIRM_LED, pending ? (blink ? 255 : 20) : (s == State::Idle ? 30 : 0));
}

void flushPersistence() {
  std::string cfg;
  float pos = NAN;
  bool net = false;
  xSemaphoreTake(gNvsMutex, portMAX_DELAY);
  if (gCfgSaveReq) {
    cfg.swap(gCfgToSave);
    gCfgSaveReq = false;
  }
  pos = gPosToSave;
  gPosToSave = NAN;
  net = gNetReconfigReq;
  gNetReconfigReq = false;
  xSemaphoreGive(gNvsMutex);
  if (!cfg.empty()) gPrefs.putString("cfg", cfg.c_str());
  if (!isnan(pos) && fabsf(pos - gPrefs.getFloat("pos", NAN)) > 0.005f) gPrefs.putFloat("pos", pos);
  gSvc.flushLicense();
  if (net) startWifi();
}

// DS18B20 optional pe TEMP_1WIRE, citire nebocanta la 10 s
void pollTemperature() {
  static uint32_t phaseMs = 0;
  static bool converting = false;
  static uint8_t fails = 0;
  const uint32_t now = millis();
  if (!converting) {
    if (now - phaseMs < 10000 && phaseMs != 0) return;
    phaseMs = now;
    if (!gOneWire.reset()) {
      if (++fails > 2) gTempC = NAN;
      return;
    }
    gOneWire.skip();
    gOneWire.write(0x44);  // Convert T
    converting = true;
    return;
  }
  if (now - phaseMs < 800) return;
  converting = false;
  if (!gOneWire.reset()) return;
  gOneWire.skip();
  gOneWire.write(0xBE);  // Read Scratchpad
  uint8_t d[9];
  for (auto& b : d) b = gOneWire.read();
  if (OneWire::crc8(d, 8) != d[8]) {
    if (++fails > 2) gTempC = NAN;
    return;
  }
  fails = 0;
  const int16_t raw = static_cast<int16_t>((d[1] << 8) | d[0]);
  gTempC = raw / 16.0f;
}

const char* resetReasonText(esp_reset_reason_t r) {
  switch (r) {
    case ESP_RST_POWERON: return "pornire alimentare";
    case ESP_RST_SW: return "repornire software";
    case ESP_RST_PANIC: return "PANIC (exceptie)";
    case ESP_RST_INT_WDT: return "WATCHDOG intreruperi";
    case ESP_RST_TASK_WDT: return "WATCHDOG task";
    case ESP_RST_WDT: return "WATCHDOG";
    case ESP_RST_BROWNOUT: return "BROWNOUT (subtensiune 3V3)";
    case ESP_RST_DEEPSLEEP: return "trezire";
    default: return "alt motiv";
  }
}

void setupWatchdog() {
  esp_task_wdt_config_t wcfg = {};
  wcfg.timeout_ms = kWdtTimeoutMs;
  wcfg.idle_core_mask = 0;
  wcfg.trigger_panic = true;
  if (esp_task_wdt_reconfigure(&wcfg) != ESP_OK) esp_task_wdt_init(&wcfg);
  esp_task_wdt_add(nullptr);  // loop task
}

// RS485: o linie JSON + '\n'. Directia (DE/RE pe RTS) o comanda UART-ul in modul
// RS485 half-duplex; scrierea nu blocheaza (buffer TX). Apelat doar din loop().
void rs485Send(const std::string& line) {
  Serial2.write(reinterpret_cast<const uint8_t*>(line.data()), line.size());
  Serial2.write('\n');
}

}  // namespace

// ====================================================================== setup / loop

void setup() {
  // driverul ramane dezactivat pana la sfarsitul initializarii
  pinMode(pins::EN, OUTPUT);
  digitalWrite(pins::EN, pins::EN_ACTIVE_HIGH ? LOW : HIGH);
  Serial.begin(115200);
  delay(50);

  gNvsMutex = xSemaphoreCreateMutex();
  gInQ = xQueueCreate(16, sizeof(InMsg*));
  gOutQ = xQueueCreate(48, sizeof(OutMsg*));

  gChipId = makeChipId();
  gApSsid = "Opritor-" + gChipId.substr(gChipId.size() - 4);
  Serial.printf("\nOpritor Digital fw %s hw %s  chipId %s\n", FW_VERSION, HW_VERSION, gChipId.c_str());
  if (License::isDevSecret()) Serial.println("ATENTIE: firmware construit cu secretul de licenta de DEZVOLTARE");

  gPrefs.begin("opritor", false);
  {
    std::string saved = gPrefs.getString("cfg", "").c_str();
    if (!saved.empty() && !gCfg.fromJsonString(saved)) Serial.println("config NVS invalida: valori implicite");
  }
  gSvc.begin();
  gSvc.rememberNet(gCfg);
  Serial.printf("Pro: %s\n", gSvc.isPro() ? "DA" : "nu");
  if (gCfg.useEncoder && !gSvc.isPro()) gCfg.useEncoder = false;

  if (!LittleFS.begin(true)) Serial.println("LittleFS indisponibil");
  gBootCount = gPrefs.getUInt("boots", 0) + 1;
  gPrefs.putUInt("boots", gBootCount);
  gSafety.begin();
  gSafety.add(std::string("boot fw ") + FW_VERSION + ", motiv: " + resetReasonText(esp_reset_reason()) +
              " -> needsHoming (fara reluare automata)");

  gHal.begin();
  gLed.begin();
  gBuzzer.begin();
  ledcAttach(pins::CONFIRM_LED, 1000, 8);
  if (!gStepper.begin(gCfg)) Serial.println("EROARE: generator de pasi indisponibil");
  Serial.printf("TMC2209: %s\n", gStepper.driverOk() ? "OK" : "NU RASPUNDE (verificati VM 24 V / UART)");
  if (!gHal.encoderOk()) Serial.println("PCNT encoder indisponibil");

  gCtl.setListener(&gListener);
  gHub.setSender([](uint32_t client, const std::string& s) { queueOut(client, s); });
  gProto.setBroadcast([](const std::string& s) { gHub.broadcast(s); });
  // autentificare: token = parola dispozitivului (eticheta; implicit derivata din chipId)
  gProto.setAuthToken(apPassword());
  Serial.printf("Parola dispozitiv (Wi-Fi AP, imperechere aplicatie, OTA): %s\n", apPassword().c_str());
  const float lastPos = gPrefs.getFloat("pos", 0.0f);
  gCtl.begin(lastPos);  // pozitie NETRUSTATA: needsHoming
  gStateSnap = static_cast<uint8_t>(gCtl.state());
  if (gHal.vinVolts() < 5.0f) Serial.println("ATENTIE: 24 V absent (alimentare doar USB?)");

  // RS485 half-duplex (UART2): DE/RE pe pinul RTS (GPIO13), comandat de hardware-ul UART
  // (UART_MODE_RS485_HALF_DUPLEX): RTS activ doar cat se transmite, fara comutare manuala.
  Serial2.setRxBufferSize(2048);
  Serial2.setTxBufferSize(4096);  // status 10 Hz + info: scriere fara blocare
  Serial2.begin(kRs485Baud, SERIAL_8N1, pins::RS485_RX, pins::RS485_TX);
  Serial2.setPins(pins::RS485_RX, pins::RS485_TX, -1, pins::RS485_DE);
  if (!Serial2.setMode(UART_MODE_RS485_HALF_DUPLEX)) Serial.println("RS485: mod half-duplex indisponibil");

  startWifi();
  setupWeb();
  setupWatchdog();
  gBuzzer.beep(1, 80);

  xTaskCreatePinnedToCore(motionTask, "motion", 8192, nullptr, 5, nullptr, 1);
}

void loop() {
  esp_task_wdt_reset();

  OutMsg* m = nullptr;
  for (int i = 0; i < 16 && xQueueReceive(gOutQ, &m, 0) == pdTRUE; ++i) {
    if (m->client == kRs485Client)
      rs485Send(m->text);
    else if (m->client != 0)
      gWs.text(m->client, m->text.c_str(), m->text.size());
    delete m;
  }

  static uint32_t lastCleanup = 0;
  if (millis() - lastCleanup > 1000) {
    lastCleanup = millis();
    gWs.cleanupClients(4);
  }

  flushPersistence();
  gSafety.flush();
  pollTemperature();
  updateIndicators();
  gBuzzer.loop();

  const uint32_t restartAt = gRestartAtMs;
  if (restartAt && static_cast<int32_t>(millis() - restartAt) > 0) {
    Serial.println("repornire dupa OTA");
    delay(100);
    ESP.restart();
  }
  delay(2);
}

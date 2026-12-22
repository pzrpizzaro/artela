// Opritor Digital HMI - interfata LVGL (800x480, peisaj).
//
// Apelare (un singur task LVGL):
//   ui::init(app, platform, settings);          // o data, dupa lv_init + display + touch
//   loop: lv_timer_handler(); ui::update();     // update() la ~30 ms
// Accesul la hmi::App: ui::update() si callback-urile de evenimente iau singure lacatul prin
// Platform::lock()/unlock() (pe placa: mutex comun cu task-ul RS485); randarea LVGL nu tine
// lacatul, ca task-ul RS485 sa nu rateze fereastra de 50 ms.
#pragma once
#include <string>

#include "App.h"

namespace ui {

struct Settings {
  int lang = 0;          // 0 = română, 1 = English
  int brightness = 100;  // 20..100 %
  std::string token;
};

class Platform {
 public:
  virtual ~Platform() = default;
  virtual void lock() {}
  virtual void unlock() {}
  virtual void saveSettings(const Settings& s) = 0;  // NVS pe placa
  virtual void applyBrightness(int pct) = 0;
  virtual const char* version() const { return "1.0.0"; }
};

enum class Screen : int { Exec = 0, Manual = 1, Projects = 2, Settings = 3 };

void init(hmi::App* app, Platform* platform, const Settings& s);
void update();
void show(Screen s);
Screen current();
const Settings& settings();

}  // namespace ui

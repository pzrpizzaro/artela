// Portarea LVGL 9 pe panoul RGB al placii Waveshare ESP32-S3-Touch-LCD-4.3.
// Adaptat dupa esp_lv_adapter_arduino.cpp din exemplul Waveshare/Espressif
// „10_lvgl_v9_demo” (Apache-2.0, (c) Espressif Systems). Modificari: mod DIRECT cu doua
// frame-buffere ale panoului (LVGL copiaza singur zonele modificate intre ele, deci nu se
// redeseneaza tot ecranul la fiecare schimbare), tick din millis(), un singur task LVGL.
#pragma once
#include <esp_display_panel.hpp>
#include <lvgl.h>

namespace port {

// Initializeaza LVGL, display-ul (frame-buffere din PSRAM ale panoului) si touch-ul GT911.
bool begin(esp_panel::board::Board* board);

// Lacatul LVGL (mutex recursiv): orice apel LVGL din alt task trebuie facut sub el.
bool lock(int timeoutMs = -1);
void unlock();

// Porneste task-ul LVGL; `everyLoop` ruleaza dupa lv_timer_handler(), sub lacatul LVGL.
void start(void (*everyLoop)(), int core, int priority, uint32_t stackBytes);

}  // namespace port

// Portarea LVGL 9 - vezi lvgl_port.h. Bazat pe esp_lv_adapter_arduino.cpp (Apache-2.0,
// Espressif Systems) din exemplul Waveshare 10_lvgl_v9_demo.
#include "lvgl_port.h"

#include <Arduino.h>
#include <climits>

#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

using namespace esp_panel::drivers;

namespace port {
namespace {

SemaphoreHandle_t gMux = nullptr;
TaskHandle_t gTask = nullptr;
LCD* gLcd = nullptr;
bool gDirect = false;
void (*gEveryLoop)() = nullptr;

uint32_t tickCb() { return millis(); }

// Panoul a terminat de afisat un cadru (VSYNC): deblocheaza task-ul LVGL care asteapta.
IRAM_ATTR bool refreshFinishCb(void* user) {
  BaseType_t yield = pdFALSE;
  xTaskNotifyFromISR(static_cast<TaskHandle_t>(user), ULONG_MAX, eNoAction, &yield);
  return yield == pdTRUE;
}

void flushCb(lv_display_t* disp, const lv_area_t* area, uint8_t* px) {
  if (gDirect) {
    // DIRECT: LVGL a desenat direct in frame-buffer-ul din spate; la ultima zona il afisam
    // si asteptam VSYNC, ca LVGL sa nu scrie in bufferul care inca se transmite.
    if (lv_display_flush_is_last(disp)) {
      gLcd->switchFrameBufferTo(px);
      ulTaskNotifyValueClear(nullptr, ULONG_MAX);
      ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(100));
    }
    lv_display_flush_ready(disp);
    return;
  }
  gLcd->drawBitmap(area->x1, area->y1, area->x2 - area->x1 + 1, area->y2 - area->y1 + 1, px);
  lv_display_flush_ready(disp);
}

void touchCb(lv_indev_t* indev, lv_indev_data_t* data) {
  Touch* t = static_cast<Touch*>(lv_indev_get_user_data(indev));
  TouchPoint p = {};
  if (t && t->readPoints(&p, 1, 0) > 0) {
    data->point.x = p.x;
    data->point.y = p.y;
    data->state = LV_INDEV_STATE_PRESSED;
  } else {
    data->state = LV_INDEV_STATE_RELEASED;
  }
}

void worker(void*) {
  for (;;) {
    uint32_t d = 5;
    if (lock(-1)) {
      d = lv_timer_handler();
      if (gEveryLoop) gEveryLoop();
      unlock();
    }
    if (d < 2) d = 2;
    if (d > 20) d = 20;
    vTaskDelay(pdMS_TO_TICKS(d));
  }
}

}  // namespace

bool lock(int timeoutMs) {
  if (!gMux) return false;
  return xSemaphoreTakeRecursive(gMux, timeoutMs < 0 ? portMAX_DELAY : pdMS_TO_TICKS(timeoutMs)) == pdTRUE;
}

void unlock() {
  if (gMux) xSemaphoreGiveRecursive(gMux);
}

bool begin(esp_panel::board::Board* board) {
  gMux = xSemaphoreCreateRecursiveMutex();
  if (!gMux) return false;
  gLcd = board->getLCD();
  if (!gLcd) return false;
  lv_init();
  lv_tick_set_cb(tickCb);

  const uint32_t w = gLcd->getFrameWidth(), h = gLcd->getFrameHeight();
  void* b1 = gLcd->getFrameBufferByIndex(0);
  void* b2 = gLcd->getFrameBufferByIndex(1);
  lv_display_t* disp = lv_display_create(w, h);
  if (!disp) return false;
  lv_display_set_color_format(disp, LV_COLOR_FORMAT_RGB565);
  lv_display_set_flush_cb(disp, flushCb);
  if (b1 && b2) {
    gDirect = true;
    lv_display_set_buffers(disp, b1, b2, w * h * 2, LV_DISPLAY_RENDER_MODE_DIRECT);
  } else {
    // rezerva: buffere partiale in RAM intern
    const uint32_t bytes = w * 40 * 2;
    void* p1 = heap_caps_malloc(bytes, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    void* p2 = heap_caps_malloc(bytes, MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT);
    if (!p1 || !p2) return false;
    lv_display_set_buffers(disp, p1, p2, bytes, LV_DISPLAY_RENDER_MODE_PARTIAL);
  }
  lv_display_set_default(disp);

  if (Touch* t = board->getTouch()) {
    lv_indev_t* in = lv_indev_create();
    lv_indev_set_type(in, LV_INDEV_TYPE_POINTER);
    lv_indev_set_read_cb(in, touchCb);
    lv_indev_set_user_data(in, t);
    lv_indev_set_display(in, disp);
  }
  return true;
}

void start(void (*everyLoop)(), int core, int priority, uint32_t stackBytes) {
  gEveryLoop = everyLoop;
  xTaskCreatePinnedToCore(worker, "lvgl", stackBytes, nullptr, priority, &gTask, core);
  if (gDirect) gLcd->attachRefreshFinishCallback(refreshFinishCb, gTask);
}

}  // namespace port

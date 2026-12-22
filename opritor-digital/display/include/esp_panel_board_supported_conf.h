// Selectia placii pentru biblioteca ESP32_Display_Panel (Espressif, Apache-2.0).
// Copiat din exemplul Waveshare 10_lvgl_v9_demo; placa: Waveshare ESP32-S3-Touch-LCD-4.3
// (ST7262 RGB 800x480, GT911, CH422G). Timpii panoului (PCLK 16 MHz, HPW/HBP/HFP 4/8/8,
// VPW/VBP/VFP 4/8/8, PCLK activ pe front negativ) sunt cei din configuratia placii din
// lib/ESP32_Display_Panel/src/board/supported/waveshare/BOARD_WAVESHARE_ESP32_S3_TOUCH_LCD_4_3.h
#pragma once

#define ESP_PANEL_BOARD_DEFAULT_USE_SUPPORTED (1)
#define BOARD_WAVESHARE_ESP32_S3_TOUCH_LCD_4_3

#define ESP_PANEL_BOARD_SUPPORTED_FILE_VERSION_MAJOR 1
#define ESP_PANEL_BOARD_SUPPORTED_FILE_VERSION_MINOR 0
#define ESP_PANEL_BOARD_SUPPORTED_FILE_VERSION_PATCH 0

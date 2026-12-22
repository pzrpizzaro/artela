/**
 * Opritor Digital HMI - configuratia LVGL 9.5 (comuna pentru placa si simulatorul PC).
 * Doar valorile schimbate fata de implicite; restul vine din lv_conf_internal.h.
 */
#ifndef LV_CONF_H
#define LV_CONF_H

/* RGB565 ca panoul ST7262 (16 biti) */
#define LV_COLOR_DEPTH 16

/* Memorie: malloc-ul C. Pe ESP32-S3 cu PSRAM (CONFIG_SPIRAM_USE_MALLOC) blocurile mari ajung in PSRAM. */
#define LV_USE_STDLIB_MALLOC LV_STDLIB_CLIB
#define LV_USE_STDLIB_STRING LV_STDLIB_CLIB
#define LV_USE_STDLIB_SPRINTF LV_STDLIB_CLIB

/* Fara OS in LVGL: tot UI-ul ruleaza intr-un singur task (accesul la hmi::App e protejat separat). */
#define LV_USE_OS LV_OS_NONE

#define LV_DEF_REFR_PERIOD 20
#define LV_DPI_DEF 160

#define LV_USE_FLOAT 1
#define LV_USE_LOG 0
#define LV_USE_ASSERT_NULL 1
#define LV_USE_ASSERT_MALLOC 1

/* Fonturi: Montserrat cu diacritice romanesti (generate, lib/ui/src/fonts, vezi tools/gen_fonts.sh) */
#define LV_FONT_MONTSERRAT_14 0
#define LV_FONT_CUSTOM_DECLARE                                                                       \
    LV_FONT_DECLARE(ui_font_16) LV_FONT_DECLARE(ui_font_20) LV_FONT_DECLARE(ui_font_24)              \
        LV_FONT_DECLARE(ui_font_30) LV_FONT_DECLARE(ui_font_48) LV_FONT_DECLARE(ui_font_108)
#define LV_FONT_DEFAULT &ui_font_20
#define LV_TXT_ENC LV_TXT_ENC_UTF8

/* Widget-uri nefolosite: compilare mai rapida, flash mai mic */
#define LV_USE_ANIMIMG 0
#define LV_USE_CALENDAR 0
#define LV_USE_CANVAS 0
#define LV_USE_CHART 0
#define LV_USE_IMAGEBUTTON 0
#define LV_USE_LED 0
#define LV_USE_MENU 0
#define LV_USE_SCALE 0
#define LV_USE_SPAN 0
#define LV_USE_SPINBOX 0
#define LV_USE_TABVIEW 0
#define LV_USE_TILEVIEW 0
#define LV_USE_WIN 0
#define LV_USE_LOTTIE 0
#define LV_USE_ARCLABEL 0
#define LV_USE_3DTEXTURE 0

#define LV_USE_THEME_DEFAULT 1
#define LV_THEME_DEFAULT_DARK 1
#define LV_THEME_DEFAULT_GROW 0
#define LV_THEME_DEFAULT_TRANSITION_TIME 60

#define LV_USE_SYSMON 0
#define LV_BUILD_EXAMPLES 0
#define LV_BUILD_DEMOS 0

#endif /* LV_CONF_H */

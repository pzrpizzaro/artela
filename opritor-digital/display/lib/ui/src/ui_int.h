// Opritor Digital HMI - interne UI: tema (aceleasi culori ca aplicatia, app/src/styles/app.css),
// fonturi, componente, starea comuna a ecranelor.
#pragma once
#include <lvgl.h>

#include <functional>
#include <string>

#include "App.h"
#include "ui.h"
#include "ui_text.h"

namespace ui {

// ---- culori (tema intunecata a aplicatiei)
namespace col {
constexpr uint32_t bg = 0x0b0e13, bg2 = 0x0f131a, surface = 0x151a23, surface2 = 0x1b222d, surface3 = 0x232c3a;
constexpr uint32_t border = 0x283242, border2 = 0x34404f;
constexpr uint32_t text = 0xe9eef5, text2 = 0xc3ccd8, muted = 0x8592a5;
constexpr uint32_t accent = 0xf5a524, accent2 = 0xffb84d, accentInk = 0x1b1204;
constexpr uint32_t ok = 0x22c55e, warn = 0xf59e0b, bad = 0xef4444, info = 0x38bdf8;
}  // namespace col
inline lv_color_t C(uint32_t hex) { return lv_color_hex(hex); }

// ---- fonturi (Montserrat SemiBold 16/20, Bold 24/30/48/108; cifre tabulare)
#define F16 (&ui_font_16)
#define F20 (&ui_font_20)
#define F24 (&ui_font_24)
#define F30 (&ui_font_30)
#define F48 (&ui_font_48)
#define F108 (&ui_font_108)

// ---- simboluri Font Awesome 5 suplimentare (incluse in ui_font_16..30)
#define SYM_HAND "\xEF\x89\x96"       /* F256 */
#define SYM_TARGET "\xEF\x81\x9B"     /* F05B crosshairs */
#define SYM_HISTORY "\xEF\x87\x9A"    /* F1DA */
#define SYM_INFO "\xEF\x81\x9A"       /* F05A */
#define SYM_KEY "\xEF\x82\x84"        /* F084 */
#define SYM_LINK "\xEF\x83\x81"       /* F0C1 */
#define SYM_UNLINK "\xEF\x84\xA7"     /* F127 */
#define SYM_LANG "\xEF\x86\xAB"       /* F1AB */
#define SYM_SUN "\xEF\x86\x85"        /* F185 */
#define SYM_THERMO "\xEF\x8B\x89"     /* F2C9 */
#define SYM_CHIP "\xEF\x8B\x9B"       /* F2DB */
#define SYM_RULER "\xEF\x95\x85"      /* F545 */
#define SYM_LIST_OL "\xEF\x83\x8B"    /* F0CB */
#define SYM_SLIDERS "\xEF\x87\x9E"    /* F1DE */
#define SYM_REDO "\xEF\x8B\xB1"       /* F2F1 sync */
#define SYM_ARROWS_H "\xEF\x8C\xB7"   /* F337 */

enum class Kind { Primary, Secondary, Danger, Success, Ghost, Warn };

// ---- componente
lv_obj_t* box(lv_obj_t* parent, int w, int h);                // container transparent, fara stil
lv_obj_t* card(lv_obj_t* parent, int w, int h, uint32_t bg = col::surface, uint32_t border = col::border);
lv_obj_t* label(lv_obj_t* parent, const lv_font_t* f, uint32_t color, const char* txt);
lv_obj_t* button(lv_obj_t* parent, const char* txt, const lv_font_t* f, Kind k, int w, int h);
lv_obj_t* btnLabel(lv_obj_t* btn);  // eticheta (primul copil)
void setBtnText(lv_obj_t* btn, const char* txt);
void setBtnKind(lv_obj_t* btn, Kind k);
void setEnabled(lv_obj_t* obj, bool on);
void setVisible(lv_obj_t* obj, bool on);
void setText(lv_obj_t* lbl, const std::string& s);  // doar daca s-a schimbat (fara redesenari inutile)
// Grup de butoane exclusive (segmentat), intoarce containerul; callback cu indexul.
lv_obj_t* segmented(lv_obj_t* parent, const char* const* items, int n, int sel, int w, int h,
                    std::function<void(int)> cb, int rows = 1);
void segmentedSelect(lv_obj_t* seg, int sel);
// Eticheta pe un singur rand: inaltimea fixata la un rand, ca modul „…” sa nu treaca pe 2 randuri.
inline void oneLine(lv_obj_t* l) {
  lv_obj_set_height(l, lv_font_get_line_height(lv_obj_get_style_text_font(l, LV_PART_MAIN)));
}

// Callback cu lacatul aplicatiei luat (toate evenimentele UI trec pe aici).
void onEvent(lv_obj_t* obj, lv_event_code_t code, std::function<void()> fn);

// ---- formatare
std::string num(double v, int decimals = 1);      // virgula in RO, zerouri finale eliminate
std::string numFixed(double v, int decimals = 1);  // cu zecimale fixe (pozitie live)
std::string fmt(const char* f, ...);

// ---- starea comuna
struct State {
  hmi::App* app = nullptr;
  Platform* plat = nullptr;
  Settings set;
  Screen cur = Screen::Exec;
  lv_obj_t* scr = nullptr;
  lv_obj_t* rail = nullptr;
  lv_obj_t* top = nullptr;
  lv_obj_t* body = nullptr;
  lv_obj_t* nav[4] = {};
  lv_obj_t* dim = nullptr;  // strat de atenuare (luminozitate)
  uint32_t lastVersion = 0xFFFFFFFF;
  bool force = true;
  std::string selProject;  // ecranul Proiecte
  int jogStep = 2;         // 0,1 / 1 / 10 / 100
};
extern State g;

// Lacat RAII pe hmi::App
struct Guard {
  Guard() {
    if (g.plat) g.plat->lock();
  }
  ~Guard() {
    if (g.plat) g.plat->unlock();
  }
};

// ---- ecrane (construire in g.body + actualizare)
void execBuild(lv_obj_t* body);
void execUpdate(bool force);
void manualBuild(lv_obj_t* body);
void manualUpdate(bool force);
void projectsBuild(lv_obj_t* body);
void projectsUpdate(bool force);
void settingsBuild(lv_obj_t* body);
void settingsUpdate(bool force);
void topBuild(lv_obj_t* top);
void topUpdate(bool force);
void rebuild();  // reconstruieste totul (ex.: schimbarea limbii)
void applyDim();

// ---- ferestre modale (ui_modals.cpp)
lv_obj_t* modalOpen(bool fullscreen = true, int w = 800, int h = 480);
void modalClose(lv_obj_t* m);
void modalCloseAll();
bool modalActive();
void modalRefresh();  // apelat din update()
// Tastatura numerica cu expresii (600-2*18); onOk(valoare mm). moveMode: buton „MUTĂ”.
void keypadOpen(const char* title, const std::string& initial, bool moveMode, bool checkRange,
                std::function<bool(double)> onOk);
// Tastatura text cu diacritice; onOk(text).
void keyboardOpen(const char* title, const std::string& initial, std::function<void(const std::string&)> onOk,
                  bool password = false);
void confirmOpen(const std::string& question, const char* yes, std::function<void()> onYes);
void listOpen(const char* title, std::function<void(lv_obj_t* list)> fill);
void partEditorOpen(const std::string& projectId, const std::string& partId);  // partId gol = piesa noua
void stepsListOpen();
void safetyLogOpen();

// Texte comune
const char* stateText(hmi::DevState s);
const char* blockText(hmi::Block b, std::string& tmp);

}  // namespace ui

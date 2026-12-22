// Opritor Digital HMI - componente, bara laterala, bara de sus, actualizare.
#include <cstdarg>
#include <cstdio>

#include "ui_int.h"

namespace ui {

State g;

// ------------------------------------------------------------------ componente
lv_obj_t* box(lv_obj_t* parent, int w, int h) {
  lv_obj_t* o = lv_obj_create(parent);
  lv_obj_remove_style_all(o);
  lv_obj_set_size(o, w, h);
  lv_obj_remove_flag(o, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_remove_flag(o, LV_OBJ_FLAG_CLICKABLE);
  return o;
}

lv_obj_t* card(lv_obj_t* parent, int w, int h, uint32_t bg, uint32_t border) {
  lv_obj_t* o = box(parent, w, h);
  lv_obj_set_style_bg_color(o, C(bg), 0);
  lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
  lv_obj_set_style_border_color(o, C(border), 0);
  lv_obj_set_style_border_width(o, 1, 0);
  lv_obj_set_style_radius(o, 16, 0);
  lv_obj_set_style_pad_all(o, 12, 0);
  return o;
}

lv_obj_t* label(lv_obj_t* parent, const lv_font_t* f, uint32_t color, const char* txt) {
  lv_obj_t* l = lv_label_create(parent);
  lv_obj_set_style_text_font(l, f, 0);
  lv_obj_set_style_text_color(l, C(color), 0);
  lv_label_set_text(l, txt ? txt : "");
  return l;
}

namespace {
struct KindStyle {
  uint32_t bg, bgPressed, border, text;
  lv_opa_t bgOpa;
};
KindStyle kindStyle(Kind k) {
  switch (k) {
    case Kind::Primary: return {col::accent, col::accent2, col::accent, col::accentInk, LV_OPA_COVER};
    case Kind::Danger: return {col::bad, 0xf87171, col::bad, 0xffffff, LV_OPA_COVER};
    case Kind::Success: return {col::ok, 0x4ade80, col::ok, 0x04210f, LV_OPA_COVER};
    case Kind::Ghost: return {col::bg2, col::surface3, col::border, col::text2, LV_OPA_COVER};
    case Kind::Warn: return {0x3a2c12, 0x4a3814, col::accent, col::accent2, LV_OPA_COVER};
    case Kind::Secondary:
    default: return {col::surface2, col::surface3, col::border2, col::text, LV_OPA_COVER};
  }
}
}  // namespace

void setBtnKind(lv_obj_t* b, Kind k) {
  const KindStyle s = kindStyle(k);
  lv_obj_set_style_bg_color(b, C(s.bg), 0);
  lv_obj_set_style_bg_opa(b, s.bgOpa, 0);
  lv_obj_set_style_bg_color(b, C(s.bgPressed), LV_STATE_PRESSED);
  lv_obj_set_style_border_color(b, C(s.border), 0);
  lv_obj_set_style_text_color(b, C(s.text), 0);
  const uint32_t n = lv_obj_get_child_count(b);
  for (uint32_t i = 0; i < n; ++i) lv_obj_set_style_text_color(lv_obj_get_child(b, i), C(s.text), 0);
}

lv_obj_t* button(lv_obj_t* parent, const char* txt, const lv_font_t* f, Kind k, int w, int h) {
  lv_obj_t* b = lv_button_create(parent);
  lv_obj_remove_style_all(b);
  lv_obj_set_size(b, w, h);
  lv_obj_set_style_radius(b, 14, 0);
  lv_obj_set_style_border_width(b, 1, 0);
  lv_obj_set_style_pad_hor(b, 10, 0);
  lv_obj_set_style_pad_ver(b, 4, 0);
  lv_obj_set_style_opa(b, LV_OPA_40, LV_STATE_DISABLED);
  lv_obj_set_style_transform_width(b, -2, LV_STATE_PRESSED);
  lv_obj_set_style_transform_height(b, -2, LV_STATE_PRESSED);
  lv_obj_remove_flag(b, LV_OBJ_FLAG_SCROLL_ON_FOCUS);
  lv_obj_t* l = label(b, f, col::text, txt);
  lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_center(l);
  setBtnKind(b, k);
  return b;
}

lv_obj_t* btnLabel(lv_obj_t* btn) { return lv_obj_get_child(btn, 0); }

void setText(lv_obj_t* lbl, const std::string& s) {
  if (!lbl) return;
  const char* cur = lv_label_get_text(lbl);
  if (cur && s == cur) return;
  lv_label_set_text(lbl, s.c_str());
}

void setBtnText(lv_obj_t* btn, const char* txt) { setText(btnLabel(btn), txt); }

void setEnabled(lv_obj_t* o, bool on) {
  if (on == !lv_obj_has_state(o, LV_STATE_DISABLED)) return;
  if (on)
    lv_obj_remove_state(o, LV_STATE_DISABLED);
  else
    lv_obj_add_state(o, LV_STATE_DISABLED);
}

void setVisible(lv_obj_t* o, bool on) {
  if (on == !lv_obj_has_flag(o, LV_OBJ_FLAG_HIDDEN)) return;
  if (on)
    lv_obj_remove_flag(o, LV_OBJ_FLAG_HIDDEN);
  else
    lv_obj_add_flag(o, LV_OBJ_FLAG_HIDDEN);
}

namespace {
struct Cb {
  std::function<void()> fn;
};
void evCb(lv_event_t* e) {
  Cb* c = static_cast<Cb*>(lv_event_get_user_data(e));
  // copie: callback-ul poate sterge obiectul (si Cb-ul) in timp ce ruleaza
  std::function<void()> fn = c->fn;
  {
    Guard gd;
    fn();
  }
  g.force = true;
}
void delCb(lv_event_t* e) { delete static_cast<Cb*>(lv_event_get_user_data(e)); }
}  // namespace

void onEvent(lv_obj_t* obj, lv_event_code_t code, std::function<void()> fn) {
  Cb* c = new Cb{std::move(fn)};
  lv_obj_add_event_cb(obj, evCb, code, c);
  lv_obj_add_event_cb(obj, delCb, LV_EVENT_DELETE, c);
}

lv_obj_t* segmented(lv_obj_t* parent, const char* const* items, int n, int sel, int w, int h,
                    std::function<void(int)> cb, int rows) {
  lv_obj_t* seg = box(parent, w, h);
  lv_obj_set_style_bg_color(seg, C(col::bg2), 0);
  lv_obj_set_style_bg_opa(seg, LV_OPA_COVER, 0);
  lv_obj_set_style_radius(seg, 14, 0);
  lv_obj_set_style_border_color(seg, C(col::border), 0);
  lv_obj_set_style_border_width(seg, 1, 0);
  lv_obj_set_style_pad_all(seg, 4, 0);
  lv_obj_set_style_pad_column(seg, 4, 0);
  lv_obj_set_style_pad_row(seg, 4, 0);
  lv_obj_set_flex_flow(seg, LV_FLEX_FLOW_ROW_WRAP);
  if (rows < 1) rows = 1;
  const int cols = (n + rows - 1) / rows;
  const int bw = (w - 8 - 2 - (cols - 1) * 4) / cols;
  const int bh = (h - 10 - (rows - 1) * 4) / rows;
  for (int i = 0; i < n; ++i) {
    lv_obj_t* b = button(seg, items[i], F20, Kind::Ghost, bw, bh);
    lv_obj_set_ext_click_area(b, 5);  // zona de atingere >= 64 px
    lv_obj_set_style_border_width(b, 0, 0);
    lv_obj_set_style_radius(b, 10, 0);
    onEvent(b, LV_EVENT_CLICKED, [seg, i, cb]() {
      segmentedSelect(seg, i);
      if (cb) cb(i);
    });
  }
  segmentedSelect(seg, sel);
  return seg;
}

void segmentedSelect(lv_obj_t* seg, int sel) {
  const uint32_t n = lv_obj_get_child_count(seg);
  for (uint32_t i = 0; i < n; ++i) {
    lv_obj_t* b = lv_obj_get_child(seg, i);
    setBtnKind(b, static_cast<int>(i) == sel ? Kind::Primary : Kind::Ghost);
    lv_obj_set_style_bg_color(b, C(static_cast<int>(i) == sel ? col::accent : col::bg2), 0);
  }
}

// ------------------------------------------------------------------ formatare
std::string num(double v, int decimals) { return hmi::formatNumber(v, decimals, ro()); }
std::string numFixed(double v, int decimals) { return hmi::formatNumber(v, decimals, ro(), false); }

std::string fmt(const char* f, ...) {
  char buf[256];
  va_list ap;
  va_start(ap, f);
  vsnprintf(buf, sizeof buf, f, ap);
  va_end(ap);
  return buf;
}

const char* stateText(hmi::DevState s) {
  using hmi::DevState;
  switch (s) {
    case DevState::Boot: return tr(T_ST_BOOT);
    case DevState::NeedsHoming: return tr(T_ST_NEEDS_HOMING);
    case DevState::Homing: return tr(T_ST_HOMING);
    case DevState::Idle: return tr(T_ST_IDLE);
    case DevState::Moving: return tr(T_ST_MOVING);
    case DevState::Jogging: return tr(T_ST_JOGGING);
    case DevState::EStop: return tr(T_ST_ESTOP);
    case DevState::Fault: return tr(T_ST_FAULT);
    default: return tr(T_LINK_CONNECTING);
  }
}

const char* blockText(hmi::Block b, std::string& tmp) {
  using hmi::Block;
  switch (b) {
    case Block::NoLink: return tr(T_BL_NOLINK);
    case Block::NotHomed: return tr(T_BL_NOTHOMED);
    case Block::Busy: return tr(T_BL_BUSY);
    case Block::EStop: return tr(T_BL_ESTOP);
    case Block::Fault:
      tmp = fmt(tr(T_BL_FAULT), g.app->status().msg.empty() ? "?" : g.app->status().msg.c_str());
      return tmp.c_str();
    case Block::OutOfRange:
      tmp = fmt(tr(T_BL_RANGE), num(g.app->cfg().minPos).c_str(), num(g.app->cfg().maxPos).c_str());
      return tmp.c_str();
    default: return "";
  }
}

// ------------------------------------------------------------------ bara laterala
namespace {
const char* kNavIcon[4] = {LV_SYMBOL_PLAY, SYM_ARROWS_H, LV_SYMBOL_DIRECTORY, LV_SYMBOL_SETTINGS};
const T kNavText[4] = {T_NAV_EXEC, T_NAV_MANUAL, T_NAV_PROJECTS, T_NAV_SETTINGS};

void railBuild() {
  lv_obj_t* r = g.rail;
  lv_obj_set_style_bg_color(r, C(col::bg2), 0);
  lv_obj_set_style_bg_opa(r, LV_OPA_COVER, 0);
  lv_obj_set_style_border_side(r, LV_BORDER_SIDE_RIGHT, 0);
  lv_obj_set_style_border_color(r, C(col::border), 0);
  lv_obj_set_style_border_width(r, 1, 0);
  lv_obj_set_flex_flow(r, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_flex_align(r, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_top(r, 10, 0);
  lv_obj_set_style_pad_row(r, 8, 0);

  lv_obj_t* logo = box(r, 52, 52);
  lv_obj_set_style_bg_color(logo, C(col::accent), 0);
  lv_obj_set_style_bg_opa(logo, LV_OPA_COVER, 0);
  lv_obj_set_style_radius(logo, 14, 0);
  lv_obj_t* li = label(logo, F24, col::accentInk, SYM_RULER);
  lv_obj_center(li);
  lv_obj_set_style_margin_bottom(logo, 6, 0);

  for (int i = 0; i < 4; ++i) {
    lv_obj_t* b = lv_button_create(r);
    lv_obj_remove_style_all(b);
    lv_obj_set_size(b, 84, 88);
    lv_obj_set_style_radius(b, 14, 0);
    lv_obj_set_style_bg_opa(b, LV_OPA_COVER, 0);
    lv_obj_set_flex_flow(b, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(b, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_row(b, 6, 0);
    lv_obj_set_style_pad_hor(b, 2, 0);
    label(b, F24, col::muted, kNavIcon[i]);
    label(b, F16, col::muted, tr(kNavText[i]));
    g.nav[i] = b;
    onEvent(b, LV_EVENT_CLICKED, [i]() { show(static_cast<Screen>(i)); });
  }
}

void railUpdate() {
  for (int i = 0; i < 4; ++i) {
    const bool on = static_cast<int>(g.cur) == i;
    lv_obj_t* b = g.nav[i];
    lv_obj_set_style_bg_color(b, C(on ? col::accent : col::bg2), 0);
    lv_obj_set_style_bg_color(b, C(on ? col::accent2 : col::surface2), LV_STATE_PRESSED);
    for (uint32_t k = 0; k < 2; ++k)
      lv_obj_set_style_text_color(lv_obj_get_child(b, k), C(on ? col::accentInk : col::muted), 0);
  }
}

void buildBody() {
  lv_obj_clean(g.body);
  switch (g.cur) {
    case Screen::Exec: execBuild(g.body); break;
    case Screen::Manual: manualBuild(g.body); break;
    case Screen::Projects: projectsBuild(g.body); break;
    case Screen::Settings: settingsBuild(g.body); break;
  }
  railUpdate();
  g.force = true;
}

void asyncShow(void*) {
  Guard gd;
  buildBody();
  lv_obj_clean(g.top);
  topBuild(g.top);
}

void asyncRebuild(void*) {
  Guard gd;
  modalCloseAll();
  lv_obj_clean(g.rail);
  railBuild();
  lv_obj_clean(g.top);
  topBuild(g.top);
  buildBody();
}
}  // namespace

void show(Screen s) {
  g.cur = s;
  lv_async_call(asyncShow, nullptr);
}

Screen current() { return g.cur; }
const Settings& settings() { return g.set; }

void rebuild() {
  setLang(g.set.lang == 1 ? Lang::EN : Lang::RO);
  lv_async_call(asyncRebuild, nullptr);
}

void applyDim() {
  const int pct = g.set.brightness < 20 ? 20 : (g.set.brightness > 100 ? 100 : g.set.brightness);
  // Iluminarea panoului e doar pornit/oprit (CH422G EXIO2): atenuare software prin strat negru
  // transparent la atingere, peste tot ecranul.
  lv_obj_set_style_bg_opa(g.dim, static_cast<lv_opa_t>((100 - pct) * 2), 0);
  setVisible(g.dim, pct < 100);
  if (g.plat) g.plat->applyBrightness(pct);
}

void init(hmi::App* app, Platform* platform, const Settings& s) {
  g.app = app;
  g.plat = platform;
  g.set = s;
  setLang(s.lang == 1 ? Lang::EN : Lang::RO);
  g.scr = lv_screen_active();
  lv_obj_remove_style_all(g.scr);
  lv_obj_set_style_bg_color(g.scr, C(col::bg), 0);
  lv_obj_set_style_bg_opa(g.scr, LV_OPA_COVER, 0);
  lv_obj_set_style_text_font(g.scr, F20, 0);
  lv_obj_set_style_text_color(g.scr, C(col::text), 0);
  lv_obj_remove_flag(g.scr, LV_OBJ_FLAG_SCROLLABLE);

  g.rail = box(g.scr, 88, 480);
  g.top = box(g.scr, 712, 72);
  lv_obj_set_pos(g.top, 88, 0);
  g.body = box(g.scr, 712, 408);
  lv_obj_set_pos(g.body, 88, 72);

  g.dim = box(lv_layer_top(), 800, 480);
  lv_obj_set_style_bg_color(g.dim, C(0x000000), 0);
  lv_obj_add_flag(g.dim, LV_OBJ_FLAG_HIDDEN);

  Guard gd;
  railBuild();
  topBuild(g.top);
  buildBody();
  applyDim();
}

void update() {
  Guard gd;
  const uint32_t v = g.app->version() ^ (g.app->link().stats().rxStatus << 1);
  if (!g.force && v == g.lastVersion) return;
  const bool force = g.force;
  g.force = false;
  g.lastVersion = v;
  topUpdate(force);
  switch (g.cur) {
    case Screen::Exec: execUpdate(force); break;
    case Screen::Manual: manualUpdate(force); break;
    case Screen::Projects: projectsUpdate(force); break;
    case Screen::Settings: settingsUpdate(force); break;
  }
  modalRefresh();
}

// ------------------------------------------------------------------ bara de sus
namespace {
struct Top {
  lv_obj_t* title = nullptr;
  lv_obj_t* sub = nullptr;
  lv_obj_t* bar = nullptr;
  lv_obj_t* pos = nullptr;
  lv_obj_t* pill = nullptr;
  lv_obj_t* dot = nullptr;
  lv_obj_t* pillText = nullptr;
  lv_obj_t* stop = nullptr;
} t;
}  // namespace

void topBuild(lv_obj_t* top) {
  t = Top{};
  lv_obj_set_style_border_side(top, LV_BORDER_SIDE_BOTTOM, 0);
  lv_obj_set_style_border_color(top, C(col::border), 0);
  lv_obj_set_style_border_width(top, 1, 0);
  lv_obj_set_style_pad_hor(top, 14, 0);
  lv_obj_set_flex_flow(top, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(top, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_column(top, 10, 0);

  lv_obj_t* left = box(top, 10, 60);
  lv_obj_set_flex_grow(left, 1);
  lv_obj_set_flex_flow(left, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_flex_align(left, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_START);
  lv_obj_set_style_pad_row(left, 4, 0);
  t.title = label(left, F24, col::text, "");
  lv_label_set_long_mode(t.title, LV_LABEL_LONG_MODE_DOTS);
  oneLine(t.title);
  lv_obj_set_width(t.title, LV_PCT(100));
  lv_obj_t* row = box(left, LV_PCT(100), 18);
  lv_obj_set_flex_flow(row, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(row, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_column(row, 8, 0);
  t.bar = lv_bar_create(row);
  lv_obj_set_size(t.bar, 120, 6);
  lv_obj_set_style_bg_color(t.bar, C(col::surface3), 0);
  lv_obj_set_style_bg_color(t.bar, C(col::accent), LV_PART_INDICATOR);
  lv_obj_set_style_radius(t.bar, 3, 0);
  lv_obj_set_style_radius(t.bar, 3, LV_PART_INDICATOR);
  t.sub = label(row, F16, col::muted, "");

  t.pos = label(top, F24, col::text, "");
  lv_obj_set_style_text_align(t.pos, LV_TEXT_ALIGN_RIGHT, 0);

  t.pill = box(top, LV_SIZE_CONTENT, 40);
  lv_obj_set_style_bg_color(t.pill, C(col::surface), 0);
  lv_obj_set_style_bg_opa(t.pill, LV_OPA_COVER, 0);
  lv_obj_set_style_radius(t.pill, 20, 0);
  lv_obj_set_style_border_color(t.pill, C(col::border2), 0);
  lv_obj_set_style_border_width(t.pill, 1, 0);
  lv_obj_set_style_pad_hor(t.pill, 12, 0);
  lv_obj_set_flex_flow(t.pill, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(t.pill, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_column(t.pill, 8, 0);
  t.dot = box(t.pill, 12, 12);
  lv_obj_set_style_radius(t.dot, 6, 0);
  lv_obj_set_style_bg_opa(t.dot, LV_OPA_COVER, 0);
  t.pillText = label(t.pill, F16, col::text2, "");

  t.stop = button(top, LV_SYMBOL_STOP "  STOP", F24, Kind::Danger, 136, 60);
  lv_obj_set_style_shadow_color(t.stop, C(col::bad), 0);
  lv_obj_set_style_shadow_opa(t.stop, LV_OPA_30, 0);
  lv_obj_set_style_shadow_width(t.stop, 18, 0);
  // la APASARE (nu la eliberare): oprirea pleaca imediat
  onEvent(t.stop, LV_EVENT_PRESSED, []() { g.app->stop(); });
}

void topUpdate(bool) {
  hmi::App& a = *g.app;
  // titlu: proiectul in lucru pe Debitare, altfel numele ecranului
  const hmi::Project* p = a.execProject();
  const bool showProj = g.cur == Screen::Exec && p;
  if (showProj) {
    setText(t.title, p->name);
    const int tot = p->pieces(), done = p->piecesDone();
    lv_bar_set_value(t.bar, tot ? done * 100 / tot : 0, LV_ANIM_OFF);
    setText(t.sub, fmt("%d/%d %s", done, tot, tr(T_PCS)));
  } else {
    static const T titles[4] = {T_NAV_EXEC, T_NAV_MANUAL, T_PROJECTS, T_SETTINGS};
    setText(t.title, tr(titles[static_cast<int>(g.cur)]));
    setText(t.sub, "");
  }
  setVisible(lv_obj_get_parent(t.bar), showProj);

  // pozitie
  if (a.online() && a.haveStatus())
    setText(t.pos, (a.homed() ? numFixed(a.status().pos, 1) : std::string("—")) + " mm");
  else
    setText(t.pos, "");

  // pastila de stare
  uint32_t dotc = col::muted;
  const char* txt = tr(T_LINK_OFFLINE);
  switch (a.linkState()) {
    case hmi::LinkState::Online:
      if (a.haveStatus()) {
        const hmi::DevState s = a.status().state;
        txt = stateText(s);
        dotc = s == hmi::DevState::Idle ? col::ok
               : (s == hmi::DevState::EStop || s == hmi::DevState::Fault) ? col::bad
               : (s == hmi::DevState::Moving || s == hmi::DevState::Jogging || s == hmi::DevState::Homing) ? col::info
                                                                                                          : col::warn;
      } else {
        txt = tr(T_LINK_CONNECTING);
        dotc = col::warn;
      }
      break;
    case hmi::LinkState::Connecting: txt = tr(T_LINK_CONNECTING); dotc = col::warn; break;
    case hmi::LinkState::AuthFailed: txt = tr(T_LINK_AUTH); dotc = col::bad; break;
    case hmi::LinkState::Lost: txt = tr(T_LINK_LOST); dotc = col::bad; break;
    default: break;
  }
  setText(t.pillText, txt);
  lv_obj_set_style_bg_color(t.dot, C(dotc), 0);
  setEnabled(t.stop, a.online());
}

}  // namespace ui

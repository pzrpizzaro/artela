// Opritor Digital HMI - ecranul Setări: token, diagnoza legaturii, limba, luminozitate,
// jurnalul de siguranta (getLog), despre.
#include "ui_int.h"

namespace ui {

namespace {
struct Sett {
  lv_obj_t* token = nullptr;
  lv_obj_t* rows[7] = {};
  lv_obj_t* stateDot = nullptr;
  lv_obj_t* bLog = nullptr;
} st;

const T kRowNames[7] = {T_STATE, T_FIRMWARE, T_SUPPLY, T_TEMP, T_LINES, T_RETRIES, T_LOSSES};

lv_obj_t* sectionTitle(lv_obj_t* parent, const char* icon, T text) {
  return label(parent, F20, col::text, fmt("%s  %s", icon, tr(text)).c_str());
}
}  // namespace

void settingsBuild(lv_obj_t* body) {
  st = Sett{};
  lv_obj_t* root = box(body, 712, 408);
  lv_obj_set_style_pad_hor(root, 12, 0);
  lv_obj_set_style_pad_ver(root, 8, 0);

  // ---------- legatura
  lv_obj_t* left = card(root, 350, 392);
  lv_obj_set_flex_flow(left, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(left, 6, 0);
  sectionTitle(left, SYM_LINK, T_LINK);
  lv_obj_t* trow = card(left, 324, 76, col::bg2);
  lv_obj_set_style_pad_all(trow, 6, 0);
  lv_obj_set_style_pad_left(trow, 12, 0);
  lv_obj_t* tl = label(trow, F16, col::muted, fmt("%s  %s", SYM_KEY, tr(T_TOKEN)).c_str());
  lv_obj_align(tl, LV_ALIGN_TOP_LEFT, 0, 6);
  st.token = label(trow, F20, col::text, "");
  lv_obj_align(st.token, LV_ALIGN_BOTTOM_LEFT, 0, -6);
  lv_obj_t* bTok = button(trow, tr(T_CHANGE), F20, Kind::Secondary, 120, 64);
  lv_obj_align(bTok, LV_ALIGN_RIGHT_MID, 0, 0);
  onEvent(bTok, LV_EVENT_CLICKED, []() {
    keyboardOpen(tr(T_TOKEN_TITLE), g.set.token, [](const std::string& tok) {
      g.set.token = tok;
      if (g.plat) g.plat->saveSettings(g.set);
      g.app->setToken(tok);
    }, true);
  });
  for (int i = 0; i < 7; ++i) {
    lv_obj_t* r = box(left, 324, 30);
    lv_obj_t* k = label(r, F16, col::muted, tr(kRowNames[i]));
    lv_obj_align(k, LV_ALIGN_LEFT_MID, 0, 0);
    st.rows[i] = label(r, F16, col::text, "");
    lv_obj_align(st.rows[i], LV_ALIGN_RIGHT_MID, 0, 0);
    lv_obj_set_style_border_side(r, LV_BORDER_SIDE_BOTTOM, 0);
    lv_obj_set_style_border_color(r, C(col::border), 0);
    lv_obj_set_style_border_width(r, 1, 0);
  }
  st.stateDot = box(lv_obj_get_parent(st.rows[0]), 10, 10);
  lv_obj_set_style_radius(st.stateDot, 5, 0);
  lv_obj_set_style_bg_opa(st.stateDot, LV_OPA_COVER, 0);

  // ---------- preferinte
  lv_obj_t* right = card(root, 326, 392);
  lv_obj_set_pos(right, 362, 0);
  lv_obj_set_flex_flow(right, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(right, 8, 0);
  sectionTitle(right, SYM_LANG, T_LANGUAGE);
  static const char* const langs[2] = {"Română", "English"};
  segmented(right, langs, 2, g.set.lang, 300, 64, [](int i) {
    if (i == g.set.lang) return;
    g.set.lang = i;
    if (g.plat) g.plat->saveSettings(g.set);
    rebuild();
  });
  sectionTitle(right, SYM_SUN, T_BRIGHTNESS);
  static const char* const bright[4] = {"25%", "50%", "75%", "100%"};
  const int bsel = g.set.brightness <= 25 ? 0 : g.set.brightness <= 50 ? 1 : g.set.brightness <= 75 ? 2 : 3;
  segmented(right, bright, 4, bsel, 300, 64, [](int i) {
    g.set.brightness = (i + 1) * 25;
    if (g.plat) g.plat->saveSettings(g.set);
    applyDim();
  });
  st.bLog = button(right, fmt("%s  %s", SYM_HISTORY, tr(T_SAFETY_LOG)).c_str(), F20, Kind::Secondary, 300, 64);
  onEvent(st.bLog, LV_EVENT_CLICKED, []() {
    g.app->requestLog();
    safetyLogOpen();
  });
  lv_obj_t* about = label(right, F16, col::muted,
                          fmt(tr(T_ABOUT_TEXT), g.plat ? g.plat->version() : "1.0.0").c_str());
  lv_label_set_long_mode(about, LV_LABEL_LONG_MODE_WRAP);
  lv_obj_set_width(about, 300);
}

void settingsUpdate(bool) {
  hmi::App& a = *g.app;
  const std::string& tok = g.set.token;
  setText(st.token, tok.empty() ? std::string(tr(T_TOKEN_NOT_SET)) : std::string(tok.size() < 12 ? tok.size() : 12, '*'));
  lv_obj_set_style_text_color(st.token, C(tok.empty() ? col::warn : col::text), 0);

  const char* state = tr(T_LINK_OFFLINE);
  uint32_t dot = col::muted;
  switch (a.linkState()) {
    case hmi::LinkState::Online: state = a.haveStatus() ? stateText(a.status().state) : tr(T_LINK_CONNECTING); dot = col::ok; break;
    case hmi::LinkState::Connecting: state = tr(T_LINK_CONNECTING); dot = col::warn; break;
    case hmi::LinkState::AuthFailed: state = tr(T_LINK_AUTH); dot = col::bad; break;
    case hmi::LinkState::Lost: state = tr(T_LINK_LOST); dot = col::bad; break;
    default: break;
  }
  setText(st.rows[0], state);
  lv_obj_set_style_bg_color(st.stateDot, C(dot), 0);
  lv_obj_align_to(st.stateDot, st.rows[0], LV_ALIGN_OUT_LEFT_MID, -8, 0);
  const hmi::Info& in = a.info();
  setText(st.rows[1], in.valid ? fmt("fw %s · hw %s", in.fw.c_str(), in.hw.c_str()) : std::string("—"));
  const bool live = a.online() && a.haveStatus();
  setText(st.rows[2], live && a.status().hasVin ? num(a.status().vin, 1) + " V" : std::string("—"));
  setText(st.rows[3], live && a.status().hasTemp ? num(a.status().temp, 1) + " °C" : std::string("—"));
  const hmi::LinkStats& s = a.link().stats();
  setText(st.rows[4], fmt("%u / %u", static_cast<unsigned>(s.rxLines), static_cast<unsigned>(s.txLines)));
  setText(st.rows[5], fmt("%u / %u", static_cast<unsigned>(s.retries), static_cast<unsigned>(s.timeouts)));
  setText(st.rows[6], fmt("%u", static_cast<unsigned>(s.lostCount)));
  setEnabled(st.bLog, a.online());
}

}  // namespace ui

// Opritor Digital HMI - ecranul Manual: pozitie, „Mergi la cotă” (tastatura cu expresii),
// referentiere, jog cu pas (0,1 / 1 / 10 / 100) si jog tinut apasat (jogStart / jogStop).
#include "ui_int.h"

namespace ui {

namespace {
using hmi::Phase;

struct Manual {
  lv_obj_t* val = nullptr;
  lv_obj_t* badge = nullptr;
  lv_obj_t* badgeText = nullptr;
  lv_obj_t* bGoto = nullptr;
  lv_obj_t* bConfirm = nullptr;
  lv_obj_t* bCancel = nullptr;
  lv_obj_t* bHome = nullptr;
  lv_obj_t* bStop = nullptr;
  lv_obj_t* hint = nullptr;
  lv_obj_t* bReset = nullptr;
  lv_obj_t* jogMinus = nullptr;
  lv_obj_t* jogPlus = nullptr;
  lv_obj_t* holdMinus = nullptr;
  lv_obj_t* holdPlus = nullptr;
} m;

const double kSteps[4] = {0.1, 1, 10, 100};
const char* const kStepText[2][4] = {{"0,1", "1", "10", "100"}, {"0.1", "1", "10", "100"}};

void holdBtnStyle(lv_obj_t* b) {
  lv_obj_set_style_border_width(b, 2, 0);
  lv_obj_set_style_bg_color(b, C(col::bg2), 0);
  lv_obj_set_style_border_color(b, C(col::border2), 0);
  lv_obj_set_style_border_color(b, C(col::accent), LV_STATE_PRESSED);
  lv_obj_set_style_bg_color(b, C(0x3a2c12), LV_STATE_PRESSED);
}

lv_obj_t* holdBtn(lv_obj_t* parent, int dir, int w, int h) {
  const char* icon = dir < 0 ? LV_SYMBOL_LEFT : LV_SYMBOL_RIGHT;
  lv_obj_t* b = button(parent, icon, F24, Kind::Secondary, w, h);
  lv_obj_align(btnLabel(b), LV_ALIGN_TOP_MID, 0, 8);
  lv_obj_t* l = label(b, F16, col::text, fmt("%s %s", tr(T_HOLD), dir < 0 ? "−" : "+").c_str());
  lv_obj_align(l, LV_ALIGN_BOTTOM_MID, 0, -8);
  holdBtnStyle(b);
  // apasat = jogStart (cu keep-alive in fiecare fereastra); eliberat / pierdut = jogStop
  onEvent(b, LV_EVENT_PRESSED, [dir]() { g.app->holdStart(dir); });
  onEvent(b, LV_EVENT_RELEASED, []() { g.app->holdEnd(); });
  onEvent(b, LV_EVENT_PRESS_LOST, []() { g.app->holdEnd(); });
  return b;
}

void openGoto() {
  keypadOpen(tr(T_KP_GOTO_TITLE), "", true, true, [](double v) { return g.app->moveTo(v); });
}
}  // namespace

void manualBuild(lv_obj_t* body) {
  m = Manual{};
  lv_obj_t* root = box(body, 712, 408);
  lv_obj_set_style_pad_hor(root, 12, 0);
  lv_obj_set_style_pad_ver(root, 8, 0);

  // ---------- stanga
  lv_obj_t* left = box(root, 440, 392);
  lv_obj_set_flex_flow(left, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(left, 8, 0);

  lv_obj_t* pc = card(left, 440, 150);
  lv_obj_set_style_pad_hor(pc, 14, 0);
  label(pc, F16, col::muted, fmt("%s (mm)", tr(T_POSITION)).c_str());
  m.badge = box(pc, LV_SIZE_CONTENT, 28);
  lv_obj_set_style_radius(m.badge, 14, 0);
  lv_obj_set_style_bg_opa(m.badge, LV_OPA_COVER, 0);
  lv_obj_set_style_pad_hor(m.badge, 10, 0);
  lv_obj_align(m.badge, LV_ALIGN_TOP_RIGHT, 0, -4);
  m.badgeText = label(m.badge, F16, col::ok, "");
  lv_obj_center(m.badgeText);
  m.val = label(pc, F108, col::text, "");
  lv_obj_set_pos(m.val, -4, 18);

  lv_obj_t* rowG = box(left, 440, 72);
  m.bGoto = button(rowG, (std::string(LV_SYMBOL_KEYBOARD "  ") + tr(T_GOTO)).c_str(), F30, Kind::Primary, 440, 72);
  onEvent(m.bGoto, LV_EVENT_CLICKED, []() { openGoto(); });
  m.bConfirm = button(rowG, (std::string(LV_SYMBOL_OK "  ") + tr(T_CONFIRM)).c_str(), F24, Kind::Primary, 216, 72);
  onEvent(m.bConfirm, LV_EVENT_CLICKED, []() { g.app->confirm(); });
  m.bCancel = button(rowG, (std::string(LV_SYMBOL_CLOSE "  ") + tr(T_CANCEL)).c_str(), F24, Kind::Secondary, 216, 72);
  lv_obj_set_x(m.bCancel, 224);
  onEvent(m.bCancel, LV_EVENT_CLICKED, []() { g.app->cancelMove(); });

  lv_obj_t* rowH = box(left, 440, 72);
  m.bHome = button(rowH, (std::string(LV_SYMBOL_HOME "  ") + tr(T_HOME)).c_str(), F24, Kind::Secondary, 216, 72);
  onEvent(m.bHome, LV_EVENT_CLICKED, []() { g.app->home(); });
  m.bStop = button(rowH, LV_SYMBOL_STOP "  STOP", F24, Kind::Danger, 216, 72);
  lv_obj_set_x(m.bStop, 224);
  onEvent(m.bStop, LV_EVENT_PRESSED, []() { g.app->stop(); });

  lv_obj_t* rowI = box(left, 440, 74);
  m.bReset = button(rowI, (std::string(LV_SYMBOL_REFRESH "  ") + tr(T_ESTOP_RESET)).c_str(), F24, Kind::Warn, 160, 66);
  lv_obj_align(m.bReset, LV_ALIGN_LEFT_MID, 0, 0);
  onEvent(m.bReset, LV_EVENT_CLICKED, []() { g.app->estopReset(); });
  m.hint = label(rowI, F16, col::muted, "");
  lv_label_set_long_mode(m.hint, LV_LABEL_LONG_MODE_WRAP);
  lv_obj_set_width(m.hint, 436);
  lv_obj_align(m.hint, LV_ALIGN_LEFT_MID, 2, 0);

  // ---------- dreapta: jog
  lv_obj_t* right = card(root, 236, 392);
  lv_obj_set_pos(right, 452, 0);
  lv_obj_set_flex_flow(right, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(right, 7, 0);
  label(right, F20, col::text, tr(T_JOG_TITLE));
  segmented(right, kStepText[ro() ? 0 : 1], 4, g.jogStep, 210, 136, [](int i) {
    g.jogStep = i;
    g.force = true;
  }, 2);
  lv_obj_t* jr = box(right, 210, 68);
  m.jogMinus = button(jr, "", F24, Kind::Secondary, 101, 68);
  onEvent(m.jogMinus, LV_EVENT_CLICKED, []() { g.app->jog(-kSteps[g.jogStep]); });
  m.jogPlus = button(jr, "", F24, Kind::Secondary, 101, 68);
  lv_obj_set_x(m.jogPlus, 109);
  onEvent(m.jogPlus, LV_EVENT_CLICKED, []() { g.app->jog(kSteps[g.jogStep]); });
  lv_obj_t* h = label(right, F16, col::muted, tr(T_JOG_HINT));
  lv_label_set_long_mode(h, LV_LABEL_LONG_MODE_WRAP);
  lv_obj_set_width(h, 210);
  lv_obj_t* hr = box(right, 210, 76);
  m.holdMinus = holdBtn(hr, -1, 101, 76);
  m.holdPlus = holdBtn(hr, +1, 101, 76);
  lv_obj_set_x(m.holdPlus, 109);
}

void manualUpdate(bool) {
  hmi::App& a = *g.app;
  const bool live = a.online() && a.haveStatus();
  const hmi::DevState st = a.status().state;
  setText(m.val, live ? (a.homed() ? numFixed(a.status().pos, 1) : std::string("— — —")) : std::string("— — —"));
  const bool homed = live && a.homed();
  setText(m.badgeText, homed ? tr(T_HOMED) : tr(T_NOT_HOMED));
  lv_obj_set_style_text_color(m.badgeText, C(homed ? col::ok : col::warn), 0);
  lv_obj_set_style_bg_color(m.badge, C(homed ? 0x0f2f1d : 0x3a2c12), 0);
  setVisible(m.badge, live);

  const Phase ph = a.manualPhase();
  const bool await = ph == Phase::AwaitConfirm;
  setVisible(m.bGoto, !await);
  setVisible(m.bConfirm, await);
  setVisible(m.bCancel, await);
  const bool idle = live && st == hmi::DevState::Idle && homed;
  setEnabled(m.bGoto, idle && ph != Phase::Sending);
  const bool canHome = live && st != hmi::DevState::EStop && st != hmi::DevState::Fault &&
                       st != hmi::DevState::Moving && st != hmi::DevState::Jogging && st != hmi::DevState::Homing;
  setEnabled(m.bHome, canHome);
  setEnabled(m.bStop, a.online());

  const bool estop = live && (st == hmi::DevState::EStop || st == hmi::DevState::Fault);
  setVisible(m.bReset, estop);
  lv_obj_set_width(m.hint, estop ? 268 : 436);
  lv_obj_align(m.hint, LV_ALIGN_LEFT_MID, estop ? 170 : 2, 0);
  std::string tmp;
  if (await) {
    setText(m.hint, fmt(tr(T_MANUAL_CONFIRM), num(a.move().target, 2).c_str()));
    lv_obj_set_style_text_color(m.hint, C(col::accent), 0);
  } else if (ph == Phase::Error) {
    setText(m.hint, fmt(tr(T_PH_ERROR), a.move().err.c_str()));
    lv_obj_set_style_text_color(m.hint, C(col::bad), 0);
  } else if (estop) {
    setText(m.hint, st == hmi::DevState::EStop ? tr(T_BL_ESTOP) : blockText(hmi::Block::Fault, tmp));
    lv_obj_set_style_text_color(m.hint, C(col::bad), 0);
  } else if (!live) {
    setText(m.hint, a.linkState() == hmi::LinkState::Lost ? tr(T_LINK_LOST) : tr(T_BL_NOLINK));
    lv_obj_set_style_text_color(m.hint, C(col::bad), 0);
  } else if (!homed) {
    setText(m.hint, tr(T_BL_NOTHOMED));
    lv_obj_set_style_text_color(m.hint, C(col::warn), 0);
  } else {
    setText(m.hint, tr(T_MANUAL_HINT));
    lv_obj_set_style_text_color(m.hint, C(col::muted), 0);
  }

  const std::string step = kStepText[ro() ? 0 : 1][g.jogStep];
  setBtnText(m.jogMinus, fmt(LV_SYMBOL_LEFT " −%s", step.c_str()).c_str());
  setBtnText(m.jogPlus, fmt("+%s " LV_SYMBOL_RIGHT, step.c_str()).c_str());
  const bool canJog = live && (st == hmi::DevState::Idle || st == hmi::DevState::NeedsHoming);
  setEnabled(m.jogMinus, canJog);
  setEnabled(m.jogPlus, canJog);
  const bool holding = a.holdActive();
  setEnabled(m.holdMinus, canJog || holding);
  setEnabled(m.holdPlus, canJog || holding);
}

}  // namespace ui

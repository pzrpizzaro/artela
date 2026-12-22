// Opritor Digital HMI - ecranul Debitare: piesa curenta, cota uriasa, pozitia live, MUTĂ,
// starea (CONFIRM / în mișcare / ajuns), contor, Înapoi / Sari peste / Următoarea.
// Nicio mutare automata: MUTĂ trimite `move` doar la atingere.
#include <cmath>

#include "ui_int.h"

namespace ui {

namespace {
using hmi::Block;
using hmi::Phase;

struct Exec {
  lv_obj_t* root = nullptr;
  lv_obj_t* main = nullptr;   // continutul normal
  lv_obj_t* empty = nullptr;  // fara proiect / terminat
  lv_obj_t* emptyIcon = nullptr;
  lv_obj_t* emptyTitle = nullptr;
  lv_obj_t* emptySub = nullptr;
  lv_obj_t* caption = nullptr;
  lv_obj_t* name = nullptr;
  lv_obj_t* tgtPanel = nullptr;
  lv_obj_t* tgtVal = nullptr;
  lv_obj_t* tgtInfo = nullptr;
  lv_obj_t* livePanel = nullptr;
  lv_obj_t* liveVal = nullptr;
  lv_obj_t* travel = nullptr;
  lv_obj_t* travelPos = nullptr;
  lv_obj_t* travelTgt = nullptr;
  lv_obj_t* banner = nullptr;
  lv_obj_t* banIcon = nullptr;
  lv_obj_t* banTitle = nullptr;
  lv_obj_t* banSub = nullptr;
  lv_obj_t* bMove = nullptr;
  lv_obj_t* bConfirm = nullptr;
  lv_obj_t* bCancel = nullptr;
  lv_obj_t* bStop = nullptr;
  lv_obj_t* bDone = nullptr;
  lv_obj_t* bReset = nullptr;
  lv_obj_t* cntVal = nullptr;
  lv_obj_t* cntMinus = nullptr;
  lv_obj_t* cntPlus = nullptr;
  lv_obj_t* bBack = nullptr;
  lv_obj_t* bSkip = nullptr;
  lv_obj_t* bNext = nullptr;
} e;

constexpr int W = 688;  // latimea utila

lv_obj_t* stackBtn(lv_obj_t* parent, const char* icon, const char* text, int w, int h) {
  lv_obj_t* b = button(parent, icon, F20, Kind::Secondary, w, h);
  lv_obj_t* ic = btnLabel(b);
  lv_obj_align(ic, LV_ALIGN_TOP_MID, 0, 6);
  lv_obj_t* l = label(b, F16, col::text, text);
  lv_obj_align(l, LV_ALIGN_BOTTOM_MID, 0, -6);
  return b;
}

void bannerStyle(uint32_t bg, uint32_t border, uint32_t icon) {
  lv_obj_set_style_bg_color(e.banner, C(bg), 0);
  lv_obj_set_style_border_color(e.banner, C(border), 0);
  lv_obj_set_style_text_color(e.banIcon, C(icon), 0);
}
}  // namespace

void execBuild(lv_obj_t* body) {
  e = Exec{};
  e.root = box(body, 712, 408);
  lv_obj_set_style_pad_hor(e.root, 12, 0);
  lv_obj_set_style_pad_ver(e.root, 8, 0);

  // ---------- fara proiect / proiect terminat
  e.empty = box(e.root, W, 392);
  lv_obj_set_flex_flow(e.empty, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_flex_align(e.empty, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_row(e.empty, 14, 0);
  lv_obj_t* ic = box(e.empty, 84, 84);
  lv_obj_set_style_radius(ic, 42, 0);
  lv_obj_set_style_bg_color(ic, C(0x2a2416), 0);
  lv_obj_set_style_bg_opa(ic, LV_OPA_COVER, 0);
  e.emptyIcon = label(ic, F30, col::accent, LV_SYMBOL_PLAY);
  lv_obj_center(e.emptyIcon);
  e.emptyTitle = label(e.empty, F30, col::text, "");
  e.emptySub = label(e.empty, F20, col::muted, "");
  lv_obj_set_width(e.emptySub, 560);
  lv_label_set_long_mode(e.emptySub, LV_LABEL_LONG_MODE_WRAP);
  lv_obj_set_style_text_align(e.emptySub, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_t* go = button(e.empty, LV_SYMBOL_DIRECTORY "  ", F24, Kind::Primary, 300, 72);
  setBtnText(go, (std::string(LV_SYMBOL_DIRECTORY "  ") + tr(T_GO_PROJECTS)).c_str());
  onEvent(go, LV_EVENT_CLICKED, []() { show(Screen::Projects); });

  // ---------- ecranul normal
  e.main = box(e.root, W, 392);
  lv_obj_set_flex_flow(e.main, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(e.main, 5, 0);

  // A) piesa curenta (atingere = lista pieselor)
  lv_obj_t* rowA = box(e.main, W, 54);
  lv_obj_add_flag(rowA, LV_OBJ_FLAG_CLICKABLE);
  onEvent(rowA, LV_EVENT_CLICKED, []() { stepsListOpen(); });
  e.caption = label(rowA, F16, col::accent, "");
  lv_obj_set_pos(e.caption, 2, 0);
  e.name = label(rowA, F30, col::text, "");
  lv_label_set_long_mode(e.name, LV_LABEL_LONG_MODE_DOTS);
  oneLine(e.name);
  lv_obj_set_width(e.name, 480);
  lv_obj_set_pos(e.name, 0, 18);
  lv_obj_t* chip = button(rowA, "", F16, Kind::Ghost, 190, 48);
  lv_obj_remove_flag(chip, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_align(chip, LV_ALIGN_RIGHT_MID, 0, 2);
  setBtnText(chip, (std::string(SYM_LIST_OL "  ") + tr(T_PARTS_LIST)).c_str());

  // B) cota + pozitie
  lv_obj_t* rowB = box(e.main, W, 136);
  e.tgtPanel = card(rowB, 470, 136);
  lv_obj_set_style_pad_ver(e.tgtPanel, 8, 0);
  lv_obj_set_style_pad_hor(e.tgtPanel, 14, 0);
  label(e.tgtPanel, F16, col::muted, tr(T_TARGET));
  e.tgtInfo = label(e.tgtPanel, F16, col::muted, "");
  lv_obj_align(e.tgtInfo, LV_ALIGN_TOP_RIGHT, 0, 0);
  lv_obj_t* vrow = box(e.tgtPanel, 440, 108);
  lv_obj_set_pos(vrow, -4, 10);
  lv_obj_set_flex_flow(vrow, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(vrow, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_END, LV_FLEX_ALIGN_END);
  lv_obj_set_style_pad_column(vrow, 8, 0);
  e.tgtVal = label(vrow, F108, col::accent, "");
  lv_obj_t* mm = label(vrow, F24, col::muted, "mm");
  lv_obj_set_style_margin_bottom(mm, 11, 0);  // linia de baza: 17 (108 px) - 6 (24 px)

  e.livePanel = card(rowB, 206, 136, col::bg2);
  lv_obj_set_pos(e.livePanel, 482, 0);
  lv_obj_set_style_pad_hor(e.livePanel, 12, 0);
  label(e.livePanel, F16, col::muted, tr(T_LIVE));
  e.liveVal = label(e.livePanel, F48, col::text, "");
  lv_obj_set_pos(e.liveVal, 0, 26);
  e.travel = box(e.livePanel, 180, 16);
  lv_obj_set_pos(e.travel, 0, 92);
  lv_obj_t* track = box(e.travel, 180, 4);
  lv_obj_set_y(track, 6);
  lv_obj_set_style_bg_color(track, C(col::surface3), 0);
  lv_obj_set_style_bg_opa(track, LV_OPA_COVER, 0);
  lv_obj_set_style_radius(track, 2, 0);
  e.travelTgt = box(e.travel, 4, 16);
  lv_obj_set_style_bg_color(e.travelTgt, C(col::accent), 0);
  lv_obj_set_style_bg_opa(e.travelTgt, LV_OPA_COVER, 0);
  lv_obj_set_style_radius(e.travelTgt, 2, 0);
  e.travelPos = box(e.travel, 14, 14);
  lv_obj_set_y(e.travelPos, 1);
  lv_obj_set_style_bg_color(e.travelPos, C(col::text), 0);
  lv_obj_set_style_bg_opa(e.travelPos, LV_OPA_COVER, 0);
  lv_obj_set_style_radius(e.travelPos, 7, 0);

  // C) starea
  e.banner = card(e.main, W, 48);
  lv_obj_set_style_pad_ver(e.banner, 2, 0);
  lv_obj_set_style_pad_hor(e.banner, 14, 0);
  lv_obj_set_style_radius(e.banner, 12, 0);
  e.banIcon = label(e.banner, F24, col::muted, "");
  lv_obj_align(e.banIcon, LV_ALIGN_LEFT_MID, 0, 0);
  e.banTitle = label(e.banner, F20, col::text, "");
  lv_label_set_long_mode(e.banTitle, LV_LABEL_LONG_MODE_DOTS);
  oneLine(e.banTitle);
  lv_obj_set_width(e.banTitle, W - 28 - 40);
  e.banSub = label(e.banner, F16, col::text2, "");
  lv_label_set_long_mode(e.banSub, LV_LABEL_LONG_MODE_DOTS);
  oneLine(e.banSub);
  lv_obj_set_width(e.banSub, W - 28 - 40);

  // D) actiunea principala
  lv_obj_t* rowD = box(e.main, W, 66);
  e.bMove = button(rowD, "", F30, Kind::Primary, W, 66);
  onEvent(e.bMove, LV_EVENT_CLICKED, []() { g.app->moveToStep(); });
  e.bReset = button(rowD, (std::string(LV_SYMBOL_REFRESH "  ") + tr(T_ESTOP_RESET)).c_str(), F24, Kind::Warn, 200, 66);
  onEvent(e.bReset, LV_EVENT_CLICKED, []() { g.app->estopReset(); });
  e.bConfirm = button(rowD, (std::string(LV_SYMBOL_OK "  ") + tr(T_CONFIRM)).c_str(), F30, Kind::Primary, 400, 66);
  onEvent(e.bConfirm, LV_EVENT_CLICKED, []() { g.app->confirm(); });
  e.bCancel = button(rowD, (std::string(LV_SYMBOL_CLOSE "  ") + tr(T_CANCEL)).c_str(), F24, Kind::Secondary, 276, 66);
  lv_obj_set_x(e.bCancel, 412);
  onEvent(e.bCancel, LV_EVENT_CLICKED, []() { g.app->cancelMove(); });
  e.bStop = button(rowD, LV_SYMBOL_STOP "  STOP", F30, Kind::Danger, W, 66);
  onEvent(e.bStop, LV_EVENT_PRESSED, []() { g.app->stop(); });
  e.bDone = button(rowD, "", F30, Kind::Success, W, 66);
  onEvent(e.bDone, LV_EVENT_CLICKED, []() { g.app->execMarkDone(+1); });

  // E) contor + navigare
  lv_obj_t* rowE = box(e.main, W, 64);
  lv_obj_set_flex_flow(rowE, LV_FLEX_FLOW_ROW);
  lv_obj_set_style_pad_column(rowE, 8, 0);
  lv_obj_t* cnt = card(rowE, 224, 64, col::bg2);
  lv_obj_set_style_pad_all(cnt, 3, 0);
  e.cntMinus = button(cnt, LV_SYMBOL_MINUS, F24, Kind::Secondary, 64, 56);
  lv_obj_align(e.cntMinus, LV_ALIGN_LEFT_MID, 0, 0);
  onEvent(e.cntMinus, LV_EVENT_CLICKED, []() { g.app->execMarkDone(-1); });
  e.cntVal = label(cnt, F30, col::text, "");
  lv_obj_align(e.cntVal, LV_ALIGN_CENTER, 0, 0);
  e.cntPlus = button(cnt, LV_SYMBOL_PLUS, F24, Kind::Secondary, 64, 56);
  lv_obj_align(e.cntPlus, LV_ALIGN_RIGHT_MID, 0, 0);
  onEvent(e.cntPlus, LV_EVENT_CLICKED, []() { g.app->execMarkDone(+1); });
  const int nw = (W - 224 - 3 * 8) / 3;
  e.bBack = stackBtn(rowE, LV_SYMBOL_LEFT, tr(T_BACK), nw, 64);
  onEvent(e.bBack, LV_EVENT_CLICKED, []() { g.app->execPrev(); });
  e.bSkip = stackBtn(rowE, LV_SYMBOL_NEXT, tr(T_SKIP), nw, 64);
  onEvent(e.bSkip, LV_EVENT_CLICKED, []() { g.app->execSkip(); });
  e.bNext = stackBtn(rowE, LV_SYMBOL_RIGHT, tr(T_NEXT), nw, 64);
  onEvent(e.bNext, LV_EVENT_CLICKED, []() { g.app->execNext(); });
}

void execUpdate(bool) {
  hmi::App& a = *g.app;
  const hmi::Project* p = a.execProject();
  const auto steps = a.execSteps();
  const bool done = a.execAllDone();
  const bool have = p && !steps.empty() && !done;
  setVisible(e.main, have);
  setVisible(e.empty, !have);
  if (!have) {
    if (done) {
      setText(e.emptyIcon, LV_SYMBOL_OK);
      lv_obj_set_style_text_color(e.emptyIcon, C(col::ok), 0);
      setText(e.emptyTitle, tr(T_COMPLETE));
      setText(e.emptySub, fmt(tr(T_COMPLETE_SUB), a.exec().sessionCuts, num(a.exec().sessionLength / 1000.0, 2).c_str()));
    } else {
      setText(e.emptyIcon, LV_SYMBOL_PLAY);
      lv_obj_set_style_text_color(e.emptyIcon, C(col::accent), 0);
      setText(e.emptyTitle, tr(T_NO_PROJECT));
      setText(e.emptySub, tr(T_NO_PROJECT_SUB));
    }
    return;
  }
  const int idx = a.execIndex();
  const hmi::CutStep& s = steps[idx];
  setText(e.caption, fmt(tr(T_PART_N), idx + 1, static_cast<int>(steps.size())));
  setText(e.name, s.name);
  setText(e.tgtVal, num(s.position, 2));
  setText(e.tgtInfo, s.cut != s.length || s.position != s.cut
                         ? fmt(tr(T_FINAL_CUT), num(s.length, 2).c_str(), num(s.cut, 2).c_str())
                         : std::string());

  // pozitia live
  const bool live = a.online() && a.haveStatus() && a.homed();
  const double pos = a.status().pos;
  const bool atTarget = live && std::abs(pos - s.position) < 0.05;
  const bool moving = live && a.status().state == hmi::DevState::Moving;
  setText(e.liveVal, live ? numFixed(pos, 1) : std::string("— — —"));
  lv_obj_set_style_text_color(e.liveVal, C(atTarget ? col::ok : moving ? col::info : col::text), 0);
  lv_obj_set_style_border_color(e.livePanel, C(atTarget ? col::ok : col::border), 0);
  const double mn = a.cfg().minPos, mx = a.cfg().maxPos > mn ? a.cfg().maxPos : mn + 1;
  auto px = [&](double v, int w) {
    double f = (v - mn) / (mx - mn);
    f = f < 0 ? 0 : (f > 1 ? 1 : f);
    return static_cast<int>(f * (180 - w));
  };
  lv_obj_set_x(e.travelTgt, px(s.position, 4));
  lv_obj_set_x(e.travelPos, px(pos, 14));
  setVisible(e.travelPos, live);

  // faza
  const Phase ph = a.execPhase();
  const Block bl = a.execBlock();
  const std::string posTxt = num(s.position, 2);
  std::string tmp;
  const char* icon = SYM_TARGET;
  std::string title, sub;
  const int left = s.quantity - s.done;
  switch (ph) {
    case Phase::Sending:
      icon = LV_SYMBOL_UPLOAD;
      title = tr(T_PH_SENDING);
      bannerStyle(col::surface, col::border, col::info);
      break;
    case Phase::AwaitConfirm:
      icon = SYM_HAND;
      title = tr(T_PH_CONFIRM);
      sub = tr(T_PH_CONFIRM_SUB);
      bannerStyle(0x3a2c12, col::accent, col::accent);
      break;
    case Phase::Moving:
      icon = LV_SYMBOL_RIGHT;
      title = fmt(tr(T_PH_MOVING), posTxt.c_str());
      sub = tr(T_PH_MOVING_SUB);
      bannerStyle(0x0f2a37, col::info, col::info);
      break;
    case Phase::Arrived:
      icon = LV_SYMBOL_OK;
      title = fmt(tr(T_PH_ARRIVED), posTxt.c_str());
      sub = left <= 1 ? tr(T_PH_ARRIVED_LAST) : fmt(tr(T_PH_ARRIVED_SUB), left);
      bannerStyle(0x0f2f1d, col::ok, col::ok);
      break;
    case Phase::Error: {
      icon = LV_SYMBOL_WARNING;
      const std::string& err = a.move().err;
      title = fmt(tr(T_PH_ERROR), err.c_str());
      sub = bl != Block::None ? blockText(bl, tmp) : a.move().errMsg;
      bannerStyle(0x3a1518, col::bad, col::bad);
      break;
    }
    default:
      if (a.linkLostNotice() && bl == Block::NoLink) {
        icon = SYM_UNLINK;
        title = tr(T_LINK_LOST);
        sub = tr(T_LINK_LOST_NOTICE);
        bannerStyle(0x3a1518, col::bad, col::bad);
      } else if (a.linkLostNotice() && (bl == Block::None || bl == Block::Busy)) {
        icon = SYM_UNLINK;
        title = fmt(tr(T_PH_READY), posTxt.c_str());
        sub = tr(T_LINK_LOST_NOTICE);
        bannerStyle(0x3a1518, col::bad, col::bad);
      } else if (bl != Block::None) {
        icon = LV_SYMBOL_WARNING;
        title = blockText(bl, tmp);
        const bool hard = bl == Block::EStop || bl == Block::Fault || bl == Block::OutOfRange;
        bannerStyle(hard ? 0x3a1518 : col::surface, hard ? col::bad : col::border, hard ? col::bad : col::warn);
      } else {
        title = fmt(tr(T_PH_READY), posTxt.c_str());
        bannerStyle(col::surface, col::border, col::accent);
      }
  }
  setText(e.banIcon, icon);
  setText(e.banTitle, title);
  setText(e.banSub, sub);
  setVisible(e.banSub, !sub.empty());
  if (sub.empty()) {
    lv_obj_align(e.banTitle, LV_ALIGN_LEFT_MID, 40, 0);
  } else {
    lv_obj_align(e.banTitle, LV_ALIGN_TOP_LEFT, 40, 0);
    lv_obj_align(e.banSub, LV_ALIGN_BOTTOM_LEFT, 40, 0);
  }
  lv_obj_set_style_border_width(e.tgtPanel, ph == Phase::AwaitConfirm ? 2 : 1, 0);
  lv_obj_set_style_border_color(e.tgtPanel, C(ph == Phase::AwaitConfirm ? col::accent : col::border), 0);

  // butoane
  const bool estop = bl == Block::EStop || bl == Block::Fault;
  const bool showMove = ph == Phase::Ready || ph == Phase::Sending || ph == Phase::Error;
  setVisible(e.bMove, showMove);
  setVisible(e.bReset, showMove && estop);
  lv_obj_set_width(e.bMove, showMove && estop ? W - 212 : W);
  lv_obj_set_x(e.bMove, showMove && estop ? 212 : 0);
  setBtnText(e.bMove, fmt("%s  %s", SYM_TARGET, fmt(tr(T_MOVE_TO), posTxt.c_str()).c_str()).c_str());
  setEnabled(e.bMove, ph != Phase::Sending && bl == Block::None);
  setVisible(e.bConfirm, ph == Phase::AwaitConfirm);
  setVisible(e.bCancel, ph == Phase::AwaitConfirm);
  setVisible(e.bStop, ph == Phase::Moving);
  setVisible(e.bDone, ph == Phase::Arrived);
  setBtnText(e.bDone, fmt("%s  %s", LV_SYMBOL_OK, fmt(tr(T_CUT_DONE), s.done + 1 > s.quantity ? s.quantity : s.done + 1, s.quantity).c_str()).c_str());
  setEnabled(e.bDone, s.done < s.quantity);

  setText(e.cntVal, fmt("%d/%d", s.done, s.quantity));
  setEnabled(e.cntMinus, s.done > 0);
  setEnabled(e.cntPlus, s.done < s.quantity);
  setEnabled(e.bBack, idx > 0);
  setEnabled(e.bNext, idx < static_cast<int>(steps.size()) - 1);
}

}  // namespace ui

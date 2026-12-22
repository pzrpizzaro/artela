// Opritor Digital HMI - ferestre modale: tastatura numerica cu expresii, tastatura text cu
// diacritice, editorul de piesa, confirmare, liste (piese, jurnal de siguranta).
#include <cmath>
#include <cstring>
#include <vector>

#include "ui_int.h"

namespace ui {

// ------------------------------------------------------------------ infrastructura
namespace {
std::vector<lv_obj_t*> gStack;  // radacinile ferestrelor deschise
std::function<void()> gRefresh;  // actualizare periodica a ferestrei de sus (ex. jurnal)

lv_obj_t* rootOf(lv_obj_t* panel) {
  for (lv_obj_t* o = panel; o; o = lv_obj_get_parent(o))
    for (lv_obj_t* r : gStack)
      if (r == o) return r;
  return nullptr;
}
}  // namespace

lv_obj_t* modalOpen(bool fullscreen, int w, int h) {
  lv_obj_t* r = box(g.scr, 800, 480);
  lv_obj_add_flag(r, LV_OBJ_FLAG_CLICKABLE);  // blocheaza atingerile spre ecranul de dedesubt
  lv_obj_set_style_bg_color(r, C(fullscreen ? col::bg : 0x000000), 0);
  lv_obj_set_style_bg_opa(r, fullscreen ? LV_OPA_COVER : LV_OPA_70, 0);
  gStack.push_back(r);
  if (fullscreen) {
    lv_obj_set_style_pad_all(r, 16, 0);
    return r;
  }
  lv_obj_t* p = card(r, w, h, col::surface, col::border2);
  lv_obj_set_style_pad_all(p, 20, 0);
  lv_obj_set_style_shadow_width(p, 40, 0);
  lv_obj_set_style_shadow_opa(p, LV_OPA_50, 0);
  lv_obj_center(p);
  return p;
}

void modalClose(lv_obj_t* panel) {
  lv_obj_t* r = rootOf(panel);
  if (!r) return;
  for (size_t i = 0; i < gStack.size(); ++i)
    if (gStack[i] == r) {
      gStack.erase(gStack.begin() + static_cast<long>(i));
      break;
    }
  if (gStack.empty()) gRefresh = nullptr;
  lv_obj_add_flag(r, LV_OBJ_FLAG_HIDDEN);
  lv_obj_delete_async(r);
  g.force = true;
}

void modalCloseAll() {
  for (lv_obj_t* r : gStack) lv_obj_delete(r);
  gStack.clear();
  gRefresh = nullptr;
}

bool modalActive() { return !gStack.empty(); }

void modalRefresh() {
  if (gRefresh) gRefresh();
}

namespace {
lv_obj_t* headerRow(lv_obj_t* parent, const char* title, int w, lv_obj_t** closeBtn) {
  lv_obj_t* hr = box(parent, w, 64);
  lv_obj_t* t = label(hr, F24, col::text, title);
  lv_label_set_long_mode(t, LV_LABEL_LONG_MODE_DOTS);
  oneLine(t);
  lv_obj_set_width(t, w - 200);
  lv_obj_align(t, LV_ALIGN_LEFT_MID, 0, 0);
  *closeBtn = button(hr, fmt("%s  %s", LV_SYMBOL_CLOSE, tr(T_CLOSE)).c_str(), F20, Kind::Secondary, 180, 64);
  lv_obj_align(*closeBtn, LV_ALIGN_RIGHT_MID, 0, 0);
  return hr;
}
}  // namespace

// ------------------------------------------------------------------ tastatura numerica
namespace {
struct Keypad {
  lv_obj_t* panel = nullptr;
  lv_obj_t* expr = nullptr;
  lv_obj_t* result = nullptr;
  lv_obj_t* ok = nullptr;
  std::string text;
  bool moveMode = false, checkRange = false;
  std::function<bool(double)> onOk;
  bool valid = false;
  double value = 0;
} kp;

constexpr size_t kMaxExpr = 22;

void kpRefresh() {
  setText(kp.expr, kp.text.empty() ? std::string(" ") : kp.text);
  kp.valid = false;
  std::string res;
  uint32_t color = col::muted;
  if (!kp.text.empty()) {
    const hmi::ExprResult r = hmi::evaluate(kp.text);
    if (r.ok) {
      kp.value = hmi::round3(r.value);
      kp.valid = true;
      res = "= " + num(kp.value, 2) + " mm";
      color = col::accent;
      if (kp.checkRange) {
        std::string tmp;
        const hmi::Block b = g.app->moveBlock(kp.value);
        if (b == hmi::Block::OutOfRange || b == hmi::Block::NotHomed || b == hmi::Block::NoLink ||
            b == hmi::Block::EStop || b == hmi::Block::Fault) {
          res += "\n" + std::string(blockText(b, tmp));
          color = col::bad;
          kp.valid = false;
        }
      }
    } else {
      res = r.err;
      color = col::bad;
    }
  }
  setText(kp.result, res);
  lv_obj_set_style_text_color(kp.result, C(color), 0);
  if (kp.moveMode)
    setBtnText(kp.ok, (std::string(SYM_TARGET "  ") + tr(T_KP_MOVE) + (kp.valid ? " → " + num(kp.value, 2) : "")).c_str());
  setEnabled(kp.ok, kp.valid);
}

void kpKey(const char* k) {
  if (!strcmp(k, LV_SYMBOL_BACKSPACE)) {
    if (!kp.text.empty()) {
      size_t n = kp.text.size() - 1;
      while (n > 0 && (static_cast<unsigned char>(kp.text[n]) & 0xC0) == 0x80) --n;
      kp.text.erase(n);
    }
  } else if (!strcmp(k, "C")) {
    kp.text.clear();
  } else if (!strcmp(k, "=")) {
    const hmi::ExprResult r = hmi::evaluate(kp.text);
    if (r.ok) kp.text = num(hmi::round3(r.value), 3);
  } else if (kp.text.size() < kMaxExpr) {
    kp.text += (!strcmp(k, ",") || !strcmp(k, ".")) ? (ro() ? "," : ".") : k;
  }
  kpRefresh();
}
}  // namespace

void keypadOpen(const char* title, const std::string& initial, bool moveMode, bool checkRange,
                std::function<bool(double)> onOk) {
  kp = Keypad{};
  kp.text = initial;
  kp.moveMode = moveMode;
  kp.checkRange = checkRange;
  kp.onOk = std::move(onOk);
  lv_obj_t* r = modalOpen(true);
  kp.panel = r;

  lv_obj_t* left = box(r, 400, 448);
  label(left, F24, col::text, title);
  lv_obj_t* ex = card(left, 400, 76, col::bg2, col::accent);
  lv_obj_set_y(ex, 44);
  lv_obj_set_style_border_width(ex, 2, 0);
  kp.expr = label(ex, F30, col::text, "");
  lv_label_set_long_mode(kp.expr, LV_LABEL_LONG_MODE_CLIP);
  lv_obj_set_width(kp.expr, 372);
  lv_obj_set_style_text_align(kp.expr, LV_TEXT_ALIGN_RIGHT, 0);
  lv_obj_align(kp.expr, LV_ALIGN_RIGHT_MID, 0, 0);
  kp.result = label(left, F30, col::accent, "");
  lv_obj_set_width(kp.result, 400);
  lv_label_set_long_mode(kp.result, LV_LABEL_LONG_MODE_WRAP);
  lv_obj_set_style_text_align(kp.result, LV_TEXT_ALIGN_RIGHT, 0);
  lv_obj_set_y(kp.result, 132);
  lv_obj_t* hint = label(left, F16, col::muted, "");
  lv_obj_set_y(hint, 250);
  if (checkRange && g.app->info().valid)
    lv_label_set_text(hint, fmt(tr(T_KP_RANGE), num(g.app->cfg().minPos).c_str(), num(g.app->cfg().maxPos).c_str()).c_str());
  else
    lv_label_set_text(hint, "600-2×18   ·   (800+18)/2   ·   1,2m");

  lv_obj_t* cancel = button(left, tr(T_CANCEL), F24, Kind::Secondary, 150, 72);
  lv_obj_align(cancel, LV_ALIGN_BOTTOM_LEFT, 0, 0);
  onEvent(cancel, LV_EVENT_CLICKED, []() { modalClose(kp.panel); });
  kp.ok = button(left, tr(T_OK), F24, Kind::Primary, 238, 72);
  lv_obj_align(kp.ok, LV_ALIGN_BOTTOM_RIGHT, 0, 0);
  onEvent(kp.ok, LV_EVENT_CLICKED, []() {
    if (!kp.valid || !kp.onOk) return;
    auto cb = kp.onOk;
    lv_obj_t* panel = kp.panel;
    if (cb(kp.value)) {
      modalClose(panel);
    } else {
      setText(kp.result, tr(T_KP_INVALID));
      lv_obj_set_style_text_color(kp.result, C(col::bad), 0);
    }
  });

  static const char* kKeys[20] = {"7", "8", "9", LV_SYMBOL_BACKSPACE, "4", "5", "6", "−", "1", "2",
                                  "3", "+", ",", "0", "(", ")",       "C", "×", "÷", "="};
  lv_obj_t* pad = box(r, 344, 448);
  lv_obj_set_x(pad, 424);
  for (int i = 0; i < 20; ++i) {
    const char* k = kKeys[i];
    const char* shown = (!strcmp(k, ",") && !ro()) ? "." : k;
    const bool digit = k[0] >= '0' && k[0] <= '9';
    const Kind kind = digit ? Kind::Secondary : (!strcmp(k, "C") || !strcmp(k, LV_SYMBOL_BACKSPACE)) ? Kind::Warn : Kind::Ghost;
    lv_obj_t* b = button(pad, shown, digit ? F30 : F30, kind, 80, 82);
    lv_obj_set_pos(b, (i % 4) * 88, (i / 4) * 91);
    const std::string key = k;
    onEvent(b, LV_EVENT_CLICKED, [key]() { kpKey(key.c_str()); });
  }
  kpRefresh();
}

// ------------------------------------------------------------------ tastatura text
namespace {
struct Kb {
  lv_obj_t* panel = nullptr;
  lv_obj_t* ta = nullptr;
  std::function<void(const std::string&)> onOk;
} kb;

const char* const kLower[] = {"1", "2", "3", "4", "5", "6", "7", "8", "9", "0", LV_SYMBOL_BACKSPACE, "\n",
                              "q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "ă", "\n",
                              "a", "s", "d", "f", "g", "h", "j", "k", "l", "ș", "ț", "\n",
                              "ABC", "z", "x", "c", "v", "b", "n", "m", "â", "î", "-", "\n",
                              LV_SYMBOL_CLOSE, ",", " ", ".", LV_SYMBOL_OK, ""};
const char* const kUpper[] = {"1", "2", "3", "4", "5", "6", "7", "8", "9", "0", LV_SYMBOL_BACKSPACE, "\n",
                              "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "Ă", "\n",
                              "A", "S", "D", "F", "G", "H", "J", "K", "L", "Ș", "Ț", "\n",
                              "abc", "Z", "X", "C", "V", "B", "N", "M", "Â", "Î", "_", "\n",
                              LV_SYMBOL_CLOSE, ",", " ", ".", LV_SYMBOL_OK, ""};
constexpr lv_buttonmatrix_ctrl_t W(int w) { return static_cast<lv_buttonmatrix_ctrl_t>(w); }
constexpr lv_buttonmatrix_ctrl_t KW(int w) { return static_cast<lv_buttonmatrix_ctrl_t>(LV_KEYBOARD_CTRL_BUTTON_FLAGS | w); }
const lv_buttonmatrix_ctrl_t kCtrl[] = {
    W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), KW(1),
    W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1),
    W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1),
    KW(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1), W(1),
    KW(2), W(1), W(6), W(1), KW(3)};

void kbDone(lv_event_t* e) {
  const lv_event_code_t code = lv_event_get_code(e);
  lv_obj_t* panel = kb.panel;
  if (code == LV_EVENT_READY) {
    const std::string text = lv_textarea_get_text(kb.ta);
    auto cb = kb.onOk;
    {
      Guard gd;
      if (cb) cb(text);
    }
  }
  modalClose(panel);
}
}  // namespace

void keyboardOpen(const char* title, const std::string& initial, std::function<void(const std::string&)> onOk, bool) {
  kb = Kb{};
  kb.onOk = std::move(onOk);
  lv_obj_t* r = modalOpen(true);
  lv_obj_set_style_pad_all(r, 10, 0);
  kb.panel = r;
  lv_obj_t* t = label(r, F20, col::muted, title);
  lv_obj_set_pos(t, 6, 4);
  kb.ta = lv_textarea_create(r);
  lv_obj_set_size(kb.ta, 780, 64);
  lv_obj_set_pos(kb.ta, 0, 30);
  lv_textarea_set_one_line(kb.ta, true);
  lv_textarea_set_max_length(kb.ta, 40);
  lv_textarea_set_text(kb.ta, initial.c_str());
  lv_obj_set_style_text_font(kb.ta, F30, 0);
  lv_obj_set_style_bg_color(kb.ta, C(col::bg2), 0);
  lv_obj_set_style_text_color(kb.ta, C(col::text), 0);
  lv_obj_set_style_border_color(kb.ta, C(col::accent), 0);
  lv_obj_set_style_border_width(kb.ta, 2, 0);
  lv_obj_set_style_radius(kb.ta, 12, 0);
  lv_obj_set_style_pad_ver(kb.ta, 12, 0);
  lv_obj_set_style_bg_color(kb.ta, C(col::accent), LV_PART_CURSOR);
  lv_obj_add_state(kb.ta, LV_STATE_FOCUSED);

  lv_obj_t* k = lv_keyboard_create(r);
  lv_obj_set_size(k, 780, 362);
  lv_obj_align(k, LV_ALIGN_TOP_LEFT, 0, 100);
  lv_keyboard_set_map(k, LV_KEYBOARD_MODE_TEXT_LOWER, kLower, kCtrl);
  lv_keyboard_set_map(k, LV_KEYBOARD_MODE_TEXT_UPPER, kUpper, kCtrl);
  lv_keyboard_set_mode(k, LV_KEYBOARD_MODE_TEXT_UPPER);  // prima litera mare
  lv_keyboard_set_textarea(k, kb.ta);
  lv_obj_set_style_bg_color(k, C(col::bg), 0);
  lv_obj_set_style_border_width(k, 0, 0);
  lv_obj_set_style_pad_all(k, 2, 0);
  lv_obj_set_style_pad_gap(k, 8, 0);
  lv_obj_set_style_text_font(k, F24, LV_PART_ITEMS);
  lv_obj_set_style_text_color(k, C(col::text), LV_PART_ITEMS);
  lv_obj_set_style_bg_color(k, C(col::surface2), LV_PART_ITEMS);
  lv_obj_set_style_bg_opa(k, LV_OPA_COVER, LV_PART_ITEMS);
  lv_obj_set_style_border_color(k, C(col::border2), LV_PART_ITEMS);
  lv_obj_set_style_border_width(k, 1, LV_PART_ITEMS);
  lv_obj_set_style_radius(k, 10, LV_PART_ITEMS);
  lv_obj_set_style_shadow_width(k, 0, LV_PART_ITEMS);
  lv_obj_set_style_bg_color(k, C(col::surface3), static_cast<lv_style_selector_t>(LV_PART_ITEMS) | LV_STATE_CHECKED);
  lv_obj_set_style_text_color(k, C(col::accent2), static_cast<lv_style_selector_t>(LV_PART_ITEMS) | LV_STATE_CHECKED);
  lv_obj_set_style_bg_color(k, C(col::accent), static_cast<lv_style_selector_t>(LV_PART_ITEMS) | LV_STATE_PRESSED);
  lv_obj_set_style_text_color(k, C(col::accentInk), static_cast<lv_style_selector_t>(LV_PART_ITEMS) | LV_STATE_PRESSED);
  lv_obj_add_event_cb(k, kbDone, LV_EVENT_READY, nullptr);
  lv_obj_add_event_cb(k, kbDone, LV_EVENT_CANCEL, nullptr);
}

// ------------------------------------------------------------------ confirmare
void confirmOpen(const std::string& question, const char* yes, std::function<void()> onYes) {
  lv_obj_t* p = modalOpen(false, 560, 220);
  lv_obj_t* q = label(p, F24, col::text, question.c_str());
  lv_label_set_long_mode(q, LV_LABEL_LONG_MODE_WRAP);
  lv_obj_set_width(q, 518);
  lv_obj_t* no = button(p, tr(T_CANCEL), F24, Kind::Secondary, 220, 72);
  lv_obj_align(no, LV_ALIGN_BOTTOM_LEFT, 0, 0);
  onEvent(no, LV_EVENT_CLICKED, [p]() { modalClose(p); });
  lv_obj_t* y = button(p, (std::string(LV_SYMBOL_TRASH "  ") + yes).c_str(), F24, Kind::Danger, 280, 72);
  lv_obj_align(y, LV_ALIGN_BOTTOM_RIGHT, 0, 0);
  onEvent(y, LV_EVENT_CLICKED, [p, onYes]() {
    if (onYes) onYes();
    modalClose(p);
  });
}

// ------------------------------------------------------------------ liste
void listOpen(const char* title, std::function<void(lv_obj_t* list)> fill) {
  lv_obj_t* r = modalOpen(true);
  lv_obj_t* close = nullptr;
  headerRow(r, title, 768, &close);
  onEvent(close, LV_EVENT_CLICKED, [r]() { modalClose(r); });
  lv_obj_t* list = box(r, 768, 368);
  lv_obj_set_y(list, 80);
  lv_obj_add_flag(list, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_scroll_dir(list, LV_DIR_VER);
  lv_obj_set_flex_flow(list, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(list, 8, 0);
  if (fill) fill(list);
}

void stepsListOpen() {
  listOpen(tr(T_PARTS_LIST), [](lv_obj_t* list) {
    const auto steps = g.app->execSteps();
    const int cur = g.app->execIndex();
    for (size_t i = 0; i < steps.size(); ++i) {
      const hmi::CutStep& s = steps[i];
      const bool on = static_cast<int>(i) == cur;
      const bool fin = s.done >= s.quantity;
      lv_obj_t* r = button(list, "", F20, Kind::Secondary, 760, 64);
      lv_obj_set_style_border_color(r, C(on ? col::accent : col::border), 0);
      lv_obj_set_style_bg_color(r, C(on ? 0x2a2416 : col::surface), 0);
      lv_obj_t* idx = btnLabel(r);
      lv_label_set_text(idx, fin ? LV_SYMBOL_OK : std::to_string(i + 1).c_str());
      lv_obj_set_style_text_color(idx, C(fin ? col::ok : col::muted), 0);
      lv_obj_set_width(idx, 40);
      lv_obj_align(idx, LV_ALIGN_LEFT_MID, 0, 0);
      lv_obj_t* n = label(r, F20, fin ? col::muted : col::text, s.name.c_str());
      lv_label_set_long_mode(n, LV_LABEL_LONG_MODE_DOTS);
      oneLine(n);
      lv_obj_set_width(n, 400);
      lv_obj_align(n, LV_ALIGN_LEFT_MID, 50, 0);
      lv_obj_t* p = label(r, F24, col::text, (num(s.position, 2) + " mm").c_str());
      lv_obj_align(p, LV_ALIGN_RIGHT_MID, -110, 0);
      lv_obj_t* q = label(r, F20, col::muted, fmt("%d/%d", s.done, s.quantity).c_str());
      lv_obj_align(q, LV_ALIGN_RIGHT_MID, 0, 0);
      const int ii = static_cast<int>(i);
      onEvent(r, LV_EVENT_CLICKED, [ii, list]() {
        g.app->execSetIndex(ii);
        modalClose(list);
      });
    }
  });
}

void safetyLogOpen() {
  listOpen(tr(T_SAFETY_LOG), [](lv_obj_t* list) {
    lv_obj_set_style_bg_color(list, C(col::bg2), 0);
    lv_obj_set_style_bg_opa(list, LV_OPA_COVER, 0);
    lv_obj_set_style_radius(list, 12, 0);
    lv_obj_set_style_pad_all(list, 12, 0);
    lv_obj_set_style_pad_row(list, 4, 0);
    static size_t shown = static_cast<size_t>(-1);
    static bool loading = false;
    shown = static_cast<size_t>(-1);
    loading = !g.app->safetyLogLoading();
    gRefresh = [list]() {
      const auto& entries = g.app->safetyLog();
      const bool ld = g.app->safetyLogLoading();
      if (entries.size() == shown && ld == loading) return;
      shown = entries.size();
      loading = ld;
      lv_obj_clean(list);
      if (ld) {
        label(list, F20, col::muted, tr(T_LOADING));
        return;
      }
      if (entries.empty()) {
        label(list, F20, col::muted, tr(T_SAFETY_LOG_EMPTY));
        return;
      }
      for (size_t i = entries.size(); i-- > 0;) {  // cele mai noi primele
        lv_obj_t* l = label(list, F16, col::text2, entries[i].c_str());
        lv_label_set_long_mode(l, LV_LABEL_LONG_MODE_WRAP);
        lv_obj_set_width(l, 740);
      }
    };
    gRefresh();
  });
}

// ------------------------------------------------------------------ editorul de piesa
namespace {
struct PartEd {
  lv_obj_t* panel = nullptr;
  lv_obj_t* name = nullptr;
  lv_obj_t* len = nullptr;
  lv_obj_t* stop = nullptr;
  lv_obj_t* qty = nullptr;
  std::string projectId;
  hmi::Part part;
  bool isNew = true;
} pe;

const double kBands[4] = {0, 0.4, 1, 2};

int bandIndex(double v) {
  for (int i = 0; i < 4; ++i)
    if (std::abs(kBands[i] - v) < 1e-6) return i;
  return 0;
}

void peRefresh() {
  setBtnText(pe.name, pe.part.name.empty() ? "—" : pe.part.name.c_str());
  setBtnText(pe.len, pe.part.length > 0 ? (num(pe.part.length, 2) + " mm").c_str() : "—");
  setText(pe.qty, std::to_string(pe.part.quantity));
  const hmi::Project* p = g.app->projects().find(pe.projectId);
  if (p && pe.part.length > 0)
    setText(pe.stop, fmt(tr(T_STOP_AT), num(hmi::partStopPosition(pe.part, p->settings()), 2).c_str()));
  else
    setText(pe.stop, "");
}

lv_obj_t* peRow(lv_obj_t* parent, T caption, int y) {
  lv_obj_t* r = box(parent, 768, 64);
  lv_obj_set_y(r, y);
  lv_obj_t* c = label(r, F20, col::muted, tr(caption));
  lv_obj_align(c, LV_ALIGN_LEFT_MID, 0, 0);
  return r;
}
}  // namespace

void partEditorOpen(const std::string& projectId, const std::string& partId) {
  const hmi::Project* p = g.app->projects().find(projectId);
  if (!p) return;
  pe = PartEd{};
  pe.projectId = projectId;
  pe.isNew = partId.empty();
  if (!pe.isNew) {
    for (const auto& x : p->parts)
      if (x.id == partId) pe.part = x;
  } else {
    pe.part.name = fmt(tr(T_PART_NAME_DEFAULT), static_cast<int>(p->parts.size()) + 1);
    pe.part.quantity = 1;
  }
  lv_obj_t* r = modalOpen(true);
  pe.panel = r;
  const bool dimFinal = p->mode == hmi::DimensionMode::Final;

  // titlu + actiuni
  lv_obj_t* hr = box(r, 768, 64);
  lv_obj_t* t = label(hr, F24, col::text, tr(pe.isNew ? T_PART_NEW : T_PART_EDIT));
  lv_obj_align(t, LV_ALIGN_LEFT_MID, 0, 0);
  lv_obj_t* save = button(hr, fmt("%s  %s", LV_SYMBOL_SAVE, tr(T_SAVE)).c_str(), F24, Kind::Primary, 200, 64);
  lv_obj_align(save, LV_ALIGN_RIGHT_MID, 0, 0);
  onEvent(save, LV_EVENT_CLICKED, []() {
    if (pe.part.length <= 0) return;
    bool ok = pe.isNew ? !g.app->projects().addPart(pe.projectId, pe.part).empty()
                       : g.app->projects().updatePart(pe.projectId, pe.part);
    if (ok) modalClose(pe.panel);
  });
  lv_obj_t* cancel = button(hr, tr(T_CANCEL), F24, Kind::Secondary, 160, 64);
  lv_obj_align(cancel, LV_ALIGN_RIGHT_MID, -208, 0);
  onEvent(cancel, LV_EVENT_CLICKED, []() { modalClose(pe.panel); });
  if (!pe.isNew) {
    lv_obj_t* del = button(hr, LV_SYMBOL_TRASH, F24, Kind::Ghost, 64, 64);
    lv_obj_set_style_text_color(btnLabel(del), C(col::bad), 0);
    lv_obj_align(del, LV_ALIGN_RIGHT_MID, -376, 0);
    onEvent(del, LV_EVENT_CLICKED, []() {
      confirmOpen(fmt(tr(T_DELETE_PART_Q), pe.part.name.c_str()), tr(T_DELETE), []() {
        g.app->projects().removePart(pe.projectId, pe.part.id);
        modalClose(pe.panel);
      });
    });
  }

  constexpr int X = 230, VW = 538;
  // nume
  lv_obj_t* r1 = peRow(r, T_NAME, 76);
  pe.name = button(r1, "", F24, Kind::Secondary, VW, 64);
  lv_obj_set_x(pe.name, X);
  lv_label_set_long_mode(btnLabel(pe.name), LV_LABEL_LONG_MODE_DOTS);
  oneLine(btnLabel(pe.name));
  lv_obj_set_width(btnLabel(pe.name), VW - 24);
  onEvent(pe.name, LV_EVENT_CLICKED, []() {
    keyboardOpen(tr(T_NAME), pe.part.name, [](const std::string& n) {
      pe.part.name = hmi::utf8Truncate(n, hmi::ProjectStore::kMaxName);
      peRefresh();
    });
  });
  // lungime
  lv_obj_t* r2 = peRow(r, dimFinal ? T_FINAL_LEN : T_CUT_LEN, 148);
  pe.len = button(r2, "", F30, Kind::Secondary, 250, 64);
  lv_obj_set_x(pe.len, X);
  onEvent(pe.len, LV_EVENT_CLICKED, []() {
    keypadOpen(tr(T_FINAL_LEN), pe.part.length > 0 ? num(pe.part.length, 3) : std::string(), false, false,
               [](double v) {
                 if (v <= 0 || v > 10000) return false;
                 pe.part.length = hmi::roundTo(v, 3);
                 peRefresh();
                 return true;
               });
  });
  pe.stop = label(r2, F20, col::accent, "");
  lv_obj_align(pe.stop, LV_ALIGN_LEFT_MID, X + 266, 0);
  // bucati
  lv_obj_t* r3 = peRow(r, T_QTY, 220);
  lv_obj_t* minus = button(r3, LV_SYMBOL_MINUS, F24, Kind::Secondary, 80, 64);
  lv_obj_set_x(minus, X);
  onEvent(minus, LV_EVENT_CLICKED, []() {
    if (pe.part.quantity > 1) --pe.part.quantity;
    if (pe.part.done > pe.part.quantity) pe.part.done = pe.part.quantity;
    peRefresh();
  });
  pe.qty = label(r3, F30, col::text, "");
  lv_obj_set_width(pe.qty, 90);
  lv_obj_set_style_text_align(pe.qty, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_align(pe.qty, LV_ALIGN_LEFT_MID, X + 80, 0);
  lv_obj_t* plus = button(r3, LV_SYMBOL_PLUS, F24, Kind::Secondary, 80, 64);
  lv_obj_set_x(plus, X + 170);
  onEvent(plus, LV_EVENT_CLICKED, []() {
    if (pe.part.quantity < 999) ++pe.part.quantity;
    peRefresh();
  });
  // cant
  const char* bandTxt[4] = {tr(T_NONE), ro() ? "0,4" : "0.4", "1", "2"};
  lv_obj_t* r4 = peRow(r, T_BAND_A, 292);
  setText(lv_obj_get_child(r4, 0), fmt("%s (mm)", tr(T_BAND_A)));
  lv_obj_t* sa = segmented(r4, bandTxt, 4, bandIndex(pe.part.bandA), VW, 64, [](int i) {
    pe.part.bandA = kBands[i];
    peRefresh();
  });
  lv_obj_set_x(sa, X);
  lv_obj_t* r5 = peRow(r, T_BAND_B, 364);
  setText(lv_obj_get_child(r5, 0), fmt("%s (mm)", tr(T_BAND_B)));
  lv_obj_t* sb = segmented(r5, bandTxt, 4, bandIndex(pe.part.bandB), VW, 64, [](int i) {
    pe.part.bandB = kBands[i];
    peRefresh();
  });
  lv_obj_set_x(sb, X);
  if (!dimFinal) {  // cotele de debitare nu scad cantul
    for (lv_obj_t* seg : {sa, sb})
      for (uint32_t i = 0; i < lv_obj_get_child_count(seg); ++i) setEnabled(lv_obj_get_child(seg, i), false);
  }
  peRefresh();
}

}  // namespace ui

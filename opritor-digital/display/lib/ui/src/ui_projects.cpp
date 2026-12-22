// Opritor Digital HMI - ecranul Proiecte: proiectele memorate pe afisaj, creare / redenumire /
// stergere, piese (nume, lungime finala, bucati, cant), panza (kerf), cote finale / de debitare,
// ordinea debitarii, pornirea debitarii.
#include "ui_int.h"

namespace ui {

namespace {
struct Projects {
  lv_obj_t* list = nullptr;
  lv_obj_t* right = nullptr;
  lv_obj_t* title = nullptr;
  lv_obj_t* bRename = nullptr;
  lv_obj_t* bDelete = nullptr;
  lv_obj_t* kerfVal = nullptr;
  lv_obj_t* dimVal = nullptr;
  lv_obj_t* ordVal = nullptr;
  lv_obj_t* parts = nullptr;
  lv_obj_t* bAdd = nullptr;
  lv_obj_t* bStart = nullptr;
  lv_obj_t* noSel = nullptr;
  std::string sigList, sigParts;
} pj;

const hmi::SortStrategy kOrders[4] = {hmi::SortStrategy::LongToShort, hmi::SortStrategy::ShortToLong,
                                      hmi::SortStrategy::MinTravel, hmi::SortStrategy::AsEntered};
const char* orderText(hmi::SortStrategy s) {
  switch (s) {
    case hmi::SortStrategy::ShortToLong: return tr(T_ORD_S2L);
    case hmi::SortStrategy::MinTravel: return tr(T_ORD_MIN);
    case hmi::SortStrategy::AsEntered: return tr(T_ORD_ENTERED);
    default: return tr(T_ORD_L2S);
  }
}

hmi::Project* sel() { return g.app->projects().find(g.selProject); }

lv_obj_t* settingBtn(lv_obj_t* parent, const char* caption, lv_obj_t** val, int w) {
  lv_obj_t* b = button(parent, caption, F16, Kind::Secondary, w, 64);
  lv_obj_set_style_text_color(btnLabel(b), C(col::muted), 0);
  lv_obj_align(btnLabel(b), LV_ALIGN_TOP_MID, 0, 6);
  *val = label(b, F16, col::text, "");
  lv_obj_align(*val, LV_ALIGN_BOTTOM_MID, 0, -8);
  return b;
}

void newProject() {
  keyboardOpen(tr(T_PROJECT_NAME), "", [](const std::string& name) {
    const std::string id = g.app->projects().create(name, 3.2);
    if (!id.empty()) g.selProject = id;
    pj.sigList.clear();
  });
}

void fillList() {
  lv_obj_clean(pj.list);
  const auto all = g.app->projects().sorted();
  if (all.empty()) {
    lv_obj_t* l = label(pj.list, F16, col::muted, tr(T_NO_PROJECTS));
    lv_label_set_long_mode(l, LV_LABEL_LONG_MODE_WRAP);
    lv_obj_set_width(l, 230);
    return;
  }
  for (const hmi::Project* p : all) {
    const bool on = p->id == g.selProject;
    lv_obj_t* it = button(pj.list, "", F20, Kind::Secondary, 244, 70);
    lv_obj_set_style_border_color(it, C(on ? col::accent : col::border), 0);
    lv_obj_set_style_border_width(it, on ? 2 : 1, 0);
    lv_obj_set_style_bg_color(it, C(on ? 0x2a2416 : col::surface), 0);
    lv_obj_t* n = btnLabel(it);
    lv_label_set_text(n, p->name.c_str());
    lv_label_set_long_mode(n, LV_LABEL_LONG_MODE_DOTS);
    oneLine(n);
    lv_obj_set_width(n, 220);
    lv_obj_set_style_text_align(n, LV_TEXT_ALIGN_LEFT, 0);
    lv_obj_align(n, LV_ALIGN_TOP_LEFT, 0, 8);
    lv_obj_t* s = label(it, F16, col::muted,
                        fmt(tr(T_PROJECT_SUB), static_cast<int>(p->parts.size()), p->piecesDone(), p->pieces()).c_str());
    lv_obj_align(s, LV_ALIGN_BOTTOM_LEFT, 0, -8);
    const std::string id = p->id;
    onEvent(it, LV_EVENT_CLICKED, [id]() {
      g.selProject = id;
      pj.sigList.clear();
    });
  }
}

void fillParts(const hmi::Project& p) {
  lv_obj_clean(pj.parts);
  if (p.parts.empty()) {
    lv_obj_t* l = label(pj.parts, F16, col::muted, tr(T_NO_PARTS));
    lv_obj_set_style_pad_all(l, 8, 0);
    return;
  }
  const hmi::CutSettings cs = p.settings();
  for (const hmi::Part& x : p.parts) {
    lv_obj_t* r = button(pj.parts, "", F20, Kind::Ghost, 384, 56);
    lv_obj_set_style_bg_color(r, C(col::bg2), 0);
    lv_obj_t* n = btnLabel(r);
    lv_label_set_text(n, x.name.c_str());
    lv_label_set_long_mode(n, LV_LABEL_LONG_MODE_DOTS);
    oneLine(n);
    lv_obj_set_width(n, 150);
    lv_obj_set_style_text_align(n, LV_TEXT_ALIGN_LEFT, 0);
    lv_obj_set_style_text_color(n, C(col::text), 0);
    lv_obj_align(n, LV_ALIGN_LEFT_MID, 0, 0);
    lv_obj_t* len = label(r, F20, col::text, num(x.length, 2).c_str());
    lv_obj_set_style_text_align(len, LV_TEXT_ALIGN_RIGHT, 0);
    lv_obj_set_width(len, 76);
    lv_obj_align(len, LV_ALIGN_LEFT_MID, 154, -8);
    const double stop = hmi::partStopPosition(x, cs);
    lv_obj_t* st = label(r, F16, col::accent, ("→ " + num(stop, 2)).c_str());
    lv_obj_set_style_text_align(st, LV_TEXT_ALIGN_RIGHT, 0);
    lv_obj_set_width(st, 76);
    lv_obj_align(st, LV_ALIGN_LEFT_MID, 154, 12);
    lv_obj_t* q = label(r, F20, col::text, fmt("×%d", x.quantity).c_str());
    lv_obj_align(q, LV_ALIGN_LEFT_MID, 248, 0);
    lv_obj_t* d = label(r, F16, x.done >= x.quantity ? col::ok : col::muted, fmt("%d/%d", x.done, x.quantity).c_str());
    lv_obj_align(d, LV_ALIGN_RIGHT_MID, 0, 0);
    const std::string pid = p.id, qid = x.id;
    onEvent(r, LV_EVENT_CLICKED, [pid, qid]() { partEditorOpen(pid, qid); });
  }
}
}  // namespace

void projectsBuild(lv_obj_t* body) {
  pj = Projects{};
  lv_obj_t* root = box(body, 712, 408);
  lv_obj_set_style_pad_hor(root, 12, 0);
  lv_obj_set_style_pad_ver(root, 8, 0);
  if (g.selProject.empty() || !g.app->projects().find(g.selProject)) {
    const auto all = g.app->projects().sorted();
    g.selProject = all.empty() ? "" : all.front()->id;
  }

  // ---------- lista proiectelor
  lv_obj_t* left = box(root, 250, 392);
  lv_obj_t* bNew = button(left, (std::string(LV_SYMBOL_PLUS "  ") + tr(T_NEW_PROJECT)).c_str(), F20, Kind::Secondary, 250, 64);
  onEvent(bNew, LV_EVENT_CLICKED, []() { newProject(); });
  pj.list = box(left, 250, 320);
  lv_obj_set_y(pj.list, 72);
  lv_obj_add_flag(pj.list, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_scroll_dir(pj.list, LV_DIR_VER);
  lv_obj_set_flex_flow(pj.list, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(pj.list, 8, 0);
  lv_obj_set_style_pad_right(pj.list, 6, 0);

  // ---------- proiectul selectat
  pj.right = card(root, 426, 392);
  lv_obj_set_pos(pj.right, 262, 0);
  lv_obj_set_style_pad_all(pj.right, 10, 0);
  pj.noSel = label(pj.right, F20, col::muted, tr(T_NO_PROJECTS));
  lv_obj_center(pj.noSel);

  pj.title = label(pj.right, F24, col::text, "");
  lv_label_set_long_mode(pj.title, LV_LABEL_LONG_MODE_DOTS);
  oneLine(pj.title);
  lv_obj_set_width(pj.title, 254);
  lv_obj_align(pj.title, LV_ALIGN_TOP_LEFT, 4, 18);
  pj.bRename = button(pj.right, LV_SYMBOL_EDIT, F24, Kind::Secondary, 64, 64);
  lv_obj_align(pj.bRename, LV_ALIGN_TOP_RIGHT, -72, 0);
  onEvent(pj.bRename, LV_EVENT_CLICKED, []() {
    hmi::Project* p = sel();
    if (!p) return;
    const std::string id = p->id;
    keyboardOpen(tr(T_PROJECT_NAME), p->name, [id](const std::string& n) {
      g.app->projects().rename(id, n);
      pj.sigList.clear();
    });
  });
  pj.bDelete = button(pj.right, LV_SYMBOL_TRASH, F24, Kind::Ghost, 64, 64);
  lv_obj_set_style_text_color(btnLabel(pj.bDelete), C(col::bad), 0);
  lv_obj_align(pj.bDelete, LV_ALIGN_TOP_RIGHT, 0, 0);
  onEvent(pj.bDelete, LV_EVENT_CLICKED, []() {
    hmi::Project* p = sel();
    if (!p) return;
    const std::string id = p->id;
    confirmOpen(fmt(tr(T_DELETE_PROJECT_Q), p->name.c_str()), tr(T_DELETE), [id]() {
      if (g.app->exec().projectId == id) g.app->stopProject();
      g.app->projects().remove(id);
      g.selProject.clear();
      const auto all = g.app->projects().sorted();
      if (!all.empty()) g.selProject = all.front()->id;
      pj.sigList.clear();
    });
  });

  lv_obj_t* srow = box(pj.right, 404, 64);
  lv_obj_set_y(srow, 72);
  const int sw = (404 - 16) / 3;
  lv_obj_t* bKerf = settingBtn(srow, tr(T_BLADE), &pj.kerfVal, sw);
  onEvent(bKerf, LV_EVENT_CLICKED, []() {
    hmi::Project* p = sel();
    if (!p) return;
    const std::string id = p->id;
    keypadOpen(tr(T_KERF_TITLE), num(p->kerf, 2), false, false, [id](double v) {
      if (v < 0.5 || v > 10) return false;
      hmi::Project* q = g.app->projects().find(id);
      if (!q) return false;
      q->kerf = hmi::roundTo(v, 2);
      g.app->projects().touch(*q);
      g.app->projects().markDirty();
      return true;
    });
  });
  lv_obj_t* bDim = settingBtn(srow, tr(T_DIM), &pj.dimVal, sw);
  lv_obj_set_x(bDim, sw + 8);
  onEvent(bDim, LV_EVENT_CLICKED, []() {
    hmi::Project* p = sel();
    if (!p) return;
    p->mode = p->mode == hmi::DimensionMode::Final ? hmi::DimensionMode::Cut : hmi::DimensionMode::Final;
    g.app->projects().touch(*p);
    g.app->projects().markDirty();
    pj.sigParts.clear();
  });
  lv_obj_t* bOrd = settingBtn(srow, tr(T_ORDER), &pj.ordVal, sw);
  lv_obj_set_x(bOrd, 2 * (sw + 8));
  onEvent(bOrd, LV_EVENT_CLICKED, []() {
    hmi::Project* p = sel();
    if (!p) return;
    int i = 0;
    while (i < 4 && kOrders[i] != p->sort) ++i;
    p->sort = kOrders[(i + 1) % 4];
    g.app->projects().touch(*p);
    g.app->projects().markDirty();
  });

  pj.parts = box(pj.right, 404, 160);
  lv_obj_set_y(pj.parts, 144);
  lv_obj_add_flag(pj.parts, LV_OBJ_FLAG_SCROLLABLE);
  lv_obj_set_scroll_dir(pj.parts, LV_DIR_VER);
  lv_obj_set_flex_flow(pj.parts, LV_FLEX_FLOW_COLUMN);
  lv_obj_set_style_pad_row(pj.parts, 6, 0);

  lv_obj_t* brow = box(pj.right, 404, 64);
  lv_obj_set_y(brow, 308);
  pj.bAdd = button(brow, (std::string(LV_SYMBOL_PLUS "  ") + tr(T_ADD_PART)).c_str(), F20, Kind::Secondary, 130, 64);
  onEvent(pj.bAdd, LV_EVENT_CLICKED, []() {
    if (sel()) partEditorOpen(g.selProject, "");
  });
  pj.bStart = button(brow, "", F20, Kind::Primary, 266, 64);
  lv_obj_set_x(pj.bStart, 138);
  onEvent(pj.bStart, LV_EVENT_CLICKED, []() {
    if (g.app->startProject(g.selProject)) show(Screen::Exec);
  });
}

void projectsUpdate(bool force) {
  const auto all = g.app->projects().sorted();
  std::string sig = g.selProject;
  for (const auto* p : all) sig += "|" + p->id + p->name + std::to_string(p->parts.size()) + "/" + std::to_string(p->piecesDone());
  if (force || sig != pj.sigList) {
    pj.sigList = sig;
    fillList();
  }
  hmi::Project* p = sel();
  const bool have = p != nullptr;
  setVisible(pj.noSel, !have);
  for (uint32_t i = 1; i < lv_obj_get_child_count(pj.right); ++i) setVisible(lv_obj_get_child(pj.right, i), have);
  if (!have) return;
  setText(pj.title, p->name);
  setText(pj.kerfVal, num(p->kerf, 2) + " mm");
  setText(pj.dimVal, p->mode == hmi::DimensionMode::Final ? tr(T_DIM_FINAL) : tr(T_DIM_CUT));
  setText(pj.ordVal, orderText(p->sort));
  std::string ps = p->id + std::to_string(static_cast<int>(p->mode)) + std::to_string(p->kerf);
  for (const auto& x : p->parts)
    ps += "|" + x.id + x.name + std::to_string(x.length) + "x" + std::to_string(x.quantity) + "/" + std::to_string(x.done) +
          std::to_string(x.bandA) + std::to_string(x.bandB);
  if (force || ps != pj.sigParts) {
    pj.sigParts = ps;
    fillParts(*p);
  }
  const bool running = g.app->exec().projectId == p->id && !g.app->execAllDone();
  setBtnText(pj.bStart, (std::string(LV_SYMBOL_PLAY "  ") + tr(running ? T_RESUME_CUT : T_START_CUT)).c_str());
  setEnabled(pj.bStart, !p->parts.empty());
}

}  // namespace ui

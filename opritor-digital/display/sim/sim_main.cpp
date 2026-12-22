// Opritor Digital HMI - simulator PC (fara SDL) pentru capturi si verificarea interfetei.
//
// * LVGL 9.5 nativ, display in memorie 800x480 RGB565 (ca panoul), ceas virtual.
// * UI-ul real (lib/ui) + nucleul real (lib/hmi_core: Link, App, proiecte) condus de un
//   controler simulat minimal (raspunde la comenzi conform PROTOCOL.md, status la 10 Hz).
// * Atingeri simulate (indev pointer) pe butoanele gasite dupa text: fluxurile trec prin
//   aceleasi callback-uri ca pe placa.
// * Dupa fiecare captura: verificarea incadrarii — orice eticheta dintr-un buton trebuie sa
//   incapa in buton, orice eticheta (fara „…” intentionat) in parintele ei; in RO si EN.
//   Iesire cu cod != 0 daca ceva nu incape.
//
//   ./hmi_sim <director_capturi>
#include <lvgl.h>
#include <zlib.h>

#include <ArduinoJson.h>

#include <cmath>
#include <cstdio>
#include <cstring>
#include <deque>
#include <functional>
#include <string>
#include <vector>

#include "App.h"
#include "ui.h"
#include "ui_int.h"

namespace {

constexpr int W = 800, H = 480;
uint16_t gFb[W * H];
uint32_t gNow = 1000;
std::string gOutDir = ".";
int gViolations = 0;
int gShots = 0;

// ------------------------------------------------------------------ PNG
void putBE(std::vector<uint8_t>& v, uint32_t x) {
  for (int i = 3; i >= 0; --i) v.push_back(static_cast<uint8_t>(x >> (8 * i)));
}
void chunk(std::vector<uint8_t>& out, const char* type, const std::vector<uint8_t>& data) {
  putBE(out, static_cast<uint32_t>(data.size()));
  std::vector<uint8_t> td(type, type + 4);
  td.insert(td.end(), data.begin(), data.end());
  out.insert(out.end(), td.begin(), td.end());
  putBE(out, static_cast<uint32_t>(crc32(0, td.data(), static_cast<uInt>(td.size()))));
}
bool writePng(const std::string& path) {
  std::vector<uint8_t> raw;
  raw.reserve((W * 3 + 1) * H);
  for (int y = 0; y < H; ++y) {
    raw.push_back(0);
    for (int x = 0; x < W; ++x) {
      const uint16_t c = gFb[y * W + x];
      const uint8_t r = static_cast<uint8_t>(((c >> 11) & 0x1F) * 255 / 31);
      const uint8_t gg = static_cast<uint8_t>(((c >> 5) & 0x3F) * 255 / 63);
      const uint8_t b = static_cast<uint8_t>((c & 0x1F) * 255 / 31);
      raw.push_back(r);
      raw.push_back(gg);
      raw.push_back(b);
    }
  }
  uLongf zlen = compressBound(static_cast<uLong>(raw.size()));
  std::vector<uint8_t> z(zlen);
  if (compress2(z.data(), &zlen, raw.data(), static_cast<uLong>(raw.size()), 9) != Z_OK) return false;
  z.resize(zlen);
  std::vector<uint8_t> png = {0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
  std::vector<uint8_t> ihdr;
  putBE(ihdr, W);
  putBE(ihdr, H);
  ihdr.insert(ihdr.end(), {8, 2, 0, 0, 0});
  chunk(png, "IHDR", ihdr);
  chunk(png, "IDAT", z);
  chunk(png, "IEND", {});
  FILE* f = fopen(path.c_str(), "wb");
  if (!f) return false;
  fwrite(png.data(), 1, png.size(), f);
  fclose(f);
  return true;
}

// ------------------------------------------------------------------ LVGL: display + atingere
void flushCb(lv_display_t* d, const lv_area_t* a, uint8_t* px) {
  const uint16_t* src = reinterpret_cast<const uint16_t*>(px);
  const int w = a->x2 - a->x1 + 1;
  for (int y = a->y1; y <= a->y2; ++y) {
    std::memcpy(&gFb[y * W + a->x1], src, static_cast<size_t>(w) * 2);
    src += w;
  }
  lv_display_flush_ready(d);
}
uint32_t tickCb() { return gNow; }

struct Touch {
  bool pressed = false;
  int x = 0, y = 0;
} gTouch;
void readCb(lv_indev_t*, lv_indev_data_t* d) {
  d->point.x = gTouch.x;
  d->point.y = gTouch.y;
  d->state = gTouch.pressed ? LV_INDEV_STATE_PRESSED : LV_INDEV_STATE_RELEASED;
}

// ------------------------------------------------------------------ controler simulat
struct SimCtl {
  hmi::App* app = nullptr;
  std::string token = "Q7K2M9X4PA";
  std::string state = "idle";
  double pos = 130, target = NAN;
  bool homed = true, confirm = false, cut = false;
  double vin = 24.2, temp = 21.5;
  std::string msg;
  int jogDir = 0;
  uint32_t lastStatus = 0;
  bool dirty = false;
  std::deque<std::string> outbox;
  std::vector<std::string> log = {"boot: power-on", "config salvata (requireConfirm=1)", "event estop hw",
                                  "reset din estop", "boot: OTA update 1.1.0"};

  void send(const JsonDocument& d) {
    std::string s;
    serializeJson(d, s);
    outbox.push_back(s);
  }
  void ack(int id, bool ok = true, const char* err = nullptr, const char* m = nullptr) {
    JsonDocument d;
    d["t"] = "ack";
    d["id"] = id;
    d["ok"] = ok;
    if (err) d["err"] = err;
    if (m) d["msg"] = m;
    send(d);
  }
  void event(const char* ev, double p) {
    JsonDocument d;
    d["t"] = "event";
    d["ev"] = ev;
    d["data"]["pos"] = p;
    send(d);
  }
  void info() {
    JsonDocument d;
    d["t"] = "info";
    d["fw"] = "1.1.0";
    d["hw"] = "A";
    d["chipId"] = "7C9EBD12";
    d["pro"] = false;
    d["proto"] = 1;
    JsonObject c = d["cfg"].to<JsonObject>();
    c["minPos"] = 130;
    c["maxPos"] = 2130;
    c["maxSpeed"] = 250;
    c["homingSpeed"] = 40;
    c["requireConfirm"] = true;
    c["units"] = "mm";
    c["installSide"] = "left";
    send(d);
  }
  void rx(const std::string& bytes) {
    if (cut) return;
    JsonDocument d;
    if (deserializeJson(d, bytes)) return;
    const std::string t = d["t"] | "";
    const int id = d["id"] | -1;
    if (t == "hello") {
      if (std::string(d["token"] | "") == token) {
        ack(id);
        info();
      } else {
        ack(id, false, "AUTH", "token invalid");
      }
    } else if (t == "ping") {
      if (id >= 0) ack(id);
    } else if (t == "move") {
      if (!homed) return ack(id, false, "NOT_HOMED");
      if (state != "idle") return ack(id, false, "BUSY");
      target = d["pos"] | 0.0;
      confirm = true;
      ack(id, true, nullptr, "asteapta confirmare");
      dirty = true;
    } else if (t == "confirm") {
      if (!confirm) return ack(id, false, "BAD_REQUEST");
      ack(id);
      pressConfirmInternal();
    } else if (t == "stop" || t == "jogStop") {
      ack(id);
      confirm = false;
      if (state == "moving" || state == "jogging") state = "idle";
      target = NAN;
      jogDir = 0;
      dirty = true;
    } else if (t == "home") {
      ack(id);
      state = "idle";
      homed = true;
      pos = 130;
      event("homed", 130);
      dirty = true;
    } else if (t == "jog") {
      ack(id);
      pos = std::fmin(2130, std::fmax(130, pos + (d["dist"] | 0.0)));
      event("arrived", pos);
      dirty = true;
    } else if (t == "jogStart") {
      ack(id);
      state = "jogging";
      jogDir = (d["dir"] | 1) > 0 ? 1 : -1;
      dirty = true;
    } else if (t == "getLog") {
      ack(id);
      JsonDocument l;
      l["t"] = "safetyLog";
      JsonArray a = l["entries"].to<JsonArray>();
      for (const auto& e : log) a.add(e);
      send(l);
    } else if (t == "estopReset") {
      ack(id);
      state = homed ? "idle" : "needsHoming";
      msg.clear();
      dirty = true;
    } else {
      ack(id);
    }
  }
  void pressConfirmInternal() {
    if (!confirm) return;
    confirm = false;
    state = "moving";
    dirty = true;
  }
  void pressConfirm() {  // butonul fizic CONFIRM
    JsonDocument d;
    d["t"] = "event";
    d["ev"] = "confirmPressed";
    d["data"]["pending"] = confirm;
    send(d);
    pressConfirmInternal();
  }
  void statusLine() {
    JsonDocument d;
    d["t"] = "status";
    d["state"] = state;
    d["pos"] = std::round(pos * 1000) / 1000;
    if (!std::isnan(target) && (confirm || state == "moving"))
      d["target"] = target;
    else
      d["target"] = nullptr;
    d["homed"] = homed;
    d["confirmRequired"] = confirm;
    d["vin"] = vin;
    d["temp"] = temp;
    if (!msg.empty()) d["msg"] = msg;
    send(d);
  }
  void tick(uint32_t now, uint32_t dtMs) {
    if (state == "moving") {
      const double step = 250.0 * dtMs / 1000.0;
      if (std::fabs(target - pos) <= step) {
        pos = target;
        state = "idle";
        event("arrived", pos);
        target = NAN;
        dirty = true;
      } else {
        pos += target > pos ? step : -step;
      }
    } else if (state == "jogging") {
      pos = std::fmin(2130, std::fmax(130, pos + jogDir * 60.0 * dtMs / 1000.0));
    }
    if (dirty || now - lastStatus >= 100) {
      dirty = false;
      lastStatus = now;
      statusLine();
    }
    // linii catre afisaj (status doar pentru clientul autentificat — simplificat)
    while (!outbox.empty()) {
      std::string l = outbox.front();
      outbox.pop_front();
      if (!cut) app->onLine(l, now);
    }
  }
};

// ------------------------------------------------------------------ platforma UI
struct SimPlatform : ui::Platform {
  ui::Settings saved;
  void saveSettings(const ui::Settings& s) override { saved = s; }
  void applyBrightness(int) override {}
  const char* version() const override { return "1.0.0"; }
};

hmi::MemoryStorage* gStorage = nullptr;
hmi::App* gApp = nullptr;
SimCtl gCtl;
SimPlatform gPlat;

void step(uint32_t ms) {
  for (uint32_t t = 0; t < ms; t += 5) {
    gNow += 5;
    gCtl.tick(gNow, 5);
    gApp->tick(gNow);
    if (gNow % 20 == 0) {
      lv_timer_handler();
      ui::update();
    }
  }
}

// ------------------------------------------------------------------ cautare dupa text + atingere
bool visible(lv_obj_t* o) {
  for (; o; o = lv_obj_get_parent(o))
    if (lv_obj_has_flag(o, LV_OBJ_FLAG_HIDDEN)) return false;
  return true;
}

lv_obj_t* buttonAncestor(lv_obj_t* o);

// eticheta dintr-un buton care contine textul; potrivirea exacta are prioritate
lv_obj_t* findLabelIn(lv_obj_t* root, const char* needle, bool exact) {
  const uint32_t n = lv_obj_get_child_count(root);
  for (uint32_t i = 0; i < n; ++i) {
    lv_obj_t* c = lv_obj_get_child(root, i);
    if (!visible(c)) continue;
    if (lv_obj_check_type(c, &lv_label_class) && buttonAncestor(c)) {
      const char* t = lv_label_get_text(c);
      if (t && (exact ? !std::strcmp(t, needle) : std::strstr(t, needle) != nullptr)) return c;
    }
    if (lv_obj_t* r = findLabelIn(c, needle, exact)) return r;
  }
  return nullptr;
}
lv_obj_t* findLabel(lv_obj_t* root, const char* needle) {
  // ferestrele modale sunt ultimele copii ale ecranului: cautam intai acolo
  const uint32_t n = lv_obj_get_child_count(root);
  for (bool exact : {true, false})
    for (uint32_t i = n; i-- > 0;) {
      lv_obj_t* c = lv_obj_get_child(root, i);
      if (!visible(c)) continue;
      if (lv_obj_t* r = findLabelIn(c, needle, exact)) return r;
    }
  return nullptr;
}

bool clickText(const char* needle) {
  lv_obj_t* l = findLabel(lv_screen_active(), needle);
  if (!l) {
    std::fprintf(stderr, "  ! nu gasesc butonul „%s”\n", needle);
    ++gViolations;
    return false;
  }
  lv_obj_t* b = l;
  while (b && !lv_obj_has_flag(b, LV_OBJ_FLAG_CLICKABLE)) b = lv_obj_get_parent(b);
  if (!b) return false;
  lv_area_t a;
  lv_obj_get_coords(b, &a);
  gTouch.x = (a.x1 + a.x2) / 2;
  gTouch.y = (a.y1 + a.y2) / 2;
  gTouch.pressed = true;
  step(80);
  gTouch.pressed = false;
  step(120);
  return true;
}

// ------------------------------------------------------------------ verificarea incadrarii
lv_obj_t* buttonAncestor(lv_obj_t* o) {
  for (lv_obj_t* p = lv_obj_get_parent(o); p; p = lv_obj_get_parent(p))
    if (lv_obj_check_type(p, &lv_button_class)) return p;
  return nullptr;
}

void checkTree(lv_obj_t* root, const std::string& shot, std::vector<std::string>& notes) {
  const uint32_t n = lv_obj_get_child_count(root);
  for (uint32_t i = 0; i < n; ++i) {
    lv_obj_t* c = lv_obj_get_child(root, i);
    if (!visible(c)) continue;
    if (lv_obj_check_type(c, &lv_label_class)) {
      const char* txt = lv_label_get_text(c);
      if (!txt || !*txt) continue;
      const lv_font_t* f = lv_obj_get_style_text_font(c, LV_PART_MAIN);
      const int32_t ls = lv_obj_get_style_text_letter_space(c, LV_PART_MAIN);
      const int32_t lsp = lv_obj_get_style_text_line_space(c, LV_PART_MAIN);
      const lv_label_long_mode_t mode = lv_label_get_long_mode(c);
      lv_area_t la, pa;
      lv_obj_get_coords(c, &la);
      lv_obj_t* parent = lv_obj_get_parent(c);
      lv_obj_get_coords(parent, &pa);
      lv_point_t sz;
      const int32_t maxW = mode == LV_LABEL_LONG_MODE_WRAP ? lv_area_get_width(&la) : LV_COORD_MAX;
      lv_text_get_size(&sz, txt, f, ls, lsp, maxW, LV_TEXT_FLAG_NONE);
      const int32_t lw = lv_area_get_width(&la);
      const bool truncatable = mode == LV_LABEL_LONG_MODE_DOTS || mode == LV_LABEL_LONG_MODE_CLIP;
      char buf[512];
      if (truncatable && sz.x > lw) {
        std::snprintf(buf, sizeof buf, "%s: text scurtat cu „…” (%d > %d px): \"%s\"", shot.c_str(), (int)sz.x, (int)lw, txt);
        notes.push_back(buf);
      }
      lv_obj_t* btn = buttonAncestor(c);
      if (btn) {
        lv_area_t ba;
        lv_obj_get_coords(btn, &ba);
        const int32_t textW = truncatable ? (sz.x < lw ? sz.x : lw) : sz.x;
        // centrul textului vizibil (eticheta poate fi mai lata decat textul)
        const lv_text_align_t al = lv_obj_get_style_text_align(c, LV_PART_MAIN);
        int32_t tx1 = la.x1;
        if (al == LV_TEXT_ALIGN_CENTER) tx1 = la.x1 + (lw - textW) / 2;
        if (al == LV_TEXT_ALIGN_RIGHT) tx1 = la.x2 - textW + 1;
        const int32_t tx2 = tx1 + textW - 1;
        const int32_t th = mode == LV_LABEL_LONG_MODE_WRAP ? sz.y : lv_area_get_height(&la);
        if (tx1 < ba.x1 + 4 || tx2 > ba.x2 - 4 || la.y1 < ba.y1 || la.y1 + th - 1 > ba.y2) {
          std::snprintf(buf, sizeof buf,
                        "%s: TEXT IESE DIN BUTON: \"%s\" text [%d..%d]x[%d..%d], buton [%d..%d]x[%d..%d]", shot.c_str(),
                        txt, (int)tx1, (int)tx2, (int)la.y1, (int)(la.y1 + th - 1), (int)ba.x1, (int)ba.x2,
                        (int)ba.y1, (int)ba.y2);
          std::fprintf(stderr, "  ! %s\n", buf);
          ++gViolations;
        }
      } else if (!truncatable && parent != lv_screen_active() && parent != lv_layer_top()) {
        // eticheta libera: textul nu trebuie sa iasa din parinte (ar fi taiat)
        const int32_t tw = mode == LV_LABEL_LONG_MODE_WRAP ? lw : sz.x;
        if (la.x1 + tw - 1 > pa.x2 + 1 || la.x1 < pa.x1 - 6 || la.y2 > pa.y2 + 1) {
          std::snprintf(buf, sizeof buf, "%s: TEXT IESE DIN CONTAINER: \"%s\" [%d..%d]x[%d..%d] in [%d..%d]x[%d..%d]",
                        shot.c_str(), txt, (int)la.x1, (int)(la.x1 + tw - 1), (int)la.y1, (int)la.y2, (int)pa.x1,
                        (int)pa.x2, (int)pa.y1, (int)pa.y2);
          std::fprintf(stderr, "  ! %s\n", buf);
          ++gViolations;
        }
      }
    }
    checkTree(c, shot, notes);
  }
}

void shot(const char* name, bool save = true) {
  step(200);
  ui::update();
  lv_timer_handler();
  lv_obj_update_layout(lv_screen_active());
  lv_refr_now(nullptr);
  std::vector<std::string> notes;
  const std::string tag = std::string(name) + (ui::lang() == ui::Lang::EN ? " [EN]" : " [RO]");
  checkTree(lv_screen_active(), tag, notes);
  for (const auto& s : notes) std::printf("  ~ %s\n", s.c_str());
  if (save) {
    const std::string path = gOutDir + "/" + name + ".png";
    if (writePng(path)) {
      ++gShots;
      std::printf("captura: %s\n", path.c_str());
    }
  } else {
    std::printf("verificat: %s\n", tag.c_str());
  }
}

// ------------------------------------------------------------------ date demonstrative
void addPart(const std::string& pid, const char* name, double len, int qty, double a = 0, double b = 0) {
  hmi::Part p;
  p.name = name;
  p.length = len;
  p.quantity = qty;
  p.bandA = a;
  p.bandB = b;
  gApp->projects().addPart(pid, p);
}

std::string seed() {
  auto& s = gApp->projects();
  const std::string p3 = s.create("Comandă Ionescu – rafturi", 2.8);
  addPart(p3, "Raft", 600, 6);
  addPart(p3, "Montant", 1800, 2);
  const std::string p2 = s.create("Dulap hol 2 uși", 3.2);
  addPart(p2, "Lateral", 2100, 2);
  addPart(p2, "Raft", 762.5, 4, 1, 0);
  addPart(p2, "Blat", 800, 1);
  const std::string p1 = s.create("Corp bucătărie 60", 3.2);
  addPart(p1, "Lateral", 720, 2, 1, 1);  // final 720, cant 1+1 => 718
  addPart(p1, "Ușă", 712, 1);
  addPart(p1, "Plintă", 594.4, 1);
  addPart(p1, "Traversă", 564, 2);
  addPart(p1, "Blat jos", 560, 1);
  addPart(p1, "Raft", 558, 2);
  return p1;
}

// ------------------------------------------------------------------ scenariul
void scenario(int lang) {
  const bool en = lang == 1;
  const auto out = [&](const char* name, bool saveEn = false) { shot(name, !en || saveEn); };

  hmi::MemoryStorage storage;
  hmi::App app(&storage);
  gStorage = &storage;
  gApp = &app;
  gCtl = SimCtl{};
  gCtl.app = &app;
  app.link().setTx([](const std::string& bytes) { gCtl.rx(bytes.substr(0, bytes.size() - 1)); });

  ui::Settings set;
  set.lang = lang;
  set.token = gCtl.token;
  set.brightness = 100;
  const std::string pid = seed();
  ui::init(&app, &gPlat, set);
  app.setToken(set.token);
  step(600);

  // fara proiect in lucru
  out(en ? "00-cutting-empty-en" : "00-debitare-fara-proiect");

  // 1) Debitare: gata de MUTĂ
  ui::show(ui::Screen::Projects);
  step(100);
  ui::g.selProject = pid;
  ui::g.force = true;
  step(100);
  clickText(en ? "Start cutting" : "Începe debitarea");
  step(200);
  out(en ? "01-cutting-en" : "01-debitare", true);

  // 2) MUTĂ -> CONFIRM
  clickText(en ? "MOVE" : "MUTĂ");
  step(300);
  out(en ? "02-cutting-confirm-en" : "02-debitare-confirmare", true);

  // 3) CONFIRM fizic -> in miscare
  gCtl.pressConfirm();
  step(1200);
  out(en ? "03-cutting-moving-en" : "03-debitare-miscare");

  // 4) ajuns; o bucata taiata
  step(2000);
  clickText(en ? "Cut done" : "Tăiat");
  step(200);
  out(en ? "04-cutting-arrived-en" : "04-debitare-ajuns", true);

  // 5) a doua bucata -> urmatoarea piesa; MUTĂ; legatura pierduta in asteptarea CONFIRM
  clickText(en ? "Cut done" : "Tăiat");
  step(200);
  clickText(en ? "MOVE" : "MUTĂ");
  step(300);
  gCtl.cut = true;
  step(1300);
  out(en ? "05-cutting-link-lost-en" : "05-debitare-legatura-pierduta");
  gCtl.cut = false;
  gCtl.confirm = false;  // controlerul anuleaza mutarea clientului deconectat
  step(1500);

  // 6) E-STOP apasat pe opritor
  gCtl.state = "estop";
  gCtl.homed = false;
  gCtl.msg = "E-STOP hardware";
  gCtl.event("estop", gCtl.pos);
  gCtl.dirty = true;
  step(300);
  out(en ? "06-cutting-estop-en" : "06-debitare-estop");
  gCtl.state = "idle";
  gCtl.homed = true;
  gCtl.msg.clear();
  gCtl.dirty = true;
  step(300);

  // 7) Manual + tastatura „Mergi la cotă”
  ui::show(ui::Screen::Manual);
  step(300);
  out(en ? "07-manual-en" : "07-manual", true);
  clickText(en ? "Go to position" : "Mergi la cotă");
  // tastare reala pe tastatura numerica: 600−2×18
  for (const char* k : {"6", "0", "0", "−", "2", "×", "1", "8"}) clickText(k);
  out(en ? "08-manual-keypad-en" : "08-manual-tastatura");
  clickText(en ? "MOVE →" : "MUTĂ →");
  step(300);
  out(en ? "09-manual-confirm-en" : "09-manual-confirmare");
  clickText(en ? "Cancel" : "Anulează");
  step(200);
  // jog tinut apasat
  gCtl.dirty = true;

  // 8) Proiecte, editor de piesa, tastatura text
  ui::show(ui::Screen::Projects);
  step(200);
  out(en ? "10-projects-en" : "10-proiecte");
  clickText(en ? "Part" : "Piesă");
  step(200);
  out(en ? "11-part-new-en" : "11-piesa-noua");
  clickText(en ? "Part 7" : "Piesa 7");
  step(200);
  out(en ? "12-keyboard-en" : "12-tastatura-text");
  ui::modalCloseAll();
  step(100);
  ui::partEditorOpen(pid, gApp->projects().find(pid)->parts[0].id);
  out(en ? "13-part-edit-en" : "13-piesa-editare");
  ui::modalCloseAll();
  step(100);
  clickText(LV_SYMBOL_TRASH);
  step(200);
  out(en ? "14-delete-confirm-en" : "14-stergere-confirmare");
  ui::modalCloseAll();

  // 9) Setari + jurnal
  ui::show(ui::Screen::Settings);
  step(400);
  out(en ? "15-settings-en" : "15-setari");
  clickText(en ? "Safety log" : "Jurnal de siguranță");
  step(400);
  out(en ? "16-safety-log-en" : "16-jurnal-siguranta");
  ui::modalCloseAll();

  // 10) token gresit / fara legatura
  gCtl.token = "ALTTOKEN99";
  app.setToken(set.token);
  step(800);
  ui::show(ui::Screen::Settings);
  step(200);
  out(en ? "17-settings-wrong-token-en" : "17-setari-token-gresit");

  // ecran nou pentru scenariul urmator (UI-ul nu mai este actualizat pana la ui::init)
  ui::modalCloseAll();
  lv_obj_t* old = lv_screen_active();
  lv_screen_load(lv_obj_create(nullptr));
  lv_obj_delete(old);
  lv_obj_clean(lv_layer_top());
}

}  // namespace

int main(int argc, char** argv) {
  if (argc > 1) gOutDir = argv[1];
  lv_init();
  lv_tick_set_cb(tickCb);
  lv_display_t* d = lv_display_create(W, H);
  lv_display_set_color_format(d, LV_COLOR_FORMAT_RGB565);
  static uint16_t buf[W * H];
  lv_display_set_buffers(d, buf, nullptr, sizeof buf, LV_DISPLAY_RENDER_MODE_FULL);
  lv_display_set_flush_cb(d, flushCb);
  lv_indev_t* in = lv_indev_create();
  lv_indev_set_type(in, LV_INDEV_TYPE_POINTER);
  lv_indev_set_read_cb(in, readCb);

  // verificarea ordinii traducerilor
  for (int i = 0; i < ui::T__COUNT; ++i)
    if (!std::strcmp(ui::tr(static_cast<ui::T>(i)), "?")) {
      std::fprintf(stderr, "traducere lipsa/ordine gresita: %d\n", i);
      return 2;
    }

  std::printf("== română ==\n");
  scenario(0);
  std::printf("== English ==\n");
  scenario(1);
  std::printf("\n%d capturi, %d probleme de incadrare\n", gShots, gViolations);
  return gViolations == 0 ? 0 : 1;
}

#include "Cutting.h"

#include <algorithm>
#include <cfloat>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>

namespace hmi {

const char* toStr(SortStrategy s) {
  switch (s) {
    case SortStrategy::LongToShort: return "longToShort";
    case SortStrategy::ShortToLong: return "shortToLong";
    case SortStrategy::MinTravel: return "minTravel";
    case SortStrategy::AsEntered: return "asEntered";
    case SortStrategy::Priority: return "priority";
  }
  return "longToShort";
}

SortStrategy parseSort(const std::string& s) {
  if (s == "shortToLong") return SortStrategy::ShortToLong;
  if (s == "minTravel") return SortStrategy::MinTravel;
  if (s == "asEntered") return SortStrategy::AsEntered;
  if (s == "priority") return SortStrategy::Priority;
  return SortStrategy::LongToShort;
}

double roundTo(double v, int decimals) {
  const double f = std::pow(10.0, decimals);
  const double sign = v > 0 ? 1.0 : (v < 0 ? -1.0 : 0.0);
  // Math.round(x) = floor(x + 0.5)
  return std::floor((v + DBL_EPSILON * sign) * f + 0.5) / f;
}

double cutLength(double length, double bandA, double bandB, DimensionMode mode, double allowance) {
  const double band = mode == DimensionMode::Final ? bandA + bandB : 0.0;
  return roundTo(length - band + allowance, 3);
}

double stopPosition(double cut, const CutSettings& s, bool useFlip) {
  return roundTo(cut + s.calibrationOffset - (useFlip ? s.flipOffset : 0.0), 3);
}

double partCutLength(const Part& p, const CutSettings& s) {
  return cutLength(p.length, p.bandA, p.bandB, s.dimensionMode, s.allowance);
}

double partStopPosition(const Part& p, const CutSettings& s) { return stopPosition(partCutLength(p, s), s, p.flip); }

SequentialPlan planSequential(double boardLength, const std::vector<double>& lengths, double kerf, double trim,
                              const CutSettings& s, double tolerance) {
  SequentialPlan plan;
  double used = trim > 0 ? trim + kerf : 0;
  for (size_t i = 0; i < lengths.size(); ++i) {
    const double len = lengths[i];
    const double remainingBefore = boardLength - used;
    bool lastWithoutKerf = false;
    double need = len + kerf;
    if (std::fabs(remainingBefore - len) <= tolerance) {
      need = remainingBefore;
      lastWithoutKerf = true;
    }
    if (need > remainingBefore + 1e-9)
      plan.fits = false;
    else
      ++plan.fitCount;
    used += need;
    SequentialCut c;
    c.index = static_cast<int>(i);
    c.length = len;
    c.position = stopPosition(len, s);
    c.boardOffset = roundTo(used - (lastWithoutKerf ? 0 : kerf), 3);
    c.remaining = roundTo(boardLength - used, 3);
    c.lastWithoutKerf = lastWithoutKerf;
    plan.cuts.push_back(c);
  }
  plan.consumed = roundTo(used, 3);
  plan.remaining = roundTo(boardLength - used, 3);
  return plan;
}

double travelDistance(const std::vector<double>& positions, double from) {
  double d = 0, cur = from;
  for (double p : positions) {
    d += std::fabs(p - cur);
    cur = p;
  }
  return roundTo(d, 3);
}

std::vector<CutStep> buildSteps(const std::vector<Part>& parts, const CutSettings& s) {
  std::vector<CutStep> out;
  for (const Part& p : parts) {
    if (p.quantity <= 0) continue;
    CutStep st;
    st.partId = p.id;
    st.name = p.name;
    st.length = p.length;
    st.cut = partCutLength(p, s);
    st.position = partStopPosition(p, s);
    st.quantity = p.quantity;
    st.done = std::min(p.done, p.quantity);
    st.priority = p.priority;
    st.flip = p.flip;
    out.push_back(st);
  }
  return out;
}

namespace {
// byPos(dir) din sequence.ts: dir*(a.position-b.position) || a.name.localeCompare(b.name)
int cmpPos(const CutStep& a, const CutStep& b, int dir) {
  const double d = dir * (a.position - b.position);
  if (d < 0) return -1;
  if (d > 0) return 1;
  return a.name.compare(b.name) < 0 ? -1 : (a.name == b.name ? 0 : 1);
}
}  // namespace

std::vector<CutStep> sortSteps(const std::vector<CutStep>& steps, SortStrategy strategy, double from) {
  std::vector<CutStep> s = steps;
  switch (strategy) {
    case SortStrategy::LongToShort:
      std::stable_sort(s.begin(), s.end(), [](const CutStep& a, const CutStep& b) { return cmpPos(a, b, -1) < 0; });
      return s;
    case SortStrategy::ShortToLong:
      std::stable_sort(s.begin(), s.end(), [](const CutStep& a, const CutStep& b) { return cmpPos(a, b, 1) < 0; });
      return s;
    case SortStrategy::Priority:
      std::stable_sort(s.begin(), s.end(), [](const CutStep& a, const CutStep& b) {
        if (a.priority != b.priority) return a.priority < b.priority;
        return cmpPos(a, b, -1) < 0;
      });
      return s;
    case SortStrategy::AsEntered: {
      std::map<long long, size_t> firstIdx;
      std::vector<size_t> order(s.size());
      for (size_t i = 0; i < s.size(); ++i) {
        const long long k = static_cast<long long>(std::floor(s[i].position * 1000 + 0.5));
        if (!firstIdx.count(k)) firstIdx[k] = i;
        order[i] = firstIdx[k];
      }
      std::vector<size_t> idx(s.size());
      for (size_t i = 0; i < idx.size(); ++i) idx[i] = i;
      std::stable_sort(idx.begin(), idx.end(), [&](size_t a, size_t b) { return order[a] < order[b]; });
      std::vector<CutStep> out;
      for (size_t i : idx) out.push_back(s[i]);
      return out;
    }
    case SortStrategy::MinTravel: {
      std::vector<CutStep> asc = s;
      std::stable_sort(asc.begin(), asc.end(), [](const CutStep& a, const CutStep& b) { return cmpPos(a, b, 1) < 0; });
      std::vector<CutStep> below, above;
      for (const auto& x : asc) (x.position < from ? below : above).push_back(x);
      std::reverse(below.begin(), below.end());
      std::vector<CutStep> downFirst = below, upFirst = above;
      downFirst.insert(downFirst.end(), above.begin(), above.end());
      upFirst.insert(upFirst.end(), below.begin(), below.end());
      return sequenceTravel(downFirst, from) <= sequenceTravel(upFirst, from) ? downFirst : upFirst;
    }
  }
  return s;
}

double sequenceTravel(const std::vector<CutStep>& steps, double from) {
  std::vector<double> p;
  p.reserve(steps.size());
  for (const auto& s : steps) p.push_back(s.position);
  return travelDistance(p, from);
}

Totals totals(const std::vector<CutStep>& steps) {
  Totals t;
  for (const auto& s : steps) {
    t.pieces += s.quantity;
    t.done += s.done;
    t.totalLength += s.cut * s.quantity;
  }
  t.remaining = t.pieces - t.done;
  return t;
}

// ---------------------------------------------------------------- expresii (expr.ts)
namespace {

struct Tok {
  enum K { Num, Op, LP, RP };
  explicit Tok(K kind) : k(kind) {}
  K k;
  double v = 0;
  char op = 0;
  std::string unit;
  bool ws = false;
};

struct ExprError {
  std::string msg;
};

double unitMm(const std::string& u) {
  if (u == "mm") return 1;
  if (u == "cm") return 10;
  if (u == "m") return 1000;
  if (u == "in" || u == "\"" || u == "\xE2\x80\xB3") return 25.4;    // ″
  if (u == "ft" || u == "'" || u == "\xE2\x80\xB2") return 304.8;    // ′
  return 1;
}

bool startsWith(const std::string& s, size_t i, const char* p) { return s.compare(i, std::strlen(p), p) == 0; }

std::vector<Tok> tokenize(const std::string& src) {
  std::vector<Tok> out;
  size_t i = 0;
  bool sawWs = false;
  auto isNumCh = [](char c) { return (c >= '0' && c <= '9') || c == '.' || c == ','; };
  while (i < src.size()) {
    const char c = src[i];
    if (c == ' ' || c == '\t') {
      sawWs = true;
      ++i;
      continue;
    }
    if (isNumCh(c)) {
      size_t j = i;
      int seps = 0;
      while (j < src.size() && isNumCh(src[j])) {
        if (src[j] == '.' || src[j] == ',') ++seps;
        ++j;
      }
      std::string raw = src.substr(i, j - i);
      std::string norm = raw;
      std::replace(norm.begin(), norm.end(), ',', '.');
      char* end = nullptr;
      const double v = std::strtod(norm.c_str(), &end);
      if (seps > 1 || norm == "." || end != norm.c_str() + norm.size() || !std::isfinite(v))
        throw ExprError{"Număr invalid: " + raw};
      i = j;
      // sufix de unitate (cu spatii optionale inainte), fara diferenta litere mari/mici
      size_t k = i;
      while (k < src.size() && (src[k] == ' ' || src[k] == '\t')) ++k;
      std::string lower;
      for (size_t q = k; q < src.size() && q < k + 2; ++q) lower.push_back(static_cast<char>(std::tolower(src[q])));
      std::string unit;
      size_t ulen = 0;
      auto isAlpha = [](char ch) { return std::isalpha(static_cast<unsigned char>(ch)) != 0; };
      if (lower.rfind("mm", 0) == 0 || lower.rfind("cm", 0) == 0 || lower.rfind("ft", 0) == 0 || lower.rfind("in", 0) == 0) {
        unit = lower.substr(0, 2);
        ulen = 2;
      } else if (!lower.empty() && lower[0] == 'm' && !(k + 1 < src.size() && isAlpha(src[k + 1]))) {
        unit = "m";
        ulen = 1;
      } else if (k < src.size() && (src[k] == '"' || src[k] == '\'')) {
        unit = std::string(1, src[k]);
        ulen = 1;
      } else if (startsWith(src, k, "\xE2\x80\xB3") || startsWith(src, k, "\xE2\x80\xB2")) {
        unit = src.substr(k, 3);
        ulen = 3;
      }
      if (ulen) i = k + ulen;
      Tok t(Tok::Num);
      t.v = v;
      t.unit = unit;
      t.ws = sawWs;
      out.push_back(t);
      sawWs = false;
      continue;
    }
    sawWs = false;
    char op = 0;
    size_t adv = 1;
    if (c == '+' || c == '-' || c == '*' || c == '/') op = c;
    else if (c == 'x' || c == 'X') op = '*';
    else if (startsWith(src, i, "\xC3\x97")) op = '*', adv = 2;              // ×
    else if (startsWith(src, i, "\xC3\xB7")) op = '/', adv = 2;              // ÷
    else if (startsWith(src, i, "\xE2\x88\x92")) op = '-', adv = 3;          // − (minus)
    if (op) {
      Tok t(Tok::Op);
      t.op = op;
      out.push_back(t);
      i += adv;
      continue;
    }
    if (c == '(' || c == ')') {
      out.push_back(Tok(c == '(' ? Tok::LP : Tok::RP));
      ++i;
      continue;
    }
    // caracter UTF-8 complet in mesaj
    size_t n = 1;
    const unsigned char uc = static_cast<unsigned char>(c);
    if (uc >= 0xF0) n = 4;
    else if (uc >= 0xE0) n = 3;
    else if (uc >= 0xC0) n = 2;
    throw ExprError{"Caracter neașteptat: " + src.substr(i, n)};
  }
  return out;
}

class Parser {
 public:
  Parser(const std::vector<Tok>& t, double defFactor) : toks_(t), def_(defFactor) {}
  double run() {
    if (toks_.empty()) throw ExprError{"Expresie goală"};
    const double r = expr(false);
    if (p_ < toks_.size()) throw ExprError{"Expresie invalidă"};
    if (!std::isfinite(r)) throw ExprError{"Rezultat invalid"};
    return r;
  }

 private:
  const Tok* peek() const { return p_ < toks_.size() ? &toks_[p_] : nullptr; }
  bool peekOp(char a, char b) const {
    const Tok* t = peek();
    return t && t->k == Tok::Op && (t->op == a || t->op == b);
  }
  double numVal(double v, const std::string& unit) const { return unit.empty() ? v * def_ : v * unitMm(unit); }

  double expr(bool scalar) {
    double v = term(scalar);
    while (peekOp('+', '-')) {
      const char op = toks_[p_++].op;
      const double r = term(scalar);
      v = op == '+' ? v + r : v - r;
    }
    return v;
  }
  double term(bool scalar) {
    double v = unary(scalar);
    while (peekOp('*', '/')) {
      const char op = toks_[p_++].op;
      const double r = unary(true);
      if (op == '*') {
        v = v * r;
      } else {
        if (r == 0) throw ExprError{"Împărțire la zero"};
        v = v / r;
      }
    }
    return v;
  }
  double unary(bool scalar) {
    if (peekOp('-', '+')) {
      const char op = toks_[p_++].op;
      const double v = unary(scalar);
      return op == '-' ? -v : v;
    }
    return primary(scalar);
  }
  double primary(bool scalar) {
    if (p_ >= toks_.size()) throw ExprError{"Expresie incompletă"};
    const Tok& t = toks_[p_++];
    if (t.k == Tok::LP) {
      const double v = expr(scalar);
      if (p_ >= toks_.size() || toks_[p_].k != Tok::RP) throw ExprError{"Lipsește „)”"};
      ++p_;
      return v;
    }
    if (t.k == Tok::Num) {
      const Tok* n1 = p_ < toks_.size() ? &toks_[p_] : nullptr;
      const Tok* sl = p_ + 1 < toks_.size() ? &toks_[p_ + 1] : nullptr;
      const Tok* n2 = p_ + 2 < toks_.size() ? &toks_[p_ + 2] : nullptr;
      auto isInt = [](double x) { return std::floor(x) == x; };
      if (t.unit.empty() && n1 && n1->k == Tok::Num && n1->ws && n1->unit.empty() && sl && sl->k == Tok::Op &&
          sl->op == '/' && n2 && n2->k == Tok::Num && isInt(n1->v) && isInt(n2->v) && isInt(t.v)) {
        p_ += 3;
        if (n2->v == 0) throw ExprError{"Împărțire la zero"};
        const double whole = t.v + n1->v / n2->v;
        return scalar && n2->unit.empty() ? whole : numVal(whole, n2->unit);
      }
      if (scalar && t.unit.empty()) return t.v;
      return numVal(t.v, t.unit);
    }
    throw ExprError{"Expresie invalidă"};
  }

  const std::vector<Tok>& toks_;
  double def_;
  size_t p_ = 0;
};

}  // namespace

ExprResult evaluate(const std::string& src, bool defaultInch) {
  ExprResult r;
  try {
    const auto toks = tokenize(src);
    Parser p(toks, defaultInch ? 25.4 : 1.0);
    r.value = p.run();
    r.ok = true;
  } catch (const ExprError& e) {
    r.err = e.msg;
  }
  return r;
}

std::string formatNumber(double v, int decimals, bool ro, bool trimZeros) {
  if (!std::isfinite(v)) return "\xE2\x80\x94";  // —
  char buf[48];
  std::snprintf(buf, sizeof buf, "%.*f", decimals, roundTo(v, decimals));
  std::string s = buf;
  if (trimZeros && s.find('.') != std::string::npos) {
    while (!s.empty() && s.back() == '0') s.pop_back();
    if (!s.empty() && s.back() == '.') s.pop_back();
  }
  if (s == "-0") s = "0";
  if (ro) std::replace(s.begin(), s.end(), '.', ',');
  return s;
}

}  // namespace hmi

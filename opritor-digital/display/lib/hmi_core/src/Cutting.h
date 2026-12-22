// Opritor Digital HMI - logica listei de debitare, portata din aplicatie
// (app/src/domain/cutting.ts, sequence.ts, expr.ts, units.ts) cu aceleasi rezultate numerice.
//
// Conventie (PROTOCOL.md): cota = distanta de la fata dintelui panzei (spre opritor) la fata
// opritorului. Piesa prinsa intre opritor si panza are exact `cota`; kerf-ul (latimea taieturii)
// se ia din partea de deseu, niciodata din piesa — kerf-ul conteaza doar la consumul de material.
#pragma once
#include <cstdint>
#include <string>
#include <vector>

namespace hmi {

enum class DimensionMode : uint8_t { Final, Cut };
enum class SortStrategy : uint8_t { LongToShort, ShortToLong, MinTravel, AsEntered, Priority };
const char* toStr(SortStrategy s);
SortStrategy parseSort(const std::string& s);

struct Part {
  std::string id;
  std::string name;
  double length = 0;  // lungimea finala introdusa (mm)
  int quantity = 1;
  int done = 0;
  double bandA = 0, bandB = 0;  // grosimea cantului la capetele A / B (mm), doar pe lungime
  int priority = 3;
  bool flip = false;
};

struct CutSettings {
  double kerf = 3.2;
  DimensionMode dimensionMode = DimensionMode::Final;
  double allowance = 0;          // adaos de prelucrare
  double calibrationOffset = 0;  // corectie per panza
  double flipOffset = 0;
};

// Rotunjire ca `round()` din units.ts (Math.round = jumatate in sus, fara zgomot binar).
double roundTo(double v, int decimals = 2);

double cutLength(double length, double bandA, double bandB, DimensionMode mode, double allowance);
double stopPosition(double cut, const CutSettings& s, bool useFlip = false);
double partCutLength(const Part& p, const CutSettings& s);
double partStopPosition(const Part& p, const CutSettings& s);

struct SequentialCut {
  int index = 0;
  double length = 0, position = 0, boardOffset = 0, remaining = 0;
  bool lastWithoutKerf = false;
};
struct SequentialPlan {
  std::vector<SequentialCut> cuts;
  double consumed = 0, remaining = 0;
  bool fits = true;
  int fitCount = 0;
};
SequentialPlan planSequential(double boardLength, const std::vector<double>& lengths, double kerf, double trim,
                              const CutSettings& s = CutSettings{0, DimensionMode::Final, 0, 0, 0},
                              double tolerance = 0.5);
double travelDistance(const std::vector<double>& positions, double from = 0);

struct CutStep {
  std::string partId, name;
  double length = 0;    // finala
  double cut = 0;       // lungimea debitata
  double position = 0;  // cota comandata
  int quantity = 0, done = 0, priority = 3;
  bool flip = false;
};

std::vector<CutStep> buildSteps(const std::vector<Part>& parts, const CutSettings& s);
std::vector<CutStep> sortSteps(const std::vector<CutStep>& steps, SortStrategy strategy, double from = 0);
double sequenceTravel(const std::vector<CutStep>& steps, double from = 0);

struct Totals {
  int pieces = 0, done = 0, remaining = 0;
  double totalLength = 0;
};
Totals totals(const std::vector<CutStep>& steps);

// Evaluator de expresii pentru introducerea cotelor (expr.ts): + - * / × ÷ x, paranteze,
// minus unar, virgula sau punct zecimal, fractii mixte ("3 1/2"), sufixe mm cm m in " ft '.
// Rezultat in mm. ok=false + err (text RO) la expresie invalida.
struct ExprResult {
  bool ok = false;
  double value = 0;
  std::string err;
};
ExprResult evaluate(const std::string& src, bool defaultInch = false);

// Formatare cu virgula zecimala (RO) sau punct (EN), zerourile finale eliminate (units.ts).
std::string formatNumber(double v, int decimals = 1, bool ro = true, bool trimZeros = true);

}  // namespace hmi

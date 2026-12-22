// Opritor Digital - incadrare pe linii pentru transporturi seriale (RS485).
// Fiecare mesaj = un obiect JSON urmat de '\n' (CRLF acceptat). Liniile peste
// kMaxLine octeti sunt respinse integral (pana la urmatorul '\n'); octetii de
// control (in afara de TAB/CR/LF) marcheaza linia ca invalida (zgomot binar).
#pragma once
#include <cstddef>
#include <cstdint>
#include <string>

namespace opritor {

class LineFramer {
 public:
  static constexpr size_t kMaxLine = 512;  // octeti, fara terminator (PROTOCOL.md, RS485)

  enum class Result : uint8_t {
    None,      // linie incompleta: mai trebuie date
    Line,      // linie completa in line()
    Oversize,  // linie > kMaxLine: aruncata
    Garbage,   // linie cu octeti de control / binari: aruncata
  };

  // Adauga un octet. Intoarce rezultatul cand se termina o linie ('\n').
  // Liniile goale (inclusiv "\r\n") sunt ignorate (Result::None).
  Result feed(uint8_t b);
  const std::string& line() const { return line_; }
  // Abandoneaza linia partiala (ex.: la deconectare / timeout).
  void reset();

 private:
  std::string buf_;
  std::string line_;
  bool overflow_ = false;
  bool garbage_ = false;
};

}  // namespace opritor

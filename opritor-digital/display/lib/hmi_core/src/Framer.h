// Opritor Digital HMI - incadrare pe linii a fluxului RS485 (PROTOCOL.md, „Transporturi”).
//
// Controlerul trimite cate un obiect JSON pe linie, terminat cu '\n' ("\r\n" acceptat).
// Liniile de la controler pot avea pana la 2048 octeti (`info`); peste limita sau cu octeti
// de control (zgomot pe magistrala) linia se arunca integral, pana la urmatorul '\n'.
// Liniile goale se ignora. Fara alocari dupa prima linie (bufferul se refoloseste).
#pragma once
#include <cstddef>
#include <cstdint>
#include <string>

namespace hmi {

class LineFramer {
 public:
  static constexpr size_t kMaxRxLine = 2048;  // linii primite de la controler
  static constexpr size_t kMaxTxLine = 512;   // linii trimise de afisaj (fara '\n')

  enum class Result : uint8_t { None, Line, Oversize, Garbage };

  explicit LineFramer(size_t maxLine = kMaxRxLine) : max_(maxLine) {}

  // Adauga un octet; intoarce Line cand s-a terminat o linie valida (in line()).
  Result feed(uint8_t b);
  const std::string& line() const { return line_; }
  void reset();

  // Statistici (diagnoza pe ecranul Setari)
  uint32_t oversize() const { return oversize_; }
  uint32_t garbage() const { return garbage_; }

 private:
  size_t max_;
  std::string buf_;
  std::string line_;
  bool overflow_ = false;
  bool bad_ = false;
  uint32_t oversize_ = 0;
  uint32_t garbage_ = 0;
};

// Verifica o linie de trimis: <= 512 octeti, fara '\n' / octeti de control.
bool txLineValid(const std::string& s);

}  // namespace hmi

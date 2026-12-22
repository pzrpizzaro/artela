#include "Framer.h"

namespace hmi {

LineFramer::Result LineFramer::feed(uint8_t b) {
  if (b == '\n') {
    Result r = Result::None;
    if (overflow_) {
      r = Result::Oversize;
      ++oversize_;
    } else if (bad_) {
      r = Result::Garbage;
      ++garbage_;
    } else {
      if (!buf_.empty() && buf_.back() == '\r') buf_.pop_back();
      if (!buf_.empty()) {
        line_.swap(buf_);
        r = Result::Line;
      }
    }
    buf_.clear();
    overflow_ = bad_ = false;
    return r;
  }
  if (overflow_) return Result::None;
  // octeti de control (in afara de TAB/CR) si 0xFF/0x7F = zgomot; UTF-8 (>= 0x80) e permis
  if ((b < 0x20 && b != '\t' && b != '\r') || b == 0x7F || b == 0xFF) bad_ = true;
  if (buf_.size() >= max_) {
    overflow_ = true;
    buf_.clear();
    return Result::None;
  }
  buf_.push_back(static_cast<char>(b));
  return Result::None;
}

void LineFramer::reset() {
  buf_.clear();
  overflow_ = bad_ = false;
}

bool txLineValid(const std::string& s) {
  if (s.empty() || s.size() > LineFramer::kMaxTxLine) return false;
  for (unsigned char c : s)
    if (c < 0x20 || c == 0x7F) return false;
  return true;
}

}  // namespace hmi

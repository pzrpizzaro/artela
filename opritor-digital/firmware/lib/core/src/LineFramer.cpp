#include "LineFramer.h"

namespace opritor {

void LineFramer::reset() {
  buf_.clear();
  overflow_ = false;
  garbage_ = false;
}

LineFramer::Result LineFramer::feed(uint8_t b) {
  if (b == '\n') {
    Result r = Result::None;
    if (overflow_) {
      r = Result::Oversize;
    } else {
      if (!buf_.empty() && buf_.back() == '\r') buf_.pop_back();
      if (garbage_) {
        r = Result::Garbage;
      } else if (!buf_.empty()) {
        line_.swap(buf_);
        r = Result::Line;
      }
    }
    reset();
    return r;
  }
  if (overflow_) return Result::None;  // se arunca pana la '\n'
  if ((b < 0x20 && b != '\t' && b != '\r') || b == 0x7f) garbage_ = true;
  if (buf_.size() >= kMaxLine) {
    overflow_ = true;
    buf_.clear();
    return Result::None;
  }
  buf_.push_back(static_cast<char>(b));
  return Result::None;
}

}  // namespace opritor

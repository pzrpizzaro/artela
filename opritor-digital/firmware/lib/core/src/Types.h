// Opritor Digital - tipuri comune (C++17 portabil, fara Arduino)
#pragma once
#include <cstdint>

namespace opritor {

enum class ErrorCode : uint8_t {
  OK = 0,
  NOT_HOMED,
  OUT_OF_RANGE,
  ESTOP,
  BUSY,
  INTERLOCK,
  BAD_REQUEST,
  FAULT,
  NOT_PRO,
  AUTH,  // extensie: client neautentificat (lipsa/eroare token in hello)
};

enum class State : uint8_t {
  Boot = 0,
  NeedsHoming,
  Homing,
  Idle,
  Moving,
  Jogging,
  EStop,
  Fault,
};

enum class EventType : uint8_t {
  Arrived,
  Homed,
  Limit,
  EStop,
  Stall,
  FollowingError,
  ConfirmPressed,
};

enum class LogLevel : uint8_t { Debug, Info, Warn, Error };

const char* to_cstr(ErrorCode e);
const char* to_cstr(State s);
const char* to_cstr(EventType e);
const char* to_cstr(LogLevel l);

}  // namespace opritor

#include "Types.h"

namespace opritor {

const char* to_cstr(ErrorCode e) {
  switch (e) {
    case ErrorCode::OK: return "OK";
    case ErrorCode::NOT_HOMED: return "NOT_HOMED";
    case ErrorCode::OUT_OF_RANGE: return "OUT_OF_RANGE";
    case ErrorCode::ESTOP: return "ESTOP";
    case ErrorCode::BUSY: return "BUSY";
    case ErrorCode::INTERLOCK: return "INTERLOCK";
    case ErrorCode::BAD_REQUEST: return "BAD_REQUEST";
    case ErrorCode::FAULT: return "FAULT";
    case ErrorCode::NOT_PRO: return "NOT_PRO";
    case ErrorCode::AUTH: return "AUTH";
  }
  return "FAULT";
}

const char* to_cstr(State s) {
  switch (s) {
    case State::Boot: return "boot";
    case State::NeedsHoming: return "needsHoming";
    case State::Homing: return "homing";
    case State::Idle: return "idle";
    case State::Moving: return "moving";
    case State::Jogging: return "jogging";
    case State::EStop: return "estop";
    case State::Fault: return "fault";
  }
  return "fault";
}

const char* to_cstr(EventType e) {
  switch (e) {
    case EventType::Arrived: return "arrived";
    case EventType::Homed: return "homed";
    case EventType::Limit: return "limit";
    case EventType::EStop: return "estop";
    case EventType::Stall: return "stall";
    case EventType::FollowingError: return "followingError";
    case EventType::ConfirmPressed: return "confirmPressed";
  }
  return "limit";
}

const char* to_cstr(LogLevel l) {
  switch (l) {
    case LogLevel::Debug: return "debug";
    case LogLevel::Info: return "info";
    case LogLevel::Warn: return "warn";
    case LogLevel::Error: return "error";
  }
  return "info";
}

}  // namespace opritor

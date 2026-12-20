#pragma once
#include "Arduino.h"
#define UPDATE_SIZE_UNKNOWN 0xFFFFFFFF
struct UpdateClass {
  bool hasError() { return false; }
  bool begin(size_t) { return true; }
  size_t write(uint8_t*, size_t n) { return n; }
  bool end(bool) { return true; }
  void abort() {}
  const char* errorString() { return ""; }
};
extern UpdateClass Update;

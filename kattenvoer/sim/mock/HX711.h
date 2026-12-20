#pragma once
#include "Arduino.h"
struct HX711 {
  void begin(int, int) {}
  bool wait_ready_timeout(unsigned long);
  long read();
};

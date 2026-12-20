#pragma once
#include "Arduino.h"
#define WL_CONNECTED 3
#define WIFI_STA 1
struct IPAddress { String toString() const { return String("192.168.1.42"); } };
struct WiFiClass {
  int status();
  int RSSI() { return -61; }
  void mode(int) {}
  void setHostname(const char*) {}
  void setAutoReconnect(bool) {}
  void begin() {}
  IPAddress localIP() { return IPAddress(); }
};
extern WiFiClass WiFi;

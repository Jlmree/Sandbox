#pragma once
#include "Arduino.h"
#include "WiFi.h"
struct WiFiManagerParameter {
  std::string v;
  WiFiManagerParameter(const char*, const char*, const char* def, int) : v(def) {}
  const char* getValue() { return v.c_str(); }
};
struct WiFiManager {
  void addParameter(WiFiManagerParameter*) {}
  void setTitle(const char*) {}
  void setConnectTimeout(int) {}
  void setConfigPortalTimeout(int) {}
  bool autoConnect(const char*) { return WiFi.status() == WL_CONNECTED; }
  bool getWiFiIsSaved() { return true; }
  void resetSettings() {}
};

#pragma once
#include "Arduino.h"
#include "WiFi.h"
struct WiFiManagerParameter {
  std::string v;
  WiFiManagerParameter(const char*, const char*, const char* def, int) : v(def) {}
  const char* getValue() { return v.c_str(); }
};
#include <functional>
#include <memory>
#include <vector>
struct WmServer { template <typename... A> void on(A...) {} void send(int, const char*, const char*) {} };
struct WiFiManager {
  std::unique_ptr<WmServer> server;
  void setMenu(std::vector<const char*>&) {}
  void setWebServerCallback(std::function<void()>) {}
  void addParameter(WiFiManagerParameter*) {}
  void setTitle(const char*) {}
  void setConnectTimeout(int) {}
  void setConfigPortalTimeout(int) {}
  bool autoConnect(const char*) { return WiFi.status() == WL_CONNECTED; }
  bool getWiFiIsSaved() { return true; }
  void resetSettings() {}
};

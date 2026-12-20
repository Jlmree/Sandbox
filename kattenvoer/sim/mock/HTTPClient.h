#pragma once
#include "Arduino.h"
#include "WiFiClientSecure.h"
int sim_ntfy_post(const char* json);
struct HTTPClient {
  bool begin(WiFiClientSecure&, const char*) { return true; }
  void addHeader(const char*, const char*) {}
  int POST(const String& body) { return sim_ntfy_post(body.c_str()); }
  void end() {}
};

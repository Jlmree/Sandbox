#pragma once
#include "Arduino.h"
#include "WiFiClientSecure.h"
int sim_ntfy_post(const char* json);
struct HTTPClient {
  bool begin(WiFiClientSecure&, const char*) { return true; }
  void addHeader(const char*, const char*) {}
  int POST(const String& body) { return sim_ntfy_post(body.c_str()); }
  void setTimeout(int) {}
  int GET() { return 404; }   // simulatie: geen prijsgegevens
  String getString() { return String(); }
  void setReuse(bool) {}
  void end() {}
};

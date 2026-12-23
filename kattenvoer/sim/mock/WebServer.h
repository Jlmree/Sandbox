#pragma once
#include "Arduino.h"
enum { HTTP_GET, HTTP_POST };
enum { UPLOAD_FILE_START, UPLOAD_FILE_WRITE, UPLOAD_FILE_END, UPLOAD_FILE_ABORTED };
struct HTTPUpload { int status; uint8_t* buf; size_t currentSize; };
struct WebServer {
  std::map<std::string, std::string> args;
  String lastBody; int lastCode = 0;
  HTTPUpload up{};
  WebServer(int) {}
  template <typename... A> void on(A...) {}
  void begin() {}
  void handleClient() {}
  void send(int c) { lastCode = c; }
  String host = "192.168.1.42";
  String hostHeader() { return host; }
  bool vreemd = false;   // true: verzoek van een andere website
  void send(int c, const char*, const String& b) { lastCode = c; lastBody = b; }
  void send_P(int c, const char*, const char* b) { lastCode = c; lastBody = String(b); }
  String arg(const char* k) { auto it = args.find(k); return it == args.end() ? String() : String(it->second); }
  std::map<std::string, std::string> headers;
  String header(const char* k) { if (std::string(k) == "X-Kv") return String(vreemd ? "" : "1"); auto it = headers.find(k); return it == headers.end() ? String() : String(it->second); }
  void collectHeaders(const char**, int) {}
  HTTPUpload& upload() { return up; }
};

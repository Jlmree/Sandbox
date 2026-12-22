#pragma once
// Nagebootste Arduino-omgeving voor de simulatie (alleen wat de firmware gebruikt).
#include <time.h>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <cstdlib>
#include <cmath>
#include <cctype>
#include <string>
#include <map>
#include <vector>
#include <algorithm>
#include <type_traits>

#define PROGMEM
#define INPUT_PULLUP 5
#define LOW 0
#define HIGH 1
inline void pinMode(int, int) {}
inline int digitalRead(int) { return HIGH; }
#define constrain(x, lo, hi) ((x) < (lo) ? (lo) : ((x) > (hi) ? (hi) : (x)))

class String {
 public:
  std::string s;
  String() {}
  String(const char* c) : s(c ? c : "") {}
  String(const std::string& x) : s(x) {}
  String(char c) : s(1, c) {}
  template <typename T, typename std::enable_if<std::is_integral<T>::value && !std::is_same<T, char>::value, int>::type = 0>
  String(T v) : s(std::to_string(v)) {}
  String(float v, int dec) { char b[48]; snprintf(b, sizeof b, "%.*f", dec, v); s = b; }
  String(double v, int dec) { char b[48]; snprintf(b, sizeof b, "%.*f", dec, v); s = b; }
  unsigned int length() const { return s.size(); }
  const char* c_str() const { return s.c_str(); }
  char operator[](unsigned int i) const { return i < s.size() ? s[i] : 0; }
  void reserve(size_t n) { s.reserve(n); }
  void trim() {
    size_t a = s.find_first_not_of(" \t\r\n");
    if (a == std::string::npos) { s.clear(); return; }
    size_t b = s.find_last_not_of(" \t\r\n");
    s = s.substr(a, b - a + 1);
  }
  String substring(unsigned int a, unsigned int b) const {
    if (a >= s.size()) return String();
    return String(s.substr(a, std::min<size_t>(b, s.size()) - a));
  }
  int indexOf(const String& x, unsigned int from = 0) const { size_t r = s.find(x.s, from); return r == std::string::npos ? -1 : (int)r; }
  int indexOf(char c, unsigned int from = 0) const { size_t r = s.find(c, from); return r == std::string::npos ? -1 : (int)r; }
  long toInt() const { return atol(s.c_str()); }
  bool startsWith(const String& x) const { return s.compare(0, x.s.size(), x.s) == 0; }
  void replace(const String& a, const String& b) { if (a.s.empty()) return; size_t p = 0; while ((p = s.find(a.s, p)) != std::string::npos) { s.replace(p, a.s.size(), b.s); p += b.s.size(); } }
  void toLowerCase() { for (auto& c : s) c = tolower((unsigned char)c); }
  String substring(unsigned int a) const { return a >= s.size() ? String() : String(s.substr(a)); }
  float toFloat() const { return (float)atof(s.c_str()); }
  String& operator+=(const String& o) { s += o.s; return *this; }
  String& operator+=(const char* o) { s += o; return *this; }
  String& operator+=(char c) { s += c; return *this; }
  bool operator==(const String& o) const { return s == o.s; }
  bool operator!=(const String& o) const { return s != o.s; }
  bool operator==(const char* o) const { return s == o; }
};
inline String operator+(const String& a, const String& b) { return String(a.s + b.s); }
inline String operator+(const String& a, const char* b) { return String(a.s + b); }
inline String operator+(const char* a, const String& b) { return String(std::string(a) + b.s); }

// Tijd en klok komen uit de simulatie
uint32_t millis();
inline void delay(uint32_t) {}
time_t sim_time(time_t*);
#define time(x) sim_time(x)
bool getLocalTime(struct tm* t, uint32_t ms = 5000);
void configTzTime(const char* tz, const char*, const char* = nullptr, const char* = nullptr);
uint32_t esp_random();

inline size_t sim_strlcpy(char* d, const char* s, size_t n) { size_t l = strlen(s); if (n) { size_t c = l >= n ? n - 1 : l; memcpy(d, s, c); d[c] = 0; } return l; }
#define strlcpy sim_strlcpy

struct SerialClass {
  void begin(int) {}
  template <typename... A> void printf(const char*, A...) {}
  void println(const char*) {}
  void println(const String&) {}
};
extern SerialClass Serial;

struct EspClass { void restart(); };
extern EspClass ESP;

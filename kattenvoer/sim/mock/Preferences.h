#pragma once
#include "Arduino.h"
// NVS-geheugen: blijft bewaard over een (gesimuleerde) herstart heen.
extern std::map<std::string, std::vector<uint8_t>> g_nvs;
extern long g_nvsWrites;
struct Preferences {
  template <typename T> void put(const char* k, const T& v) {
    auto p = (const uint8_t*)&v; g_nvs[k] = std::vector<uint8_t>(p, p + sizeof(T)); g_nvsWrites++;
  }
  template <typename T> T get(const char* k, T d) {
    auto it = g_nvs.find(k); if (it == g_nvs.end() || it->second.size() != sizeof(T)) return d;
    T v; memcpy(&v, it->second.data(), sizeof(T)); return v;
  }
  bool begin(const char*, bool) { return true; }
  void putLong(const char* k, long v) { put(k, v); }   long getLong(const char* k, long d) { return get(k, d); }
  void putFloat(const char* k, float v) { put(k, v); } float getFloat(const char* k, float d) { return get(k, d); }
  void putBool(const char* k, bool v) { put(k, v); }   bool getBool(const char* k, bool d) { return get(k, d); }
  void putInt(const char* k, int v) { put(k, v); }     int getInt(const char* k, int d) { return get(k, d); }
  void putUShort(const char* k, uint16_t v) { put(k, v); } uint16_t getUShort(const char* k, uint16_t d) { return get(k, d); }
  void putString(const char* k, const String& v) { g_nvs[k] = std::vector<uint8_t>(v.s.begin(), v.s.end()); g_nvsWrites++; }
  String getString(const char* k, const char* d) { auto it = g_nvs.find(k); if (it == g_nvs.end()) return String(d); return String(std::string(it->second.begin(), it->second.end())); }
  void putBytes(const char* k, const void* p, size_t n) { auto b = (const uint8_t*)p; g_nvs[k] = std::vector<uint8_t>(b, b + n); g_nvsWrites++; }
  size_t getBytesLength(const char* k) { auto it = g_nvs.find(k); return it == g_nvs.end() ? 0 : it->second.size(); }
  size_t getBytes(const char* k, void* p, size_t n) { auto it = g_nvs.find(k); if (it == g_nvs.end()) return 0; size_t c = std::min(n, it->second.size()); memcpy(p, it->second.data(), c); return c; }
};

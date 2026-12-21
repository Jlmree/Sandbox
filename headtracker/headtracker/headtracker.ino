// Headtracker: ESP32 + MPU-6050 (GY-521), houding als JSON-regels via USB (115200 baud) en wifi (UDP).
// VCC=3V3, GND=GND, SCL=G22, SDA=G21.
// Opdrachten: c = centreren, k = montage inleren. Alleen via USB: w<netwerk><tab><wachtwoord><enter> = wifi instellen.
// Wifi: de pc roept elke seconde "HT?" op UDP-poort 4243 (broadcast); wie roept, krijgt de metingen terug.
#include <Wire.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiUdp.h>
#include "houding.h"
#include "version.h"

const int KNOP = 0;  // BOOT
const int UDP_POORT = 4243;
Houding hoofd;
Preferences geheugen;
WiFiUDP udp;
IPAddress pcAdres;
uint16_t pcPoort = 0;       // 0 = er luistert geen pc
uint32_t pcGezien = 0;
String wifiNaam, invoer;
bool leestWifi = false, udpOpen = false;

int adres = 0, sda = 21, scl = 22, chip = -1, fouten = 0;
uint32_t vorigeMeting = 0, vorigeRegel = 0, vorigeInfo = 0, vorigePoging = 0, knopSinds = 0, hzSinds = 0;
int metingen = 0, hz = 0;
bool knopWas = false;
Vec gyro{0, 0, 0}, acc{0, 0, 0};

bool schrijf(uint8_t reg, uint8_t waarde) {
  Wire.beginTransmission(adres);
  Wire.write(reg);
  Wire.write(waarde);
  return Wire.endTransmission() == 0;
}

bool lees(uint8_t reg, uint8_t *buf, int n) {
  Wire.beginTransmission(adres);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if ((int)Wire.requestFrom((uint8_t)adres, (uint8_t)n) != n) return false;
  for (int i = 0; i < n; i++) buf[i] = Wire.read();
  return true;
}

bool probeer(int pinSda, int pinScl) {
  Wire.end();
  if (!Wire.begin(pinSda, pinScl, 400000)) return false;
  Wire.setTimeOut(20);
  for (int a : {0x68, 0x69}) {
    adres = a;
    uint8_t id;
    if (!lees(0x75, &id, 1)) continue;
    sda = pinSda; scl = pinScl; chip = id;
    bool ok = schrijf(0x6B, 0x80);     // reset
    delay(100);
    ok = schrijf(0x6B, 0x01) && ok;    // wakker, klok van de gyroscoop
    delay(20);
    ok = schrijf(0x1A, 0x03) && ok;    // ruisfilter ~44 Hz
    ok = schrijf(0x19, 0x04) && ok;    // 200 metingen/s
    ok = schrijf(0x1B, 0x08) && ok;    // +-500 graden/s
    ok = schrijf(0x1C, 0x00) && ok;    // +-2 g
    if (ok) return true;
  }
  adres = 0;
  return false;
}

// Ook met SDA en SCL omgewisseld proberen: dat is de meest gemaakte fout.
bool zoekSensor() { return probeer(21, 22) || probeer(22, 21); }

// Dezelfde regel naar USB en, als er een pc luistert, via wifi.
void stuur(const char *regel, int n) {
  if (Serial.availableForWrite() >= n) Serial.write((const uint8_t *)regel, n);
  if (pcPoort && udp.beginPacket(pcAdres, pcPoort)) {
    udp.write((const uint8_t *)regel, n);
    udp.endPacket();
  }
}

void stuurInfo() {
  char b[320];
  bool verbonden = WiFi.status() == WL_CONNECTED;
  int n = snprintf(b, sizeof b,
                   "{\"t\":\"info\",\"fw\":\"%s\",\"sensor\":%s,\"adres\":%d,\"chip\":%d,\"sda\":%d,\"scl\":%d,"
                   "\"hz\":%d,\"gekal\":%s,\"wifi\":%d,\"ip\":\"%s\"}\n",
                   FW_VERSION, adres ? "true" : "false", adres, chip, sda, scl, hz,
                   hoofd.gekalibreerd ? "true" : "false", wifiNaam.isEmpty() ? 0 : verbonden ? 2 : 1,
                   verbonden ? WiFi.localIP().toString().c_str() : "");
  if (n > 0 && n < (int)sizeof b) stuur(b, n);
}

void meld(const char *wat) {
  char b[64];
  stuur(b, snprintf(b, sizeof b, "{\"t\":\"ok\",\"wat\":\"%s\"}\n", wat));
}

void startWifi() {
  wifiNaam = geheugen.getString("ssid", "");
  if (wifiNaam.isEmpty()) { WiFi.disconnect(true); WiFi.mode(WIFI_OFF); return; }
  WiFi.mode(WIFI_STA);
  WiFi.setHostname("headtracker");
  WiFi.setSleep(false);  // lagere vertraging
  WiFi.setAutoReconnect(true);
  WiFi.begin(wifiNaam.c_str(), geheugen.getString("pass", "").c_str());
}

void bewaarWifi(const String &regel) {
  int tab = regel.indexOf('\t');
  geheugen.putString("ssid", tab < 0 ? regel : regel.substring(0, tab));
  geheugen.putString("pass", tab < 0 ? String("") : regel.substring(tab + 1));
  pcPoort = 0;
  WiFi.disconnect();
  startWifi();
  meld("wifi");
}

void centreer() { hoofd.centreer(); meld("centreer"); }
void leerMontage() { hoofd.startKnik(); meld("knik"); }

void opdracht(int c) {
  if (c == 'c') centreer();
  if (c == 'k') leerMontage();
}

void leesUsb() {
  while (Serial.available()) {
    char c = Serial.read();
    if (!leestWifi) {
      if (c == 'w') { leestWifi = true; invoer = ""; }
      else opdracht(c);
    } else if (c == '\n') { leestWifi = false; bewaarWifi(invoer); }
    else if (invoer.length() < 100) invoer += c;
  }
}

void leesWifi(uint32_t nu) {
  if (WiFi.status() != WL_CONNECTED) {
    pcPoort = 0;
    if (udpOpen) { udp.stop(); udpOpen = false; }
    return;
  }
  if (!udpOpen) udpOpen = udp.begin(UDP_POORT);
  while (udp.parsePacket() > 0) {
    char b[8] = {0};
    int n = udp.read(b, sizeof b - 1);
    if (n < 3 || strncmp(b, "HT?", 3) != 0) continue;
    pcAdres = udp.remoteIP(); pcPoort = udp.remotePort(); pcGezien = nu;
    if (n > 3) opdracht(b[3]);
  }
  if (pcPoort && nu - pcGezien > 5000) pcPoort = 0;
}

void setup() {
  Serial.setTxBufferSize(1024);
  Serial.begin(115200);
  pinMode(KNOP, INPUT_PULLUP);
  geheugen.begin("headtracker", false);
  Vec r{geheugen.getFloat("rx", 1), geheugen.getFloat("ry", 0), geheugen.getFloat("rz", 0)};
  if (lengte(r) > 0.9f && lengte(r) < 1.1f) hoofd.rechtsSensor = r;
  startWifi();
  delay(200);
  zoekSensor();
  vorigeMeting = micros();
  stuurInfo();
}

void meet() {
  uint32_t nu = micros();
  if (nu - vorigeMeting < 5000) return;
  float dt = (nu - vorigeMeting) / 1e6f;
  vorigeMeting = nu;
  uint8_t b[14];
  if (!lees(0x3B, b, 14)) {
    if (++fouten > 20) { adres = 0; fouten = 0; stuurInfo(); }
    return;
  }
  fouten = 0;
  auto w = [&](int i) { return (float)(int16_t)((b[i] << 8) | b[i + 1]); };
  acc = {w(0) / 16384, w(2) / 16384, w(4) / 16384};
  gyro = {w(8) / 65.5f, w(10) / 65.5f, w(12) / 65.5f};
  metingen++;
  if (hoofd.stap(gyro, acc, fminf(dt, 0.05f))) {
    geheugen.putFloat("rx", hoofd.rechtsSensor.x);
    geheugen.putFloat("ry", hoofd.rechtsSensor.y);
    geheugen.putFloat("rz", hoofd.rechtsSensor.z);
    meld("montage");
  }
}

void loop() {
  uint32_t nu = millis();
  if (adres) meet();
  else if (nu - vorigePoging > 1000) {
    vorigePoging = nu;
    if (zoekSensor()) { vorigeMeting = micros(); stuurInfo(); }
  }

  // BOOT: kort = centreren, 2 seconden vasthouden = montage inleren
  bool knop = digitalRead(KNOP) == LOW;
  if (knop && !knopWas) knopSinds = nu;
  if (!knop && knopWas && nu - knopSinds > 30) {
    if (nu - knopSinds > 2000) leerMontage(); else centreer();
  }
  knopWas = knop;

  leesUsb();
  leesWifi(nu);

  if (nu - hzSinds >= 1000) { hz = metingen * 1000 / (nu - hzSinds); metingen = 0; hzSinds = nu; }
  if (nu - vorigeInfo >= 2000) { vorigeInfo = nu; stuurInfo(); }
  if (adres && nu - vorigeRegel >= 20) {
    vorigeRegel = nu;
    char b[96];
    stuur(b, snprintf(b, sizeof b, "{\"t\":\"d\",\"y\":%.2f,\"p\":%.2f,\"r\":%.2f,\"s\":%d,\"k\":%d}\n",
                      hoofd.yaw, hoofd.pitch, hoofd.roll, hoofd.stil, hoofd.wachtOpKnik));
  }
}

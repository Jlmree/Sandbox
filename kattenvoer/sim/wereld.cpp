// Simulatie van een half jaar kattenvoer-weegschaal.
// De firmware (sketch.so) draait ongewijzigd; deze code speelt de buitenwereld:
// katten, baasjes, weegcellen met drift, wifi, stroom en ntfy.
//
// Bouwen en draaien: zie run.sh
#include <dlfcn.h>
#include <random>
#include <functional>
#include "mock/Arduino.h"
#include "mock/WiFi.h"
#include "mock/ESPmDNS.h"
#include "mock/Update.h"
#include "mock/HX711.h"
#include "mock/Preferences.h"

// ---------- Gedeelde objecten die de firmware gebruikt ----------
std::map<std::string, std::vector<uint8_t>> g_nvs;
long g_nvsWrites = 0;
SerialClass Serial;
EspClass ESP;
WiFiClass WiFi;
MDNSClass MDNS;
UpdateClass Update;
void EspClass::restart() {}

// ---------- Wereld ----------
const double STEP = 5.0;              // seconden per stap (= meetinterval firmware)
const int DAYS = 182;
time_t START;                         // 21 december 2026, 00:00 Nederlandse tijd
double simT = 0;                      // seconden sinds START
uint64_t bootMs = 0;                  // ms sinds laatste opstart van de ESP32
bool powered = true, wifiUp = true, timeSynced = false, hxFail = false;

std::mt19937_64 rng(20261220);
double U(double a, double b) { return std::uniform_real_distribution<double>(a, b)(rng); }
double N(double m, double s) { return std::normal_distribution<double>(m, s)(rng); }

// Fysieke toestand
double food = 0, binW = 2600, lidItem = 0, catOnBin = 0;
bool binOnScale = false, onScaleCalWeight = false;
const double TRUE_FACTOR = 21.7, TRUE_ZERO = 85230;   // eigenschappen van de echte weegcellen
double offsetDrift = 0, creep = 0, tempCal = 0;
double TEMPCO_G = 12.0, SPANCO = 0.0002, WALK = 60, CREEP = 0.003;   // 'slechte' weegcellen: SLECHT=1

double dayOf() { return simT / 86400.0; }
double temperature() {
  double d = dayOf();
  double season = 10 + 10 * (1 - cos(M_PI * d / DAYS)) / 2;            // 10 °C (winter) -> 20 °C (zomer)
  double daily = 1.5 * sin(2 * M_PI * (fmod(simT, 86400) / 86400 - 0.375));
  double heat = (d > 165 && d < 169) ? 7 : 0;                          // hittegolf
  return season + daily + heat;
}
double loadG() {
  double l = 0;
  if (binOnScale) l += binW + food + lidItem + catOnBin;
  if (onScaleCalWeight) l += 5050;   // fles water: 5 l water + 50 g fles (baasje typt 5000)
  return l;
}

// ---------- Nagebootste hardware ----------
uint32_t millis() { return (uint32_t)bootMs; }
time_t sim_time(time_t* p) {
  time_t v = timeSynced ? START + (time_t)simT : (time_t)(bootMs / 1000);
  if (p) *p = v;
  return v;
}
bool getLocalTime(struct tm* t, uint32_t) {
  if (!timeSynced) return false;
  time_t v = START + (time_t)simT; localtime_r(&v, t); return true;
}
void configTzTime(const char* tz, const char*, const char*, const char*) { setenv("TZ", tz, 1); tzset(); }
uint32_t esp_random() { return (uint32_t)rng(); }
int WiFiClass::status() { return (powered && wifiUp) ? WL_CONNECTED : 0; }

bool HX711::wait_ready_timeout(unsigned long) { return !hxFail; }
long HX711::read() {
  double T = temperature();
  double g = loadG() * (1 + SPANCO * (T - tempCal)) + offsetDrift + TEMPCO_G * (T - tempCal) + creep + N(0, 8);
  if (U(0, 1) < 1e-4) g += U(-8000, 8000);   // losse uitschieter (storing)
  return lround(TRUE_ZERO + TRUE_FACTOR * g);
}

// ---------- Firmware laden (opnieuw laden = herstart na stroomuitval) ----------
void* so = nullptr;
void (*fwSetup)(); void (*fwLoop)();
const char* (*fwAct)(const char*, const char*, const char*);
float (*fwFood)(); float (*fwTotal)(); int (*fwState)(); float (*fwAvg)(); int (*fwAvgDays)();
float (*fwDaysLeft)(); int (*fwQueue)(); const char* (*fwGet)(const char*);
std::string soPath;

void loadFirmware() {
  if (so) dlclose(so);
  so = dlopen(soPath.c_str(), RTLD_NOW | RTLD_LOCAL);
  if (!so) { fprintf(stderr, "dlopen: %s\n", dlerror()); exit(1); }
  fwSetup = (void (*)())dlsym(so, "sim_setup");
  fwLoop = (void (*)())dlsym(so, "sim_loop");
  fwAct = (const char* (*)(const char*, const char*, const char*))dlsym(so, "sim_act");
  fwFood = (float (*)())dlsym(so, "sim_food");
  fwTotal = (float (*)())dlsym(so, "sim_total");
  fwState = (int (*)())dlsym(so, "sim_state");
  fwAvg = (float (*)())dlsym(so, "sim_avg");
  fwAvgDays = (int (*)())dlsym(so, "sim_avgdays");
  fwDaysLeft = (float (*)())dlsym(so, "sim_daysleft");
  fwQueue = (int (*)())dlsym(so, "sim_queue");
  fwGet = (const char* (*)(const char*))dlsym(so, "sim_get");
}
void boot() { bootMs = 0; timeSynced = wifiUp; loadFirmware(); fwSetup(); }

// ---------- Logboek ----------
std::string stamp(double t) {
  time_t v = START + (time_t)t; struct tm tm; localtime_r(&v, &tm);
  char b[40]; strftime(b, sizeof b, "%a %d-%m %H:%M", &tm); return b;
}
struct Note { double t; std::string title, body; double trueFood, measured; };
std::vector<Note> notes;
std::vector<std::string> events;
void ev(const std::string& s) { events.push_back(stamp(simT) + "  " + s); }

std::string field(const std::string& json, const char* key) {
  std::string k = std::string("\"") + key + "\":\"";
  size_t a = json.find(k); if (a == std::string::npos) return "";
  a += k.size(); size_t b = json.find("\",\"", a); return json.substr(a, b - a);
}

// Reacties van het baasje op meldingen
std::vector<std::pair<double, std::function<void()>>> agenda;
void plan(double t, std::function<void()> f) { agenda.push_back({t, f}); }
int lowAlerts = 0;
bool forgetSecond = true, refillPlanned = false;

void refill(bool lift);
void quickLift(double secs, const std::string& why);

int sim_ntfy_post(const char* json) {
  if (!(powered && wifiUp)) return -1;
  std::string j = json;
  Note n{simT, field(j, "title"), field(j, "message"), food, fwFood ? fwFood() : 0};
  notes.push_back(n);
  // Hoe reageert het baasje?
  if (n.title == "Kattenvoer bijna op") {
    lowAlerts++;
    if (refillPlanned) ev("Dubbele bijna-op-melding (baasje had al voer gepland)");
    else if (lowAlerts == 2 && forgetSecond) { ev("Baasje vergeet de melding"); }
    else {
      refillPlanned = true;
      double when = floor(dayOf()) + (lowAlerts == 1 ? 2 : 1) + 11.0 / 24 + U(0, 0.1);
      bool lift = lowAlerts != 1;
      plan(when * 86400, [lift] { refill(lift); });
    }
  }
  if (n.title == "Kattenvoer nog steeds bijna op" && !refillPlanned) {
    refillPlanned = true;
    double when = floor(dayOf()) + 1 + 17.5 / 24;
    plan(when * 86400, [] { refill(true); });
  }
  if (n.title == "Weegschaal controleren") {
    double when = simT + U(3, 8) * 3600;
    plan(when, [] { quickLift(40, "Baasje tilt de ton op na waarschuwing"); });
  }
  return 200;
}

// ---------- Tijd laten lopen ----------
long steps = 0;
double maxAbsErr = 0; double sumAbsErr = 0; long errN = 0;
std::vector<double> relErr;
struct Hour { double t, trueFood, measured, temp; int state; };
std::vector<Hour> hourly;
double emptySince = -1, emptyTotal = 0;

void step() {
  simT += STEP;
  steps++;
  // fysica van de weegcellen
  offsetDrift += N(0, WALK / sqrt(30 * 86400 / STEP));       // random walk in g per maand
  creep += (CREEP * loadG() - creep) * STEP / (2 * 86400);    // kruip onder last (tau 2 dagen)
  // agenda
  for (size_t i = 0; i < agenda.size();) {
    if (agenda[i].first <= simT) { auto f = agenda[i].second; agenda.erase(agenda.begin() + i); f(); }
    else i++;
  }
  if (powered) {
    bootMs += (uint64_t)(STEP * 1000);
    if (wifiUp) timeSynced = true;
    fwLoop();
    static double calmSince = 0;
    if (!(binOnScale && fwState() == 0 && catOnBin == 0 && lidItem == 0)) calmSince = simT;
    if (simT - calmSince > 120 && fmod(simT, 600) < STEP) {
      double e = fwFood() - food; maxAbsErr = std::max(maxAbsErr, fabs(e)); sumAbsErr += fabs(e); errN++;
      relErr.push_back(e / std::max(1.0, food));
    }
  }
  if (fmod(simT, 3600) < STEP)
    hourly.push_back({simT, food, powered ? fwFood() : NAN, temperature(), powered ? fwState() : -1});
}
void runFor(double secs) { double end = simT + secs; while (simT < end) step(); }
void runUntil(double t) { while (simT < t) step(); }

void quickLift(double secs, const std::string& why) {
  ev(why + " (" + std::to_string((int)secs) + " s)");
  double c = catOnBin; catOnBin = 0;
  binOnScale = false; runFor(secs); binOnScale = true; catOnBin = c;
}
void refill(bool lift) {
  refillPlanned = false;
  double before = food;
  if (lift) { binOnScale = false; runFor(90); food += 12000; binOnScale = true; }
  else { for (int i = 0; i < 12; i++) { food += 1000; runFor(10); } }   // zak erin schenken, ton blijft staan
  char b[160]; snprintf(b, sizeof b, "Bijgevuld met zak van 12 kg (%s), %.1f -> %.1f kg",
                        lift ? "ton opgetild" : "ton bleef op de weegschaal", before / 1000, food / 1000);
  ev(b);
}

// ---------- Scenario ----------
struct Window { double a, b; };
bool inside(const std::vector<Window>& w, double t) { for (auto& x : w) if (t >= x.a && t < x.b) return true; return false; }

int main(int argc, char** argv) {
  soPath = argc > 1 ? argv[1] : "./sketch.so";
  if (getenv("SLECHT")) { TEMPCO_G = 40; SPANCO = 0.001; WALK = 250; CREEP = 0.02; }
  setenv("TZ", "CET-1CEST,M3.5.0,M10.5.0/3", 1); tzset();
  struct tm s{}; s.tm_year = 126; s.tm_mon = 11; s.tm_mday = 21; s.tm_isdst = -1; START = mktime(&s);

  // Eerste installatie
  tempCal = 0;
  boot();
  runFor(120);
  tempCal = temperature();
  ev(std::string("Nulpunt: ") + fwAct("tare", nullptr, nullptr));
  onScaleCalWeight = true; runFor(60);
  ev(std::string("Kalibreren met fles water (echt 5050 g, ingetypt 5000): ") + fwAct("cal", "g", "5000"));
  onScaleCalWeight = false; runFor(60);
  binOnScale = true; runFor(90);
  ev(std::string("Lege ton: ") + fwAct("bin", nullptr, nullptr));
  for (int i = 0; i < 8; i++) { food += 1000; runFor(10); }
  ev("Ton gevuld met restje van 8 kg (ton bleef staan)");
  fwAct("price", "g", "2.49");   // prijs per kg, voor de demo
  fwAct("cats", "c", "Minoes:4.3;Tijger:5.2");

  // Vaste gebeurtenissen (dag, uur)
  auto at = [](double day, double hour) { return (day + hour / 24) * 86400; };
  std::vector<Window> wifiDown = {{at(54, 18), at(56, 8)}};          // router 38 uur kapot
  for (int i = 0; i < 18; i++) { double a = U(1, DAYS) * 86400; wifiDown.push_back({a, a + U(600, 3 * 3600)}); }
  std::vector<Window> powerDown = {{at(47, 2.5), at(47, 4.5)}, {at(140, 19), at(140, 20)}};
  std::vector<Window> hxDown = {{at(85, 14), at(85, 18.5)}};
  std::vector<Window> litter = {{at(60, 10), at(62, 19)}};            // zak kattenbakkorrels van 10 kg op het deksel
  std::vector<Window> vacation = {{at(100, 0), at(107, 0)}};           // buurman voert
  struct Nap { double a, b, w; };
  std::vector<Nap> naps = {{at(40, 1.67), at(40, 5.2), 4300},          // kat slaapt 's nachts op de ton
                           {at(41, 13), at(41, 15.5), 5200},
                           {at(120, 9), at(120, 9.35), 9500}};         // beide katten tegelijk
  plan(at(30, 10), [] { quickLift(60, "Vloer dweilen, ton even opgetild"); });
  plan(at(50, 10), [] { quickLift(12, "Ton heel kort opgetild"); });
  plan(at(120, 15), [] { quickLift(60, "Ton verschoven"); });
  plan(at(75, 16), [] { food -= 1500; ev("Kind schept 1,5 kg voer uit de ton (gemorst)"); });

  // Dagelijkse voerbeurten en katten
  std::vector<std::pair<double, double>> scoops;   // tijd, gram
  std::vector<Nap> jumps;
  for (int d = 0; d < DAYS; d++) {
    if (inside(vacation, at(d, 12))) scoops.push_back({at(d, 12 + U(-1, 1)), N(115, 10)});
    else { scoops.push_back({at(d, 7.5 + U(-0.5, 0.5)), N(55, 8)}); scoops.push_back({at(d, 18 + U(-0.75, 0.75)), N(55, 8)}); }
    int k = std::poisson_distribution<int>(3)(rng);
    for (int i = 0; i < k; i++) { double a = at(d, U(7, 23)); double dur = std::min(1800.0, std::exponential_distribution<double>(1.0 / 180)(rng)); jumps.push_back({a, a + dur, U(0, 1) < 0.5 ? 4300.0 : 5200.0}); }
  }
  for (auto& n : naps) jumps.push_back(n);
  size_t si = 0;
  std::sort(scoops.begin(), scoops.end());

  bool wasPower = true, wasWifi = true, wasHx = false, wasLitter = false;
  double endT = DAYS * 86400.0;
  while (simT < endT) {
    // stroom
    bool p = !inside(powerDown, simT);
    if (p != wasPower) { ev(p ? "Stroom terug, ESP32 start opnieuw" : "Stroomuitval"); if (p) { powered = true; boot(); } else powered = false; wasPower = p; }
    bool w = !inside(wifiDown, simT);
    if (w != wasWifi) { if (simT > at(54, 17) && simT < at(56, 9)) ev(w ? "Router weer aan" : "Router kapot"); wifiUp = w; wasWifi = w; }
    bool h = inside(hxDown, simT);
    if (h != wasHx) { ev(h ? "Draadje van HX711 los" : "Draadje weer vast"); hxFail = h; wasHx = h; }
    bool l = inside(litter, simT);
    if (l != wasLitter) { ev(l ? "Zak kattenbakkorrels (10 kg) op het deksel gezet" : "Zak kattenbakkorrels weer weg"); lidItem = l ? 10000 : 0; wasLitter = l; }
    // katten
    double c = 0; for (auto& j : jumps) if (simT >= j.a && simT < j.b) c += j.w;
    catOnBin = std::min(c, 9500.0);
    // voeren
    while (si < scoops.size() && scoops[si].first <= simT) {
      double g = std::max(0.0, scoops[si].second);
      if (food < g) { if (emptySince < 0) { emptySince = simT; ev("TON LEEG: katten krijgen te weinig"); } g = food; }
      food -= g; si++;
    }
    if (emptySince >= 0 && food > 1000) { emptyTotal += simT - emptySince; emptySince = -1; }
    step();
  }

  // ---------- Verslag ----------
  printf("=== GEBEURTENISSEN ===\n"); for (auto& e : events) printf("%s\n", e.c_str());
  printf("\n=== MELDINGEN OP DE TELEFOON (%zu) ===\n", notes.size());
  for (auto& n : notes) printf("%s  [echt %.1f kg, gemeten %.1f kg]  %s: %s\n", stamp(n.t).c_str(), n.trueFood / 1000, n.measured / 1000, n.title.c_str(), n.body.c_str());
  printf("\n=== CIJFERS ===\n");
  std::vector<double> ae; for (double r : relErr) ae.push_back(fabs(r)); std::sort(ae.begin(), ae.end());
  printf("Meetfout (ton rustig, elke 10 min): gemiddeld %.0f g; 99%% van de tijd binnen %.1f%% van de echte stand\n",
         sumAbsErr / std::max(1L, errN), 100 * ae[(size_t)(ae.size() * 0.99)]);
  printf("Geleerd verbruik: %.0f g/dag (%d dagen), werkelijk ~110 g/dag\n", fwAvg(), fwAvgDays());
  printf("Tijd zonder voer: %.1f uur\n", emptyTotal / 3600);
  printf("NVS-schrijfacties: %ld (%.0f per dag)\n", g_nvsWrites, g_nvsWrites / (double)DAYS);
  printf("Eindstand: echt %.2f kg, gemeten %.2f kg\n", food / 1000, fwFood() / 1000);
  {
    FILE* dj = fopen("../dashboard/demo.json", "w");
    fprintf(dj, "{\"api\":%s,", fwGet("api"));
    fprintf(dj, "\"history\":%s,", fwGet("history"));
    fprintf(dj, "\"events\":%s}\n", fwGet("events"));
    fclose(dj);
  }
  FILE* f = fopen("uurlog.csv", "w");
  fprintf(f, "tijd,dag,echt_g,gemeten_g,temp_c,toestand\n");
  for (auto& hh : hourly) fprintf(f, "%s,%.3f,%.0f,%.0f,%.1f,%d\n", stamp(hh.t).c_str(), hh.t / 86400, hh.trueFood, hh.measured, hh.temp, hh.state);
  fclose(f);
  return 0;
}

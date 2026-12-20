// Kattenvoer-weegschaal
// ESP32 + HX711 + 4 weegcellen onder de voerton.
// Stuurt via ntfy een pushbericht als het voer bijna op is, een wekelijks
// statusbericht, en een waarschuwing als de metingen niet meer kloppen.
//
// Eerste start: de ESP32 maakt een wifi-netwerk "Kattenvoer-instellen".
// Verbind daarmee met je telefoon en kies je eigen wifi.
// Daarna: http://kattenvoer.local
//
// Tegen sensordrift:
//  - het nulpunt wordt automatisch opnieuw gezet telkens als de ton van de
//    weegschaal wordt getild (bijvoorbeeld om te vullen);
//  - dagelijkse plausibiliteitscheck tegen het normale verbruik;
//  - meldingen pas na 30 minuten aanhoudend laag (een kat op de ton telt niet).

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <Update.h>
#include <WiFiManager.h>   // bibliotheek "WiFiManager" van tzapu
#include <time.h>
#include <algorithm>
#include "HX711.h"         // bibliotheek "HX711 Arduino Library" van Bogdan Necula
#include "certs.h"
#include "version.h"
#include "types.h"

// ---------- Vaste instellingen ----------
#define HOSTNAME "kattenvoer"
const char*    AP_NAME          = "Kattenvoer-instellen";
const char*    NTFY_SERVER      = "https://ntfy.sh";
const int      PIN_HX_DT        = 16;
const int      PIN_HX_SCK       = 4;
const float    DEFAULT_THR_G    = 2000;   // standaardgrens "bijna op"
const int      STATUS_WEEKDAY   = 0;      // weekoverzicht op zondag...
const int      STATUS_HOUR      = 10;     // ...om 10:00
const int      LOW_REMIND_DAYS  = 3;
const uint32_t SAMPLE_MS        = 5000;   // elke 5 s een meting
const int      READS_PER_SAMPLE = 11;     // mediaan van 11 ruwe metingen
const float    LIFT_G           = 400;    // minder dan dit op het plateau = ton eraf (minstens; zie liftLimit())
const float    REFILL_G         = 800;    // zoveel erbij na terugzetten = bijgevuld
const uint32_t BUCKET_MS        = 300000; // metingen per 5 minuten samenvatten (laagste stand)
const int      NB               = 36;     // 36 x 5 min = 3 uur geschiedenis
const int      LOW_BUCKETS      = 6;      // 30 min aanhoudend laag voor de melding
const float    RISE_WARN_G      = 500;    // zoveel zwaarder zonder vullen = verdacht
const char*    TZ_INFO          = "CET-1CEST,M3.5.0,M10.5.0/3";

HX711 scale;
WebServer server(80);
Preferences prefs;

// ---------- Opgeslagen instellingen en toestand (NVS) ----------
struct Config {
  long   zero       = 0;      // ruwe waarde bij leeg plateau
  float  factor     = 1;      // ruwe eenheden per gram
  bool   calibrated = false;
  float  bin        = 0;      // gewicht lege ton (g)
  bool   binSet     = false;
  float  thr        = DEFAULT_THR_G;
  float  avgDaily   = 0;      // gemiddeld verbruik (g/dag)
  int    avgDays    = 0;
  float  dayRef     = -1;     // voerstand bij de vorige dagcheck
  long   dayRefAt   = 0;      // epoch van die dagcheck
  bool   lowActive  = false;
  long   lowSentAt  = 0;      // epoch van laatste "bijna op"-melding
  String topic;               // ntfy-onderwerp
} cfg;

void saveCfg() {
  prefs.putLong("zero", cfg.zero);
  prefs.putFloat("factor", cfg.factor);
  prefs.putBool("cal", cfg.calibrated);
  prefs.putFloat("bin", cfg.bin);
  prefs.putBool("binSet", cfg.binSet);
  prefs.putFloat("thr", cfg.thr);
  prefs.putFloat("avg", cfg.avgDaily);
  prefs.putInt("avgDays", cfg.avgDays);
  prefs.putFloat("dayRef", cfg.dayRef);
  prefs.putLong("dayRefAt", cfg.dayRefAt);
  prefs.putBool("low", cfg.lowActive);
  prefs.putLong("lowAt", cfg.lowSentAt);
  prefs.putString("topic", cfg.topic);
}

String randomTopic() {
  const char* abc = "abcdefghijkmnpqrstuvwxyz23456789";
  String t = "kattenvoer-";
  for (int i = 0; i < 12; i++) t += abc[esp_random() % 32];
  return t;
}

String cleanTopic(String t) {
  String o;
  t.trim();
  for (unsigned int i = 0; i < t.length(); i++) {
    char c = t[i];
    if (isalnum((unsigned char)c) || c == '-' || c == '_') o += c;
  }
  return o.substring(0, 60);
}

void loadCfg() {
  cfg.zero       = prefs.getLong("zero", 0);
  cfg.factor     = prefs.getFloat("factor", 1);
  cfg.calibrated = prefs.getBool("cal", false);
  cfg.bin        = prefs.getFloat("bin", 0);
  cfg.binSet     = prefs.getBool("binSet", false);
  cfg.thr        = prefs.getFloat("thr", DEFAULT_THR_G);
  cfg.avgDaily   = prefs.getFloat("avg", 0);
  cfg.avgDays    = prefs.getInt("avgDays", 0);
  cfg.dayRef     = prefs.getFloat("dayRef", -1);
  cfg.dayRefAt   = prefs.getLong("dayRefAt", 0);
  cfg.lowActive  = prefs.getBool("low", false);
  cfg.lowSentAt  = prefs.getLong("lowAt", 0);
  cfg.topic      = prefs.getString("topic", "");
  if (cfg.factor == 0) { cfg.factor = 1; cfg.calibrated = false; }
  if (cfg.topic.length() < 6) { cfg.topic = randomTopic(); prefs.putString("topic", cfg.topic); }
}

// ---------- Geschiedenis (blijft bewaard na stroomuitval) ----------
const int HN = 336;   // 14 dagen per uur
const int DN = 90;    // 90 dagen per dag
HourRec hours[HN]; uint16_t hHead = 0, hCount = 0;
DayRec  days[DN];  uint16_t dHead = 0, dCount = 0;

void loadHist() {
  if (prefs.getBytesLength("hours") == sizeof(hours)) {
    prefs.getBytes("hours", hours, sizeof(hours));
    hHead = prefs.getUShort("hHead", 0) % HN;
    hCount = std::min<uint16_t>(prefs.getUShort("hCount", 0), HN);
  }
  if (prefs.getBytesLength("days") == sizeof(days)) {
    prefs.getBytes("days", days, sizeof(days));
    dHead = prefs.getUShort("dHead", 0) % DN;
    dCount = std::min<uint16_t>(prefs.getUShort("dCount", 0), DN);
  }
}

uint16_t clampG(float g) { return (uint16_t)constrain(g, 0.0f, 65000.0f); }

bool timeValid() { return time(nullptr) > 1700000000; }

void addHour(float food) {
  if (!timeValid()) return;
  hours[hHead] = { (uint32_t)time(nullptr), clampG(food) };
  hHead = (hHead + 1) % HN; if (hCount < HN) hCount++;
  prefs.putBytes("hours", hours, sizeof(hours));
  prefs.putUShort("hHead", hHead); prefs.putUShort("hCount", hCount);
}

void addDay(float food, float used) {
  if (!timeValid()) return;
  days[dHead] = { (uint32_t)time(nullptr), clampG(food), (int16_t)constrain(used, -1.0f, 30000.0f) };
  dHead = (dHead + 1) % DN; if (dCount < DN) dCount++;
  prefs.putBytes("days", days, sizeof(days));
  prefs.putUShort("dHead", dHead); prefs.putUShort("dCount", dCount);
}

// ---------- Toestand in het geheugen ----------
enum State { PRESENT, LIFTED, SETTLING };
State state = PRESENT;

bool  sensorOk = false;
int   sensorFails = 0;
float ring[5]; int ringN = 0, ringPos = 0;
float totalG = 0;               // mediaan van de laatste 5 metingen
int   belowCount = 0, aboveCount = 0, settleCount = 0;
long  liftRaw[4]; float liftG[4]; int liftN = 0; bool rezeroDone = false;
float foodBeforeLift = 0;
float hourMin = 1e9;
// Per 5 minuten de laagste stand. Een kat of iets anders op de ton maakt
// hem alleen zwaarder, dus het minimum is de echte voerstand.
float buckets[NB]; int bHead = 0, bCount = 0;
float curBucketMin = 1e9, levelRef = -1, dayMin = 1e9;
// Bijvullen zonder optillen herkennen we pas na 3 uur. Zakt het gewicht binnen
// 3 dagen terug naar de oude stand, dan was het een kat of iets op het deksel.
struct { bool active; float before; uint32_t at; float dayRef; long dayRefAt; bool lowActive; long lowSentAt; } guess = {};
uint32_t hourStart = 0, bucketStart = 0, lastSample = 0, lastRetry = 0;
int   lastDailyYday = -1, lastStatusYday = -1, lastSensorWarnYday = -1;
long  lastSensorWarnMs = -1;
bool  bootMsgSent = false;
float peakFood = 0;
String lastEvent = "Opgestart";

// ---------- Hulpfuncties ----------
// Grens "ton eraf": de helft van de lege ton, zodat ook flinke drift geen verwarring geeft.
float liftLimit() { return cfg.binSet ? std::max(LIFT_G, cfg.bin / 2) : LIFT_G; }

float foodG() { return cfg.binSet ? std::max(0.0f, totalG - cfg.bin) : totalG; }

String kg(float g) {
  char b[16]; snprintf(b, sizeof(b), "%.1f kg", g / 1000.0); return String(b);
}

float daysLeft() {
  if (cfg.avgDays < 3 || cfg.avgDaily < 5) return -1;
  return foodG() / cfg.avgDaily;
}

String daysText() {
  float d = daysLeft();
  if (d < 0) return "";
  char b[48]; snprintf(b, sizeof(b), " (ongeveer %d dagen)", (int)(d + 0.5)); return String(b);
}

String jsonEscape(const String& s) {
  String o; o.reserve(s.length() + 8);
  for (unsigned int i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '"' || c == '\\') { o += '\\'; o += c; }
    else if (c == '\n') o += "\\n";
    else o += c;
  }
  return o;
}

// ---------- ntfy, met een kleine wachtrij als wifi even weg is ----------
Msg queue[6]; int queueN = 0;

bool ntfySend(const Msg& m) {
  if (WiFi.status() != WL_CONNECTED) return false;
  WiFiClientSecure client;
  client.setCACert(NTFY_CA);
  HTTPClient http;
  if (!http.begin(client, NTFY_SERVER)) return false;
  http.addHeader("Content-Type", "application/json");
  String json = "{\"topic\":\"" + cfg.topic +
                "\",\"title\":\"" + jsonEscape(m.title) +
                "\",\"message\":\"" + jsonEscape(m.body) +
                "\",\"priority\":" + String(m.prio) +
                ",\"tags\":[\"" + m.tags + "\"]}";
  int code = http.POST(json);
  http.end();
  Serial.printf("ntfy %d: %s\n", code, m.title.c_str());
  return code >= 200 && code < 300;
}

void notify(const String& title, const String& body, const char* tags, int prio = 3) {
  lastEvent = title;
  Msg m{title, body, String(tags), prio};
  if (ntfySend(m)) return;
  if (queueN < 6) queue[queueN++] = m;
}

void flushQueue() {
  while (queueN > 0) {
    if (!ntfySend(queue[0])) return;
    for (int i = 1; i < queueN; i++) queue[i - 1] = queue[i];
    queueN--;
  }
}

// ---------- Meten ----------
bool readRawMedian(long& out) {
  long v[READS_PER_SAMPLE];
  for (int i = 0; i < READS_PER_SAMPLE; i++) {
    if (!scale.wait_ready_timeout(500)) return false;
    v[i] = scale.read();
  }
  std::sort(v, v + READS_PER_SAMPLE);
  out = v[READS_PER_SAMPLE / 2];
  return true;
}

float rawToG(long raw) { return (raw - cfg.zero) / cfg.factor; }

void resetRing(float g) { for (int i = 0; i < 5; i++) ring[i] = g; ringN = 5; ringPos = 0; totalG = g; }

void pushRing(float g) {
  ring[ringPos] = g; ringPos = (ringPos + 1) % 5; if (ringN < 5) ringN++;
  float t[5]; for (int i = 0; i < ringN; i++) t[i] = ring[i];
  std::sort(t, t + ringN);
  totalG = t[ringN / 2];
}

void sensorWarning(const String& body) {
  struct tm t;
  if (timeValid() && getLocalTime(&t, 10)) {
    if (t.tm_yday == lastSensorWarnYday) return;   // hoogstens 1x per dag
    lastSensorWarnYday = t.tm_yday;
  } else {
    if (lastSensorWarnMs >= 0 && millis() - (uint32_t)lastSensorWarnMs < 86400000UL) return;
    lastSensorWarnMs = millis();
  }
  notify("Weegschaal controleren", body, "warning", 4);
}

void handleLift(long raw, float g) {
  // Ton staat eraf: wacht tot de meting stil staat en zet dan het nulpunt opnieuw.
  liftRaw[liftN % 4] = raw; liftG[liftN % 4] = g; liftN++;
  if (rezeroDone || liftN < 4) return;
  float mn = 1e9, mx = -1e9; long long sum = 0;
  for (int i = 0; i < 4; i++) { mn = std::min(mn, liftG[i]); mx = std::max(mx, liftG[i]); sum += liftRaw[i]; }
  if (mx - mn < 30 && fabs(g) < liftLimit()) {
    long newZero = (long)(sum / 4);
    float drift = (newZero - cfg.zero) / cfg.factor;
    cfg.zero = newZero; rezeroDone = true;
    prefs.putLong("zero", cfg.zero);
    lastEvent = "Nulpunt bijgesteld (" + String((int)drift) + " g drift)";
    Serial.println(lastEvent);
  }
}

void clearBuckets() { bHead = 0; bCount = 0; curBucketMin = 1e9; }

float lastBucket() { return bCount ? buckets[(bHead - 1 + NB) % NB] : foodG(); }

void refillDetected(float before, float after, bool inPlace = false) {
  guess = { inPlace, before, millis(), cfg.dayRef, cfg.dayRefAt, cfg.lowActive, cfg.lowSentAt };
  cfg.lowActive = false;
  cfg.dayRef = after; cfg.dayRefAt = timeValid() ? (long)time(nullptr) : 0;
  dayMin = 1e9; levelRef = after;
  saveCfg();
  String body = "Er kwam " + kg(after - before) + " bij. Nu " + kg(after) + " in de ton.";
  if (after - before > 16000) body += " Niet bijgevuld? Dan ligt er misschien iets op de ton.";
  notify("Kattenvoer bijgevuld", body, "cat", 2);
}

void afterPutBack() {
  float food = foodG();
  clearBuckets();
  if (food - foodBeforeLift > REFILL_G) refillDetected(foodBeforeLift, food);
  else { levelRef = food; lastEvent = "Ton teruggezet (" + kg(food) + ")"; }
}

void checkLow() {
  // Pas melden als de stand 30 minuten lang steeds onder de grens bleef.
  if (bCount < LOW_BUCKETS) return;
  for (int i = 1; i <= LOW_BUCKETS; i++) if (buckets[(bHead - i + NB) % NB] >= cfg.thr) return;
  float food = lastBucket();
  long now = time(nullptr);
  bool first = !cfg.lowActive;
  bool remind = cfg.lowActive && timeValid() && cfg.lowSentAt > 0 &&
                now - cfg.lowSentAt > (long)LOW_REMIND_DAYS * 86400;
  if (first || remind) {
    cfg.lowActive = true; cfg.lowSentAt = timeValid() ? now : 0; saveCfg();
    notify(first ? "Kattenvoer bijna op" : "Kattenvoer nog steeds bijna op",
           "Nog " + kg(food) + " in de ton" + daysText() + ". Tijd om nieuw voer te halen.",
           "cat,shopping_cart", 4);
  }
}

void closeBucket() {
  // Elke 5 minuten: laagste stand opslaan en kijken of er voer bij kwam zonder optillen.
  if (state != PRESENT || curBucketMin > 1e8 || !cfg.binSet) { curBucketMin = 1e9; return; }
  buckets[bHead] = curBucketMin; bHead = (bHead + 1) % NB; if (bCount < NB) bCount++;
  dayMin = std::min(dayMin, curBucketMin);
  curBucketMin = 1e9;
  if (bCount >= NB) {
    float w = 1e9; for (int i = 0; i < NB; i++) w = std::min(w, buckets[i]);   // 3 uur lang minstens zoveel
    if (levelRef < 0) levelRef = w;
    else if (w > levelRef + REFILL_G) refillDetected(levelRef, w, true);
    else if (w < levelRef) levelRef = w;
  }
  if (guess.active) {
    float now = buckets[(bHead - 1 + NB) % NB];
    if (millis() - guess.at > 3UL * 86400000UL) guess.active = false;      // het was echt bijvullen
    else if (now < guess.before + REFILL_G) {                               // terug naar de oude stand
      guess.active = false;
      cfg.dayRef = guess.dayRef; cfg.dayRefAt = guess.dayRefAt;
      cfg.lowActive = guess.lowActive; cfg.lowSentAt = guess.lowSentAt;
      levelRef = now; dayMin = now;
      saveCfg();
      notify("Correctie: toch niet bijgevuld", "Het extra gewicht is weer weg; er zat of lag iets op de ton. Nu " +
             kg(now) + " in de ton.", "cat", 2);
    }
  }
  checkLow();
}

void dailyCheck() {
  if (dayMin > 1e8 || !timeValid()) return;
  float day = dayMin;            // laagste stand sinds de vorige check
  long now = time(nullptr);
  float used = -1;
  if (cfg.dayRef >= 0 && cfg.dayRefAt > 0) {
    float days = (now - cfg.dayRefAt) / 86400.0f;
    if (days < 0.5f) return;     // net bijgevuld of opgestart: morgen pas vergelijken
    float delta = cfg.dayRef - day;
    float rate = delta / days;   // verbruik per dag, ook als er een check is overgeslagen
    if (delta < -RISE_WARN_G) {
      sensorWarning("De weegschaal geeft " + kg(-delta) + " meer aan dan gisteren, zonder dat er voer bij kwam. "
                    "Ligt er iets op de ton? Zo niet, til de ton een halve minuut op: dan ijkt hij zichzelf opnieuw.");
    } else if (cfg.avgDays >= 3 && rate > std::max(3 * cfg.avgDaily, 700.0f)) {
      sensorWarning("Er is " + kg(delta) + " voer verdwenen, veel meer dan normaal (" + String((int)cfg.avgDaily) +
                    " g per dag). Gemorst of iets van de ton gehaald? Zo niet, til de ton een halve minuut op: dan ijkt hij zichzelf opnieuw.");
    } else if (delta >= 0) {
      cfg.avgDaily = cfg.avgDays == 0 ? rate : 0.7f * cfg.avgDaily + 0.3f * rate;
      cfg.avgDays++;
      used = rate;
    }
  }
  cfg.dayRef = day; cfg.dayRefAt = now; dayMin = 1e9;
  saveCfg();
  addDay(day, used);
}

void timedTasks() {
  struct tm t;
  if (!timeValid() || !getLocalTime(&t, 10)) return;
  if (t.tm_hour == 3 && t.tm_yday != lastDailyYday && state == PRESENT) {
    lastDailyYday = t.tm_yday;
    dailyCheck();
  }
  if (t.tm_wday == STATUS_WEEKDAY && t.tm_hour == STATUS_HOUR && t.tm_yday != lastStatusYday) {
    lastStatusYday = t.tm_yday;
    String body = "Nog " + kg(foodG()) + " in de ton" + daysText() + ".";
    if (cfg.avgDays >= 3) body += " Verbruik: " + String((int)cfg.avgDaily) + " g per dag.";
    notify("Kattenvoer: weekoverzicht", body, "cat", 2);
  }
}

void takeSample() {
  long raw;
  if (!readRawMedian(raw)) {
    sensorOk = false;
    if (++sensorFails == 12) sensorWarning("De weegsensor (HX711) reageert al een minuut niet. Controleer de draadjes tussen de weegcellen, de HX711 en de ESP32.");
    return;
  }
  sensorOk = true; sensorFails = 0;
  if (!cfg.calibrated) return;

  float g = rawToG(raw);

  switch (state) {
    case PRESENT:
      pushRing(g);
      if (g < liftLimit()) {
        if (++belowCount >= 3) {
          state = LIFTED; liftN = 0; rezeroDone = false; aboveCount = 0;
          foodBeforeLift = lastBucket();
          lastEvent = "Ton van de weegschaal getild";
        }
      } else {
        belowCount = 0;
        curBucketMin = std::min(curBucketMin, foodG());
        hourMin = std::min(hourMin, foodG());
        peakFood = std::max(peakFood, foodG());
      }
      break;

    case LIFTED:
      if (g > liftLimit()) {
        if (++aboveCount >= 3) { state = SETTLING; settleCount = 0; }
      } else {
        aboveCount = 0;
        handleLift(raw, g);
      }
      break;

    case SETTLING:   // 30 s laten uitslingeren na het terugzetten
      if (g < liftLimit()) { state = LIFTED; aboveCount = 0; break; }
      if (++settleCount >= 6) {
        resetRing(g); belowCount = 0; state = PRESENT;
        if (cfg.binSet) afterPutBack();
      }
      break;
  }
}

// ---------- Webpagina ----------
const char PAGE[] PROGMEM = R"HTML(<!doctype html><html lang="nl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kattenvoer</title><style>
:root{--a:#d98b3a;--bg:#faf7f2;--c:#fff;--t:#222;--m:#777;--l:#eee}
@media(prefers-color-scheme:dark){:root{--bg:#1c1a17;--c:#2a2723;--t:#eee;--m:#aaa;--l:#3a3631}}
body{font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;padding:16px;background:var(--bg);color:var(--t)}
h1{font-size:1.4em;margin:.2em 0}h2{font-size:1.05em;margin:0 0 8px}.big{font-size:3em;font-weight:700;margin:.1em 0}
.card{background:var(--c);border-radius:12px;padding:14px 16px;margin:12px 0;box-shadow:0 1px 3px #0002}
.bar{height:14px;background:var(--l);border-radius:7px;overflow:hidden}.bar div{height:100%;background:var(--a)}
.low .bar div{background:#c0392b}.muted{color:var(--m)}a{color:var(--a)}
button{font-size:1em;padding:9px 14px;border:0;border-radius:8px;background:var(--a);color:#fff;margin:4px 0;cursor:pointer}
button.sec{background:#888}input{font-size:1em;padding:8px;width:110px;border:1px solid #999;border-radius:8px;background:var(--c);color:var(--t)}
input.w{width:100%;box-sizing:border-box}td{padding:2px 8px 2px 0}ol{padding-left:20px}li{margin:8px 0}
svg{width:100%;height:auto;display:block}svg text{fill:var(--m);font-size:10px}
.tabs button{background:var(--l);color:var(--t);padding:6px 10px;font-size:.9em}.tabs button.on{background:var(--a);color:#fff}
details summary{cursor:pointer;font-weight:600}
</style></head><body>
<h1>🐱 Kattenvoer</h1>
<div class="card" id="main"><div class="big" id="food">…</div><div class="bar"><div id="fill" style="width:0"></div></div>
<p id="sub" class="muted"></p></div>

<div class="card"><h2>Verloop</h2>
<div class="tabs"><button id="t1" class="on" onclick="tab(1)">14 dagen</button> <button id="t2" onclick="tab(2)">Verbruik per dag</button></div>
<div id="chart" class="muted" style="margin-top:8px">Nog geen gegevens. Na een uur verschijnt hier de eerste meting.</div></div>

<div class="card"><table id="info"></table></div>

<div class="card"><h2>Meldingen op je telefoon</h2>
Installeer de app <b>ntfy</b> en abonneer je op dit onderwerp:<br>
<input id="topic" class="w"><br>
<a id="sublink" href="#">Abonneren in de ntfy-app</a><br>
<button onclick="act('topic','&t='+encodeURIComponent(v('topic')))">Onderwerp opslaan</button>
<button class="sec" onclick="act('test')">Testmelding sturen</button></div>

<div class="card"><details id="setup"><summary>Weegschaal instellen</summary>
<ol>
<li>Plateau leeg (geen ton erop):<br><button onclick="act('tare')">Nulpunt zetten</button></li>
<li>Zet iets met bekend gewicht erop (bijv. een fles met 5 liter water ≈ 5000 g):<br>
<input id="cal" type="number" value="5000"> g <button onclick="act('cal','&g='+v('cal'))">Kalibreren</button></li>
<li>Zet de <b>lege</b> ton erop:<br><button onclick="act('bin')">Dit is de lege ton</button></li>
<li>Vul de ton. Klaar!</li></ol>
Melding onder <input id="thr" type="number"> g <button onclick="act('thr','&g='+v('thr'))">Opslaan</button><br>
<button class="sec" onclick="if(confirm('Gemiddeld verbruik wissen?'))act('resetavg')">Verbruik wissen</button>
<button class="sec" onclick="if(confirm('Wifi-instellingen wissen? De weegschaal start daarna het netwerk Kattenvoer-instellen.'))act('wifireset')">Wifi opnieuw instellen</button>
</details></div>

<div class="card"><h2>Software</h2>
<span class="muted">Versie <span id="ver"></span></span> <span id="upd"></span>
<details style="margin-top:8px"><summary class="muted">Handmatig bijwerken</summary>
<input type="file" id="fw" accept=".bin"> <button class="sec" onclick="upload()">Uploaden</button></details></div>

<script>
const FW='https://jlmree.github.io/Sandbox/kattenvoer/firmware/';
const $=id=>document.getElementById(id),v=id=>$(id).value;let first=true,cur=null,hist=null,view=1;
async function act(a,x=''){const r=await fetch('/act?do='+a+x,{method:'POST'});alert(await r.text());load()}
async function load(){try{const d=await (await fetch('/api')).json();cur=d;
const f=$('food');
if(!d.sensorOk)f.textContent='Sensor?';else if(!d.calibrated)f.textContent='Niet gekalibreerd';
else f.textContent=(d.food/1000).toFixed(1)+' kg';
const cap=Math.max(d.peak,d.food,1);$('fill').style.width=Math.min(100,100*d.food/cap)+'%';
$('main').className='card'+(d.food<d.thr?' low':'');
$('sub').textContent=(d.days>=0?'Nog ongeveer '+Math.round(d.days)+' dagen. ':'')+'Laatste: '+d.event;
if(first){$('thr').value=d.thr;$('topic').value=d.topic;$('ver').textContent=d.version;
 $('sublink').href='ntfy://ntfy.sh/'+d.topic;if(!d.calibrated||!d.binSet)$('setup').open=true;first=false;checkUpdate()}
const rows=[['Totaal op plateau',(d.total/1000).toFixed(2)+' kg'],['Lege ton',d.binSet?(d.bin/1000).toFixed(2)+' kg':'nog niet ingesteld'],
['Status',{0:'Ton staat erop',1:'Ton eraf',2:'Ton net teruggezet'}[d.state]],
['Verbruik',d.avgDays>=3?d.avg.toFixed(0)+' g/dag':'nog aan het leren ('+d.avgDays+'/3 dagen)'],
['Bijna-op-melding',d.low?'verstuurd':'nee'],['Wifi',d.rssi+' dBm'],['Meldingen in wachtrij',d.queue]];
$('info').innerHTML=rows.map(r=>'<tr><td class="muted">'+r[0]+'</td><td>'+r[1]+'</td></tr>').join('');
}catch(e){}}
async function loadHist(){try{hist=await (await fetch('/history')).json();draw()}catch(e){}}
function tab(n){view=n;$('t1').className=n==1?'on':'';$('t2').className=n==2?'on':'';draw()}
function draw(){if(!hist)return;const W=520,H=200,L=34,B=20,el=$('chart');
const pts=view==1?hist.h.map(r=>[r[0],r[1]]):hist.d.filter(r=>r[2]>=0).slice(-30).map(r=>[r[0],r[2]]);
if(pts.length<2){el.textContent=view==1?'Nog te weinig metingen.':'Na een paar dagen verschijnt hier het verbruik.';return}
const t0=pts[0][0],t1=pts[pts.length-1][0];const ymax=Math.max(...pts.map(p=>p[1]),view==1&&cur?cur.thr:0)*1.1||1;
const x=t=>L+(W-L-6)*(t-t0)/Math.max(1,t1-t0),y=g=>H-B-(H-B-8)*g/ymax,unit=view==1?1000:1;
let s='<svg viewBox="0 0 '+W+' '+H+'">';
for(let i=0;i<=4;i++){const g=ymax*i/4;s+='<line x1="'+L+'" x2="'+W+'" y1="'+y(g)+'" y2="'+y(g)+'" stroke="currentColor" opacity=".12"/>';
 s+='<text x="'+(L-4)+'" y="'+(y(g)+3)+'" text-anchor="end">'+(g/unit).toFixed(view==1?1:0)+'</text>'}
const days=Math.round((t1-t0)/86400),step=Math.max(1,Math.ceil(days/7));
for(let t=t0;t<=t1;t+=86400*step){const dt=new Date(t*1000);s+='<text x="'+x(t)+'" y="'+(H-5)+'" text-anchor="middle">'+dt.getDate()+'/'+(dt.getMonth()+1)+'</text>'}
if(view==1){if(cur)s+='<line x1="'+L+'" x2="'+W+'" y1="'+y(cur.thr)+'" y2="'+y(cur.thr)+'" stroke="#c0392b" stroke-dasharray="4 4"/>';
 s+='<polyline fill="none" stroke="#d98b3a" stroke-width="2" points="'+pts.map(p=>x(p[0]).toFixed(1)+','+y(p[1]).toFixed(1)).join(' ')+'"/>'}
else{const bw=Math.max(3,(W-L)/pts.length*.7);pts.forEach(p=>{s+='<rect x="'+(x(p[0])-bw/2)+'" y="'+y(p[1])+'" width="'+bw+'" height="'+(H-B-y(p[1]))+'" fill="#d98b3a" rx="2"/>'})}
el.innerHTML=s+'</svg><div class="muted" style="font-size:.85em">'+(view==1?'Voer in de ton (kg); rode lijn = meldingsgrens':'Verbruik per dag (gram)')+'</div>'}
async function checkUpdate(){try{const r=await (await fetch(FW+'version.json',{cache:'no-store'})).json();
if(r.version&&r.version!==cur.version)$('upd').innerHTML='· <button onclick="ota()">Bijwerken naar '+r.version+'</button>';
else $('upd').innerHTML='· <span class="muted">up-to-date</span>'}catch(e){$('upd').innerHTML=''}}
async function send(blob){$('upd').textContent='· Bezig met bijwerken… niet uitzetten';const fd=new FormData();fd.append('firmware',blob,'kattenvoer.bin');
const r=await fetch('/update',{method:'POST',body:fd});$('upd').textContent='· '+await r.text();if(r.ok)setTimeout(()=>location.reload(),15000)}
async function ota(){if(!confirm('Nieuwe versie installeren? De weegschaal herstart daarna.'))return;
try{$('upd').textContent='· Downloaden…';const b=await (await fetch(FW+'kattenvoer-update.bin',{cache:'no-store'})).blob();await send(b)}catch(e){$('upd').textContent='· Mislukt: '+e}}
function upload(){const f=$('fw').files[0];if(f)send(f)}
load();loadHist();setInterval(load,5000);setInterval(loadHist,600000);
</script></body></html>)HTML";

void handleApi() {
  String j = "{";
  j += "\"sensorOk\":" + String(sensorOk ? "true" : "false");
  j += ",\"calibrated\":" + String(cfg.calibrated ? "true" : "false");
  j += ",\"total\":" + String(totalG, 0);
  j += ",\"food\":" + String(foodG(), 0);
  j += ",\"peak\":" + String(std::max(peakFood, cfg.thr * 4), 0);
  j += ",\"bin\":" + String(cfg.bin, 0);
  j += ",\"binSet\":" + String(cfg.binSet ? "true" : "false");
  j += ",\"thr\":" + String(cfg.thr, 0);
  j += ",\"state\":" + String((int)state);
  j += ",\"avg\":" + String(cfg.avgDaily, 1);
  j += ",\"avgDays\":" + String(cfg.avgDays);
  j += ",\"days\":" + String(daysLeft(), 1);
  j += ",\"low\":" + String(cfg.lowActive ? "true" : "false");
  j += ",\"rssi\":" + String(WiFi.RSSI());
  j += ",\"queue\":" + String(queueN);
  j += ",\"topic\":\"" + jsonEscape(cfg.topic) + "\"";
  j += ",\"version\":\"" FW_VERSION "\"";
  j += ",\"event\":\"" + jsonEscape(lastEvent) + "\"}";
  server.send(200, "application/json", j);
}

void handleHistory() {
  String j; j.reserve(12000);
  j = "{\"h\":[";
  for (int i = 0; i < hCount; i++) {
    const HourRec& r = hours[(hHead - hCount + i + HN) % HN];
    if (i) j += ',';
    j += '['; j += String(r.t); j += ','; j += String(r.g); j += ']';
  }
  j += "],\"d\":[";
  for (int i = 0; i < dCount; i++) {
    const DayRec& r = days[(dHead - dCount + i + DN) % DN];
    if (i) j += ',';
    j += '['; j += String(r.t); j += ','; j += String(r.g); j += ','; j += String(r.used); j += ']';
  }
  j += "]}";
  server.send(200, "application/json", j);
}

void handleAct() {
  String a = server.arg("do");
  float g = server.arg("g").toFloat();
  long raw = 0;
  if ((a == "tare" || a == "cal") && !readRawMedian(raw)) { server.send(500, "text/plain", "Sensor reageert niet."); return; }

  if (a == "tare") {
    cfg.zero = raw; saveCfg(); resetRing(0);
    server.send(200, "text/plain", "Nulpunt gezet.");
  } else if (a == "cal") {
    if (g < 100) { server.send(400, "text/plain", "Gebruik een gewicht van minstens 100 g (liefst een paar kilo)."); return; }
    float f = (raw - cfg.zero) / g;
    if (fabs(f) < 1) { server.send(400, "text/plain", "Te weinig verschil gemeten. Staat het gewicht erop en is het nulpunt eerst gezet?"); return; }
    cfg.factor = f; cfg.calibrated = true; saveCfg(); resetRing(g); state = PRESENT;
    server.send(200, "text/plain", "Gekalibreerd.");
  } else if (a == "bin") {
    if (!cfg.calibrated) { server.send(400, "text/plain", "Eerst kalibreren."); return; }
    cfg.bin = totalG; cfg.binSet = true; cfg.dayRef = -1; cfg.lowActive = false; levelRef = -1; clearBuckets(); saveCfg();
    server.send(200, "text/plain", "Lege ton: " + kg(cfg.bin) + ". Vul hem nu maar.");
  } else if (a == "thr") {
    if (g < 100) { server.send(400, "text/plain", "Ongeldige waarde."); return; }
    cfg.thr = g; saveCfg();
    server.send(200, "text/plain", "Grens opgeslagen: " + kg(g) + ".");
  } else if (a == "topic") {
    String t = cleanTopic(server.arg("t"));
    if (t.length() < 6) { server.send(400, "text/plain", "Gebruik minstens 6 tekens (letters, cijfers, - of _)."); return; }
    cfg.topic = t; saveCfg();
    server.send(200, "text/plain", "Onderwerp opgeslagen: " + t);
  } else if (a == "test") {
    Msg m{"Testmelding", "De kattenvoer-weegschaal werkt. Nu: " + kg(foodG()) + ".", "cat", 3};
    server.send(200, "text/plain", ntfySend(m) ? "Verstuurd, kijk op je telefoon." : "Versturen mislukt. Is er internet?");
  } else if (a == "resetavg") {
    cfg.avgDaily = 0; cfg.avgDays = 0; cfg.dayRef = -1; saveCfg();
    server.send(200, "text/plain", "Verbruik gewist.");
  } else if (a == "wifireset") {
    server.send(200, "text/plain", "Wifi gewist. Verbind met het netwerk Kattenvoer-instellen om opnieuw in te stellen.");
    delay(500);
    WiFiManager wm;
    wm.resetSettings();
    ESP.restart();
  } else {
    server.send(400, "text/plain", "Onbekende actie.");
  }
}

void handleUpdateDone() {
  bool ok = !Update.hasError();
  server.send(ok ? 200 : 500, "text/plain",
              ok ? String("Bijgewerkt! De weegschaal herstart.") : String("Bijwerken mislukt: ") + Update.errorString());
  if (ok) { delay(500); ESP.restart(); }
}

void handleUpdateUpload() {
  HTTPUpload& up = server.upload();
  if (up.status == UPLOAD_FILE_START) {
    Update.begin(UPDATE_SIZE_UNKNOWN);
  } else if (up.status == UPLOAD_FILE_WRITE) {
    if (Update.write(up.buf, up.currentSize) != up.currentSize) Update.abort();
  } else if (up.status == UPLOAD_FILE_END) {
    Update.end(true);
  } else if (up.status == UPLOAD_FILE_ABORTED) {
    Update.abort();
  }
}

// ---------- Wifi ----------
void setupWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.setHostname(HOSTNAME);

  WiFiManager wm;
  char topicBuf[64];
  strlcpy(topicBuf, cfg.topic.c_str(), sizeof(topicBuf));
  WiFiManagerParameter pTopic("topic", "ntfy-onderwerp (abonneer je hierop in de ntfy-app)", topicBuf, 60);
  wm.addParameter(&pTopic);
  wm.setTitle("Kattenvoer");
  wm.setConnectTimeout(30);
  wm.setConfigPortalTimeout(300);

  bool ok = wm.autoConnect(AP_NAME);

  String t = cleanTopic(String(pTopic.getValue()));
  if (t.length() >= 6 && t != cfg.topic) { cfg.topic = t; prefs.putString("topic", t); }

  WiFi.setAutoReconnect(true);
  if (!ok) {
    if (!wm.getWiFiIsSaved()) ESP.restart();   // nog nooit ingesteld: portaal opnieuw openen
    WiFi.begin();                              // router even weg: blijf het opgeslagen netwerk proberen
  }
  Serial.println(WiFi.status() == WL_CONNECTED ? "Wifi verbonden: " + WiFi.localIP().toString() : String("Wifi nog niet verbonden"));
}

// ---------- Setup en loop ----------
void setup() {
  Serial.begin(115200);
  Serial.println("Kattenvoer " FW_VERSION);
  prefs.begin("kattenvoer", false);
  loadCfg();
  loadHist();

  scale.begin(PIN_HX_DT, PIN_HX_SCK);

  setupWifi();

  configTzTime(TZ_INFO, "pool.ntp.org", "time.google.com");
  MDNS.begin(HOSTNAME);
  MDNS.addService("http", "tcp", 80);

  server.on("/", []() { server.send_P(200, "text/html; charset=utf-8", PAGE); });
  server.on("/api", handleApi);
  server.on("/history", handleHistory);
  server.on("/act", HTTP_POST, handleAct);
  server.on("/update", HTTP_POST, handleUpdateDone, handleUpdateUpload);
  server.begin();

  long raw;
  if (cfg.calibrated && readRawMedian(raw)) resetRing(rawToG(raw));
  hourStart = millis();
}

void loop() {
  server.handleClient();
  uint32_t now = millis();

  if (now - lastSample >= SAMPLE_MS) {
    lastSample = now;
    takeSample();
    timedTasks();
  }
  if (now - hourStart >= 3600000UL) {
    hourStart = now;
    if (hourMin < 1e8 && cfg.binSet) addHour(hourMin);
    hourMin = 1e9;
  }
  if (now - bucketStart >= BUCKET_MS) {
    bucketStart = now;
    closeBucket();
  }
  if (now - lastRetry >= 60000) {
    lastRetry = now;
    flushQueue();
  }
  if (!bootMsgSent && now > 60000 && cfg.calibrated && cfg.binSet && sensorOk) {
    bootMsgSent = true;
    notify("Weegschaal gestart", "Er zit " + kg(foodG()) + " in de ton.", "cat", 1);
  }
}

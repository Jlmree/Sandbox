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
//
// Meldingen gaan naar ntfy en, als je een bot instelt, ook naar Telegram.
// In Telegram kun je de bot ook iets vragen: /voer en /prijs.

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
#include <cmath>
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
const uint32_t LIFT_WARN_MS     = 2UL * 3600000UL;   // zo lang mag de ton eraf zijn zonder melding
const float    REFILL_G         = 800;    // zoveel erbij na terugzetten = bijgevuld
const uint32_t BUCKET_MS        = 300000; // metingen per 5 minuten samenvatten (laagste stand)
const int      NB               = 36;     // 36 x 5 min = 3 uur geschiedenis
const int      LOW_BUCKETS      = 6;      // 30 min aanhoudend laag voor de melding
const float    RISE_WARN_G      = 500;    // zoveel zwaarder zonder vullen = verdacht
const char*    TZ_INFO          = "CET-1CEST,M3.5.0,M10.5.0/3";
const char*    PRICES_URL       = "https://jlmree.github.io/Sandbox/kattenvoer/prijzen/prijzen.json";
const uint32_t PRICE_EVERY_MS   = 3UL * 3600000UL;   // prijzen elke 3 uur ophalen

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
  long   boughtAt   = 0;      // epoch: iemand meldde via Telegram "gekocht" (0 = niet)
  bool   ntfyOn     = true;   // uit: meldingen alleen via Telegram
  bool   quietOn    = true;   // nachtrust
  int    quietFrom  = 22 * 60;       // 22:00
  int    quietTo    = 7 * 60 + 30;   // 07:30
  float  price      = 0;      // prijs per kg (euro), 0 = niet ingesteld
  long   firstDay   = 0;      // epoch van de eerste meting (voor "sinds")
  float  totalEaten = 0;      // totaal gegeten sinds firstDay (g)
  String cats;                // katten: "Naam:4.3;Naam:5.2" (gewicht in kg)
  String topic;               // ntfy-onderwerp
} cfg;

String tgToken, tgBot, tgChats;   // Telegram-bot; tgChats: "id:naam;id:naam"
String pinCode;                   // leeg = geen pincode
long laterAt = 0;                 // epoch: "morgen herinneren" (0 = niet)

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
  prefs.putLong("bought", cfg.boughtAt);
  prefs.putBool("ntfyOn", cfg.ntfyOn);
  prefs.putBool("qOn", cfg.quietOn);
  prefs.putInt("qFrom", cfg.quietFrom);
  prefs.putInt("qTo", cfg.quietTo);
  prefs.putLong("later", laterAt);
  prefs.putString("topic", cfg.topic);
  prefs.putFloat("price", cfg.price);
  prefs.putLong("first", cfg.firstDay);
  prefs.putFloat("eaten", cfg.totalEaten);
  prefs.putString("cats", cfg.cats);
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
  cfg.boughtAt   = prefs.getLong("bought", 0);
  cfg.ntfyOn     = prefs.getBool("ntfyOn", true);
  cfg.quietOn    = prefs.getBool("qOn", true);
  cfg.quietFrom  = prefs.getInt("qFrom", 22 * 60);
  cfg.quietTo    = prefs.getInt("qTo", 7 * 60 + 30);
  laterAt        = prefs.getLong("later", 0);
  cfg.topic      = prefs.getString("topic", "");
  cfg.price      = prefs.getFloat("price", 0);
  cfg.firstDay   = prefs.getLong("first", 0);
  cfg.totalEaten = prefs.getFloat("eaten", 0);
  cfg.cats       = prefs.getString("cats", "");
  tgToken        = prefs.getString("tgTok", "");
  tgBot          = prefs.getString("tgBot", "");
  tgChats        = prefs.getString("tgChats", "");
  pinCode        = prefs.getString("pin", "");
  if (cfg.factor == 0) { cfg.factor = 1; cfg.calibrated = false; }
  if (cfg.topic.length() < 6) { cfg.topic = randomTopic(); prefs.putString("topic", cfg.topic); }
}

// ---------- Geschiedenis (blijft bewaard na stroomuitval) ----------
const int HN = 336;   // 14 dagen per uur
const int DN = 90;    // 90 dagen per dag
HourRec hours[HN]; uint16_t hHead = 0, hCount = 0;
DayRec  days[DN];  uint16_t dHead = 0, dCount = 0;
const int EN = 40;    // laatste 40 gebeurtenissen
const int VN = 60;    // laatste 60 kattenbezoekjes
EventRec events[EN]; uint16_t eHead = 0, eCount = 0;
VisitRec visits[VN]; uint16_t vHead = 0, vCount = 0;
uint8_t  visitsToday = 0;

template <typename T> void loadRec(const char* key, T* arr, size_t n, uint16_t& head, uint16_t& count) {
  if (prefs.getBytesLength(key) != sizeof(T) * n) return;
  prefs.getBytes(key, arr, sizeof(T) * n);
  String k = String(key);
  head = prefs.getUShort((k + "H").c_str(), 0) % n;
  count = std::min<uint16_t>(prefs.getUShort((k + "N").c_str(), 0), n);
}

template <typename T> void pushRec(const char* key, T* arr, size_t n, uint16_t& head, uint16_t& count, const T& rec) {
  arr[head] = rec; head = (head + 1) % n; if (count < n) count++;
  prefs.putBytes(key, arr, sizeof(T) * n);
  String k = String(key);
  prefs.putUShort((k + "H").c_str(), head); prefs.putUShort((k + "N").c_str(), count);
}

uint32_t nowEpoch() { return time(nullptr) > 1700000000 ? (uint32_t)time(nullptr) : 0; }

void logEvent(uint8_t type, float val) {
  EventRec r = { nowEpoch(), type, (int16_t)constrain(val, -32000.0f, 32000.0f) };
  pushRec("ev", events, EN, eHead, eCount, r);
}

void loadHist() {
  loadRec("ev", events, EN, eHead, eCount);
  loadRec("vis", visits, VN, vHead, vCount);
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
  days[dHead] = { (uint32_t)time(nullptr), clampG(food), (int16_t)constrain(used, -1.0f, 30000.0f), visitsToday };
  visitsToday = 0;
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
uint32_t liftedAt = 0; bool liftWarned = false;
float hourMin = 1e9;
// Per 5 minuten de laagste stand. Een kat of iets anders op de ton maakt
// hem alleen zwaarder, dus het minimum is de echte voerstand.
float buckets[NB]; int bHead = 0, bCount = 0;
float curBucketMin = 1e9, levelRef = -1, dayMin = 1e9;
// Bijvullen zonder optillen herkennen we pas na 3 uur. Zakt het gewicht binnen
// 3 dagen terug naar de oude stand, dan was het een kat of iets op het deksel.
struct { bool active; float before; uint32_t at; float dayRef; long dayRefAt; bool lowActive; long lowSentAt; long boughtAt; } guess = {};
uint32_t hourStart = 0, bucketStart = 0, lastSample = 0, lastRetry = 0, lastPriceCheck = 0;
bool priceChecked = false;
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
    else if ((unsigned char)c < 32) o += ' ';
    else o += c;
  }
  return o;
}

// ---------- ntfy, met een kleine wachtrij als wifi even weg is ----------
const int QMAX = 10;
Msg queue[QMAX]; int queueN = 0;

bool ntfySend(const Msg& m) {
  if (WiFi.status() != WL_CONNECTED) return false;
  WiFiClientSecure client;
  client.setCACert(NTFY_CA);
  client.setHandshakeTimeout(10);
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

bool tgReady();
String htmlEscape(const String& s);

bool tgSendAll(const String& text, const String& markup, Msg* m = nullptr);
String tgButtons(uint8_t kind);

String tgText(const Msg& m) { return "<b>" + htmlEscape(m.title) + "</b>\n" + htmlEscape(m.body); }

// Stil (via Telegram /stil): meldingen wachten in de wachtrij tot de stille tijd voorbij is.
uint32_t muteUntil = 0;

// Nachtrust: tussen quietFrom en quietTo (minuten na middernacht) wachten meldingen tot de ochtend.
bool timeValid();
bool inQuiet() {
  if (!cfg.quietOn || !timeValid()) return false;
  struct tm t; if (!getLocalTime(&t, 10)) return false;
  int m = t.tm_hour * 60 + t.tm_min;
  if (cfg.quietFrom == cfg.quietTo) return false;
  return cfg.quietFrom < cfg.quietTo ? (m >= cfg.quietFrom && m < cfg.quietTo)
                                     : (m >= cfg.quietFrom || m < cfg.quietTo);
}
bool muted() { return muteUntil && (int32_t)(muteUntil - millis()) > 0; }

// Probeert elk kanaal dat nog moet; geeft true als alles weg is.
bool deliver(Msg& m) {
  if ((m.todo & 2) && (!tgReady() || tgSendAll(tgText(m), tgButtons(m.kind), &m))) {
    m.todo &= ~2;
    // Kwam het bij geen enkele chat aan (sleutel ingetrokken, bot geblokkeerd)? Dan toch via ntfy.
    if (!m.tgOk && !cfg.ntfyOn) m.todo |= 1;
  }
  if ((m.todo & 1) && ntfySend(m)) m.todo &= ~1;
  return m.todo == 0;
}

void dropQueue(int d) {
  for (int i = d + 1; i < queueN; i++) queue[i - 1] = queue[i];
  queueN--;
}

void notify(const String& title, const String& body, const char* tags, int prio = 3, uint8_t kind = 0) {
  lastEvent = title;
  // ntfy uit maar Telegram (nog) niet klaar? Dan toch via ntfy, zodat er nooit niets aankomt.
  bool viaNtfy = cfg.ntfyOn || !tgReady();
  Msg m{title, body, String(tags), prio, (uint8_t)((viaNtfy ? 1 : 0) | (tgReady() ? 2 : 0)), kind};
  bool hold = muted() || (inQuiet() && kind != 3);   // kind 3: altijd direct (start, pincode, gekocht)
  if (!hold && deliver(m)) return;
  if (queueN == QMAX) {   // vol: de minst belangrijke eruit (bij gelijke stand de oudste)
    int d = 0; for (int i = 1; i < QMAX; i++) if (queue[i].prio < queue[d].prio) d = i;
    if (queue[d].prio > prio) return;
    dropQueue(d);
  }
  queue[queueN++] = m;
  if (kind == 1) prefs.putBool("lowPend", true);   // overleeft ook een herstart
}

// "Bijna op" die nog wacht is achterhaald zodra er is bijgevuld of gekocht.
void dropLowQueued() {
  for (int i = queueN - 1; i >= 0; i--) if (queue[i].kind == 1) dropQueue(i);
  prefs.putBool("lowPend", false);
}

void flushQueue() {
  if (muted() || inQuiet()) return;
  while (queueN > 0) {
    if (!deliver(queue[0])) return;
    if (queue[0].kind == 1) prefs.putBool("lowPend", false);
    dropQueue(0);
  }
}

// ---------- Prijzen (gevonden door de dagelijkse prijstaak, via GitHub Pages) ----------
String jsonField(const String& j, const char* key) {
  String k = String("\"") + key + "\"";
  int i = j.indexOf(k);
  if (i < 0) return "";
  i = j.indexOf(':', i + k.length());
  if (i < 0) return "";
  i++;
  while (i < (int)j.length() && (j[i] == ' ' || j[i] == '\n' || j[i] == '\r' || j[i] == '\t')) i++;
  if (i >= (int)j.length() || j[i] != '"') return "";
  String out;
  for (i++; i < (int)j.length(); i++) {
    char c = j[i];
    if (c == '"') break;
    if (c == '\\' && i + 1 < (int)j.length()) {
      char n = j[++i];
      if (n == 'u' && i + 4 < (int)j.length()) {          // \u00e9, ook emoji (twee delen)
        uint32_t cp = strtoul(j.substring(i + 1, i + 5).c_str(), nullptr, 16); i += 4;
        if (cp >= 0xD800 && cp < 0xDC00 && i + 6 < (int)j.length() && j[i + 1] == '\\' && j[i + 2] == 'u') {
          uint32_t lo = strtoul(j.substring(i + 3, i + 7).c_str(), nullptr, 16);
          if (lo >= 0xDC00 && lo < 0xE000) { cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00); i += 6; }
        }
        if (cp < 0x80) out += (char)cp;
        else if (cp < 0x800) { out += (char)(0xC0 | (cp >> 6)); out += (char)(0x80 | (cp & 0x3F)); }
        else if (cp < 0x10000) { out += (char)(0xE0 | (cp >> 12)); out += (char)(0x80 | ((cp >> 6) & 0x3F)); out += (char)(0x80 | (cp & 0x3F)); }
        else { out += (char)(0xF0 | (cp >> 18)); out += (char)(0x80 | ((cp >> 12) & 0x3F)); out += (char)(0x80 | ((cp >> 6) & 0x3F)); out += (char)(0x80 | (cp & 0x3F)); }
      } else out += n == 'n' ? '\n' : n == 't' ? ' ' : n;
    } else out += c;
  }
  return out;
}

String bestUrl, bestShop;   // goedkoopste winkel uit prijzen.json, voor de knoppen in Telegram
float bestPrice = 0;
String cleanName(const String& in);

// Het stukje "beste": {...} uit prijzen.json, of leeg als er nog geen beste prijs is.
String bestBlock(const String& body) {
  int b = body.indexOf("\"beste\"");
  if (b < 0) return "";
  b = body.indexOf(':', b);
  if (b < 0) return "";
  b++;
  while (b < (int)body.length() && isspace((unsigned char)body[b])) b++;
  int e = body.indexOf('}', b);
  return b < (int)body.length() && body[b] == '{' && e > b ? body.substring(b, e + 1) : String("");
}

void checkPrices() {
  priceChecked = true;
  if (WiFi.status() != WL_CONNECTED) return;
  WiFiClientSecure client;
  client.setCACert(GH_CA);
  client.setHandshakeTimeout(10);
  HTTPClient http;
  if (!http.begin(client, PRICES_URL)) return;
  http.setTimeout(8000);
  int code = http.GET();
  if (code != 200) { http.end(); return; }
  String body = http.getString();
  http.end();
  String sub = bestBlock(body);
  if (sub.length()) {
    String u = jsonField(sub, "url");
    bestUrl = u.startsWith("https://") ? u : String("");
    bestShop = cleanName(jsonField(sub, "winkel"));
    int k = sub.indexOf("\"prijs\":");
    bestPrice = k >= 0 ? sub.substring(k + 8).toFloat() : 0;
  } else { bestUrl = ""; bestShop = ""; bestPrice = 0; }
  String id = jsonField(body, "melding_id");
  if (id.length() == 0 || id == prefs.getString("dealId", "")) return;
  prefs.putString("dealId", id);
  String titel = jsonField(body, "melding_titel");
  logEvent(EV_DEAL, 0);
  notify(titel.length() ? titel : String("Kattenvoer in de aanbieding"), jsonField(body, "melding_tekst"), "moneybag", 3, 2);
}

// ---------- Telegram ----------
// Maak een bot met @BotFather, plak de sleutel in het dashboard en koppel daarna
// je chat (of een groep met je partner) met de knop "Chat koppelen".
// Alleen gekoppelde chats krijgen meldingen en antwoorden; koppelen kan alleen
// in de 5 minuten nadat je in het dashboard op die knop drukte.
const int TG_MAX_CHATS = 5;
String tgOffset = "-1";                  // -1: eerst oude berichten overslaan
bool   tgSynced = false;
uint32_t tgLastPoll = 0, tgPairUntil = 0, tgBackoffUntil = 0;
WiFiClientSecure tgClient;
HTTPClient tgHttp;                       // blijft verbonden, zodat elke vraag snel gaat
float lastBucket();
String dashUrl();
String clockText(long epoch);
String boughtBy;                         // wie via Telegram "gekocht" meldde

bool tgReady() { return tgToken.length() > 0 && tgChats.length() > 0; }
bool tgPairing() { return tgPairUntil && (int32_t)(tgPairUntil - millis()) > 0; }

String htmlEscape(const String& s) {
  String o; o.reserve(s.length() + 8);
  for (unsigned int i = 0; i < s.length(); i++) {
    char c = s[i];
    if (c == '&') o += "&amp;"; else if (c == '<') o += "&lt;"; else if (c == '>') o += "&gt;"; else o += c;
  }
  return o;
}

// Getal (ook negatief en groter dan 32 bit, zoals chat-id's van groepen) als tekst.
String jsonNum(const String& j, const char* key, int from = 0) {
  String k = String("\"") + key + "\":";
  int i = j.indexOf(k, from);
  if (i < 0) return "";
  i += k.length();
  while (i < (int)j.length() && j[i] == ' ') i++;
  String out;
  if (i < (int)j.length() && j[i] == '-') { out += '-'; i++; }
  while (i < (int)j.length() && isdigit((unsigned char)j[i])) out += j[i++];
  return out == "-" ? String("") : out;
}

// Roept een Telegram-functie aan; code < 0 = geen verbinding.
String tgCall(const String& method, const String& json, int& code, const String& token = "") {
  code = -1;
  if (WiFi.status() != WL_CONNECTED) return "";
  HTTPClient& http = tgHttp;
  http.setReuse(true);
  http.setTimeout(6000);
  String url = "https://api.telegram.org/bot" + (token.length() ? token : tgToken) + "/" + method;
  if (!http.begin(tgClient, url.c_str())) return "";
  http.addHeader("Content-Type", "application/json");
  code = http.POST(json);
  String body = code > 0 ? http.getString() : String();
  http.end();
  return body;
}

void tgRenameChat(const String& from, const String& to);
bool tgSentOk = false;   // kwam het laatste bericht echt aan?

// true = klaar (aangekomen, of het lukt toch nooit, bijv. bot geblokkeerd); false = later opnieuw.
bool tgSend(const String& chatIn, const String& text, const String& markup = "", bool silent = false) {
  int code; String chat = chatIn, mk = markup;
  for (int tries = 0; ; tries++) {
    String body = tgCall("sendMessage", "{\"chat_id\":" + chat + ",\"parse_mode\":\"HTML\",\"disable_web_page_preview\":true" +
           (silent ? ",\"disable_notification\":true" : "") + ",\"text\":\"" + jsonEscape(text) + "\"" +
           (mk.length() ? ",\"reply_markup\":" + mk : String("")) + "}", code);
    Serial.printf("telegram %d\n", code);
    if (code != 400 || tries >= 2) break;
    String moved = jsonNum(body, "migrate_to_chat_id");   // groep kreeg van Telegram een nieuw nummer
    if (moved.length()) { tgRenameChat(chat, moved); chat = moved; }
    else if (mk.length()) mk = "";                        // knop geweigerd: dan zonder knoppen
    else break;
  }
  tgSentOk = code == 200;
  return code > 0 && code != 429 && code < 500;
}

// Met m erbij onthoudt hij welke chats het al hebben, zodat opnieuw proberen geen dubbele berichten geeft.
bool tgSendAll(const String& text, const String& markup, Msg* m) {
  bool ok = true; int i = 0, nr = 0;
  const String list = tgChats;   // kopie: een groep kan tijdens het versturen een nieuw nummer krijgen
  while (i < (int)list.length()) {
    int end = list.indexOf(';', i); if (end < 0) end = list.length();
    String part = list.substring(i, end); i = end + 1;
    uint8_t bit = 1 << nr++;
    int c = part.indexOf(':');
    if (c <= 0 || (m && (m->tgDone & bit))) continue;
    if (!tgSend(part.substring(0, c), text, markup, m && m->prio <= 1)) ok = false;
    else if (m) { m->tgDone |= bit; if (tgSentOk) m->tgOk = true; }
    else if (!tgSentOk) ok = false;
  }
  return ok;
}

bool tgKnown(const String& chat) {
  return (";" + tgChats).indexOf(";" + chat + ":") >= 0;
}

int tgChatCount() {
  if (!tgChats.length()) return 0;
  int n = 1; for (unsigned int i = 0; i < tgChats.length(); i++) if (tgChats[i] == ';') n++;
  return n;
}

void tgSaveChats() { prefs.putString("tgChats", tgChats); }

void tgRemoveChat(const String& chat) {
  String out; int i = 0;
  while (i < (int)tgChats.length()) {
    int end = tgChats.indexOf(';', i); if (end < 0) end = tgChats.length();
    String part = tgChats.substring(i, end); i = end + 1;
    if (part.startsWith(chat + ":")) continue;
    if (out.length()) out += ';';
    out += part;
  }
  tgChats = out; tgSaveChats();
}

void tgRenameChat(const String& from, const String& to) {
  String all = ";" + tgChats;
  all.replace(";" + from + ":", ";" + to + ":");
  tgChats = all.substring(1); tgSaveChats();
}

String cleanName(const String& in) {
  String o;
  for (unsigned int k = 0; k < in.length() && o.length() < 24; k++) {
    char ch = in[k];
    if (ch == ';' || ch == ':' || ch == '"' || ch == '\\' || (unsigned char)ch < 32) continue;
    o += ch;
  }
  // Niet midden in een letter of emoji afkappen: Telegram weigert ongeldige tekst.
  int cut = o.length(), back = 0;
  while (cut > 0 && back < 3 && ((unsigned char)o[cut - 1] & 0xC0) == 0x80) { cut--; back++; }
  if (cut > 0) {
    unsigned char lead = o[cut - 1];
    int need = lead >= 0xF0 ? 3 : lead >= 0xE0 ? 2 : lead >= 0xC0 ? 1 : 0;
    if (back < need) o = o.substring(0, cut - 1);
  }
  o.trim();
  return o.length() ? o : String("chat");
}

float shownFood() { return (state == PRESENT && bCount) ? lastBucket() : foodG(); }

String tgVoerText() {
  if (!cfg.calibrated || !cfg.binSet) return "De weegschaal is nog niet helemaal ingesteld. Open het dashboard om hem te kalibreren.";
  if (state != PRESENT) return "De ton staat nu niet op de weegschaal.";
  String t = "Er zit nog <b>" + kg(shownFood()) + "</b> in de ton" + htmlEscape(daysText()) + ".";
  if (cfg.avgDays >= 3) t += "\nVerbruik: " + String((int)cfg.avgDaily) + " g per dag.";
  t += "\nMelding bij minder dan " + kg(cfg.thr) + ".";
  if (cfg.lowActive) t += cfg.boughtAt ? String("\nBijna op, maar er is al nieuw voer gekocht") + (boughtBy.length() ? " (door " + htmlEscape(boughtBy) + ")" : String("")) + "."
                                       : String("\n\xF0\x9F\x9B\x92 Bijna op: tijd om nieuw voer te halen.");
  if (muted()) t += "\nMeldingen staan stil tot " + (timeValid() ? clockText(time(nullptr) + (int32_t)(muteUntil - millis()) / 1000) : String("later")) + ".";
  return t;
}

String tgKattenText() {
  String t = "Vandaag " + String(visitsToday) + (visitsToday == 1 ? " bezoekje" : " bezoekjes") + " van een kat op de ton.";
  if (cfg.cats.length()) {
    String c = cfg.cats; c.replace(";", ", "); c.replace(":", " ");
    t += "\nKatten: " + htmlEscape(c) + " kg.";
  }
  return t;
}

String tgPrijsUit(const String& body);
String tgPrijsText() {
  WiFiClientSecure client;
  client.setCACert(GH_CA);
  client.setHandshakeTimeout(10);
  HTTPClient http;
  if (!http.begin(client, PRICES_URL)) return "Prijzen ophalen lukt nu niet.";
  http.setTimeout(8000);
  int code = http.GET();
  if (code != 200) { http.end(); return "Prijzen ophalen lukt nu niet."; }
  String body = http.getString();
  http.end();
  return tgPrijsUit(body);
}

String tgPrijsUit(const String& body) {
  String sub = bestBlock(body);
  int k = sub.indexOf("\"prijs\":");
  float p = k >= 0 ? sub.substring(k + 8).toFloat() : 0;
  if (p <= 0) return "Er zijn nog geen prijzen bekend. De prijswaakhond zoekt elke ochtend.";
  String prijs = String(p, 2); prijs.replace(".", ",");
  String winkel = jsonField(sub, "winkel"), url = jsonField(sub, "url"), actie = jsonField(sub, "actie");
  String t = "Goedkoopst nu: <b>\xE2\x82\xAC" + htmlEscape(prijs) + "</b> bij " + htmlEscape(winkel) + ".";
  if (actie.length()) t += "\n" + htmlEscape(actie);
  if (url.startsWith("https://")) t += "\n" + htmlEscape(url);
  return t;
}

// Kattenbezoek (/katten) staat voorlopig uit: wanneer en hoe vaak de katten eten
// is niet goed te zien. Zet op true om het terug te zetten.
const bool TOON_KATTEN = false;

String tgHelp() {
  String t = "Ik ben de kattenvoer-weegschaal. Je kunt me vragen:\n"
             "/voer – hoeveel voer er nog is\n";
  if (TOON_KATTEN) t += "/katten – bezoekjes van vandaag\n";
  t += "/prijs – waar het voer nu het goedkoopst is\n"
       "/gekocht – laat weten dat er nieuw voer is gehaald\n"
       "/stil – meldingen 4 uur pauzeren (/stil 8 = 8 uur, /stil uit = weer aan)\n"
       "/dashboard – het adres van het dashboard\n"
       "Meldingen (bijna op, bijgevuld, aanbiedingen) stuur ik vanzelf.";
  return t;
}

// Het menu dat Telegram toont als je "/" typt.
bool tgCmdsSet = false;
void tgSetCommands() {
  int code;
  String c = "{\"commands\":[{\"command\":\"voer\",\"description\":\"Hoeveel voer er nog is\"},";
  if (TOON_KATTEN) c += "{\"command\":\"katten\",\"description\":\"Bezoekjes van vandaag\"},";
  c += "{\"command\":\"prijs\",\"description\":\"Waar het voer nu het goedkoopst is\"},"
       "{\"command\":\"gekocht\",\"description\":\"Er is nieuw voer gehaald\"},"
       "{\"command\":\"stil\",\"description\":\"Meldingen 4 uur pauzeren\"},"
       "{\"command\":\"dashboard\",\"description\":\"Adres van het dashboard\"},"
       "{\"command\":\"help\",\"description\":\"Alle opdrachten\"}]}";
  tgCall("setMyCommands", c, code);
  tgCmdsSet = code == 200;
}

// Knoppen onder een melding (inline keyboard).
String tgButtons(uint8_t kind) {
  String shop;
  if (bestUrl.length()) {
    String price = String(bestPrice, 2); price.replace(".", ",");
    String label = "Bestellen bij " + bestShop + (bestPrice > 0 ? " (€ " + price + ")" : String(""));
    shop = "[{\"text\":\"\xF0\x9F\x9B\x92 " + jsonEscape(label) + "\",\"url\":\"" + jsonEscape(bestUrl) + "\"}]";
  }
  if (kind == 1) {
    String rows = "[{\"text\":\"\xE2\x9C\x93 Gekocht\",\"callback_data\":\"gekocht\"},{\"text\":\"\xE2\x8F\xB0 Morgen herinneren\",\"callback_data\":\"later\"}]";
    return "{\"inline_keyboard\":[" + (shop.length() ? shop + "," : String("")) + rows + "]}";
  }
  if (kind == 2 && bestUrl.length()) {
    String label = "Naar " + bestShop;
    return "{\"inline_keyboard\":[[{\"text\":\"" + jsonEscape(label) + "\",\"url\":\"" + jsonEscape(bestUrl) + "\"}]]}";
  }
  return "";
}

String clockText(long epoch) {
  time_t t = epoch; struct tm lt; localtime_r(&t, &lt);
  char b[8]; snprintf(b, sizeof b, "%02d:%02d", lt.tm_hour, lt.tm_min);
  return String(b);
}

void tgMute(const String& chat, String arg) {
  arg.trim();
  if (arg == "uit" || arg == "0" || arg == "aan") {
    muteUntil = 0;
    tgSend(chat, "Meldingen staan weer aan.");
    flushQueue();
    return;
  }
  int h = arg.length() ? arg.toInt() : 4;
  if (h <= 0) h = 4;
  if (h > 24) h = 24;
  muteUntil = millis() + (uint32_t)h * 3600000UL; if (!muteUntil) muteUntil = 1;
  String until = timeValid() ? " tot " + clockText(time(nullptr) + h * 3600L) : " voor " + String(h) + " uur";
  tgSend(chat, "Stil" + until + ". Meldingen die binnenkomen krijg je daarna alsnog. /stil uit zet ze eerder weer aan.");
}

void tgBought(const String& name) {
  cfg.boughtAt = timeValid() ? (long)time(nullptr) : 1;
  boughtBy = cleanName(name);
  laterAt = 0;
  saveCfg(); dropLowQueued();
  logEvent(EV_BOUGHT, 0);
  notify("Voer gekocht", boughtBy + " heeft nieuw voer gekocht. Herinneringen staan uit tot de ton is bijgevuld.", "shopping_cart", 2, 3);
}

void tgLater(const String& chat) {
  laterAt = timeValid() ? (long)time(nullptr) + 86400L : 0;
  if (laterAt) cfg.lowSentAt = laterAt;   // de gewone herinnering telt vanaf dan, dus niet dubbel
  saveCfg();
  tgSend(chat, laterAt ? "Ik herinner jullie morgen om " + clockText(laterAt) + " opnieuw." : String("Dat lukt nu niet: de klok van de weegschaal staat nog niet goed."));
}

void reminderLoop() {
  if (!laterAt || !timeValid() || (long)time(nullptr) < laterAt) return;
  laterAt = 0; saveCfg();
  if (cfg.lowActive && !cfg.boughtAt)
    notify("Herinnering: kattenvoer kopen", "Nog " + kg(lastBucket()) + " in de ton" + daysText() + ".", "cat,shopping_cart", 4, 1);
}

void tgHandle(const String& chat, const String& name, String text, const String& who) {
  text.trim();
  if (text.startsWith("/")) {   // in een groep: "/stil@MijnBot 8" wordt "/stil 8"
    int sp = text.indexOf(' '); if (sp < 0) sp = text.length();
    int at = text.indexOf('@');
    if (at > 0 && at < sp) text = text.substring(0, at) + text.substring(sp);
  }
  text.toLowerCase();
  if (!tgKnown(chat)) {
    if (tgPairing() && tgChatCount() < TG_MAX_CHATS) {
      tgChats += (tgChats.length() ? ";" : "") + chat + ":" + cleanName(name);
      tgSaveChats();
      lastEvent = "Telegram-chat gekoppeld: " + cleanName(name);
      tgSend(chat, String("Gekoppeld! Deze chat krijgt nu de meldingen van de kattenvoer-weegschaal.\n\n") + tgHelp());
    } else if (text.startsWith("/")) {
      tgSend(chat, "Deze chat is niet gekoppeld. Druk in het dashboard van de weegschaal op \"Chat koppelen\" en stuur daarna /start.");
    }
    return;
  }
  if (text == "/voer" || text == "voer" || text == "/status") tgSend(chat, tgVoerText());
  else if (TOON_KATTEN && (text == "/katten" || text == "katten")) tgSend(chat, tgKattenText());
  else if (text == "/prijs" || text == "prijs") tgSend(chat, tgPrijsText());
  else if (text == "/dashboard" || text == "dashboard" || text == "/adres") tgSend(chat, "Dashboard (alleen op je thuiswifi):\n" + dashUrl() + "\nof http://" HOSTNAME ".local");
  else if (text == "/gekocht" || text == "gekocht") { tgBought(who); if (muted()) tgSend(chat, "Genoteerd: voer gekocht."); }
  else if (text == "/stil" || text.startsWith("/stil ")) tgMute(chat, text.substring(5));
  else if (text == "/start" || text == "/help" || text.startsWith("/")) tgSend(chat, tgHelp());
}

// Een tik op een knop onder een melding.
void tgCallback(const String& q) {
  String qid = jsonField(q, "id");
  String who = jsonField(q, "first_name");
  int c = q.indexOf("\"chat\":");
  String chat = c >= 0 ? jsonNum(q, "id", c) : String("");
  String data = jsonField(q, "data");
  String answer;
  if (!tgKnown(chat)) answer = "Deze chat is niet gekoppeld.";
  else if (data == "gekocht") { answer = "Genoteerd: voer gekocht."; tgBought(who); }
  else if (data == "later") { answer = "Morgen krijg je een herinnering."; tgLater(chat); }
  int code;
  tgCall("answerCallbackQuery", "{\"callback_query_id\":\"" + jsonEscape(qid) + "\",\"text\":\"" + jsonEscape(answer) + "\"}", code);
}

// Haalt een ingesloten bericht (antwoord op, vastgezet) weg, zodat we niet de tekst daarvan lezen.
void stripObject(String& s, const char* key) {
  String k = String("\"") + key + "\":";
  int a = s.indexOf(k);
  if (a < 0) return;
  int i = a + k.length(), depth = 0; bool str = false;
  for (; i < (int)s.length(); i++) {
    char c = s[i];
    if (str) { if (c == '\\') i++; else if (c == '"') str = false; }
    else if (c == '"') str = true;
    else if (c == '{' || c == '[') depth++;
    else if ((c == '}' || c == ']') && --depth <= 0) { i++; break; }
  }
  s = s.substring(0, a) + "\"_\":0" + s.substring(i);
}

// Verwerkt het antwoord van getUpdates. Geeft het aantal berichten terug.
int tgProcess(const String& body, bool handle) {
  int n = 0, pos = 0;
  while (true) {
    int i = body.indexOf("\"update_id\":", pos);
    if (i < 0) break;
    int next = body.indexOf("\"update_id\":", i + 12);
    String seg = body.substring(i, next < 0 ? body.length() : next);
    pos = i + 12;
    String id = jsonNum(seg, "update_id");
    if (id.length()) tgOffset = String(atoll(id.c_str()) + 1);
    n++;
    if (!handle) continue;
    int cb = seg.indexOf("\"callback_query\":");
    if (cb >= 0) { tgCallback(seg.substring(cb)); continue; }
    for (const char* k : {"reply_to_message", "external_reply", "quote", "pinned_message"}) stripObject(seg, k);
    int c = seg.indexOf("\"chat\":");
    if (c < 0) continue;
    String chat = jsonNum(seg, "id", c);
    String text = jsonField(seg, "text");
    String name = jsonField(seg.substring(c), "title");
    if (!name.length()) name = jsonField(seg.substring(c), "first_name");
    String who = jsonField(seg, "first_name");   // de afzender, ook in een groep
    if (chat.length() && text.length()) tgHandle(chat, name, text, who.length() ? who : name);
  }
  return n;
}

void tgPoll() {
  int code;
  String body = tgCall("getUpdates", "{\"offset\":" + tgOffset + ",\"timeout\":0,\"limit\":10,\"allowed_updates\":[\"message\",\"callback_query\"]}", code);
  if (code != 200) { tgBackoffUntil = millis() + 60000; if (!tgBackoffUntil) tgBackoffUntil = 1; return; }
  tgBackoffUntil = 0;
  tgProcess(body, tgSynced);
  tgSynced = true;
  if (!tgCmdsSet) tgSetCommands();
}

void tgLoop() {
  if (!tgToken.length() || WiFi.status() != WL_CONNECTED) return;
  if (tgBackoffUntil && (int32_t)(tgBackoffUntil - millis()) > 0) return;
  if (millis() - tgLastPoll < (tgPairing() ? 2000UL : 6000UL)) return;
  tgLastPoll = millis();
  tgPoll();
}

String tgChatsJson() {   // [["id","naam"],...]
  String j = "["; int i = 0; bool first = true;
  while (i < (int)tgChats.length()) {
    int end = tgChats.indexOf(';', i); if (end < 0) end = tgChats.length();
    String part = tgChats.substring(i, end); i = end + 1;
    int c = part.indexOf(':'); if (c <= 0) continue;
    if (!first) j += ',';
    first = false;
    j += "[\"" + part.substring(0, c) + "\",\"" + jsonEscape(part.substring(c + 1)) + "\"]";
  }
  return j + "]";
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
  if (v[0] == v[READS_PER_SAMPLE - 1] && (out == 0 || out == -1)) return false;   // steeds precies 0: DT en SCK verwisseld of los
  return out < 8388607L && out > -8388608L;   // vastgelopen op het uiterste: losse draad naar een weegcel
}

float rawToG(long raw) { return (raw - cfg.zero) / cfg.factor; }

void resetRing(float g) { for (int i = 0; i < 5; i++) ring[i] = g; ringN = 5; ringPos = 0; totalG = g; }

void pushRing(float g) {
  ring[ringPos] = g; ringPos = (ringPos + 1) % 5; if (ringN < 5) ringN++;
  float t[5]; for (int i = 0; i < ringN; i++) t[i] = ring[i];
  std::sort(t, t + ringN);
  totalG = t[ringN / 2];
}

void sensorWarning(uint8_t type, float val, const String& body) {
  struct tm t;
  if (timeValid() && getLocalTime(&t, 10)) {
    if (t.tm_yday == lastSensorWarnYday) return;   // hoogstens 1x per dag
    lastSensorWarnYday = t.tm_yday;
  } else {
    if (lastSensorWarnMs >= 0 && millis() - (uint32_t)lastSensorWarnMs < 86400000UL) return;
    lastSensorWarnMs = millis();
  }
  logEvent(type, val);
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
    logEvent(EV_REZERO, drift);
    Serial.println(lastEvent);
  }
}

void clearBuckets() { bHead = 0; bCount = 0; curBucketMin = 1e9; }

float lastBucket() { return bCount ? buckets[(bHead - 1 + NB) % NB] : foodG(); }

void refillDetected(float before, float after, bool inPlace = false) {
  guess = { inPlace, before, millis(), cfg.dayRef, cfg.dayRefAt, cfg.lowActive, cfg.lowSentAt, cfg.boughtAt };
  cfg.lowActive = false; cfg.boughtAt = 0; laterAt = 0;
  cfg.dayRef = after; cfg.dayRefAt = timeValid() ? (long)time(nullptr) : 0;
  dayMin = 1e9; levelRef = after;
  saveCfg(); dropLowQueued();
  addHour(after); hourMin = 1e9;   // na een herstart weten we dan nog dat er is bijgevuld
  String body = "Er kwam " + kg(after - before) + " bij. Nu " + kg(after) + " in de ton.";
  if (after - before > 16000) body += " Niet bijgevuld? Dan ligt er misschien iets op de ton.";
  logEvent(EV_REFILL, (after - before) / 100);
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
  bool boughtRecently = cfg.boughtAt && (!timeValid() || now - cfg.boughtAt < 4L * 86400);
  bool remind = cfg.lowActive && timeValid() && cfg.lowSentAt > 0 && !boughtRecently &&
                now - cfg.lowSentAt > (long)LOW_REMIND_DAYS * 86400;
  if (first || remind) {
    cfg.lowActive = true; cfg.lowSentAt = timeValid() ? now : 0; saveCfg();
    logEvent(first ? EV_LOW : EV_REMIND, food / 100);
    if (cfg.boughtAt)   // er staat al een zak klaar: niet opnieuw naar de winkel sturen
      notify("Tijd om de ton bij te vullen", "Nog " + kg(food) + " in de ton" + daysText() + ". Er is al nieuw voer gekocht.", "cat", 3);
    else notify(first ? "Kattenvoer bijna op" : "Kattenvoer nog steeds bijna op",
           "Nog " + kg(food) + " in de ton" + daysText() + ". Tijd om nieuw voer te halen.",
           "cat,shopping_cart", 4, 1);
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
      cfg.lowActive = guess.lowActive; cfg.lowSentAt = guess.lowSentAt; cfg.boughtAt = guess.boughtAt;
      levelRef = now; dayMin = now;
      saveCfg(); addHour(now);
      logEvent(EV_CORRECTION, now / 100);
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
      sensorWarning(EV_WARN_RISE, -delta / 100, "De weegschaal geeft " + kg(-delta) + " meer aan dan gisteren, zonder dat er voer bij kwam. "
                    "Ligt er iets op de ton? Zo niet, til de ton een halve minuut op: dan ijkt hij zichzelf opnieuw.");
    } else if (cfg.avgDays >= 3 && rate > std::max(3 * cfg.avgDaily, 700.0f)) {
      sensorWarning(EV_WARN_DROP, delta / 100, "Er is " + kg(delta) + " voer verdwenen, veel meer dan normaal (" + String((int)cfg.avgDaily) +
                    " g per dag). Gemorst of iets van de ton gehaald? Zo niet, til de ton een halve minuut op: dan ijkt hij zichzelf opnieuw.");
    } else if (delta >= 0) {
      cfg.avgDaily = cfg.avgDays == 0 ? rate : 0.7f * cfg.avgDaily + 0.3f * rate;
      cfg.avgDays++;
      cfg.totalEaten += delta;
      used = rate;
    }
  }
  cfg.dayRef = day; cfg.dayRefAt = now; dayMin = 1e9;
  if (cfg.firstDay == 0) cfg.firstDay = now;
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
  if (t.tm_wday == STATUS_WEEKDAY && t.tm_hour == STATUS_HOUR && t.tm_yday != lastStatusYday &&
      cfg.calibrated && cfg.binSet && state == PRESENT) {
    lastStatusYday = t.tm_yday;
    // laagste stand van de laatste 5 minuten: een kat op de ton telt niet mee
    String body = "Nog " + kg(lastBucket()) + " in de ton" + daysText() + ".";
    if (cfg.avgDays >= 3) body += " Verbruik: " + String((int)cfg.avgDaily) + " g per dag.";
    notify("Kattenvoer: weekoverzicht", body, "cat", 2);
  }
}

// Kattenbezoek: plots minstens 2 kg zwaarder, en binnen 4 uur weer terug.
struct { bool on; int up, down, n; float base, sum; uint32_t start; } visit = {};

void recordVisit(uint32_t dur, float kgExtra) {
  VisitRec r = { nowEpoch(), (uint16_t)std::min<uint32_t>(dur, 65000), (uint8_t)constrain(kgExtra / 100, 0.0f, 250.0f) };
  pushRec("vis", visits, VN, vHead, vCount, r);
  if (visitsToday < 255) visitsToday++;
}

void trackVisit(float g) {
  if (!cfg.binSet) return;
  float inst = g - cfg.bin;
  if (!visit.on) {
    float base = bCount ? lastBucket() : foodG();
    if (inst - base > 2000) {
      if (++visit.up >= 2) { visit = {}; visit.on = true; visit.base = base; visit.start = millis(); }
    } else visit.up = 0;
    return;
  }
  float ex = inst - visit.base;
  if (millis() - visit.start > 4UL * 3600000UL) { visit = {}; return; }   // geen kat: bijgevuld of iets erop gelegd
  if (ex > 1000) { visit.sum += ex; visit.n++; visit.down = 0; }
  else if (++visit.down >= 2) {
    uint32_t dur = (millis() - visit.start) / 1000;
    if (visit.n >= 2) recordVisit(dur, visit.sum / visit.n);
    visit = {};
  }
}

void takeSample() {
  long raw;
  if (!readRawMedian(raw)) {
    sensorOk = false;
    if (++sensorFails == 12) sensorWarning(EV_WARN_SENSOR, 0, "De weegsensor (HX711) reageert al een minuut niet. Controleer de draadjes tussen de weegcellen, de HX711 en de ESP32.");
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
          state = LIFTED; liftN = 0; rezeroDone = false; aboveCount = 0; visit = {};
          foodBeforeLift = bCount || levelRef < 0 ? lastBucket() : levelRef;   // net herstart: stand van voor de herstart
          liftedAt = millis(); liftWarned = false;
          lastEvent = "Ton van de weegschaal getild";
        }
      } else {
        belowCount = 0;
        trackVisit(g);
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
        if (!liftWarned && cfg.binSet && millis() - liftedAt > LIFT_WARN_MS) {
          liftWarned = true;
          logEvent(EV_OFF, 0);
          notify("Ton staat niet op de weegschaal", "Al 2 uur meet ik geen ton. Zo kan ik niet waarschuwen als het voer opraakt. "
                 "Staat hij er wel op? Controleer dan de draadjes van de weegcellen.", "warning", 4);
        }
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
#include "page.h"   // gemaakt uit ../dashboard/index.html door tools/maak_pagina.py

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
  j += ",\"pin\":" + String(pinCode.length() ? "true" : "false");
  j += ",\"stil\":" + String(muted() ? (int32_t)(muteUntil - millis()) / 1000 : 0);
  j += ",\"bought\":" + String(cfg.boughtAt ? "true" : "false");
  j += ",\"ntfyOn\":" + String(cfg.ntfyOn ? "true" : "false");
  j += ",\"quiet\":{\"on\":" + String(cfg.quietOn ? "true" : "false") + ",\"from\":" + String(cfg.quietFrom) +
       ",\"to\":" + String(cfg.quietTo) + ",\"now\":" + String(inQuiet() ? "true" : "false") + "}";
  j += ",\"ip\":\"" + (WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : String("")) + "\"";
  j += ",\"version\":\"" FW_VERSION "\"";
  j += ",\"now\":" + String(nowEpoch());
  j += ",\"uptime\":" + String(millis() / 1000);
  j += ",\"firstDay\":" + String(cfg.firstDay);
  j += ",\"eaten\":" + String(cfg.totalEaten, 0);
  j += ",\"price\":" + String(cfg.price, 2);
  j += ",\"cats\":\"" + jsonEscape(cfg.cats) + "\"";
  j += ",\"visitsToday\":" + String(visitsToday);
  j += ",\"tg\":{\"set\":" + String(tgToken.length() ? "true" : "false") +
       ",\"bot\":\"" + jsonEscape(tgBot) + "\",\"pair\":" + String(tgPairing() ? (int32_t)(tgPairUntil - millis()) / 1000 : 0) +
       ",\"chats\":" + tgChatsJson() + "}";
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
    j += '['; j += String(r.t); j += ','; j += String(r.g); j += ','; j += String(r.used); j += ','; j += String(r.visits); j += ']';
  }
  j += "]}";
  server.send(200, "application/json", j);
}

void handleEvents() {
  String j; j.reserve(3000);
  j = "{\"e\":[";
  for (int i = 0; i < eCount; i++) {
    const EventRec& r = events[(eHead - eCount + i + EN) % EN];
    if (i) j += ',';
    j += '['; j += String(r.t); j += ','; j += String(r.type); j += ','; j += String(r.val); j += ']';
  }
  j += "],\"v\":[";
  for (int i = 0; i < vCount; i++) {
    const VisitRec& r = visits[(vHead - vCount + i + VN) % VN];
    if (i) j += ',';
    j += '['; j += String(r.t); j += ','; j += String(r.dur); j += ','; j += String(r.kg10); j += ']';
  }
  j += "]}";
  server.send(200, "application/json", j);
}

// Katten uit het dashboard: "Naam:4.3;Naam:5.2". Maximaal 4, gewicht 0,5 tot 15 kg.
String cleanCats(const String& in) {
  String out; int n = 0; unsigned int i = 0;
  while (i <= in.length() && n < 4) {
    int end = in.indexOf(';', i); if (end < 0) end = in.length();
    String part = in.substring(i, end); i = end + 1;
    int c = part.indexOf(':'); if (c < 0) continue;
    String name, raw = part.substring(0, c);
    for (unsigned int k = 0; k < raw.length() && name.length() < 20; k++) {
      char ch = raw[k];
      if (ch == '"' || ch == '\\' || ch == ';' || ch == ':' || (unsigned char)ch < 32) continue;
      name += ch;
    }
    name.trim();
    float kgw = part.substring(c + 1).toFloat();
    if (name.length() == 0 || kgw < 0.5f || kgw > 15) continue;
    if (n) out += ';';
    out += name + ":" + String(kgw, 1); n++;
    if (end >= (int)in.length()) break;
  }
  return out;
}

// ---------- Pincode ----------
// Kijken mag iedereen op je wifi; iets veranderen (instellingen, Telegram, wifi,
// updates) vraagt de pincode zodra die is ingesteld. Het dashboard stuurt hem mee
// in de kop X-Pin. Na 5 keer fout: 5 minuten op slot.
// Vergeten? Houd de BOOT-knop op de ESP32 5 seconden ingedrukt.
const int PIN_BOOT = 0;
uint8_t pinFails = 0;
uint32_t pinLockUntil = 0, bootDownSince = 0;

bool pinLocked() { return pinLockUntil && (int32_t)(pinLockUntil - millis()) > 0; }

// true als het verzoek de juiste pincode heeft (of er geen pincode is).
bool pinValid() {
  if (!pinCode.length()) return true;
  if (pinLocked()) return false;
  return server.header("X-Pin") == pinCode;
}

void pinFailed() {
  if (++pinFails >= 5) {
    pinFails = 0;
    pinLockUntil = millis() + 300000UL;
    if (!pinLockUntil) pinLockUntil = 1;
    lastEvent = "5 keer een verkeerde pincode: 5 minuten op slot";
  }
}

// Stuurt zelf het antwoord als het niet mag.
bool pinCheck() {
  if (pinValid()) { pinFails = 0; return true; }
  if (pinLocked()) { server.send(429, "text/plain", "Te vaak een verkeerde pincode. Probeer het over 5 minuten opnieuw."); return false; }
  pinFailed();
  server.send(401, "text/plain", "Pincode nodig of onjuist.");
  return false;
}

void pinButtonLoop() {
  if (digitalRead(PIN_BOOT) == LOW) {
    if (!bootDownSince) bootDownSince = millis() | 1;
    else if (millis() - bootDownSince > 5000 && pinCode.length()) {
      pinCode = ""; prefs.putString("pin", "");
      pinLockUntil = 0; pinFails = 0;
      lastEvent = "Pincode gewist met de BOOT-knop";
      notify("Pincode gewist", "De pincode is gewist met de knop op de weegschaal. Stel op het dashboard een nieuwe in.", "lock", 3, 3);
    }
  } else bootDownSince = 0;
}

String dashUrl() {
  return WiFi.status() == WL_CONNECTED ? "http://" + WiFi.localIP().toString() : String("http://" HOSTNAME ".local");
}

// Een vreemde website in je browser mag de weegschaal niet bedienen: die kan de kop X-Kv
// niet meesturen, en een nagemaakte domeinnaam valt af op de Host-kop.
bool hostOk() {
  String h = server.hostHeader(); h.toLowerCase();
  int c = h.indexOf(':'); if (c >= 0) h = h.substring(0, c);
  if (!h.length() || h.startsWith(HOSTNAME)) return true;
  for (unsigned int i = 0; i < h.length(); i++) if (!isdigit((unsigned char)h[i]) && h[i] != '.') return false;
  return true;
}
bool fromDashboard() { return hostOk() && server.header("X-Kv") == "1"; }

// Hoektest: het dashboard vraagt snel achter elkaar de kale meetwaarde op. Zolang dat loopt staat het
// gewone meten stil, zodat testgewichten geen "ton eraf" of "bijgevuld" opleveren.
uint32_t testAt = 0;
bool testing() { return testAt && millis() - testAt < 15000; }
void handleRaw() {
  if (!fromDashboard()) { server.send(403, "text/plain", "Dit kan alleen vanaf het dashboard zelf."); return; }
  testAt = millis() ? millis() : 1;
  long v[3]; bool ok = true;
  for (int i = 0; i < 3 && ok; i++) { ok = scale.wait_ready_timeout(400); if (ok) v[i] = scale.read(); }
  if (ok) std::sort(v, v + 3);
  bool vast = ok && (v[1] >= 8388607L || v[1] <= -8388608L);
  server.send(200, "application/json", String("{\"ok\":") + (ok ? "true" : "false") + ",\"vast\":" + (vast ? "true" : "false") +
              ",\"raw\":" + String(ok ? v[1] : 0L) + "}");
}

// Na opnieuw ijken zijn oude metingen niet meer vergelijkbaar.
void forgetLevels() {
  clearBuckets(); levelRef = -1; dayMin = 1e9; hourMin = 1e9; cfg.dayRef = -1; guess.active = false;
}

void handleAct() {
  if (!fromDashboard()) { server.send(403, "text/plain", "Dit kan alleen vanaf het dashboard zelf. Ververs de pagina en probeer het opnieuw."); return; }
  if (!pinCheck()) return;
  String a = server.arg("do");
  float g = server.arg("g").toFloat();
  if (!std::isfinite(g)) { server.send(400, "text/plain", "Vul een getal in."); return; }
  long raw = 0;
  if ((a == "tare" || a == "cal") && !readRawMedian(raw)) { server.send(500, "text/plain", "Sensor reageert niet."); return; }

  if (a == "tare") {
    cfg.zero = raw; forgetLevels(); saveCfg(); resetRing(0);
    server.send(200, "text/plain", "Nulpunt gezet.");
  } else if (a == "cal") {
    if (g < 100) { server.send(400, "text/plain", "Gebruik een gewicht van minstens 100 g (liefst een paar kilo)."); return; }
    float f = (raw - cfg.zero) / g;
    if (fabs(f) < 1) { server.send(400, "text/plain", "Te weinig verschil gemeten. Staat het gewicht erop en is het nulpunt eerst gezet?"); return; }
    cfg.factor = f; cfg.calibrated = true; forgetLevels(); saveCfg(); resetRing(g); state = PRESENT;
    server.send(200, "text/plain", "Gekalibreerd.");
  } else if (a == "bin") {
    if (!cfg.calibrated) { server.send(400, "text/plain", "Eerst kalibreren."); return; }
    if (g > 0 && (g < 100 || g > 30000)) { server.send(400, "text/plain", "Vul een gewicht tussen 0,1 en 30 kg in."); return; }
    bool typed = g > 0;
    if (!typed && totalG < 100) { server.send(400, "text/plain", "Ik meet geen ton. Zet hem leeg op de weegschaal en wacht een halve minuut."); return; }
    cfg.bin = typed ? g : totalG; cfg.binSet = true; cfg.lowActive = false; forgetLevels(); saveCfg(); dropLowQueued();
    addHour(foodG());
    server.send(200, "text/plain", "Lege ton: " + kg(cfg.bin) + (typed ? String(" (ingevuld).") : String(". Vul hem nu maar.")));
  } else if (a == "thr") {
    if (g < 100 || g > 50000) { server.send(400, "text/plain", "Kies een grens tussen 100 en 50000 gram."); return; }
    cfg.thr = g;
    if (cfg.lowActive && bCount && lastBucket() >= g) { cfg.lowActive = false; dropLowQueued(); }
    saveCfg();
    server.send(200, "text/plain", "Grens opgeslagen: " + kg(g) + ".");
  } else if (a == "topic") {
    String t = cleanTopic(server.arg("t"));
    if (t.length() < 6) { server.send(400, "text/plain", "Gebruik minstens 6 tekens (letters, cijfers, - of _)."); return; }
    cfg.topic = t; saveCfg();
    server.send(200, "text/plain", "Onderwerp opgeslagen: " + t);
  } else if (a == "quiet") {
    int f = server.arg("from").toInt(), t = server.arg("to").toInt();
    if (f < 0 || f >= 1440 || t < 0 || t >= 1440) { server.send(400, "text/plain", "Ongeldige tijd."); return; }
    cfg.quietOn = server.arg("on") != "0"; cfg.quietFrom = f; cfg.quietTo = t; saveCfg();
    char b[80];
    snprintf(b, sizeof b, "Nachtrust %s: %02d:%02d tot %02d:%02d.", cfg.quietOn ? "aan" : "uit", f / 60, f % 60, t / 60, t % 60);
    server.send(200, "text/plain", cfg.quietOn ? String(b) + " Meldingen in die tijd komen 's ochtends." : String("Nachtrust uit: meldingen komen meteen, ook 's nachts."));
    flushQueue();
  } else if (a == "ntfy") {
    bool on = server.arg("on") != "0";
    if (!on && !tgReady()) { server.send(400, "text/plain", "Stel eerst de Telegram-bot in en koppel een chat. Anders krijg je geen meldingen meer."); return; }
    cfg.ntfyOn = on; saveCfg();
    server.send(200, "text/plain", on ? "ntfy staat weer aan." : "ntfy staat uit. Meldingen komen nu alleen via Telegram.");
  } else if (a == "test") {
    Msg m{"Testmelding", "De kattenvoer-weegschaal werkt. Nu: " + kg(foodG()) + ".", "cat", 3, 1};
    String r = !cfg.ntfyOn ? String("ntfy: staat uit.") : ntfySend(m) ? String("ntfy: verstuurd.") : String("ntfy: mislukt. Is er internet?");
    if (tgReady()) r += tgSendAll(tgText(m), "") ? " Telegram: verstuurd." : " Telegram: mislukt.";
    server.send(200, "text/plain", r);
  } else if (a == "tgtoken") {
    String t = server.arg("t"); t.trim();
    if (t.length() == 0) {
      tgToken = ""; tgBot = ""; tgChats = ""; tgPairUntil = 0;
      if (!cfg.ntfyOn) { cfg.ntfyOn = true; saveCfg(); }   // anders komt er geen enkele melding meer
      prefs.putString("tgTok", ""); prefs.putString("tgBot", ""); tgSaveChats();
      server.send(200, "text/plain", "Telegram-bot verwijderd."); return;
    }
    int colon = t.indexOf(':');
    bool shape = colon > 3 && t.length() > colon + 20;
    for (unsigned int k = 0; shape && k < t.length(); k++) {
      char ch = t[k];
      if (!(isalnum((unsigned char)ch) || ch == ':' || ch == '_' || ch == '-')) shape = false;
    }
    if (!shape) { server.send(400, "text/plain", "Dit lijkt geen bot-sleutel. Hij ziet eruit als 123456789:ABC... en je krijgt hem van @BotFather."); return; }
    int code;
    String body = tgCall("getMe", "{}", code, t);
    if (code != 200) { server.send(400, "text/plain", code < 0 ? "Telegram is nu niet bereikbaar. Probeer het zo nog eens." : "Telegram kent deze sleutel niet. Kopieer hem opnieuw uit @BotFather."); return; }
    tgToken = t; tgBot = cleanName(jsonField(body, "username")); tgSynced = false; tgOffset = "-1"; tgBackoffUntil = 0; tgCmdsSet = false;
    prefs.putString("tgTok", tgToken); prefs.putString("tgBot", tgBot);
    tgPairUntil = millis() + 300000UL;
    server.send(200, "text/plain", "Bot @" + tgBot + " ingesteld. Stuur hem nu binnen 5 minuten /start in Telegram om je chat te koppelen.");
  } else if (a == "pin") {
    String n = server.arg("n"); n.trim();
    bool ok = n.length() == 0 || (n.length() >= 4 && n.length() <= 8);
    for (unsigned int k = 0; ok && k < n.length(); k++) if (!isdigit((unsigned char)n[k])) ok = false;
    if (!ok) { server.send(400, "text/plain", "Kies een pincode van 4 tot 8 cijfers."); return; }
    pinCode = n; prefs.putString("pin", pinCode); pinFails = 0;
    lastEvent = n.length() ? "Pincode ingesteld" : "Pincode uitgezet";
    server.send(200, "text/plain", n.length() ? "Pincode ingesteld. Dit toestel onthoudt hem." : "Pincode uitgezet: iedereen op je wifi kan weer instellingen veranderen.");
  } else if (a == "tgpair") {
    if (!tgToken.length()) { server.send(400, "text/plain", "Stel eerst een bot in."); return; }
    if (tgChatCount() >= TG_MAX_CHATS) { server.send(400, "text/plain", "Er zijn al 5 chats gekoppeld. Haal er eerst een weg."); return; }
    tgPairUntil = millis() + 300000UL;
    server.send(200, "text/plain", "Stuur binnen 5 minuten /start naar @" + tgBot + " (of in een groep waar de bot in zit).");
  } else if (a == "tgdel") {
    tgRemoveChat(server.arg("id"));
    server.send(200, "text/plain", "Chat losgekoppeld.");
  } else if (a == "cats") {
    cfg.cats = cleanCats(server.arg("c")); saveCfg();
    server.send(200, "text/plain", cfg.cats.length() ? String("Katten opgeslagen.") : String("Geen katten meer ingesteld."));
  } else if (a == "price") {
    if (g < 0 || g > 100) { server.send(400, "text/plain", "Ongeldige prijs."); return; }
    cfg.price = g; saveCfg();
    server.send(200, "text/plain", g > 0 ? "Prijs opgeslagen." : "Prijs gewist.");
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

bool updateAllowed = false, updateStarted = false;

void handleUpdateDone() {
  if (!fromDashboard()) { server.send(403, "text/plain", "Dit kan alleen vanaf het dashboard zelf."); return; }
  if (!updateAllowed) {
    if (pinValid()) { server.send(400, "text/plain", "Geen bestand ontvangen."); return; }
    if (pinLocked()) { server.send(429, "text/plain", "Te vaak een verkeerde pincode. Probeer het over 5 minuten opnieuw."); return; }
    pinFailed();
    server.send(401, "text/plain", "Pincode nodig of onjuist.");
    return;
  }
  bool ok = updateStarted && !Update.hasError();
  updateAllowed = updateStarted = false;
  server.send(ok ? 200 : 500, "text/plain",
              ok ? String("Bijgewerkt! De weegschaal herstart.") : String("Bijwerken mislukt: ") + Update.errorString());
  if (ok) { delay(500); ESP.restart(); }
}

void handleUpdateUpload() {
  HTTPUpload& up = server.upload();
  if (up.status == UPLOAD_FILE_START) {
    updateStarted = false;
    updateAllowed = fromDashboard() && pinValid();
    if (!updateAllowed) return;
    updateStarted = true;
    pinFails = 0;
    if (!Update.begin(UPDATE_SIZE_UNKNOWN)) Serial.println("Update kan niet starten");
  } else if (!updateAllowed) {
    return;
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
  bool known = wm.getWiFiIsSaved();
  if (!known) wm.addParameter(&pTopic);        // later niet meer tonen: het portaal is open voor iedereen in de buurt
  std::vector<const char*> menu = {"wifi", "exit"};
  wm.setMenu(menu);
  // Het portaal heeft geen pincode, dus via die weg mag er geen andere software op.
  wm.setWebServerCallback([&wm]() {
    auto no = [&wm]() { wm.server->send(403, "text/plain", "Bijwerken kan alleen via het dashboard."); };
    wm.server->on("/update", no);
    wm.server->on("/u", no);
  });
  wm.setTitle("Kattenvoer");
  wm.setConnectTimeout(known ? 120 : 30);      // na stroomuitval start de router langzamer dan de weegschaal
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
  pinMode(PIN_BOOT, INPUT_PULLUP);
  tgClient.setCACert(TG_CA);
  tgClient.setHandshakeTimeout(10);

  setupWifi();

  configTzTime(TZ_INFO, "pool.ntp.org", "time.google.com");
  MDNS.begin(HOSTNAME);
  MDNS.addService("http", "tcp", 80);

  server.on("/", []() { server.send_P(200, "text/html; charset=utf-8", PAGE); });
  server.on("/api", []() { if (hostOk()) handleApi(); else server.send(403); });
  server.on("/history", []() { if (hostOk()) handleHistory(); else server.send(403); });
  server.on("/events", []() { if (hostOk()) handleEvents(); else server.send(403); });
  server.on("/raw", handleRaw);
  server.on("/act", HTTP_POST, handleAct);
  server.on("/update", HTTP_POST, handleUpdateDone, handleUpdateUpload);
  const char* hdrs[] = {"X-Pin", "X-Kv"};
  server.collectHeaders(hdrs, 2);
  server.begin();

  long raw;
  if (cfg.calibrated && readRawMedian(raw)) resetRing(rawToG(raw));
  // Stand van voor de herstart, zodat bijvullen terwijl de stroom eraf was toch wordt gezien.
  if (cfg.binSet && hCount) levelRef = hours[(hHead - 1 + HN) % HN].g;
  hourStart = millis();
}

// millis() loopt rond: een verlopen tijdstip dat blijft staan lijkt na 25 dagen weer in de toekomst.
void expireTimers() {
  for (uint32_t* t : {&muteUntil, &tgPairUntil, &tgBackoffUntil, &pinLockUntil})
    if (*t && (int32_t)(*t - millis()) <= 0) *t = 0;
}

void loop() {
  expireTimers();
  server.handleClient();
  uint32_t now = millis();

  if (now - lastSample >= SAMPLE_MS) {
    lastSample = now;
    if (!testing()) { testAt = 0; takeSample(); }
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
  if ((!priceChecked && now > 120000) || now - lastPriceCheck >= PRICE_EVERY_MS) {
    lastPriceCheck = now;
    checkPrices();
  }
  tgLoop();
  pinButtonLoop();
  reminderLoop();
  if (now - lastRetry >= 60000) {
    lastRetry = now;
    flushQueue();
  }
  if (!bootMsgSent && now > 60000 && WiFi.status() == WL_CONNECTED) {
    bootMsgSent = true;
    bool ready = cfg.calibrated && cfg.binSet && sensorOk;
    if (ready) logEvent(EV_BOOT, foodG() / 100);
    String body = ready ? "Er zit " + kg(foodG()) + " in de ton." : String("De weegschaal is nog niet helemaal ingesteld.");
    notify("Weegschaal gestart", body + "\nDashboard: " + dashUrl(), "cat", 1, 3);
    if (prefs.getBool("lowPend", false)) {   // "bijna op" wachtte nog toen de stroom wegviel
      prefs.putBool("lowPend", false);
      if (ready && cfg.lowActive && !cfg.boughtAt && foodG() < cfg.thr)
        notify("Kattenvoer bijna op", "Nog " + kg(foodG()) + " in de ton" + daysText() + ". Tijd om nieuw voer te halen.", "cat,shopping_cart", 4, 1);
    }
  }
}

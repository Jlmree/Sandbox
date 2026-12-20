// Kattenvoer-weegschaal
// ESP32 + HX711 + 4 weegcellen onder de voerton.
// Stuurt via ntfy een pushbericht als het voer bijna op is, een wekelijks
// statusbericht, en een waarschuwing als de metingen niet meer kloppen.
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
#include <time.h>
#include <algorithm>
#include "HX711.h"   // bibliotheek "HX711" van Bogdan Necula
#include "config.h"
#include "certs.h"

// ---------- Instellingen voor de meting ----------
const uint32_t SAMPLE_MS       = 5000;   // elke 5 s een meting
const int      READS_PER_SAMPLE = 11;    // mediaan van 11 ruwe metingen
const float    LIFT_G          = 400;    // minder dan dit op het plateau = ton eraf
const float    REFILL_G        = 800;    // zoveel erbij na terugzetten = bijgevuld
const int      LOW_SAMPLES     = 360;    // 30 min aanhoudend laag voor de melding
const float    RISE_WARN_G     = 500;    // zoveel zwaarder zonder vullen = verdacht
const char*    TZ_INFO         = "CET-1CEST,M3.5.0,M10.5.0/3";

HX711 scale;
WebServer server(80);
Preferences prefs;

// ---------- Opgeslagen instellingen en toestand (NVS) ----------
struct Config {
  long  zero      = 0;      // ruwe waarde bij leeg plateau
  float factor    = 1;      // ruwe eenheden per gram
  bool  calibrated = false;
  float bin       = 0;      // gewicht lege ton (g)
  bool  binSet    = false;
  float thr       = DEFAULT_THRESHOLD_G;
  float avgDaily  = 0;      // gemiddeld verbruik (g/dag)
  int   avgDays   = 0;
  float dayRef    = -1;     // voerstand bij de vorige dagcheck
  bool  lowActive = false;
  long  lowSentAt = 0;      // epoch van laatste "bijna op"-melding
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
  prefs.putBool("low", cfg.lowActive);
  prefs.putLong("lowAt", cfg.lowSentAt);
}

void loadCfg() {
  cfg.zero       = prefs.getLong("zero", 0);
  cfg.factor     = prefs.getFloat("factor", 1);
  cfg.calibrated = prefs.getBool("cal", false);
  cfg.bin        = prefs.getFloat("bin", 0);
  cfg.binSet     = prefs.getBool("binSet", false);
  cfg.thr        = prefs.getFloat("thr", DEFAULT_THRESHOLD_G);
  cfg.avgDaily   = prefs.getFloat("avg", 0);
  cfg.avgDays    = prefs.getInt("avgDays", 0);
  cfg.dayRef     = prefs.getFloat("dayRef", -1);
  cfg.lowActive  = prefs.getBool("low", false);
  cfg.lowSentAt  = prefs.getLong("lowAt", 0);
  if (cfg.factor == 0) { cfg.factor = 1; cfg.calibrated = false; }
}

// ---------- Toestand in het geheugen ----------
enum State { PRESENT, LIFTED, SETTLING };
State state = PRESENT;

long  lastRaw = 0;
bool  sensorOk = false;
int   sensorFails = 0;
float sampleG = 0;              // laatste losse meting (totaal, gram)
float ring[5]; int ringN = 0, ringPos = 0;
float totalG = 0;               // mediaan van de laatste 5 metingen
int   belowCount = 0, aboveCount = 0, settleCount = 0, lowCount = 0;
long  liftRaw[4]; float liftG[4]; int liftN = 0; bool rezeroDone = false;
float foodBeforeLift = 0;
bool  skipNextDaily = false;
float hourMin = 1e9, lastHourMin = -1;
uint32_t hourStart = 0, lastSample = 0, lastRetry = 0;
int   lastDailyYday = -1, lastStatusYday = -1, lastSensorWarnYday = -1;
long  lastSensorWarnMs = -1;
bool  bootMsgSent = false;
String lastEvent = "Opgestart";

// ---------- Hulpfuncties ----------
float foodG() { return cfg.binSet ? max(0.0f, totalG - cfg.bin) : totalG; }

bool timeValid() { return time(nullptr) > 1700000000; }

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
  for (char c : s) {
    if (c == '"' || c == '\\') { o += '\\'; o += c; }
    else if (c == '\n') o += "\\n";
    else o += c;
  }
  return o;
}

// ---------- ntfy, met een kleine wachtrij als wifi even weg is ----------
struct Msg { String title, body, tags; int prio; };
Msg queue[6]; int queueN = 0;

bool ntfySend(const Msg& m) {
  if (WiFi.status() != WL_CONNECTED) return false;
  WiFiClientSecure client;
  client.setCACert(NTFY_CA);
  HTTPClient http;
  if (!http.begin(client, NTFY_SERVER)) return false;
  http.addHeader("Content-Type", "application/json");
  String json = String("{\"topic\":\"") + NTFY_TOPIC +
                "\",\"title\":\"" + jsonEscape(m.title) +
                "\",\"message\":\"" + jsonEscape(m.body) +
                "\",\"priority\":" + m.prio +
                ",\"tags\":[\"" + m.tags + "\"]}";
  int code = http.POST(json);
  http.end();
  Serial.printf("ntfy %d: %s\n", code, m.title.c_str());
  return code >= 200 && code < 300;
}

void notify(const String& title, const String& body, const char* tags, int prio = 3) {
  lastEvent = title;
  Msg m{title, body, tags, prio};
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

void sensorWarning(const String& why) {
  struct tm t; bool tv = timeValid() && getLocalTime(&t, 10);
  if (tv) {
    if (t.tm_yday == lastSensorWarnYday) return;   // hoogstens 1x per dag
    lastSensorWarnYday = t.tm_yday;
  } else {
    if (lastSensorWarnMs >= 0 && millis() - (uint32_t)lastSensorWarnMs < 86400000UL) return;
    lastSensorWarnMs = millis();
  }
  notify("Weegschaal controleren", why + " Kijk even in de ton; zet zo nodig het nulpunt opnieuw via http://" HOSTNAME ".local", "warning", 4);
}

void handleLift(long raw, float g) {
  // Ton staat eraf: wacht tot de meting stil staat en zet dan het nulpunt opnieuw.
  liftRaw[liftN % 4] = raw; liftG[liftN % 4] = g; liftN++;
  if (rezeroDone || liftN < 4) return;
  float mn = 1e9, mx = -1e9; long long sum = 0;
  for (int i = 0; i < 4; i++) { mn = min(mn, liftG[i]); mx = max(mx, liftG[i]); sum += liftRaw[i]; }
  if (mx - mn < 30 && fabs(g) < LIFT_G) {
    long newZero = (long)(sum / 4);
    float drift = (newZero - cfg.zero) / cfg.factor;
    cfg.zero = newZero; rezeroDone = true;
    prefs.putLong("zero", cfg.zero);
    Serial.printf("Nulpunt automatisch gecorrigeerd (drift %.0f g)\n", drift);
    lastEvent = "Nulpunt bijgesteld (" + String((int)drift) + " g drift)";
  }
}

void afterPutBack() {
  float food = foodG();
  if (food - foodBeforeLift > REFILL_G) {
    cfg.lowActive = false; cfg.dayRef = food; skipNextDaily = true; lowCount = 0;
    hourMin = 1e9; lastHourMin = -1;   // oude, lage standen niet meer meetellen
    saveCfg();
    notify("Kattenvoer bijgevuld", "Er zit nu " + kg(food) + " in de ton.", "cat", 2);
  } else {
    lastEvent = "Ton teruggezet (" + kg(food) + ")";
  }
}

void checkLow() {
  float food = foodG();
  if (food < cfg.thr) { if (lowCount < LOW_SAMPLES) lowCount++; }
  else lowCount = 0;
  if (food > cfg.thr + REFILL_G && cfg.lowActive) { cfg.lowActive = false; saveCfg(); }

  long now = time(nullptr);
  if (lowCount >= LOW_SAMPLES) {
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
}

void dailyCheck() {
  if (lastHourMin < 0) return;
  float day = lastHourMin;   // laagste stand van het afgelopen uur: een kat op de ton telt niet mee
  if (cfg.dayRef >= 0 && !skipNextDaily) {
    float delta = cfg.dayRef - day;   // verbruik sinds gisteren
    if (delta < -RISE_WARN_G) {
      sensorWarning("De ton lijkt " + kg(-delta) + " zwaarder geworden zonder dat hij is bijgevuld.");
    } else if (cfg.avgDays >= 3 && delta > max(3 * cfg.avgDaily, 400.0f)) {
      sensorWarning("Er is in een dag " + kg(delta) + " verdwenen, veel meer dan normaal (" +
                    String((int)cfg.avgDaily) + " g/dag).");
    } else if (delta >= 0) {
      cfg.avgDaily = cfg.avgDays == 0 ? delta : 0.7f * cfg.avgDaily + 0.3f * delta;
      cfg.avgDays++;
    }
  }
  skipNextDaily = false;
  cfg.dayRef = day;
  saveCfg();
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
    if (++sensorFails == 12) sensorWarning("De weegsensor (HX711) reageert al een minuut niet.");
    return;
  }
  sensorOk = true; sensorFails = 0; lastRaw = raw;
  if (!cfg.calibrated) return;

  float g = rawToG(raw);
  sampleG = g;

  switch (state) {
    case PRESENT:
      pushRing(g);
      if (g < LIFT_G) {
        if (++belowCount >= 3) {
          state = LIFTED; liftN = 0; rezeroDone = false; aboveCount = 0;
          lastEvent = "Ton van de weegschaal getild";
        }
      } else {
        belowCount = 0;
        foodBeforeLift = foodG();
        hourMin = min(hourMin, foodG());
        if (cfg.binSet) checkLow();
      }
      break;

    case LIFTED:
      if (g > LIFT_G) {
        if (++aboveCount >= 3) { state = SETTLING; settleCount = 0; }
      } else {
        aboveCount = 0;
        handleLift(raw, g);
      }
      break;

    case SETTLING:   // 30 s laten uitslingeren na het terugzetten
      if (g < LIFT_G) { state = LIFTED; aboveCount = 0; break; }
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
body{font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:16px;background:#faf7f2;color:#222}
h1{font-size:1.4em;margin:.2em 0}.big{font-size:3em;font-weight:700;margin:.1em 0}
.card{background:#fff;border-radius:12px;padding:14px 16px;margin:12px 0;box-shadow:0 1px 3px #0001}
.bar{height:14px;background:#eee;border-radius:7px;overflow:hidden}.bar div{height:100%;background:#d98b3a}
.low .bar div{background:#c0392b}small,.muted{color:#777}
button{font-size:1em;padding:9px 14px;border:0;border-radius:8px;background:#d98b3a;color:#fff;margin:4px 0}
button.sec{background:#888}input{font-size:1em;padding:8px;width:110px;border:1px solid #ccc;border-radius:8px}
td{padding:2px 8px 2px 0}ol{padding-left:20px}li{margin:8px 0}
</style></head><body>
<h1>🐱 Kattenvoer</h1>
<div class="card" id="main"><div class="big" id="food">…</div><div class="bar"><div id="fill" style="width:0"></div></div>
<p id="sub" class="muted"></p></div>
<div class="card"><table id="info"></table></div>
<div class="card"><b>Instellen</b>
<ol>
<li>Plateau leeg (geen ton erop):<br><button onclick="act('tare')">Nulpunt zetten</button></li>
<li>Zet iets met bekend gewicht erop (bijv. een fles met 5 liter water ≈ 5000 g):<br>
<input id="cal" type="number" value="5000"> g <button onclick="act('cal','&g='+v('cal'))">Kalibreren</button></li>
<li>Zet de <b>lege</b> ton erop:<br><button onclick="act('bin')">Dit is de lege ton</button></li>
<li>Vul de ton. Klaar!</li></ol>
Melding onder <input id="thr" type="number"> g <button onclick="act('thr','&g='+v('thr'))">Opslaan</button><br>
<button class="sec" onclick="act('test')">Testmelding sturen</button>
<button class="sec" onclick="if(confirm('Gemiddeld verbruik wissen?'))act('resetavg')">Verbruik wissen</button>
</div>
<script>
const v=id=>document.getElementById(id).value;let thrSet=false;
async function act(a,x=''){const r=await fetch('/act?do='+a+x,{method:'POST'});alert(await r.text());load()}
async function load(){try{const d=await (await fetch('/api')).json();
const f=document.getElementById('food');
if(!d.sensorOk){f.textContent='Sensor?';}else if(!d.calibrated){f.textContent='Niet gekalibreerd';}
else f.textContent=(d.food/1000).toFixed(1)+' kg';
const cap=Math.max(d.peak,d.food,1);document.getElementById('fill').style.width=Math.min(100,100*d.food/cap)+'%';
document.getElementById('main').className='card'+(d.food<d.thr?' low':'');
document.getElementById('sub').textContent=(d.days>=0?'Nog ongeveer '+Math.round(d.days)+' dagen. ':'')+'Laatste: '+d.event;
if(!thrSet){document.getElementById('thr').value=d.thr;thrSet=true}
const rows=[['Totaal op plateau',(d.total/1000).toFixed(2)+' kg'],['Lege ton',d.binSet?(d.bin/1000).toFixed(2)+' kg':'nog niet ingesteld'],
['Status',{0:'Ton staat erop',1:'Ton eraf',2:'Ton net teruggezet'}[d.state]],
['Verbruik',d.avgDays>=3?d.avg.toFixed(0)+' g/dag':'nog aan het leren ('+d.avgDays+'/3 dagen)'],
['Bijna-op-melding',d.low?'verstuurd':'nee'],['Wifi',d.rssi+' dBm'],['Wachtrij meldingen',d.queue]];
document.getElementById('info').innerHTML=rows.map(r=>'<tr><td class="muted">'+r[0]+'</td><td>'+r[1]+'</td></tr>').join('');
}catch(e){}}
load();setInterval(load,5000);
</script></body></html>)HTML";

float peakFood = 0;

void handleApi() {
  peakFood = max(peakFood, foodG());
  String j = "{";
  j += "\"sensorOk\":" + String(sensorOk ? "true" : "false");
  j += ",\"calibrated\":" + String(cfg.calibrated ? "true" : "false");
  j += ",\"total\":" + String(totalG, 0);
  j += ",\"food\":" + String(foodG(), 0);
  j += ",\"peak\":" + String(max(peakFood, cfg.thr * 4), 0);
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
  j += ",\"event\":\"" + jsonEscape(lastEvent) + "\"}";
  server.send(200, "application/json", j);
}

void handleAct() {
  String a = server.arg("do");
  float g = server.arg("g").toFloat();
  long raw;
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
    cfg.bin = totalG; cfg.binSet = true; cfg.dayRef = -1; cfg.lowActive = false; saveCfg();
    server.send(200, "text/plain", "Lege ton: " + kg(cfg.bin) + ". Vul hem nu maar.");
  } else if (a == "thr") {
    if (g < 100) { server.send(400, "text/plain", "Ongeldige waarde."); return; }
    cfg.thr = g; saveCfg();
    server.send(200, "text/plain", "Grens opgeslagen: " + kg(g) + ".");
  } else if (a == "test") {
    Msg m{"Testmelding", "De kattenvoer-weegschaal werkt. Nu: " + kg(foodG()) + ".", "cat", 3};
    server.send(200, "text/plain", ntfySend(m) ? "Verstuurd, kijk op je telefoon." : "Versturen mislukt. Klopt het ntfy-onderwerp en is er internet?");
  } else if (a == "resetavg") {
    cfg.avgDaily = 0; cfg.avgDays = 0; cfg.dayRef = -1; saveCfg();
    server.send(200, "text/plain", "Verbruik gewist.");
  } else {
    server.send(400, "text/plain", "Onbekende actie.");
  }
}

// ---------- Setup en loop ----------
void setup() {
  Serial.begin(115200);
  prefs.begin("kattenvoer", false);
  loadCfg();

  scale.begin(PIN_HX_DT, PIN_HX_SCK);

  WiFi.mode(WIFI_STA);
  WiFi.setHostname(HOSTNAME);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(250);
  Serial.println(WiFi.status() == WL_CONNECTED ? "Wifi verbonden: " + WiFi.localIP().toString() : String("Wifi nog niet verbonden"));

  configTzTime(TZ_INFO, "pool.ntp.org", "time.google.com");
  MDNS.begin(HOSTNAME);
  MDNS.addService("http", "tcp", 80);

  server.on("/", []() { server.send_P(200, "text/html; charset=utf-8", PAGE); });
  server.on("/api", handleApi);
  server.on("/act", HTTP_POST, handleAct);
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
    if (hourMin < 1e8) lastHourMin = hourMin;
    hourMin = 1e9;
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

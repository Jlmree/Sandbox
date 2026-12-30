// Test van de Telegram-bot zonder internet: berichten erin, antwoorden eruit.
//   g++ -std=c++17 -Imock -I../kattenvoer tgtest.cpp -o tgtest && ./tgtest
#include "sketch.cpp"
#include <cstdio>
#include <vector>
#include <cstdlib>
#include <functional>

std::map<std::string, std::vector<uint8_t>> g_nvs; long g_nvsWrites = 0;
SerialClass Serial; EspClass ESP; WiFiClass WiFi; MDNSClass MDNS; UpdateClass Update;
void EspClass::restart() {}
int WiFiClass::status() { return WL_CONNECTED; }
bool HX711::wait_ready_timeout(unsigned long) { return true; }
long RAW = 0;
long HX711::read() { return RAW == 0 ? 1 : RAW == 999999 ? 0 : RAW; }   // 999999 = verwisselde draden (steeds 0)
uint32_t T = 1000;
uint32_t millis() { return T; }
time_t CLOCK = 1797900000 + 11 * 3600;   // 22-12-2026 11:40 (UTC in de test)
time_t sim_time(time_t* p) { time_t t = CLOCK; if (p) *p = t; return t; }
bool getLocalTime(struct tm* t, uint32_t) { time_t x = sim_time(nullptr); localtime_r(&x, t); return true; }
void configTzTime(const char*, const char*, const char*, const char*) {}
uint32_t esp_random() { return 4; }

std::vector<std::string> sent;
std::function<int(const std::string&)> antwoordCode;   // tests kunnen een foutcode teruggeven
int sim_ntfy_post(const char* json) { sent.push_back(json); return antwoordCode ? antwoordCode(json) : 200; }

int fails = 0;
void check(bool ok, const char* what) { printf("%s %s\n", ok ? "OK  " : "FOUT", what); if (!ok) fails++; }
bool sentHas(const char* chat, const char* text) {
  for (auto& s : sent) if (s.find(std::string("\"chat_id\":") + chat) != std::string::npos && s.find(text) != std::string::npos) return true;
  return false;
}
std::string upd(int id, const char* chat, const char* name, const char* text, bool group = false) {
  char b[512];
  if (group) snprintf(b, sizeof b, "{\"update_id\":%d,\"message\":{\"message_id\":5,\"from\":{\"id\":111,\"is_bot\":false,\"first_name\":\"Jelmer\"},"
    "\"chat\":{\"id\":%s,\"title\":\"%s\",\"type\":\"group\"},\"date\":1,\"text\":\"%s\"}}", id, chat, name, text);
  else snprintf(b, sizeof b, "{\"update_id\":%d,\"message\":{\"message_id\":5,\"from\":{\"id\":%s,\"is_bot\":false,\"first_name\":\"%s\"},"
    "\"chat\":{\"id\":%s,\"first_name\":\"%s\",\"type\":\"private\"},\"date\":1,\"text\":\"%s\"}}", id, chat, name, chat, name, text);
  return b;
}
String wrap(std::vector<std::string> u) { std::string s = "{\"ok\":true,\"result\":["; for (size_t i = 0; i < u.size(); i++) s += (i ? "," : "") + u[i]; return String(s + "]}"); }

int main() {
  prefs.begin("kattenvoer", false);
  loadCfg();
  cfg.calibrated = true; cfg.binSet = true; cfg.bin = 3000; totalG = 9300; state = PRESENT;
  cfg.avgDaily = 105; cfg.avgDays = 10; visitsToday = 3; cfg.cats = "Minoes:4.3;Tijger:5.2";
  tgToken = "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ";

  // Oude berichten bij het opstarten worden overgeslagen
  tgProcess(wrap({upd(10, "111", "Jelmer", "/voer")}), false);
  check(sent.empty() && tgOffset == "11", "oude berichten overgeslagen, offset 11");

  // Onbekende chat zonder koppelstand: geen toegang
  tgProcess(wrap({upd(11, "999", "Vreemde", "/voer")}), true);
  check(!tgKnown("999") && sentHas("999", "niet gekoppeld"), "vreemde chat niet gekoppeld, krijgt uitleg");
  check(!sentHas("999", "kg"), "vreemde chat ziet geen voerstand");

  // Koppelen
  tgPairUntil = millis() + 300000;
  sent.clear();
  tgProcess(wrap({upd(12, "111", "Jelmer", "/start"), upd(13, "-1001234567890", "Thuis \\ud83d\\udc31", "/start@KattenvoerBot", true)}), true);
  check(tgKnown("111") && tgKnown("-1001234567890"), "eigen chat en groep (groot negatief id) gekoppeld");
  check(sentHas("111", "Gekoppeld") && sentHas("-1001234567890", "Gekoppeld"), "bevestiging naar beide");
  printf("     chats: %s\n", tgChats.c_str());
  tgPairUntil = 0;

  // Vragen
  sent.clear();
  tgProcess(wrap({upd(14, "111", "Jelmer", "/voer"), upd(15, "-1001234567890", "Thuis", "/katten@KattenvoerBot", true), upd(16, "111", "Jelmer", "Hoi")}), true);
  check(sentHas("111", "6.3 kg") && sentHas("111", "105 g per dag"), "/voer geeft 6.3 kg en verbruik");
  // /katten staat voorlopig uit (TOON_KATTEN = false): de groep krijgt het hulplijstje
  check(TOON_KATTEN ? sentHas("-1001234567890", "3 bezoekjes") : (sentHas("-1001234567890", "/prijs") && !sentHas("-1001234567890", "bezoekjes")), "/katten in de groep");
  check(sent.size() == 2, "gewone tekst krijgt geen antwoord");
  check(tgOffset == "17", "offset loopt door");

  // Ton eraf
  sent.clear(); state = LIFTED;
  tgProcess(wrap({upd(17, "111", "Jelmer", "/voer")}), true);
  check(sentHas("111", "niet op de weegschaal"), "/voer als de ton eraf is");
  state = PRESENT;

  // Meldingen gaan naar ntfy en alle chats
  sent.clear();
  notify("Kattenvoer bijna op", "Nog 1.9 kg <weinig> & snel", "cat", 4);
  int ntfy = 0; for (auto& s : sent) if (s.find("\"topic\"") != std::string::npos) ntfy++;
  check(ntfy == 1 && sentHas("111", "<b>Kattenvoer bijna op</b>") && sentHas("-1001234567890", "bijna op"), "melding naar ntfy + 2 chats");
  check(sentHas("111", "&lt;weinig&gt; &amp; snel"), "HTML-tekens worden ontsnapt");

  // Loskoppelen
  tgRemoveChat("-1001234567890");
  check(tgKnown("111") && !tgKnown("-1001234567890"), "groep losgekoppeld, eigen chat blijft");
  check(tgChatsJson() == String("[[\"111\",\"Jelmer\"]]"), "chatlijst voor het dashboard");

  // Kwaadaardige naam kan de opslag niet breken
  tgPairUntil = millis() + 300000; sent.clear();
  tgProcess(wrap({upd(18, "222", "a;b:c\\\"d", "/start")}), true);
  check(tgKnown("222") && tgChatCount() == 2, "rare tekens in naam veilig opgeslagen");
  printf("     chats: %s\n", tgChats.c_str());


  // ---------- pincode ----------
  auto act = [&](const char* doA, const char* pin, const char* n = nullptr) {
    server.args.clear(); server.headers.clear();
    server.args["do"] = doA; if (n) server.args["n"] = n;
    if (pin) server.headers["X-Pin"] = pin;
    handleAct(); return server.lastCode;
  };
  check(act("resetavg", nullptr) == 200, "zonder pincode mag alles");
  check(act("pin", nullptr, "12a4") == 400 && act("pin", nullptr, "123") == 400, "pincode moet 4-8 cijfers zijn");
  check(act("pin", nullptr, "4821") == 200 && pinCode == "4821", "pincode ingesteld");
  check(act("resetavg", nullptr) == 401, "zonder pincode geweigerd");
  check(act("resetavg", "4821") == 200, "met juiste pincode toegestaan");
  for (int k = 0; k < 4; k++) act("resetavg", "0000");
  check(act("resetavg", "1111") == 401 && act("resetavg", "4821") == 429, "na 5 fouten op slot, ook met de juiste");
  T += 301000;
  check(act("resetavg", "4821") == 200, "na 5 minuten weer open");
  server.headers.clear();
  server.up.status = UPLOAD_FILE_START; handleUpdateUpload();
  server.up.status = UPLOAD_FILE_END; handleUpdateUpload();
  handleUpdateDone();
  check(server.lastCode == 401, "update zonder pincode geweigerd");
  check(act("pin", "4821", "") == 200 && pinCode == "", "pincode uitzetten met de oude pincode");
  sent.clear();
  tgProcess(wrap({upd(30, "111", "Jelmer", "/dashboard")}), true);
  check(sentHas("111", "http://192.168.1.42"), "/dashboard geeft het IP-adres");

  // ---------- knoppen, gekocht, later, stil, menu ----------
  auto has = [&](const char* t) { for (auto& x : sent) if (x.find(t) != std::string::npos) return true; return false; };
  bestUrl = "https://www.voorbeeld.nl/rc-light-8kg"; bestShop = "voorbeeld.nl"; bestPrice = 59.95f;
  sent.clear();
  notify("Kattenvoer bijna op", "Nog 1.9 kg", "cat", 4, 1);
  if (getenv("DUMP")) for (auto& x : sent) fprintf(stderr, "%s\n", x.c_str());
  check(has("inline_keyboard") && has("callback_data\":\"gekocht") && has("callback_data\":\"later") && has("rc-light-8kg") && has("59,95"), "bijna op heeft knoppen (bestellen, gekocht, morgen)");
  sent.clear();
  notify("Kattenvoer in de aanbieding", "x", "moneybag", 3, 2);
  check(has("Naar voorbeeld.nl") && !has("callback_data"), "aanbieding heeft knop naar de winkel");
  sent.clear();
  notify("Kattenvoer bijgevuld", "x", "cat", 2);
  check(!has("inline_keyboard"), "gewone melding zonder knoppen");

  // gekocht via knop
  cfg.lowActive = true; cfg.boughtAt = 0; sent.clear();
  std::string cbq = "{\"update_id\":40,\"callback_query\":{\"id\":\"9876543210\",\"from\":{\"id\":111,\"first_name\":\"Jelmer\"},\"message\":{\"message_id\":7,\"chat\":{\"id\":111,\"type\":\"private\"},\"text\":\"Kattenvoer bijna op\"},\"data\":\"gekocht\"}}";
  tgProcess(wrap({cbq}), true);
  check(cfg.boughtAt != 0 && has("Jelmer heeft nieuw voer gekocht") && has("callback_query_id\":\"9876543210"), "knop Gekocht: genoteerd, iedereen hoort het, knop beantwoord");
  check(tgVoerText().indexOf("al nieuw voer gekocht") >= 0, "/voer zegt dat er al gekocht is");
  // vreemde chat mag niet op knoppen drukken
  cfg.boughtAt = 0; sent.clear();
  std::string cbx = cbq; cbx.replace(cbx.find("\"chat\":{\"id\":111"), 16, "\"chat\":{\"id\":999"); cbx.replace(cbx.find("\"update_id\":40"), 14, "\"update_id\":41");
  tgProcess(wrap({cbx}), true);
  check(cfg.boughtAt == 0 && has("niet gekoppeld"), "knop uit vreemde chat doet niets");
  // morgen herinneren
  sent.clear();
  std::string cbl = cbq; cbl.replace(cbl.find("\"data\":\"gekocht\""), 16, "\"data\":\"later\"  "); cbl.replace(cbl.find("\"update_id\":40"), 14, "\"update_id\":42");
  tgProcess(wrap({cbl}), true);
  check(laterAt > 0 && has("morgen om"), "knop Morgen: herinnering gepland");
  laterAt = sim_time(nullptr) - 1; sent.clear();
  reminderLoop();
  check(laterAt == 0 && has("Herinnering: kattenvoer kopen"), "herinnering komt op tijd");
  // /gekocht stopt herinneringen; bijvullen wist het
  sent.clear();
  tgProcess(wrap({upd(43, "111", "Jelmer", "/gekocht")}), true);
  check(cfg.boughtAt != 0, "/gekocht werkt");
  refillDetected(1900, 11900);
  check(cfg.boughtAt == 0 && laterAt == 0, "bijvullen wist gekocht en herinnering");

  // stil
  sent.clear();
  tgProcess(wrap({upd(44, "111", "Jelmer", "/stil 2")}), true);
  check(muted() && has("Stil tot"), "/stil 2 zet meldingen stil");
  int q0 = queueN; sent.clear();
  notify("Weegschaal controleren", "test", "warning", 4);
  check(queueN == q0 + 1 && !has("Weegschaal controleren"), "melding wacht tijdens stil");
  tgProcess(wrap({upd(45, "111", "Jelmer", "/stil uit")}), true);
  check(!muted() && has("Weegschaal controleren") && queueN == 0, "/stil uit stuurt de wachtende meldingen");
  T += 1000; tgProcess(wrap({upd(46, "111", "Jelmer", "/stil")}), true);
  check(muted() && (int32_t)(muteUntil - millis()) > 4 * 3600000 - 2000, "/stil zonder getal = 4 uur");
  muteUntil = 0;

  // menu
  sent.clear(); tgCmdsSet = false; tgSetCommands();
  check(has("\"command\":\"gekocht\"") && has("\"command\":\"stil\"") && !has("\"command\":\"katten\""), "menu met opdrachten (zonder /katten)");
  check(tgHelp().indexOf("/gekocht") >= 0 && tgHelp().indexOf("/stil") >= 0, "hulplijstje noemt /gekocht en /stil");

  // ---------- ntfy uit ----------
  auto ntfyCount = [&]() { int n = 0; for (auto& x : sent) if (x.find("\"topic\"") != std::string::npos) n++; return n; };
  check(act("ntfy", nullptr, nullptr) == 200, "ntfy aan laten mag altijd");
  server.args.clear(); server.headers.clear(); server.args["do"] = "ntfy"; server.args["on"] = "0"; handleAct();
  check(server.lastCode == 200 && !cfg.ntfyOn, "ntfy uit (Telegram is gekoppeld)");
  sent.clear(); notify("Kattenvoer bijgevuld", "x", "cat", 2);
  check(ntfyCount() == 0 && has("Kattenvoer bijgevuld"), "met ntfy uit alleen via Telegram");
  String chatsBak = tgChats; tgChats = "";
  sent.clear(); notify("Kattenvoer bijgevuld", "y", "cat", 2);
  check(ntfyCount() == 1, "zonder Telegram-chat toch via ntfy (nooit niets)");
  server.args.clear(); server.args["do"] = "ntfy"; server.args["on"] = "1"; handleAct();
  server.args["on"] = "0"; handleAct();
  check(server.lastCode == 400 && cfg.ntfyOn, "ntfy uitzetten zonder Telegram geweigerd");
  tgChats = chatsBak;

  // ---------- nachtrust ----------
  cfg.ntfyOn = true; cfg.quietOn = true; cfg.quietFrom = 22 * 60; cfg.quietTo = 7 * 60 + 30;
  CLOCK = 1797900000 + 22 * 3600 + 20 * 60;   // 23:00
  check(inQuiet(), "23:00 valt in de nachtrust");
  sent.clear(); queueN = 0;
  notify("Kattenvoer bijna op", "Nog 1.9 kg", "cat", 4, 1);
  check(sent.empty() && queueN == 1, "bijna op wacht 's nachts");
  notify("Weegschaal gestart", "x", "cat", 1, 3);
  check(has("Weegschaal gestart") && queueN == 1, "startmelding komt ook 's nachts");
  flushQueue();
  check(queueN == 1, "wachtrij blijft 's nachts staan");
  CLOCK = 1797900000 + 31 * 3600;   // volgende dag 07:40
  check(!inQuiet(), "07:40 is geen nachtrust meer");
  sent.clear(); flushQueue();
  check(queueN == 0 && has("Kattenvoer bijna op") && has("callback_data"), "'s ochtends komt de melding alsnog, met knoppen");
  server.args.clear(); server.headers.clear(); server.args["do"] = "quiet"; server.args["on"] = "1"; server.args["from"] = "1380"; server.args["to"] = "360"; handleAct();
  check(server.lastCode == 200 && cfg.quietFrom == 1380 && cfg.quietTo == 360, "nachtrust instelbaar via dashboard");
  server.args["from"] = "2000"; handleAct();
  check(server.lastCode == 400, "ongeldige tijd geweigerd");
  CLOCK = 1797900000 + 11 * 3600;

  // ---------- controle 23-12-2026 ----------
  cfg.quietOn = false; cfg.ntfyOn = true; queueN = 0; muteUntil = 0; pinCode = ""; tgChats = "111:Jelmer";
  muteUntil = millis() + 1000; tgPairUntil = millis() + 1000; pinLockUntil = millis() + 1000;
  T += 2000; expireTimers(); T += 25UL * 86400000UL;
  check(!muted() && !tgPairing() && !pinLocked(), "stil, koppelen en slot komen na 25 dagen niet terug");
  tgChats = "111:Jelmer;-1001:Thuis";
  tgProcess(wrap({upd(200, "-1001", "Thuis", "/stil@KattenvoerBot 8", true)}), true);
  check(muteUntil - millis() == 8UL * 3600000UL, "/stil@Bot 8 in een groep = 8 uur"); muteUntil = 0;
  tgProcess(wrap({upd(201, "-1001", "Thuis", "/gekocht", true)}), true);
  check(boughtBy == String("Jelmer"), "/gekocht in een groep noemt de persoon");
  std::string rep = upd(202, "-1001", "Thuis", "/voer", true);
  rep.insert(rep.find("\"date\""), "\"reply_to_message\":{\"message_id\":1,\"from\":{\"id\":5},\"chat\":{\"id\":999},\"text\":\"/stil } \\\" 3\"},");
  sent.clear(); tgProcess(wrap({rep}), true);
  check(!muted() && sentHas("-1001", "in de ton"), "antwoord op een bericht: eigen tekst telt");
  check(cleanName("Royal Canin Winkel Caf\xC3\xA9\xC3\xA9 X").length() <= 24 && cleanName("aaaaaaaaaaaaaaaaaaaaaaa\xC3\xA9") == String("aaaaaaaaaaaaaaaaaaaaaaa"), "naam niet midden in een letter afgekapt");
  check(tgPrijsUit("{\"beste\":null,\"winkels\":[{\"winkel\":\"x\",\"prijs\":1}]}").indexOf("nog geen prijzen") >= 0, "/prijs zonder beste prijs");
  check(tgPrijsUit("{\"beste\": {\"winkel\": \"shop\", \"prijs\": 59.95, \"url\": \"https://a.nl\", \"actie\": \"\"}}").indexOf("59,95") >= 0, "/prijs met beste prijs");
  auto doe = [&](const char* d, const char* g) { server.args.clear(); server.args["do"] = d; server.args["g"] = g; handleAct(); return server.lastCode; };
  float bin0 = cfg.bin;
  check(doe("bin", "NaN") == 400 && doe("thr", "nan") == 400 && doe("cal", "inf") == 400 && cfg.bin == bin0, "geen getal wordt geweigerd");
  totalG = 5; check(doe("bin", "") == 400 && cfg.bin == bin0, "lege ton zetten zonder ton geweigerd"); totalG = 9300;
  server.vreemd = true; check(doe("resetavg", "") == 403, "verzoek van een andere website geweigerd"); server.vreemd = false;
  server.host = "boef.example.com"; check(doe("resetavg", "") == 403, "nagemaakte domeinnaam geweigerd");
  server.host = "kattenvoer.local"; check(doe("resetavg", "") == 200, "kattenvoer.local mag wel"); server.host = "192.168.1.42";
  pinCode = "4821"; server.headers.clear(); updateAllowed = false; handleUpdateDone();
  check(server.lastCode == 401, "update zonder bestand en pincode geweigerd"); pinCode = "";
  handleUpdateDone(); check(server.lastCode == 400, "update zonder bestand herstart niet");
  // Telegram-fouten
  sent.clear(); antwoordCode = [](const std::string& j) { return j.find("\"chat_id\":-1001") != std::string::npos ? 500 : 200; };
  notify("Dubbel", "x", "cat", 4); int n1 = 0; flushQueue();
  for (auto& x : sent) if (x.find("\"chat_id\":111") != std::string::npos) n1++;
  check(n1 == 1 && queueN == 1, "bij storing in een chat krijgt de ander het niet dubbel");
  antwoordCode = nullptr; flushQueue(); check(queueN == 0, "daarna komt het ook in de andere chat");
  cfg.ntfyOn = false; sent.clear(); antwoordCode = [](const std::string& j) { return j.find("chat_id") != std::string::npos ? 401 : 200; };
  notify("Ingetrokken", "x", "cat", 4); check(ntfyCount() == 1 && queueN == 0, "sleutel ingetrokken: melding komt via ntfy");
  bestUrl = "https://a.nl"; sent.clear(); antwoordCode = [](const std::string& j) { return j.find("inline_keyboard") != std::string::npos ? 400 : 200; };
  notify("Knopfout", "x", "cat", 4, 1); check(queueN == 0 && ntfyCount() == 0 && sent.size() == 4, "geweigerde knop: bericht komt zonder knoppen");
  sim_antwoord = "{\"ok\":false,\"parameters\":{\"migrate_to_chat_id\":-100777}}";
  antwoordCode = [](const std::string& j) { return j.find("\"chat_id\":-1001,") != std::string::npos ? 400 : 200; };
  notify("Verhuisd", "x", "cat", 4); check(tgKnown("-100777") && !tgKnown("-1001") && tgKnown("111"), "groep met nieuw nummer blijft gekoppeld");
  antwoordCode = nullptr; sim_antwoord = ""; cfg.ntfyOn = true;
  // wachtrij
  cfg.quietOn = true; cfg.quietFrom = 0; cfg.quietTo = 1439; queueN = 0;
  notify("Kattenvoer bijna op", "x", "cat", 4, 1);
  for (int k = 0; k < 12; k++) notify("Klein", "x", "cat", 2);
  check(queueN == QMAX && queue[0].kind == 1 && prefs.getBool("lowPend", false), "volle wachtrij: bijna op blijft staan");
  refillDetected(1900, 9900);
  bool nog = false; for (int k = 0; k < queueN; k++) if (queue[k].kind == 1) nog = true;
  check(!nog && !prefs.getBool("lowPend", false), "na bijvullen geen oude 'bijna op' meer");
  cfg.quietOn = false; queueN = 0;
  // al gekocht, daarna pas laag
  cfg.lowActive = false; cfg.boughtAt = sim_time(nullptr) - 86400; clearBuckets(); for (int k = 0; k < 6; k++) { buckets[k] = 1500; bHead = k + 1; bCount = k + 1; }
  sent.clear(); checkLow(); check(has("bij te vullen") && !has("nieuw voer te halen"), "al gekocht: vraagt om bijvullen, niet om kopen");
  // ton lang eraf
  state = LIFTED; liftedAt = millis(); liftWarned = false; cfg.zero = 0; cfg.factor = 20; sent.clear(); takeSample();
  check(!has("niet op de weegschaal"), "ton net eraf: geen melding");
  T += 2UL * 3600000UL + 1000; takeSample(); takeSample();
  int w = 0; for (auto& x : sent) if (x.find("\"topic\"") != std::string::npos && x.find("Ton staat niet") != std::string::npos) w++;
  check(w == 1, "ton 2 uur eraf: een keer een melding");

  // stroom eraf, bijvullen, stroom erop
  auto herstart = [&](long rawBoot) {
    addHour(1900); cfg.zero = 0; cfg.factor = 20; cfg.bin = 3000; cfg.binSet = cfg.calibrated = true; cfg.lowActive = true; cfg.boughtAt = 0;
    cfg.dayRef = 1950; cfg.dayRefAt = sim_time(nullptr) - 40000; saveCfg();
    clearBuckets(); levelRef = -1; state = PRESENT; belowCount = 0; guess.active = false; queueN = 0; RAW = rawBoot; setup(); sent.clear();
  };
  auto bijgevuld = [&]() { for (auto& x : sent) if (x.find("Kattenvoer bijgevuld") != std::string::npos) return true; return false; };
  herstart((3000 + 9900) * 20);   // ton staat er al gevuld op bij het opstarten
  for (int k = 0; k < 40; k++) { for (int z = 0; z < 5; z++) { T += 5000; takeSample(); } closeBucket(); }
  check(bijgevuld() && !cfg.lowActive, "bijgevuld terwijl de stroom eraf was: alsnog herkend");
  herstart(0);                    // stekker erin met de ton eraf, daarna gevuld terug
  for (int k = 0; k < 10; k++) { T += 5000; takeSample(); }
  RAW = (3000 + 9900) * 20; for (int k = 0; k < 15; k++) { T += 5000; takeSample(); }
  check(bijgevuld() && cfg.lowActive == false, "herstart met ton eraf, gevuld terug: bijgevuld");
  herstart(0); for (int k = 0; k < 10; k++) { T += 5000; takeSample(); }
  RAW = (3000 + 1900) * 20; for (int k = 0; k < 15; k++) { T += 5000; takeSample(); }
  check(!bijgevuld(), "herstart met ton eraf, zelfde inhoud terug: geen valse bijvulmelding");
  long uiterste; RAW = 8388607; check(!readRawMedian(uiterste), "losse draad (uiterste waarde) telt als sensorfout"); RAW = 0;
  { long u; RAW = 999999; check(!readRawMedian(u), "DT en SCK verwisseld (steeds 0) telt als sensorfout"); RAW = 0; }
  // hoektest
  server.vreemd = true; handleRaw(); check(server.lastCode == 403 && !testing(), "hoektest alleen vanaf het dashboard"); server.vreemd = false;
  RAW = -12345; handleRaw(); check(server.lastCode == 200 && testing(), "hoektest geeft meetwaarde en zet meten stil");
  T += 16000; check(!testing(), "na de hoektest gaat meten vanzelf verder"); testAt = 0; RAW = 0;
  printf(fails ? "\n%d FOUT(EN)\n" : "\nAlles goed.\n", fails);
  return fails != 0;
}

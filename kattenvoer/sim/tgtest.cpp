// Test van de Telegram-bot zonder internet: berichten erin, antwoorden eruit.
//   g++ -std=c++17 -Imock -I../kattenvoer tgtest.cpp -o tgtest && ./tgtest
#include "sketch.cpp"
#include <cstdio>
#include <vector>

std::map<std::string, std::vector<uint8_t>> g_nvs; long g_nvsWrites = 0;
SerialClass Serial; EspClass ESP; WiFiClass WiFi; MDNSClass MDNS; UpdateClass Update;
void EspClass::restart() {}
int WiFiClass::status() { return WL_CONNECTED; }
bool HX711::wait_ready_timeout(unsigned long) { return true; }
long HX711::read() { return 0; }
uint32_t T = 1000;
uint32_t millis() { return T; }
time_t sim_time(time_t* p) { time_t t = 1797900000; if (p) *p = t; return t; }
bool getLocalTime(struct tm* t, uint32_t) { time_t x = sim_time(nullptr); localtime_r(&x, t); return true; }
void configTzTime(const char*, const char*, const char*, const char*) {}
uint32_t esp_random() { return 4; }

std::vector<std::string> sent;
int sim_ntfy_post(const char* json) { sent.push_back(json); return 200; }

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
  printf(fails ? "\n%d FOUT(EN)\n" : "\nAlles goed.\n", fails);
  return fails != 0;
}

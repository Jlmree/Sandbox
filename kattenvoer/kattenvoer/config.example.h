#pragma once
// Kopieer dit bestand naar config.h en vul je eigen gegevens in.
// config.h staat in .gitignore, zodat je wifi-wachtwoord niet op GitHub komt.

// --- Wifi ---
#define WIFI_SSID     "naam-van-je-wifi"
#define WIFI_PASS     "wachtwoord-van-je-wifi"
#define HOSTNAME      "kattenvoer"   // webpagina: http://kattenvoer.local

// --- ntfy (pushberichten op je telefoon) ---
// Verzin een lang, uniek onderwerp: iedereen die het kent, kan meelezen.
#define NTFY_SERVER   "https://ntfy.sh"
#define NTFY_TOPIC    "kattenvoer-verzin-hier-iets-lang-en-geheims-123"

// --- Aansluiting HX711 ---
#define PIN_HX_DT     16
#define PIN_HX_SCK    4

// --- Gedrag ---
#define DEFAULT_THRESHOLD_G  2000   // melding als er minder voer in zit (gram); ook in te stellen op de webpagina
#define STATUS_WEEKDAY       0      // wekelijks statusbericht: 0 = zondag, 1 = maandag, ...
#define STATUS_HOUR          10     // om 10:00 uur
#define LOW_REMIND_DAYS      3      // herinnering als de ton na de eerste melding nog steeds niet bijgevuld is

#pragma once
// Eigen types in een apart bestand, zodat de Arduino-bouwomgeving ze kent
// voordat hij automatisch functieprototypes toevoegt.
#include <Arduino.h>

// todo: bit 0 = nog naar ntfy, bit 1 = nog naar Telegram
// kind: 0 gewoon, 1 bijna op (knoppen: bestellen, gekocht, morgen), 2 aanbieding (knop: naar de winkel)
struct Msg { String title, body, tags; int prio; uint8_t todo; uint8_t kind; uint8_t tgDone = 0; bool tgOk = false; };
struct __attribute__((packed)) HourRec  { uint32_t t; uint16_t g; };
struct __attribute__((packed)) DayRec   { uint32_t t; uint16_t g; int16_t used; uint8_t visits; };
struct __attribute__((packed)) EventRec { uint32_t t; uint8_t type; int16_t val; };
struct __attribute__((packed)) VisitRec { uint32_t t; uint16_t dur; uint8_t kg10; };

// Soorten gebeurtenissen in het logboek
enum EventType : uint8_t {
  EV_REFILL = 1, EV_LOW = 2, EV_REMIND = 3, EV_WARN_RISE = 4, EV_WARN_DROP = 5,
  EV_WARN_SENSOR = 6, EV_CORRECTION = 7, EV_REZERO = 8, EV_BOOT = 9, EV_DEAL = 10, EV_BOUGHT = 11, EV_OFF = 12
};

#pragma once
// Eigen types in een apart bestand, zodat de Arduino-bouwomgeving ze kent
// voordat hij automatisch functieprototypes toevoegt.
#include <Arduino.h>

struct Msg { String title, body, tags; int prio; };
struct __attribute__((packed)) HourRec { uint32_t t; uint16_t g; };
struct __attribute__((packed)) DayRec  { uint32_t t; uint16_t g; int16_t used; };

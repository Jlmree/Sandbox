// Simuleert een scheef gemonteerde sensor met nulpuntfout en ruis, en controleert de berekende hoofdhouding.
#include "../headtracker/houding.h"
#include <cstdio>
#include <random>
std::mt19937 rng(1);
std::normal_distribution<float> N(0, 1);
Quat om(Vec a, float gr) { float h = gr / GRAAD / 2, s = sinf(h) / lengte(a); return {cosf(h), a.x * s, a.y * s, a.z * s}; }
int fout = 0;
void check(const char *naam, float is, float moet, float marge) {
  bool ok = fabsf(is - moet) <= marge;
  printf("%s %-34s %8.2f (verwacht %.1f +-%.1f)\n", ok ? "ok  " : "FOUT", naam, is, moet, marge);
  fout += !ok;
}
struct Sim {
  Houding h; Quat montage; Vec bias; float y = 0, p = 0, r = 0; bool geleerd = false;
  Quat hoofd(float y, float p, float r) { return om({0, 0, 1}, -y) * om({1, 0, 0}, p) * om({0, 1, 0}, r); }
  void naar(float ny, float np, float nr, float sec) {
    const float dt = 0.005f; int n = sec / dt; float y0 = y, p0 = p, r0 = r;
    Quat q = hoofd(y, p, r) * montage;
    for (int i = 1; i <= n; i++) {
      float f = (1 - cosf(M_PI * i / n)) / 2;
      y = y0 + (ny - y0) * f; p = p0 + (np - p0) * f; r = r0 + (nr - r0) * f;
      Quat q2 = hoofd(y, p, r) * montage, d = omgekeerd(q) * q2;
      if (d.w < 0) d = {-d.w, -d.x, -d.y, -d.z};
      Vec w = Vec{d.x, d.y, d.z} * (2 / dt * GRAAD), a = draai(omgekeerd(q2), {0, 0, 1});
      Vec rg{N(rng), N(rng), N(rng)}, ra{N(rng), N(rng), N(rng)};
      geleerd |= h.stap(w + bias + rg * 0.05f, a + ra * 0.004f, dt);
      q = q2;
    }
  }
  void stil(float sec) { naar(y, p, r, sec); }
};
int main() {
  Quat montages[] = {{1, 0, 0, 0}, om({0, 0, 1}, 90), om({1, 0, 0}, 180), om({0, 1, 0}, 90) * om({0, 0, 1}, 37), om({1, 2, 3}, 140)};
  for (auto m : montages) {
    printf("--- montage\n");
    Sim s; s.montage = m; s.bias = {3, -4, 2};
    s.stil(3);
    check("gekalibreerd", s.h.gekalibreerd, 1, 0);
    s.h.startKnik();
    s.naar(30, 0, 0, 1); check("opzij kijken is geen knik", s.geleerd, 0, 0);
    s.naar(0, 0, 0, 1); s.naar(0, -35, 0, 1); check("montage geleerd", s.geleerd, 1, 0);
    s.naar(0, 0, 0, 1); s.h.centreer();
    s.naar(45, 0, 0, .5); check("rechts kijken: yaw", s.h.yaw, 45, 2.5); check("  pitch", s.h.pitch, 0, 2.5); check("  roll", s.h.roll, 0, 2.5);
    s.naar(-60, 20, 0, .7); check("links omhoog: yaw", s.h.yaw, -60, 2.5); check("  pitch", s.h.pitch, 20, 2.5); check("  roll", s.h.roll, 0, 2.5);
    s.naar(0, 0, 25, .7); check("kantelen: roll", s.h.roll, 25, 2.5); check("  yaw", s.h.yaw, 0, 2.5);
    s.naar(0, 0, 0, .5); s.stil(300); check("yaw na 5 min stil", s.h.yaw, 0, 3);
    s.bias = {3.3, -3.8, 2.3}; s.stil(300); check("yaw na opwarmen sensor", s.h.yaw, 0, 6);
    s.h.centreer(); check("centreren", s.h.yaw, 0, .01);
  }
  printf(fout ? "%d FOUTEN\n" : "Alles goed\n", fout);
  return fout != 0;
}

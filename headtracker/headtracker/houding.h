// Rekenwerk van de headtracker: sensor -> hoofdhouding. Geen Arduino-code, dus ook op een pc te testen.
#pragma once
#include <math.h>

struct Vec { float x, y, z; };
inline Vec operator+(Vec a, Vec b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
inline Vec operator-(Vec a, Vec b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
inline Vec operator*(Vec a, float s) { return {a.x * s, a.y * s, a.z * s}; }
inline float dot(Vec a, Vec b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline Vec kruis(Vec a, Vec b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float lengte(Vec a) { return sqrtf(dot(a, a)); }

struct Quat { float w, x, y, z; };
inline Quat operator*(Quat a, Quat b) {
  return {a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z, a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
          a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w};
}
inline Quat omgekeerd(Quat q) { return {q.w, -q.x, -q.y, -q.z}; }
inline Quat norm(Quat q) {
  float n = sqrtf(q.w * q.w + q.x * q.x + q.y * q.y + q.z * q.z);
  return {q.w / n, q.x / n, q.y / n, q.z / n};
}
inline Vec draai(Quat q, Vec v) {
  Vec u{q.x, q.y, q.z};
  Vec t = kruis(u, v) * 2;
  return v + t * q.w + kruis(u, t);
}

const float GRAAD = 57.29578f;

class Houding {
 public:
  // Graden: yaw + = naar rechts, pitch + = omhoog, roll + = hoofd naar rechts gekanteld.
  float yaw = 0, pitch = 0, roll = 0;
  bool gekalibreerd = false;  // nulpunt van de gyroscoop bekend
  bool stil = false;
  bool wachtOpKnik = false;   // montage inleren: wacht tot de gebruiker omlaag knikt
  Vec bias{0, 0, 0};
  Vec rechtsSensor{1, 0, 0};  // welke kant van de sensor naar rechts wijst

  // gyro in graden/s, acc in g, dt in s. Geeft true als de montage net is ingeleerd.
  bool stap(Vec gyro, Vec acc, float dt) {
    meetNulpunt(gyro, acc, dt);
    float g = lengte(acc);
    if (!gestart_) {
      if (g < 0.5f) return false;
      startHouding(acc * (1 / g));
      gestart_ = true;
      centreer();
    }
    Vec w = (gyro - bias) * (1 / GRAAD);
    if (g > 0.85f && g < 1.15f) {  // alleen op de zwaartekracht bijsturen als er niet versneld wordt
      Vec omhoog = draai(omgekeerd(q_), {0, 0, 1});
      w = w + kruis(acc * (1 / g), omhoog) * (gekalibreerd ? 0.5f : 2.0f);
    }
    Quat dq{1, w.x * dt / 2, w.y * dt / 2, w.z * dt / 2};
    q_ = norm(q_ * dq);
    bool geleerd = wachtOpKnik && leerMontage();
    bereken();
    return geleerd;
  }

  void centreer() {
    q0_ = q_;
    Vec r = draai(q_, rechtsSensor);
    r.z = 0;
    float l = lengte(r);
    rechts_ = l > 0.1f ? r * (1 / l) : Vec{1, 0, 0};
    bereken();
  }

  void startKnik() { centreer(); wachtOpKnik = true; }

 private:
  Quat q_{1, 0, 0, 0}, q0_{1, 0, 0, 0};
  Vec rechts_{1, 0, 0};
  bool gestart_ = false;
  // meetvenster voor het nulpunt
  Vec som_{0, 0, 0}, min_{0, 0, 0}, max_{0, 0, 0}, aMin_{0, 0, 0}, aMax_{0, 0, 0};
  int n_ = 0;
  float tijd_ = 0;

  static void rek(Vec &lo, Vec &hi, Vec v) {
    lo = {fminf(lo.x, v.x), fminf(lo.y, v.y), fminf(lo.z, v.z)};
    hi = {fmaxf(hi.x, v.x), fmaxf(hi.y, v.y), fmaxf(hi.z, v.z)};
  }
  static float grootste(Vec v) { return fmaxf(fabsf(v.x), fmaxf(fabsf(v.y), fabsf(v.z))); }

  void meetNulpunt(Vec g, Vec a, float dt) {
    if (n_ == 0) { som_ = {0, 0, 0}; min_ = max_ = g; aMin_ = aMax_ = a; tijd_ = 0; }
    som_ = som_ + g; rek(min_, max_, g); rek(aMin_, aMax_, a);
    n_++; tijd_ += dt;
    if (tijd_ < 1.0f) return;
    Vec gem = som_ * (1.0f / n_);
    bool rustig = n_ > 50 && grootste(max_ - min_) < 1.5f && grootste(aMax_ - aMin_) < 0.06f;
    // Na de eerste keer alleen kleine correcties, anders wordt langzaam meekijken als drift gezien.
    stil = rustig && (gekalibreerd ? grootste(gem - bias) < 0.7f : grootste(gem) < 25.0f);
    if (stil) {
      bias = gekalibreerd ? bias + (gem - bias) * 0.3f : gem;
      if (!gekalibreerd) { gekalibreerd = true; centreer(); }
    }
    n_ = 0;
  }

  void startHouding(Vec omhoog) {  // kortste draai van gemeten "omhoog" naar wereld-z
    if (omhoog.z < -0.999f) { q_ = {0, 1, 0, 0}; return; }
    Vec as = kruis(omhoog, {0, 0, 1});
    q_ = norm({1 + omhoog.z, as.x, as.y, as.z});
  }

  bool leerMontage() {
    Quat d = q_ * omgekeerd(q0_);
    if (d.w < 0) d = {-d.w, -d.x, -d.y, -d.z};
    Vec as{d.x, d.y, 0};
    float hoek = 2 * atan2f(lengte({d.x, d.y, d.z}), d.w) * GRAAD;
    // Genoeg gedraaid, en vooral om een horizontale as (dus geknikt, niet opzij gekeken).
    if (hoek < 20 || lengte(as) < 2 * fabsf(d.z)) return false;
    rechts_ = as * (-1 / lengte(as));  // omlaag knikken draait om "links"
    rechtsSensor = draai(omgekeerd(q0_), rechts_);
    wachtOpKnik = false;
    return true;
  }

  void bereken() {
    Quat d = q_ * omgekeerd(q0_);
    Vec z{0, 0, 1}, voor = kruis(z, rechts_);
    Vec dx = draai(d, rechts_), dy = draai(d, voor), dz = draai(d, z);
    float s = fmaxf(-1, fminf(1, dy.z));
    pitch = asinf(s) * GRAAD;
    roll = atan2f(-dx.z, dz.z) * GRAAD;
    yaw = atan2f(dot(dy, rechts_), dot(dy, voor)) * GRAAD;
  }
};

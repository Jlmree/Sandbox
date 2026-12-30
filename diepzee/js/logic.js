// Spelregels van Diepzee, zonder beeld of geluid. Draait ook in Node (zie test/speel.mjs).
export const W = 180, PX = 8, BODEM = 3240, MAXM = 400;
export const ZONES = [
  { naam: 'Zonlichtrif', van: 0 },
  { naam: 'Schemerzone', van: 60 },
  { naam: 'Middernacht', van: 180 },
];
export const zone = m => (m < 60 ? 0 : m < 180 ? 1 : 2);

export const hash = (a, b = 0) => {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const sm = t => t * t * (3 - 2 * t);
export const noise1 = (x, s) => { const i = Math.floor(x), f = sm(x - i); return hash(i, s) * (1 - f) + hash(i + 1, s) * f; };
export const noise2 = (x, y, s) => {
  const i = Math.floor(x), j = Math.floor(y), f = sm(x - i), g = sm(y - j), k = s * 7919;
  const a = hash(i + k, j), b = hash(i + 1 + k, j), c = hash(i + k, j + 1), d = hash(i + 1 + k, j + 1);
  return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g;
};

// ---- de vaste wereld: wanden, richels en wrakken ----
export const WRAKKEN = [
  { id: 'sloep', naam: 'Gezonken sloep', m: 26 },
  { id: 'schip', naam: 'Zeilschip', m: 78 },
  { id: 'vliegtuig', naam: 'Vliegtuigwrak', m: 140 },
  { id: 'onderzeeer', naam: 'Oude onderzeeër', m: 215 },
  { id: 'tempel', naam: 'Tempelruïne', m: 305 },
];
export const RICHELS = [];
export const WL = new Float32Array(BODEM + 200), WR = new Float32Array(BODEM + 200);
{
  let y = 96, kant = 0, i = 0, w = 0;
  while (y < BODEM - 90) {
    const wr = WRAKKEN[w];
    if (wr && y >= wr.m * PX - 40) {
      const ry = wr.m * PX + 14;
      wr.kant = kant; wr.y = ry;
      RICHELS.push({ y: ry, kant, len: 66, wrak: wr });
      y = ry + 90; w++;
    } else {
      RICHELS.push({ y: Math.round(y), kant, len: 20 + Math.round(hash(i, 3) * 28) });
      y += 58 + hash(i, 4) * 46;
    }
    kant ^= 1; i++;
  }
  for (let y = 0; y < WL.length; y++) {
    const t = Math.min(1, Math.max(0, (y - 14) / 90)), k = t * t * (3 - 2 * t);
    WL[y] = Math.round(k * (9 + 13 * noise1(y / 52, 1) + 5 * noise1(y / 11, 2)));
    WR[y] = W - Math.round(k * (9 + 13 * noise1(y / 47, 5) + 5 * noise1(y / 12, 6)));
  }
  for (const r of RICHELS) {
    const dik = 12 + r.len * 0.35;
    for (let q = 0; q < dik; q++) {
      const e = Math.round(r.len * (1 - Math.pow(q / dik, 1.4)) + 3 * noise1((r.y + q) / 4, 9));
      if (r.kant) WR[r.y + q] -= e; else WL[r.y + q] += e;
    }
  }
}

// ---- upgrades ----
export const UP = {
  fles: { naam: 'Zuurstoffles', basis: 15, k: 2.0, uit: 'Langer onder water', eff: l => `${o2max(l)} s lucht` },
  pak: { naam: 'Duikpak', basis: 40, k: 3.0, max: 13, uit: 'Bestand tegen meer druk', eff: l => `tot ${maxm(l)} m` },
  lamp: { naam: 'Lamp', basis: 20, k: 2.2, max: 14, uit: 'Meer licht, dus je vindt meer', eff: l => `${Math.round(lampR(l) / PX)} m ver` },
  vin: { naam: 'Vinnen', basis: 35, k: 2.4, max: 14, uit: 'Sneller omlaag en omhoog', eff: l => `${snel(l).toFixed(1).replace('.', ',')} m/s` },
  hand: { naam: 'Lichtflits', basis: 10, k: 1.9, uit: 'Elke tik brengt meer op', eff: l => `${fmt(tikBasis(l))} per tik` },
};
export const PLOEG = {
  krab: { naam: 'Krabben', basis: 50, k: 1.16, ps: 0.6, rec: 0, uit: 'Rapen schelpen op de richels' },
  maat: { naam: 'Duikmaatjes', basis: 700, k: 1.16, ps: 6, rec: 50, uit: 'Doorzoeken rif en wrakken' },
  sub: { naam: 'Mini-onderzeeërs', basis: 9000, k: 1.16, ps: 55, rec: 110, uit: 'Speuren met een schijnwerper' },
  octo: { naam: 'Octopussen', basis: 110000, k: 1.16, ps: 480, rec: 200, uit: 'Acht armen, acht schatten' },
};
export const COMP = 3000;
export const KEUZES = [
  { m: 60, a: ['magneet', 'Magneethandschoen', 'Je raapt spullen op van veel verder weg'], b: ['longen', 'Kalme longen', 'Je verbruikt een kwart minder lucht'] },
  { m: 180, a: ['neus', 'Goudneus', 'Wrakken leveren dubbel op'], b: ['baas', 'Ploegbaas', 'Je ploeg verdient dubbel'] },
  { m: 300, a: ['klok', 'Duikklok', 'Zonder lucht houd je toch je hele buit'], b: ['flits', 'Bliksemlamp', 'Je lichtflits reikt twee keer zo ver'] },
];
export const o2max = l => 26 + 7 * l;
export const maxm = l => Math.min(MAXM, Math.round(30 + 16 * l + 1.05 * l * l));
export const lampR = l => 62 + 11 * l;
export const snel = l => 2.4 + 0.42 * l;
export const tikBasis = l => Math.round(Math.pow(1.62, l));

export function fmt(n) {
  if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1).replace('.', ',') : String(Math.floor(n));
  const s = [[1e12, ' bln'], [1e9, ' mld'], [1e6, ' mln'], [1e3, 'k']].find(q => n >= q[0]);
  const v = Math.floor(n / s[0] * 100) / 100;
  return (v >= 100 ? Math.floor(v) : v >= 10 ? Math.floor(v * 10) / 10 : v).toString().replace('.', ',') + s[1];
}

// ---- buit ----
export const BUIT = {
  schelp: { naam: 'Schelp', x: 1 }, munt: { naam: 'Munt', x: 1.6 }, amfoor: { naam: 'Amfoor', x: 3 },
  kist: { naam: 'Schatkist', x: 8 }, parel: { naam: 'Lichtparel', x: 4 }, kristal: { naam: 'Kristal', x: 7 }, idool: { naam: 'Gouden idool', x: 14 },
};
export const waarde = m => Math.pow(1 + m / 9, 1.8);

export const nieuw = () => ({
  v: 1, geld: 0, totaal: 0, up: { fles: 0, pak: 0, lamp: 0, vin: 0, hand: 0 }, ploeg: { krab: 0, maat: 0, sub: 0, octo: 0 },
  perk: {}, gekozen: 0, rec: 0, log: {}, duiken: 0, comp: false, auto: false, poort: false, tijd: 0, laatst: 0,
});

export class Spel {
  constructor(s) {
    const n = nieuw();
    this.s = Object.assign(n, s || {});
    if (s) { this.s.up = { ...nieuw().up, ...s.up }; this.s.ploeg = { ...nieuw().ploeg, ...s.ploeg }; this.s.perk = { ...s.perk }; this.s.log = { ...s.log }; }
    this.ev = []; this.modus = 'top'; this.m = 0; this.x = W / 2; this.doelx = W / 2;
    this.lucht = this.o2max; this.zak = 0; this.buit = []; this.wrak = null; this.wrakgehad = {}; this.wacht = 0;
  }
  get o2max() { return o2max(this.s.up.fles); }
  get maxm() { return maxm(this.s.up.pak); }
  get snel() { return snel(this.s.up.vin); }
  get stijg() { return this.snel * 3; }
  get lampR() { return lampR(this.s.up.lamp); }
  get reik() { return (17 + 2.2 * this.s.up.lamp) * (this.s.perk.magneet ? 1.7 : 1); }
  get flitsR() { return (17 + 0.9 * this.s.up.hand) * (this.s.perk.flits ? 2 : 1); }
  get verbruik() { return this.s.perk.longen ? 0.75 : 1; }
  get nodig() { return this.m / this.stijg * this.verbruik; }
  get ps() { let r = 0; for (const k in PLOEG) r += PLOEG[k].ps * this.s.ploeg[k] * (1 + Math.floor(this.s.ploeg[k] / 10) * 0.5); return r * (this.s.perk.baas ? 2 : 1); }
  get tikw() { return tikBasis(this.s.up.hand) + this.ps * 0.04; }
  prijsUp(k) { const u = UP[k], l = this.s.up[k]; return u.max != null && l >= u.max ? Infinity : Math.floor(u.basis * Math.pow(u.k, l)); }
  prijsPl(k) { return Math.floor(PLOEG[k].basis * Math.pow(PLOEG[k].k, this.s.ploeg[k])); }
  verdien(n) { this.s.geld += n; this.s.totaal += n; }
  betaal(p) { if (!(this.s.geld >= p)) return false; this.s.geld -= p; return true; }
  koopUp(k) { if (!this.betaal(this.prijsUp(k))) return false; this.s.up[k]++; if (k === 'fles' ) this.lucht += 7; return true; }
  koopPl(k) { if (this.s.rec < PLOEG[k].rec || !this.betaal(this.prijsPl(k))) return false; this.s.ploeg[k]++; return true; }
  koopComp() { if (this.s.comp || !this.betaal(COMP)) return false; this.s.comp = this.s.auto = true; return true; }
  get keuze() { const k = KEUZES[this.s.gekozen]; return k && this.s.rec >= k.m ? k : null; }
  kies(ab) { const k = this.keuze; if (!k) return; this.s.perk[k[ab][0]] = true; this.s.gekozen++; }

  duik() {
    if (this.modus !== 'top') return;
    this.modus = 'neer'; this.lucht = this.o2max; this.zak = 0; this.m = 0.5; this.wrakgehad = {}; this.wrak = null;
    this.s.duiken++; this.vul(); this.ev.push({ t: 'duik' });
  }
  vul() {
    const d = this.s.duiken * 131, b = this.buit = [], lamp = this.s.up.lamp; let i = 0;
    const kies = (m, r, richel) => {
      if (richel && r < 0.05 + m / 5000) return m > 90 ? 'idool' : 'kist';
      if (richel && r < 0.2) return 'kist';
      if (richel && r < 0.5) return 'amfoor';
      if (m > 70 && r > 0.72) return 'parel';
      return r < 0.62 ? 'schelp' : 'munt';
    };
    const zet = (k, x, y, vast) => b.push({ k, x: Math.round(x), y: Math.round(y), vast, w: waarde(y / PX) * BUIT[k].x, id: i });
    for (let y = 44; y < BODEM - 40; y += 34 + hash(i, d) * 34, i++) {
      const a = WL[Math.round(y)] + 10, z = WR[Math.round(y)] - 10;
      zet(kies(y / PX, hash(i, d + 1), false), a + (z - a) * hash(i, d + 2), y, false);
    }
    for (const r of RICHELS) {
      if (r.wrak) continue; i++;
      const n = hash(i, d + 3) < 0.4 ? 2 : 1;
      for (let q = 0; q < n; q++) {
        const e = 5 + (r.len - 6) * hash(i * 3 + q, d + 4), x = r.kant ? WR[r.y] + e : WL[r.y] - e;
        zet(kies(r.y / PX, hash(i * 3 + q, d + 5), true), x, r.y, true);
      }
      // kristallen zitten er altijd, maar je ziet ze pas met een betere lamp
      if (lamp >= 4 && r.y > 500 && hash(r.y, 77) < 0.12 + lamp * 0.04) zet('kristal', r.kant ? W - 6 : 6, r.y, true);
    }
  }
  omhoog() { if (this.modus === 'neer' || this.modus === 'hang') { this.modus = 'op'; this.wrak = null; this.ev.push({ t: 'op' }); } }
  pak(b, flits) { if (b.weg) return; b.weg = true; this.zak += b.w; this.ev.push({ t: 'pak', b, flits }); }
  tik(x, y) {
    const w = this.tikw;
    if (this.modus === 'top') this.verdien(w); else this.zak += w;
    let n = 0;
    if (this.modus !== 'top') {
      this.doelx = x;
      for (const b of this.buit) if (!b.weg && Math.hypot(b.x - x, b.y - 4 - y) < this.flitsR) { this.pak(b, true); n++; }
    }
    this.ev.push({ t: 'tik', x, y, w, n });
  }
  // doorzoek het wrak waar je bij hangt
  zoek() {
    const w = this.wrak; if (!w || this.modus === 'zoek') return;
    this.modus = 'zoek'; this.zoekt = 2.2; this.ev.push({ t: 'zoek' });
  }
  get zoekkost() { return Math.round(6 + this.m / 28); }
  laat() { this.wrak = null; }
  stap(dt) {
    const s = this.s; s.tijd += dt; this.verdien(this.ps * dt);
    if (this.modus === 'top') {
      this.m = 0;
      if (s.auto && s.comp && !this.keuze) { this.wacht += dt; if (this.wacht > 1.6) { this.wacht = 0; this.duik(); } } else this.wacht = 0;
      return;
    }
    if (this.modus === 'zoek') {
      this.lucht -= this.zoekkost / 2.2 * dt; this.zoekt -= dt;
      if (this.zoekt <= 0) {
        const f = (14 + 18 * Math.random()) * (s.perk.neus ? 2 : 1), w = waarde(this.m) * f;
        this.zak += w; this.ev.push({ t: 'wrak', w, wrak: this.wrak }); s.log['w_' + this.wrak.id] = 1; this.wrak = null; this.modus = 'neer';
      }
    } else {
      this.lucht -= this.verbruik * dt;
      if (this.modus === 'op') {
        this.m -= this.stijg * dt;
        if (this.m <= 0) return this.boven(1);
      } else {
        const v = this.wrak ? 0 : this.snel * dt;
        this.m = Math.min(this.maxm, this.m + v);
        this.modus = this.m >= this.maxm ? 'hang' : 'neer';
        if (this.wrak && (this.wrakt -= dt) <= 0) this.wrak = null;
        for (const w of WRAKKEN) if (!this.wrakgehad[w.id] && Math.abs(w.m - this.m) < 1.2) {
          this.wrakgehad[w.id] = 1; this.wrak = w; this.wrakt = 7; this.ev.push({ t: 'bijwrak' });
          if (s.auto && s.comp && this.lucht - this.zoekkost > this.nodig + 3) this.zoek();
        }
        if (this.m > s.rec) {
          const z = zone(s.rec); s.rec = this.m;
          if (zone(this.m) > z) this.ev.push({ t: 'zone', z: zone(this.m) });
        }
        if (!s.poort && this.m >= MAXM - 1) { s.poort = true; const w = waarde(400) * 60; this.zak += w; this.ev.push({ t: 'poort', w }); }
        if (s.auto && s.comp && this.modus !== 'zoek' && (this.modus === 'hang' || this.lucht < this.nodig + 1.5)) this.omhoog();
      }
    }
    const y = Math.max(0, Math.round(this.m * PX));
    // blijf uit de rotsen, en kijk een stukje vooruit
    let a = 0, z = W; for (let q = -10; q <= 26; q += 4) { const j = Math.max(0, y + q); a = Math.max(a, WL[j]); z = Math.min(z, WR[j]); }
    const dx = Math.min(z - 11, Math.max(a + 11, this.doelx));
    this.x += (dx - this.x) * Math.min(1, dt * 2.6);
    if (this.modus !== 'zoek') for (const b of this.buit) if (!b.weg && Math.abs(b.y - y) < 80 && Math.hypot(b.x - this.x, b.y - y) < this.reik) this.pak(b);
    if (this.lucht <= 0) this.boven(s.perk.klok ? 1 : 0.3, true);
  }
  boven(deel, bew) {
    const w = this.zak * deel; this.verdien(w); this.ev.push({ t: 'boven', w, bew, kwijt: this.zak - w });
    this.modus = 'top'; this.m = 0; this.zak = 0; this.lucht = this.o2max; this.buit = []; this.wrak = null; this.doelx = this.x = W / 2;
  }
  ontdek(id, m) { if (this.s.log[id]) return 0; this.s.log[id] = 1; const w = waarde(m) * 12; this.zak += w; return w; }
  // opbrengst terwijl je weg was: halve kracht, hooguit 8 uur
  weg(sec) { const w = this.ps * 0.5 * Math.min(sec, 8 * 3600); this.verdien(w); return w; }
}

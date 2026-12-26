// Gedeeld door het spel én de rekenwerkers: willekeur, ruis en terreinhoogte.
// Geen three.js hier, zodat een worker dit bestand los kan laden.

export function hash(...a) {
  let h = 2166136261 >>> 0;
  for (const v of a) {
    let x = typeof v === 'string' ? strHash(v) : (Math.floor(v) | 0);
    h ^= x; h = Math.imul(h, 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
  }
  return h >>> 0;
}
function strHash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) | 0; return h; }

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const klem = (x, a, b) => x < a ? a : x > b ? b : x;
export const glad = (a, b, x) => { x = klem((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const meng = (a, b, t) => a + (b - a) * t;

// ---------- simplexruis ----------
const G3 = new Float64Array([1,1,0,-1,1,0,1,-1,0,-1,-1,0,1,0,1,-1,0,1,1,0,-1,-1,0,-1,0,1,1,0,-1,1,0,1,-1,0,-1,-1]);
export function maakRuis(seed) {
  const r = rng(seed), p = new Uint8Array(256), P = new Uint8Array(512), M = new Uint8Array(512);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) { P[i] = p[i & 255]; M[i] = (P[i] % 12) * 3; }
  const n = (x, y, z) => {
    const s = (x + y + z) / 3, i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s);
    const t = (i + j + k) / 6, x0 = x - i + t, y0 = y - j + t, z0 = z - k + t;
    let i1 = 0, j1 = 0, k1 = 0, i2 = 0, j2 = 0, k2 = 0;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; i2 = 1; j2 = 1; } else if (x0 >= z0) { i1 = 1; i2 = 1; k2 = 1; } else { k1 = 1; i2 = 1; k2 = 1; }
    } else if (y0 < z0) { k1 = 1; j2 = 1; k2 = 1; } else if (x0 < z0) { j1 = 1; j2 = 1; k2 = 1; } else { j1 = 1; i2 = 1; j2 = 1; }
    const a = 1 / 6, x1 = x0 - i1 + a, y1 = y0 - j1 + a, z1 = z0 - k1 + a,
      x2 = x0 - i2 + 2 * a, y2 = y0 - j2 + 2 * a, z2 = z0 - k2 + 2 * a, x3 = x0 - .5, y3 = y0 - .5, z3 = z0 - .5;
    const ii = i & 255, jj = j & 255, kk = k & 255;
    let sum = 0, q, g;
    q = .6 - x0 * x0 - y0 * y0 - z0 * z0; if (q > 0) { g = M[ii + P[jj + P[kk]]]; q *= q; sum += q * q * (G3[g] * x0 + G3[g + 1] * y0 + G3[g + 2] * z0); }
    q = .6 - x1 * x1 - y1 * y1 - z1 * z1; if (q > 0) { g = M[(ii + i1 + P[(jj + j1 + P[(kk + k1) & 255]) & 255]) & 511]; q *= q; sum += q * q * (G3[g] * x1 + G3[g + 1] * y1 + G3[g + 2] * z1); }
    q = .6 - x2 * x2 - y2 * y2 - z2 * z2; if (q > 0) { g = M[(ii + i2 + P[(jj + j2 + P[(kk + k2) & 255]) & 255]) & 511]; q *= q; sum += q * q * (G3[g] * x2 + G3[g + 1] * y2 + G3[g + 2] * z2); }
    q = .6 - x3 * x3 - y3 * y3 - z3 * z3; if (q > 0) { g = M[(ii + 1 + P[(jj + 1 + P[(kk + 1) & 255]) & 255]) & 511]; q *= q; sum += q * q * (G3[g] * x3 + G3[g + 1] * y3 + G3[g + 2] * z3); }
    return 32 * sum;
  };
  const fbm = (x, y, z, o) => { let a = .5, s = 0; for (let i = 0; i < o; i++) { s += a * n(x, y, z); a *= .5; x = x * 2.03 + 11.3; y = y * 2.03 + 4.7; z = z * 2.03 + 7.9; } return s; };
  const kam = (x, y, z, o) => { let a = .5, s = 0, w = 1; for (let i = 0; i < o; i++) { let v = 1 - Math.abs(n(x, y, z)); v *= v * w; w = klem(v * 1.8, 0, 1); s += a * v; a *= .5; x = x * 2.07 + 3.1; y = y * 2.07 + 8.3; z = z * 2.07 + 5.7; } return s; };
  // kraters: hoogteprofiel uit een rooster met verspringende middelpunten
  const krater = (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let h = 0;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) {
      const e = P[(X + a & 255) + P[(Y + b & 255) + P[Z + c & 255] & 255]], f = P[e + 57 & 255], g = P[f + 31 & 255], q = P[g + 91 & 255];
      if (q > 120) continue;
      const dx = X + a + .2 + .6 * e / 255 - x, dy = Y + b + .2 + .6 * f / 255 - y, dz = Z + c + .2 + .6 * g / 255 - z;
      const r = .18 + .5 * q / 255, d = Math.sqrt(dx * dx + dy * dy + dz * dz) / r;
      if (d < 1.7) {
        const kom = d * d * 1.25 - 1, rand = d > 1 ? (1.7 - d) / .7 : 1;
        h += r * (d < 1.02 ? Math.max(kom, -.72) : .25 * rand * rand);
      }
    }
    return h;
  };
  return { n, fbm, kam, krater };
}

// ---------- kubusbol ----------
export function kubus(f, u, v, o) {
  let x, y, z;
  switch (f) {
    case 0: x = 1; y = v; z = -u; break; case 1: x = -1; y = v; z = u; break;
    case 2: x = u; y = 1; z = -v; break; case 3: x = u; y = -1; z = v; break;
    case 4: x = u; y = v; z = 1; break; default: x = -u; y = v; z = -1;
  }
  const l = 1 / Math.sqrt(x * x + y * y + z * z); o[0] = x * l; o[1] = y * l; o[2] = z * l; return o;
}
export function naarKubus(x, y, z) {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  if (ax >= ay && ax >= az) return x > 0 ? [0, -z / ax, y / ax] : [1, z / ax, y / ax];
  if (ay >= az) return y > 0 ? [2, x / ay, -z / ay] : [3, x / ay, z / ay];
  return z > 0 ? [4, x / az, y / az] : [5, -x / az, y / az];
}

// ---------- terrein ----------
// Soorten: maan, woest, ijs, lava, levend, oceaan, exotisch. Vloeistof (water of lava) staat op hoogte 0.
export function maakTerrein(b) {
  const { n, fbm, kam, krater } = maakRuis(b.seed), R = b.R, A = b.amp, S = b.soort, zee = b.zee ?? -9;
  const nat = S === 'levend' || S === 'oceaan' || S === 'exotisch';
  // fijn reliëf; stappen die kleiner zijn dan de puntafstand worden overgeslagen
  const fijn = (x, y, z, st, ruw) => {
    let h = 0, k;
    if (st < 1500) { k = R / 1700; h += 85 * fbm(x * k, y * k, z * k, st > 400 ? 2 : 4) * ruw; }
    if (st < 200) { k = R / 210; h += 9 * n(x * k, y * k, z * k) * (.35 + ruw); }
    if (st < 40) { k = R / 47; h += 1.75 * n(x * k, y * k, z * k); }
    if (st < 10) { k = R / 11; h += .27 * n(x * k, y * k, z * k); }
    return h;
  };
  function ruwHoogte(x, y, z, st) {
    const wx = x + .13 * n(x * 2.1, y * 2.1, z * 2.1 + 9), wy = y + .13 * n(x * 2.1 + 5, y * 2.1, z * 2.1), wz = z + .13 * n(x * 2.1, y * 2.1 + 3, z * 2.1);
    const c = fbm(wx * 1.6, wy * 1.6, wz * 1.6, 5);
    const vlak = glad(-.25, .45, n(x * 11, y * 11, z * 11));
    if (nat) {
      const l = c - zee, land = glad(-.01, .05, l);
      const berg = glad(.04, .3, l + .12 * n(x * 5, y * 5, z * 5));
      let h = l * (l < 0 ? 2600 : 1500);
      if (berg > 0) { const k = kam(wx * 8, wy * 8, wz * 8, st > 900 ? 4 : 7); h += k * k * A * berg * 2.05; }
      if (l > .03) h -= Math.pow(1 - Math.abs(n(wx * 15, wy * 15, wz * 15)), 22) * A * .13 * glad(.03, .12, l);
      return h + land * fijn(x, y, z, st, .15 + .85 * Math.max(vlak, berg * .8)) + land * 3;
    }
    if (S === 'woest') {
      let t = fbm(wx * 13, wy * 13, wz * 13, 5) * 3.2, tr = Math.floor(t), fr = t - tr;
      const tafel = (tr + glad(.32, .62, fr)) / 3.2;
      const m = glad(-.05, .25, n(x * 3.1, y * 3.1, z * 3.1));
      let h = c * 1300 + tafel * A * .55 * m;
      if (st < 260) { const k = R / 520, q = n(x * k * .35, y * k * .35, z * k * .35); let d = 1 - Math.abs(n(x * k + q, y * k * .45, z * k + q)); h += d * d * 26 * (1 - m); }
      h -= Math.pow(1 - Math.abs(n(wx * 12, wy * 12, wz * 12)), 16) * A * .3; h += Math.pow(Math.max(0, n(x * 60, y * 60, z * 60)), 3) * 420 * m;
      return h + fijn(x, y, z, st, .2 + .55 * m);
    }
    if (S === 'ijs') {
      const s1 = 1 - Math.abs(n(wx * 9, wy * 9, wz * 9)), s2 = 1 - Math.abs(n(wx * 27, wy * 27, wz * 27));
      let h = c * 900 + kam(wx * 6, wy * 6, wz * 6, 6) * A * .5 * glad(0, .3, c);
      h -= Math.pow(s1, 26) * 420 + Math.pow(s2, 22) * 130;
      h += Math.pow(Math.max(0, n(x * 70, y * 70, z * 70)), 4) * 700;
      return h + fijn(x, y, z, st, .18 + .6 * vlak);
    }
    if (S === 'lava') {
      const k = kam(wx * 7, wy * 7, wz * 7, st > 900 ? 4 : 7);
      let h = (c - zee) * 1700 + k * k * A * glad(-.1, .3, c - zee);
      const s = 1 - Math.abs(n(wx * 21, wy * 21, wz * 21)); h -= Math.pow(s, 18) * 160;
      return h + fijn(x, y, z, st, .5) * glad(-.02, .05, c - zee);
    }
    // maan
    let h = c * 1500 + kam(wx * 4, wy * 4, wz * 4, 5) * A * .35;
    h += krater(x * 3.1, y * 3.1, z * 3.1) * A * 1.1 + krater(x * 9.7 + 40, y * 9.7, z * 9.7) * A * .38;
    if (st < 1500) h += krater(x * 34 + 9, y * 34, z * 34) * A * .1;
    if (st < 250) { const k = R / 520; h += krater(x * k + 77, y * k, z * k) * 60; }
    h -= Math.pow(1 - Math.abs(n(wx * 8, wy * 8, wz * 8)), 24) * A * .22;
    return h + fijn(x, y, z, st, .18 + .5 * vlak);
  }
  const vloei = nat || S === 'lava';
  const hoogte = (x, y, z, st = 0) => { const h = ruwHoogte(x, y, z, st); return vloei && h < 0 ? 0 : h; };

  // kleur: [r,g,b,soort] lineair; vierde getal 0 = vloeistof, 1 = land
  const P = b.kleuren, C = [0, 0, 0, 1];
  const zet = (a, k = 1) => { C[0] = a[0] * k; C[1] = a[1] * k; C[2] = a[2] * k; };
  const mix = (a, t) => { C[0] += (a[0] - C[0]) * t; C[1] += (a[1] - C[1]) * t; C[2] += (a[2] - C[2]) * t; };
  function kleur(x, y, z, h, steil) {
    const v1 = n(x * 23, y * 23, z * 23), v2 = n(x * 90, y * 90, z * 90 + 3), va = v1 * .6 + v2 * .4;
    const lat = Math.abs(y) + v1 * .05; C[3] = 1;
    if (vloei && h <= 0) {
      const d = ruwHoogte(x, y, z, 2000); C[3] = 0;
      if (S === 'lava') { zet(P.vloei, .75 + .5 * v2); return C; }
      zet(P.diep); mix(P.ondiep, glad(-420, 0, d));
      if (lat > (b.pool ?? .86)) { zet(P.sneeuw, .85); C[3] = 1; }
      return C;
    }
    if (nat) {
      zet(P.laag); mix(P.laag2, glad(-.4, .5, va));
      mix(P.droog, glad(.05, .45, n(x * 4.4, y * 4.4 + 8, z * 4.4) - lat * .3));
      mix(P.strand, 1 - glad(6, 34 + 14 * v2, h));
      mix(P.rots, glad(.18, .4, steil + va * .06)); mix(P.rots, glad(A * .28, A * .5, h + va * 300));
      mix(P.sneeuw, glad(A * .5, A * .62, h + va * 350 + lat * lat * A * .8) * (1 - glad(.35, .6, steil)));
      mix(P.sneeuw, glad((b.pool ?? .86) - .08, (b.pool ?? .86), lat));
    } else if (S === 'woest') {
      const band = Math.sin(h * .021 + v1 * 2) * .5 + .5;
      zet(P.laag); mix(P.laag2, glad(-.5, .5, va)); mix(P.droog, glad(.0, .5, n(x * 3, y * 3, z * 3)) * .8);
      mix(P.rots, glad(.1, .3, steil)); if (steil > .1) mix(P.strand, band * glad(.12, .3, steil) * .65);
      mix(P.sneeuw, glad(.9, .97, lat));
    } else if (S === 'ijs') {
      zet(P.laag); mix(P.laag2, glad(-.4, .5, va)); const s = Math.pow(1 - Math.abs(n(x * 27, y * 27, z * 27)), 10); mix(P.strand, s * .7);
      mix(P.rots, glad(.16, .4, steil) * .8); mix(P.droog, glad(.2, .6, n(x * 5, y * 5, z * 5)) * .5);
    } else if (S === 'lava') {
      zet(P.laag); mix(P.laag2, glad(-.4, .5, va)); mix(P.rots, glad(.15, .4, steil)); mix(P.droog, glad(.1, .5, v1) * .6);
      const s = 1 - Math.abs(n(x * 60, y * 60, z * 60)); C[3] = 1 - Math.pow(s, 14) * .75 * glad(.0, .3, n(x * 6, y * 6, z * 6) + .1) - .55 * (1 - glad(0, 22, h)); C[3] = klem(C[3], 0, 1);
    } else {
      zet(P.laag); mix(P.laag2, glad(-.35, .45, n(x * 2.2, y * 2.2, z * 2.2) + va * .3)); mix(P.droog, glad(.1, .5, va) * .6); mix(P.rots, glad(.12, .35, steil) * .8);
    }
    const j = 1 + .16 * v2; C[0] *= j; C[1] *= j; C[2] *= j; return C;
  }
  return { hoogte, ruwHoogte, kleur, vloei, n, fbm };
}

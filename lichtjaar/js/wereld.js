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
        h += r * (d < 1 ? Math.max(kom, -.72) : .25 * rand * rand);
      }
    }
    return h;
  };
  // ruis met helling: waarde plus afgeleide, nodig voor erosie
  const U = [0, 0, 0, 0];
  const nd = (x, y, z) => {
    const s = (x + y + z) / 3, i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s), t = (i + j + k) / 6, x0 = x - i + t, y0 = y - j + t, z0 = z - k + t; let v = 0, a = 0, b = 0, c = 0;
    const X = x0 >= y0, Y = y0 >= z0, Z = x0 >= z0, i1 = X && Z ? 1 : 0, j1 = !X && Y ? 1 : 0, k1 = i1 || j1 ? 0 : 1, i2 = X || Z ? 1 : 0, j2 = !X || Y ? 1 : 0, k2 = i2 + j2 === 2 ? 0 : 1;
    for (let q = 0; q < 4; q++) { const di = q === 0 ? 0 : q === 1 ? i1 : q === 2 ? i2 : 1, dj = q === 0 ? 0 : q === 1 ? j1 : q === 2 ? j2 : 1, dk = q === 0 ? 0 : q === 1 ? k1 : q === 2 ? k2 : 1, px = x0 - di + q / 6, py = y0 - dj + q / 6, pz = z0 - dk + q / 6; let r2 = .6 - px * px - py * py - pz * pz; if (r2 <= 0) continue; const g = M[(i + di & 255) + P[(j + dj & 255) + P[k + dk & 255] & 255]], gx = G3[g], gy = G3[g + 1], gz = G3[g + 2], d = gx * px + gy * py + gz * pz, r4 = r2 * r2 * r2 * r2, m = -8 * r2 * r2 * r2 * d; v += r4 * d; a += r4 * gx + m * px; b += r4 * gy + m * py; c += r4 * gz + m * pz; }
    U[0] = 32 * v; U[1] = 32 * a; U[2] = 32 * b; U[3] = 32 * c; return U;
  };
  // erosie: op steile stukken telt fijn reliëf minder mee, zo ontstaan ruggen en gladde dalen
  const erosie = (x, y, z, o, sl = .55) => { let a = .5, s = 0, dx = 0, dy = 0, dz = 0; for (let i = 0; i < o; i++) { const q = nd(x, y, z), w = Math.sqrt(q[0] * q[0] + .045), v = i < 3 ? 1.2 - 2 * w : q[0], t = i < 3 ? -2 * q[0] / w : 1; dx += q[1] * t * a; dy += q[2] * t * a; dz += q[3] * t * a; s += a * v / (1 + sl * (dx * dx + dy * dy + dz * dz)); a *= .47; const X = .8 * x + .6 * z, Z = -.6 * x + .8 * z; x = X * 2.04 + 3.7; y = y * 2.04 + 9.1; z = Z * 2.04 + 1.3; } return s; };
  return { n, fbm, kam, krater, erosie };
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
  const { n, fbm, kam, krater, erosie } = maakRuis(b.seed), R = b.R, A = b.amp, S = b.soort, zee = b.zee ?? -9;
  const nat = S === 'levend' || S === 'oceaan' || S === 'exotisch';
  // fijn reliëf; stappen die kleiner zijn dan de puntafstand worden overgeslagen
  const fijn = (x, y, z, st, ruw) => {
    let h = 0, k;
    if (st < 1500) { k = R / 2300; h += 95 * erosie(x * k, y * k, z * k, st > 400 ? 2 : st > 90 ? 4 : 6, .4) * ruw; }
    if (st < 200) { k = R / 230; h += 6.5 * n(x * k, y * k, z * k) * (.25 + ruw); }
    if (st < 40) { k = R / 52; h += 1.3 * n(x * k, y * k, z * k) * (.4 + .6 * ruw); }
    if (st < 10) { k = R / 12; h += .2 * n(x * k, y * k, z * k); }
    return h;
  };
  const V = b.vorm || {}, oct = st => st > 2500 ? 5 : st > 900 ? 6 : st > 200 ? 8 : 10, F0 = Math.max(.35, R / 80000); // bergketens zijn op elke wereld ongeveer even breed
  function ruwHoogte(x, y, z, st) {
    const wx = x + .13 * n(x * 2.1, y * 2.1, z * 2.1 + 9), wy = y + .13 * n(x * 2.1 + 5, y * 2.1, z * 2.1), wz = z + .13 * n(x * 2.1, y * 2.1 + 3, z * 2.1);
    const c = fbm(wx * 1.6, wy * 1.6, wz * 1.6, 5), vlak = glad(-.25, .45, n(x * 11, y * 11, z * 11)), e = f => erosie(wx * f * F0 + 7, wy * f * F0, wz * f * F0, oct(st));
    if (nat) {
      const l = c - zee, land = glad(-.005, .06, l), berg = glad(.02, .32, l + .2 * n(x * 3.7, y * 3.7, z * 3.7)) * (V.berg ?? 1);
      let h = l * (l < 0 ? 2600 : 620); if (berg > 0) { let v = e(5.2) + .62; if (v > .62) v = .62 + (v - .62) * .5; h += v * A * .68 * berg * (.35 + .65 * berg); }
      if (l > .02) h -= Math.pow(1 - Math.abs(n(wx * 9 * F0, wy * 9 * F0, wz * 9 * F0)), 14) * 190 * land * (V.rivier ?? 1);
      return h + land * fijn(x, y, z, st, .22 + .6 * Math.max(vlak * .6, berg)) + land * 5;
    }
    if (S === 'woest') {
      const m = glad(-.12, .3, n(x * 3.1, y * 3.1, z * 3.1)) * (V.berg ?? 1); let h = c * 900;
      if (m > 0) { const b0 = e(4.6) + .55, tr = (V.trap ?? .7), t = b0 * 7, tf = Math.floor(t), tt = (tf + glad(.25, .8, t - tf)) / 7; h += meng(b0, tt, tr) * A * .7 * m; h -= Math.pow(1 - Math.abs(n(wx * 6 * F0, wy * 6 * F0, wz * 6 * F0)), 11) * A * .32 * m; }
      if (st < 260 && (V.duin ?? 1) > 0) { const k = R / 640, q = n(x * k * .3, y * k * .3, z * k * .3) * 1.4, q2 = n(x * k * .16 + 5, y * k * .16, z * k * .16); let d = 1 - Math.abs(n(x * k + q, y * k * .4, z * k * .8 + q)); d = d * d * (3 - 2 * d); h += d * 34 * (1 - m) * glad(-.35, .35, q2) * (V.duin ?? 1); }
      return h + fijn(x, y, z, st, .06 + .55 * m);
    }
    if (S === 'ijs') {
      const s1 = 1 - Math.abs(n(wx * 9, wy * 9, wz * 9)), s2 = 1 - Math.abs(n(wx * 27, wy * 27, wz * 27)), m = glad(-.02, .28, c + .15 * n(x * 4, y * 4, z * 4)); let h = c * 700 + (e(5) + .5) * A * .6 * m;
      h -= (Math.pow(s1, 26) * 260 + Math.pow(s2, 24) * 70) * (V.scheur ?? 1); return h + fijn(x, y, z, st, .1 + .6 * Math.max(m, vlak * .5));
    }
    if (S === 'lava') {
      const l = c - zee, m = glad(-.03, .3, l); let h = l * 900 + (e(5) + .5) * A * .6 * m; const s = 1 - Math.abs(n(wx * 21, wy * 21, wz * 21)); h -= Math.pow(s, 20) * 110;
      return h + fijn(x, y, z, st, .55) * glad(-.02, .05, l);
    }
    // kale werelden, ook asteroïden
    const kl = Math.min(1, R / 26000); let h = c * (V.brok ? R * .24 : 1100) + (e(3.6) + .3) * A * .34 * (V.berg ?? 1), q = V.krater ?? 1;
    h += (krater(x * 3.1, y * 3.1, z * 3.1) * A * .85 + krater(x * 9.7 + 40, y * 9.7, z * 9.7) * A * .34) * q * kl; if (st < 1500) h += krater(x * 31 * F0 / .35 + 9, y * 31 * F0 / .35, z * 31 * F0 / .35) * A * .085 * q * kl;
    if (st < 250) { const k = R / 560; h += krater(x * k + 77, y * k, z * k) * 46 * q; } if (st < 30) { const k = R / 90; h += krater(x * k + 7, y * k, z * k) * 7 * q; }
    return h + fijn(x, y, z, st, .12 + .35 * vlak);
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
    const top = A * .72, hv = h + v1 * 130 + v2 * 70;
    if (nat) {
      const vocht = n(x * 4.4, y * 4.4 + 8, z * 4.4) * .5 + v1 * .3 - lat * .25 + (V.vocht ?? 0);
      zet(P.laag); mix(P.laag2, glad(-.35, .4, va + vocht * .5)); mix(P.droog, 1 - glad(-.32, .06, vocht));
      mix(P.strand, (1 - glad(5, 26 + 12 * v2, h)) * .9); mix(P.droog, glad(top * .34, top * .62, hv) * .75);
      mix(P.rots, glad(top * .55, top * .85, hv) * .8); mix(P.rots, glad(.13, .3, steil + va * .05));
      const sn = (V.sneeuw ?? 1) * top; mix(P.sneeuw, glad(sn * .72, sn * .92, hv + lat * lat * top * .7) * (1 - glad(.22, .42, steil))); mix(P.sneeuw, glad((b.pool ?? .86) - .1, (b.pool ?? .86), lat) * (1 - glad(.3, .5, steil)));
    } else if (S === 'woest') {
      const band = Math.sin(h * .034 + v1 * 1.4) * .5 + Math.sin(h * .013 + 2) * .5;
      zet(P.laag); mix(P.laag2, glad(-.45, .5, va)); mix(P.droog, glad(.0, .5, n(x * 3, y * 3, z * 3)) * .8);
      mix(P.rots, glad(.07, .22, steil)); mix(P.strand, glad(.1, .7, band) * glad(.06, .2, steil) * .6); mix(P.sneeuw, glad(.9, .97, lat));
    } else if (S === 'ijs') {
      zet(P.laag); mix(P.laag2, glad(-.4, .5, va)); const s = Math.pow(1 - Math.abs(n(x * 27, y * 27, z * 27)), 10); mix(P.strand, s * .55 * (V.scheur ?? 1));
      mix(P.rots, glad(.1, .28, steil) * .85); mix(P.droog, glad(.15, .55, n(x * 5, y * 5, z * 5)) * .6);
    } else if (S === 'lava') {
      zet(P.laag); mix(P.laag2, glad(-.4, .5, va)); mix(P.rots, glad(.12, .3, steil)); mix(P.droog, glad(.1, .5, v1) * .6);
      const s = 1 - Math.abs(n(x * 60, y * 60, z * 60)); C[3] = 1 - Math.pow(s, 18) * .7 * glad(.05, .35, n(x * 6, y * 6, z * 6) + .05) * (1 - glad(.05, .14, steil)) - .55 * (1 - glad(0, 22, h)); C[3] = klem(C[3], 0, 1);
    } else {
      zet(P.laag); mix(P.laag2, glad(-.35, .45, n(x * 2.2, y * 2.2, z * 2.2) + va * .3)); mix(P.droog, glad(.1, .5, va) * .6); mix(P.rots, glad(.1, .3, steil) * .8);
      const st_ = krater(x * 9.7 + 40, y * 9.7, z * 9.7); if (st_ > .05) mix(P.droog, .5);
    }
    const j = 1 + .16 * v2; C[0] *= j; C[1] *= j; C[2] *= j; return C;
  }
  return { hoogte, ruwHoogte, kleur, vloei, n, fbm, top: A * .72 };
}

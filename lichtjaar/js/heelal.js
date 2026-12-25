// Het sterrenstelsel. Niets staat opgeslagen: elke ster en planeet volgt uit zijn plek in het rooster.
import * as THREE from '../lib/three.module.min.js';
import { hash, rng, klem } from './wereld.js';

export const CEL = 8;            // lichtjaar per roostercel
export const STRAAL = 45000;     // straal van het sterrenstelsel in lichtjaar
const V3 = THREE.Vector3;

export function dichtheid(x, y, z) {
  const r = Math.hypot(x, z); if (r > STRAAL) return 0;
  const arm = .55 + .75 * Math.pow(.5 + .5 * Math.cos(2 * (Math.atan2(z, x) - Math.log(r / 900 + 1) * 3.1)), 2);
  const bult = 9 * Math.exp(-(r * r + y * y * 3) / 9e6);
  return Math.min(4, (3.3 * Math.exp(-r / 14000) * arm + bult) * Math.exp(-Math.abs(y) / 420));
}

const KLASSEN = [ // naam, kans, kleur, straal (km), lichtkracht, uitleg
  ['M', .43, [1, .47, .24], 1500, .45, 'Rode dwerg'], ['K', .22, [1, .68, .4], 2000, .75, 'Oranje dwerg'], ['G', .14, [1, .9, .72], 2500, 1, 'Gele ster'],
  ['F', .075, [1, .97, .92], 2900, 1.25, 'Geelwitte ster'], ['A', .045, [.78, .86, 1], 3300, 1.6, 'Witte ster'], ['B', .018, [.6, .74, 1], 4200, 2.3, 'Blauwe reus'],
  ['R', .035, [1, .36, .16], 7500, 1.9, 'Rode reus'], ['D', .025, [.85, .92, 1], 420, .5, 'Witte dwerg'], ['N', .008, [.62, .72, 1], 220, .6, 'Neutronenster'], ['Z', .004, [1, .6, .3], 900, .4, 'Zwart gat'],
];
export const klasse = k => KLASSEN.find(c => c[0] === k);

const L1 = ['Al','Bel','Cor','Dra','El','Fen','Gal','Hes','Ir','Jo','Kel','Lu','Mer','Nau','Or','Per','Quin','Ras','Sel','Tir','Ul','Ve','Wen','Xan','Yl','Zan','Tha','Syr','Bra','Oph'];
const L2 = ['a','e','i','o','u','ae','ari','eno','ila','ona','ume','ora','ides','antu','eri'];
const L3 = ['n','r','s','x','th','lis','ra','don','mir','vos','tis','rak','nor','phe','lune','dis','ga','ster'];
export function maakNaam(r) { const k = a => a[(r() * a.length) | 0]; let s = k(L1) + k(L2); if (r() < .8) s += k(L3); if (r() < .16) s += ' ' + (100 + (r() * 899 | 0)); return s; }

const cellen = new Map();
export function cel(cx, cy, cz) {
  const key = cx + ',' + cy + ',' + cz; let c = cellen.get(key); if (c) return c;
  const r = rng(hash(cx, cy, cz, 20261)), d = dichtheid((cx + .5) * CEL, (cy + .5) * CEL, (cz + .5) * CEL), n = Math.floor(d + r()); c = [];
  for (let i = 0; i < n; i++) {
    const x = (cx + r()) * CEL, y = (cy + r()) * CEL, z = (cz + r()) * CEL; let q = r(), k = KLASSEN[0]; for (const K of KLASSEN) { if ((q -= K[1]) < 0) { k = K; break; } }
    const s = { id: key + ',' + i, x, y, z, k: k[0], naam: maakNaam(r) }; c.push(Object.assign(s, VAST[s.id]));
  }
  if (cellen.size > 60000) cellen.clear();
  cellen.set(key, c); return c;
}
export const VAST = {}; // namen en eigenschappen die het verhaal vastlegt
export function ster(id) { const [a, b, c, i] = id.split(',').map(Number); return cel(a, b, c)[i]; }
export function rond(p, straal) {
  const uit = [], n = Math.ceil(straal / CEL), X = Math.floor(p.x / CEL), Y = Math.floor(p.y / CEL), Z = Math.floor(p.z / CEL);
  for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (let c = -n; c <= n; c++) for (const s of cel(X + a, Y + b, Z + c)) { const d = Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z); if (d <= straal) uit.push([s, d]); }
  return uit.sort((a, b) => a[1] - b[1]);
}
export const sterAfstand = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function route(van, naar, bereik) { // A* met de sterren in de buurt
  const open = [{ s: van, g: 0, f: 0, v: null }], best = new Map([[van.id, 0]]); let stap = 0;
  while (open.length && stap++ < 900) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i; const c = open.splice(bi, 1)[0];
    if (c.s.id === naar.id) { const r = []; let q = c; while (q.v) { r.unshift(q.s.id); q = q.v; } return r; }
    if (sterAfstand(c.s, naar) <= bereik) { open.push({ s: naar, g: c.g + 1, f: -1, v: c }); continue; }
    for (const [s] of rond(c.s, bereik)) { const g = c.g + 1; if (g < (best.get(s.id) ?? 1e9)) { best.set(s.id, g); open.push({ s, g, f: g + sterAfstand(s, naar) / bereik * 1.25, v: c }); } }
  }
  return null;
}

// ---------- kleuren en eigenschappen per planeetsoort ----------
const h = s => { const n = parseInt(s, 16), l = v => Math.pow(v / 255, 2.2); return [l(n >> 16), l(n >> 8 & 255), l(n & 255)]; };
const pal = (laag, laag2, droog, strand, rots, sneeuw, diep, ondiep, vloei) => ({ laag: h(laag), laag2: h(laag2), droog: h(droog), strand: h(strand), rots: h(rots), sneeuw: h(sneeuw), diep: h(diep || '000000'), ondiep: h(ondiep || '000000'), vloei: h(vloei || '000000') });
const PAL = {
  maan: [pal('8c8780', '6b6661', 'a8a197', '777777', '55504c', 'ffffff'), pal('9a8672', '74624f', 'b8a48b', '777777', '5d4d40', 'ffffff'), pal('7d848c', '5a6068', '9aa3ab', '777777', '484c53', 'ffffff')],
  woest: [pal('c98d55', 'b36f3d', 'dba872', '8a4527', '9c5631', 'efe2d2'), pal('b5533a', '97402d', 'cc7a55', '6e2a20', '8a3a2a', 'e8d8d0'), pal('cdb27a', 'b3935c', 'dcc89b', '8a6a45', '9d7d55', 'fff6e6')],
  ijs: [pal('dbe8f0', 'c2d6e4', 'eef4f7', '5fa3c4', '7f98a8', 'ffffff'), pal('e2e4ea', 'c8c9d8', 'f3eef2', '8f7fc0', '8a8ba0', 'ffffff')],
  lava: [pal('3a3330', '2a2523', '574840', '777777', '1f1b1a', 'ffffff', '', '', 'ff6a1c'), pal('423a3c', '2c2629', '5d4a44', '777777', '231e20', 'ffffff', '', '', 'ff4413')],
  levend: [pal('4f7a35', '35602c', 'a39a5a', 'd3c08e', '736a5e', 'f4f7fa', '0a2c50', '1f7f95'), pal('6a8a3a', '4a6b2d', 'b09a58', 'd8c79c', '7d6c5a', 'f4f7fa', '0c2f4a', '2f8f93')],
  exotisch: [pal('8a3f6b', '6a2f63', 'c07a58', 'e0c0a0', '5a4a66', 'f5eef8', '1c1c4a', '4a5aa8'), pal('2f7f7a', '1f5f6b', 'b58a4a', 'd8d0a0', '4f5a66', 'f4f7fa', '2a1440', '7a4a98'), pal('c08a2f', '9a6424', 'b8503a', 'ead6a0', '6a5248', 'fbf4e8', '0c3a3c', '2f9a86')],
  oceaan: [pal('4a7a4a', '3a6a44', '9a9a64', 'e0d2a4', '6a6a62', 'f4f7fa', '06264a', '1a90a6'), pal('5a7a5a', '3f6a54', 'a0985f', 'e6dab4', '6c6860', 'f4f7fa', '08344a', '2aa79a')],
};
const banden = a => a.map(h);
const GAS = [
  { banden: banden(['d8b48a', 'f0dcc0', 'b07a50', 'e6c8a0', 'c89468', 'f6e8d2']), storm: h('b0482c') }, { banden: banden(['6a9ad0', '9cc4e6', '4a78b8', 'b8dcf0', '5a8ac8']), storm: h('e8f4ff') },
  { banden: banden(['c8a0b8', 'e8ccd4', '9a6a90', 'dcb4c0', 'f2e0e0']), storm: h('f8e8c8') }, { banden: banden(['8ab8a0', 'c4dcc0', '5a9084', 'd8e6c8', '74a898']), storm: h('f0e0a0') },
];
// beta: verstrooiing per kleur; bepaalt de luchtkleur
const LUCHT = {
  levend: { beta: [1.45, 3.3, 7.6], mie: .8, H: .034, I: 9 }, oceaan: { beta: [1.3, 3.5, 7.4], mie: .9, H: .036, I: 9 }, exotisch: { beta: [3.6, 2.3, 5.8], mie: 1.1, H: .036, I: 9 },
  woest: { beta: [3.3, 2.5, 1.7], mie: 1.5, H: .026, I: 8.5 }, lava: { beta: [3.1, 1.7, 1.1], mie: 2.2, H: .028, I: 8 }, ijs: { beta: [.7, 1.4, 2.2], mie: .35, H: .022, I: 8.5 },
};
export const SOORT = { maan: 'Kale wereld', woest: 'Woestijnwereld', ijs: 'IJswereld', lava: 'Lavawereld', levend: 'Levende wereld', oceaan: 'Oceaanwereld', exotisch: 'Exotische wereld', gas: 'Gasreus' };
export const WAARDE = { maan: 180, woest: 320, ijs: 300, lava: 420, levend: 1200, oceaan: 850, exotisch: 1100, gas: 450 };
export const ECON = { akker: 'Landbouw', mijn: 'Mijnbouw', fabriek: 'Industrie', kennis: 'Onderzoek' };
const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];

function maakLichaam(id, naam, soort, R, pos, r, ouder) {
  const seed = hash(id, 71), b = { id, naam, soort, R, pos, seed, ouder, gas: soort === 'gas' };
  if (soort === 'gas') { b.kleuren = GAS[r() * GAS.length | 0]; b.g = 18; b.lucht = null; b.ring = r() < .55 ? ringen(r, R) : null; return b; }
  b.kleuren = PAL[soort][r() * PAL[soort].length | 0];
  b.amp = ({ maan: 2400, woest: 2600, ijs: 2200, lava: 3200, levend: 3600, oceaan: 2800, exotisch: 3800 })[soort] * (.75 + .5 * r()) * klem(R / 80000, .5, 1.25);
  b.g = klem(R / 80000, .25, 1.6) * 7 * (.8 + .4 * r()); b.zee = ({ levend: -.05, oceaan: .2, exotisch: -.12, lava: -.22 })[soort]; if (b.zee !== undefined) b.zee += (r() - .5) * .12;
  b.pool = .8 + .18 * r(); const L = LUCHT[soort]; b.lucht = L && !(soort === 'ijs' && r() < .35) ? { ...L, beta: L.beta.map(v => v * (.85 + .3 * r())) } : null;
  b.wolken = b.lucht ? ({ levend: .42, oceaan: .55, exotisch: .4, woest: .12, lava: .4, ijs: .3 })[soort] * (.6 + .7 * r()) : 0; if (b.wolken < .1) b.wolken = 0;
  b.ring = !ouder && r() < .1 ? ringen(r, R) : null;
  b.temp = Math.round(({ maan: -60, woest: 48, ijs: -140, lava: 610, levend: 16, oceaan: 22, exotisch: 31 })[soort] + (r() - .5) * 30);
  b.leven = soort === 'levend' || soort === 'exotisch' || (soort === 'oceaan') ;
  return b;
}
const ringen = (r, R) => { const a = 1.45 + r() * .35; return { in: R * a, uit: R * (a + .6 + r() * .9), seed: r() * 1000, kleur: [.55 + r() * .4, .5 + r() * .35, .42 + r() * .4], kant: new V3(r() - .5, 1.4, r() - .5).normalize() }; };

export function maakStelsel(s) {
  const r = rng(hash(s.id, 5)), K = klasse(s.k), lum = K[4], uit = { ster: s, K, licht: new V3(...K[2]), zonR: K[3] * 1000, lichamen: [], stations: [] };
  const n = s.k === 'Z' || s.k === 'N' ? (r() * 3 | 0) : 2 + (r() * 6 | 0); let a = Math.max(uit.zonR * 6, 2.4e7 * Math.sqrt(lum)) * (.8 + r() * .5);
  for (let i = 0; i < n; i++) {
    const heet = lum / Math.pow(a / 6e7, 2), q = r(); let so;
    if (heet > 2.6) so = q < .5 ? 'lava' : q < .8 ? 'maan' : 'woest';
    else if (heet > .35) so = q < .26 ? 'levend' : q < .44 ? 'oceaan' : q < .6 ? 'exotisch' : q < .8 ? 'woest' : q < .9 ? 'maan' : 'gas';
    else so = q < .42 ? 'gas' : q < .75 ? 'ijs' : q < .9 ? 'maan' : 'exotisch';
    const R = so === 'gas' ? 330e3 + r() * 330e3 : 52e3 + r() * 72e3, ph = r() * 6.283, p = new V3(Math.cos(ph) * a, (r() - .5) * a * .09, Math.sin(ph) * a);
    const naam = s.naam + ' ' + ROM[i], b = maakLichaam(s.id + ':' + i, naam, so, R, p, r, null); uit.lichamen.push(b);
    const m = so === 'gas' ? 1 + (r() * 3 | 0) : r() < .45 ? 1 : 0; let d = (b.ring ? b.ring.uit : R) + 3.2 * R * (so === 'gas' ? .7 : 1) + 1.6e5;
    for (let j = 0; j < m; j++) {
      const mp = r() * 6.283, w = r(), ms = heet > .35 && heet < 2.6 && w < .2 ? 'levend' : heet < .5 && w < .6 ? 'ijs' : heet > 2 && w < .6 ? 'lava' : 'maan';
      const pos = new V3(Math.cos(mp) * d, (r() - .5) * d * .3, Math.sin(mp) * d).add(p); uit.lichamen.push(maakLichaam(s.id + ':' + i + String.fromCharCode(97 + j), naam + String.fromCharCode(97 + j), ms, 24e3 + r() * 24e3, pos, r, b)); d *= 1.5;
    }
    a *= 1.5 + r() * .45;
  }
  const kand = uit.lichamen.filter(b => !b.ouder && !b.gas).sort((a, b) => WAARDE[b.soort] - WAARDE[a.soort])[0];
  if (kand && (r() < .42 || s.station)) {
    const ec = s.econ || (kand.leven ? (r() < .6 ? 'akker' : 'kennis') : ['mijn', 'fabriek', 'kennis'][r() * 3 | 0]), ph = r() * 6.283, d = kand.R * 2.1 + (kand.ring ? kand.ring.uit - kand.R : 0);
    const zon = kand.pos.clone().negate().normalize(), zij = new V3(0, 1, 0).cross(zon).normalize();
    uit.stations.push({ id: s.id + ':S', naam: s.station || ['Haven', 'Werf', 'Kade', 'Dok', 'Baken'][r() * 5 | 0] + ' ' + maakNaam(r).split(' ')[0], econ: ec, station: true, R: 260, seed: hash(s.id, 9), bij: kand, pos: kand.pos.clone().addScaledVector(zon, d * .8).addScaledVector(zij, d * .55 * (ph > 3 ? 1 : -1)) });
  }
  uit.alles = [...uit.lichamen, ...uit.stations]; return uit;
}

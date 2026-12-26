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
// zeldzamer soorten, voor de later ontdekte sterren
const EXTRA = [['M', .3], ['K', .19], ['G', .14], ['F', .1], ['A', .06], ['B', .03], ['R', .045], ['D', .03], ['T', .06, [.8, .28, .16], 900, .22, 'Bruine dwerg'], ['C', .015, [1, .2, .07], 8200, 1.7, 'Koolstofster'], ['W', .012, [.55, .7, 1], 2600, 2.5, 'Wolf-Rayetster'], ['P', .012, [.7, .8, 1], 160, .6, 'Pulsar'], ['Z', .006]];
export const klasse = k => KLASSEN.find(c => c[0] === k) || EXTRA.find(c => c[0] === k);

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
  const r2 = rng(hash(cx, cy, cz, 777)), n2 = Math.floor(d * 2.4 + r2()); for (let i = n; i < n + n2; i++) { const x = (cx + r2()) * CEL, y = (cy + r2()) * CEL, z = (cz + r2()) * CEL; let q = r2(), k = 'M'; for (const K of EXTRA) { if ((q -= K[1]) < 0) { k = K[0]; break; } } const s = { id: key + ',' + i, x, y, z, k, naam: maakNaam(r2), extra: 1 }; c.push(Object.assign(s, VAST[s.id])); }
  if (cellen.size > 60000) cellen.clear();
  cellen.set(key, c); return c;
}
export const VAST = {}; // namen en eigenschappen die het verhaal vastlegt
export function ster(id) { const [a, b, c, i] = id.split(',').map(Number); return cel(a, b, c)[i]; }
export function rond(p, straal, basis) {
  const uit = [], n = Math.ceil(straal / CEL), X = Math.floor(p.x / CEL), Y = Math.floor(p.y / CEL), Z = Math.floor(p.z / CEL);
  for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (let c = -n; c <= n; c++) for (const s of cel(X + a, Y + b, Z + c)) { const d = Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z); if (d <= straal && !(basis && s.extra)) uit.push([s, d]); }
  return uit.sort((a, b) => a[1] - b[1]);
}
export const sterAfstand = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function route(van, naar, bereik) { // A* met de sterren in de buurt
  const open = [{ s: van, g: 0, f: 0, v: null }], best = new Map([[van.id, 0]]); let stap = 0;
  while (open.length && stap++ < 420) {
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
// varianten per hoofdsoort: naam, kleuren, vorm van het land, lucht, begroeiing
const X = (n, pal, o = {}) => ({ n, pal, ...o });
const VAR = {
  maan: [X('Kraterwereld', pal('86817a', '5f5b56', 'a09a90', '777777', '4a4642', 'ffffff')), X('Stofwereld', pal('8f7d69', '6b5a49', 'a8957c', '777777', '54463a', 'ffffff'), { vorm: { krater: .5 } }), X('Koolstofwereld', pal('3c3a39', '282726', '504c49', '777777', '1d1c1c', 'ffffff')), X('IJzerwereld', pal('7a5c4a', '5a4236', '96715a', '777777', '46342b', 'ffffff'), { vorm: { berg: 2 } }), X('Zwavelwereld', pal('b8a04e', '97793a', 'cdbf7c', '777777', '6e5434', 'f2ecc8'), { vorm: { krater: .25 } }), X('Bekraste wereld', pal('767d84', '565c63', '8f979e', '777777', '41464b', 'ffffff'), { vorm: { krater: 1.6 } })],
  woest: [X('Zandwoestijn', pal('b98f5f', 'a07848', 'cba677', '8a5f3f', '7d5a3e', 'e6dccd'), { vorm: { duin: 1.5, berg: .6 } }), X('Rode woestijn', pal('9c5a3c', '7f4630', 'b5714e', '6b3a28', '5f3a2c', 'e0d4cb'), { lucht: { beta: [2.1, 1.35, .8] } }), X('Canyonwereld', pal('a5734c', '8a5a3a', 'bd9168', 'c9a27a', '74452f', 'e6dccd'), { vorm: { duin: .2, berg: 1.4, trap: 1 } }), X('Zoutvlakte', pal('cfc8b8', 'b9ae9a', 'dcd7cb', '9c8a72', '8b7a66', 'f2efe8'), { vorm: { duin: 0, berg: .35 } }), X('Zwarte woestijn', pal('57504a', '433d39', '7a6a58', '2f2b29', '38332f', 'd8d4ce'), { vorm: { duin: 1.2, berg: 1 } }), X('Okerwereld', pal('a88648', '8c6d38', 'bda066', '74562f', '665032', 'e8e0cc'), { lucht: { beta: [2.6, 2.4, 1.5] } })],
  ijs: [X('IJswereld', pal('cfdae0', 'b4c3cd', 'dfe5e8', '5f93ad', '5f6c76', 'f2f5f7')), X('Gletsjerwereld', pal('bccdd8', '9fb6c6', 'd8e2e8', '3f86a8', '4d565e', 'f2f5f7'), { vorm: { scheur: 1.8 } }), X('Methaanwereld', pal('c2ac90', 'a68e72', 'd2c2ab', '7a6048', '6a5644', 'eee6da'), { lucht: { beta: [2.6, 2, 1.1], mie: 1.4, H: .034, I: 8 } }), X('Vuil ijs', pal('a7a6a2', '83827f', 'c6c8c8', '6a7a80', '504e4b', 'e8ebec'), { vorm: { scheur: .5 } })],
  lava: [X('Lavawereld', pal('352f2c', '262220', '4a403a', '777777', '1d1a19', 'ffffff', '', '', 'ff6a1c')), X('Aswereld', pal('5a5552', '45413f', '6e6862', '777777', '2f2c2b', 'ffffff', '', '', 'ff4413')), X('Vulkaanwereld', pal('4a3a30', '352a24', '6b4f38', '777777', '241e1b', 'ffffff', '', '', 'ff7a24'), { vorm: {} })],
  levend: [X('Gematigde wereld', pal('5c6a38', '475530', '8a7c50', 'b9a57e', '6b6358', 'e9edf0', '0a2338', '24606c'), { flora: ['loof', 'spar', 'struik'] }), X('Savanne', pal('8b7a45', '6f6a3b', 'a68a58', 'c0a87c', '75604a', 'e9edf0', '0f2c3c', '34706c'), { flora: ['scherm', 'struik', 'dood'], vorm: { vocht: -.18 } }), X('Toendra', pal('6e6a4b', '575a42', '8d8062', '9c9078', '5f5b55', 'eef1f3', '12262f', '2f555c'), { flora: ['spar', 'struik', 'dood'], vorm: { sneeuw: .45 }, koud: 22 }), X('Jungle', pal('3f5a2c', '2f4826', '6b6238', 'a8946a', '554f45', 'e9edf0', '0b2a30', '2a6a5c'), { flora: ['loof', 'varen', 'loof'], vorm: { vocht: .3 }, lucht: { mie: 1.7 } }), X('Naaldwoudwereld', pal('4c5a38', '3b4a30', '736b4a', '948a74', '5c5a55', 'e9edf0', '0a2230', '24505c'), { flora: ['spar', 'spar', 'varen'], vorm: { vocht: .12, sneeuw: .7 }, koud: 9 })],
  exotisch: [X('Paarse wereld', pal('6b4a5c', '523a50', '8f6a58', 'b89a84', '4c4450', 'ece8ee', '1a1c38', '46507c'), { flora: ['loof', 'varen', 'struik'], tint: .83 }), X('Turkooiswereld', pal('3f6660', '305250', '8a7450', 'b8aa84', '47525a', 'e9edf0', '20143a', '604c80'), { flora: ['scherm', 'varen', 'riet'], tint: .47 }), X('Goudwereld', pal('94742f', '785a28', '94503a', 'c4b080', '5c4a40', 'f0ebe0', '0e3032', '2c7a6a'), { flora: ['loof', 'struik', 'dood'], tint: .11 }), X('Roodwoudwereld', pal('7a4434', '5e362c', '8f6e48', 'b49c78', '504440', 'ece8e6', '10283a', '30606e'), { flora: ['spar', 'loof', 'varen'], tint: .02 })],
  oceaan: [X('Oceaanwereld', pal('55653c', '445234', '86794e', 'c4b088', '5f5b52', 'e9edf0', '06203a', '1a6c80'), { flora: ['scherm', 'varen', 'struik'] }), X('Moeraswereld', pal('4e5535', '3d452e', '6f6644', '857a5c', '55524a', 'e9edf0', '18261c', '3a4c34'), { flora: ['riet', 'dood', 'varen'], vorm: { berg: .3, vocht: .3 }, lucht: { mie: 2, beta: [2, 3, 4.2] } }), X('Archipel', pal('5a6b3c', '48583a', '94835a', 'd4c49c', '686256', 'e9edf0', '08304a', '2a9a94'), { flora: ['scherm', 'loof', 'struik'], vorm: { berg: 1.3 } })],
};
const ASTRO = [X('Steenasteroïde', pal('75695c', '554b42', '8e8071', '777777', '443c35', 'ffffff')), X('Koolstofasteroïde', pal('3a3735', '272523', '4d4845', '777777', '1f1d1c', 'ffffff')), X('Metaalasteroïde', pal('77716a', '5a4b40', '948c82', '777777', '4a433d', 'ffffff')), X('IJsasteroïde', pal('97a0a6', '6f777d', 'b8c2c8', '777777', '565c61', 'ffffff'))];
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
export const SOORT = { maan: 'Kale wereld', woest: 'Woestijnwereld', ijs: 'IJswereld', lava: 'Lavawereld', levend: 'Levende wereld', oceaan: 'Oceaanwereld', exotisch: 'Exotische wereld', gas: 'Gasreus', veld: 'Asteroïdenveld' };
export const WAARDE = { veld: 160, maan: 180, woest: 320, ijs: 300, lava: 420, levend: 1200, oceaan: 850, exotisch: 1100, gas: 450 };
export const ECON = { akker: 'Landbouw', mijn: 'Mijnbouw', fabriek: 'Industrie', kennis: 'Onderzoek' };
const ROM = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII'];
export const soortNaam = b => b.sn || SOORT[b.soort] || b.soort;

function maakLichaam(id, naam, soort, R, pos, r, ouder) {
  const seed = hash(id, 71), b = { id, naam, soort, R, pos, seed, ouder, gas: soort === 'gas' };
  if (soort === 'gas') { { const g = r() * GAS.length | 0; b.kleuren = GAS[g]; b.sn = ['Gasreus', 'IJsreus', 'Rozige gasreus', 'Ammoniakreus'][g]; } b.g = 18; b.lucht = null; b.ring = r() < .55 ? ringen(r, R) : null; return b; }
  r(); { const rv = rng(hash(id, 911)), v = b.v = VAR[soort][rv() * VAR[soort].length | 0]; b.kleuren = v.pal; b.sn = v.n; b.vorm = v.vorm; b.flora = v.flora; b.tint = v.tint; }
  b.amp = ({ maan: 2400, woest: 2600, ijs: 2200, lava: 3200, levend: 3600, oceaan: 2800, exotisch: 3800 })[soort] * (.75 + .5 * r()) * klem(R / 80000, .5, 1.25);
  b.g = klem(R / 80000, .25, 1.6) * 7 * (.8 + .4 * r()); b.zee = ({ levend: -.05, oceaan: .2, exotisch: -.12, lava: -.22 })[soort]; if (b.zee !== undefined) b.zee += (r() - .5) * .12;
  b.pool = .8 + .18 * r(); const L = LUCHT[soort]; b.lucht = L && !(soort === 'ijs' && r() < .35) ? { ...L, beta: L.beta.map(v => v * (.85 + .3 * r())), ...b.v.lucht } : null;
  b.wolken = b.lucht ? ({ levend: .42, oceaan: .55, exotisch: .4, woest: .12, lava: .4, ijs: .3 })[soort] * (.6 + .7 * r()) : 0; if (b.wolken < .1) b.wolken = 0;
  b.ring = !ouder && r() < .1 ? ringen(r, R) : null;
  b.temp = Math.round(({ maan: -60, woest: 48, ijs: -140, lava: 610, levend: 16, oceaan: 22, exotisch: 31 })[soort] + (r() - .5) * 30 - (b.v.koud || 0));
  b.leven = soort === 'levend' || soort === 'exotisch' || (soort === 'oceaan') ;
  return b;
}
const ringen = (r, R) => { const a = 1.45 + r() * .35; return { in: R * a, uit: R * (a + .6 + r() * .9), seed: r() * 1000, kleur: [.55 + r() * .4, .5 + r() * .35, .42 + r() * .4], kant: new V3(r() - .5, 1.4, r() - .5).normalize() }; };

const kiesSoort = (heet, q) => heet > 2.6 ? (q < .5 ? 'lava' : q < .8 ? 'maan' : 'woest') : heet > .35 ? (q < .26 ? 'levend' : q < .44 ? 'oceaan' : q < .6 ? 'exotisch' : q < .8 ? 'woest' : q < .9 ? 'maan' : 'gas') : (q < .42 ? 'gas' : q < .75 ? 'ijs' : q < .9 ? 'maan' : 'exotisch');
const SCHIP = ['Meerkoet', 'Aalscholver', 'Grutto', 'Tureluur', 'Kievit', 'Rietgors', 'Visdief', 'Scholekster', 'Goudplevier', 'Zwarte Stern', 'Wulpenkind', 'Lepelaar', 'Roerdomp', 'Kluut'];
// basis: alleen wat er vanaf het begin was; daar leunt het verhaal op
export function maakStelsel(s, basis) {
  const r = rng(hash(s.id, 5)), K = klasse(s.k), lum = K[4], uit = { ster: s, K, licht: new V3(...K[2]), zonR: K[3] * 1000, lichamen: [], stations: [], velden: [], wrakken: [] };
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
  if (s.thuis) { const b = uit.lichamen.find(b => b.id === s.thuis), v = b && VAR.levend[0]; if (b) { b.v = v; b.kleuren = v.pal; b.sn = v.n; b.vorm = { vocht: .08, berg: 1.1 }; b.flora = v.flora; b.temp = 16; } }
  if (!basis) vulAan(uit, s, lum, a, n); uit.alles = [...uit.lichamen, ...uit.stations, ...uit.velden, ...uit.wrakken]; return uit;
}
// extra manen, verre planeten, asteroïden, kometen, wrakken en buitenposten
function vulAan(uit, s, lum, a, n) {
  const r = rng(hash(s.id, 6006)), oud = uit.lichamen.filter(b => !b.ouder), rondom = (p, d, h = .3) => { const q = r() * 6.283; return new V3(Math.cos(q) * d, (r() - .5) * d * h, Math.sin(q) * d).add(p); };
  const manen = (b, m, vanaf) => { let d = vanaf; for (let j = 0; j < m; j++) { d *= 1.32 + r() * .2; const heet = lum / Math.pow(b.pos.length() / 6e7, 2), w = r(), so = heet > .35 && heet < 2.6 && w < .3 ? ['levend', 'oceaan', 'exotisch', 'woest'][r() * 4 | 0] : heet < .5 && w < .6 ? 'ijs' : heet > 2 && w < .5 ? 'lava' : w > .85 ? 'woest' : 'maan', k = uit.lichamen.filter(l => l.ouder === b).length, id = b.id + String.fromCharCode(97 + k); uit.lichamen.push(maakLichaam(id, b.naam + String.fromCharCode(97 + k), so, 18e3 + r() * 34e3, rondom(b.pos, d), r, b)); } };
  const vanaf = b => Math.max((b.ring ? b.ring.uit : b.R) + 2.4 * b.R + 1.4e5, ...uit.lichamen.filter(l => l.ouder === b).map(l => l.pos.distanceTo(b.pos)));
  for (const b of oud) manen(b, b.gas ? 2 + (r() * 4 | 0) : r() * 2.4 | 0, vanaf(b));
  const m = 2 + (r() * 6 | 0); for (let i = 0; i < m; i++) { const heet = lum / Math.pow(a / 6e7, 2), so = kiesSoort(Math.max(heet, r() < .3 ? .6 : 0), r()), R = so === 'gas' ? 260e3 + r() * 380e3 : 40e3 + r() * 90e3, b = maakLichaam(s.id + ':' + (n + i), s.naam + ' ' + ROM[n + i], so, R, rondom(new V3(), a, .12), r, null); uit.lichamen.push(b); manen(b, b.gas ? 1 + (r() * 4 | 0) : r() * 1.8 | 0, vanaf(b)); a *= 1.22 + r() * .25; }
  const klein = (id, naam, v, R, pos) => { const b = maakLichaam(id, naam, 'maan', R, pos, r, null); b.kleuren = v.pal; b.sn = v.n; b.vorm = { brok: 1, krater: .9 }; b.ring = null; b.amp = R * .09 + 160; b.g = .5 + R / 9000; b.klein = true; uit.lichamen.push(b); return b; };
  const gordels = 1 + (r() < .45 ? 1 : 0); for (let g = 0; g < gordels; g++) { const d = Math.max(uit.zonR * 5, a * (.12 + r() * .55)), p = rondom(new V3(), d, .06), nm = s.naam + (gordels > 1 ? [' Binnengordel', ' Buitengordel'][g] : ' Gordel'); uit.velden.push({ id: s.id + ':G' + g, naam: nm, sn: 'Asteroïdenveld', soort: 'veld', veld: true, pos: p, R: 9000, seed: hash(s.id, 88, g) }); const k = 4 + (r() * 6 | 0); for (let i = 0; i < k; i++) klein(s.id + ':A' + g + i, s.naam + ' ' + 'AB'[g] + (10 + i * 7 + (r() * 6 | 0)), ASTRO[r() * 4 | 0], 3500 + r() * r() * 9000, rondom(p, 3e5 + r() * 5e6, .5)); }
  if (r() < .55) { const b = klein(s.id + ':K', 'Komeet ' + maakNaam(r).split(' ')[0], ASTRO[3], 4500 + r() * 4000, rondom(new V3(), Math.max(uit.zonR * 4, a * (.1 + r() * .3)), .5)); b.sn = 'Komeet'; b.komeet = true; }
  const w = r() * 3.4 | 0; for (let i = 0; i < w; i++) { const b = uit.lichamen[r() * uit.lichamen.length | 0], p = rondom(b.pos, b.R * 1.6 + 6e4 + (b.ring ? b.ring.uit : 0), .5); uit.wrakken.push({ id: s.id + ':W' + i, naam: SCHIP[r() * SCHIP.length | 0], sn: 'Ruimtewrak', soort: 'Ruimtewrak', wrak: true, buit: true, pos: p, R: 200, bij: b, seed: hash(s.id, 55, i) }); }
  if (r() < .5 && uit.lichamen.length) { const kan = uit.lichamen.filter(b => b.gas || b.soort === 'ijs' || b.soort === 'maan' && !b.klein), b = kan[r() * kan.length | 0]; if (b && !uit.stations.some(q => q.bij === b)) uit.stations.push({ id: s.id + ':S2', naam: 'Buitenpost ' + maakNaam(r).split(' ')[0], econ: ['mijn', 'fabriek', 'kennis'][r() * 3 | 0], station: true, R: 260, seed: hash(s.id, 19), bij: b, pos: rondom(b.pos, b.R * 2.2 + 1.2e5 + (b.ring ? b.ring.uit : 0), .3) }); }
  if (r() < .2 && !'ZP'.includes(s.k)) { const k = EXTRA[r() * 5 | 0], K = klasse(k[0]); uit.tweede = { pos: rondom(new V3(), a * 1.4 + uit.zonR * 8, .3), R: K[3] * 1000 * .8, kleur: new V3(...K[2]), n: K[5] }; }
  for (const b of uit.lichamen) if (!b.gas && !b.klein && rng(hash(b.id, 333))() < .42) b.vind = rng(hash(b.id, 334))() < .55 ? 'ruine' : 'kapsel';
}

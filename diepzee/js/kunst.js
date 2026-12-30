// Alle pixelkunst wordt hier getekend. Elke afbeelding krijgt drie lagen:
// kleur (a), vorm (n: hoe het oppervlak staat, voor het licht) en gloed (e).
import { W, BODEM, WL, WR, RICHELS, WRAKKEN, hash, noise1, noise2, zone } from './logic.js';

export const doek = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

class Vel {
  constructor(w, h) { this.w = w; this.h = h; this.c = new Array(w * h).fill(null); this.g = new Array(w * h).fill(null); }
  px(x, y, c, g) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= this.w || y >= this.h) return this; const i = y * this.w + x; this.c[i] = c; this.g[i] = g || null; return this; }
  vlak(x, y, w, h, c, g) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c, g); return this; }
  ell(cx, cy, rx, ry, c, g) { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.02) this.px(x, y, c, g); return this; }
  lijn(x, y, a, b, c, d = 1, g) { const n = Math.max(Math.abs(a - x), Math.abs(b - y), 1); for (let i = 0; i <= n; i++) this.vlak(Math.round(x + (a - x) * i / n), Math.round(y + (b - y) * i / n), d, d, c, g); return this; }
  tekst(rijen, pal, ox = 0, oy = 0) { rijen.forEach((r, y) => [...r].forEach((k, x) => { const p = pal[k]; if (p) Array.isArray(p) ? this.px(ox + x, oy + y, p[0], p[1]) : this.px(ox + x, oy + y, p); })); return this; }
  // slijtage: hier en daar een tint donkerder of lichter
  vlek(s, k = 0.16) { this.c = this.c.map((c, i) => { if (!c || this.g[i]) return c; const q = noise2((i % this.w) / 3, (i / this.w | 0) / 3, s) - 0.5, f = 1 + Math.round(q * 4) / 4 * k * 4; return '#' + rgb(c).map(v => Math.min(255, Math.max(0, v * f)) | 0).map(v => v.toString(16).padStart(2, '0')).join(''); }); return this; }
  weg(fn) { this.c = this.c.map((c, i) => fn(i % this.w, i / this.w | 0) ? null : c); return this; }
  klaar(bol = 3, laag = 128) { return { w: this.w, h: this.h, r: bak(this, false, bol, laag), l: bak(this, true, bol, laag) }; }
}
function bak(v, spiegel, bol, laag) {
  const { w, h } = v, vol = (x, y) => x >= 0 && y >= 0 && x < w && y < h && v.c[y * w + (spiegel ? w - 1 - x : x)] != null;
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (vol(x, y)) {
    let d = 1; zoek: for (; d <= bol; d++) for (let j = -d; j <= d; j++) for (let i = -d; i <= d; i++) if (Math.max(Math.abs(i), Math.abs(j)) === d && !vol(x + i, y + j)) break zoek;
    H[y * w + x] = Math.sqrt(Math.min(d, bol));
  }
  const hh = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : H[y * w + x]);
  const mk = () => { const c = doek(w, h), t = c.getContext('2d'); return [c, t, t.createImageData(w, h)]; };
  const [ca, ta, a] = mk(), [cn, tn, n] = mk(), [ce, te, e] = mk();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!vol(x, y)) continue;
    const i = (y * w + x) * 4, k = y * w + (spiegel ? w - 1 - x : x), c = rgb(v.c[k]), g = v.g[k] ? rgb(v.g[k]) : [0, 0, 0];
    a.data.set([...c, 255], i); e.data.set([...g, 255], i);
    const nx = (hh(x - 1, y) - hh(x + 1, y)) * 0.55, ny = (hh(x, y - 1) - hh(x, y + 1)) * 0.55;
    n.data.set([128 + Math.max(-1, Math.min(1, nx)) * 120, 128 + Math.max(-1, Math.min(1, ny)) * 120, laag, 255], i);
  }
  ta.putImageData(a, 0, 0); tn.putImageData(n, 0, 0); te.putImageData(e, 0, 0);
  return { a: ca, n: cn, e: ce };
}

// ---- duiker met koperen helm ----
function duiker(fase, pak, helm, licht) {
  const v = new Vel(18, 24), d = { b: pak[0], s: pak[1] };
  const k = [[-1, 2], [1, 1], [2, -1], [1, 1]][fase];
  v.vlak(1, 8, 4, 9, '#c9b23a').vlak(1, 8, 4, 1, '#8f8f8f').vlak(2, 7, 2, 1, '#777777'); // fles
  v.lijn(6, 15, 6 + k[0], 19, d.s, 2).lijn(9, 15, 9 + k[1], 19, d.b, 2);
  v.vlak(4 + k[0], 21, 5, 2, '#e2852e').vlak(9 + k[1], 21, 5, 2, '#f39a3c');
  v.vlak(5, 8, 7, 8, d.b).vlak(5, 8, 1, 8, d.s).vlak(5, 13, 7, 1, '#3b2f2a').vlak(8, 13, 2, 1, '#d9b34a');
  v.lijn(11, 9, 14, 12, d.b, 2).vlak(14, 12, 3, 2, '#8a8f99').vlak(16, 11, 2, 4, '#dfe6ea', licht);
  v.ell(8.5, 4.5, 4.4, 4.3, helm[0]).vlak(5, 8, 8, 1, helm[1]).px(6, 1, '#fff0c0').px(7, 1, helm[2]).px(5, 2, helm[2]);
  v.ell(10, 4.5, 2.2, 2.2, helm[1]).vlak(9, 4, 3, 2, '#bfeaf2', '#1d4a55').vlak(9, 3, 2, 1, '#d8f7fb', '#1d4a55').px(8, 0, helm[1]);
  return v.klaar(3);
}
const koper = ['#d8924a', '#9c5a2c', '#ffd08a'];
export const DUIKER = [0, 1, 2, 3].map(f => duiker(f, ['#c9503f', '#96362f'], koper, '#fff2c8'));
export const MAAT = [0, 1, 2, 3].map(f => duiker(f, ['#3f9aa6', '#2b6d7a'], ['#d7d9d2', '#8b9496', '#ffffff'], '#cfeaff'));

export const BOOT = (() => {
  const v = new Vel(54, 34);
  v.lijn(30, 0, 30, 14, '#7a5534', 1).vlak(31, 1, 7, 4, '#e4573d').vlak(31, 3, 7, 1, '#f4e6c8');
  v.vlak(20, 11, 15, 10, '#f2e6cb').vlak(19, 9, 17, 2, '#c9503f').vlak(23, 13, 4, 4, '#ffd98a', '#7a5a20').vlak(29, 13, 4, 4, '#ffd98a', '#7a5a20').vlak(20, 19, 15, 2, '#c8b48f');
  for (let y = 0; y < 12; y++) { const a = 2 + Math.floor(y * y * 0.07), b = 51 - Math.floor(y * y * 0.05); v.vlak(a, 20 + y, b - a, 1, y < 2 ? '#f4e6c8' : y < 7 ? '#2f7f8c' : '#a8402f'); }
  v.lijn(44, 20, 49, 8, '#7a5534', 1).lijn(49, 8, 52, 12, '#7a5534', 1).px(52, 13, '#ffe08a', '#a06a18');
  return v.vlek(4, 0.07).klaar(4);
})();

// ---- buit ----
const goud = { g: '#f2c14a', d: '#b97d22', l: '#fff0b0' };
export const BUITKUNST = {
  schelp: new Vel(9, 7).tekst(['...lll...', '.lpwpwpl.', 'lpwpwpwpl', 'dpwpwpwpd', '.dpwpwpd.', '..ddpdd..', '...ddd...'], { l: '#ffe3d6', p: '#f0a08c', w: '#ffd2bf', d: '#b8625a' }).klaar(2),
  munt: new Vel(6, 6).tekst(['.ggg..', 'gllgd.', 'glgdd.', 'ggddd.', '.ddd..'], goud).klaar(2),
  amfoor: new Vel(11, 13).tekst(['...ddddd...', '....rrr....', '.rr.rrr.rr.', 'r..rrrrr..r', 'r.rrlrrrr.r', '.rrlrrrrrr.', '.dddddddddd', '.rrlrrrrrd.', '.rrrrrrrrd.', '..rrrrrrd..', '...rrrrd...', '....rrd....', '...ddddd...'], { r: '#c9703f', l: '#eda06a', d: '#7a3a24' }).klaar(3),
  kist: new Vel(15, 12).tekst(['.ddddddddddddd.', 'dbbgbbbbbbbgbbd', 'dbbgbbbbbbbgbbd', 'dbbgbbbgbbbgbbd', 'ddddddgggdddddd', 'dbbgbbglgbbgbbd', 'dbbgbbbgbbbgbbd', 'dbbgbbbbbbbgbbd', 'dbbgbbbbbbbgbbd', '.ddddddddddddd.'], { ...goud, b: '#8c5630', d: '#4d2c1b' }).klaar(3),
  parel: new Vel(7, 7).ell(3, 3, 3, 3, '#cfeef0', '#2f7f88').px(2, 1, '#ffffff', '#bff8ff').px(1, 2, '#ffffff', '#bff8ff').klaar(2),
  kristal: (() => { const v = new Vel(15, 13); for (const [x, t, h, c, g] of [[3, 5, 8, '#8a5be0', '#4a1fa8'], [7, 0, 13, '#b48bff', '#6a35d6'], [11, 4, 9, '#8f66ea', '#4a1fa8']]) for (let y = 0; y < h; y++) { const b = y < 2 ? 0 : 1; v.vlak(x - b, t + y, 1 + 2 * b, 1, c, g); v.px(x - b, t + y, '#e6d6ff', '#8a5cf0'); } return v.klaar(2); })(),
  idool: new Vel(11, 15).tekst(['...ggggg...', '..gldgdgd..', '..ggggggg..', '.ggkkgkkgg.', '.gdkkgkkdg.', '..ggglggg..', '..gdkkkdg..', '...ggggg...', '.ggglgggdd.', 'gd.glggd.dg', 'gd.ggggd.dg', '.ggglgggdd.', '..gdddddd..', '.ggggggggg.', '.ddddddddd.'], { ...goud, k: ['#3a1f10', '#0a3a2a'] }).klaar(3),
};

// ---- dieren ----
const vis = (r, p, b = 2) => new Vel(Math.max(...r.map(q => q.length)), r.length).tekst(r, p).klaar(b);
export const DIER = {
  clown: { naam: 'Clownvis', z: 0, tip: 'Woont tussen de anemonen en blijft graag dicht bij huis.', f: [vis(['....oook....', 'k..ooowoo...', 'ookoowwooko.', 'oowoowwoookk', 'ookoowwoooo.', 'k..ooowoo...', '....ookk....'], { o: '#f5822a', w: '#fff6e6', k: '#2a1a1a' }), vis(['....oook....', '...ooowoo...', 'kokoowwooko.', '.owoowwoookk', 'kokoowwoooo.', '...ooowoo...', '....ookk....'], { o: '#f5822a', w: '#fff6e6', k: '#2a1a1a' })], v: 1.3 },
  school: { naam: 'Haringschool', z: 0, tip: 'Samen lijken ze één groot dier. Dat brengt jagers in de war.', groep: 9, f: [vis(['s.bbbb.', '.ssssks', 's.llll.'], { s: '#b9d2dc', b: '#4d7f9c', l: '#eefaff', k: '#182028' }, 1), vis(['..bbbb.', 'sssssks', '..llll.'], { s: '#b9d2dc', b: '#4d7f9c', l: '#eefaff', k: '#182028' }, 1)], v: 1.6 },
  pad: { naam: 'Zeeschildpad', z: 0, tip: 'Keert terug naar het strand waar ze ooit uit het ei kroop.', f: [0, 1, 2, 1].map(q => { const v = new Vel(28, 18); v.lijn(9, 11, 5, 13, '#7fa35a', 2).ell(12, 8, 8, 4.6, '#6d7a35').ell(12, 7, 6, 3, '#94993f'); for (const [x, y] of [[9, 6], [13, 5], [16, 8], [11, 9]]) v.px(x, y, '#4a5526').px(x + 1, y, '#4a5526'); v.vlak(5, 11, 15, 1, '#e3d79a').ell(22.5, 7, 3, 2.4, '#8fb365').px(24, 6, '#14180e'); v.lijn(17, 10, 14 - q, 12 + q * 2, '#8fb365', 2).lijn(16, 10, 13 - q, 11 + q * 2, '#7fa35a', 2); return v.klaar(4); }), v: 0.7 },
  rog: { naam: 'Adelaarsrog', z: 0, tip: 'Vliegt door het water met vleugels van soms drie meter breed.', f: [0, 1, 2, 1].map(q => { const v = new Vel(38, 16); v.lijn(0, 8, 13, 8, '#33415a', 1); v.ell(20, 8, 9, 3, '#4b6385').ell(28, 8, 3, 2, '#5d7899'); v.lijn(22, 7, 14, 4 - q, '#5d7899', 3).lijn(20, 9, 13, 9 + q * 2, '#3d5170', 3); for (const [x, y] of [[16, 7], [19, 8], [22, 6], [24, 8]]) v.px(x, y, '#cfe0ee'); v.px(29, 7, '#10141c').vlak(14, 10, 12, 1, '#c8d3da'); return v.klaar(3); }), v: 0.9 },
  kwal: { naam: 'Oorkwal', z: 1, tip: 'Heeft geen hersenen, geen hart en geen botten. En toch al 500 miljoen jaar succes.', zweef: 1, licht: [0.35, 0.55, 1], f: [0, 1, 2, 1].map(q => { const v = new Vel(17, 28); v.ell(8, 6 + (q >> 1), 7.4 - q * 0.8, 5.5 + q * 0.4, '#7ea6e8', '#16305e').weg((x, y) => y > 8); v.ell(8, 5, 4, 2.4, '#b8d3ff', '#35599c'); for (let x = 2; x < 15; x++) if (Math.abs(x - 8) < 7 - q * 0.8) v.px(x, 9, '#cfe2ff', '#5f8ae0'); for (let k = 0; k < 5; k++) for (let y = 10; y < 17 + (k * 7 % 11); y++) v.px(4 + k * 2 + Math.round(Math.sin(y * 0.6 + k + q) * 1), y, '#8fb4f0', y % 3 ? '#1a3468' : '#4a74c8'); return v.klaar(3); }), v: 0.25 },
  dwerg: { naam: 'Dwerginktvis', z: 1, tip: 'Verstopt zijn eigen schaduw door van onderen licht te geven.', licht: [0.2, 0.9, 0.7], f: [0, 1].map(q => { const v = new Vel(20, 9); v.ell(12, 4, 6, 3, '#c9607f').vlak(17, 2, 2, 5, '#a84565'); for (let k = 0; k < 4; k++) v.lijn(6, 3 + k * 0.8, q, 1 + k * 2, '#d98099', 1); v.vlak(6, 3, 2, 2, '#e8fff8', '#2f8f78'); for (let x = 8; x < 17; x += 2) v.px(x, 6, '#9affe0', '#30e0b0'); return v.klaar(3); }), v: 1.1 },
  maan: { naam: 'Maanvis', z: 1, tip: 'Weegt soms duizend kilo en ligt graag te zonnen aan de oppervlakte.', f: [0, 1].map(q => { const v = new Vel(24, 32); v.lijn(9, 8, 6 + q, 0, '#8a97a6', 3).lijn(9, 22, 6 + q, 29, '#7a8796', 3); v.ell(12, 15.5, 9.5, 8.5, '#aab6c0').ell(15, 14, 6, 5, '#c4ced4').vlak(1, 10, 3, 12, '#8a97a6'); v.vlak(17, 12, 2, 2, '#12161c').px(21, 16, '#5a4a4a').lijn(12, 14, 9, 17, '#76838f', 1); return v.vlek(8, 0.1).klaar(5); }), v: 0.5 },
  lantaarn: { naam: 'Lantaarnvis', z: 1, tip: 'Zwemt elke nacht honderden meters omhoog om te eten.', groep: 6, licht: [0.3, 0.75, 1], f: [vis(['s..bbbb..', '.sbbbbbw.', '.sbbbbbbb', 's..cbcb..'], { s: '#5a6f8c', b: '#6f88a8', w: ['#f4ffff', '#2a6a88'], c: ['#b8f4ff', '#38b8f0'] }, 2), vis(['...bbbb..', 'ssbbbbbw.', 'ssbbbbbbb', '...cbcb..'], { s: '#5a6f8c', b: '#6f88a8', w: ['#f4ffff', '#2a6a88'], c: ['#b8f4ff', '#38b8f0'] }, 2)], v: 1.2 },
  hengel: { naam: 'Hengelvis', z: 2, tip: 'Dat lampje? Dat zijn bacteriën. Het laatste wat veel visjes zien.', licht: [0.5, 1, 0.75], lx: 28, ly: 4, f: [0, 1].map(q => { const v = new Vel(32, 24); v.lijn(4, 13, 0, 9 + q, '#5a4438', 3).lijn(4, 15, 0, 19 - q, '#5a4438', 3); v.ell(13, 14, 9.5, 8, '#6e5242').ell(14, 11, 6, 4, '#866450'); v.vlak(16, 15, 8, 4, '#1a0c10'); for (let x = 16; x < 24; x += 2) v.px(x, 15, '#f2eedc').px(x + 1, 18, '#f2eedc').px(x, 16, '#f2eedc'); v.lijn(14, 19, 23, 19, '#866450', 1).vlak(17, 10, 2, 2, '#d8fff0', '#1a5a48'); v.lijn(14, 6, 20, 1, '#866450', 1).lijn(20, 1, 27, 3, '#866450', 1).ell(28, 4, 1.6, 1.6, '#e8fff4', '#8affd0'); return v.vlek(3, 0.12).klaar(5); }), v: 0.45 },
  draak: { naam: 'Draakvis', z: 2, tip: 'Maakt rood licht dat bijna geen enkel ander dier kan zien.', licht: [1, 0.25, 0.2], f: [0, 1, 2, 3].map(q => { const v = new Vel(48, 14); for (let x = 0; x < 42; x++) { const y = 6 + Math.sin(x * 0.2 + q * 1.57) * 2.2 * (1 - x / 50), d = Math.min(4, 1 + x / 11); v.vlak(x, y, 1, d, '#39324a'); if (x % 4 === 0) v.px(x, y + d - 1, '#ffb0a0', '#f04a38'); } v.ell(42, 7, 4.5, 3, '#4a4260').vlak(42, 8, 6, 1, '#12080c').px(44, 8, '#fff').px(46, 8, '#fff').px(43, 5, '#ffd0c0', '#ff5a40').px(44, 5, '#ffd0c0', '#ff5a40'); return v.klaar(2); }), v: 0.8 },
  kam: { naam: 'Ribkwal', z: 2, tip: 'De regenboog komt van duizenden trillende haartjes die licht breken.', zweef: 1, licht: [0.7, 0.5, 0.9], f: [0, 1, 2, 3, 4, 5].map(q => { const v = new Vel(15, 22), kl = [['#ff9a9a', '#e03a4a'], ['#ffe08a', '#d8a020'], ['#a0ffb0', '#20c860'], ['#90e8ff', '#20a0e0'], ['#d0a8ff', '#8040e0'], ['#ffa0e0', '#d030a0']]; v.ell(7, 10, 6, 9.5, '#4a5a80', '#0a1428'); for (const x of [-4, -1.5, 1.5, 4]) for (let y = 3; y < 18; y++) { const c = kl[(y + q * 5 + 60 >> 1) % 6]; v.px(7 + x * Math.sqrt(1 - ((y - 10) / 10) ** 2), y, c[0], c[1]); } return v.klaar(4); }), v: 0.2 },
  reus: { naam: 'Reuzeninktvis', z: 2, tip: 'Heeft ogen zo groot als een voetbal. Bijna niemand zag er ooit een levend.', f: [0, 1, 2, 1].map(q => { const v = new Vel(66, 24); for (let k = 0; k < 6; k++) for (let x = 0; x < 27; x++) { if (k > 1 && x < 7) continue; v.vlak(x, 11 + (k - 2.5) * (1.4 + (27 - x) * 0.07) + Math.sin(x * 0.28 + q * 1.2 + k) * (27 - x) * 0.09, 1, k < 2 ? 1 : 2, k % 2 ? '#a8483e' : '#c25a48'); } v.ell(45, 12, 16, 6.4, '#b8503f').ell(47, 10, 12, 3.4, '#d4705a').ell(29, 12, 5, 4.6, '#c25a48'); for (let k = 0; k < 10; k++) v.vlak(55 + k, 12 - 9 + k, 1, 18 - k * 2, '#a8483e'); v.ell(29, 11, 2.3, 2.3, '#fff0c0', '#5a4818').vlak(29, 10, 1, 3, '#140a08'); return v.vlek(5, 0.13).klaar(5); }), v: 0.5 },
};

// ---- ploeg ----
export const KRAB = [0, 1].map(q => new Vel(15, 10).ell(7, 5, 4.6, 2.8, '#e0523a').vlak(4, 3, 7, 1, '#ff8a62').px(5, 1, '#1a1010').px(9, 1, '#1a1010').px(5, 2, '#e0523a').px(9, 2, '#e0523a').ell(1.5, 3 - q, 1.4, 1.4, '#ff7650').ell(13, 2 + q, 1.4, 1.4, '#ff7650').px(3, 4, '#c03c2c').px(11, 4, '#c03c2c').lijn(4, 7, 2 + q, 9, '#b8382a').lijn(6, 7, 5 - q, 9, '#b8382a').lijn(8, 7, 9 + q, 9, '#b8382a').lijn(10, 7, 12 - q, 9, '#b8382a').klaar(2));
export const SUB = [0, 1].map(q => { const v = new Vel(36, 23); v.vlak(1, 9 + q * 3, 2, 5, '#b9c0c4').vlak(3, 12, 4, 2, '#7a8288'); v.ell(18, 13, 12.5, 7.4, '#efb52c').ell(18, 10, 9, 3, '#ffd460').vlak(14, 2, 8, 5, '#efb52c').vlak(17, 0, 1, 3, '#7a8288').vlak(17, 0, 4, 1, '#7a8288'); v.vlak(6, 14, 25, 1, '#b97a18'); for (const x of [13, 20]) v.ell(x, 12, 2.4, 2.4, '#8a5a14').ell(x, 12, 1.4, 1.4, '#ffeeb0', '#c88a30'); v.ell(28, 12, 3, 3.6, '#a8e4f0', '#2a6a7a').vlak(29, 18, 4, 3, '#7a8288').vlak(33, 18, 1, 3, '#ffffff', '#fff0c0'); return v.klaar(5); });
export const OCTO = [0, 1, 2, 1].map(q => { const v = new Vel(30, 30); for (let k = 0; k < 6; k++) for (let i = 0; i < 14; i++) v.vlak(7 + k * 3 + (k - 2.5) * i * 0.32 + Math.sin(i * 0.5 + q + k * 1.7) * i * 0.13, 14 + i * (1 - q * 0.06), i < 8 ? 2 : 1, 1, i % 3 ? '#8a4ac0' : '#c890f0', i % 3 ? null : '#3a1068'); v.ell(15, 8, 8, 7.6, '#a45ad8').ell(14, 5, 5, 3.6, '#c47cf0').vlak(10, 10, 3, 3, '#fff', '#2a2a40').vlak(17, 10, 3, 3, '#fff', '#2a2a40').vlak(11, 11, 1, 2, '#180a24').vlak(18, 11, 1, 2, '#180a24'); v.lijn(26, 14, 26, 18, '#8a4ac0').vlak(24, 18, 5, 6, '#7a5a30').vlak(25, 19, 3, 4, '#fff2c0', '#ffc860'); return v.klaar(4); });

// ---- wrakken en bodem (vast decor) ----
const hout = '#8a6240', hd = '#5e3f2a';
const WRAK = {
  sloep: (() => { const v = new Vel(48, 22); for (let y = 0; y < 13; y++) v.vlak(1 + y * y * 0.06, 8 + y, 45 - y * y * 0.14, 1, y % 4 === 3 ? hd : hout); v.vlak(16, 13, 6, 4, '#1c130e').lijn(12, 8, 20, 0, '#6e4c30', 2).vlak(28, 6, 9, 2, hd).lijn(34, 0, 46, 8, '#a57a50', 1); return v.vlek(2).klaar(4); })(),
  schip: (() => { const v = new Vel(68, 58); v.lijn(24, 36, 20, 2, '#6e4c30', 2).lijn(45, 36, 50, 9, '#6e4c30', 2).lijn(10, 12, 34, 8, '#6e4c30', 1).lijn(40, 18, 58, 20, '#6e4c30', 1); for (let y = 0; y < 17; y++) for (let x = 0; x < 20; x++) if (noise2(x / 4, y / 4, 6) > 0.42 && x + y * 0.4 > 3) v.px(13 + x, 11 + y, '#b8ab90'); for (let y = 0; y < 22; y++) v.vlak(2 + y * y * 0.035, 35 + y, 63 - y * y * 0.075, 1, y % 5 === 4 ? hd : hout); v.vlak(2, 28, 13, 8, hout).vlak(2, 28, 13, 1, '#b08858').vlak(5, 31, 3, 3, '#ffd880', '#50360c').vlak(10, 31, 3, 3, '#1c130e'); for (const x of [22, 31, 40, 49]) v.vlak(x, 41, 4, 4, '#1c130e'); v.ell(36, 51, 6, 4, '#120c0a').lijn(63, 35, 67, 28, hd, 2); return v.vlek(3).klaar(4); })(),
  vliegtuig: (() => { const v = new Vel(68, 34); v.lijn(3, 18, 8, 2, '#8d99a0', 5).ell(34, 21, 29, 7.4, '#a2adb2').ell(36, 18, 24, 3, '#bcc6c8').vlak(1, 18, 14, 4, '#8d99a0'); v.lijn(30, 23, 18, 32, '#7b878e', 6); for (let x = 20; x < 50; x += 6) v.vlak(x, 17, 3, 3, '#141c22'); v.ell(55, 17, 4.5, 3, '#1c2a34').vlak(62, 14, 2, 14, '#5b666c').ell(42, 25, 4, 2.6, '#10161a').ell(27, 22, 2.8, 2.8, '#c9503f').ell(27, 22, 1.2, 1.2, '#eee4d0'); return v.vlek(7, 0.18).klaar(5); })(),
  onderzeeer: (() => { const v = new Vel(70, 36); v.ell(34, 25, 33, 8.4, '#5f6c62').ell(34, 22, 28, 3.6, '#75836f').vlak(26, 9, 16, 10, '#5f6c62').vlak(26, 9, 16, 1, '#8a9880').vlak(31, 1, 1, 8, '#4a554c').vlak(36, 3, 1, 6, '#4a554c').vlak(31, 1, 4, 1, '#4a554c').vlak(0, 19, 3, 12, '#4a554c'); for (let x = 12; x < 58; x += 7) v.px(x, 27, '#39433b').px(x + 1, 27, '#39433b'); v.ell(51, 25, 5, 4, '#0c1210').vlak(29, 12, 3, 3, '#a8ffd0', '#0f4a34'); return v.vlek(9, 0.2).klaar(5); })(),
  tempel: (() => { const v = new Vel(68, 54); v.vlak(1, 48, 66, 6, '#8f9488').vlak(5, 44, 58, 4, '#a2a798'); for (const [x, h] of [[8, 30], [21, 30], [34, 30], [47, 17], [58, 9]]) { v.vlak(x, 44 - h, 7, h, '#a9ae9e'); for (let q = 1; q < 7; q += 2) v.vlak(x + q, 45 - h, 1, h - 2, '#7f8579'); if (h === 30) v.vlak(x - 1, 12, 9, 2, '#bcc0b0'); } v.vlak(5, 6, 40, 6, '#a2a798').vlak(5, 6, 40, 1, '#c4c8b8'); for (let q = 0; q < 6; q++) v.vlak(9 + q * 3, 5 - q, 32 - q * 6, 1, '#94998c'); for (let x = 9; x < 42; x += 5) v.vlak(x, 8, 2, 2, '#9affe6', '#1f9a80'); return v.vlek(11, 0.16).klaar(3); })(),
};
const POORT = (() => {
  const v = new Vel(110, 96); v.ell(55, 50, 38, 46, '#7d877f').vlak(17, 50, 77, 46, '#7d877f');
  v.weg((x, y) => ((x - 55) / 27) ** 2 + ((Math.min(y, 50) - 50) / 34) ** 2 < 1);
  for (let y = 18; y < 94; y++) for (let x = 29; x < 82; x++) if (((x - 55) / 25) ** 2 + ((Math.min(y, 50) - 50) / 32) ** 2 < 1) { const q = noise2(x / 5, y / 9, 21); v.px(x, y, q > 0.55 ? '#bffff0' : '#3aa89a', q > 0.68 ? '#6affe0' : q > 0.5 ? '#20907c' : '#0c4a44'); }
  for (let k = 0; k < 13; k++) { const h = Math.PI * (1 + k / 12); v.vlak(54 + Math.cos(h) * 33, 49 + Math.sin(h) * 40, 3, 3, '#ffe9a0', '#c88a20'); }
  v.vlak(4, 66, 10, 30, '#8a938a').vlak(2, 63, 14, 3, '#a4ada2').vlak(97, 52, 10, 44, '#8a938a').vlak(95, 49, 14, 3, '#a4ada2').vlak(0, 92, 110, 4, '#6d766e');
  return v.vlek(13, 0.18).klaar(4);
})();

// kleine begroeiing op de richels, per zone
const GROEI = [
  [
    s => { const v = new Vel(17, 13), c = [['#e8627a', '#ff9aa4'], ['#f0a040', '#ffd080'], ['#b060c8', '#dca0f0']][s % 3]; for (let k = 0; k < 6; k++) { const x = 8 + (k - 2.5) * 2.6, h = 5 + hash(s, k) * 7; v.lijn(8, 12, x, 12 - h, c[0], 2).px(x, 12 - h, c[1]).px(x + 1, 12 - h, c[1]); } return v.klaar(2); },
    s => { const v = new Vel(16, 9); v.ell(8, 8, 7, 7, ['#d8a850', '#5fae7a', '#d87a6a'][s % 3]); for (let k = 0; k < 14; k++) v.px(3 + hash(s, k) * 11, 3 + hash(s, k + 40) * 6, ['#a87830', '#3d8058', '#a85048'][s % 3]); return v.klaar(5); },
    s => { const v = new Vel(13, 9); for (let k = 0; k < 7; k++) v.lijn(6, 8, k * 2, 1 + (k % 2) * 2, '#e889c0').px(k * 2, 1 + (k % 2) * 2, '#ffe0f0'); return v.klaar(1); },
  ], [
    s => { const v = new Vel(16, 17); for (let k = 0; k < 4; k++) { const h = 7 + hash(s, k) * 9; v.vlak(1 + k * 4, 17 - h, 3, h, ['#7a6ac0', '#4f8fb0'][s % 2]).vlak(1 + k * 4, 17 - h, 3, 1, '#c8c0f0').px(2 + k * 4, 17 - h, '#1a1430'); } return v.klaar(2); },
    s => { const v = new Vel(23, 19); for (let k = 0; k < 9; k++) { const h = Math.PI * (1.08 + k * 0.105); v.lijn(11, 18, 11 + Math.cos(h) * 11, 18 + Math.sin(h) * 17, '#a84878'); } for (let x = 0; x < 23; x++) for (let y = 0; y < 18; y += 3) if (((x - 11) / 11) ** 2 + ((y - 18) / 17) ** 2 < 0.9 && x % 2) v.px(x, y, '#d070a0'); return v.klaar(1); },
    s => { const v = new Vel(11, 8); for (let k = 0; k < 5; k++) v.lijn(5, 7, k * 2.4, 2, '#3aa8b0').px(k * 2.4, 1 + k % 2, '#b0ffff', '#28b0c0'); return v.klaar(1); },
  ], [
    s => { const v = new Vel(15, 15); for (let k = 0; k < 4; k++) { const h = 5 + hash(s, k) * 8, x = 2 + k * 3.5; v.vlak(x, 15 - h, 1, h, '#c8b8a0').vlak(x - 1, 14 - h, 3, 2, '#ff8a6a', '#b0301c'); } return v.klaar(1); },
    s => { const v = new Vel(13, 11); for (let k = 0; k < 5; k++) { const x = 1 + k * 2.4, h = 3 + hash(s, k) * 6; v.vlak(x, 11 - h, 1, h, '#5a7a90').vlak(x - 1, 10 - h, 3, 1, '#a0e8ff', '#2088c8').px(x, 9 - h, '#e0faff', '#50c0ff'); } return v.klaar(1); },
    s => { const v = new Vel(14, 16); v.vlak(4, 5, 6, 11, '#4a4048').vlak(3, 9, 8, 7, '#544850').vlak(5, 4, 4, 2, '#ffb060', '#e05818').px(6, 7, '#ff9040', '#a03008').px(8, 11, '#ff9040', '#a03008'); return v.vlek(s).klaar(3); },
  ]];
const DECOR = [];
WRAKKEN.forEach(w => { const s = WRAK[w.id]; DECOR.push({ s, r: !w.kant, x: w.kant ? W - 1 - s.w : 1, y: w.y - s.h + 2 }); });
DECOR.push({ s: POORT, r: true, x: 35, y: BODEM - 95 });
{
  const maak = {}; const pak = (z, k, s) => maak[z + '' + k + s] ??= GROEI[z][k](s);
  for (const r of RICHELS) { const z = zone(r.y / 8); const n = r.wrak ? 1 : 3; for (let q = 0; q < n; q++) { const h = hash(r.y, q + 50), s = pak(z, Math.floor(hash(r.y, q + 60) * 3), Math.floor(h * 5)); const e = r.wrak ? 2 : 2 + (r.len - 4) * ((q + h) / n), x = r.kant ? WR[r.y] + e : WL[r.y] - e; DECOR.push({ s, r: h > 0.5, x: Math.round(x - s.w / 2), y: r.y - s.h + 2 }); } }
  for (let k = 0; k < 12; k++) { const s = pak(2, k % 3, k % 5), x = 4 + k * 15; if (x < 32 || x > 142) DECOR.push({ s, r: true, x, y: BODEM - s.h + 2 }); }
}

// ---- rotsblokken: in stukken van 64 pixels, pas getekend als je er bent ----
const ROTS = [['#4d4a44', '#6d675a', '#8f8670', '#b3a686', '#d6c79f'], ['#2f3550', '#414a6a', '#586488', '#7583a4', '#98a6c0'], ['#262230', '#383242', '#4d4456', '#66586a', '#84707c']].map(z => z.map(rgb));
const TOP = [['#c8b878', '#8fae4a'], ['#7a90b0', '#4f7f9a'], ['#7d6a78', '#a0584a']].map(z => z.map(rgb));
export const CH = 64;
function stuk(i, ver) {
  const mk = () => { const c = doek(W, CH), t = c.getContext('2d'); return [c, t, t.createImageData(W, CH)]; };
  const [ca, ta, a] = mk(), [cn, tn, n] = mk(), [ce, te, e] = mk(), y0 = i * CH;
  const rots = ver
    ? (x, y) => y > 84 && noise2(x / 38, y / 46, 31) + Math.abs(x - W / 2) / W * 1.1 - Math.max(0, 1 - (y - 84) / 130) * 0.7 > 0.8
    : (x, y) => y >= 0 && (x < WL[y] || x >= WR[y] || y >= BODEM + 2 * noise1(x / 9, 4));
  const hoog = (x, y) => { const v = noise2(x / 13, y / 9, 11 + ver) * 2.6 + noise2(x / 5, y / 4, 12) * 1.3 + noise2(x / 2.2, y / 2, 13) * 0.35; return Math.floor(v * 3) / 3 * 0.6 + v * 0.4; };
  for (let y = 0; y < CH; y++) for (let x = 0; x < W; x++) {
    const wy = y0 + y; if (!rots(x, wy)) continue;
    const m = wy / 8 + (noise2(x / 9, wy / 9, 17) - 0.5) * 14, z = zone(m), j = (y * W + x) * 4, h = hoog(x, wy);
    let d = 0; while (d < 5 && rots(x, wy - d - 1)) d++;
    let zij = 0; if (!rots(x - 1, wy)) zij = -1; else if (!rots(x + 1, wy)) zij = 1;
    let c = ROTS[z][Math.max(0, Math.min(4, Math.floor(h * 1.25 - 0.2)))];
    const g = noise1(x / 5, wy >> 5);
    if (d < 2 + g * 2) c = TOP[z][g > 0.55 ? 1 : 0]; else if (zij) c = ROTS[z][3];
    a.data.set([...c, 255], j); e.data[j + 3] = 255;
    let nx = (hoog(x - 1, wy) - hoog(x + 1, wy)) * 0.8 + zij * 0.7, ny = (hoog(x, wy - 1) - hoog(x, wy + 1)) * 0.8 - (d < 2 ? 0.8 : 0);
    n.data.set([128 + Math.max(-1, Math.min(1, nx)) * 120, 128 + Math.max(-1, Math.min(1, ny)) * 120, ver ? 40 : 255, 255], j);
  }
  ta.putImageData(a, 0, 0); tn.putImageData(n, 0, 0); te.putImageData(e, 0, 0);
  const uit = { a: ca, n: cn, e: ce };
  if (!ver) for (const q of DECOR) if (q.y < y0 + CH && q.y + q.s.h > y0) { const b = q.r ? q.s.r : q.s.l; ta.drawImage(b.a, q.x, q.y - y0); tn.drawImage(b.n, q.x, q.y - y0); te.drawImage(b.e, q.x, q.y - y0); }
  return uit;
}
const bewaar = new Map();
export function rotsen(i, ver) {
  const k = i * 2 + ver; let s = bewaar.get(k);
  if (s) { bewaar.delete(k); bewaar.set(k, s); return s; }
  s = stuk(i, ver); bewaar.set(k, s); if (bewaar.size > 48) bewaar.delete(bewaar.keys().next().value); return s;
}
// vaste lichtbronnen in het decor
export const VAST = [{ x: 90, y: BODEM - 45, r: 120, c: [0.3, 1, 0.85] }];
for (const w of WRAKKEN) if (w.id === 'schip' || w.id === 'onderzeeer' || w.id === 'tempel') { const s = WRAK[w.id], dx = { schip: 6, onderzeeer: 30, tempel: 25 }[w.id]; VAST.push({ x: w.kant ? W - 1 - dx : dx, y: w.y - s.h + { schip: 33, onderzeeer: 14, tempel: 10 }[w.id], r: 46, c: w.id === 'schip' ? [1, 0.7, 0.3] : [0.3, 1, 0.75] }); }
export const WRAKH = Object.fromEntries(WRAKKEN.map(w => [w.id, WRAK[w.id].h]));

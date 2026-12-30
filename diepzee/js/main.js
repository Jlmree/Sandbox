import { Spel, UP, PLOEG, COMP, KEUZES, ZONES, WRAKKEN, RICHELS, W, PX, BODEM, WL, WR, fmt, zone, hash } from './logic.js';
import * as K from './kunst.js';
import { Licht, MAXL } from './licht.js';
import { G, wek, zetGeluid, diepte, slaap } from './geluid.js';

const $ = i => document.getElementById(i), SLOT = 'diepzee-1';
const test = new URLSearchParams(location.search).has('test');
let opgeslagen = null; try { opgeslagen = JSON.parse(localStorage.getItem(SLOT)); } catch {}
const g = new Spel(opgeslagen && opgeslagen.v === 1 ? opgeslagen : null), s = g.s;
let gewist = false;
const bewaar = () => { if (gewist) return; s.laatst = Date.now(); try { localStorage.setItem(SLOT, JSON.stringify(s)); } catch {} };

// ---- beeld ----
const cv = $('zee'); let licht;
try { licht = new Licht(cv); } catch (e) { $('fout').hidden = false; throw e; }
let H = 400, S = 3, A, N, E, B1, B2, a, n, e, b1, b2;
function maat() {
  const r = cv.parentElement.getBoundingClientRect(); H = Math.ceil(W * r.height / r.width);
  cv.width = W * S; cv.height = H * S;
  A = K.doek(W, H + 2); N = K.doek(W, H + 2); E = K.doek(W, H + 2); B1 = K.doek(45, Math.ceil(H / 4)); B2 = K.doek(15, Math.ceil(H / 12));
  a = A.getContext('2d'); n = N.getContext('2d'); e = E.getContext('2d'); b1 = B1.getContext('2d'); b2 = B2.getContext('2d');
}
new ResizeObserver(maat).observe(cv.parentElement); maat();

let T = 0, cam = -H * 0.4, kijk = 0, camI = 0, richt = [0.5, 0.86], lampAan = 0, zwart = 0, flits = [0, 0, 20, 0], blad = null;
let bellen = [], zweef = [], lampen = [];
const zet = (b, x, y) => { x = Math.round(x); y = Math.round(y) - camI; if (y > H + 2 || y < -100 || x > W) return; a.drawImage(b.a, x, y); n.drawImage(b.n, x, y); e.drawImage(b.e, x, y); };
const lampje = (x, y, r, c, st = 1) => { if (y > camI - r && y < camI + H + r) lampen.push({ x, y, r, c, s: st }); };
const inBeeld = (y, m = 60) => y > camI - m && y < camI + H + m;
const DIEREN = [0, 1, 2].map(z => Object.entries(K.DIER).filter(([, d]) => d.z === z).map(([id, d]) => ({ id, ...d })));
const SOORTEN = DIEREN.flat();
const f = (l, v, off = 0) => l[Math.floor(T * v + off) % l.length];

function dieren(lx, ly) {
  for (let i = Math.max(0, Math.floor((camI - 60) / 76)); i <= (camI + H + 60) / 76; i++) {
    const y0 = 70 + i * 76; if (y0 > BODEM - 130) break;
    const z = zone((y0 + 20) / PX), d = DIEREN[z][(i * 3 + Math.floor(i / 4)) % 4], ph = hash(i, 8) * 6.28, v = d.v * 0.2;
    const breed = d.zweef ? 34 : 118, h = T * v + ph, x = W / 2 + Math.sin(h) * breed, rechts = Math.cos(h) > 0;
    const y = y0 + Math.sin(T * 0.5 + ph) * (d.zweef ? 14 : 6), aantal = d.groep || 1;
    for (let q = 0; q < aantal; q++) {
      const b = f(d.f, d.zweef ? 3 : 4 + d.v * 3, q + i), ox = aantal > 1 ? (hash(q, i) - 0.5) * 46 + Math.sin(T * 1.3 + q) * 3 : 0, oy = aantal > 1 ? (hash(q, i + 90) - 0.5) * 26 + Math.sin(T * 1.7 + q * 2) * 2 : 0;
      zet(rechts ? b.r : b.l, x - b.w / 2 + ox, y - b.h / 2 + oy);
    }
    if (d.licht) { const b = d.f[0], lx2 = d.lx != null ? (rechts ? d.lx : b.w - d.lx) - b.w / 2 : 0, ly2 = d.ly != null ? d.ly - b.h / 2 : 0; lampje(x + lx2, y + ly2, aantal > 1 ? 50 : 58, d.licht, 0.85 + 0.15 * Math.sin(T * 2 + i)); }
    // ontdekt zodra jouw licht erop valt
    if (g.modus !== 'top' && !s.log[d.id] && x > 8 && x < W - 8 && Math.hypot(x - lx, y - ly) < g.lampR * 0.75) {
      const w = g.ontdek(d.id, y / PX); G.groot(); meld(`Ontdekt: ${d.naam}`, `+${fmt(w)}`, d); merk('log');
    }
  }
}
function ploeg() {
  const r1 = RICHELS.filter(r => !r.wrak);
  for (let i = 0; i < Math.min(8, s.ploeg.krab); i++) { const r = r1[i]; if (!inBeeld(r.y)) continue; const p = Math.sin(T * 0.35 + i * 2) * 0.4 + 0.5, x = r.kant ? WR[r.y] + 4 + (r.len - 10) * p : WL[r.y] - 4 - (r.len - 10) * p, b = f(K.KRAB, 5, i); zet(b.r, x - 7, r.y - 9); }
  const zwem = (nr, max, van, tot, l, v, br, r, c, dx, dy, stap) => { for (let i = 0; i < Math.min(max, nr); i++) { const y = van + (tot - van) * ((i * 0.618 + 0.2) % 1) + Math.sin(T * 0.4 + i) * 9; if (!inBeeld(y)) continue; const h = T * v + i * 2.1, rechts = Math.cos(h) > 0, x = W / 2 + Math.sin(h) * br, b = f(l, stap, i); zet(rechts ? b.r : b.l, x - b.w / 2, y - b.h / 2); lampje(x + (rechts ? dx : -dx), y + dy, r, c); } };
  zwem(s.ploeg.maat, 7, 90, 900, K.MAAT, 0.17, 44, 52, [0.75, 0.95, 1], 12, 3, 6);
  zwem(s.ploeg.sub, 6, 420, 1900, K.SUB, 0.11, 38, 84, [1, 0.88, 0.6], 24, 8, 8);
  zwem(s.ploeg.octo, 6, 1300, 3050, K.OCTO, 0.09, 36, 66, [1, 0.72, 0.36], 11, 6, 3);
}
function wier() {
  // wuivend zeewier en kelp in de zonzone, stukje voor stukje getekend
  for (let i = 0; i < RICHELS.length; i++) {
    const r = RICHELS[i]; if (r.y > 640) break; if (!inBeeld(r.y, 70)) continue;
    for (let q = 0; q < 3; q++) {
      const h = 18 + hash(i, q + 20) * 34, x0 = r.kant ? WR[r.y] + 6 + hash(i, q + 30) * (r.len - 8) : WL[r.y] - 6 - hash(i, q + 30) * (r.len - 8);
      for (let y = 0; y < h; y++) {
        const x = Math.round(x0 + Math.sin(T * 0.9 + y * 0.11 + i + q) * y * 0.09), yy = r.y - y - camI, bl = y % 5 < 2;
        a.fillStyle = bl ? '#7f9a3c' : '#5c7a34'; n.fillStyle = `rgb(${128 + Math.round(Math.cos(T * 0.9 + y * 0.11 + i + q) * 60)},90,128)`; e.fillStyle = '#000';
        const px = bl ? x - (y % 10 < 5 ? 2 : 0) : x, b = bl ? 4 : 2; a.fillRect(px, yy, b, 1); n.fillRect(px, yy, b, 1); e.fillRect(px, yy, b, 1);
      }
    }
  }
}
function blaas(x, y, k) { for (let i = 0; i < k && bellen.length < 90; i++) bellen.push({ x: x + (Math.random() - 0.5) * 6, y, r: Math.random() < 0.3 ? 2 : 1, v: 12 + Math.random() * 16, p: Math.random() * 6 }); }

function teken(dt) {
  const duikt = g.modus !== 'top', y = duikt ? g.m * PX : 7 + Math.sin(T * 1.1) * 1.5, x = duikt ? g.x : 118;
  const anker = blad ? 0.2 : 0.4, bodem = BODEM + 34 - H * (blad ? 0.55 : 0.86);
  const doel = Math.min(bodem, (duikt ? y - H * anker : kijk - H * (blad ? 0.2 : 0.4)));
  cam += (doel - cam) * (1 - Math.exp(-dt * (duikt ? 5 : 3.2))); if (Math.abs(doel - cam) > 2600) cam = doel;
  camI = Math.floor(cam); const frac = cam - camI;
  a.clearRect(0, 0, W, H + 2); n.clearRect(0, 0, W, H + 2); e.fillStyle = '#000'; e.fillRect(0, 0, W, H + 2); lampen = [];
  // verre rotswand, schuift trager mee
  const vy = Math.floor(cam * 0.55); for (let i = Math.max(0, Math.floor(vy / K.CH)); i * K.CH < vy + H + 2; i++) { const c = K.rotsen(i, 1), yy = i * K.CH - vy; a.drawImage(c.a, 0, yy); n.drawImage(c.n, 0, yy); }
  const kopx = x + (richt[0] >= 0 ? 7 : -7), kopy = y + 1;
  dieren(kopx, kopy);
  for (let i = Math.max(0, Math.floor(camI / K.CH)); i * K.CH < camI + H + 2; i++) { const c = K.rotsen(i, 0), yy = i * K.CH - camI; a.drawImage(c.a, 0, yy); n.drawImage(c.n, 0, yy); e.drawImage(c.e, 0, yy); }
  wier(); ploeg();
  for (const v of K.VAST) lampje(v.x, v.y, v.r, v.c, 0.8 + 0.12 * Math.sin(T * 1.3 + v.y));
  for (const b of g.buit) if (!b.weg && inBeeld(b.y)) { const k = K.BUITKUNST[b.k], yy = b.vast ? b.y - k.h + 1 : b.y - k.h / 2 + Math.sin(T * 1.4 + b.id) * 2; zet(k.r, b.x - k.w / 2, yy); if (b.k === 'parel') lampje(b.x, yy + 3, 26, [0.4, 1, 1], 0.8); if (b.k === 'kristal') lampje(b.x, yy + 6, 38, [0.7, 0.4, 1], 0.9); }
  if (camI < 30) { const by = Math.round(Math.sin(T * 0.9) * 1.6); zet(K.BOOT.r, 38, -27 + by); lampje(90, -14 + by, 40, [1, 0.6, 0.25], 0.7); }
  const op = g.modus === 'op', D = f(K.DUIKER, g.modus === 'zoek' || g.modus === 'hang' ? 3 : op ? 12 : 7), kr = richt[0] >= 0;
  if (duikt || kijk < 60) zet(kr ? D.r : D.l, x - 9, y - 9);
  if (duikt && Math.random() < dt * 5) blaas(x, y - 10, 2);
  a.fillStyle = '#e8fbff'; n.fillStyle = 'rgb(100,80,128)'; e.fillStyle = '#16303a';
  bellen = bellen.filter(b => { b.y -= b.v * dt; b.p += dt * 5; if (b.y < 2) return false; const bx = Math.round(b.x + Math.sin(b.p) * 1.5), yy = Math.round(b.y - camI); if (yy < -3 || yy > H + 3) return yy > 0; a.fillRect(bx, yy, b.r, b.r); n.fillRect(bx, yy, b.r, b.r); e.fillRect(bx, yy, b.r, b.r); return true; });
  b1.drawImage(E, 0, 0, W, H + 2, 0, 0, 45, B1.height); b2.drawImage(B1, 0, 0, 15, B2.height);
  // lampkegel kijkt naar waar je heen gaat
  let rx = (g.doelx - g.x) / 60, ry = op ? -1 : 0.95; if (g.modus === 'zoek' && g.wrak) { rx = g.wrak.kant ? 1.3 : -1.3; ry = 0.2; } if (Math.abs(rx) < 0.25) rx = 0.25 * (kr ? 1 : -1) + Math.sin(T * 0.7) * 0.12;
  const l = Math.hypot(rx, ry), k = 1 - Math.exp(-dt * 4); richt[0] += (rx / l - richt[0]) * k; richt[1] += (ry / l - richt[1]) * k; const rl = Math.hypot(...richt) || 1;
  lampAan += ((duikt ? 1 : 0) - lampAan) * (1 - Math.exp(-dt * 3)); flits[3] *= Math.exp(-dt * 4.2);
  const flik = duikt && g.lucht < 5 ? 0.75 + 0.25 * Math.sin(T * 19) * Math.sin(T * 7) : 1;
  const mid = cam + H / 2; if (lampen.length > MAXL) lampen.sort((p, q) => Math.abs(p.y - mid) - Math.abs(q.y - mid));
  zwart = Math.max(0, zwart - dt * 0.9);
  licht.teken([A, N, E, B1, B2], { w: W, h: H, cam: camI, frac, t: T, zwart: Math.min(1, zwart), lamp: [kopx, kopy, g.lampR, lampAan * flik], richt: [richt[0] / rl, richt[1] / rl], flits, lichten: lampen });
}

// ---- bediening ----
const pos = ev => { const r = cv.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * W, (ev.clientY - r.top) / r.height * H + cam]; };
let sleep = null, tiks = [], laatsteTik = performance.now();
cv.addEventListener('pointerdown', ev => { wek(); laatsteTik = performance.now(); if (g.modus === 'top') { sleep = { id: ev.pointerId, y: ev.clientY, k: kijk, ver: 0, p: pos(ev) }; try { cv.setPointerCapture(ev.pointerId); } catch {} } else doeTik(...pos(ev)); });
cv.addEventListener('pointermove', ev => { if (!sleep || sleep.id !== ev.pointerId) return; const d = sleep.y - ev.clientY; sleep.ver = Math.max(sleep.ver, Math.abs(d)); if (sleep.ver > 9 && s.rec > 0) { kijk = Math.max(0, Math.min(s.rec * PX, sleep.k + d * W / cv.clientWidth * 1.6)); cam += (kijk - H * 0.4 - cam) * 0.5; } });
const los = ev => { if (sleep && sleep.id === ev.pointerId) { if (sleep.ver <= 9 && ev.type === 'pointerup') doeTik(...sleep.p); sleep = null; } };
cv.addEventListener('pointerup', los); cv.addEventListener('pointercancel', los);
cv.addEventListener('wheel', ev => { if (g.modus === 'top') kijk = Math.max(0, Math.min(s.rec * PX, kijk + ev.deltaY * 0.4)); }, { passive: true });
function doeTik(x, y) {
  const nu = performance.now(); tiks = tiks.filter(t => nu - t < 1000); if (tiks.length >= 15) return; tiks.push(nu);
  g.tik(x, y); flits = [x, y, g.flitsR, 1]; if (y > 4) blaas(x, y, 3);
}
document.addEventListener('keydown', ev => { if (ev.target.closest?.('button') || !$('dialoog').hidden) return; if (ev.code === 'Space') { ev.preventDefault(); $('actie').click(); } });

// ---- zwevende getallen ----
function getal(x, y, tekst, soort = '') { const d = $('getallen'); if (d.childElementCount > 24) d.firstChild.remove(); const q = document.createElement('i'); q.textContent = tekst; q.className = soort; q.style.left = Math.min(92, Math.max(8, x / W * 100)) + '%'; q.style.top = Math.min(80, Math.max(16, (y - cam) / H * 100)) + '%'; d.append(q); q.addEventListener('animationend', () => q.remove()); }
const plaatje = (d, schaal) => { const b = d.f ? d.f[0] : d, c = K.doek(b.w, b.h), t = c.getContext('2d'); t.drawImage(b.r.a, 0, 0); c.style.width = b.w * schaal + 'px'; return c; };
let meldt;
function meld(kop, tekst, d) { const m = $('melding'); m.replaceChildren(); if (d) m.append(plaatje(d, Math.min(3, 60 / d.f[0].w))); const v = document.createElement('div'), b = document.createElement('b'), p = document.createElement('span'); b.textContent = kop; p.textContent = tekst; v.append(b, p); m.append(v); m.classList.add('aan'); clearTimeout(meldt); meldt = setTimeout(() => m.classList.remove('aan'), 3200); }
function dialoog(kop, tekst, knoppen) {
  $('dkop').textContent = kop; $('dtekst').textContent = tekst; const k = $('dknop'); k.replaceChildren();
  for (const [t, uit, fn] of knoppen) { const b = document.createElement('button'), q = document.createElement('b'); q.textContent = t; b.append(q); if (uit) { const u = document.createElement('span'); u.textContent = uit; b.append(u); } b.onclick = () => { $('dialoog').hidden = true; G.koop(); fn && fn(); }; k.append(b); }
  $('dialoog').hidden = false; k.firstChild.focus({ preventScroll: true });
}

// ---- winkel ----
const merk = id => { if (blad !== id) document.querySelector(`[data-blad=${id}]`).classList.add('nieuw'); };
document.querySelectorAll('[data-blad]').forEach(b => b.onclick = () => { wek(); open(blad === b.dataset.blad ? null : b.dataset.blad); });
$('dicht').onclick = () => open(null);
const rijen = [];
function rij(ouder, d) { const b = document.createElement('button'); b.className = 'rij'; b.innerHTML = '<span class="pl"></span><span class="mid"><b></b><small></small><em></em></span><span class="prijs"></span>'; if (d.plaat) b.querySelector('.pl').append(plaatje(d.plaat, d.schaal || 2)); b.onclick = () => { if (d.koop()) { G.koop(); b.classList.remove('gekocht'); void b.offsetWidth; b.classList.add('gekocht'); ververs(); bewaar(); } }; ouder.append(b); rijen.push({ b, d, kop: b.querySelector('b'), uit: b.querySelector('small'), eff: b.querySelector('em'), pr: b.querySelector('.prijs') }); }
const zetT = (el, t) => { if (el.textContent !== t) el.textContent = t; };
{
  const icoon = (rows, p) => { const v = rows; const c = { w: Math.max(...v.map(r => r.length)), h: v.length, r: {} }; const q = K.doek(c.w, c.h), t = q.getContext('2d'); v.forEach((r, y) => [...r].forEach((k, x) => { if (p[k]) { t.fillStyle = p[k]; t.fillRect(x, y, 1, 1); } })); c.r.a = q; return c; };
  const p = { g: '#c9b23a', d: '#8f7a22', w: '#fff6d8', k: '#7a8288', r: '#c9503f', b: '#8f3428', o: '#f39a3c', q: '#c46a1c', y: '#ffe28a', c: '#9ae8f0' };
  const IC = {
    fles: ['...kk....', '..kkkk...', '...kk....', '..gggg...', '.ggwggd..', '.gwgggd..', '.gwgggd..', '.gggggd..', '.rrrrrb..', '.gggggd..', '.gggggd..', '..dddd...'], pak: ['...ooo...', '..owcco..', '..occco..', '...ooo...', '.rrrrrrb.', 'rrrrrrrrb', 'rr.rrrb.b', 'rr.rrrb.b', '...yyy...', '...rrb...', '..rr.rb..', '..rr.rb..'],
    lamp: ['......y.y', 'kkk..y...', 'kkkkww.yy', 'kkkkwww..', 'kkkkww.yy', 'kkk..y...', '.k....y.y', '.k.......'], vin: ['.kk...kk.', '.kk...kk.', '.oo...oo.', '.ooo..ooo', '.oooo.ooo', 'oooooqooo', 'oqoqoqoqo', 'oqoqoqoqo', 'q.q.q.q.q'], hand: ['....y....', '.y..w..y.', '..y.w.y..', '...www...', 'yywwwwwyy', '...www...', '..y.w.y..', '.y..w..y.', '....y....'], comp: ['kkkkkkkkk', 'kcccccccck'.slice(0, 9), 'kcrccrcck', 'kccrrccck', 'kcccccccck'.slice(0, 9), 'kkkkkkkkk', '..kkkkk..'],
  };
  for (const k in UP) rij($('b-uit'), { plaat: icoon(IC[k], p), schaal: 4, kop: () => `${UP[k].naam}`, uit: () => UP[k].uit, eff: () => { const l = s.up[k]; return UP[k].max != null && l >= UP[k].max ? `${UP[k].eff(l)}` : `${UP[k].eff(l)} → ${UP[k].eff(l + 1)}`; }, prijs: () => g.prijsUp(k), koop: () => g.koopUp(k) });
  rij($('b-uit'), { plaat: icoon(IC.comp, p), schaal: 4, kop: () => 'Duikcomputer', uit: () => 'Duikt vanzelf, en keert op tijd om', eff: () => s.comp ? (s.auto ? 'Staat aan, tik om uit te zetten' : 'Staat uit, tik om aan te zetten') : 'Eenmalig', prijs: () => s.comp ? -1 : COMP, koop: () => { if (s.comp) { s.auto = !s.auto; return true; } return g.koopComp(); } });
  const PL = { krab: [K.KRAB[0], 3], maat: [K.MAAT[0], 2], sub: [K.SUB[0], 1.35], octo: [K.OCTO[0], 1.5] };
  for (const k in PLOEG) rij($('b-ploeg'), { plaat: PL[k][0], schaal: PL[k][1], slot: () => s.rec < PLOEG[k].rec, kop: () => s.rec < PLOEG[k].rec ? 'Nog onbekend' : `${PLOEG[k].naam} × ${s.ploeg[k]}`, uit: () => s.rec < PLOEG[k].rec ? `Duik naar ${PLOEG[k].rec} m` : PLOEG[k].uit, eff: () => s.rec < PLOEG[k].rec ? '' : `${fmt(PLOEG[k].ps * (1 + Math.floor(s.ploeg[k] / 10) * 0.5) * (s.perk.baas ? 2 : 1))}/s elk · bonus bij ${(Math.floor(s.ploeg[k] / 10) + 1) * 10}`, prijs: () => s.rec < PLOEG[k].rec ? Infinity : g.prijsPl(k), koop: () => g.koopPl(k) });
}
function logboek() {
  const o = $('b-log'); o.replaceChildren(); const el = (t, c, x) => { const q = document.createElement(t); if (c) q.className = c; if (x != null) q.textContent = x; return q; };
  const nr = SOORTEN.filter(d => s.log[d.id]).length + WRAKKEN.filter(w => s.log['w_' + w.id]).length;
  o.append(el('p', 'teller', `${nr} van ${SOORTEN.length + WRAKKEN.length} ontdekt · record ${Math.floor(s.rec)} m · ${s.duiken} duiken`));
  ZONES.forEach((z, i) => {
    o.append(el('h3', '', s.rec >= z.van ? `${z.naam} · vanaf ${z.van} m` : `??? · vanaf ${z.van} m`)); const r = el('div', 'kaarten');
    for (const d of DIEREN[i]) { const ja = s.log[d.id], k = el('div', 'kaart' + (ja ? '' : ' dicht')); k.append(plaatje(d, Math.min(2.5, 84 / d.f[0].w)), el('b', '', ja ? d.naam : '???'), el('small', '', ja ? d.tip : 'Schijn er met je lamp op')); r.append(k); }
    o.append(r);
  });
  o.append(el('h3', '', 'Wrakken')); const l = el('ul'); for (const w of WRAKKEN) l.append(el('li', s.log['w_' + w.id] ? '' : 'dicht', s.log['w_' + w.id] ? `${w.naam} · ${w.m} m` : s.rec >= w.m ? `??? · ${w.m} m` : '???')); o.append(l);
  const gk = KEUZES.flatMap(k => [k.a, k.b]).filter(k => s.perk[k[0]]); if (gk.length) { o.append(el('h3', '', 'Gekozen krachten')); const u = el('ul'); gk.forEach(k => u.append(el('li', '', `${k[1]}: ${k[2].toLowerCase()}`))); o.append(u); }
  const w = el('button', 'wis', 'Opnieuw beginnen'); w.onclick = () => dialoog('Opnieuw beginnen?', 'Al je voortgang verdwijnt. Dit kan niet ongedaan worden gemaakt.', [['Nee, ga door'], ['Ja, wis alles', '', () => { gewist = true; try { localStorage.removeItem(SLOT); } catch {} location.reload(); }]]); o.append(w);
}
function open(id) {
  blad = id; $('blad').classList.toggle('open', !!id); document.body.classList.toggle('metblad', !!id); $('blad').inert = !id;
  document.querySelectorAll('[data-blad]').forEach(b => { const i = b.dataset.blad === id; b.classList.toggle('aan', i); b.setAttribute('aria-expanded', i); if (i) { b.classList.remove('nieuw'); $('bladkop').textContent = b.textContent.trim(); } });
  if (id) { for (const k of ['uit', 'ploeg', 'log']) $('b-' + k).hidden = k !== id; if (id === 'log') logboek(); $('inhoud').scrollTop = 0; ververs(); }
}
$('actie').onclick = () => { wek(); if (g.modus === 'top') { kijk = 0; g.duik(); } else g.omhoog(); };
$('wja').onclick = () => { wek(); g.zoek(); }; $('wnee').onclick = () => g.laat();
$('geluid').onclick = () => { wek(); s.stil = !s.stil; zetGeluid(!s.stil); ververs(); bewaar(); };
zetGeluid(!s.stil);

let toonGeld = s.geld, alarm = false;
function ververs() {
  zetT($('geld'), fmt(toonGeld)); zetT($('ps'), g.ps ? `+${fmt(g.ps)} per seconde` : ''); $('geluid').classList.toggle('uit', !!s.stil); $('geluid').setAttribute('aria-pressed', !s.stil);
  const d = g.modus !== 'top'; document.body.classList.toggle('duikt', d);
  zetT($('diep'), d ? `${Math.floor(g.m)} m` : kijk > 30 ? `${Math.floor(kijk / PX)} m` : s.rec ? `record ${Math.floor(s.rec)} m` : '');
  zetT($('zone'), d || kijk > 30 ? ZONES[zone(d ? g.m : kijk / PX)].naam : '');
  if (d) {
    const max = g.o2max, nod = g.nodig; $('vul').style.transform = `scaleX(${Math.max(0, g.lucht / max)})`; $('keer').style.left = Math.min(100, nod / max * 100) + '%';
    const krap = g.lucht < nod + 3, te = g.lucht < nod; $('lucht').className = te && g.modus !== 'op' ? 'te' : krap ? 'krap' : '';
    zetT($('luchtt'), `${Math.max(0, Math.ceil(g.lucht))} s lucht`); zetT($('terugt'), g.modus === 'op' ? 'Op weg naar boven' : te ? 'Te laat om veilig terug te keren' : krap ? 'Keer nu om!' : g.modus === 'hang' ? 'Dieper kan je pak niet aan' : `terugweg ${Math.ceil(nod)} s`);
    if (krap && g.modus !== 'op' && !alarm) { alarm = true; if (g.m > 5) G.alarm(); } if (!krap) alarm = false;
  }
  $('lucht').hidden = !d;
  const act = $('actie'); zetT(act.querySelector('b'), !d ? 'Duik' : g.modus === 'op' ? 'Zwemt omhoog' : g.modus === 'zoek' ? 'Doorzoekt wrak' : 'Naar boven'); zetT(act.querySelector('span'), d ? `buit ${fmt(g.zak)}` : `tot ${g.maxm} m diep`); act.disabled = g.modus === 'op' || g.modus === 'zoek'; act.classList.toggle('dringend', d && $('lucht').className !== '' && !act.disabled);
  const w = g.wrak && g.modus !== 'zoek' && !(s.auto && s.comp); $('wrak').hidden = !w;
  if (w) { zetT($('wnaam'), g.wrak.naam); const over = g.lucht - g.zoekkost - g.nodig; zetT($('wtekst'), over < 0 ? `Kost ${g.zoekkost} s lucht. Dan haal je de terugweg niet!` : `Kost ${g.zoekkost} s lucht, dan houd je ${Math.floor(over)} s speling over.`); $('wtekst').className = over < 0 ? 'gevaar' : ''; $('wtijd').style.transform = `scaleX(${g.wrakt / 7})`; }
  let kan = { uit: false, ploeg: false };
  for (const r of rijen) { const p = r.d.prijs(), ok = p < 0 || s.geld >= p, pl = r.b.parentElement.id.slice(2); if (ok && p >= 0) kan[pl] = true; if (blad !== pl) continue; zetT(r.kop, r.d.kop()); zetT(r.uit, r.d.uit()); zetT(r.eff, r.d.eff()); zetT(r.pr, p < 0 ? (s.auto ? 'Aan' : 'Uit') : p === Infinity ? (r.d.slot?.() ? '' : 'Max') : fmt(p)); r.b.classList.toggle('kan', ok); r.b.classList.toggle('slot', !!r.d.slot?.()); r.b.setAttribute('aria-disabled', !ok); }
  for (const k in kan) document.querySelector(`[data-blad=${k}]`).classList.toggle('kan', kan[k]);
  const h = d ? (s.duiken <= 2 && g.m > 3 && g.m < 16 ? 'Tik op schatten om ze te pakken' : '') : !s.duiken ? (s.totaal < 8 ? 'Tik in het water voor schelpen' : 'Klaar? Druk op Duik') : s.duiken < 4 && kan.uit && !blad ? 'Je kunt iets kopen bij Uitrusting' : s.duiken === 4 && !blad && kijk < 10 ? 'Veeg omhoog om in de diepte te kijken' : ''; zetT($('hint'), h);
  if (g.keuze && !d && $('dialoog').hidden) { const k = g.keuze; dialoog(`${k.m} meter gehaald!`, 'Kies één kracht. Je houdt hem voor altijd.', [[k.a[1], k.a[2], () => { g.kies('a'); bewaar(); }], [k.b[1], k.b[2], () => { g.kies('b'); bewaar(); }]]); }
}
function gebeurtenissen() {
  for (const q of g.ev.splice(0)) {
    if (q.t === 'tik') { getal(q.x, q.y - 6, `+${fmt(q.w)}`); q.n || G.tik(); }
    else if (q.t === 'pak') { getal(q.b.x, q.b.y - 14, `+${fmt(q.b.w)}`, K.BUITKUNST[q.b.k] && ['kist', 'idool', 'kristal'].includes(q.b.k) ? 'groot' : 'goud'); G.pak(); blaas(q.b.x, q.b.y, 3); }
    else if (q.t === 'duik') { G.duik(); blaas(g.x, 14, 16); }
    else if (q.t === 'op') G.duik();
    else if (q.t === 'wrak') { G.groot(); meld(q.wrak.naam + ' doorzocht', `+${fmt(q.w)}`); blaas(g.x, g.m * PX, 14); merk('log'); }
    else if (q.t === 'zone') { meld(`Nieuwe zone: ${ZONES[q.z].naam}`, q.z === 1 ? 'Het zonlicht verdwijnt langzaam' : 'Hier komt geen daglicht meer'); G.groot(); }
    else if (q.t === 'poort') { G.groot(); meld('De Poort gevonden!', `+${fmt(q.w)}. Er schijnt licht doorheen…`); }
    else if (q.t === 'boven') { if (q.bew) { zwart = 1.7; G.mis(); meld('Zonder lucht!', q.kwijt > 0 ? `Je maatjes redden je, maar ${fmt(q.kwijt)} zonk weg` : 'De duikklok redt jou en je buit'); cam = -H * 0.4; } else { G.boven(); if (q.w > 0) meld('Veilig boven', `+${fmt(q.w)} aan buit`); } bewaar(); }
  }
}

// ---- lus ----
let vorige = 0, teller = 0, traag = 0, metingen = 0;
function stap(dt) { if ($('dialoog').hidden) g.stap(dt); T += dt; gebeurtenissen(); }
function lus(nu) {
  requestAnimationFrame(lus); if (document.hidden) return;
  // rustig aan als er niets gebeurt: spaart de accu
  if (g.modus === 'top' && nu - laatsteTik > 15000 && nu - vorige < 31) return;
  const echt = (nu - vorige) / 1000, dt = Math.min(0.1, echt); vorige = nu; if (test) return;
  if (g.modus !== 'top' && echt < 0.2) { traag += echt; if (++metingen === 90) { if (traag / 90 > 0.026 && S > 2) { S--; maat(); } traag = metingen = 0; } }
  stap(dt); teken(dt); toonGeld += (s.geld - toonGeld) * Math.min(1, dt * 9); if (Math.abs(toonGeld - s.geld) < 0.6) toonGeld = s.geld;
  if ((teller += dt) > 0.12) { teller = 0; ververs(); diepte(g.m); }
}
let weg = 0;
const terug = sec => { if (sec < 60) { g.verdien(g.ps * Math.max(0, sec)); return; } const w = g.weg(sec); if (w > 1 && $('dialoog').hidden) dialoog('Welkom terug!', `Je ploeg werkte door en verzamelde ${fmt(w)} schelpen.`, [['Mooi zo']]); };
document.addEventListener('visibilitychange', () => { slaap(document.hidden); if (document.hidden) { weg = Date.now(); bewaar(); } else if (weg) { terug((Date.now() - weg) / 1000); weg = 0; vorige = performance.now(); } });
addEventListener('pagehide', bewaar); setInterval(() => { if (!document.hidden) bewaar(); }, 8000);
if (s.laatst) terug((Date.now() - s.laatst) / 1000); toonGeld = s.geld;
open(null); ververs(); teken(0.016); requestAnimationFrame(nu => { vorige = nu; lus(nu); });
if (test) window.__dz = { g, s, stap, teken, ververs, open, doeTik, zetK: v => { kijk = v; cam = v - H * 0.4; }, cam: v => { cam = v; }, get H() { return H; }, get geld() { return toonGeld; }, sync() { toonGeld = s.geld; } };
if ('serviceWorker' in navigator && !test) navigator.serviceWorker.register('sw.js').catch(() => {});

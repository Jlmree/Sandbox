// Lichtjaar: de spelkern. Vliegen, landen, rijden, springen, scannen en tekenen.
import * as THREE from '../lib/three.module.min.js';
import { hash, rng, klem, glad, meng, kubus, naarKubus } from './wereld.js';
import { ster, maakStelsel, sterAfstand, route, klasse, SOORT, WAARDE } from './heelal.js';
import { Nabij, Werkers } from './planeet.js';
import { Hemel } from './hemel.js';
import { Cockpit } from './cockpit.js';
import * as MOD from './modellen.js';
import * as geluid from './geluid.js';
import { legVast, STAPPEN, GOED, UPG, NA } from './verhaal.js';
import { Strooi } from './strooi.js';
import { maakUI } from './ui.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), $ = s => document.querySelector(s), Q = () => new THREE.Quaternion();
const OOG = 4.9; // hoogte van het oog boven de landingspoten
const SLEUTEL = 'lichtjaar-1';
const isTik = matchMedia('(pointer:coarse)').matches;

export const G = { W: legVast(), S: null, modus: 'titel', p: V(), v: V(), q: Q(), gas: 0, sx: 0, sy: 0, rolk: 0, boost: false, t: 0, doel: null, auto: false, near: null, alt: 1e9, up: V(0, 1, 0), scan: null, sprong: null, st: null, kijkX: 0, kijkY: 0, schud: 0, plasma: 0, route: null, landGas: .15, plek: null, melding: [], rover: null };
G.nieuw = () => ({ ster: G.W.s0.id, cr: 1200, lading: {}, vracht: [], tank: 100, romp: 1, upg: { sprong: 0, tank: 0, ruim: 0, motor: 0, scan: 0, romp: 0, rover: 0 }, gezien: {}, scans: {}, geland: {}, flora: {}, geplukt: {}, data: 0, stap: 0, bezig: 0, opdr: [], beurt: {}, stats: { sprongen: 0, landingen: 0, km: 0 }, zet: { hulp: true, omhoog: false, geluid: true, scherp: true }, laatst: null, keuze: null });
let O = G.O = G.nieuw(); const U = k => UPG[k].v[O.upg[k]];
G.U = U; G.inRuim = () => Object.values(O.lading).reduce((a, b) => a + b, 0) + O.vracht.reduce((a, b) => a + b.n, 0); G.tankMax = () => U('tank');

// ---------- tekenaar ----------
const R3 = new THREE.WebGLRenderer({ canvas: $('#beeld'), antialias: true, powerPreference: 'high-performance' }); R3.autoClear = false; R3.shadowMap.enabled = true; R3.shadowMap.type = THREE.PCFSoftShadowMap; R3.toneMapping = THREE.ACESFilmicToneMapping; R3.toneMappingExposure = 1;
const werkers = new Werkers(klem((navigator.hardwareConcurrency || 4) - 2, 1, 4)), wereld = new THREE.Scene(), cam = new THREE.PerspectiveCamera(64, 2, .5, 1e6); cam.rotation.order = 'YXZ';
const nabij = new Nabij(wereld, werkers), hemel = new Hemel(R3, werkers), cockpit = new Cockpit(R3), strooi = new Strooi(wereld);
const zonL = new THREE.DirectionalLight(0xffffff, 3), hemiL = new THREE.HemisphereLight(0x9ab, 0x443, .4), lampL = new THREE.PointLight(0xfff0d0, 0, 60, 1.2); wereld.add(zonL, zonL.target, hemiL, lampL); wereld.environment = cockpit.scene.environment; wereld.environmentIntensity = .3;
const mSchip = MOD.schip(), mRover = MOD.rover(), dingen = []; mSchip.visible = mRover.visible = false; wereld.add(mSchip, mRover);
const streep = (() => { const n = 260, g = new THREE.BufferGeometry(), p = new Float32Array(n * 6), z = []; for (let i = 0; i < n; i++) z.push(V((Math.random() - .5) * 200, (Math.random() - .5) * 200, (Math.random() - .5) * 200)); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xbfd4e8, transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false })); m.frustumCulled = false; m.z = z; m.off = V(); wereld.add(m); return m; })();
const vlam = new THREE.Sprite(new THREE.SpriteMaterial({ map: MOD_gloed(), blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true })); vlam.renderOrder = 60; wereld.add(vlam);
function MOD_gloed() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.12, 'rgba(255,248,235,.5)'); g.addColorStop(.4, 'rgba(255,235,210,.12)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); }
const hud = $('#hud'), hx = hud.getContext('2d'); let B = 0, H = 0, dpr = 1, schaal = 1;
function maat() { B = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, O.zet.scherp ? 2 : 1.4) * schaal; R3.setPixelRatio(dpr); R3.setSize(B, H, false); const hp = Math.min(devicePixelRatio || 1, 2); hud.width = B * hp; hud.height = H * hp; hx.setTransform(hp, 0, 0, hp, 0, 0); cam.aspect = cockpit.cam.aspect = B / H; hemel.puntMat.uniforms.uS.value = dpr * Math.max(.8, H / 480); }
addEventListener('resize', maat); G.maat = maat;

// ---------- berichten ----------
G.zeg = (wie, tekst, belangrijk) => { if (belangrijk) G.melding = G.melding.filter(m => m.b); G.melding.push({ wie, tekst, b: belangrijk, t: 0 }); if (G.melding.length > 6) G.melding.shift(); };
const bes = t => { if (G.melding.some(m => m.tekst === t)) return; G.zeg('Bes', t); };
G.bes = bes;

// ---------- stelsel laden ----------
function zetStelsel(id) {
  nabij.zet(null); G.near = null; const s = ster(id); G.S = maakStelsel(s); O.ster = id; O.gezien[id] = 1; hemel.zetStelsel(G.S); for (const d of dingen) wereld.remove(d.m); dingen.length = 0;
  for (const st of G.S.stations) { const m = MOD.station({ akker: '#8fe07a', mijn: '#ffb35c', fabriek: '#ff7a55', kennis: '#7fd4ff' }[st.econ]); m.lookAt(st.bij.pos.clone().sub(st.pos)); wereld.add(m); dingen.push({ m, p: st.pos, st, ver: 6e6 }); } G.doel = null; G.auto = false; G.plek = null; verhaalDingen();
}
const lichaam = id => G.S.lichamen.find(b => b.id === id);
// zoek een vlakke, zonnige plek
function vindPlek(b, dir, spreiding, seed, zonMin = .22) {
  const T = b === nabij.b ? nabij.terrein : (G._t && G._t.id === b.id ? G._t.T : (G._t = { id: b.id, T: MOD_terrein(b) }).T), r = rng(seed), zon = b.pos.clone().negate().normalize(); let best = null, bs = -1e9;
  for (let i = 0; i < 260; i++) { const d = dir.clone().addScaledVector(V(r() - .5, r() - .5, r() - .5), spreiding * 2 * Math.sqrt((i + 1) / 260)).normalize(), h = T.hoogte(d.x, d.y, d.z); if (T.vloei && h < 12) continue; const st = helling(T, b, d, 40), st2 = helling(T, b, d, 9), z = d.dot(zon); const s = -st * 9 - st2 * 9 - (z < zonMin ? (zonMin - z) * 40 : 0) - Math.max(0, z - .75) * 3 - i * .002; if (s > bs) { bs = s; best = { d, h }; } }
  return best;
}
import { maakTerrein as MOD_terrein } from './wereld.js';
function helling(T, b, d, m) { const e = m / b.R, a = V().crossVectors(d, Math.abs(d.y) < .9 ? V(0, 1, 0) : V(1, 0, 0)).normalize(), c = V().crossVectors(d, a), f = (x, y) => { const q = d.clone().addScaledVector(a, x).addScaledVector(c, y).normalize(); return T.hoogte(q.x, q.y, q.z); }; return Math.hypot(f(e, 0) - f(-e, 0), f(0, e) - f(0, -e)) / (2 * m); }
const plekken = {};
function verhaalPlek(s) { const key = s.s + s.p; if (plekken[key]) return plekken[key]; const b = lichaam(G.W[s.p]); if (!b) return null; const zon = b.pos.clone().negate().normalize(), zij = V().crossVectors(zon, V(0, 1, 0)).normalize(); const dir = zon.clone().addScaledVector(zij, 1.1).addScaledVector(V(0, 1, 0), .25).normalize(), q = vindPlek(b, dir, .16, hash(b.id, 8)); return plekken[key] = { b, d: q.d, h: q.h, p: b.pos.clone().addScaledVector(q.d, b.R + q.h) }; }
function verhaalDingen() {
  for (let i = dingen.length - 1; i >= 0; i--) if (dingen[i].verhaal) { wereld.remove(dingen[i].m); dingen.splice(i, 1); }
  STAPPEN.forEach((s, i) => { if (G.W[s.s].id !== O.ster || !s.v || (i > O.stap && s.v !== 'baken')) return; const m = MOD.vondst(s.v); let p;
    if (s.k === 'plek') { const q = verhaalPlek(s); p = q.p; m.quaternion.setFromUnitVectors(V(0, 1, 0), q.d); } else { const b = lichaam(G.W[s.p]); p = wrakPlek(b); m.rotation.set(.5, 1, .3); } wereld.add(m); dingen.push({ m, p, verhaal: i, s, ver: s.k === 'plek' ? 3e4 : 3e5 }); });
}
const wrakPlek = b => { const zon = b.pos.clone().negate().normalize(), k = b.ring.kant, d = V().crossVectors(k, V().crossVectors(zon, k)).normalize(); return b.pos.clone().addScaledVector(d, b.ring.uit * 1.06).addScaledVector(k, b.R * .05); };

// ---------- verhaal ----------
G.stapNu = () => STAPPEN[O.stap];
G.doelTekst = () => { const s = G.stapNu(); if (!s) return NA; if (s.k === 'lever') { const n = O.lading[s.g] || 0; return n >= s.n ? `Breng de kristallen naar ${G.W.s1.station}` : `Verzamel kristallen op de ijswereld (${n}/${s.n})`; } return s.t; };
G.stapDoel = () => { // waar moet de speler nu heen?
  const s = G.stapNu(); if (!s) return null; const st = G.W[s.s]; if (st.id !== O.ster) return { ster: st };
  if (s.k === 'plek') { const q = verhaalPlek(s); return { naam: s.v === 'sonde' ? 'Sonde van Roos' : 'Oud baken', soort: 'Signaal op ' + q.b.naam, p: q.p, plek: q, verhaal: true, R: 1 }; }
  if (s.k === 'scan') return { naam: 'Onbekend signaal', soort: 'Ruimtewrak', p: wrakPlek(lichaam(G.W[s.p])), wrak: true, R: 200, verhaal: true };
  if (s.k === 'dok' || (s.k === 'lever' && (O.lading[s.g] || 0) >= s.n)) return G.S.stations[0]; if (s.k === 'lever') return lichaam(G.W[s.bij]); return null;
};
G.kiesStapDoel = () => { const d = G.stapDoel(); if (!d) return; if (d.ster) { G.routeNaar(d.ster); return; } zetDoel(d); };
function klaarStap() {
  const s = G.stapNu(); O.stap++; O.cr += s.cr; geluid.speel('klaar'); verhaalDingen(); G.doel = null; G.auto = false; G.route = null;
  const na = () => { G.kiesStapDoel(); G.ui.ververs(); bewaar(); }; G.ui.gesprek(s.klaar, s.cr, s.keuze, k => { if (k !== undefined) { O.keuze = k; O.cr += s.keuze[k][2]; O.tank = G.tankMax(); G.ui.gesprek(['Einde van het verhaal', s.keuze[k][1], NA], s.keuze[k][2], null, na); } else na(); });
}
G.gebeur = (k, d) => {
  const s = G.stapNu(); if (s) { const hier = G.W[s.s].id === O.ster; if (hier && s.k === k && (k !== 'scan' || d.wrak)) { klaarStap(); return true; } if (k === 'dok' && hier && s.k === 'lever' && (O.lading[s.g] || 0) >= s.n) { O.lading[s.g] -= s.n; klaarStap(); return true; } }
  return false;
};

// ---------- scannen ----------
const scanDoel = () => { let d = G.doel; if (d && !d.station && (d.wrak || d.soort in WAARDE) && !d.plek) return d; if (G.near) return G.near; return null; };
function kanScan(d) { if (!d || O.scans[d.id] || d.station) return false; const a = V().copy(d.wrak ? d.p : d.pos).sub(G.p).length(); return a < (d.wrak ? 9000 : d.R * 16 + 2e5); }
function scanStap(dt) {
  const s = G.scan; if (!s) return; if (!s.d.plant && !kanScan(s.d)) { G.scan = null; return; } s.t += dt / (s.d.plant ? 1.4 : 2.6); if (s.t < 1) return; G.scan = null; geluid.speel('klaar'); const d = s.d;
  if (d.wrak) { G.gebeur('scan', d); return; }
  if (d.plant) { O.flora[d.id] = 1; const w = Math.round(160 * U('scan')); O.data += w; bes(`${d.naam} vastgelegd. Data ter waarde van ${w} cr.`); return; }
  const w = Math.round(WAARDE[d.soort] * U('scan')); O.scans[d.id] = 1; O.data += w; bes(`${d.naam}: ${SOORT[d.soort].toLowerCase()}, ${d.gas ? 'te diep om te landen' : `${d.temp} graden, zwaartekracht ${(d.g / 9.8).toFixed(1).replace('.', ',')} g${d.leven ? ', er leeft hier iets' : ''}`}. Data ${w} cr.`);
  for (const o of O.opdr) if (o.k === 'scan' && o.soort === d.soort && o.nu < o.n) { o.nu++; if (o.nu >= o.n) { O.cr += o.cr; O.opdr = O.opdr.filter(q => q !== o); bes(`Opdracht klaar: ${o.t.toLowerCase()}. ${o.cr} cr ontvangen.`); } }
}

// ---------- doel en automaat ----------
function zetDoel(d) { G.doel = d; G.auto = false; if (d) geluid.speel('doel'); } G.zetDoel = zetDoel;
const doelPos = d => d.p || d.pos;
G.routeNaar = s => { const r = route(ster(O.ster), s, U('sprong')); G.route = r; if (r) G.doelSter = s.id; else bes('Die ster ligt buiten bereik. Een betere sprongmotor helpt.'); return r; };
G.kosten = d => 30 * d / U('sprong') * Math.sqrt(U('sprong') / 18);
G.kanSprong = id => { const d = sterAfstand(ster(O.ster), ster(id)); return id !== O.ster && d <= U('sprong') && G.kosten(d) <= O.tank && G.modus === 'vlucht' && G.alt > 2e4; };
G.spring = id => { if (!G.kanSprong(id)) { bes(G.modus !== 'vlucht' || G.alt <= 2e4 ? 'Eerst de ruimte in: minstens 20 kilometer hoog.' : 'Te weinig brandstof. Schep vlak bij de ster of een gasreus, of bel de sleepdienst via Menu.'); geluid.speel('fout'); return; } const a = ster(O.ster), b = ster(id); G.sprong = { id, t: 0, d: V(b.x - a.x, b.y - a.y, b.z - a.z).normalize(), geladen: false, kost: G.kosten(sterAfstand(a, b)) }; G.modus = 'sprong'; G.auto = false; geluid.speel('laden'); bes(`Koers naar ${b.naam}.`); };
function sprongStap(dt) {
  const s = G.sprong; s.t += dt; const m = new THREE.Matrix4().lookAt(V(), s.d, V(0, 1, 0).applyQuaternion(G.q)); G.q.rotateTowards(Q().setFromRotationMatrix(m), dt * 1.3); G.schud = Math.max(G.schud, s.t < 3 ? s.t * .1 : .3); G.v.multiplyScalar(Math.exp(-dt * 2));
  if (s.t > 3 && !s.piep) { s.piep = 1; geluid.speel('sprong'); } hemel.tunU.a.value = s.t < 3 ? 0 : s.uit ? Math.max(0, 1 - (s.t - s.uit) / .7) : Math.min(1, (s.t - 3) / .5); hemel.tunnel.visible = hemel.tunU.a.value > 0; hemel.tunnel.quaternion.copy(G.q);
  if (s.t > 4 && !s.geladen) { s.geladen = true; O.tank -= s.kost; O.stats.sprongen++; zetStelsel(s.id); G.p.copy(s.d).multiplyScalar(-G.S.zonR * (G.S.ster.k === 'Z' ? 24 : 6.5)).addScaledVector(V().crossVectors(s.d, V(0, 1, 0)).normalize(), G.S.zonR * (G.S.ster.k === 'Z' ? 6 : 3.4)); G.v.set(0, 0, 0); G.gas = .25; }
  if (s.geladen && s.t > 8.5 && !s.uit) { s.uit = s.t; geluid.speel('aankomst'); G.schud = 1; }
  if (s.uit && s.t > s.uit + .7) { hemel.tunnel.visible = false; G.sprong = null; G.modus = 'vlucht'; const n = G.S.lichamen.length; bes(`${G.S.ster.naam}. ${G.S.K[5]}, ${n ? n + (n > 1 ? ' werelden' : ' wereld') : 'geen werelden'}${G.S.stations.length ? ', en een haven' : ''}.`); if (G.route) { if (G.route[0] === s.id) G.route.shift(); else G.route = null; } if (G.route && !G.route.length) G.route = null; const e = G.stapNu(); if (e && e.k === 'bij' && G.W[e.s].id === s.id) setTimeout(() => G.gebeur('bij'), 2600); else if (!G.route) G.kiesStapDoel(); bewaar(); }
}
const draaiNaar = (dir, dt, snel = .85, up = null) => { const m = new THREE.Matrix4().lookAt(V(), dir, up || V(0, 1, 0).applyQuaternion(G.q)), q = Q().setFromRotationMatrix(m), h = G.q.angleTo(q); G.q.rotateTowards(q, dt * snel * klem(h * 2.4, .04, 1)); return h; };
function autoStap(dt) {
  const T = G.doel; if (!T) { G.auto = false; return null; } let p = doelPos(T).clone(), af = p.distanceTo(G.p), dir, stop = 0, b = T.plek ? T.plek.b : null;
  if (b && G.near === b) {
    const cd = G.up, h = G.p.distanceTo(b.pos) - b.R, hoek = Math.acos(klem(cd.dot(T.plek.d), -1, 1)), boog = hoek * b.R;
    if (boog < 700 && h - T.plek.h < 900) { G.auto = false; startLanden(); bes('We zijn er. Zoek met de linkerduim een vlakke plek, dan zakt het schip vanzelf.'); return null; }
    if (boog > 2500) { const t = T.plek.d.clone().addScaledVector(cd, -cd.dot(T.plek.d)).normalize(), wil = Math.max(T.plek.h, 0) + Math.max(1600, boog * .22); dir = t.multiplyScalar(boog).addScaledVector(cd, wil - h).normalize(); af = Math.max(boog, 1500); } else { p.addScaledVector(T.plek.d, 420); dir = p.sub(G.p); af = dir.length(); dir.normalize(); } stop = 0;
  } else {
    dir = p.clone().sub(G.p).normalize(); stop = T.station ? 1500 : T.wrak ? 900 : T.plek ? 0 : T.R * (T.gas ? 1.9 : 1.75); if (T.plek) af = p.distanceTo(G.p);
    if (af < stop * 1.06 + 60) { G.auto = false; G.gas = 0; bes(T.station ? `${T.naam} ligt voor ons. U kunt aanmeren.` : T.wrak ? 'Signaal bereikt. Scan het wrak.' : `In een baan bij ${T.naam}. Kies Landingsplek of duik zelf naar beneden.`); return null; }
    // niet dwars door werelden of de ster
    let erg = null; for (const l of [{ pos: V(), R: G.S.zonR * 1.5 }, ...G.S.lichamen]) { const isDoel = l === T; const r = l.R * (isDoel ? 0 : 1.35), c = l.pos.clone().sub(G.p), k = c.dot(dir); if (isDoel || k < 0 || k > af + (l === b ? -l.R : 0)) continue; const na = dir.clone().multiplyScalar(k).sub(c), d = na.length(); if (d < r && c.length() > l.R && (!erg || k < erg.k)) erg = { k, l, na, r }; }
    if (erg && !(erg.l === b && erg.k > af - b.R)) dir = erg.l.pos.clone().addScaledVector(erg.na.lengthSq() < 1 ? V(0, 1, 0) : erg.na.normalize(), erg.r * 1.25).sub(G.p).normalize();
  }
  const h = draaiNaar(dir, dt, .95, G.near && G.alt < G.near.R * .4 ? G.up : null); G.gas = meng(G.gas, h < .5 ? 1 : .12, 1 - Math.exp(-dt * 2)); return Math.max(40, (af - stop) * .55 + 25);
}

// ---------- vliegen ----------
const dalen = { v: V() };
function meetHoogte() { // kleinste afstand tot iets vasts; bepaalt ook de topsnelheid
  let m = Math.max(1e3, G.p.length() - G.S.zonR * 1.2), n = null, nd = 1e99; for (const b of G.S.lichamen) { const d = G.p.distanceTo(b.pos) - b.R; m = Math.min(m, d); if (!b.gas && d < b.R * 14 && d / b.R < nd) { nd = d / b.R; n = b; } }
  if (n !== G.near) { G.near = n; nabij.zet(n); strooi.zet(n, O); } if (n) { G.up.copy(G.p).sub(n.pos); const D = G.up.length(); G.up.divideScalar(D); G.grondH = D - n.R < 6e4 ? nabij.hoogte(G.up) : 0; G.alt = D - n.R - G.grondH - OOG; m = Math.min(m, G.alt); } else { G.alt = m; G.grondH = 0; } for (const s of G.S.stations) m = Math.min(m, Math.max(0, G.p.distanceTo(s.pos) - 700)); G.vrij = Math.max(0, m);
}
function vliegStap(dt) {
  const hulp = O.zet.hulp, n = G.near; let grens = null; if (G.auto) grens = autoStap(dt); if (G.modus !== 'vlucht') return;
  let vmax = (130 + G.vrij * .35) * U('motor') * (G.boost ? 2.6 : 1); vmax = Math.min(vmax, 6e7); if (G.boost && G.vrij < 3000) vmax = Math.min(vmax, 700); if (grens !== null) vmax = Math.min(vmax, grens);
  const laag = n && G.alt < n.R * .25; if (!G.auto) { const yaw = -G.sx * .72, pit = G.sy * .8 * (O.zet.omhoog ? -1 : 1); G.ry = meng(G.ry || 0, yaw, 1 - Math.exp(-dt * 5)); G.rx = meng(G.rx || 0, pit, 1 - Math.exp(-dt * 5)); G.rz = meng(G.rz || 0, G.rolk * 1.2, 1 - Math.exp(-dt * 5));
    if (laag && hulp) { G.q.premultiply(Q().setFromAxisAngle(G.up, G.ry * dt)); G.q.multiply(Q().setFromAxisAngle(V(1, 0, 0), G.rx * dt)); } else G.q.multiply(Q().setFromEuler(new THREE.Euler(G.rx * dt, G.ry * dt, G.rz * dt)));
    if (laag && hulp) { const f = V(0, 0, -1).applyQuaternion(G.q); if (Math.abs(f.dot(G.up)) < .94) { const m = new THREE.Matrix4().lookAt(V(), f, G.up); G.q.slerp(Q().setFromRotationMatrix(m), 1 - Math.exp(-dt * 1.6)); } } }
  G.q.normalize(); const f = V(0, 0, -1).applyQuaternion(G.q), vo = G.v.clone();
  if (hulp || G.auto) { G.v.lerp(f.multiplyScalar(G.gas * vmax), 1 - Math.exp(-dt * 2.4)); } else { G.v.addScaledVector(f, G.gas * vmax * .5 * dt); if (n && G.alt < 1e5) G.v.addScaledVector(G.up, -n.g * dt); const s = G.v.length(); if (s > vmax * 1.3) G.v.multiplyScalar(meng(1, vmax * 1.3 / s, 1 - Math.exp(-dt * 1.5))); if (n && n.lucht && G.alt < 3e4) G.v.multiplyScalar(Math.exp(-dt * .05 * Math.exp(-G.alt / 6000))); }
  G.p.addScaledVector(G.v, dt); O.stats.km += G.v.length() * dt / 1000; botsing(dt); G.dv = G.v.clone().sub(vo).divideScalar(Math.max(dt, .001)); schep(dt);
}
function botsing(dt) {
  const n = G.near; if (n) { G.up.copy(G.p).sub(n.pos).normalize(); const g = nabij.hoogte(G.up), h = G.p.distanceTo(n.pos) - n.R - g - OOG; G.alt = h; const vr = G.v.dot(G.up);
    if (O.zet.hulp && G.modus === 'vlucht' && h < 45) { if (vr < 0) G.v.addScaledVector(G.up, -vr); G.p.addScaledVector(G.up, Math.min(45 - h, (45 - h) * dt * 4 + (h < 8 ? 8 - h : 0))); if (h < 30 && !G.grondw) { G.grondw = 1; bes('Vlak boven de grond. Kies Landen als u wilt neerzetten.'); } } else if (h > 200) G.grondw = 0;
    if (!O.zet.hulp && h < 0) { G.p.addScaledVector(G.up, -h); if (vr < -12 || G.v.length() > 60) schade(klem(G.v.length() / 320, .08, .6)); G.v.multiplyScalar(.3); if (vr < -3) G.v.addScaledVector(G.up, Math.abs(vr) * .25 + 4); if (G.modus === 'vlucht' && G.v.length() < 4 && !G.gas && O.romp > 0 && helling(nabij.terrein, n, G.up, 8) < .42 && !(nabij.terrein.vloei && g <= .5)) geland(); } }
  for (const b of G.S.lichamen) if (b.gas) { const c = G.p.clone().sub(b.pos), d = c.length(), m = b.R * 1.06; if (d < m) { G.p.addScaledVector(c.divideScalar(d), m - d); G.schud = Math.max(G.schud, .35); } }
  const z = G.p.length(), zm = G.S.zonR * (G.S.ster.k === 'Z' ? 3.4 : 1.22); if (z < zm) { G.p.multiplyScalar(zm / z); G.heet = 1; if (!G.hw) { G.hw = 1; bes('Dichterbij kan niet. De romp zou smelten.'); } } else if (z > zm * 1.6) G.hw = 0;
  for (const s of G.S.stations) { const c = G.p.clone().sub(s.pos), d = c.length(); if (d < 620) G.p.addScaledVector(c.divideScalar(d), 620 - d); }
}
function schade(x) { O.romp -= x / U('romp'); G.schud = 1.6; geluid.speel('plof'); if (navigator.vibrate) navigator.vibrate(120); if (O.romp <= 0) redding(); else bes(`Klap! Romp op ${Math.round(O.romp * 100)} procent.`); }
function redding() { G.ui.zwart(() => { O.romp = .5; O.cr = Math.round(O.cr * .85); O.lading = {}; const id = O.laatst || G.W.s0.id; zetStelsel(id); const st = G.S.stations[0]; meerAan(st, true); G.zeg('Bes', 'Een bergingsschip heeft ons opgepikt. De lading is weg en de rekening was 15 procent van uw geld.', true); }); }
function schep(dt) {
  let s = 0; const z = G.p.length() / G.S.zonR; if (G.S.ster.k === 'Z' ? z < 11 : z < 2.7) s = G.S.ster.k === 'Z' ? 5 : 7 * (2.9 - z); for (const b of G.S.lichamen) if (b.gas && G.p.distanceTo(b.pos) < b.R * 1.25) s = 6; const m = G.tankMax(); G.schept = s > 0 && O.tank < m; if (G.schept) { O.tank = Math.min(m, O.tank + s * dt); if (!G.sw) { G.sw = 1; bes('Brandstofschep open. De tank loopt vol.'); } } else if (!s) G.sw = 0;
}

// ---------- landen ----------
function startLanden() { if (!G.near) return; G.modus = 'landing'; G.auto = false; G.landGas = .15; G.boost = false; const f = G.v.length(); if (f > 260) G.v.multiplyScalar(260 / f); }
G.landen = () => { if (G.near && !G.near.gas && G.alt < 6000) { startLanden(); bes('Landingsstand. Links verplaatst u het schip, rechts regelt u dalen en stijgen.'); } };
function landStap(dt) {
  const n = G.near; if (!n) { G.modus = 'vlucht'; return; } const vo = G.v.clone(), f = V(0, 0, -1).applyQuaternion(G.q); f.addScaledVector(G.up, -f.dot(G.up)); if (f.lengthSq() < .001) f.set(1, 0, 0).addScaledVector(G.up, -G.up.x); f.normalize(); const zij = V().crossVectors(f, G.up);
  const lv = V(0, 0, 0).copy(G.v), kx = klem(lv.dot(zij) * -.004, -.12, .12), kz = klem(lv.dot(f) * -.004, -.12, .12); const m = new THREE.Matrix4().lookAt(V(), f.clone().addScaledVector(G.up, kz - G.sy * .05), G.up.clone().addScaledVector(zij, -kx + G.sx * .08)); G.q.slerp(Q().setFromRotationMatrix(m), 1 - Math.exp(-dt * 2.6)); G.q.premultiply(Q().setFromAxisAngle(G.up, -G.rolk * dt * .8));
  const h = Math.max(G.alt, 0), g = G.landGas; const hv = klem(h * .3 + 7, 7, 160);
  if (O.zet.hulp) { let vz = g < .38 ? -klem(h * .42 + .9, 1.2, 190) * (1 - g / .38 * .75) : g > .62 ? klem(h * .3 + 8, 8, 160) * (g - .62) / .38 : 0; G.v.lerp(f.multiplyScalar(G.sy * hv).addScaledVector(zij, G.sx * hv).addScaledVector(G.up, vz), 1 - Math.exp(-dt * 2.6)); }
  else { G.v.addScaledVector(G.up, (g * 2.4 - 1) * n.g * dt).addScaledVector(f, G.sy * 9 * dt).addScaledVector(zij, G.sx * 9 * dt); }
  G.p.addScaledVector(G.v, dt); G.up.copy(G.p).sub(n.pos).normalize(); const gr = nabij.hoogte(G.up); G.alt = G.p.distanceTo(n.pos) - n.R - gr - OOG; G.dv = G.v.clone().sub(vo).divideScalar(Math.max(dt, .001)); G.steil = helling(nabij.terrein, n, G.up, 8); G.nat = nabij.terrein.vloei && gr <= .5; const slecht = G.steil > .42 || G.nat;
  if (slecht && O.zet.hulp && G.alt < 9) { const vr = G.v.dot(G.up); if (vr < 0) G.v.addScaledVector(G.up, -vr); G.p.addScaledVector(G.up, Math.min(9 - G.alt, dt * 6)); if (!G.lw) { G.lw = 1; geluid.speel('fout'); bes(G.nat ? (n.soort === 'lava' ? 'Dat is lava! Schuif op naar vaste grond.' : 'Hieronder is water. Schuif op naar land.') : 'Te steil hier. Schuif een stukje op.'); } } else if (!slecht) G.lw = 0;
  if (G.alt <= .05) { const vr = -G.v.dot(G.up), s = G.v.length(); if (slecht) { G.p.addScaledVector(G.up, 1 - G.alt); schade(.15); G.v.copy(G.up).multiplyScalar(9); return; } if (!O.zet.hulp && vr > 7) { schade(klem((vr - 6) / 30, .05, .7)); if (vr > 16) { G.v.copy(G.up).multiplyScalar(5); return; } } geland(); }
  if (G.alt > 9000) G.modus = 'vlucht';
}
function zetNeer() { const n = G.near, a = V().crossVectors(G.up, V(0, 0, -1).applyQuaternion(G.q)).normalize(), f = V().crossVectors(a, G.up), e = 6 / n.R, hh = (x, y) => { const d = G.up.clone().addScaledVector(a, x).addScaledVector(f, y).normalize(); return nabij.hoogte(d); }; const nx = (hh(e, 0) - hh(-e, 0)) / 12, ny = (hh(0, e) - hh(0, -e)) / 12; G.grondN = G.up.clone().addScaledVector(a, -nx).addScaledVector(f, -ny).normalize(); G.p.copy(n.pos).addScaledVector(G.up, n.R + nabij.hoogte(G.up)).addScaledVector(G.grondN, OOG); const fw = f.addScaledVector(G.grondN, -f.dot(G.grondN)); G.q.setFromRotationMatrix(new THREE.Matrix4().lookAt(V(), fw, G.grondN)); }
function geland() {
  G.modus = 'geland'; G.v.set(0, 0, 0); G.gas = 0; if (G.doel?.plek?.tijdelijk) G.doel = null; zetNeer(); G.schud = .9; geluid.speel('landen'); if (navigator.vibrate) navigator.vibrate(60); O.stats.landingen++; const n = G.near; if (!O.geland[n.id]) { O.geland[n.id] = 1; const w = 250 + (WAARDE[n.soort] * .3 | 0); O.data += w; bes(`Eerste landing op ${n.naam}. Data ${w} cr. De rover staat klaar.`); } else bes(`Geland op ${n.naam}.`); bewaar();
}
G.opstijgen = () => { G.modus = 'vlucht'; G.opst = 2.6; G.gas = 0; geluid.speel('laden'); G.doel?.plek?.tijdelijk && zetDoel(null); };

// ---------- rover ----------
G.uitrijden = () => { const n = G.near, zij = V(1, 0, 0).applyQuaternion(G.q), f = V(0, 0, -1).applyQuaternion(G.q), p = G.p.clone().sub(n.pos).addScaledVector(zij, 11).addScaledVector(f, 7); const u = p.clone().normalize(); G.rover = { p: u.multiplyScalar(n.R + nabij.hoogte(u) + .1), v: V(), f: f.clone(), n: G.grondN.clone(), stuur: 0, stuw: 0, k: V(), ing: false }; const r = G.rover; r.k.copy(r.p).addScaledVector(r.f, -9).addScaledVector(r.n, 4); G.modus = 'rover'; G.kijkX = G.kijkY = 0; bes(isTik ? 'Linkerduim: gas en sturen. De stuwer springt over kloven.' : 'W, A, S en D om te rijden, spatie voor de stuwer.'); if (G.stapNu()?.k === 'plek' && !G.doel) G.kiesStapDoel(); };
G.instappen = () => { G.modus = 'geland'; G.rover = null; G.kijkX = G.kijkY = 0; mRover.visible = false; geluid.speel('tik'); };
G.roepSchip = () => { const r = G.rover, n = G.near; G.ui.zwart(() => { const d = r.p.clone().addScaledVector(r.f, 34).normalize(), q = [d]; for (let i = 0; i < 24; i++) { const a = i * 2.4, m = (30 + i * 7) / n.R, z = V().crossVectors(d, r.f); q.push(d.clone().addScaledVector(r.f, Math.cos(a) * m).addScaledVector(z, Math.sin(a) * m).normalize()); } let best = q[0], bs = 9; for (const w of q) { const h = nabij.hoogte(w), s = helling(nabij.terrein, n, w, 8) + (nabij.terrein.vloei && h <= .5 ? 5 : 0) + (w.distanceTo(r.p.clone().normalize()) * n.R < 18 ? 3 : 0); if (s < bs) { bs = s; best = w; } } G.p.copy(n.pos).addScaledVector(best, n.R); G.up.copy(best); zetNeer(); geluid.speel('landen'); }); };
const HW = [[-1.02, -1.15], [1.02, -1.15], [-1.02, 1.15], [1.02, 1.15]];
function roverStap(dt) {
  const r = G.rover, n = G.near, lv = O.upg.rover, vmax = U('rover'), up = r.p.clone().normalize(); r.f.addScaledVector(up, -r.f.dot(up)).normalize(); const zij = V().crossVectors(r.f, up), op = r.op;
  r.stuur = meng(r.stuur, G.sx, 1 - Math.exp(-dt * 6)); const vv = r.v.dot(r.f); if (op) r.f.applyAxisAngle(up, -r.stuur * dt * klem(vv / 5, -1, 1) * (1.75 - .85 * klem(Math.abs(vv) / 40, 0, 1))); else r.f.applyAxisAngle(up, -r.stuur * dt * .5);
  const ns = 4; for (let s = 0; s < ns; s++) { const h = dt / ns, d = r.p.clone().normalize(), hs = HW.map(([x, z]) => { const q = r.p.clone().addScaledVector(zij, x).addScaledVector(r.f, -z).normalize(); return nabij.hoogte(q); }), gem = Math.max((hs[0] + hs[1] + hs[2] + hs[3]) / 4, nabij.hoogte(d) - .12); const nx = (hs[1] + hs[3] - hs[0] - hs[2]) / 4.08, ny = (hs[0] + hs[1] - hs[2] - hs[3]) / 4.6, N = d.clone().addScaledVector(zij, -nx).addScaledVector(r.f, -ny).normalize(); const H0 = r.p.length() - n.R - gem; r.v.addScaledVector(d, -n.g * h); r.nat = nabij.terrein.vloei && gem <= .4;
    if (G.stuw && r.stuw < 1) { r.v.addScaledVector(d, (n.g + 7 + lv * 2) * h).addScaledVector(r.f, 4 * h); r.stuw += h / (1.1 + lv * .35); } else if (H0 < .2) r.stuw = Math.max(0, r.stuw - h / 2.5);
    if (H0 <= .06) { const vn = r.v.dot(N); if (vn < 0) { if (vn < -9 && !r.op) { G.schud = .6; geluid.speel('plof'); } r.v.addScaledVector(N, -vn * (r.op ? 1 : 1.12)); } r.p.addScaledVector(d, -H0); r.op = true; const F = r.f.clone().addScaledVector(N, -r.f.dot(N)).normalize(), Z = V().crossVectors(F, N), doel = G.sy * vmax * (G.sy < 0 ? .4 : 1) * (r.nat ? .15 : 1), v0 = r.v.dot(F), rem = Math.abs(G.sy) < .08 ? 9 : 12 + lv * 3; r.v.addScaledVector(F, klem(doel - v0, -rem * h, rem * h)); r.v.addScaledVector(Z, -r.v.dot(Z) * (1 - Math.exp(-h * (5 + lv * 1.5)))); r.n.lerp(N, 1 - Math.exp(-h * 14)).normalize(); } else if (H0 > .3) { r.op = false; r.n.lerp(d, 1 - Math.exp(-h * .8)).normalize(); }
    r.p.addScaledVector(r.v, h); const q = r.p.length() - n.R, g2 = nabij.hoogte(r.p.clone().normalize()); if (q < g2 - .3) r.p.multiplyScalar((n.R + g2) / (n.R + q)); }
  if (r.nat && !r.nw) { r.nw = 1; if (n.soort === 'lava') { bes('Lava! Terug, terug!'); O.romp = Math.max(.1, O.romp - .05); } else bes('Te diep. De rover kan niet zwemmen.'); } if (r.nat) { r.v.multiplyScalar(Math.exp(-dt * 3)); } else r.nw = 0;
  O.stats.km += r.v.length() * dt / 1000; const opg = strooi.pak(r.p, 4.6); if (opg) { const vol = G.inRuim() >= U('ruim'); if (vol) { if (!G.vw) { G.vw = 1; bes('Het laadruim is vol. Verkoop eerst iets.'); geluid.speel('fout'); } } else { const a = lv > 2 ? 2 : 1, kr = Math.min(a, U('ruim') - G.inRuim()); O.lading[opg.g] = (O.lading[opg.g] || 0) + kr; O.geplukt[opg.k] = 1; strooi.weg(opg); geluid.speel('pak'); G.zeg('Rover', `${kr > 1 ? kr + ' keer ' : ''}${GOED[opg.g].n} aan boord.`); G.ui.ververs(); G.vw = 0; const s = G.stapNu(); if (s?.k === 'lever' && s.g === opg.g && O.lading[s.g] === s.n) { bes(`Genoeg kristallen. Terug naar ${G.W.s1.station}.`); G.kiesStapDoel(); } } }
}
const dichtbij = () => { if (!G.rover) return null; const w = G.near.pos.clone().add(G.rover.p); for (const d of dingen) if (d.verhaal === O.stap && d.s.k === 'plek' && d.p.distanceTo(w) < 14) return d; return null; };
G.pakPlek = () => { const d = dichtbij(); if (d) { G.gebeur('plek', d); } };
G.bijSchip = () => G.rover && G.p.clone().sub(G.near.pos).distanceTo(G.rover.p) < 22;
G.afSchip = () => G.p.clone().sub(G.near.pos).distanceTo(G.rover.p);

// ---------- haven ----------
function meerAan(st, stil) { G.st = st; G.modus = 'gedokt'; G.v.set(0, 0, 0); G.gas = 0; G.auto = false; G.p.copy(st.pos).addScaledVector(V(0, 0, 1).applyQuaternion(dingen.find(d => d.st === st).m.quaternion), 900); draaiVast(st.pos); O.laatst = O.ster; O.beurt[st.id] = (O.beurt[st.id] || 0) + 1; let u = 0;
  for (const o of O.opdr.filter(o => (o.k === 'bezorg' && o.st === st.id) || (o.k === 'lever' && o.st === st.id && (O.lading[o.g] || 0) >= o.n))) { u += o.cr; if (o.k === 'lever') O.lading[o.g] -= o.n; O.vracht = O.vracht.filter(v => v.id !== o.id); O.opdr = O.opdr.filter(q => q !== o); G.zeg(st.naam, `Opdracht klaar: ${o.t}. ${o.cr} cr.`); } if (u) { O.cr += u; geluid.speel('geld'); }
  if (!G.gebeur('dok', st)) G.ui.open('haven'); bewaar(); }
const draaiVast = p => G.q.setFromRotationMatrix(new THREE.Matrix4().lookAt(G.p, p, V(0, 1, 0)));
G.aanmeren = () => { const s = havenDichtbij(); if (s) { geluid.speel('laden'); G.ui.zwart(() => { geluid.speel('landen'); meerAan(s); }); } };
G.afmeren = () => { G.ui.sluit(); G.modus = 'vlucht'; G.st = null; G.gas = .3; const p = G.p.clone().sub(G.S.stations[0].pos).normalize(); G.p.addScaledVector(p, 500); draaiVast(G.p.clone().add(p)); G.kiesStapDoel(); bewaar(); };
const havenDichtbij = () => G.S && G.S.stations.find(s => G.p.distanceTo(s.pos) < 6000);

// ---------- bewaren ----------
function bewaar() { if (G.modus === 'titel' || G.modus === 'sprong') return; try { O.plaats = { p: G.p.toArray(), q: G.q.toArray(), m: G.modus === 'rover' || G.modus === 'geland' ? 'geland' : G.modus === 'gedokt' ? 'gedokt' : 'vlucht' }; localStorage.setItem(SLEUTEL, JSON.stringify(O)); } catch { /* privémodus: dan niet bewaren */ } } G.bewaar = bewaar;
const oud = () => { try { return JSON.parse(localStorage.getItem(SLEUTEL)); } catch { return null; } };
function begin(verder) {
  const b = verder && oud(), basis = G.nieuw(); if (b) { O = G.O = { ...basis, ...b, upg: { ...basis.upg, ...b.upg }, zet: { ...basis.zet, ...b.zet }, stats: { ...basis.stats, ...b.stats } }; } else { O = G.O = basis; }
  G.route = null; for (const k in plekken) delete plekken[k]; zetStelsel(O.ster); geluid.zet(O.zet.geluid); maat(); G.v.set(0, 0, 0); G.gas = 0; $('#titel').hidden = true; $('#stuur').hidden = false;
  if (b && b.plaats) { G.p.fromArray(b.plaats.p); G.q.fromArray(b.plaats.q); G.modus = 'vlucht'; meetHoogte(); if (b.plaats.m === 'geland' && G.near) { G.modus = 'geland'; zetNeer(); } else if (b.plaats.m === 'gedokt' && G.S.stations[0]) { G.modus = 'gedokt'; G.st = G.S.stations[0]; G.ui.open('haven'); } G.kiesStapDoel(); }
  else { startPlek(); G.modus = 'vlucht'; G.gas = .12; G.kiesStapDoel(); G.ui.gesprek(STAPPEN[0].begin, 0, null, () => { G.ui.uitleg(); bewaar(); }); }
}
function startPlek() { const b = lichaam(G.W.p0), zon = b.pos.clone().negate().normalize(), zij = V().crossVectors(zon, V(0, 1, 0)).normalize(); G.p.copy(b.pos).addScaledVector(zij, b.R * 2.5).addScaledVector(zon, b.R * 1.15).addScaledVector(V(0, 1, 0), b.R * .7); G.q.setFromRotationMatrix(new THREE.Matrix4().lookAt(G.p, b.pos.clone().addScaledVector(zij, b.R * .4).addScaledVector(V(0, 1, 0), b.R * .75), V(.12, 1, 0))); }

// ---------- besturing ----------
const T = { stok: null, kijk: null, gas: null }, toets = {}, stokEl = $('#stok'), stokI = $('#stok i'), gasEl = $('#gas');
const veeg = $('#vlak'); veeg.addEventListener('pointerdown', e => { geluid.start(); try { veeg.setPointerCapture(e.pointerId); } catch { /* synthetische aanraking */ } const links = e.clientX < B * .4 && e.clientY > H * .28 && G.modus !== 'geland'; if (links && !T.stok) { T.stok = { id: e.pointerId, x: klem(e.clientX, 74, B * .4), y: Math.min(e.clientY, H - 64), x0: e.clientX, y0: e.clientY, t: performance.now() }; stokEl.style.cssText = `left:${T.stok.x - 59}px;top:${T.stok.y - 59}px;bottom:auto;opacity:1`; } else if (!T.kijk) T.kijk = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() }; });
addEventListener('pointermove', e => { if (T.stok?.id === e.pointerId) { let x = (e.clientX - T.stok.x) / 52, y = (e.clientY - T.stok.y) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } if (Math.hypot(e.clientX - T.stok.x0, e.clientY - T.stok.y0) > 7) T.stok.los = 1; stokI.style.transform = `translate(${x * 42}px,${y * 42}px)`; const c = v => Math.sign(v) * Math.pow(Math.max(0, Math.abs(v) - .07) / .93, 1.5); G.sx = c(x); G.sy = -c(y); if (l > .3 && G.auto) { G.auto = false; bes('U hebt het stuur.'); } } else if (T.kijk?.id === e.pointerId) { G.kijkX = klem(G.kijkX - (e.clientX - T.kijk.x) * .0052, -2.1, 2.1); G.kijkY = klem(G.kijkY - (e.clientY - T.kijk.y) * .0045, -.85, 1.05); T.kijk.x = e.clientX; T.kijk.y = e.clientY; G.kijkT = G.t; } });
const los = e => { for (const k of ['stok', 'kijk']) if (T[k]?.id === e.pointerId) { const d = T[k]; T[k] = null; if (k === 'stok') { G.sx = G.sy = 0; stokI.style.transform = ''; stokEl.style.cssText = ''; } if (performance.now() - d.t < 350 && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 12) tikOp(e.clientX, e.clientY); } if (T.gas === e.pointerId) T.gas = null; }; addEventListener('pointerup', los); addEventListener('pointercancel', los);
const gasZet = e => { const r = gasEl.getBoundingClientRect(), v = klem(1 - (e.clientY - r.top - 12) / (r.height - 24), 0, 1); if (G.modus === 'landing') G.landGas = v; else { G.gas = v < .04 ? 0 : v; if (G.auto) { G.auto = false; bes('U hebt het stuur.'); } } }; gasEl.addEventListener('pointerdown', e => { geluid.start(); T.gas = e.pointerId; try { gasEl.setPointerCapture(e.pointerId); } catch { /* idem */ } gasZet(e); }); gasEl.addEventListener('pointermove', e => { if (T.gas === e.pointerId) gasZet(e); });
function tikOp(x, y) { if (G.modus === 'rover' || !G.merk) return; let b = null, bd = 46; for (const m of G.merk) { const d = Math.hypot(m.x - x, m.y - y); if (d < bd) { bd = d; b = m.o; } } if (b) zetDoel(b); }
addEventListener('keydown', e => { if (e.repeat) { if (e.key === ' ') e.preventDefault(); return; } const k = e.key.toLowerCase(); toets[k] = 1; if (G.modus === 'titel') return; if (k === ' ') e.preventDefault(); if (k === 'escape') { if (G.ui.isOpen()) G.modus !== 'gedokt' && G.ui.sluit(); else G.ui.open('menu'); return; } if (G.ui.isOpen()) return; const n = { m: () => G.ui.open('kaart'), t: () => G.doel && G.modus === 'vlucht' && G.automaat(), l: () => G.modus === 'landing' ? (G.modus = 'vlucht') : G.landen(), f: () => G.scanNu(), enter: () => { const k = G.ui.eerste(); k && k(); } }[k]; n && n(); });
addEventListener('keyup', e => { toets[e.key.toLowerCase()] = 0; }); addEventListener('blur', () => { for (const k in toets) toets[k] = 0; });
G.automaat = () => { if (!G.doel) return; G.auto = !G.auto; geluid.speel('tik'); if (G.auto) { G.modus = 'vlucht'; bes(`Automatisch naar ${G.doel.naam}.`); } };
G.scanNu = () => { if (G.scan) return; if (G.modus === 'rover') { const p = strooi.plant(G.rover.p, 16); if (p && !O.flora[p.id]) { G.scan = { d: { ...p, plant: true }, t: 0 }; geluid.speel('scan'); } return; } const d = scanDoel(); if (kanScan(d)) { G.scan = { d, t: 0 }; geluid.speel('scan'); } };
G.kiesPlek = () => { const n = G.near; if (!n) return; const z = n.pos.clone().negate().normalize(), dir = G.up.clone().addScaledVector(z, .55).normalize(), q = vindPlek(n, dir, .3, (G.t * 1000) | 0, .25); if (!q) { bes('Geen vlak stuk land gevonden aan deze kant.'); return; } zetDoel({ naam: 'Landingsplek', soort: 'Vlak terrein op ' + n.naam, p: n.pos.clone().addScaledVector(q.d, n.R + q.h), plek: { b: n, d: q.d, h: q.h, tijdelijk: true }, R: 1 }); G.automaat(); };
function toetsen(dt) { const k = (a, b) => (toets[a] ? 1 : 0) - (toets[b] ? 1 : 0); let x = k('d', 'a') + k('arrowright', 'arrowleft'), y = k('w', 's') + k('arrowup', 'arrowdown'), gp = null; try { gp = navigator.getGamepads && [...navigator.getGamepads()].find(g => g && g.connected); } catch { /* niet toegestaan */ } let gz = k('shift', 'control');
  if (gp) { const d = v => Math.abs(v) < .14 ? 0 : v; x += d(gp.axes[0] || 0); y -= d(gp.axes[1] || 0); gz += (gp.buttons[7]?.value || 0) - (gp.buttons[6]?.value || 0); if (Math.abs(gp.axes[2] || 0) > .2) { G.kijkX = -gp.axes[2] * 1.8; G.kijkT = G.t; } } G.tk ??= { x: 0, y: 0 }; if (x || y || G.tk.x || G.tk.y) { G.tk.x = meng(G.tk.x, klem(x, -1, 1), 1 - Math.exp(-dt * 7)); G.tk.y = meng(G.tk.y, klem(y, -1, 1), 1 - Math.exp(-dt * 7)); if (Math.abs(G.tk.x) + Math.abs(G.tk.y) < .01) G.tk.x = G.tk.y = 0; if (!T.stok) { G.sx = G.tk.x; G.sy = G.tk.y; } if ((x || y) && G.auto) { G.auto = false; bes('U hebt het stuur.'); } }
  if (gz) { if (G.modus === 'landing') G.landGas = klem(G.landGas + gz * dt * .8, 0, 1); else G.gas = klem(G.gas + gz * dt * .6, 0, 1); } G.rolk = k('q', 'e'); G.boost = !!(toets[' '] || G.boostKnop || gp?.buttons[0]?.pressed) && G.modus === 'vlucht'; G.stuw = !!(toets[' '] || G.boostKnop || gp?.buttons[0]?.pressed); }

// ---------- licht ----------
const zk = V(1, 1, 1), zdir = V(1, 0, 0); let zicht = 1;
function chap(X, h, c) { const s = Math.sqrt(X + h); if (c >= 0) return s / (s * c + 1) * Math.exp(-h); const x0 = Math.sqrt(Math.max(1 - c * c, 0)) * (X + h), c0 = Math.sqrt(x0); return Math.min(2 * c0 * Math.exp(Math.min(X - x0, 30)) - s / (1 - s * c) * Math.exp(-h), 400); }
function licht(kp) {
  zdir.copy(kp).negate().normalize(); const k = G.S.licht; zk.set(meng(1, k.x, .45), meng(1, k.y, .45), meng(1, k.z, .45)); let z = 1; const n = G.near; G.lk = [1, 1, 1];
  for (const b of G.S.lichamen) { const c = b.pos.clone().sub(kp), l = c.dot(zdir); if (l < 0) continue; const d = c.addScaledVector(zdir, -l).length(); if (d < b.R * 1.03) z = Math.min(z, glad(.985, 1.02, d / b.R)); }
  if (n && n.lucht) { const c = kp.clone().sub(n.pos), D = c.length(), mu = c.dot(zdir) / D, L = n.lucht, od = Math.max(0, chap(1 / L.H, Math.max(D / n.R - 1, 0) / L.H, mu)) * L.H; G.lk = L.beta.map(b => Math.exp(-(b + L.mie) * od)); }
  if (G.S.ster.k === 'Z') z *= .12; zicht = z; return z;
}

// ---------- scherm in het zicht ----------
const inv = Q(), pj = V(); function proj(p) { pj.copy(p).sub(G.kp).applyQuaternion(inv); const f = Math.tan(cam.fov * Math.PI / 360), z = -pj.z; return { x: B / 2 + pj.x / Math.abs(z) / (f * cam.aspect) * B / 2, y: H / 2 - pj.y / Math.abs(z) / f * H / 2, v: z > 0, r: H / 2 / f / Math.abs(z), lx: pj.x, ly: pj.y }; }
export const maatT = m => { m = Math.abs(m); const f = (v, d) => v.toFixed(d).replace('.', ','); return m < 1000 ? [f(m, 0), 'm'] : m < 1e6 ? [f(m / 1e3, m < 1e4 ? 1 : 0), 'km'] : m < 1e9 ? [f(m / 1e6, m < 1e7 ? 1 : 0), 'duizend km'] : [f(m / 1e9, 1), 'miljoen km']; };
const snelT = v => { const f = (x, d) => x.toFixed(d).replace('.', ','); return v < 1000 ? [f(v, 0), 'm/s'] : v < 3e6 ? [f(v / 1e3, v < 1e4 ? 1 : 0), 'km/s'] : [f(v / 2.998e6, 1), '% licht']; };
function tekenHud() {
  const c = hx, M = '#8ff5d2', K = '#ff7a5a', Z = '#ffb95e'; c.clearRect(0, 0, B, H); G.merk = []; if (!G.S || G.modus === 'titel' || G.modus === 'gedokt' || G.modus === 'sprong' && G.sprong.t > 3) return; const tk = (s, x, y, k, a = 'center', m = 15) => { c.font = `600 ${m}px "Saira Condensed",sans-serif`; c.textAlign = a; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.55)'; c.strokeText(s, x, y); c.fillStyle = k; c.fillText(s, x, y); };
  const ruimte = G.modus === 'vlucht' || G.modus === 'landing' || G.modus === 'geland' || G.modus === 'sprong', cx = B / 2; let cy = H * .42; 
  if (ruimte && G.modus !== 'geland') for (const o of G.S.alles) { if (o === G.doel || (G.near && G.alt < 4000 && !o.station)) continue; if (o.ouder && G.p.distanceTo(o.pos) > 2.2e7) continue; const s = proj(o.pos); if (!s.v || s.x < 0 || s.x > B || s.y < 0 || s.y > H * .74) continue; const r = klem(o.R * s.r, 5, 400); if (r > H * .28) continue; G.merk.push({ x: s.x, y: s.y, o }); c.globalAlpha = .75; c.strokeStyle = o.station ? Z : M; c.lineWidth = 1.2; const q = r + 5; c.beginPath(); if (o.station) { c.rect(s.x - q, s.y - q, 2 * q, 2 * q); } else for (const h of [.25, .75, 1.25, 1.75]) { c.moveTo(s.x + Math.cos((h - .1) * Math.PI) * q, s.y + Math.sin((h - .1) * Math.PI) * q); c.arc(s.x, s.y, q, (h - .1) * Math.PI, (h + .1) * Math.PI); } c.stroke(); if (!G.merk.slice(0, -1).some(m => Math.hypot(m.x - s.x, (m.y - s.y) * 2.4) < 54)) tk(o.naam, s.x, s.y + q + 15, o.station ? Z : '#dcefe6', 'center', 14); c.globalAlpha = 1; }
  // horizon en middelpunt
  if (ruimte && G.modus !== 'geland') { const f = V(0, 0, -1).applyQuaternion(G.q), s = proj(G.kp.clone().addScaledVector(f, 1e4)); if (s.v) { cy = s.y; const x = s.x; c.strokeStyle = M; c.lineWidth = 1.6; c.beginPath(); c.moveTo(x - 20, cy); c.lineTo(x - 7, cy); c.moveTo(x + 7, cy); c.lineTo(x + 20, cy); c.moveTo(x, cy - 7); c.lineTo(x, cy - 15); c.stroke(); c.beginPath(); c.arc(x, cy, 2, 0, 7); c.fillStyle = M; c.fill();
      const sn = snelT(G.v.length()), ho = maatT(G.alt); tk(sn[0], x - 62, cy + 7, M, 'right', 23); tk(sn[1], x - 62, cy + 23, '#cfe9df', 'right', 13); if (G.near && G.alt < 3e6) { tk(ho[0], x + 62, cy + 7, M, 'left', 23); tk(ho[1] + ' hoog', x + 62, cy + 23, '#cfe9df', 'left', 13); }
      if (G.v.length() > 5) { const w = proj(G.kp.clone().addScaledVector(G.v.clone().normalize(), 1e4)); if (w.v && Math.hypot(w.x - x, w.y - cy) > 9) { c.strokeStyle = Z; c.beginPath(); c.arc(w.x, w.y, 6, 0, 7); c.moveTo(w.x - 13, w.y); c.lineTo(w.x - 6, w.y); c.moveTo(w.x + 6, w.y); c.lineTo(w.x + 13, w.y); c.moveTo(w.x, w.y - 6); c.lineTo(w.x, w.y - 11); c.stroke(); } } } }
  // doel
  const d = G.doel; if (d && G.modus !== 'geland') { const p = doelPos(d), s = proj(p), af = maatT(Math.max(0, p.distanceTo(G.kp) - (d.R > 1000 ? d.R : 0))); const in_ = s.v && s.x > 26 && s.x < B - 26 && s.y > 30 && s.y < H - 30; if (in_) { const r = klem(d.R * s.r, 9, H * .36) + 6; c.strokeStyle = d.verhaal ? K : Z; c.lineWidth = 2.2; c.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c.moveTo(s.x + a * r, s.y + b * r * .55); c.lineTo(s.x + a * r, s.y + b * r); c.lineTo(s.x + a * r * .55, s.y + b * r); } c.stroke(); tk(d.naam, s.x, s.y - r - 21, d.verhaal ? K : Z, 'center', 16); tk(af.join(' '), s.x, s.y - r - 6, '#fff', 'center', 14); G.merk.push({ x: s.x, y: s.y, o: d }); } else { const a = Math.atan2(-s.ly, s.lx), X = cx + Math.cos(a) * Math.min(B * .24, 210), Y = H * .42 + Math.sin(a) * H * .25; c.save(); c.translate(X, Y); c.rotate(a); c.fillStyle = d.verhaal ? K : Z; c.beginPath(); c.moveTo(13, 0); c.lineTo(-6, -8); c.lineTo(-6, 8); c.fill(); c.restore(); tk(d.naam, X, Y + 25, '#fff', 'center', 14); } }
  if (G.modus === 'rover') { const r = G.rover, sn = Math.round(r.v.length() * 3.6); tk(sn, B / 2, H - 38, M, 'center', 34); tk('km/u', B / 2, H - 20, '#cfe9df', 'center', 14); const s = proj(G.p), af = G.afSchip(); if (s.v && af > 25) { tk('Ekster', s.x, s.y - 26, M); tk(maatT(af).join(' '), s.x, s.y - 11, '#fff', 'center', 13); } if (r.stuw > .02) { c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(B / 2 - 50, H - 12, 100, 5); c.fillStyle = Z; c.fillRect(B / 2 - 50, H - 12, 100 * (1 - r.stuw), 5); }
    let nl = 0; for (const m of strooi.merken(r.p, 650)) { const w = proj(G.near.pos.clone().add(m.p)); if (w.v && w.x > 0 && w.x < B && w.y > 0) { c.fillStyle = GOED[m.g].k; c.save(); c.translate(w.x, w.y - 14); c.rotate(.785); c.fillRect(-4.5, -4.5, 9, 9); c.restore(); if (m.d < 170 && nl++ < 4) tk(GOED[m.g].n, w.x, w.y - 26, '#fff', 'center', 13); } } }
  if (G.modus === 'landing') { const slecht = G.steil > .42 || G.nat; tk(G.nat ? (G.near.soort === 'lava' ? 'Lava onder ons' : 'Water onder ons') : slecht ? 'Te steil om te landen' : 'Goede grond', cx, H * .42 + 74, slecht ? K : M, 'center', 18); }
  if (G.scan) { const x = cx, y = H * .42, r = 46; c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 7; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); c.strokeStyle = M; c.lineWidth = 4; c.beginPath(); c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + G.scan.t * 2 * Math.PI); c.stroke(); tk('Scannen', x, y + r + 20, M); }
  if (G.modus === 'sprong') tk('Sprong over ' + Math.ceil(3 - G.sprong.t), cx, H * .3, Z, 'center', 26);
}

// ---------- lus ----------
const kopQ = Q(), roer = new THREE.Euler(0, 0, 0, 'YXZ'); let fps = 60, fpsT = 0;
function cameraStap(dt) {
  G.kp ??= V(); if (!T.kijk && G.t - (G.kijkT || 0) > 1.4) { const k = Math.exp(-dt * 3); G.kijkX *= k; G.kijkY *= k; } G.schud *= Math.exp(-dt * 2.6); const sch = G.schud * .012, j = () => (Math.random() - .5) * sch;
  if (G.modus === 'rover') {
    const r = G.rover, n = G.near, up = r.p.clone().normalize(); if (!G.binnen) { const a = G.kijkX, f = r.f.clone().applyAxisAngle(up, a), wil = r.p.clone().addScaledVector(f, -8.4).addScaledVector(up, 3.3 + G.kijkY * -4); r.k.addScaledVector(r.v, dt); r.k.lerp(wil, 1 - Math.exp(-dt * 5)); const kd = r.k.clone().normalize(), h = nabij.hoogte(kd) + 1.1; if (r.k.length() - n.R < h) r.k.copy(kd).multiplyScalar(n.R + h); G.kp.copy(n.pos).add(r.k); G.kq ??= Q(); G.kq.setFromRotationMatrix(new THREE.Matrix4().lookAt(r.k, r.p.clone().addScaledVector(up, 1.7).addScaledVector(r.f, 2.5), up)); }
    else { const m = Q().setFromRotationMatrix(new THREE.Matrix4().lookAt(V(), r.f.clone().addScaledVector(r.n, -r.f.dot(r.n)), r.n)); G.kp.copy(n.pos).add(r.p).add(V(-.36, 1.98, .28).applyQuaternion(m)); roer.set(G.kijkY - .06, G.kijkX, 0); G.kq = m.multiply(Q().setFromEuler(roer)); } G.kq.multiply(Q().setFromEuler(new THREE.Euler(j(), j(), 0)));
  } else { const p = B / H < 1 ? .1 : -.135; roer.set(G.kijkY + p + (G.modus === 'landing' ? -.06 : 0) + j(), G.kijkX + j(), (G.modus === 'vlucht' ? -(G.ry || 0) * .07 : 0) + j()); kopQ.setFromEuler(roer); G.kp.copy(G.p); G.kq = G.q.clone().multiply(kopQ); }
  const f = (B / H < 1 ? 84 : G.modus === 'rover' ? 62 : 64) + (G.boost ? 7 : 0); cam.fov = meng(cam.fov, f, 1 - Math.exp(-dt * 5)); cam.quaternion.copy(G.kq); cam.position.set(0, 0, 0); inv.copy(G.kq).invert();
}
function stap(dt) {
  G.t += dt; if (!G.S) return; const pauze = G.ui.isOpen() || document.hidden; if (!pauze) toetsen(dt); else { G.sx = G.sy = 0; G.boost = G.stuw = false; }
  if (G.modus === 'titel') { const b = lichaam(G.W.p0); G.p.sub(b.pos).applyAxisAngle(V(0, 1, 0), dt * .006).add(b.pos); G.q.premultiply(Q().setFromAxisAngle(V(0, 1, 0), dt * .006)); meetHoogte(); }
  else if (!pauze) { if (G.modus !== 'sprong') meetHoogte(); G.dv = V(); if (G.modus === 'vlucht') { if (G.opst > 0) { G.opst -= dt; G.v.lerp(G.up.clone().multiplyScalar(26), 1 - Math.exp(-dt * 1.2)); G.p.addScaledVector(G.v, dt); G.dv = G.up.clone().multiplyScalar(4); G.schud = Math.max(G.schud, .3); if (G.opst <= 0) G.gas = .3; } else vliegStap(dt); } else if (G.modus === 'landing') landStap(dt); else if (G.modus === 'rover') roverStap(dt); else if (G.modus === 'sprong') sprongStap(dt); scanStap(dt); if (G.t - (G.bt || 0) > 20) { G.bt = G.t; bewaar(); } if (G.modus === 'rover' || G.modus === 'geland') G.opst = 0; }
  else if (G.modus === 'gedokt') { G.p.sub(G.st.pos).applyAxisAngle(V(0, 1, 0), dt * .01).add(G.st.pos); draaiVast(G.st.pos); meetHoogte(); }
  cameraStap(dt); const n = G.near, kp = G.kp;
  licht(kp); const relK = n ? kp.clone().sub(n.pos) : null; if (n) { nabij.update(relK, zdir, zk, cam, G.t); } else { nabij.lucht.visible = false; } hemel.update(kp, cam, n && nabij.klaar ? n : null, G.t, dt); if (n) for (const m of nabij.g.children) if (!nabij.klaar) m.visible = false;
  const opGrond = G.modus === 'geland' || G.modus === 'rover', buiten = G.modus === 'rover'; mSchip.visible = opGrond || G.modus === 'landing' && false; if (mSchip.visible) { const N = G.grondN || G.up; mSchip.quaternion.copy(G.q); mSchip.position.copy(G.p).sub(kp).addScaledVector(N, -OOG).add(V(0, 0, 5).applyQuaternion(G.q)); mSchip.visible = buiten; }
  mRover.visible = buiten; if (buiten) { const r = G.rover, F = r.f.clone().addScaledVector(r.n, -r.f.dot(r.n)); mRover.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(V(), F, r.n)); mRover.position.copy(n.pos).add(r.p).sub(kp); const vv = r.v.dot(r.f); mRover.wielen.forEach((w, i) => { if (i < 2) w.rotation.y = -r.stuur * .5; w.wiel.rotation.x -= vv * dt / .58; const q = r.p.clone().add(V(w.position.x, 0, w.position.z).applyQuaternion(mRover.quaternion)), d = q.clone().normalize(), g = nabij.hoogte(d) + n.R - q.length(); w.position.y = meng(w.position.y, .58 + klem(g, -.28, .3), 1 - Math.exp(-dt * 18)); }); }
  const sp = nabij.U.uSchip.value; if (buiten) { const r = mRover.position; sp.set(r.x, r.y + 0, r.z, 1.5); if (r.length() > 60) sp.w = 0; } else sp.w = 0;
  // vaste dingen
  for (const d of dingen) { const p = d.m.position.copy(d.p).sub(kp); d.m.visible = p.length() < d.ver; if (d.m.ring) d.m.ring.rotation.z = G.t * .05; }
  if (n && G.alt < 900) strooi.update(relK, nabij, dt, G.t); else strooi.verberg();
  // licht op modellen en in de cockpit
  const lk = G.lk; zonL.position.copy(zdir).multiplyScalar(100); zonL.color.setRGB(zk.x * lk[0], zk.y * lk[1], zk.z * lk[2]); zonL.intensity = 3.4 * zicht; const dag = n && n.lucht ? glad(-.2, .4, relK.dot(zdir) / relK.length()) * Math.exp(-Math.max(G.alt, 0) / (n.R * n.lucht.H * 1.4)) : 0; const Lb = n && n.lucht ? n.lucht.beta : [1, 1, 1], Lm = Math.max(...Lb); hemiL.color.setRGB(.35 + .65 * Lb[0] / Lm, .35 + .65 * Lb[1] / Lm, .35 + .65 * Lb[2] / Lm); hemiL.intensity = .14 + dag * 2.9; if (n) hemiL.position.copy(G.up);
  const nacht = n && G.alt < 1500 && (buiten || G.modus === 'landing' || G.modus === 'geland') ? 1 - glad(.02, .18, relK.dot(zdir) / relK.length() * zicht) : 0, U_ = nabij.U; const lf = V(0, -.22, -1).applyQuaternion(buiten ? mRover.quaternion : G.q).normalize(); U_.uLampD.value.copy(G.modus === 'landing' ? lf.addScaledVector(G.up, -1.6).normalize() : lf); const lp = buiten ? mRover.position.clone().addScaledVector(G.rover.n, 1.4) : V(); U_.uLamp.value.set(lp.x, lp.y, lp.z, nacht * (G.modus === 'landing' ? 9 : 3)); lampL.position.copy(lp).addScaledVector(U_.uLampD.value, 7); lampL.intensity = nacht * 26;
  let near = klem((G.modus === 'rover' ? .12 : G.alt * .15), .3, 4000), far = n ? nabij.ver(relK) : 1e6; if (G.modus === 'geland') near = .5; if (G.modus === 'rover') near = .14; for (const d of dingen) if (d.m.visible) { const q = d.m.position.length(); near = Math.min(near, Math.max(.5, (q - (d.st ? 620 : 260)) * .3)); far = Math.max(far, q + 2000); } cam.near = near; cam.far = Math.max(far * 1.05, near * 50); cam.updateProjectionMatrix();
  // zonneschittering
  const zz = G.S.ster.k !== 'Z' && zicht > .02 && (!n || relK.dot(zdir) > -.02 * relK.length() || G.alt > n.R * .05); vlam.visible = zz; if (zz) { const a = V(0, 0, -1).applyQuaternion(cam.quaternion).dot(zdir), z = (cam.near + cam.far) * .02 + cam.near * 2; vlam.position.copy(zdir).multiplyScalar(z); vlam.scale.setScalar(z * (.5 + .5 * klem(a, 0, 1))); vlam.material.color.copy(zonL.color).multiplyScalar(zicht * (.35 + .55 * Math.pow(Math.max(a, 0), 8)) / (1 + Math.pow(G.S.zonR * 14 / kp.length(), 2))); }
  // stofstrepen: geven gevoel van snelheid in de leegte
  const sv = G.v.length(), sneller = klem(Math.log10(sv + 1) / 7.5, 0, 1); streep.visible = (G.modus === 'vlucht') && sv > 30 && !(n && n.lucht && G.alt < n.R * .15); if (streep.visible) { const r = G.v.clone().divideScalar(sv), w = 40 + sneller * sneller * 420, l = .4 + sneller * sneller * 26; streep.off.addScaledVector(r, -w * dt); const a = streep.geometry.attributes.position.array, m = v => ((v % 200) + 300) % 200 - 100; streep.z.forEach((z, i) => { const x = m(z.x + streep.off.x), y = m(z.y + streep.off.y), q = m(z.z + streep.off.z); a[i * 6] = x; a[i * 6 + 1] = y; a[i * 6 + 2] = q; a[i * 6 + 3] = x + r.x * l; a[i * 6 + 4] = y + r.y * l; a[i * 6 + 5] = q + r.z * l; }); streep.geometry.attributes.position.needsUpdate = true; streep.scale.setScalar(Math.max(1, cam.near / 6)); streep.material.opacity = .16 + .4 * sneller; }
  // hitte bij binnenkomst
  const di = n && n.lucht ? Math.exp(-Math.max(G.alt, 0) / (n.R * n.lucht.H)) : 0, hit = klem(di * Math.pow(sv / 1500, 1.6) * .9, 0, 1) * (G.modus === 'vlucht' ? 1 : 0); G.plasma = meng(G.plasma, Math.max(hit, (G.heet || 0) * .4), 1 - Math.exp(-dt * 2)); G.heet = 0; if (hit > .05) G.schud = Math.max(G.schud, hit * .55); if (!pauze) geluid.stand(G.modus === 'rover' ? klem(G.rover.v.length() / 40, 0, 1) * .8 : G.modus === 'gedokt' || G.modus === 'geland' ? 0 : G.modus === 'landing' ? .4 : G.gas * (G.boost ? 1.4 : 1), klem(di * sv / 500, 0, 1), G.modus === 'rover' ? 1.7 : 1); else geluid.stand(0, 0);
  if (!buiten) cockpitStap(dt, dag);
}
const cT = { versnel: V(), zon: V(), zk: V(), hemel: new THREE.Color(), radar: [], snelT: ['', ''], hoogT: ['', ''], t: 0 };
function cockpitStap(dt, dag) {
  const iq = G.q.clone().invert(), n = G.near, t = cT; t.t = G.t; t.versnel.copy(G.dv || V()).applyQuaternion(iq); const s = t.versnel.length(); if (s > 20) t.versnel.multiplyScalar(20 / s); if (n && G.alt < 5e4) t.versnel.add(V(0, 0, 0)); t.zon.copy(zdir).applyQuaternion(iq); t.zk.set(zk.x * G.lk[0], zk.y * G.lk[1], zk.z * G.lk[2]); t.zicht = zicht; const vol = n && n.lucht ? hemiL.color : null; t.hemel.setRGB(.42, .5, .62); if (vol) t.hemel.lerp(vol, dag); t.hemelSterk = 1.15 + dag * 2.2; cockpit.hemi.position.copy(n && dag > .05 ? G.up : V(0, 1, 0)).applyQuaternion(n && dag > .05 ? iq : Q());
  t.sx = G.sx; t.sy = G.sy; t.gas = G.modus === 'landing' ? G.landGas : G.gas; t.plasma = G.plasma; t.sprong = G.sprong ? klem(G.sprong.t / 3, 0, 1) : 0; t.alarm = O.romp < .3 || O.tank < 8; t.tank = O.tank / G.tankMax(); t.romp = O.romp; t.lading = `${G.inRuim()} / ${U('ruim')}`; t.stelsel = G.S.ster.naam; t.hulp = O.zet.hulp; t.stand = { vlucht: G.auto ? 'AUTOMAAT' : G.boost ? 'BOOST' : 'VRIJE VLUCHT', landing: 'LANDING', geland: 'GELAND', sprong: 'SPRONG', gedokt: 'AANGEMEERD', titel: '' }[G.modus]; t.snelT = snelT(G.v.length()); t.hoogT = G.near && G.alt < 3e6 ? maatT(G.alt) : ['–', '']; t.grond = !!(n && G.alt < n.R * .4);
  if (t.grond) { const u = G.up.clone().applyQuaternion(iq); t.rol = Math.atan2(-u.x, u.y); t.hel = Math.asin(klem(-u.z, -1, 1)) * -1 * -1; } else if (cockpit.n % 12 === 3) t.radar = G.S.alles.filter(o => !o.ouder).map(o => { const p = o.pos.clone().sub(G.p).applyQuaternion(iq).normalize(); return { x: p.x, y: -p.y, voor: p.z < 0, d: o === G.doel, s: o.station }; });
  const d = G.doel; if (d && cockpit.n % 12 === 7) { const af = maatT(Math.max(0, doelPos(d).distanceTo(G.p) - (d.R > 1000 ? d.R : 0))), k = d.gas ? d.kleuren.banden[0] : d.kleuren?.laag, sc = O.scans[d.id]; t.doel = { naam: d.naam, soort: d.station ? 'Haven' : SOORT[d.soort] || d.soort, afst: af.join(' '), kleur: k ? `rgb(${k.map(v => Math.round(Math.pow(v, .4545) * 255))})` : null, regels: d.station ? [ECONN[d.econ], 'Aanmeren onder 6 km'] : d.temp !== undefined && sc ? [`${d.temp} graden`, `${(d.g / 9.8).toFixed(1).replace('.', ',')} g`, d.leven ? 'Leven gevonden' : d.lucht ? 'Dampkring' : 'Geen lucht'] : d.R > 1000 ? ['Nog niet gescand'] : ['Volg de markering'] }; } else if (!d) t.doel = null;
  cockpit.update(t, dt); cockpit.cam.fov = cam.fov; cockpit.cam.updateProjectionMatrix(); const c = cockpit.cam; const dv = t.versnel; G.leun ??= V(); G.leun.lerp(V(klem(-dv.x * .0016, -.03, .03), klem(-dv.y * .0012, -.02, .02), klem(-dv.z * .0014, -.035, .03)), 1 - Math.exp(-dt * 4)); c.position.copy(G.leun); c.position.y -= .035; c.quaternion.copy(kopQ);
}
import { ECON as ECONN } from './heelal.js';
const hemelC = new THREE.PerspectiveCamera(), buikC = new THREE.PerspectiveCamera(70, 1, .3, 3e4);
function teken() {
  R3.setViewport(0, 0, B, H); R3.clear(); if (!G.S) return; const tun = hemel.tunnel.visible && hemel.tunU.a.value >= 1; hemelC.copy(cam); hemelC.near = 1; hemelC.far = 4000; hemelC.updateProjectionMatrix(); R3.render(hemel.scene, hemelC); if (!tun) { R3.render(nabij.luchtScene, cam); R3.clearDepth(); R3.render(wereld, cam); } else if (hemel.tunnel.visible) { /* alleen de tunnel */ }
  if (G.modus !== 'rover') { R3.clearDepth(); R3.render(cockpit.scene, cockpit.cam); }
  const bk = $('#buik'); bk.hidden = !(G.modus === 'landing' && !G.ui.isOpen()); if (!bk.hidden && G.modus === 'landing') { const m = Math.round(Math.min(H * .36, 150)), x = Math.round(B * .5 - m / 2), y = Math.round(H - m - 12); bk.style.cssText = `left:${x}px;top:${y}px;width:${m}px;height:${m}px`; R3.setScissorTest(true); R3.setScissor(x, H - y - m, m, m); R3.setViewport(x, H - y - m, m, m); R3.clearDepth(); const f = V(0, 0, -1).applyQuaternion(G.q); buikC.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(V(), G.up.clone().negate(), f)); buikC.near = klem(G.alt * .2, .3, 500); buikC.far = G.alt * 3 + 4000; buikC.updateProjectionMatrix(); const v = [nabij.wolk, vlam].map(o => [o, o.visible]); v.forEach(([o]) => o.visible = false); R3.render(wereld, buikC); v.forEach(([o, z]) => o.visible = z); R3.setScissorTest(false); R3.setViewport(0, 0, B, H); hx.strokeStyle = G.steil > .42 || G.nat ? '#ff7a5a' : '#8ff5d2'; hx.lineWidth = 2; const cx = x + m / 2, cy = y + m / 2, r = klem(m / 2 * 8 / (Math.max(G.alt, 1) + OOG) / .7, 7, m * .45); hx.strokeRect(cx - r, cy - r, 2 * r, 2 * r); hx.beginPath(); hx.moveTo(cx - 5, cy); hx.lineTo(cx + 5, cy); hx.moveTo(cx, cy - 5); hx.lineTo(cx, cy + 5); hx.stroke(); }
}
let vorig = 0; function lus(nu) {
  if (!G.stop) requestAnimationFrame(lus); const dt = Math.min(.05, (nu - vorig) / 1000 || .016), echt = nu - vorig; vorig = nu; if (document.hidden) return; stap(dt); tekenHud(); teken(); G.ui.tik(dt); if (echt < 200) fps = meng(fps, 1000 / Math.max(echt, 1), .04); fpsT += dt; if (fpsT > 3 && O.zet.scherp !== undefined) { fpsT = 0; if (fps < 38 && schaal > .5) { schaal = Math.max(.5, schaal - .12); maat(); nabij.kw = Math.max(1.5, nabij.kw - .1); } else if (fps > 57 && schaal < 1) { schaal = Math.min(1, schaal + .06); maat(); } }
}
G.fps = () => fps; G.hooks = { stap, teken, tekenHud, nabij, hemel, cockpit, strooi, cam, werkers, zetStelsel, startLanden, meetHoogte, verhaalPlek, lichaam, R3, geland, dichtbij, havenDichtbij, kanScan, scanDoel, begin, vindPlek, klaarStap }; G.dichtbij = dichtbij; G.havenDichtbij = havenDichtbij; G.magScan = () => { if (G.modus === 'rover') { const p = strooi.plant(G.rover.p, 16); return p && !O.flora[p.id]; } return kanScan(scanDoel()); };
G.volscherm = () => { const e = document.documentElement; try { (e.requestFullscreen?.({ navigationUI: 'hide' }) || Promise.reject()).then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); } catch { /* niet ondersteund */ } };

G.afstand = d => maatT(d).join(' '); G.sleep = () => G.ui.zwart(() => { O.cr = Math.max(0, O.cr - 200); O.tank = Math.max(O.tank, 40); zetStelsel(O.laatst || G.W.s0.id); meerAan(G.S.stations[0]); });
G.geluid = geluid; G.ui = maakUI(G); maat(); zetStelsel(G.W.s0.id); startPlek(); requestAnimationFrame(lus);
const sk = $('#startknoppen'), wachtK = setInterval(() => { const n = werkers.rij.length + werkers.wacht.size; $('#lader i').style.width = nabij.klaar ? '100%' : klem(100 - n * 6, 8, 90) + '%'; if (!nabij.klaar) return; clearInterval(wachtK); $('#lader').hidden = true; const a = oud(), knop = (t, k, f) => { const b = document.createElement('button'); b.textContent = t; b.className = k; b.onclick = () => { geluid.start(); if (isTik) G.volscherm(); f(); }; sk.append(b); return b; }; if (a) { knop('Verder vliegen', 'hoofd', () => begin(true)); let zeker = 0; const n2 = knop('Nieuw spel', '', () => { if (!zeker++) { n2.textContent = 'Zeker weten? Dit wist je spel'; return; } begin(false); }); } else knop('Begin', 'hoofd', () => begin(false)); }, 150);
$('#tochstaand').onclick = () => document.body.classList.add('staand'); document.addEventListener('visibilitychange', () => { geluid.pauze(document.hidden); if (document.hidden) bewaar(); }); addEventListener('pagehide', bewaar);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.spel = G;

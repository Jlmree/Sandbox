// De Kraaien: piraten die je uit je vaart trekken, plus kanon, inslagen en ontploffingen.
import * as THREE from '../lib/three.module.min.js';
import { klem, meng } from './wereld.js';
import { jager } from './modellen.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), VOOR = V(0, 0, -1);
const BEREIK = 7500, KOGEL = 1500;

export class Gevecht {
  constructor(G, scene, H) {
    this.G = G; this.H = H; this.scene = scene; this.L = []; this.K = []; this.P = []; this.rust = 90; this.druk = 0; this.vt = 0; this.kant = 1; this.raak = 0; this.t = 0;
    const n = 90, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    this.lijn = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.lijn.frustumCulled = false; this.lijn.visible = false; this.n = n; scene.add(this.lijn);
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), q = x.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(.3, 'rgba(255,190,90,.8)'); q.addColorStop(.65, 'rgba(190,60,15,.28)'); q.addColorStop(1, 'transparent'); x.fillStyle = q; x.fillRect(0, 0, 64, 64); this.tex = new THREE.CanvasTexture(c);
  }
  get actief() { return this.L.length > 0; }
  start(n, wie, tekst) {
    const G = this.G; if (this.actief || G.modus !== 'vlucht') return false; G.auto = false; G.boost = false; this.tol = Math.max(150, Math.round(G.O.cr * .12 / 10) * 10); this.t = 0; this.buit = n; const f = VOOR.clone().applyQuaternion(G.q); G.v.setLength(Math.min(G.v.length(), 200)); G.gas = Math.max(G.gas, .6); G.schud = 2.2; G.geluid.speel('plof'); G.geluid.speel('alarm');
    for (let i = 0; i < n; i++) { const m = jager(); this.scene.add(m); const p = G.p.clone().addScaledVector(f, 1700 + i * 260).add(V(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(1100)); this.L.push({ m, p, q: new THREE.Quaternion().setFromUnitVectors(VOOR, G.p.clone().sub(p).normalize()), v: V(), hp: 1, st: 0, wijk: null, vuur: 1.5 + Math.random() * 2, naam: ['Kraai', 'Bonte Kraai', 'Roek'][i % 3] }); }
    G.melding.length = 0; G.zeg(wie || 'De Kraaien', tekst || ['Mooi schip. Zet de motor uit en maak uw ruim open.', 'U vliegt door onze lucht. Dat kost geld.', 'Laatste kans. Betalen of branden.'][Math.random() * 3 | 0], true); G.bes(`Ze storen onze motor. Vecht, betaal ${this.tol} cr, of vlucht met boost.`); return true;
  }
  weg() { for (const e of this.L) this.scene.remove(e.m); this.L.length = 0; this.K.length = 0; this.rust = 150 + Math.random() * 150; this.druk = 0; }
  betaal() { const G = this.G; if (!this.actief) return; const b = Math.min(this.tol, G.O.cr); G.O.cr -= b; this.weg(); G.zeg('De Kraaien', 'Verstandig. Tot de volgende keer.', true); G.geluid.speel('geld'); G.bewaar(); }
  // kans op een hinderlaag; alleen in open ruimte en pas als het verhaal loopt
  kans(dt) {
    const G = this.G; if (this.actief || G.modus !== 'vlucht' || G.O.stap < 2 || G.alt < 6e4 || G.near && G.alt < 1e5 || G.S.stations.some(s => s.pos.distanceTo(G.p) < 4e5)) return; if ((this.rust -= dt) > 0) return;
    this.druk += dt * (.006 + .0009 * G.inRuim()); if (Math.random() < this.druk * dt) { const O = G.O; this.start(!O.gevecht ? 1 : 1 + (Math.random() * Math.min(3, 1 + O.stap * .3) | 0)); }
  }
  knal(p, s) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, color: new THREE.Color(5, 4, 3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, rotation: Math.random() * 6 })); this.scene.add(m); this.P.push({ m, p: p.clone(), t: 0, d: s > 20 ? 1.5 : .3, s }); }
  schiet(p, d, v, mij, dmg) { if (this.K.length < this.n) this.K.push({ p: p.clone(), v: d.clone().multiplyScalar(KOGEL).add(v), mij, dmg, t: 0 }); }
  // dichtste vijand bij het vizier
  vizier() { const G = this.G, f = VOOR.clone().applyQuaternion(G.q); let b = null, bh = .3; for (const e of this.L) { const d = e.p.clone().sub(G.p), h = f.angleTo(d); if (h < bh && d.length() < 3200) { bh = h; b = e; } } return b && { e: b, h: bh }; }
  mikpunt(e) { const G = this.G, d = e.p.distanceTo(G.p); return e.p.clone().addScaledVector(e.v.clone().sub(G.v), d / KOGEL); }
  update(dt) {
    const G = this.G; this.raak = Math.max(0, this.raak - dt * 4);
    for (let i = this.P.length - 1; i >= 0; i--) { const q = this.P[i]; q.t += dt / q.d; if (q.t >= 1) { this.scene.remove(q.m); q.m.material.dispose(); this.P.splice(i, 1); } }
    if (G.modus !== 'vlucht') { if (this.actief) this.weg(); this.K.length = 0; return; } this.kans(dt); if (!this.actief && !this.K.length && !G.vuur) return; this.t += dt; const strijd = this.actief;
    // eigen kanon, dat een paar graden naar het doel meedraait
    this.vt -= dt; if (G.vuur && this.vt <= 0) { this.vt = .13; const f = VOOR.clone().applyQuaternion(G.q), z = this.vizier(); let d = f; if (z && z.h < .17) d = this.mikpunt(z.e).sub(G.p).normalize(); d.add(V(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(.008)).normalize(); this.kant *= -1; this.schiet(G.p.clone().add(V(this.kant * 2.6, -1.5, -7).applyQuaternion(G.q)), d, G.v, true, .045 * G.U('kanon')); G.schud = Math.max(G.schud, .32); G.geluid.speel('schot'); }
    for (const e of this.L) {
      const d = G.p.clone().sub(e.p), af = d.length(); let doel = d.clone().addScaledVector(G.v.clone().sub(e.v), af / KOGEL); if (e.wijk) { e.wijk.t -= dt; doel = e.wijk.p.clone().add(G.p).sub(e.p); if (e.wijk.t < 0) e.wijk = null; } else if (af < 300) e.wijk = { t: 2.4 + Math.random() * 2, p: V(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize().multiplyScalar(1300) };
      const op = V(0, 1, 0).applyQuaternion(e.q), m = new THREE.Matrix4().lookAt(V(), doel, op); e.q.rotateTowards(new THREE.Quaternion().setFromRotationMatrix(m), dt * (e.wijk ? 1 : .72)); const f = VOOR.clone().applyQuaternion(e.q); e.v.lerp(f.clone().multiplyScalar(af > 2200 ? 300 : 175), 1 - Math.exp(-dt * 1.1)); e.p.addScaledVector(e.v, dt);
      e.vuur -= dt; if (!e.wijk && this.t > 3.5 && e.vuur < 0 && af < 1700 && f.angleTo(doel) < .16) { e.salvo = (e.salvo || 0) + 1; e.vuur = e.salvo % 5 ? .16 : 1.5 + Math.random() * 1.6; this.schiet(e.p.clone().addScaledVector(f, 14), doel.clone().normalize().add(V(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(.034)).normalize(), e.v, false, .048); }
    }
    for (let i = this.K.length - 1; i >= 0; i--) {
      const k = this.K[i]; k.t += dt; let weg = k.t > 2.2; const seg = (c, vc) => { const r = k.v.clone().sub(vc).multiplyScalar(dt), o = k.p.clone().sub(c), l = klem(-o.dot(r) / r.lengthSq(), 0, 1); return o.addScaledVector(r, l).length(); };
      if (k.mij) { if (this.H.rots(k.p, k.v.clone().multiplyScalar(dt))) { weg = true; this.raak = 1; this.knal(k.p, 10); G.geluid.speel('inslag'); } else for (const e of this.L) if (seg(e.p, e.v) < 17) { e.hp -= k.dmg; weg = true; this.raak = 1; this.knal(k.p, 12); G.geluid.speel('inslag'); if (e.hp <= 0) e.dood = true; break; } } else if (seg(G.p, G.v) < 10) { weg = true; this.H.schade(k.dmg, true); if (!this.actief || G.modus !== 'vlucht') return; }
      if (weg) this.K.splice(i, 1); else k.p.addScaledVector(k.v, dt);
    }
    for (let i = this.L.length - 1; i >= 0; i--) { const e = this.L[i]; if (!e.dood) continue; for (let j = 0; j < 5; j++) this.knal(e.p.clone().add(V(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(24)), 60 + Math.random() * 50); this.scene.remove(e.m); this.L.splice(i, 1); G.geluid.speel('plof'); const b = 260 + G.O.stap * 70; G.O.cr += b; G.O.kraaien = (G.O.kraaien || 0) + 1; G.zeg('Premie', `${e.naam} neergehaald. ${b} cr.`); this.H.premie(); }
    if (!strijd) return; if (!this.L.length) { this.weg(); G.O.gevecht = 1; const v = Math.min(this.buit, G.U('ruim') - G.inRuim()); if (v > 0) G.O.lading.erts = (G.O.lading.erts || 0) + v; G.bes('Het is stil. De motor reageert weer.' + (v > 0 ? ' Ik heb wat platen van het wrak getrokken, daar lap je de romp mee op.' : '')); G.bewaar(); } else if (this.L.every(e => e.p.distanceTo(G.p) > BEREIK)) { this.weg(); G.O.gevecht = 1; G.bes('We hebben ze afgeschud.'); }
  }
  teken(kp) { // plaatst alles ten opzichte van de camera
    for (const e of this.L) { e.m.position.copy(e.p).sub(kp); e.m.quaternion.copy(e.q); } for (const q of this.P) { q.m.position.copy(q.p).sub(kp); q.m.scale.setScalar(q.s * (.4 + 1.3 * Math.sqrt(q.t))); q.m.material.opacity = 1 - q.t; }
    this.lijn.visible = this.K.length > 0; if (!this.lijn.visible) return; const a = this.lijn.geometry.attributes, P = a.position.array, C = a.color.array; P.fill(0); this.K.forEach((k, i) => { const p = k.p.clone().sub(kp), d = k.v.clone().sub(this.G.v).normalize().multiplyScalar(k.mij ? 26 : 32); P.set([p.x, p.y, p.z, p.x - d.x, p.y - d.y, p.z - d.z], i * 6); C.set(k.mij ? [9, 6, 2.6, 2, .6, 0] : [9, 1.6, .6, 2, 0, 0], i * 6); }); a.position.needsUpdate = a.color.needsUpdate = true; this.lijn.geometry.setDrawRange(0, this.K.length * 2);
  }
}

// Asteroïdenvelden: honderden rotsen om tussendoor te vliegen, te ontwijken en open te schieten.
import * as THREE from '../lib/three.module.min.js';
import { rng, klem } from './wereld.js';
import { steenVorm } from './modellen.js';
import { versleten } from './lak.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export class Velden {
  constructor(G, scene, H) { this.G = G; this.H = H; this.scene = scene; this.v = null; this.g = new THREE.Group(); this.g.visible = false; scene.add(this.g); this.m = [0, 1, 2].map(i => { const m = new THREE.InstancedMesh(steenVorm(i), versleten('steen', '#ffffff', 2.6, { reliëf: 1.7 }), 130); m.frustumCulled = false; m.setColorAt(0, new THREE.Color(1, 1, 1)); this.g.add(m); return m; }); this.L = []; this.af = 1e12; }
  zet(v) {
    this.v = v; this.L = []; this.g.visible = false; if (!v) return; const r = rng(v.seed), tel = [0, 0, 0], M = new THREE.Matrix4(), kl = new THREE.Color(...[[.34, .31, .28], [.42, .33, .25], [.3, .32, .35], [.24, .22, .21]][r() * 4 | 0]);
    for (let i = 0; i < 330; i++) { const s = i % 3, a = r() * 6.283, d = Math.sqrt(r()) * v.R, p = V(Math.cos(a) * d, (r() + r() + r() - 1.5) * v.R * .3, Math.sin(a) * d), g = 12 + Math.pow(r(), 5) * 520, q = new THREE.Quaternion(r() - .5, r() - .5, r() - .5, r() - .5).normalize(), e = { p, g, s, i: tel[s]++, hp: 3 + g / 14, q }; this.L.push(e); M.compose(p, q, V(g, g, g)); this.m[s].setMatrixAt(e.i, M); this.m[s].setColorAt(e.i, kl.clone().multiplyScalar(.7 + r() * .7)); }
    this.m.forEach((m, i) => { m.count = tel[i]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; });
  }
  meet(p) { // afstand tot de dichtstbijzijnde rots
    let b = null, bd = 9e4; for (const v of this.G.S.velden) { const d = v.pos.distanceTo(p); if (d < bd) { bd = d; b = v; } } if (b !== this.v) this.zet(b); this.af = 1e12; if (!b) return 1e12; const q = p.clone().sub(b.pos); this.lokaal = q; let m = 1e12; for (const e of this.L) if (!e.weg) { const d = e.p.distanceTo(q) - e.g * .8; if (d < m) { m = d; this.dicht = e; } } this.af = m; return Math.max(0, m); }
  botsing() { const G = this.G; if (!this.v || this.af > 30) return; const q = G.p.clone().sub(this.v.pos); for (const e of this.L) { if (e.weg) continue; const c = q.clone().sub(e.p), d = c.length(), m = e.g * .82 + 7; if (d < m) { c.divideScalar(d); const in_ = -G.v.dot(c); G.p.addScaledVector(c, m - d); if (in_ > 0) { G.v.addScaledVector(c, in_ * 1.3); if (in_ > 18) this.H.schade(klem(in_ / 700, .03, .35)); } } } }
  raak(p, stap) { if (!this.v) return false; const a = p.clone().sub(this.v.pos), l2 = stap.lengthSq(); for (const e of this.L) { if (e.weg) continue; const o = a.clone().sub(e.p), t = klem(-o.dot(stap) / l2, 0, 1); if (o.addScaledVector(stap, t).length() < e.g * .85) { e.hp -= this.G.U('kanon'); if (e.hp <= 0) { e.weg = true; this.m[e.s].setMatrixAt(e.i, new THREE.Matrix4().makeScale(0, 0, 0)); this.m[e.s].instanceMatrix.needsUpdate = true; this.H.open(e, this.v.pos.clone().add(e.p)); } return true; } } return false; }
  teken(kp) { this.g.visible = !!this.v; if (this.v) this.g.position.copy(this.v.pos).sub(kp); }
}

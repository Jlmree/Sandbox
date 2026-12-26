// Weer op planeten: stof, sneeuw, as en regen, met wind, slecht zicht en bliksem.
import * as THREE from '../lib/three.module.min.js';
import { hash, klem, glad, meng } from './wereld.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SOORT = { woest: { k: [.62, .38, .2], n: 'Zandstorm', kr: 1, l: .9, v: 34, z: .06 }, ijs: { k: [.62, .7, .78], n: 'Sneeuwstorm', kr: .95, l: .35, v: 24, z: .2 }, lava: { k: [.2, .12, .09], n: 'Asstorm', kr: .9, l: .3, v: 15, z: .25 }, levend: { k: [.33, .38, .42], n: 'Noodweer', kr: .85, l: 1.5, v: 14, z: 1.7, b: 1 }, oceaan: { k: [.3, .37, .42], n: 'Noodweer', kr: 1, l: 1.7, v: 18, z: 1.7, b: 1 }, exotisch: { k: [.42, .3, .42], n: 'Sporenstorm', kr: .8, l: .5, v: 18, z: .15, b: 1 } };
export class Weer {
  constructor(scene) { this.s = 0; this.flits = 0; this.mist = new THREE.FogExp2(0, 0); scene.fog = this.mist; const n = this.n = 700, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3)); this.z = Float32Array.from({ length: n * 3 }, () => Math.random() * 50); this.m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, fog: false })); this.m.frustumCulled = false; this.m.visible = false; scene.add(this.m); this.off = V(); this.wind = V(); }
  // G.t bepaalt het weer, zodat buien vanzelf komen en gaan
  update(G, nab, dt, dag, camV) {
    const b = G.near, W = b && b.lucht && SOORT[b.soort], laag = W ? 1 - glad(2500, 7000, G.alt) : 0; let doel = 0;
    if (W) { const h = hash(b.id, 12) % 1000, p = G.t / 75 + h, golf = .5 + .5 * Math.sin(p) * Math.cos(p * .37 + h); doel = glad(.5, .85, golf) * W.kr; if (G.O.stap === 0) doel = Math.min(doel, .22); if (this.dwing !== undefined) doel = this.dwing; }
    this.s = meng(this.s, doel, 1 - Math.exp(-dt * .35)); const s = this.s * laag; this.sterk = s; const U = nab.U.uMist.value; if (!W || s < .004) { U.set(0, 0, 0, 0); this.mist.density = 0; this.m.visible = false; this.flits = 0; this.wind.set(0, 0, 0); return; }
    if (this.s > .5 && !this.gemeld) { this.gemeld = 1; G.bes(`${W.n}. Zicht slecht, wind sterk.`); } if (this.s < .2) this.gemeld = 0;
    if (W.b && s > .55 && Math.random() < dt * .16 * s) { this.flits = 1; setTimeout(() => G.geluid.speel('donder'), 300 + Math.random() * 1400); } this.flits *= Math.exp(-dt * 7);
    const zij = V(Math.sin(b.seed % 7), Math.cos(b.seed % 5), Math.sin(b.seed % 11)).cross(G.up).normalize(), st = .7 + .5 * Math.sin(G.t * 1.7) * Math.sin(G.t * .43); this.wind.copy(zij).multiplyScalar(W.v * s * st);
    const L = .05 + .95 * dag + this.flits * 1.6, d = Math.pow(s, 1.8) * .0042 + s * .00012; U.set(W.k[0] * L, W.k[1] * L, W.k[2] * L, d); this.mist.color.setRGB(...W.k.map(v => klem(v * L * .8, 0, 1))); this.mist.density = d * .8;
    this.m.visible = s > .06; if (!this.m.visible) return; const val = G.up.clone().multiplyScalar(-(W.b && W.z > 1 ? 26 : W.z * 14)).addScaledVector(zij, W.v * (1 + s) * st), rel = val.clone().sub(camV); if (rel.length() > 130) rel.setLength(130); this.off.addScaledVector(rel, dt); const str = rel.clone().multiplyScalar(W.z > 1 ? .035 : .018), a = this.m.geometry.attributes.position.array, w = v => ((v % 50) + 50) % 50 - 25, tel = Math.floor(this.n * klem(s * 1.3, .1, 1));
    for (let i = 0; i < tel; i++) { const x = w(this.z[i * 3] + this.off.x), y = w(this.z[i * 3 + 1] + this.off.y), z = w(this.z[i * 3 + 2] + this.off.z), j = i * 6; a[j] = x; a[j + 1] = y; a[j + 2] = z; a[j + 3] = x + str.x + .04; a[j + 4] = y + str.y + .04; a[j + 5] = z + str.z; } this.m.geometry.setDrawRange(0, tel * 2); this.m.geometry.attributes.position.needsUpdate = true; this.m.material.color.setRGB(...W.k.map(v => klem((v * 1.5 + .15) * L, 0, 1))); this.m.material.opacity = .28 + .4 * s;
  }
}

// Hulpjes om modellen uit losse vormen op te bouwen en per materiaal samen te voegen.
import * as THREE from '../lib/three.module.min.js';
import { rng, klem } from './wereld.js';
import { doosUV } from './lak.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Bouw {
  constructor() { this.d = new Map(); this.m = new THREE.Matrix4(); }
  voeg(mat, g, p = [0, 0, 0], r = [0, 0, 0], s = 1, kleur = null) {
    g = g.index ? g.toNonIndexed() : g.clone(); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), S = typeof s === 'number' ? V(s, s, s) : V(...s);
    g.applyMatrix4(new THREE.Matrix4().compose(V(...p), q, S)); g.kl = kleur; if (!this.d.has(mat)) this.d.set(mat, []); this.d.get(mat).push(g); return this;
  }
  doos(mat, w, h, d, p, r, k) { return this.voeg(mat, afgerond(w, h, d), p, r, 1, k); }
  buis(mat, r1, r2, l, p, r, k, n = 14) { return this.voeg(mat, new THREE.CylinderGeometry(r1, r2, l, n), p, r, 1, k); }
  klaar(groep = new THREE.Group(), schaduw = false) {
    for (const [mat, L] of this.d) {
      let n = 0; for (const g of L) n += g.attributes.position.count; const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 3).fill(1); let o = 0;
      for (const g of L) { const c = g.attributes.position.count; P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); g.attributes.uv && U.set(g.attributes.uv.array, o * 2); if (g.kl) { const k = new THREE.Color(g.kl); for (let i = 0; i < c; i++) C.set([k.r, k.g, k.b], (o + i) * 3); } o += c; }
      doosUV(P, U, n);
      const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 3)); G.setAttribute('uv', new THREE.BufferAttribute(U, 2)); G.setAttribute('color', new THREE.BufferAttribute(C, 3)); mat.vertexColors = true;
      const m = new THREE.Mesh(G, mat); m.castShadow = m.receiveShadow = schaduw; groep.add(m);
    } return groep;
  }
}
// doos met afgeschuinde randen; uv in meters zodat texturen overal even fijn zijn
export function afgerond(w, h, d) {
  const b = Math.min(w, h, d) * .16, s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b; s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(d - 2 * b, .0001), bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 1 }); g.translate(0, 0, -d / 2 + b); return g;
}
// balk met rechthoekige doorsnede langs een vloeiende lijn
export function balk(pt, b, h, n = 20, op = V(0, 0, 1)) {
  const c = new THREE.CatmullRomCurve3(pt.map(p => V(...p))), P = [], I = [], U = [], e = .28, vorm = [[-1, -1 + e], [-1 + e, -1], [1 - e, -1], [1, -1 + e], [1, 1 - e], [1 - e, 1], [-1 + e, 1], [-1, 1 - e]];
  const len = c.getLength(); for (let i = 0; i <= n; i++) { const p = c.getPointAt(i / n), t = c.getTangentAt(i / n), z = V().crossVectors(t, op).normalize(), y = V().crossVectors(z, t); for (let k = 0; k <= 8; k++) { const f = vorm[k % 8]; P.push(p.x + z.x * f[0] * b + y.x * f[1] * h, p.y + z.y * f[0] * b + y.y * f[1] * h, p.z + z.z * f[0] * b + y.z * f[1] * h); U.push(k / 8 * (b + h) * 4, i / n * len); } }
  for (let i = 0; i < n; i++) for (let k = 0; k < 8; k++) { const a = i * 9 + k; I.push(a, a + 9, a + 1, a + 1, a + 9, a + 10); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const q = g.toNonIndexed(); q.computeVertexNormals(); return q;
}
export function doek(w, h, f, herhaal = 0) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (herhaal) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(herhaal); } return t; }
// versleten lak: krassen, vlekken en stof
export function slijtage(seed, basis, kras, n = 512, vuil = 0) {
  const r = rng(seed); return doek(n, n, c => {
    c.fillStyle = basis; c.fillRect(0, 0, n, n);
    for (let i = 0; i < 260; i++) { const x = r() * n, y = r() * n, R = 8 + r() * 70, g = c.createRadialGradient(x, y, 0, x, y, R), a = (r() * .1).toFixed(3); g.addColorStop(0, r() < .5 ? `rgba(0,0,0,${a})` : `rgba(255,245,225,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x - R, y - R, 2 * R, 2 * R); }
    for (let i = 0; i < 5000; i++) { c.fillStyle = r() < .5 ? 'rgba(0,0,0,.1)' : 'rgba(255,255,255,.07)'; c.fillRect(r() * n, r() * n, 1.4, 1.4); }
    c.lineCap = 'round'; for (let i = 0; i < 150; i++) { const x = r() * n, y = r() * n, h = r() * 6.3, l = 4 + r() * r() * 90; c.strokeStyle = r() < .6 ? kras : 'rgba(0,0,0,.25)'; c.globalAlpha = .1 + r() * .4; c.lineWidth = .4 + r() * .9; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(h) * l, y + Math.sin(h) * l); c.stroke(); } c.globalAlpha = 1;
    // afgebladderde lak met roest eronder, uitgelopen strepen en vet
    for (let i = 0; i < 46 * vuil; i++) { const x = r() * n, y = r() * n, R = 3 + r() * r() * 30; c.beginPath(); for (let k = 0; k < 11; k++) { const h = k / 11 * 6.283, q = R * (.5 + r() * .7); c.lineTo(x + Math.cos(h) * q, y + Math.sin(h) * q); } c.closePath(); c.fillStyle = r() < .55 ? '#6e3d22' : r() < .5 ? '#4a3a30' : '#a9a296'; c.fill(); c.strokeStyle = 'rgba(20,14,10,.55)'; c.lineWidth = 1.2; c.stroke(); if (r() < .6) { const g = c.createLinearGradient(0, y, 0, y + R * 5); g.addColorStop(0, 'rgba(100,50,22,.55)'); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.fillRect(x - R * .3, y, R * (.2 + r() * .5), R * 5); } }
    for (let i = 0; i < 26 * vuil; i++) { const x = r() * n, y = r() * n, R = 20 + r() * 80, g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, `rgba(12,9,6,${.2 + r() * .3})`); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.fillRect(x - R, y - R, 2 * R, 2 * R); }
  }, 1);
}
export { THREE, V };

// Wat er los op de grond ligt en groeit: stenen, gras, planten en vindplaatsen.
import * as THREE from '../lib/three.module.min.js';
import { hash, rng, klem, glad, kubus, naarKubus } from './wereld.js';
import { steenVorm, kiezelVorm, kristalVorm, grasVorm } from './modellen.js';
import { floraMat, plant, wind } from './flora.js';
import { GOED } from './verhaal.js';
import { versleten } from './lak.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Y = V(0, 1, 0), o = [0, 0, 0];
const VINDT = { maan: ['erts', 'erts', 'metaal', 'kristal'], woest: ['erts', 'metaal', 'kristal'], ijs: ['kristal', 'water', 'kristal'], lava: ['metaal', 'kristal', 'metaal'], levend: ['bio', 'water', 'erts'], oceaan: ['bio', 'water', 'bio'], exotisch: ['bio', 'kristal', 'bio'] };
const NAAM = [['Blauw', 'Gele', 'Rode', 'Stille', 'Grote', 'Kleine', 'Gevlekte', 'Zilveren', 'Dansende', 'Late'], ['waaier', 'klok', 'spiraal', 'naald', 'parasol', 'tros', 'vinger', 'lamp', 'sluier'], ['boom', 'varen', 'kelk', 'wortel', 'bloem', 'mos', 'riet']];
export class Strooi {
  constructor(scene) {
    this.g = new THREE.Group(); scene.add(this.g); const mk = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; m.setColorAt(0, new THREE.Color(1, 1, 1)); this.g.add(m); return m; };
    this.L = [ { naam: 'steen', cel: 10, r: 130, k: .68, m: [0, 1, 2].map(i => mk(steenVorm(i), versleten('steen', '#ffffff', .8, { reliëf: 1.5 }), 200)) }, { naam: 'grind', cel: 1.5, r: 21, k: .85, m: [mk(kiezelVorm(), versleten('steen', '#ffffff', 1, { reliëf: 1.2 }), 620)] }, { naam: 'gras', cel: 1.7, r: 27, k: .9, m: [mk(grasVorm(), new THREE.MeshStandardMaterial({ roughness: .9, vertexColors: true }), 860)] },
      { naam: 'plant', cel: 9.5, r: 215, k: .8, m: [0, 1, 2].map(i => mk(plant('struik', i), floraMat(), 700)) }, { naam: 'erts', cel: 95, r: 760, k: .62, m: [mk(kristalVorm(), versleten('steen', '#ffffff', 1.4, { reliëf: .5 }), 160), mk(steenVorm(1), versleten('steen', '#ffffff', 1.6, { reliëf: 1.8 }), 200)] } ];
    for (const l of this.L) if (l.naam !== 'gras' && l.naam !== 'grind') l.m.forEach(m => m.castShadow = true); this.planten = this.L.find(l => l.naam === 'plant'); this.erts = this.L.find(l => l.naam === 'erts'); this.a = V(); this.b = null;
  }
  zet(b, O) { this.b = b; this.O = O; for (const l of this.L) { l.c = new Map(); l.sig = ''; for (const m of l.m) m.count = 0; } if (!b) return; const r = rng(hash(b.id, 44)); this.soorten = [0, 1, 2].map(i => ({ v: (b.flora || ['struik'])[i % (b.flora || [0]).length], naam: NAAM[0][r() * 10 | 0] + ' ' + NAAM[1][r() * 9 | 0] + NAAM[2][r() * 7 | 0], id: b.id + ':flora' + i, kl: new THREE.Color().setHSL(b.tint !== undefined ? (b.tint + (r() - .5) * .08 + 1) % 1 : .19 + r() * .1, .26 + r() * .2, .13 + r() * .08) })); if (b.leven) { const p = this.planten; this.soorten.forEach((s, i) => { p.m[i].geometry.dispose(); p.m[i].geometry = plant(s.v, hash(b.id, i) % 97); }); } }
  verberg() { this.g.visible = false; }
  update(cam, nab, dt, t) {
    const b = this.b, T = nab.terrein; if (!b || !T || nab.b !== b) { this.g.visible = false; return; } this.g.visible = true; wind.value = t % 1000; const D = cam.length(), d = cam.clone().divideScalar(D), [f, u, v] = naarKubus(d.x, d.y, d.z); if (this.a.distanceTo(cam) > 700) { this.a.copy(cam).multiplyScalar(b.R / D); for (const l of this.L) { l.sig = ''; l.c.clear(); } } this.g.position.copy(this.a).sub(cam); this.f = f;
    let budget = 90; const hoog = D - b.R - nab.hoogte(d);
    for (const l of this.L) {
      if ((l.naam === 'grind' && hoog > 30) || (l.naam === 'gras' && (!b.leven || hoog > 40)) || (l.naam === 'plant' && !b.leven)) { for (const m of l.m) m.count = 0; l.sig = ''; continue; }
      const R = b.R, cu = u * R / l.cel, cv = v * R / l.cel, X = Math.floor(cu), Z = Math.floor(cv), n = Math.ceil(l.r / l.cel), sig = f + '|' + X + '|' + Z; let nieuw = false; if (l.sig === sig && !l.open) continue; l.open = false;
      const lijst = []; for (let a = -n; a <= n; a++) for (let c = -n; c <= n; c++) { const q = a * a + c * c; if (q > n * n) continue; const key = f + '|' + (X + a) + '|' + (Z + c); let e = l.c.get(key); if (e === undefined) { if (budget-- > 0) { e = this.maak(l, f, X + a, Z + c, T, key); l.c.set(key, e); nieuw = true; } else { l.open = true; continue; } } if (e) lijst.push([e, q]); }
      if (!nieuw && l.sig === sig) continue; l.sig = sig; const tel = l.m.map(() => 0), M = new THREE.Matrix4(), S = V(); for (const [e, q] of lijst) { if (e.k && this.O.geplukt[e.k]) continue; const m = l.m[e.s], i = tel[e.s]; if (i >= m.instanceMatrix.count) continue; const rand = 1 - glad(.8, 1.02, Math.sqrt(q) / n); S.copy(e.sc).multiplyScalar(Math.max(rand, .01)); M.compose(V().copy(e.p).sub(this.a), e.q, S); m.setMatrixAt(i, M); m.setColorAt(i, e.kl); tel[e.s]++; } l.m.forEach((m, i) => { m.count = tel[i]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }); if (l.c.size > 9000) l.c.clear();
    }
  }
  maak(l, f, x, z, T, key) {
    const b = this.b, r = rng(hash(b.seed, l.cel * 10, f, x, z)), R = b.R; if (r() > l.k) return null; const uu = (x + r()) * l.cel / R, vv = (z + r()) * l.cel / R; if (Math.abs(uu) > 1 || Math.abs(vv) > 1) return null; kubus(f, uu, vv, o); const d = V(...o), h = T.hoogte(d.x, d.y, d.z); if (T.vloei && h < (l.naam === 'steen' || l.naam === 'grind' ? 1 : 9)) return null;
    const e = 1.5 / R, st = Math.abs(T.hoogte(...kubus(f, uu + e, vv, o)) - h) + Math.abs(T.hoogte(...kubus(f, uu, vv + e, o)) - h), k = T.kleur(d.x, d.y, d.z, h, klem(st / 1.5, 0, 1) * .25), kl = new THREE.Color(k[0], k[1], k[2]), q = new THREE.Quaternion().setFromUnitVectors(Y, d); q.multiply(new THREE.Quaternion().setFromAxisAngle(Y, r() * 6.283)); const p = d.clone().multiplyScalar(R + h), uit = { p, q, kl, s: 0, sc: V(1, 1, 1), h };
    if (l.naam === 'grind') { kl.lerp(new THREE.Color(...b.kleuren.rots), .6); const g = .035 + Math.pow(r(), 4) * .2; uit.sc.set(g * (.8 + r()), g * (.6 + r() * .6), g * (.8 + r())); kl.multiplyScalar(.7 + r() * .7); return uit; }
    if (l.naam === 'steen') { kl.lerp(new THREE.Color(...b.kleuren.rots), .7); uit.s = r() * 3 | 0; const g = .13 + Math.pow(r(), 6) * 4.8; uit.sc.set(g * (.8 + r() * .7), g * (.7 + r() * .7), g * (.8 + r() * .7)); kl.multiplyScalar(.75 + r() * .4); uit.g = g; return uit; }
    if (st > .9) return null; const groen = T.n(d.x * R / 260, d.y * R / 260, d.z * R / 260);
    if (l.naam === 'gras') { if (h > b.amp * .42 || groen < -.35) return null; uit.sc.setScalar(.7 + r() * .9); kl.multiplyScalar(.95 + r() * .5); return uit; }
    if (l.naam === 'plant') { if (h > b.amp * .34) return null; const w = T.n(d.x * R / 420 + 7, d.y * R / 420, d.z * R / 420); const dicht = w * .8 + groen * .5; if (dicht < -.05 + r() * .55) { if (r() > .1) return null; } const q9 = r(); uit.s = q9 < .5 + dicht * .3 ? 0 : q9 < .8 ? 1 : 2; { const z = .62 + r() * .75; uit.sc.set(z * (.85 + r() * .3), z * (.8 + r() * .45), z * (.85 + r() * .3)); } kl.copy(this.soorten[uit.s].kl).multiplyScalar(.6 + r() * .75); uit.soort = this.soorten[uit.s]; return uit; }
    const G = VINDT[b.soort], g = G[r() * G.length | 0]; uit.g = g; uit.k = b.id + '|' + key; uit.s = g === 'kristal' ? 0 : 1; { const z = .55 + r() * .5; uit.sc.set(z, z * (uit.s ? .8 : 1), z); } { const e = new THREE.Color(GOED[g].k); if (uit.s) kl.multiplyScalar(.75).lerp(e, .3); else kl.copy(e).multiplyScalar(.6); } return uit;
  }
  pak(p, af) { for (const e of this.erts.c.values()) if (e && !this.O.geplukt[e.k] && e.p.distanceTo(p) < af) return e; return null; }
  // grote kei waar de rover tegenaan rijdt
  kei(p) { if (!this.b || !this.L[0].c) return null; for (const e of this.L[0].c.values()) if (e && e.g > .75 && e.p.distanceTo(p) < e.g * .85 + 1.1) return e; return null; }
  weg() { this.erts.sig = ''; }
  merken(p, r) { const u = []; for (const e of this.erts.c.values()) if (e && !this.O.geplukt[e.k]) { const d = e.p.distanceTo(p); if (d < r) u.push({ p: e.p, g: e.g, d }); } return u.sort((a, b) => a.d - b.d).slice(0, 14); }
  plant(p, r) { if (!this.b?.leven || !this.planten.c) return null; let b = null, bd = r; for (const e of this.planten.c.values()) if (e) { const d = e.p.distanceTo(p); if (d < bd && !this.O.flora[e.soort.id]) { bd = d; b = e.soort; } } return b; }
}

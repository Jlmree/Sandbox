// Versleten materialen. De werker bakt de texturen; tot die klaar zijn blijft het oppervlak effen.
import * as THREE from '../lib/three.module.min.js';
const STIJL = {
  staal: { n: 1024, seed: 11, platen: 1, krassen: 420, grens: .5, roest: .62, vuil: .75, loop: 1, ruw: .6, bult: .8, korrel: .5, diep: .5 },
  romp: { n: 1024, seed: 23, platen: 1, krassen: 260, grens: .47, roest: .72, vuil: .8, loop: 1.1, ruw: .62, bult: 1, korrel: .5, diep: .5 },
  leer: { n: 512, seed: 37, platen: 0, krassen: 210, grens: .86, roest: .1, vuil: .55, loop: 0, ruw: .82, bult: 5, korrel: 5.5, diep: .42 },
  steen: { n: 512, seed: 53, platen: 0, krassen: 60, grens: 9, roest: 0, vuil: .8, loop: 0, ruw: .92, bult: 16, korrel: 9, diep: .34, kleur: [.82, .82, .82] },
};
const klaar = {}, wacht = {};
export function zetWerkers(w) { for (const k in STIJL) w.kaart({ t: 'lak', n: STIJL[k].n, seed: STIJL[k].seed, stijl: STIJL[k] }).then(m => { klaar[k] = m; if (k === 'staal') plaat(m); (wacht[k] || []).forEach(f => f(m)); wacht[k] = null; }); }
// dezelfde beplating als achtergrond voor knoppen en panelen
function plaat(m) { const c = document.createElement('canvas'), n = 512, s = m.n / n; c.width = c.height = n; const x = c.getContext('2d'), I = x.createImageData(n, n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = ((n - 1 - j) * s * m.n + i * s) * 4, q = (j * n + i) * 4, l = .55 + (m.nor[k] - 127 + m.nor[k + 1] - 127) / 150; for (let z = 0; z < 3; z++) I.data[q + z] = m.col[k + z] * l * 1.25; I.data[q + 3] = 255; } x.putImageData(I, 0, 0); document.documentElement.style.setProperty('--plaat', `url(${c.toDataURL('image/jpeg', .8)})`); }
const bron = {};
function tex(k, soort, m, schaal, srgb) { // één afbeelding op de videokaart, per materiaal een eigen maat
  const key = k + soort; let b = bron[key]; if (!b) { b = bron[key] = new THREE.DataTexture(m[soort], m.n, m.n); b.wrapS = b.wrapT = THREE.RepeatWrapping; b.magFilter = THREE.LinearFilter; b.minFilter = THREE.LinearMipmapLinearFilter; b.generateMipmaps = true; b.anisotropy = 4; if (srgb) b.colorSpace = THREE.SRGBColorSpace; b.needsUpdate = true; }
  const t = b.clone(); t.repeat.setScalar(schaal); t.needsUpdate = true; return t; }
export function versleten(k, kleur, schaal, { reliëf = 1, ...o } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color: kleur, roughness: .75, metalness: 0, ...o }); mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#ifdef USE_MAP\n vec4 tx=texture2D(map,vMapUv); diffuseColor.rgb=mix(tx.rgb,diffuseColor.rgb*tx.rgb*1.62,tx.a);\n#endif'); };
  const zet = m => { mat.map = tex(k, 'col', m, schaal, true); mat.normalMap = tex(k, 'nor', m, schaal); mat.normalScale.setScalar(reliëf); mat.roughnessMap = mat.metalnessMap = tex(k, 'orm', m, schaal); mat.roughness = mat.metalness = 1; mat.needsUpdate = true; };
  if (klaar[k]) zet(klaar[k]); else (wacht[k] ||= []).push(zet); return mat;
}
// uv uit de plaats in meters, per driehoek op het vlak waar die het meest naar kijkt
export function doosUV(P, U, n) { for (let i = 0; i < n; i += 3) { const a = i * 3, ux = P[a + 3] - P[a], uy = P[a + 4] - P[a + 1], uz = P[a + 5] - P[a + 2], vx = P[a + 6] - P[a], vy = P[a + 7] - P[a + 1], vz = P[a + 8] - P[a + 2], x = Math.abs(uy * vz - uz * vy), y = Math.abs(uz * vx - ux * vz), z = Math.abs(ux * vy - uy * vx), p = x > y && x > z ? [2, 1] : y > z ? [0, 2] : [0, 1]; for (let k = 0; k < 3; k++) { U[(i + k) * 2] = P[a + k * 3 + p[0]]; U[(i + k) * 2 + 1] = P[a + k * 3 + p[1]]; } } }

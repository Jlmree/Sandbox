// Rekenwerker: maakt terreinstukken en planeetkaarten buiten de tekenlus om.
import { maakTerrein, maakRuis, kubus, klem, glad } from './wereld.js';

const N = 33, M = N + 2; // 33x33 punten plus een rand voor normalen en 'schorten' tegen kieren
const terreinen = new Map(), o = [0, 0, 0];
const T = b => { let t = terreinen.get(b.id); if (!t) { if (terreinen.size > 6) terreinen.clear(); terreinen.set(b.id, t = maakTerrein(b)); } return t; };
const byte = v => klem(Math.sqrt(Math.max(v, 0)) * 255, 0, 255);

function stuk(m) {
  const b = m.b, t = T(b), R = b.R, n = 1 << m.l, stap = 2 / n / (N - 1), st = R * stap * .8;
  const u0 = -1 + 2 * m.x / n, v0 = -1 + 2 * m.y / n;
  kubus(m.f, u0 + 1 / n, v0 + 1 / n, o);
  const hm = t.hoogte(o[0], o[1], o[2], st), cx = o[0] * (R + hm), cy = o[1] * (R + hm), cz = o[2] * (R + hm);
  const P = new Float64Array(M * M * 3), D = new Float64Array(M * M * 3), H = new Float64Array(M * M);
  for (let j = 0, i = 0; j < M; j++) for (let k = 0; k < M; k++, i++) {
    kubus(m.f, u0 + (k - 1) * stap, v0 + (j - 1) * stap, o);
    const h = H[i] = t.hoogte(o[0], o[1], o[2], st), r = R + h;
    D[i * 3] = o[0]; D[i * 3 + 1] = o[1]; D[i * 3 + 2] = o[2];
    P[i * 3] = o[0] * r - cx; P[i * 3 + 1] = o[1] * r - cy; P[i * 3 + 2] = o[2] * r - cz;
  }
  const pos = new Float32Array(M * M * 3), nor = new Int8Array(M * M * 4), col = new Uint8Array(M * M * 4), uv = new Float32Array(M * M * 2);
  const per = 7920, ou = ((u0 * R) % per + per) % per, ov = ((v0 * R) % per + per) % per, schort = R * 2 / n * .03 + 2;
  let r2 = 0;
  for (let j = 0, i = 0; j < M; j++) for (let k = 0; k < M; k++, i++) {
    const jj = klem(j, 1, N), kk = klem(k, 1, N), q = jj * M + kk, rand = j !== jj || k !== kk;
    const a = (q - 1) * 3, c = (q + 1) * 3, d = (q - M) * 3, e = (q + M) * 3;
    const ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[e] - P[d], vy = P[e + 1] - P[d + 1], vz = P[e + 2] - P[d + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = 1 / Math.hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l;
    const dx = D[q * 3], dy = D[q * 3 + 1], dz = D[q * 3 + 2], zak = rand ? schort : 0;
    const x = P[q * 3] - dx * zak, y = P[q * 3 + 1] - dy * zak, z = P[q * 3 + 2] - dz * zak;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; r2 = Math.max(r2, x * x + y * y + z * z);
    nor[i * 4] = nx * 127; nor[i * 4 + 1] = ny * 127; nor[i * 4 + 2] = nz * 127;
    const C = t.kleur(dx, dy, dz, H[q], 1 - (nx * dx + ny * dy + nz * dz));
    col[i * 4] = byte(C[0]); col[i * 4 + 1] = byte(C[1]); col[i * 4 + 2] = byte(C[2]); col[i * 4 + 3] = C[3] * 255;
    uv[i * 2] = ou + (kk - 1) * stap * R; uv[i * 2 + 1] = ov + (jj - 1) * stap * R;
  }
  return [{ m: [cx, cy, cz], r: Math.sqrt(r2), pos, nor, col, uv }, [pos.buffer, nor.buffer, col.buffer, uv.buffer]];
}

function kaart(W, H, f) {
  const px = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) {
    const th = (j + .5) / H * Math.PI, y = -Math.cos(th), s = Math.sin(th);
    for (let i = 0; i < W; i++) { const ph = (i + .5) / W * 2 * Math.PI; f(-Math.cos(ph) * s, y, Math.sin(ph) * s, px, (j * W + i) * 4); }
  }
  return px;
}

onmessage = e => {
  const m = e.data, b = m.b;
  if (m.t === 'stuk') { const [r, tr] = stuk(m); postMessage({ id: m.id, ...r }, tr); return; }
  let px, W = 512, H = 256;
  if (m.t === 'bol') {
    const t = T(b);
    px = kaart(W, H, (x, y, z, p, i) => {
      const h = t.hoogte(x, y, z, 2500), e = .012, hx = t.hoogte(x + e, y, z, 2500), hy = t.hoogte(x, y + e, z, 2500), s = klem(((h - hx) + (h - hy) * .6) / (b.R * e) * 2.2, -.5, .5);
      const C = t.kleur(x, y, z, h, 0), k = 1 + s; p[i] = byte(C[0] * k); p[i + 1] = byte(C[1] * k); p[i + 2] = byte(C[2] * k); p[i + 3] = C[3] * 255;
    });
  } else if (m.t === 'wolk') {
    W = 1024; H = 512; const { fbm, n } = maakRuis(b.seed + 77), dek = b.wolken;
    px = kaart(W, H, (x, y, z, p, i) => {
      const w = fbm(x * 2.2, y * 3.2, z * 2.2, 3), q = fbm(x * 3.2 + w * 1.6, y * 5 + w, z * 3.2 - w * 1.4, 7);
      const a = glad(.12 - dek * .5, .5 - dek * .3, q + .25 * w); p[i] = p[i + 1] = p[i + 2] = 200 + 55 * glad(0, .5, q); p[i + 3] = a * 255;
    });
  } else {
    W = 1024; H = 512; const { fbm, n } = maakRuis(b.seed), K = b.kleuren.banden;
    const storm = [n(1, 2, 3) * 3, n(4, 5, 6) * .35, .16 + .1 * n(7, 8, 9)];
    px = kaart(W, H, (x, y, z, p, i) => {
      const w = fbm(x * 3, y * 9, z * 3, 5) * .11 + fbm(x * 9, y * 26, z * 9, 4) * .035; let ph = Math.atan2(z, x), dx = Math.atan2(Math.sin(ph - storm[0]), Math.cos(ph - storm[0])), dy = (y - storm[1]) * 2.1;
      const d = Math.sqrt(dx * dx + dy * dy) / storm[2], draai = Math.exp(-d * d);
      let q = (y + w * (1 - Math.abs(y) * .6) + draai * .13 * Math.sin(d * 5 + ph)) * 5.2 + 40 + n(0, y * 7, 0) * .8;
      const a = Math.floor(q), f = glad(.15, .85, q - a), A = K[a % K.length], B = K[(a + 1) % K.length], fijn = 1 + .22 * fbm(x * 14, y * 60, z * 14, 4), st = glad(.35, .9, draai) * .7, S = b.kleuren.storm;
      for (let c = 0; c < 3; c++) { let v = (A[c] + (B[c] - A[c]) * f) * fijn; v += (S[c] - v) * st; p[i + c] = byte(v); } p[i + 3] = 255;
    });
  }
  postMessage({ id: m.id, W, H, px }, [px.buffer]);
};

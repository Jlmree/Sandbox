// Rekenwerker: maakt terreinstukken en planeetkaarten buiten de tekenlus om.
import { maakTerrein, maakRuis, rng, kubus, klem, glad } from './wereld.js';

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
  // schaduw van bergen: kijk vanaf een grof rooster richting de zon
  const Z = b.zon || [1, 0, 0], K = 18, sd = new Float32Array(K * K), ho = new Float32Array(K * K); for (let j = 0, i = 0; j < K; j++) for (let k = 0; k < K; k++, i++) {
    const q = Math.min(1 + j * 2, M - 2) * M + Math.min(1 + k * 2, M - 2), dx = D[q * 3], dy = D[q * 3 + 1], dz = D[q * 3 + 2], mu = dx * Z[0] + dy * Z[1] + dz * Z[2], r0 = R + H[q]; let s = 1; if (mu < -.12) s = 0; else if (mu < .8) { let t = Math.max(st * 2.2, 14); for (let a = 0; a < 11 && s > 0; a++) { const px = dx * r0 + Z[0] * t, py = dy * r0 + Z[1] * t, pz = dz * r0 + Z[2] * t, l = Math.sqrt(px * px + py * py + pz * pz), hr = l - R; if (hr > b.amp * 1.3 + 400) break; const g = T(b).hoogte(px / l, py / l, pz / l, Math.max(st, t * .16)); s = Math.min(s, klem((hr - g + 3 + st * .6) / (t * .045 + st * .5) + .35, 0, 1)); t *= 1.75; } } sd[i] = s;
    const w = 5, jj = klem(1 + j * 2, 1 + w, M - 2 - w), kk = klem(1 + k * 2, 1 + w, M - 2 - w); ho[i] = klem(.5 + ((H[(jj - w) * M + kk] + H[(jj + w) * M + kk] + H[jj * M + kk - w] + H[jj * M + kk + w]) / 4 - H[jj * M + kk]) / (st * w) * 1.5, 0, 1); }
  const pos = new Float32Array(M * M * 3), lic = new Uint8Array(M * M * 4), nor = new Int8Array(M * M * 4), col = new Uint8Array(M * M * 4), uv = new Float32Array(M * M * 2);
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
    { const a = (kk - 1) / 2, b_ = (jj - 1) / 2, X = Math.min(a | 0, K - 2), Y = Math.min(b_ | 0, K - 2), f = Math.min(a - X, 1), g = Math.min(b_ - Y, 1), m2 = A => (A[Y * K + X] * (1 - f) + A[Y * K + X + 1] * f) * (1 - g) + (A[Y * K + K + X] * (1 - f) + A[Y * K + K + X + 1] * f) * g; lic[i * 4] = m2(sd) * 255; lic[i * 4 + 1] = (1 - m2(ho)) * 255; }
    uv[i * 2] = ou + (kk - 1) * stap * R; uv[i * 2 + 1] = ov + (jj - 1) * stap * R;
  }
  return [{ m: [cx, cy, cz], r: Math.sqrt(r2), pos, nor, col, uv, lic }, [lic.buffer, pos.buffer, nor.buffer, col.buffer, uv.buffer]];
}

function kaart(W, H, f) {
  const px = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) {
    const th = (j + .5) / H * Math.PI, y = -Math.cos(th), s = Math.sin(th);
    for (let i = 0; i < W; i++) { const ph = (i + .5) / W * 2 * Math.PI; f(-Math.cos(ph) * s, y, Math.sin(ph) * s, px, (j * W + i) * 4); }
  }
  return px;
}

// Versleten oppervlak: kleur (alfa = lak, dus kleurbaar), reliëf en ruwheid/metaal. Naadloos herhaalbaar.
function lak(m) {
  const n = m.n, q = n * n, s = m.stijl, r = rng(m.seed), w = n - 1;
  const veld = (p, oct, gain) => { const F = new Float32Array(q); let a = 1, t = 0; for (let o = 0; o < oct && p <= n / 2; o++, p *= 2, a *= gain) { t += a; const g = Float32Array.from({ length: p * p }, () => r() * 2 - 1), X0 = new Uint16Array(n), X1 = new Uint16Array(n), W = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / n * p, k = x | 0, f = x - k; X0[i] = k; X1[i] = (k + 1) % p; W[i] = f * f * (3 - 2 * f); } for (let j = 0; j < n; j++) { const a0 = X0[j] * p, a1 = X1[j] * p, v = W[j]; for (let i = 0; i < n; i++) { const u = W[i], c = g[a0 + X0[i]], d = g[a1 + X0[i]]; F[j * n + i] += a * ((c + (g[a0 + X1[i]] - c) * u) * (1 - v) + (d + (g[a1 + X1[i]] - d) * u) * v); } } } for (let i = 0; i < q; i++) F[i] /= t * .62; return F; };
  const A = veld(5, 8, .62), G = veld(3, 6, .6), D = veld(24, 6, .72), H = new Float32Array(q), naad = new Float32Array(q), nagel = new Float32Array(q), tint = new Float32Array(q).fill(1), kras = new Float32Array(q);
  if (s.platen) { // onregelmatige beplating met naden en klinknagels
    const e = n / 1024, deel = (x, y, b, h, d) => { if (d && (b > n * .2 || h > n * .2) && (d > 2 || r() < .7)) { if (b > h * (.7 + r() * .6)) { const k = b * (.3 + r() * .4) | 0; deel(x, y, k, h, d - 1); deel(x + k, y, b - k, h, d - 1); } else { const k = h * (.3 + r() * .4) | 0; deel(x, y, b, k, d - 1); deel(x, y + k, b, h - k, d - 1); } return; }
      const t = .8 + r() * .36, hg = (r() - .5) * 1.6, br = 3 * e, st = (22 + r() * 16) * e, ng = r() < .72; for (let j = 0; j < h; j++) for (let i = 0; i < b; i++) { const k = (y + j) * n + x + i, f = Math.min(i, j, b - 1 - i, h - 1 - j); tint[k] = t; H[k] += hg; if (f < br * 3) naad[k] = Math.max(naad[k], 1 - f / (br * 3)); }
      if (ng) { const R = 5.2 * e, zet = (X, Y) => { for (let j = -R - 1 | 0; j <= R + 1; j++) for (let i = -R - 1 | 0; i <= R + 1; i++) { const d = Math.hypot(i, j) / R; if (d < 1.35) { const k = ((Y + j) & w) * n + ((X + i) & w); if (d < 1) nagel[k] = Math.sqrt(1 - d * d); else naad[k] = Math.max(naad[k], .55); } } }; for (let i = st; i < b - st * .6; i += st) { zet(x + i | 0, y + 13 * e | 0); zet(x + i | 0, y + h - 13 * e | 0); } for (let j = st; j < h - st * .6; j += st) { zet(x + 13 * e | 0, y + j | 0); zet(x + b - 13 * e | 0, y + j | 0); } } };
    deel(0, 0, n, n, 5);
  }
  for (let i = 0; i < s.krassen; i++) { let x = r() * n, y = r() * n, h = r() * 6.283; const l = (8 + r() * r() * 260) * n / 1024, a = .35 + r() * .75, br = r() < .15 ? 2 : 1, kr = (r() - .5) * .006; for (let k = 0; k < l; k++) { x += Math.cos(h); y += Math.sin(h); h += kr; for (let z = 0; z < br; z++) { const p = ((y + z) & w) * n + (x & w); kras[p] = Math.max(kras[p], a * Math.min(1, (l - k) / 12)); } } }
  const kaal = new Float32Array(q), roest = new Float32Array(q), loop = new Float32Array(q);
  for (let k = 0; k < q; k++) { const v = A[k] * .8 + D[k] * .3 + naad[k] * .3 + nagel[k] * .16 + kras[k] * .52; kaal[k] = glad(s.grens, s.grens + .055, v); roest[k] = glad(-.12, .3, G[k] + D[k] * .5 + (s.roest - .5) * 1.4); }
  for (let i = 0; i < n; i++) { let v = 0; const kans = .35 + .65 * r(); for (let j = 2 * n - 1; j >= 0; j--) { const k = (j & w) * n + i; v = Math.max(v * .9935, kaal[k] * roest[k] * kans); if (j < n) loop[k] = v; } }
  const col = new Uint8Array(q * 4), nor = new Uint8Array(q * 4), orm = new Uint8Array(q * 4), K = s.kleur || [.62, .61, .58], b1 = v => klem(v * 255, 0, 255);
  for (let k = 0; k < q; k++) {
    const ka = kaal[k], ro = roest[k], vuil = klem(naad[k] * .75 + glad(.0, .75, -G[k] + D[k] * .3) * s.vuil, 0, 1), lp = loop[k] * (1 - ka) * s.loop; let l = tint[k] * (1 + .16 * D[k] + .1 * A[k]) * (1 - vuil * .62); const mt = .5 + .16 * D[k], rv = .75 + .5 * D[k];
    const R0 = .42 * rv + .06, R1 = .2 * rv + .02, R2 = .09 * rv; for (let c = 0; c < 3; c++) { let v = K[c] * l; v += ([.34, .17, .08][c] * rv - v) * lp * .8; const kl = mt * [1, .97, .92][c] * (1 - vuil * .4), rr = [R0, R1, R2][c]; col[k * 4 + c] = b1(v + (kl + (rr - kl) * ro - v) * ka); }
    col[k * 4 + 3] = b1((1 - ka) * (1 - lp * .75)); H[k] += (1 - ka) * 2.2 + ka * ro * D[k] * 3.2 - naad[k] * 4.2 + nagel[k] * 5 + A[k] * s.bult + D[k] * s.korrel;
    orm[k * 4] = 255; orm[k * 4 + 1] = b1((s.ruw + .14 * D[k] + vuil * .22) * (1 - ka) + ka * (.34 + ro * .6 + .15 * D[k])); orm[k * 4 + 2] = b1(ka * (1 - ro) * .95); orm[k * 4 + 3] = 255;
  }
  const z = s.diep * n / 1024; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, dx = (H[j * n + ((i + 1) & w)] - H[j * n + ((i - 1) & w)]) * z, dy = (H[((j + 1) & w) * n + i] - H[((j - 1) & w) * n + i]) * z, l = 1 / Math.sqrt(dx * dx + dy * dy + 1); nor[k * 4] = 127.5 - dx * l * 127; nor[k * 4 + 1] = 127.5 - dy * l * 127; nor[k * 4 + 2] = 127.5 + l * 127; nor[k * 4 + 3] = 255; }
  return { col, nor, orm };
}

onmessage = e => {
  const m = e.data, b = m.b; if (m.t === 'lak') { const r = lak(m); postMessage({ id: m.id, n: m.n, ...r }, [r.col.buffer, r.nor.buffer, r.orm.buffer]); return; }
  if (m.t === 'stuk') { const [r, tr] = stuk(m); postMessage({ id: m.id, ...r }, tr); return; }
  let px, W = m.W || 512, H = W / 2;
  if (m.t === 'bol') {
    const t = T(b);
    px = kaart(W, H, (x, y, z, p, i) => {
      const h = t.hoogte(x, y, z, 2500), e = .012, hx = t.hoogte(x + e, y, z, 2500), hy = t.hoogte(x, y + e, z, 2500), s = klem(((h - hx) + (h - hy) * .6) / (b.R * e) * 1.8, -.35, .35);
      const C = t.kleur(x, y, z, h, Math.min(.3, Math.hypot(h - hx, h - hy) / (b.R * e) * .35)), k = 1 + s; p[i] = byte(C[0] * k); p[i + 1] = byte(C[1] * k); p[i + 2] = byte(C[2] * k); p[i + 3] = C[3] * 255;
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

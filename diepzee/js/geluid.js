// Zacht geluid, helemaal ter plekke gemaakt.
let c, uitg, laag, filt, aan = true;
export const zetGeluid = v => { aan = v; if (uitg) uitg.gain.setTargetAtTime(v ? 0.5 : 0, c.currentTime, 0.1); };
export function wek() {
  if (c) { if (c.state === 'suspended' && !document.hidden) c.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try {
    c = new AC(); uitg = c.createGain(); uitg.gain.value = aan ? 0.5 : 0; uitg.connect(c.destination);
    const b = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = b.getChannelData(0); let v = 0;
    for (let i = 0; i < d.length; i++) { v = v * 0.985 + (Math.random() * 2 - 1) * 0.06; d[i] = v; }
    for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[d.length - 4000 + i] * (1 - k); }
    const r = c.createBufferSource(); r.buffer = b; r.loop = true; r.loopEnd = 4 - 4000 / c.sampleRate;
    filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 900; laag = c.createGain(); laag.gain.value = 0.25; r.connect(filt).connect(laag).connect(uitg); r.start();
    for (const [f, g] of [[55, 0.05], [82.6, 0.035], [110.4, 0.02]]) { const o = c.createOscillator(), q = c.createGain(), l = c.createOscillator(), lg = c.createGain(); o.frequency.value = f; q.gain.value = g; l.frequency.value = 0.05 + f / 2000; lg.gain.value = g * 0.6; l.connect(lg).connect(q.gain); o.connect(q).connect(uitg); o.start(); l.start(); }
  } catch { c = null; }
}
export const diepte = m => { if (filt) filt.frequency.setTargetAtTime(Math.max(130, 900 - m * 7), c.currentTime, 0.5); };
function toon(f, na, duur, vol, type = 'sine', naar) {
  if (!c || !aan || c.state !== 'running') return; const t = c.currentTime + na, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (naar) o.frequency.exponentialRampToValueAtTime(naar, t + duur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + duur); o.connect(g).connect(uitg); o.start(t); o.stop(t + duur + 0.05);
}
const LAD = [523, 587, 659, 784, 880, 1047, 1175, 1319]; let trap = 0, vorig = 0;
export const G = {
  tik: () => toon(260 + Math.random() * 120, 0, 0.09, 0.07, 'sine', 620),
  pak: () => { const n = performance.now(); trap = n - vorig < 1400 ? Math.min(7, trap + 1) : 0; vorig = n; toon(LAD[trap], 0, 0.3, 0.1, 'triangle'); toon(LAD[trap] * 2, 0.03, 0.25, 0.03); },
  koop: () => { toon(392, 0, 0.12, 0.1, 'triangle'); toon(587, 0.07, 0.2, 0.1, 'triangle'); },
  groot: () => [523, 659, 784, 1047].forEach((f, i) => toon(f, i * 0.09, 0.6, 0.1, 'triangle')),
  duik: () => { toon(300, 0, 0.5, 0.12, 'sine', 70); for (let i = 0; i < 7; i++) toon(300 + Math.random() * 500, 0.1 + i * 0.07, 0.1, 0.05, 'sine', 900); },
  boven: () => [392, 523, 659].forEach((f, i) => toon(f, i * 0.07, 0.35, 0.09, 'triangle')),
  alarm: () => { toon(440, 0, 0.12, 0.09, 'triangle'); toon(440, 0.18, 0.12, 0.09, 'triangle'); },
  mis: () => toon(220, 0, 1.1, 0.14, 'triangle', 60),
};
export const slaap = v => { if (c) v ? c.suspend() : c.resume(); };

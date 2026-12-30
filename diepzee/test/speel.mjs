// Testspeler: node test/speel.mjs [tikken per seconde] — laat zien hoe snel je vooruitkomt.
import { Spel, UP, PLOEG, COMP, KEUZES } from '../js/logic.js';
for (const tps of process.argv[2] ? [+process.argv[2]] : [0.3, 2, 6]) {
  const g = new Spel(); let t = 0, tk = 0, log = [], vorige = 0, ex = {}, bw = 0; const dt = 0.1;
  const koop = () => {
    for (;;) {
      const o = [];
      for (const k in UP) o.push([g.prijsUp(k) * ({ pak: g.nodig || g.maxm / g.snel * 1.35 > g.o2max ? 2.5 : 0.7, fles: g.maxm / g.snel * 1.35 > g.o2max ? 0.6 : 3, hand: 2 / Math.max(tps, .5), lamp: 1.2, vin: 1.1 }[k]), () => g.koopUp(k), k]);
      for (const k in PLOEG) if (g.s.rec >= PLOEG[k].rec) o.push([g.prijsPl(k) * 1.1, () => g.koopPl(k), k]);
      if (!g.s.comp) o.push([COMP, () => g.koopComp(), 'comp']);
      o.sort((a, b) => a[0] - b[0]); if (!o[0][1]()) break;
    }
  };
  while (t < 6 * 3600 && !g.s.poort) {
    t += dt; g.stap(dt); tk += tps * dt;
    while (tk >= 1) { tk--; const y = g.m * 8, b = g.buit.find(b => !b.weg && Math.abs(b.y - y) < 120); g.tik(b ? b.x : g.x, b ? b.y - 4 : y); }
    if (g.wrak && g.modus !== 'zoek') { if (g.lucht - g.zoekkost > g.nodig + 2) g.zoek(); else g.laat(); }
    if ((g.modus === 'neer' || g.modus === 'hang') && g.lucht < g.nodig + 2) g.omhoog();
    if (g.keuze) g.kies('b');
    if (g.modus === 'top') { koop(); g.duik(); }
    for (const e of g.ev) { if (e.bew) bw++; }
    g.ev.length = 0;
    for (const m of [30, 60, 120, 180, 250, 300, 399]) if (g.s.rec >= m && !ex[m]) { ex[m] = 1; log.push(`${m}m@${(t / 60).toFixed(1)}min`); }
  }
  console.log(tps + ' tik/s', log.join('  '), '| duiken', g.s.duiken, 'black-outs', bw, JSON.stringify(g.s.up), JSON.stringify(g.s.ploeg), 'ps', g.ps | 0);
}

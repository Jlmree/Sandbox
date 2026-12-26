// Verhaal, goederen, verbeteringen en opdrachten.
import { hash, rng } from './wereld.js';
import { VAST, rond, ster, maakStelsel, cel, CEL, ECON, SOORT } from './heelal.js';

export const GOED = {
  water: { n: 'Water', p: 14, k: '#6cc4ff' }, voedsel: { n: 'Voedsel', p: 32, k: '#a8d070' }, erts: { n: 'Erts', p: 48, k: '#c08a62' }, machines: { n: 'Machines', p: 135, k: '#9aa8b0' }, metaal: { n: 'Zeldzaam metaal', p: 165, k: '#ffd070' },
  medicijn: { n: 'Medicijnen', p: 225, k: '#ff8f9c' }, bio: { n: 'Biomonsters', p: 190, k: '#7dffa8' }, kristal: { n: 'Kristal', p: 240, k: '#c79bff' }, luxe: { n: 'Luxegoederen', p: 330, k: '#ffb3e0' },
};
const FAC = { akker: { water: .8, voedsel: .55, erts: 1.2, machines: 1.4, metaal: 1.05, medicijn: 1.3, bio: 1.1, kristal: 1, luxe: 1.2 }, mijn: { water: 1.5, voedsel: 1.5, erts: .55, machines: 1.25, metaal: .65, medicijn: 1.2, bio: .9, kristal: .8, luxe: 1.15 }, fabriek: { water: 1.2, voedsel: 1.3, erts: 1.5, machines: .6, metaal: 1.35, medicijn: 1, bio: .95, kristal: 1.15, luxe: .75 }, kennis: { water: 1.1, voedsel: 1.25, erts: 1, machines: 1.1, metaal: 1.2, medicijn: .65, bio: 1.6, kristal: 1.5, luxe: 1.25 } };
export function prijs(st, g, koop) { const r = rng(hash(st.seed, g)); return Math.max(1, Math.round(GOED[g].p * FAC[st.econ][g] * (.88 + .24 * r()) * (koop ? 1.05 : .95))); }
export const verkoopt = (st, g) => FAC[st.econ][g] < 1.12 && g !== 'bio';

export const UPG = {
  sprong: { n: 'Sprongmotor', u: ['18 lichtjaar', '28 lichtjaar', '45 lichtjaar', '75 lichtjaar'], v: [18, 28, 45, 75], p: [1800, 6500, 19000] },
  tank: { n: 'Brandstoftank', u: ['100 ton', '150 ton', '220 ton', '320 ton'], v: [100, 150, 220, 320], p: [900, 3200, 9000] },
  ruim: { n: 'Laadruim', u: ['12 vakken', '24 vakken', '44 vakken', '80 vakken'], v: [12, 24, 44, 80], p: [1200, 4500, 14000] },
  motor: { n: 'Hoofdmotor', u: ['Standaard', '35% sneller', '80% sneller', '2,5 keer zo snel'], v: [1, 1.35, 1.8, 2.5], p: [1500, 5000, 15000] },
  scan: { n: 'Scanner', u: ['Standaard', 'Data 40% meer waard', 'Data 2 keer zoveel waard', 'Data 3 keer zoveel waard'], v: [1, 1.4, 2, 3], p: [1100, 4200, 12000] },
  romp: { n: 'Rompplaten', u: ['Standaard', '40% sterker', '2 keer zo sterk', '3 keer zo sterk'], v: [1, 1.4, 2, 3], p: [800, 2800, 8000] },
  kanon: { n: 'Boordkanon', u: ['Oud maar het schiet', '45% meer schade', '2 keer zoveel schade', '3 keer zoveel schade'], v: [1, 1.45, 2, 3], p: [1300, 4800, 13500] },
  rover: { n: 'Rover', u: ['65 km/u', '90 km/u, meer grip', '120 km/u, sterke stuwer', '160 km/u, dubbele opbrengst'], v: [18, 25, 33, 44], p: [700, 2600, 7500] },
};

// ---------- vaste plekken van het verhaal, afgeleid uit het sterrenstelsel zelf ----------
export function legVast() {
  const W = {}, bezet = new Set(), leg = (s, o) => { Object.assign(s, VAST[s.id] = { ...VAST[s.id], ...o }); bezet.add(s.id); return s; };
  const mid = { x: 18600, y: 26, z: 5200 };
  const zoek = (van, min, max, f) => { for (const [s, d] of rond(van, max, true)) if (d >= min && !bezet.has(s.id) && !'ZNR'.includes(s.k)) { const S = maakStelsel(s, true), r = f(S, s); if (r) return [s, S, r]; } throw Error('geen plek voor het verhaal'); };
  const vast = b => !b.gas && !b.ouder;
  let [s, S, p] = zoek(mid, 0, 70, (S, s) => 'GFK'.includes(s.k) && S.lichamen.find(b => b.soort === 'levend' && vast(b) && b.wolken && b.R > 60e3) && S.lichamen.length > 4 && S.lichamen.find(b => b.soort === 'levend' && vast(b) && b.wolken));
  W.s0 = leg(s, { naam: 'Aurelia', station: 'Haven Lindt', econ: 'akker', thuis: p.id }); W.p0 = p.id;
  [s, S, p] = zoek(W.s0, 6, 17, S => S.lichamen.find(b => b.soort === 'ijs') && S.lichamen.find(vast) && S.lichamen.find(b => b.soort === 'ijs')); W.s1 = leg(s, { station: 'Kade Morel', econ: 'kennis' }); W.p1 = p.id;
  [s, S, p] = zoek(W.s1, 6, 40, S => S.lichamen.find(b => b.soort === 'woest' && vast(b))); W.s2 = leg(s, {}); W.p2 = p.id;
  [s, S, p] = zoek(W.s2, 6, 45, S => S.lichamen.find(b => b.gas && b.ring)); W.s3 = leg(s, {}); W.p3 = p.id;
  [s, S, p] = zoek(W.s3, 6, 50, S => S.lichamen.find(b => b.soort === 'lava' && vast(b))); W.s4 = leg(s, {}); W.p4 = p.id;
  const c = rond(W.s4, 60, true).find(([q, d]) => d > 22 && !bezet.has(q.id)); W.s5 = leg(c[0], { naam: 'De Stille Put', k: 'Z' }); return W;
}
// stappen: soort plek (rover), dok, scan (ruimte), lever (goederen), bij (aankomen)
export const STAPPEN = [
  { k: 'plek', s: 's0', p: 'p0', v: 'sonde', knop: 'Zwarte doos pakken', t: 'Land bij de neergestorte sonde en haal de zwarte doos op', begin: ['Bes', 'Kapitein. Ik ben Bes, de boordcomputer van de Ekster. Half het schip is roest en de andere helft is tape. Het was van Roos Terhaar, tot ze twaalf jaar geleden verdween.', 'Vannacht begon een sonde van haar te zenden. Hij ligt op de planeet voor ons. Tik op Automatisch, dan breng ik ons erheen.'], klaar: ['Bes', 'De doos is heel. Er staat een bericht op, maar het is versleuteld. Okke op Haven Lindt kende Roos goed.'], cr: 400 },
  { k: 'dok', s: 's0', t: 'Breng de zwarte doos naar Okke op Haven Lindt', klaar: ['Okke Brandsma, havenmeester', 'Lieve hemel. Dat is haar zegel. Roos tekende kaarten van plekken waar niemand durfde te kijken.', 'Dit slot krijg ik niet open. Noor Idrissi op Kade Morel wel. Hier, een voorschot. Kijk uit voor de Kraaien, piraten. Die trekken je zo uit je vaart. Een beter kanon is geen weggegooid geld.'], cr: 900 },
  { k: 'dok', s: 's1', t: 'Spring naar Kade Morel en zoek Noor Idrissi op', klaar: ['Noor Idrissi, onderzoeker', 'Een doos van Roos? Ze was mijn leermeester. Het slot werkt op trilling, ik heb drie kristallen nodig om het na te bootsen.', 'Er is hier een ijswereld waar ze gewoon aan de oppervlakte liggen. Neem je rover mee.'], cr: 300 },
  { k: 'lever', s: 's1', g: 'kristal', n: 3, t: 'Verzamel 3 kristallen met de rover en breng ze naar Kade Morel', bij: 'p1', klaar: ['Noor Idrissi, onderzoeker', 'Daar gaat hij open. Het is een kaart met drie bakens. Roos schrijft: "Ze zingen naar elkaar. Zet ze aan, dan hoor je waarheen."', 'Het eerste staat in een woestijn. De Kraaien zoeken er ook naar. Twee van mijn mensen zijn niet teruggekomen.'], cr: 1500 },
  { k: 'plek', s: 's2', p: 'p2', v: 'baken', knop: 'Baken wekken', t: 'Vind het eerste baken op de woestijnwereld', klaar: ['Bes', 'Hoort u dat? Eén toon, heel laag. Dit baken is ouder dan elke haven die ik ken. Roos heeft het niet gebouwd. Ze heeft het gevonden.'], cr: 2000 },
  { k: 'scan', s: 's3', p: 'p3', v: 'wrak', t: 'Onderzoek het signaal bij de ringen van de gasreus', klaar: ['Bes', 'Het is de Wulp, het zusterschip van de Ekster. Kapotgeschoten, met vier doden aan boord. De reddingssloep is weg en het logboek stopt met één zin: "Ze zijn niet weg, ze wachten."', 'Het tweede baken stond aan boord en zingt al. En kapitein, er komen schepen op ons af.'], cr: 2600, kraaien: 2 },
  { k: 'plek', s: 's4', p: 'p4', v: 'baken', knop: 'Baken wekken', t: 'Wek het derde baken op de lavawereld', klaar: ['Noor Idrissi, onderzoeker', 'Drie tonen, en samen vormen ze een richting. Kapitein, ze wijzen naar een zwart gat. De Stille Put.', 'Roos heeft daar twaalf jaar op iemand gewacht. Tank goed voor je gaat. De Kraaien hebben die tonen ook gehoord.'], cr: 3500 },
  { k: 'bij', s: 's5', t: 'Reis naar De Stille Put', klaar: ['Roos Terhaar', 'Ekster? Ben jij dat, oud wrak? Dan heeft iemand de moeite genomen om te luisteren.', 'Dicht bij de Put loopt de tijd trager. Voor mij zijn het elf dagen geweest. De bakens zijn een uitnodiging: hun bouwers zijn de Put in gegaan, en ze hebben de deur opengelaten.', 'Eén vraag, kapitein, en ik laat hem aan jou. Vertellen we het iedereen, of houden we de deur nog even voor onszelf?'], keuze: [['Vertel het iedereen', 'De bakens zingen nu op elke frequentie. Binnen een week zijn er veertig schepen onderweg. Okke heeft de haven laten vlaggen, en Noor huilt en lacht tegelijk. Roos heeft uw tank gevuld.', 12000], ['Houd het geheim', 'Roos knikt. "Dan zijn wij de portiers." Ze geeft u haar oude kaarten: duizend plekken die op geen enkele andere kaart staan. En ze heeft uw tank gevuld.', 9000]], cr: 0 },
];
export const NA = 'Het verhaal van Roos is rond. Het heelal is nog lang niet op.';

export function opdrachten(st, S, beurt) {
  const r = rng(hash(st.id, beurt, 3)), uit = [], id = i => st.id + '/' + beurt + '/' + i, buur = rond(S.ster, 24).slice(1, 34).map(([s, d]) => ({ s, d })).filter(q => q.d > 3 && q.s.k !== 'Z');
  const metS = []; for (const q of buur) { if (metS.length > 3) break; const T = maakStelsel(q.s); if (T.stations.length) metS.push([q, T.stations[0]]); }
  for (let i = 0; i < Math.min(2, metS.length); i++) { const [q, d] = metS[(r() * metS.length) | 0], n = 1 + (r() * 3 | 0); if (uit.some(o => o.ster === q.s.id)) continue; const w = ['reserveonderdelen', 'post', 'zaaigoed', 'medische monsters', 'een ingepakte piano', 'laboratoriummuizen'][r() * 6 | 0]; uit.push({ id: id('b' + i), k: 'bezorg', ster: q.s.id, st: d.id, n, cr: Math.round((260 + q.d * 34) * (.9 + r() * .5) + n * 60), t: `Bezorg ${w} bij ${d.naam}`, sub: `${q.s.naam}, ${q.d.toFixed(1).replace('.', ',')} lichtjaar, ${n} ${n > 1 ? 'vakken' : 'vak'}` }); }
  const so = ['maan', 'woest', 'ijs', 'lava', 'gas'][r() * 5 | 0], n = 2 + (r() * 2 | 0); uit.push({ id: id('s'), k: 'scan', soort: so, n, nu: 0, cr: 420 * n + (r() * 300 | 0), t: `Scan ${n} keer: ${SOORT[so].toLowerCase()}`, sub: 'Overal, zolang de wereld nog niet gescand is' });
  if (metS.length) { const [q] = metS[(r() * metS.length) | 0], a = 1 + (r() * 3 | 0); uit.push({ id: id('j'), k: 'jacht', ster: q.s.id, n: a, nu: 0, cr: 500 + a * 480, t: `Haal ${a > 1 ? a + ' Kraaien' : 'een Kraai'} neer bij ${q.s.naam}`, sub: `${q.d.toFixed(1).replace('.', ',')} lichtjaar. Ze wachten je op` }); }
  const g = ['kristal', 'metaal', 'bio', 'erts'][r() * 4 | 0], m = 2 + (r() * 4 | 0); uit.push({ id: id('l'), k: 'lever', g, n: m, st: st.id, ster: S.ster.id, cr: Math.round(GOED[g].p * m * (1.9 + r() * .7)), t: `Lever ${m} keer ${GOED[g].n.toLowerCase()}`, sub: `Terugbrengen naar ${st.naam}` }); return uit;
}

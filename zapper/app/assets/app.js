'use strict';
/* Zapper: de bediening. Al het netwerkverkeer loopt via Native (zie Net.java). */
const DIENSTEN = [
  // ids: van nieuw naar oud, uit de bekende lijst met Samsung-app-codes
  {id:'nlziet',    naam:'NLZIET',      kleur:'#a3215f', ids:'3202012022421', zoek:/nl\s?ziet/i, aan:true},
  {id:'videoland', naam:'Videoland',   kleur:'#b3261e', ids:'3201810017074', zoek:/videoland/i, aan:true},
  {id:'viaplay',   naam:'Viaplay',     kleur:'#6a3fb5', ids:'11111300404', zoek:/viaplay/i, aan:true},
  {id:'npo',       naam:'NPO Start',   kleur:'#a8480c', ids:'3201706014250', zoek:/npo/i},
  {id:'netflix',   naam:'Netflix',     kleur:'#8f1018', ids:'3201907018807,11101200001', zoek:/^netflix/i, vormen:['m={URL}&source_type=4','{ID}']},
  {id:'disney',    naam:'Disney+',     kleur:'#1c4aa0', ids:'3201901017640,3202009021709,3202204027038', zoek:/^disney/i},
  {id:'prime',     naam:'Prime Video', kleur:'#0f6a96', ids:'3201910019365,3201512006785', zoek:/prime video/i},
  {id:'hbo',       naam:'HBO Max',     kleur:'#4a3a9c', ids:'3202301029760', zoek:/^(hbo\s*)?max\b/i},
];
const VORMEN = ['{URL}', '{ID}'];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const wacht = ms => new Promise(r => setTimeout(r, ms));
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const I = {
  kijk:'<path d="M3 5h18v12H3zM8 21h8M10 8.500l4 2.500-4 2.500z"/>', ab:'<rect x="7" y="2" width="10" height="20" rx="3"/><circle cx="12" cy="8" r="2"/><path d="M10.500 14h.01M13.500 14h.01M10.500 17.500h.01M13.500 17.500h.01"/>',
  inst:'<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>', uit:'<path d="M12 3v8M6.500 6.500a8 8 0 1 0 11 0"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>',
  op:'<path d="M6 15l6-6 6 6"/>', neer:'<path d="M6 9l6 6 6-6"/>', li:'<path d="M15 6l-6 6 6 6"/>', re:'<path d="M9 6l6 6-6 6"/>', terug:'<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>',
  huis:'<path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6"/>', speel:'<path d="M4 5l8 7-8 7zM16 5v14M20 5v14"/>', plus:'<path d="M12 5v14M5 12h14"/>', min:'<path d="M5 12h14"/>', stil:'<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>',
  ster:'<path d="M12 3l2.700 5.800 6.300.8-4.600 4.400 1.200 6.300L12 17.200 6.400 20.300l1.200-6.300L3 9.600l6.300-.8z"/>', vooruit:'<path d="M4 6l7 6-7 6zM13 6l7 6-7 6z"/>', achteruit:'<path d="M20 6l-7 6 7 6zM11 6l-7 6 7 6z"/>', menu:'<path d="M5 7h14M5 12h14M5 17h14"/>',
};
const ico = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

const tril = soort => { if (S.tril !== false) Native.buzz(soort || 'tik'); };

/* ---------- opslag ---------- */
let S = {tv:null, diensten:{}, fav:[], recent:[]};
try {
  const o = JSON.parse(localStorage.getItem('zapper') || '{}') || {}, ding = x => x && typeof x === 'object' && !Array.isArray(x);
  const lijst = x => (Array.isArray(x) ? x : []).filter(p => ding(p) && typeof p.titel === 'string' && typeof p.dienst === 'string');
  S = {...S, ...o, tv:ding(o.tv) && /^\d+\.\d+\.\d+\.\d+$/.test(o.tv.ip) ? o.tv : null, diensten:ding(o.diensten) ? o.diensten : {}, fav:lijst(o.fav), recent:lijst(o.recent)};
} catch (e) { /* begin leeg */ }
const bewaar = () => { try { localStorage.setItem('zapper', JSON.stringify(S)); } catch (e) { meld('Opslaan lukt niet: geheugen vol'); } };
/* instellingen per dienst: aan, ids, modus (test|link|stappen|open), vorm, stappen, toetsen */
const dienst = id => {
  const d = DIENSTEN.find(x => x.id === id), c = S.diensten[id] || {};
  // profielen: [{id, naam, stappen: hoe je het kiest, weg: hoe je daarna een titel zoekt}]; tot 1.9 was er één naamloos profiel
  const profielen = Array.isArray(c.profielen) ? c.profielen : Array.isArray(c.profiel) ? [{id:'p1', naam:'Profiel 1', stappen:c.profiel}] : [];
  return {vormen:VORMEN, modus:'test', vorm:0, stappen:null, toetsen:'', ...d, ...c, profielen};
};
const zetProfielen = (id, l) => zet(id, {profielen:l, profiel:null});
const zetProfiel = (id, pid, o) => zetProfielen(id, dienst(id).profielen.map(x => x.id === pid ? {...x, ...o} : x));
/* Zoekt de geleerde weg en het profiel van een favoriet op bij een zoekresultaat of 'laatst gekeken' */
const metWeg = p => { const f = S.fav.find(f => zelfde(f, p)) || {}; return {...p, stappen:f.stappen, na:f.na, prof:f.prof || p.prof}; };
const zet = (id, o) => { S.diensten[id] = {...(S.diensten[id] || {}), ...o}; bewaar(); };
const actief = () => DIENSTEN.map(d => dienst(d.id)).filter(d => d.aan);

/* ---------- verbinding ---------- */
let httpNr = 0, wsNr = 0, wsKlaar = null, status = 'uit', imeOpen = false;
const httpWacht = new Map();
const http = (m, u, body = '', t = 3000) => new Promise(r => { const n = ++httpNr; httpWacht.set(n, r); Native.http(n, m, u, body, t); });
const basis = () => `http://${S.tv.ip}:8001/api/v2/`;
function zetStatus(s) { status = s; tekenStatus(); }

function verbind() {
  if (!S.tv) return Promise.reject(new Error('Kies eerst je tv'));
  if (status === 'aan') return Promise.resolve();
  if (wsKlaar) return wsKlaar.p;
  const w = {}; w.p = new Promise((ok, nee) => { w.ok = ok; w.nee = nee; }); wsKlaar = w;
  zetStatus('bezig'); open(true);
  w.klok = setTimeout(() => { if (wsKlaar === w) { Native.wsClose(); klaar(new Error('Geen antwoord. Staat er op de tv een vraag om toestemming?')); } }, 35000);
  return w.p;
}
function open(tls) {
  if (wsKlaar) wsKlaar.tls = tls;
  const token = S.tv.token ? '&token=' + encodeURIComponent(S.tv.token) : '';
  Native.wsOpen(++wsNr, `${tls ? 'wss' : 'ws'}://${S.tv.ip}:${tls ? 8002 : 8001}/api/v2/channels/samsung.remote.control?name=${encodeURIComponent(b64('Zapper'))}${token}`, S.tv.pin || '');
}
/* Iemand sluit het scherm terwijl we nog wachten op de tv */
function breekAf() { if (wsKlaar) { Native.wsClose(); klaar(new Error('Gestopt')); } }
function klaar(fout) {
  const w = wsKlaar; wsKlaar = null; if (w) clearTimeout(w.klok);
  zetStatus(fout ? 'uit' : 'aan');
  if (w) fout ? w.nee(fout) : w.ok();
}
function bericht(t) {
  let m; try { m = JSON.parse(t); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;
  if (m.event === 'ms.channel.connect') {
    if (m.data && m.data.token) { S.tv.token = String(m.data.token); bewaar(); }
    klaar(); Native.wsSend(JSON.stringify({method:'ms.channel.emit', params:{event:'ed.installedApp.get', to:'host'}}));
  } else if (m.event === 'ms.channel.unauthorized') {
    delete S.tv.token; bewaar(); Native.wsClose();
    klaar(new Error('De tv weigert Zapper. Sta hem toe bij Instellingen > Verbindingen > Apparaatverbindingsbeheer.'));
  } else if (m.event === 'ms.channel.timeOut') { Native.wsClose(); klaar(new Error('Je hebt op de tv geen toestemming gegeven. Probeer het opnieuw.'));
  } else if (m.event === 'ed.installedApp.get') {
    // oudere tv's noemen hun eigen app-codes; die zijn beter dan onze lijst
    const apps = ((m.data && Array.isArray(m.data.data)) ? m.data.data : []).filter(a => a && typeof a.name === 'string');
    for (const d of DIENSTEN) { const a = apps.find(a => d.zoek.test(a.name)); if (a && /^[\w.]+$/.test(a.appId) && !(S.diensten[d.id] || {}).idsZelf) zet(d.id, {ids:String(a.appId)}); }
  } else if (m.event === 'ms.remote.imeStart') imeOpen = true;
  else if (m.event === 'ms.remote.imeEnd') imeOpen = false;
}
async function stuur(o) { await verbind(); if (!Native.wsSend(JSON.stringify(o))) { zetStatus('uit'); await verbind(); if (!Native.wsSend(JSON.stringify(o))) throw new Error('De tv is niet bereikbaar'); } }
const toets = k => stuur({method:'ms.remote.control', params:{Cmd:'Click', DataOfCmd:k, Option:'false', TypeOfRemote:'SendRemoteKey'}});
const tekst = t => stuur({method:'ms.remote.control', params:{Cmd:b64(t), DataOfCmd:'base64', TypeOfRemote:'SendInputString'}});

const info = async () => { const r = await http('GET', basis(), '', 2000); if (r.st !== 200) return null; try { return JSON.parse(r.body); } catch (e) { return null; } };
async function zorgAan(stap, stop) {
  let i = await info();
  if (i && (i.device || {}).PowerState !== 'standby') { await verbind(); return; }
  stap('Tv aanzetten');
  if (status === 'aan') { Native.wsClose(); zetStatus('uit'); }
  let gedrukt = false;
  for (let n = 0; n < 20; n++) {
    stop(); if (S.tv.mac && n % 4 === 0) Native.wake(S.tv.mac);
    await wacht(2000); i = await info();
    if (i && (i.device || {}).PowerState !== 'standby') { stap('Even wachten tot de tv klaar is'); await wacht(4000); await verbind(); return; }
    if (i && !gedrukt && n >= 1) { gedrukt = true; await toets('KEY_POWER'); }
  }
  throw new Error('De tv gaat niet aan. Zet hem met de gewone afstandsbediening aan en probeer opnieuw.');
}

/* ---------- apps op de tv ---------- */
const appUrl = id => basis() + 'applications/' + encodeURIComponent(id);
async function appStaat(id) { const r = await http('GET', appUrl(id)); if (r.st !== 200) return null; try { const j = JSON.parse(r.body); return j.visible ?? j.running ?? null; } catch (e) { return null; } }
const lanceer = (id, type, meta) => stuur({method:'ms.channel.emit', params:{event:'ed.apps.launch', to:'host', data:{appId:id, action_type:type, ...(meta ? {metaTag:meta} : {})}}});
/* Sluit de app en controleert of dat gelukt is. false = hij staat nog in beeld. */
async function sluitApp(d) {
  let dicht = true;
  for (const id of d.ids.split(',')) {
    const r = await http('GET', appUrl(id)); let j = null; try { if (r.st === 200) j = JSON.parse(r.body); } catch (e) { /* tv zegt niets */ }
    if (!j || !(j.visible || j.running)) continue;
    await http('DELETE', appUrl(id)); await wacht(1500);
    for (let n = 0; n < 3 && await appStaat(id); n++) await wacht(1000);
    if (j.visible !== false && await appStaat(id)) dicht = false;
  }
  return dicht;
}
/* Voor we zelf knoppen gaan indrukken moet de app echt opnieuw beginnen, anders drukken we op het verkeerde scherm. */
async function sluitZeker(d) { if (!await sluitApp(d)) { const e = new Error(`${d.naam} staat nog open op de tv. Sluit de app daar af en probeer het opnieuw.`); e.open = true; throw e; } }
async function openApp(d) {
  for (const id of d.ids.split(',')) { const r = await http('POST', appUrl(id)); if (r.st >= 200 && r.st < 300) return id; }
  const id = d.ids.split(',')[0]; await lanceer(id, 'DEEP_LINK'); await wacht(3500);
  if (await appStaat(id) === false) throw new Error(`${d.naam} start niet. Staat de app op je tv? Zo ja, pas de app-code aan bij Instellingen.`);
  return id;
}
const linkId = u => { try { const d = new URL(u).pathname.split('/').filter(Boolean); return d[d.length - 1] || ''; } catch (e) { return u; } };
async function openLink(d, url) {
  const meta = d.vormen[d.vorm % d.vormen.length].replace('{URL}', url).replace('{ID}', linkId(url));
  let onbekend = false;
  for (const id of d.ids.split(',')) {
    await lanceer(id, 'DEEP_LINK', meta);
    for (let n = 0; n < 4; n++) { await wacht(1500); const s = await appStaat(id); if (s) return true; if (s === null) { onbekend = true; break; } }
  }
  if (onbekend) return true;       // tv vertelt niet of de app draait; de kijker ziet het zelf
  await openApp(d); return false;  // tv negeerde de link: dan in elk geval de app
}

/* ---------- typen ---------- */
function rooster(rijen, titel) {
  // geeft de toetsen om een titel te typen op een letterbord, beginnend en eindigend op de eerste letter
  const r = rijen.toLowerCase().split('\n').map(x => x.trim()).filter(Boolean).map(x => [...x.replace(/\s+/g, '')]);
  if (!r.length) return [];
  const pos = {}; r.forEach((rij, y) => rij.forEach((c, x) => { if (!(c in pos)) pos[c] = [y, x]; }));
  const uit = []; let y = 0, x = 0;
  const ga = ([ny, nx]) => {
    const h = () => { while (x !== nx) { uit.push(x < nx ? 'KEY_RIGHT' : 'KEY_LEFT'); x += x < nx ? 1 : -1; } };
    const v = () => { while (y !== ny) { uit.push(y < ny ? 'KEY_DOWN' : 'KEY_UP'); y += y < ny ? 1 : -1; } };
    const lo = Math.min(y, ny), hi = Math.max(y, ny);
    if (r.slice(lo, hi + 1).every(q => q.length > x)) { v(); h(); } else { h(); v(); }
  };
  const schoon = titel.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '_');
  for (const c of schoon) if (pos[c]) { ga(pos[c]); uit.push('KEY_ENTER'); }
  ga([0, 0]); return uit;
}
async function typ(d, titel, stop = () => {}) {
  if (!d.toetsen) return tekst(titel);
  const toetsen = rooster(d.toetsen, titel);
  if (!toetsen.includes('KEY_ENTER')) throw new Error(`“${titel}” kan Zapper niet op dit letterbord typen. Doe dit programma apart voor via Wijzig.`);
  for (const k of toetsen) { stop(); await toets(k); await wacht(230); }
}

/* ---------- een programma starten ---------- */
let bezig = null;
/* Een start die net gestopt is, ruimt eerst even op; een lopende start gaat voor. */
async function vrij() { if (bezig && bezig.stop) await bezig.einde; return !bezig && !opname; }
async function start(p, toch = false) {
  if (!S.tv) { zoekTv(); return; }
  if (!await vrij() || bezig || opname) return;   // opnieuw kijken: een dubbele tik wacht hier tegelijk
  kaart = null;
  const d = dienst(p.dienst); if (!d.ids) return meld('Deze dienst ken ik niet. Kies een andere bij Wijzig.');
  // een weg van voor er profielen waren bevat de profielkeuze zelf al
  let prof = null;
  if (!p.stappen || p.na) { prof = await wieKijkt(d, p); if (prof === false || bezig || opname) return; if (prof) p = {...p, prof:prof.id}; }
  const loop = bezig = {stop:false}; loop.einde = new Promise(r => { loop.af = r; });
  const sluit = toch ? sluitApp : sluitZeker;
  const stop = () => { if (loop.stop) throw new Error('stop'); };
  const zeg = (t, f) => { const a = $('#stap'), b = $('#vul'); if (a && a.textContent !== t) a.textContent = t; if (b && f != null) b.style.width = f * 100 + '%'; };
  laag(p.titel, `<div class="midden"><h2 style="margin:0">${esc(p.titel)}</h2><p class="zacht" id="stap" role="status">Verbinden met de tv</p><div class="balk"><i id="vul"></i></div><button class="knop" data-do="stop">Stoppen</button></div>`, () => { loop.stop = true; breekAf(); });
  Native.awake(true);
  let vraag = null;
  try {
    await zorgAan(t => zeg(t, .1), stop); stop();
    const zoekt = !p.alleenApp && !p.live && d.modus === 'stappen';   // een zender zoek je niet op titel
    const weg = p.stappen || (zoekt ? (prof && prof.weg) || (d.profielen.length < 2 ? d.stappen : null) : null);
    const na = p.stappen ? p.na : !!(zoekt && prof && prof.weg);      // komt de profielkeuze nog voor deze weg?
    const kies = () => speelAf(prof.stappen, d, '', stop, (t, f) => zeg(`Profiel ${prof.naam} kiezen`, f));
    if (weg) {
      zeg(d.naam + ' openen', .15); await sluit(d); stop(); await openApp(d);
      if (na && prof) await kies();
      await speelAf(weg, d, p.titel, stop, zeg);
    } else if (p.url && (d.modus === 'link' || d.modus === 'test')) {
      zeg(d.naam + ' openen bij dit programma', .4); await (prof ? sluit : sluitApp)(d); stop();
      const gelukt = await openLink(d, p.url); stop();
      if (prof) await kies();
      if (d.modus === 'test') vraag = gelukt ? 'link' : 'genegeerd';
    } else {
      // met een profielkeuze altijd vers beginnen, anders zijn het losse toetsen in een app die al openstaat
      zeg(d.naam + ' openen', .2); if (prof) { await sluit(d); stop(); }
      await openApp(d); if (prof) await kies();
      if (p.live || d.modus !== 'open') vraag = 'leer';
    }
    if (p.alleenApp) { sluitLaag(); tril('goed'); toonBediening(d.profielen.length || d.geenProfiel ? null : {p, soort:'wie'}); return; }
    S.recent = [{...p, stappen:undefined, na:undefined, tijd:Date.now()}, ...S.recent.filter(r => !zelfde(r, p))].slice(0, 12); bewaar();
    sluitLaag(); speelt = true; tril('goed');
    toonBediening({p, soort:vraag === 'link' ? 'vraag' : vraag ? 'leer' : 'klaar'});
  } catch (e) {
    if (!loop.stop) { sluitLaag(); tril('fout'); if (e.open) toonBediening({p, soort:'open'}); else meld(e.message); }
  } finally { bezig = null; loop.af(); Native.awake(false); }
}
const zelfde = (a, b) => a.dienst === b.dienst && a.titel.toLowerCase() === b.titel.toLowerCase();
/* Welk profiel? null = geen profielen, false = afgebroken. Een favoriet onthoudt het antwoord. */
function wieKijkt(d, p) {
  const l = d.profielen, vast = l.find(x => x.id === p.prof);
  if (vast || l.length < 2) return Promise.resolve(vast || l[0] || null);
  return new Promise(ok => {
    let uit = false; const f = S.fav.find(f => zelfde(f, p));
    laag('Wie kijkt er?', `<p>${f ? `Zapper onthoudt dit voor ${esc(f.titel)}.` : `Kies het profiel op ${esc(d.naam)}.`}</p>${l.map((x, i) => `<button class="knop breed groot" data-wie="${i}">${esc(x.naam)}</button>`).join('')}`, () => ok(uit));
    document.querySelectorAll('[data-wie]').forEach(b => { b.onclick = () => { uit = l[+b.dataset.wie]; if (f) { f.prof = uit.id; bewaar(); } sluitLaag(); }; });
  });
}
async function speelAf(stappen, d, titel, stop, zeg) {
  // wachten op laden (na openen, OK of typen) doen we na; twijfelen tussen twee pijltjes niet
  const pijl = s => s && /_(UP|DOWN|LEFT|RIGHT)$/.test(s.k || '');
  const duur = new Map(stappen.map((s, i) => [s, pijl(stappen[i - 1]) ? Math.min(600, Math.max(300, s.d)) : Math.min(30000, Math.max(300, s.d * 1.15))]));
  const tijd = s => duur.get(s);
  const som = stappen.reduce((a, s) => a + tijd(s), 0) || 1; let t = 0;
  for (const s of stappen) {
    let rest = tijd(s);
    while (rest > 0) { stop(); const n = Math.min(rest, 400); await wacht(n); rest -= n; t += n; zeg('Naar het programma', .2 + .8 * t / som); }
    stop(); if (s.t) await typ(d, titel, stop); else await toets(s.k);
  }
}
/* Het kaartje boven de afstandsbediening. Nooit een vol scherm: je moet de tv kunnen blijven bedienen. */
let kaart = null;
function toonBediening(k) { kaart = k; tab = 'ab'; teken(); $('#main').scrollTop = 0; }
function tekenKaart() {
  const e = $('#kaart'); if (!e) return; if (!kaart) { e.innerHTML = ''; return; }
  const {p, soort} = kaart, d = dienst(p.dienst), t = esc(p.titel), k = (id, n, hoofd) => `<button class="knop ${hoofd ? 'hoofd' : ''}" id="${id}">${n}</button>`;
  e.innerHTML = `<section class="kaart" aria-live="polite">` + ({
    vraag:`<b>Staat ${t} op je tv?</b><div class="rij">${k('ja', 'Ja', 1)}${k('nee', 'Nee')}</div>`,
    klaar:`<div class="regel"><b>${t} is gestart</b>${k('nee', 'Klopt niet')}</div>`,
    nee:`<b>Wat zie je op de tv?</b>${k('prof', 'Een keuze uit profielen')}${k('anders', `${d.naam}, maar niet ${t}`)}${k('niets', 'Er gebeurt niets')}`,
    wie:`<b>Vraagt ${d.naam} om een profiel?</b><p>Doe het één keer voor, daarna kiest Zapper het zelf.</p><div class="rij">${k('prof', 'Ja, voordoen', 1)}${k('geenprof', 'Nee')}</div>`,
    open:`<b>${d.naam} staat nog open op de tv</b><p>Sluit de app daar eerst af. Anders drukt Zapper op het verkeerde scherm.</p><div class="rij">${k('weer', 'Afgesloten', 1)}${k('toch', 'Toch starten')}</div>`,
    leer:`<b>Zapper kent de weg naar ${t} nog niet</b><p>Doe het één keer voor, daarna gaat het vanzelf.</p><div class="rij">${k('leer', 'Voordoen', 1)}${k('open', 'Hoeft niet')}</div>`,
  })[soort] + '</section>';
  const op = (id, f) => { const b = $('#' + id); if (b) b.onclick = f; }, naar = n => { kaart = n && {p, soort:n}; tekenKaart(); };
  op('ja', () => { zet(d.id, {modus:'link'}); naar(null); meld(`${d.naam} start voortaan direct`); });
  op('nee', () => naar('nee'));
  op('prof', () => leren(p, d, {profiel:true, prof:d.profielen.find(x => x.id === p.prof)}));
  op('geenprof', () => { zet(d.id, {geenProfiel:true}); naar(null); });
  op('anders', () => { if (d.modus === 'test' && p.url && d.vorm + 1 < d.vormen.length) { zet(d.id, {vorm:d.vorm + 1}); start(p); } else naar('leer'); });
  op('niets', () => start(p)); op('weer', () => start(p)); op('toch', () => start(p, true));
  op('leer', () => leren(p, d));
  op('open', () => { if (d.modus === 'test' && !p.live) zet(d.id, {modus:'open'}); naar(null); });
}

/* ---------- voordoen ---------- */
let opname = null;
async function leren(p, d, {profiel = false, prof = null} = {}) {
  if (!await vrij() || bezig || opname) return;   // opnieuw kijken: een dubbele tik wacht hier tegelijk
  if (!profiel) { prof = await wieKijkt(d, p); if (prof === false || bezig || opname) return; if (prof) p = {...p, prof:prof.id}; }
  const o = opname = {p, d, stappen:[], t:0, stop:false};
  laag(profiel ? 'Kies je profiel' : 'Voordoen: ' + p.titel, `<p class="zacht" id="uitleg">${profiel ? 'Kies je profiel op de tv en tik daarna op Klaar.' : p.live ? `${prof ? 'Ga' : 'Kies zo nodig je profiel, ga'} naar <b>live tv</b> en kies <b>${esc(p.titel)}</b>. Speelt het? Tik dan op Klaar.` : (prof ? 'Ga' : 'Kies zo nodig je profiel, ga') + ' naar <b>zoeken</b>, tik op <b>Typ de titel</b> en start het programma. Dan kan Zapper voortaan alles op ' + esc(d.naam) + (prof && d.profielen.length > 1 ? ' voor ' + esc(prof.naam) : '') + ' vinden.'}</p><div class="band" id="band"><i class="zacht">${esc(d.naam)} wordt opnieuw gestart${!profiel && prof ? ` met profiel ${esc(prof.naam)}` : ''}, wacht even</i></div>
    <div class="rij" style="margin-bottom:14px"><button class="knop" id="typ" ${profiel || p.live ? 'hidden' : ''} disabled>Typ de titel</button><button class="knop hoofd" id="af" disabled>Klaar</button></div>
    <div id="hulp"></div>${bediening()}`, () => { o.stop = true; opname = null; breekAf(); });
  const hulp = h => { const e = $('#hulp'); if (e) e.innerHTML = h ? `<section class="kaart" aria-live="polite">${h}</section>` : ''; return e; };
  const typTitel = async () => {
    const s = {t:1, d:Date.now() - o.t}; o.stappen.push(s); band(); hulp(); $('#typ').disabled = true;
    try { await typ(dienst(d.id), p.titel, () => { if (o.stop) throw new Error('stop'); }); } catch (e) { if (o.stop) return; o.stappen = o.stappen.filter(x => x !== s); band(); $('#typ').disabled = false; return meld(e.message); }
    if (o.stop) return;
    $('#typ').disabled = false; o.t = Date.now();
    hulp(`<b>Verschijnt “${esc(p.titel)}” op de tv?</b><div class="rij"><button class="knop hoofd" id="wel">Ja</button><button class="knop" id="niet">Nee</button></div>`);
    $('#wel').onclick = () => { hulp('<b>Mooi. Start nu het programma op de tv</b><p>Speelt het? Tik dan op Klaar.</p>'); };
    $('#niet').onclick = () => {
      o.stappen = o.stappen.filter(x => x !== s); band();
      hulp('<b>Wat zie je op de tv?</b><button class="knop" id="bord">Letters die je één voor één aanklikt</button><button class="knop" id="geen">Nog geen zoekscherm</button>');
      $('#geen').onclick = () => hulp('<b>Open eerst zoeken op de tv</b><p>Tik daarna nog eens op Typ de titel.</p>');
      $('#bord').onclick = () => {
        const e = hulp('<b>Zapper klikt de letters voor je aan</b><p>Kies hoe ze op je tv staan.</p><div id="kiezer"></div>');
        bordKiezer($('#kiezer'), d.id, eerste => `<p style="margin:0">Zet de tv met de pijltjes op de <b>${eerste}</b> en tik dan op:</p><button class="knop hoofd" id="typbord">Typ de titel</button>`, () => { $('#typbord').onclick = typTitel; });
        e.scrollIntoView({block:'start'});
      };
    };
  };
  $('#typ').onclick = typTitel;
  $('#af').onclick = () => {
    if (!o.stappen.length) return meld('Je hebt nog geen knop gebruikt');
    if (o.stappen[o.stappen.length - 1].t) return meld('Start eerst het programma op de tv, tik dan op Klaar');
    const terug = momentopname();
    if (profiel) { sluitLaag(); teken(); tril('goed'); bewaarProfiel(p, d, prof, o.stappen, terug); return; }
    const overal = o.stappen.some(s => s.t);
    if (overal && prof) { zetProfiel(d.id, prof.id, {weg:o.stappen}); zet(d.id, {modus:'stappen'}); }
    else if (overal) zet(d.id, {modus:'stappen', stappen:o.stappen});
    else { let f = S.fav.find(f => zelfde(f, p)); if (!f) S.fav.unshift(f = {...p}); f.stappen = o.stappen; f.na = !!prof; if (prof) f.prof = prof.id; bewaar(); }
    kaart = null; sluitLaag(); teken(); meld(overal ? `Geleerd: werkt nu voor alles op ${d.naam}${prof && d.profielen.length > 1 ? ' voor ' + prof.naam : ''}` : `Geleerd: ${p.titel} start nu vanzelf`, terug);
  };
  Native.awake(true);
  try { await zorgAan(() => {}, () => { if (o.stop) throw new Error('stop'); }); await sluitZeker(d); if (o.stop) return; if (profiel && p.url && d.modus !== 'open') await openLink(d, p.url); else await openApp(d); if (o.stop) return;
    if (!profiel && prof) await speelAf(prof.stappen, d, '', () => { if (o.stop) throw new Error('stop'); }, () => {});
    o.t = Date.now(); $('#typ').disabled = $('#af').disabled = false; band(); }
  catch (e) { if (!o.stop) { sluitLaag(); meld(e.message); } }
  finally { Native.awake(false); }
}
/* Meteen bewaren; de naam en een tweede profiel zijn daarna een kleine stap */
function bewaarProfiel(p, d, prof, stappen, terug) {
  const verder = () => {
    const x = dienst(d.id); sluitLaag(); teken();
    if (!p.alleenApp && x.modus === 'test') toonBediening({p, soort:p.url ? 'vraag' : 'leer'}); else meld(`Zapper kiest het profiel voortaan zelf in ${d.naam}`);
  };
  if (prof) { zetProfiel(d.id, prof.id, {stappen}); p = {...p, prof:prof.id}; verder(); if (p.alleenApp) meld(`Profiel ${prof.naam} is bijgewerkt`, terug); return; }
  const l = dienst(d.id).profielen, id = 'p' + (Math.max(0, ...l.map(x => +x.id.slice(1) || 0)) + 1), std = 'Profiel ' + (l.length + 1);
  zetProfielen(d.id, [...l, {id, naam:std, stappen}]); p = {...p, prof:id};
  const f = !p.alleenApp && S.fav.find(f => zelfde(f, p)); if (f) { f.prof = id; bewaar(); }
  laag('Profiel onthouden', `<label for="pn">Van wie is dit profiel?</label><input class="veld" id="pn" maxlength="24" autocomplete="off" placeholder="Bijvoorbeeld Kind"><button class="knop hoofd breed" id="pok">Klaar</button><button class="knop breed" id="nog">Nog een profiel voordoen</button><p class="zacht" style="margin-top:12px">Bij meer profielen vraagt Zapper wie er kijkt. Een favoriet onthoudt het antwoord.</p>`);
  const naam = () => { const n = $('#pn').value.trim(); if (n) zetProfiel(d.id, id, {naam:n}); };
  $('#pok').onclick = () => { naam(); verder(); };
  $('#nog').onclick = () => { naam(); leren({titel:d.naam, dienst:d.id, url:'', alleenApp:true}, dienst(d.id), {profiel:true}); };
}
function profielScherm(id, pid) {
  const d = dienst(id), x = d.profielen.find(x => x.id === pid), app = {titel:d.naam, dienst:id, url:'', alleenApp:true};
  laag(x.naam, `<label for="pn">Naam</label><input class="veld" id="pn" maxlength="24" autocomplete="off" value="${esc(x.naam)}"><button class="knop hoofd breed" id="ok">Bewaren</button>
    <button class="knop breed" id="weer">Profielkeuze opnieuw voordoen</button><button class="knop breed" id="weg">Profiel wissen</button>`);
  $('#ok').onclick = () => { const n = $('#pn').value.trim(); if (!n) return meld('Vul een naam in'); zetProfiel(id, pid, {naam:n}); teken(); dienstScherm(id); };
  $('#weer').onclick = () => leren(app, d, {profiel:true, prof:x});
  $('#weg').onclick = () => { const terug = momentopname(); zetProfielen(id, d.profielen.filter(y => y.id !== pid)); teken(); dienstScherm(id); meld(`Profiel ${x.naam} is gewist`, terug); };
}
const NAAM = {KEY_UP:'↑',KEY_DOWN:'↓',KEY_LEFT:'←',KEY_RIGHT:'→',KEY_ENTER:'OK',KEY_RETURN:'Terug',KEY_HOME:'Home',KEY_PLAY:'Speel',KEY_PAUSE:'Pauze'};
function band() { const b = $('#band'); if (!b) return; b.innerHTML = opname.stappen.map(s => s.t ? '<span class="t">titel</span>' : `<span>${NAAM[s.k] || s.k.slice(4).toLowerCase()}</span>`).join('') || '<i class="zacht">Doe maar voor. Je knoppen komen hier te staan.</i>'; b.scrollLeft = 1e6; }
/* Letterbord aanwijzen: volgorde, aantal per rij en plek van de spatie. Het voorbeeld laat meteen zien of het klopt. */
function maakBord({soort, n, spatie}) {
  const rijen = soort === 'qwerty' ? ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'] : ('abcdefghijklmnopqrstuvwxyz' + (spatie === 'na' ? '_' : '')).match(new RegExp(`.{1,${n}}`, 'g'));
  if (soort === 'qwerty' && spatie === 'na') rijen[2] += '_';
  if (spatie === 'onder') rijen.push('_');
  return rijen.join('\n');
}
function bordKiezer(e, id, onder = () => '', na = () => {}) {
  const b = {soort:'abc', n:6, spatie:'onder', ...(dienst(id).bord || {})};
  const teken = () => {
    const bord = maakBord(b); zet(id, {bord:b, toetsen:bord});
    const keus = (naam, waarde, tekst) => `<button class="knop ${b[naam] === waarde ? 'gekozen' : ''}" aria-pressed="${b[naam] === waarde}" data-b="${naam}:${waarde}">${tekst}</button>`;
    e.innerHTML = `<div class="rij">${keus('soort', 'abc', 'A B C')}${keus('soort', 'qwerty', 'Q W E R T Y')}</div>
      <div class="bord ${b.soort === 'abc' && b.n > 13 ? 'smal' : ''}" style="--n:${b.soort === 'abc' ? b.n : 10}" aria-label="Voorbeeld van het letterbord">${bord.split('\n').map(x => `<div>${[...x].map(c => `<i class="${c === '_' ? 'sp' : ''}">${c !== '_' ? c : x === '_' ? 'spatie' : '␣'}</i>`).join('')}</div>`).join('')}</div>
      ${b.soort === 'abc' ? `<div class="regel"><span>Letters per rij</span><span class="tel"><button class="knop" data-n="-1" aria-label="Minder">−</button><b>${b.n}</b><button class="knop" data-n="1" aria-label="Meer">+</button></span></div>` : ''}
      <div class="regel"><span>Spatie</span><span class="tel">${keus('spatie', 'onder', 'eronder')}${keus('spatie', 'na', 'na de laatste')}</span></div>${onder(b.soort === 'abc' ? 'A' : 'Q')}`;
    e.querySelectorAll('[data-b]').forEach(k => { k.onclick = () => { const [x, w] = k.dataset.b.split(':'); b[x] = w; teken(); }; });
    e.querySelectorAll('[data-n]').forEach(k => { k.onclick = () => { b.n = Math.min(26, Math.max(3, b.n + +k.dataset.n)); teken(); }; });
    na();
  };
  teken();
}
function letterbord(id) {
  const d = dienst(id);
  laag('Titel typen', `<p>${d.toetsen ? `Zapper klikt bij ${esc(d.naam)} de letters één voor één aan.` : `Zapper stuurt de titel bij ${esc(d.naam)} in één keer naar de tv.`}</p><div id="kiezer"></div>
    ${d.toetsen ? '<button class="knop breed" id="ineens">Titel in één keer sturen</button>' : '<button class="knop breed" id="klik">Letters één voor één aanklikken</button>'}<button class="knop hoofd breed" data-do="dicht">Klaar</button>`);
  if (d.toetsen) { bordKiezer($('#kiezer'), id); $('#ineens').onclick = () => { zet(id, {toetsen:''}); letterbord(id); }; }
  else $('#klik').onclick = () => { zet(id, {toetsen:maakBord({soort:'abc', n:6, spatie:'onder'})}); letterbord(id); };
}

/* ---------- zoeken ---------- */
const VRAAG = `query Zoek($f: TitleFilter!, $c: Country!, $l: Language!) { popularTitles(country: $c, filter: $f, first: 12, sortBy: POPULAR, sortRandomSeed: 0) { edges { node { id objectType content(country: $c, language: $l) { title originalReleaseYear posterUrl(profile: S332, format: JPG) } offers(country: $c, platform: WEB) { standardWebURL monetizationType package { clearName } } } } } }`;
let Z = {q:'', lijst:null, fout:'', bezig:false}, zoekKlok;
function leesResultaat(j) {
  return (((j.data || {}).popularTitles || {}).edges || []).map(({node:n}) => { try {
    const aanbod = [];
    for (const o of n.offers || []) {
      if (!['FLATRATE', 'FREE', 'ADS'].includes(o.monetizationType)) continue;
      const d = DIENSTEN.find(d => d.zoek.test(o.package.clearName) && !/channel/i.test(o.package.clearName));
      if (d && !aanbod.some(a => a.dienst === d.id)) aanbod.push({dienst:d.id, url:/^https:/.test(o.standardWebURL || '') ? o.standardWebURL : ''});
    }
    const p = n.content.posterUrl || '';
    return {titel:n.content.title, jaar:n.content.originalReleaseYear || '', soort:n.objectType === 'SHOW' ? 'Serie' : 'Film', poster:p.startsWith('/') ? 'https://images.justwatch.com' + p : /^https:/.test(p) ? p : '', aanbod};
  } catch (e) { return null; } }).filter(r => r && typeof r.titel === 'string');   // een kapot resultaat overslaan
}
async function haalTitels(q) {
  const r = await http('POST', 'https://apis.justwatch.com/graphql', JSON.stringify({operationName:'Zoek', query:VRAAG, variables:{f:{searchQuery:q}, c:'NL', l:'nl'}}), 9000);
  try { const j = JSON.parse(r.body); if (r.st !== 200 || !j.data) throw 0; return {lijst:leesResultaat(j), fout:''}; }
  catch (e) { return {lijst:null, fout:r.st ? 'Zoeken werkt nu niet. Je kunt het programma wel zelf toevoegen.' : 'Geen internet om te zoeken.'}; }
}
async function zoek(q) {
  Z = {q, lijst:null, fout:'', bezig:true}; tekenZoek();
  const u = await haalTitels(q); if (Z.q !== q) return;
  Z = {q, ...u, bezig:false}; tekenZoek();
}

/* ---------- updates ---------- */
const VERSIE = Native.versie ? Native.versie() : 0;   // 0 = prototype in de browser
let nieuw = null, haalt = false;
async function zoekUpdate(zelf) {
  if (!VERSIE || haalt || (!zelf && Date.now() - (S.updTijd || 0) < 6 * 3600e3 && !S.updCode)) return;
  const r = await http('GET', 'https://jlmree.github.io/Sandbox/zapper/versie.json?t=' + Date.now(), '', 8000);
  let v = null; try { if (r.st === 200) v = JSON.parse(r.body); } catch (e) { /* onleesbaar */ }
  if (!v || !(v.code > 0) || !/^[0-9a-f]{64}$/i.test(v.sha256 || '')) { if (zelf) meld('Zoeken naar updates lukt nu niet'); return; }
  nieuw = v.code > VERSIE ? v : null; S.updTijd = Date.now(); S.updCode = nieuw ? v.code : 0; bewaar();
  if (nieuw) toonUpdate(); else if (zelf) meld('Je hebt de nieuwste versie');
}
function toonUpdate() {
  const u = $('#update'); if (!u) return;
  u.innerHTML = nieuw ? `<div class="nieuw"><div><b>Zapper ${esc(nieuw.naam)} staat klaar</b><p>${esc(nieuw.nieuw)}</p></div><button class="knop hoofd" data-do="bijwerken" ${haalt ? 'disabled' : ''}>${haalt ? 'Bezig…' : 'Bijwerken'}</button></div>` : '';
}
function updateBericht(wat, t) { haalt = false; toonUpdate(); if (wat === 'fout') { tril('fout'); meld(t || 'Bijwerken mislukt'); } }

/* ---------- schermen ---------- */
let tab = 'kijk', wijzig = false;
const tegel = (p, i, lijst) => { const d = dienst(p.dienst); return `<button class="tegel" data-${lijst}="${i}"><div class="poster" style="--k:${d.kleur}"><span>${esc(p.titel)}</span>${p.poster ? `<img src="${esc(p.poster)}" alt="" data-img>` : ''}</div><b>${esc(p.titel)}</b><small>${d.naam}${p.live ? ' live' : ''}${d.profielen.length > 1 && d.profielen.some(x => x.id === p.prof) ? ' · ' + esc(d.profielen.find(x => x.id === p.prof).naam) : ''}</small></button>`; };
const plusTegel = () => `<button class="tegel" data-do="nieuw"><div class="poster plus">${ico('plus')}</div><b>Toevoegen</b></button>`;
const bediening = () => `<div class="ab"><div class="kruis"><button data-key="KEY_UP" aria-label="Omhoog">${ico('op')}</button><button data-key="KEY_LEFT" aria-label="Links">${ico('li')}</button><button class="ok" data-key="KEY_ENTER">OK</button><button data-key="KEY_RIGHT" aria-label="Rechts">${ico('re')}</button><button data-key="KEY_DOWN" aria-label="Omlaag">${ico('neer')}</button></div>
  <div class="drie"><button class="rub" data-key="KEY_RETURN" aria-label="Terug">${ico('terug')}</button><button class="rub" data-key="KEY_HOME" aria-label="Home">${ico('huis')}</button><button class="rub" data-speel aria-label="Speel of pauze">${ico('speel')}</button></div></div>`;
let speelt = true;
function teken() {
  $('#uit').innerHTML = ico('uit');
  $('#nav').innerHTML = [['kijk', 'Kijken'], ['ab', 'Bediening'], ['inst', 'Instellingen']].map(([t, n]) => `<button data-tab="${t}" class="${t === tab ? 'nu' : ''}" ${t === tab ? 'aria-current="page"' : ''}>${ico(t)}${n}</button>`).join('');
  const m = $('#main'); tekenStatus();
  if (tab === 'kijk') {
    m.innerHTML = `<div id="update"></div><input class="veld" id="q" type="search" enterkeyhint="search" autocomplete="off" placeholder="Zoek een serie of film" aria-label="Zoek een serie of film" value="${esc(Z.q)}"><div id="uitkomst"></div>`;
    $('#q').oninput = e => { clearTimeout(zoekKlok); const q = e.target.value.trim(); if (q.length < 2) { Z = {q, lijst:null, fout:'', bezig:false}; tekenZoek(); } else zoekKlok = setTimeout(() => zoek(q), 450); };
    $('#q').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
    tekenZoek(); toonUpdate();
  } else if (tab === 'ab') {
    m.innerHTML = '<div id="kaart"></div>' + bediening() + `<div class="ab" style="margin-top:18px"><div class="drie">
      <button class="rub" data-key="KEY_VOLDOWN" aria-label="Zachter">${ico('min')}</button><button class="rub" data-key="KEY_MUTE" aria-label="Geluid uit">${ico('stil')}</button><button class="rub" data-key="KEY_VOLUP" aria-label="Harder">${ico('plus')}</button>
      <button class="rub" data-key="KEY_REWIND" aria-label="Terugspoelen">${ico('achteruit')}</button><button class="rub" data-key="KEY_MENU" aria-label="Menu">${ico('menu')}</button><button class="rub" data-key="KEY_FF" aria-label="Vooruitspoelen">${ico('vooruit')}</button>
      <button class="rub" data-key="KEY_CHDOWN">Zender −</button><button class="rub" data-key="KEY_SOURCE">Bron</button><button class="rub" data-key="KEY_CHUP">Zender +</button></div>
      <form class="rij" id="tikform"><input class="veld" id="tik" placeholder="Tekst naar de tv" aria-label="Tekst naar de tv" autocomplete="off"><button class="knop" style="flex:none">Stuur</button></form></div>`;
    tekenKaart();
    $('#tikform').onsubmit = e => { e.preventDefault(); const t = $('#tik').value; if (t) tekst(t).then(() => { $('#tik').value = ''; }, f => meld(f.message)); };
  } else {
    m.innerHTML = `<div id="update"></div><h2 style="margin-top:8px">Tv</h2>${S.tv ? `<p>${esc(S.tv.naam)}<br><span class="zacht">${esc(S.tv.model || '')} ${esc(S.tv.ip)}</span></p>` : ''}<button class="knop" data-do="tv">${S.tv ? 'Andere tv kiezen' : 'Zoek mijn tv'}</button>
      <h2>Gevoel</h2><div class="schak"><button data-trilaan>Trillen bij aanraken<br><span class="zacht">volgt ook de trilinstelling van je telefoon</span></button><button class="schuif" role="switch" aria-checked="${S.tril !== false}" aria-label="Trillen bij aanraken" data-trilaan></button></div><h2>Mijn diensten</h2>${DIENSTEN.map(x => { const d = dienst(x.id); const hoe = {test:'nog niet geprobeerd', link:'start programma\'s direct', stappen:'zoekt zelf de titel op', open:'opent alleen de app'}[d.modus]; return `<div class="schak"><button data-dienst="${d.id}">${d.naam}<br><span class="zacht">${d.aan ? hoe : 'uit'}</span></button><button class="schuif" role="switch" aria-checked="${!!d.aan}" aria-label="${d.naam}" data-schuif="${d.id}"></button></div>`; }).join('')}
      <p class="zacht" style="margin-top:14px">Tik op een dienst om hem opnieuw te leren. Zoeken gebruikt gegevens van JustWatch.</p>${VERSIE ? `<h2>Versie 1.${VERSIE}</h2><button class="knop" data-do="zoekupdate">Zoek naar updates</button>` : ''}`;
    toonUpdate();
  }
}
function tekenStatus() {
  $('#lamp').className = status === 'aan' ? 'aan' : status === 'bezig' ? 'bezig' : '';
  $('#statustekst').textContent = !S.tv ? 'Tik om je tv te kiezen' : status === 'bezig' ? 'Verbinden met ' + S.tv.naam : S.tv.naam;
}
function tekenZoek() {
  const u = $('#uitkomst'); if (!u) return;
  if (Z.q.length < 2) {
    u.innerHTML = (S.recent.length ? `<h2>Laatst gekeken</h2><div class="strook">${S.recent.map((p, i) => tegel(p, i, 'recent')).join('')}</div>` : '') +
      `<div class="regel kop"><h2>Favorieten</h2>${S.fav.length ? `<button class="tekstknop" data-do="wijzig">${wijzig ? 'Klaar' : 'Wijzig'}</button>` : ''}</div>${S.fav.length ? `<div class="raster ${wijzig ? 'wijzig' : ''}">${S.fav.map((p, i) => tegel(p, i, 'fav')).join('')}${wijzig ? '' : plusTegel()}</div>${wijzig ? '<p class="zacht" style="margin-top:14px">Tik op een favoriet om hem aan te passen of weg te halen.</p>' : ''}` : '<div class="leegvak">Zoek hierboven een serie of film en tik op de ster. Een live zender voeg je hieronder toe. Je kunt ook een programma delen vanuit de app van NLZIET, Videoland of Viaplay.</div>'}${S.fav.length ? '' : '<button class="knop breed" data-do="nieuw">Programma of live zender toevoegen</button>'}
      <h2>Alleen de app openen</h2><div class="diensten">${actief().map(d => `<button class="dienst" style="--k:${d.kleur}" data-app="${d.id}">${d.naam}</button>`).join('')}</div>`;
  } else if (Z.bezig) u.innerHTML = '<p class="zacht" style="margin-top:18px">Zoeken…</p>';
  else {
    const aan = new Set(actief().map(d => d.id)); const l = Z.lijst || [];
    const kan = l.map((r, i) => ({...r, i, a:r.aanbod.filter(a => aan.has(a.dienst))}));
    const wel = kan.filter(r => r.a.length), niet = kan.filter(r => !r.a.length);
    u.innerHTML = (Z.fout ? `<p style="margin-top:18px;color:var(--fout)">${Z.fout}</p>` : '') +
      wel.map(r => `<div class="gevonden">${r.poster ? `<img src="${esc(r.poster)}" alt="">` : '<div class="leeg"></div>'}<div><h3>${esc(r.titel)}</h3><span class="zacht">${r.soort} ${r.jaar}</span><div class="diensten">${r.a.map(a => { const d = dienst(a.dienst); return `<button class="dienst" style="--k:${d.kleur}" data-speelz="${r.i},${a.dienst}">${d.naam}</button>`; }).join('')}</div></div>
        <button class="ster ${S.fav.some(f => r.a.some(a => zelfde(f, {titel:r.titel, dienst:a.dienst}))) ? 'aan' : ''}" data-ster="${r.a.map(a => r.i + ',' + a.dienst).join(';')}" aria-label="Favoriet">${ico('ster')}</button></div>`).join('') +
      (!wel.length && !Z.fout ? '<p style="margin-top:18px">Niet gevonden bij jouw diensten.</p>' : '') +
      (niet.length ? `<p class="zacht" style="margin-top:14px">Wel gevonden, maar niet bij jouw diensten: ${niet.slice(0, 5).map(r => esc(r.titel)).join(', ')}.</p>` : '') +
      `<button class="knop breed" data-do="nieuw">Aan favorieten toevoegen</button>`;
  }
}
const uitZoek = v => { const [i, id] = v.split(','), r = Z.lijst[+i]; return {titel:r.titel, poster:r.poster, dienst:id, url:(r.aanbod.find(a => a.dienst === id) || {}).url || ''}; };

/* Zenders waarvan vaststaat dat ze live in de app zitten */
const ZENDERS = {nlziet:['NPO 1', 'NPO 2', 'NPO 3', 'RTL 4', 'RTL 5', 'SBS6', 'RTL 7', 'Veronica', 'Net5', 'RTL 8', 'SBS9', 'RTL Z'], videoland:['RTL 4', 'RTL 5', 'RTL 7', 'RTL 8'], npo:['NPO 1', 'NPO 2', 'NPO 3']};
/* Toevoegen: je kiest uit wat er bij jouw diensten staat, zelf invullen is de uitzondering */
function toevoegen(q = '') {
  let live = false, beurt = 0, klok;
  laag('Toevoegen aan favorieten', `<div class="rij"><button class="knop" id="sp">Serie of film</button><button class="knop" id="sl">Live zender</button></div>
    <label for="zt2" id="tl"></label><input class="veld" id="zt2" type="search" autocomplete="off" value="${esc(q)}"><div id="sug" aria-live="polite"></div>`);
  if (!actief().length) { $('.laag .in').innerHTML = '<p>Zet eerst een dienst aan bij Instellingen.</p>'; return; }
  const veld = $('#zt2'), sug = $('#sug');
  const kaal = t => t.toLowerCase().replace(/\s/g, '');
  const zelfKnop = () => { const b = document.createElement('button'); b.className = 'tekstknop'; b.style.paddingLeft = 0; b.textContent = 'Staat het er niet tussen? Zelf invullen'; b.onclick = () => bewerk({titel:veld.value.trim(), dienst:'', url:'', poster:'', live}); sug.append(b); };
  const kies = p => {
    if (S.fav.some(f => zelfde(f, p))) return meld('Die staat al bij je favorieten');
    S.fav.unshift(p); bewaar(); sluitLaag(); tril('goed'); Z = {q:'', lijst:null, fout:'', bezig:false}; tab = 'kijk'; teken();
    meld(p.live ? `Tik op ${p.titel} om de weg één keer voor te doen` : `${p.titel} staat bij je favorieten`);
  };
  const knoppen = lijst => sug.querySelectorAll('[data-s]').forEach(b => { b.onclick = () => kies(lijst[+b.dataset.s]); });
  const toon = async () => {
    const n = ++beurt, t = veld.value.trim();
    if (live) {
      const lijst = []; let h = '';
      for (const d of actief()) {
        const z = (ZENDERS[d.id] || []).filter(x => kaal(x).includes(kaal(t))); if (!z.length) continue;
        h += `<h2>${d.naam}</h2><div class="diensten">${z.map(x => { lijst.push({titel:x, dienst:d.id, url:'', poster:'', live:true}); return `<button class="dienst" style="--k:${d.kleur}" data-s="${lijst.length - 1}">${x}</button>`; }).join('')}</div>`;
      }
      sug.innerHTML = h || '<p style="margin-top:14px">Die zender ken ik niet bij jouw diensten.</p>'; knoppen(lijst); zelfKnop(); return;
    }
    if (t.length < 2) { sug.innerHTML = '<p class="zacht" style="margin-top:12px">Typ een deel van de naam. Je ziet alleen wat bij jouw diensten staat.</p>'; return; }
    if (!sug.querySelector('.gevonden')) sug.innerHTML = '<p class="zacht" style="margin-top:12px">Zoeken…</p>';
    const u = await haalTitels(t); if (n !== beurt || !sug.isConnected) return;
    const aan = new Set(actief().map(d => d.id)), lijst = [];
    const h = (u.lijst || []).map(x => ({...x, a:x.aanbod.filter(a => aan.has(a.dienst))})).filter(x => x.a.length).slice(0, 8).map(x => `<div class="gevonden twee">${x.poster ? `<img src="${esc(x.poster)}" alt="">` : '<div class="leeg"></div>'}<div><h3>${esc(x.titel)}</h3><span class="zacht">${x.soort} ${x.jaar}</span><div class="diensten">${x.a.map(a => { lijst.push({titel:x.titel, dienst:a.dienst, url:a.url, poster:x.poster}); const d = dienst(a.dienst); return `<button class="dienst" style="--k:${d.kleur}" data-s="${lijst.length - 1}" aria-label="${esc(x.titel)} op ${d.naam} toevoegen">+ ${d.naam}</button>`; }).join('')}</div></div></div>`).join('');
    sug.innerHTML = h || `<p style="margin-top:14px">${u.fout || 'Niet gevonden bij jouw diensten.'}</p>`; knoppen(lijst); zelfKnop();
  };
  const soort = l => {
    live = l; $('#tl').textContent = l ? 'Welke zender?' : 'Welke serie of film?'; veld.placeholder = l ? 'Zoek of kies hieronder' : 'Bijvoorbeeld flikken';
    for (const [id, w] of [['#sp', !l], ['#sl', l]]) { $(id).classList.toggle('gekozen', w); $(id).setAttribute('aria-pressed', w); }
    toon();
  };
  $('#sp').onclick = () => soort(false); $('#sl').onclick = () => { veld.value = ''; soort(true); };
  veld.oninput = () => { clearTimeout(klok); beurt++; klok = setTimeout(toon, live ? 0 : 350); };
  soort(false); if (!q) veld.focus();
}
function bewerk(p, i = -1) {
  const d = actief().some(x => x.id === p.dienst) || !p.dienst ? actief() : [...actief(), dienst(p.dienst)];
  laag(i < 0 ? 'Toevoegen aan favorieten' : 'Favoriet aanpassen', `${i < 0 ? '<div class="rij"><button class="knop" id="sp">Serie of film</button><button class="knop" id="sl">Live zender</button></div>' : ''}<label for="t" id="tl"></label><input class="veld" id="t" value="${esc(p.titel)}" autocomplete="off"><label for="d">Waar staat het op?</label><select class="veld" id="d">${d.map(x => `<option value="${x.id}" ${x.id === p.dienst ? 'selected' : ''}>${x.naam}</option>`).join('')}</select><div id="pl"></div>
    <div id="ul"><label for="u">Link (mag leeg)</label><input class="veld" id="u" inputmode="url" value="${esc(p.url)}" placeholder="https://" autocomplete="off"></div>
    <button class="knop hoofd breed" id="ok">Bewaren</button>${i >= 0 ? `<button class="knop breed" id="leer">${p.stappen ? 'Opnieuw voordoen' : 'Voordoen hoe je er komt'}</button>${p.stappen ? '<button class="knop breed" id="vergeet">Voorgedane stappen wissen</button>' : ''}<button class="knop breed" id="weg">Uit favorieten halen</button>` : ''}`);
  let live = !!p.live;
  const toonProf = () => { const l = dienst($('#d').value).profielen; $('#pl').innerHTML = l.length > 1 ? `<label for="pr">Welk profiel?</label><select class="veld" id="pr"><option value="">Vraag het bij de volgende keer</option>${l.map(x => `<option value="${esc(x.id)}" ${x.id === p.prof && $('#d').value === p.dienst ? 'selected' : ''}>${esc(x.naam)}</option>`).join('')}</select>` : ''; };
  toonProf(); $('#d').onchange = toonProf;
  const soort = l => {
    live = l; $('#tl').textContent = l ? 'Welke zender?' : 'Titel'; $('#t').placeholder = l ? 'NPO 1' : ''; $('#ul').hidden = l;
    if (i < 0) { $('#sp').classList.toggle('gekozen', !l); $('#sl').classList.toggle('gekozen', l); $('#sp').setAttribute('aria-pressed', !l); $('#sl').setAttribute('aria-pressed', l); }
  };
  soort(live); if (i < 0) { $('#sp').onclick = () => soort(false); $('#sl').onclick = () => soort(true); }
  $('#ok').onclick = () => {
    const n = {...p, titel:$('#t').value.trim(), dienst:$('#d').value, url:live ? '' : $('#u').value.trim(), live};
    if (!n.titel) return meld(live ? 'Vul een zender in' : 'Vul een titel in'); if (S.fav.some((f, j) => j !== i && zelfde(f, n))) return meld('Die staat al bij je favorieten'); if (n.url && !/^https?:\/\/\S+$/.test(n.url)) return meld('Dat is geen geldige link');
    if (!n.dienst) return meld('Zet eerst een dienst aan bij Instellingen');
    if ($('#pr')) { if (n.prof !== $('#pr').value && n.stappen && !n.na) delete n.stappen; n.prof = $('#pr').value; }
    if (n.dienst !== p.dienst) { delete n.stappen; if (!$('#pr')) delete n.prof; if (n.url === p.url && i >= 0) n.url = ''; }
    if (i < 0) S.fav.unshift(n); else S.fav[i] = n; bewaar(); sluitLaag(); Z = {q:'', lijst:null, fout:'', bezig:false}; tab = 'kijk'; teken(); if (i < 0) meld(live ? `Tik op ${n.titel} om de weg één keer voor te doen` : `${n.titel} staat bij je favorieten`);
  };
  if (i >= 0) { $('#leer').onclick = () => leren(p, dienst(p.dienst)); $('#weg').onclick = () => { const terug = momentopname(); S.fav.splice(i, 1); bewaar(); sluitLaag(); teken(); meld(`${p.titel} is weg`, terug); }; if (p.stappen) $('#vergeet').onclick = () => { const terug = momentopname(); delete p.stappen; delete p.na; bewaar(); sluitLaag(); meld('Stappen gewist', terug); }; }
}
function dienstScherm(id) {
  const d = dienst(id);
  laag(d.naam, `<p>${{test:'Start een programma, dan ontdekt Zapper hoe het hier werkt.', link:'Zapper opent programma\'s direct.', stappen:'Zapper zoekt de titel op zoals jij het hebt voorgedaan.', open:'Zapper opent alleen de app.'}[d.modus]}</p>
    <button class="knop breed" id="opnieuw">Alles opnieuw leren</button><button class="knop breed" id="doe">Voordoen hoe je zoekt</button>
    <h2>Profielen</h2><p class="zacht">${d.profielen.length ? 'Zapper kiest deze zelf op de tv.' : `Vraagt ${d.naam} om een profiel? Doe het dan één keer voor.`}</p>${d.profielen.map(x => `<button class="knop breed" style="text-align:left" data-profiel="${esc(x.id)}">${esc(x.naam)}</button>`).join('')}<button class="knop breed" id="prof">Profiel toevoegen</button>
    <details><summary>Als het niet werkt</summary><button class="knop breed" id="lett">Hoe Zapper de titel typt</button><label for="ids">App-code op de tv</label><input class="veld" id="ids" value="${esc(d.ids)}" autocomplete="off"><p class="zacht" style="margin-top:6px">Alleen aanpassen als de app niet opent.</p><button class="knop breed" id="ok">App-code bewaren</button></details>`);
  $('#opnieuw').onclick = () => { const terug = momentopname(); zet(id, {modus:'test', vorm:0, stappen:null, profiel:null, profielen:[], geenProfiel:false}); sluitLaag(); teken(); meld(`${d.naam} is gewist`, terug); };
  $('#doe').onclick = () => { const p = S.fav.find(f => f.dienst === id) || S.recent.find(f => f.dienst === id); if (p) leren(p, d); else meld(`Voeg eerst een programma van ${d.naam} toe`); };
  $('#prof').onclick = () => leren({titel:d.naam, dienst:id, url:'', alleenApp:true}, d, {profiel:true});
  document.querySelectorAll('[data-profiel]').forEach(b => { b.onclick = () => profielScherm(id, b.dataset.profiel); });
  $('#lett').onclick = () => letterbord(id);
  $('#ok').onclick = () => { const v = $('#ids').value.replace(/\s/g, ''); if (!/^[\w.]+(,[\w.]+)*$/.test(v)) return meld('Dat is geen geldige app-code'); zet(id, {ids:v, idsZelf:true}); sluitLaag(); };
}

/* ---------- tv kiezen ---------- */
let gevonden = {};
function zoekTv() {
  if (S.tv && status === 'bezig') return;
  gevonden = {};
  laag('Kies je tv', `<p id="zt" role="status">Zoeken op je wifi…</p><div id="tvs"></div><p class="zacht" style="margin-top:18px">Zet de tv aan en zorg dat je telefoon op hetzelfde wifi-netwerk zit als de tv.</p>
    <button class="knop" data-do="tv">Opnieuw zoeken</button><label for="ip">Of vul het IP-adres in (tv: Instellingen > Netwerk > Netwerkstatus)</label><div class="rij"><input class="veld" id="ip" inputmode="decimal" placeholder="192.168.1.20"><button class="knop" id="ipok" style="flex:none">Kies</button></div>`);
  $('#ipok').onclick = async () => { const ip = $('#ip').value.trim(); if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return meld('Dat is geen geldig IP-adres'); const r = await http('GET', `http://${ip}:8001/api/v2/`); if (r.st !== 200) return meld('Op dat adres antwoordt geen Samsung-tv'); vondst(ip, r.body); kies(ip); };
  Native.scan();
}
function vondst(ip, body) {
  try { const v = JSON.parse(body).device || {}; if (/speaker|soundbar/i.test(v.type || '')) return; gevonden[ip] = {ip, naam:String(v.name || 'Samsung-tv').replace(/^\[TV\]\s*/, ''), model:v.modelName || '', mac:v.wifiMac || ''}; } catch (e) { return; }
  const t = $('#tvs'); if (t) t.innerHTML = Object.values(gevonden).map(v => `<button class="knop breed" style="text-align:left" data-tv="${esc(v.ip)}">${esc(v.naam)}<br><span class="zacht">${esc(v.model)} ${esc(v.ip)}</span></button>`).join('');
}
async function kies(ip) {
  const v = gevonden[ip]; if (!v) return;
  if (S.tv && S.tv.mac === v.mac && S.tv.token && !S.tv.vreemd) { v.token = S.tv.token; v.pin = S.tv.pin; }
  if (wsKlaar) klaar(new Error('Andere tv gekozen')); Native.wsClose(); zetStatus('uit'); S.tv = v; bewaar();
  laag('Koppelen', `<div class="midden"><h2 style="margin:0">Kijk op je tv</h2><p>Kies daar <b>Toestaan</b> met de gewone afstandsbediening.</p><p class="zacht">Dit hoeft maar één keer.</p></div>`);
  try { await verbind(); sluitLaag(); teken(); tril('goed'); meld('Gekoppeld met ' + v.naam); } catch (e) { sluitLaag(); teken(); meld(e.message); }
}

/* ---------- lagen, meldingen, invoer ---------- */
let laagSluit = null;
function laag(titel, html, bijSluiten) { sluitLaag(); laagSluit = bijSluiten || null; $('#lagen').innerHTML = `<section class="laag" role="dialog" aria-label="${esc(titel)}"><header><h1>${esc(titel)}</h1><button class="x" data-do="dicht" aria-label="Sluiten">${ico('x')}</button></header><div class="in">${html}</div></section>`; }
function sluitLaag() { const f = laagSluit; laagSluit = null; if (f) f(); $('#lagen').innerHTML = ''; }
let meldKlok;
function meld(t, terug) {
  const m = $('#melding'), weg = () => { m.style.display = 'none'; }; m.textContent = t; m.style.display = 'flex'; clearTimeout(meldKlok);
  if (terug) { const b = document.createElement('button'); b.textContent = 'Ongedaan maken'; b.onclick = () => { terug(); weg(); }; m.append(b); }
  meldKlok = setTimeout(weg, terug ? 9000 : Math.max(3500, t.length * 70));
}
/* Onthoudt favorieten en geleerde wegen, zodat een vergissing terug te draaien is */
function momentopname() { const o = JSON.stringify([S.fav, S.diensten]); return () => { [S.fav, S.diensten] = JSON.parse(o); kaart = null; bewaar(); sluitLaag(); teken(); }; }

async function druk(k) {
  if (!S.tv) return zoekTv();
  const leert = opname && $('#band') && !/VOL|MUTE|POWER/.test(k);   // geluid hoort niet bij de weg
  if (leert) { if (!opname.t) return; opname.stappen.push({k, d:Date.now() - opname.t}); opname.t = Date.now(); band(); }
  try {
    if (k === 'KEY_POWER' && status !== 'aan') { const i = await info(); if (!i || (i.device || {}).PowerState === 'standby') { meld('Tv wordt aangezet'); await zorgAan(() => {}, () => {}); return; } }
    if (status !== 'aan' && !leert) { const n = ++wachtNr; await verbind(); if (n !== wachtNr) return; }   // niet opsparen: alleen de laatste tik telt
    await toets(k);
    if (k === 'KEY_POWER') setTimeout(() => { Native.wsClose(); zetStatus('uit'); }, 1500);
  } catch (e) { tril('fout'); meld(e.message); }
}
/* Tv-knoppen gaan af bij aanraken, niet bij loslaten: dat scheelt een merkbare vertraging.
   Tegels en menu's wachten wel op loslaten, anders start er iets tijdens het scrollen. */
let wachtNr = 0;
let houd = null, gehouden = false, direct = false;
const HERHAAL = /VOL|CH(UP|DOWN)$|_UP$|_DOWN$|_LEFT$|_RIGHT$/;
const los = () => { clearTimeout(houd); houd = null; document.querySelectorAll('button.druk').forEach(b => b.classList.remove('druk')); };
const speelpauze = () => { speelt = !speelt; druk(speelt ? 'KEY_PLAY' : 'KEY_PAUSE'); };
document.addEventListener('pointerdown', e => {
  if (e.button) return;
  const b = e.target.closest('button'); gehouden = false; direct = false; clearTimeout(houd);
  if (!b || b.disabled) return;
  b.classList.add('druk'); const d = b.dataset, k = d.key;
  if ((k && k !== 'KEY_POWER') || 'speel' in d) {
    direct = true; tril(k === 'KEY_ENTER' ? 'zwaar' : 'tik'); k ? druk(k) : speelpauze();
    if (k && HERHAAL.test(k) && !opname) houd = setTimeout(function n() { if (status === 'aan') { tril('licht'); druk(k); } houd = setTimeout(n, 110); }, 380);
  } else if (d.fav) houd = setTimeout(() => { gehouden = true; tril('zwaar'); los(); bewerk(S.fav[+d.fav], +d.fav); }, 480);
});
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { los(); setTimeout(() => { direct = false; }, 60); });
document.addEventListener('contextmenu', e => { if (!e.target.closest('input,textarea')) e.preventDefault(); });
document.addEventListener('scroll', los, true);
window.addEventListener('blur', los);
document.addEventListener('error', e => { if (e.target.matches && e.target.matches('img[data-img]')) e.target.remove(); }, true);
document.addEventListener('click', e => {
  if (gehouden) { gehouden = false; return; }
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (direct) { direct = false; return; }              // al afgehandeld bij aanraken
  tril(d.key ? 'zwaar' : 'tik');
  if (d.key) druk(d.key);
  else if ('speel' in d) speelpauze();
  else if ('trilaan' in d) { S.tril = S.tril === false; bewaar(); teken(); tril('goed'); }
  else if (d.tab) { const m = $('#main'); tab = d.tab; wijzig = false; teken(); m.scrollTop = 0; m.classList.remove('wissel'); void m.offsetWidth; m.classList.add('wissel'); }
  else if (d.fav) wijzig ? bewerk(S.fav[+d.fav], +d.fav) : start(S.fav[+d.fav]);
  else if (d.do === 'wijzig') { wijzig = !wijzig; tekenZoek(); }
  else if (d.recent) { const r = S.recent[+d.recent]; start(metWeg(r)); }
  else if (d.speelz) { const p = uitZoek(d.speelz); start(metWeg(p)); }
  else if (d.ster) {
    const opt = d.ster.split(';').map(uitZoek), al = S.fav.findIndex(f => opt.some(o => zelfde(f, o)));
    const zetFav = p => { S.fav.unshift(p); bewaar(); sluitLaag(); tekenZoek(); };
    if (al >= 0) { const terug = momentopname(), t = S.fav[al].titel; S.fav.splice(al, 1); bewaar(); tekenZoek(); meld(`${t} is weg`, terug); }
    else if (opt.length === 1) zetFav(opt[0]);
    else { laag('Waar kijk je dit?', `<p>${esc(opt[0].titel)} staat op meer diensten.</p>${opt.map((o, i) => `<button class="dienst breed" style="--k:${dienst(o.dienst).kleur}" id="w${i}">${dienst(o.dienst).naam}</button>`).join('')}`); opt.forEach((o, i) => { $('#w' + i).onclick = () => zetFav(o); }); }
  }
  else if (d.app) start({titel:dienst(d.app).naam, dienst:d.app, url:'', alleenApp:true});
  else if (d.schuif) { zet(d.schuif, {aan:!dienst(d.schuif).aan}); teken(); }
  else if (d.dienst) dienstScherm(d.dienst);
  else if (d.tv) kies(d.tv);
  else if (d.do === 'bijwerken') { if (nieuw && !haalt) { haalt = true; toonUpdate(); Native.update(nieuw.sha256); } }
  else if (d.do === 'zoekupdate') zoekUpdate(true);
  else if (d.do === 'tv') zoekTv();
  else if (d.do === 'nieuw') toevoegen(Z.q);
  else if (d.do === 'dicht' || d.do === 'stop') sluitLaag();
});

let weg = 0;
window.App = {
  net(type, data) {
    if (type === 'scandone') { const z = $('#zt'); if (z) z.textContent = Object.keys(gevonden).length ? 'Tik op je tv:' : data === '0' ? 'Je telefoon zit niet op wifi.' : 'Geen Samsung-tv gevonden.'; return; }
    if (type === 'update') { const n = data.indexOf('|'); return updateBericht(data.slice(0, n), data.slice(n + 1)); }
    const i = data.indexOf('|'), a = data.slice(0, i), rest = data.slice(i + 1);
    if (type === 'http') { const j = rest.indexOf('|'), f = httpWacht.get(+a); httpWacht.delete(+a); if (f) f({st:+rest.slice(0, j), body:rest.slice(j + 1)}); }
    else if (type === 'found') vondst(a, rest);
    else if (+a !== wsNr) return;                       // bericht van een oude verbinding
    else if (type === 'open') { if (rest && S.tv && !S.tv.pin) { S.tv.pin = rest; bewaar(); } }
    else if (type === 'msg') bericht(rest);
    else if (type === 'close') {
      if (wsKlaar && rest === 'ANDERE_TV') { S.tv.vreemd = true; bewaar(); klaar(new Error('Dit lijkt niet de tv waarmee je gekoppeld bent. Klopt het wel, kies hem dan opnieuw bij Instellingen.')); }
      else if (wsKlaar && wsKlaar.tls && !S.tv.token && !S.tv.pin) open(false);   // tv's uit 2016 kennen alleen de onversleutelde poort
      else if (wsKlaar) klaar(new Error('De tv is niet bereikbaar. Staat hij aan en zit je op dezelfde wifi?'));
      else zetStatus('uit');
    }
  },
  volume(harder) { if (S.tv) tril('licht'), druk(harder ? 'KEY_VOLUP' : 'KEY_VOLDOWN'); },
  pause() { weg = Date.now(); },
  resume() {
    // na lang wegblijven kan de verbinding stilletjes dood zijn: begin dan schoon
    if (weg && Date.now() - weg > 60000 && status === 'aan' && !bezig && !opname) { Native.wsClose(); zetStatus('uit'); }
    weg = 0; zoekUpdate(); if (S.tv && status === 'uit') info().then(i => { if (i && (i.device || {}).PowerState !== 'standby') verbind().catch(() => {}); });
  },
  back() { if ($('#lagen').innerHTML) { sluitLaag(); return true; } if (tab !== 'kijk') { tab = 'kijk'; teken(); return true; } if (Z.q) { Z = {q:'', lijst:null, fout:'', bezig:false}; teken(); return true; } return false; },
  shared(t) {
    const url = (t.match(/https?:\/\/\S+/) || [''])[0], d = DIENSTEN.find(d => url.toLowerCase().includes(d.id === 'hbo' ? 'max.com' : d.id === 'npo' ? 'npo' : d.id));
    const titel = t.replace(/https?:\/\/\S+/g, '').split('\n').map(x => x.trim()).filter(Boolean).sort((a, b) => a.length - b.length)[0] || '';
    if (d && !dienst(d.id).aan) zet(d.id, {aan:true});
    bewerk({titel:titel.slice(0, 80), dienst:d ? d.id : '', url, poster:''});
  },
};
teken(); App.resume();
if (!S.tv) zoekTv();

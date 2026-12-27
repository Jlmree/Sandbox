'use strict';
/* Zapper: afstandsbediening in twee uitvoeringen. Al het netwerkverkeer loopt via Native (zie Net.java). */
const APPS = [
  // ids: uit de bekende lijst met Samsung-app-codes, nieuwste eerst
  {id:'nlziet',    naam:'NLZIET',      kleur:'#a3215f', ids:'3202012022421', zoek:/nl\s?ziet/i, aan:true},
  {id:'videoland', naam:'Videoland',   kleur:'#b3261e', ids:'3201810017074', zoek:/videoland/i, aan:true},
  {id:'viaplay',   naam:'Viaplay',     kleur:'#6a3fb5', ids:'11111300404', zoek:/viaplay/i, aan:true},
  {id:'npo',       naam:'NPO Start',   kleur:'#a8480c', ids:'3201706014250', zoek:/^npo/i},
  {id:'netflix',   naam:'Netflix',     kleur:'#8f1018', ids:'3201907018807,11101200001', zoek:/^netflix/i},
  {id:'youtube',   naam:'YouTube',     kleur:'#a01c1c', ids:'111299001912', zoek:/^youtube$/i},
  {id:'disney',    naam:'Disney+',     kleur:'#1c4aa0', ids:'3201901017640,3202009021709,3202204027038', zoek:/^disney/i},
  {id:'prime',     naam:'Prime Video', kleur:'#0f6a96', ids:'3201910019365,3201512006785', zoek:/prime video/i},
  {id:'hbo',       naam:'HBO Max',     kleur:'#4a3a9c', ids:'3202301029760', zoek:/^(hbo\s*)?max\b/i},
];
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const wacht = ms => new Promise(r => setTimeout(r, ms));
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const tril = soort => { if (S.tril !== false) Native.buzz(soort || 'tik'); };
const I = {
  simpel:'<rect x="7" y="2" width="10" height="20" rx="3"/><circle cx="12" cy="9" r="2.500"/>', uitgebreid:'<rect x="6" y="2" width="12" height="20" rx="3"/><circle cx="12" cy="7" r="2"/><path d="M9.500 12.500h.01M12 12.500h.01M14.500 12.500h.01M9.500 15.500h.01M12 15.500h.01M14.500 15.500h.01M9.500 18.500h.01M12 18.500h.01M14.500 18.500h.01"/>',
  inst:'<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>', uit:'<path d="M12 3v8M6.500 6.500a8 8 0 1 0 11 0"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>',
  op:'<path d="M6 15l6-6 6 6"/>', neer:'<path d="M6 9l6 6 6-6"/>', li:'<path d="M15 6l-6 6 6 6"/>', re:'<path d="M9 6l6 6-6 6"/>', terug:'<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>',
  huis:'<path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6"/>', plus:'<path d="M12 5v14M5 12h14"/>', min:'<path d="M5 12h14"/>', stil:'<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>',
  play:'<path d="M7 5l11 7-11 7z"/>', pauze:'<path d="M8 5v14M16 5v14"/>', stop:'<path d="M6 6h12v12H6z"/>', vooruit:'<path d="M4 6l7 6-7 6zM13 6l7 6-7 6z"/>', achteruit:'<path d="M20 6l-7 6 7 6zM11 6l-7 6 7 6z"/>',
};
const ico = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

/* ---------- opslag ---------- */
let S = {tv:null, diensten:{}, tab:'simpel', vak:'apps', nav:'pijl', veegG:3, muisG:3, klik:'ok'};
try {
  const o = JSON.parse(localStorage.getItem('zapper') || '{}') || {}, ding = x => x && typeof x === 'object' && !Array.isArray(x);
  S = {...S, ...o, tv:ding(o.tv) && /^\d+\.\d+\.\d+\.\d+$/.test(o.tv.ip) ? o.tv : null, diensten:ding(o.diensten) ? o.diensten : {}};
  if (!['simpel', 'uitgebreid'].includes(S.tab)) S.tab = 'simpel';
  if (!['pijl', 'veeg', 'muis'].includes(S.nav)) S.nav = 'pijl';
  if (S.klik !== 'muis') S.klik = 'ok';
  for (const k of ['veegG', 'muisG']) if (![1, 2, 3, 4, 5].includes(S[k])) S[k] = 3;
} catch (e) { /* begin leeg */ }
const bewaar = () => { try { localStorage.setItem('zapper', JSON.stringify(S)); } catch (e) { meld('Opslaan lukt niet: geheugen vol'); } };
const DIENSTEN = APPS;
const dienst = id => { const d = APPS.find(x => x.id === id), c = S.diensten[id] || {}; return {...d, aan:c.aan ?? !!d.aan, ids:typeof c.ids === 'string' ? c.ids : d.ids}; };
const zet = (id, o) => { S.diensten[id] = {...(S.diensten[id] || {}), ...o}; bewaar(); };
const actief = () => APPS.map(d => dienst(d.id)).filter(d => d.aan);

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
/* Een Samsung uit 2020 luistert na het uitzetten nog een paar minuten naar de uitknop. Daarna slaapt hij dieper
   en helpt alleen wake-on-LAN, als 'Inschakelen met mobiel' op de tv aanstaat. We proberen daarom steeds beide. */
let wekt = null, startTot = 0;   // startTot: tot dan kan de tv nog aan het opstarten zijn, ook als je tussendoor stopte
const staatAan = i => i && (i.device || {}).PowerState !== 'standby';
async function zorgAan(stap = () => {}, minuten = 1) {
  const i = await info();
  if (staatAan(i)) { onthoudMac(i); await verbind(); return; }
  if (status === 'aan') { Native.wsClose(); zetStatus('uit'); }
  stap('Tv wordt aangezet');
  const w = wekt = {stop:false}, tot = Date.now() + minuten * 60000; tekenStatus();
  try {
    // De uitknop is een wisselknop: tijdens het opstarten zegt de tv nog 'standby' en zou een tweede druk hem weer uitzetten.
    // Antwoordt de tv meteen, dan drukken we direct. Komt hij net uit zijn slaap, dan krijgt hij eerst de tijd om zelf op te starten.
    let nu = i, magNa = i ? startTot : Infinity;
    for (let n = 0; Date.now() < tot; n++) {
      if (w.stop) throw new Error('Gestopt met aanzetten');
      if (!nu) magNa = Infinity;
      else if (magNa === Infinity) magNa = Date.now() + 14000;
      if (nu && Date.now() >= magNa) {
        magNa = startTot = Date.now() + 25000;
        await toets('KEY_POWER').catch(() => { magNa = Date.now() + 3000; startTot = 0; });
      }
      if (S.tv.mac) Native.wake(S.tv.mac, S.tv.ip);
      await wacht(1500); nu = await info();
      if (staatAan(nu)) { startTot = 0; onthoudMac(nu); if (status === 'aan') { Native.wsClose(); zetStatus('uit'); } await wacht(2500); await verbind(); aanSinds = Date.now(); return; }
    }
    const e = new Error('De tv gaat niet aan'); e.slaapt = true; throw e;
  } finally { if (wekt === w) wekt = null; tekenStatus(); }
}
/* Met kabel heeft de tv een ander adres dan met wifi; hij noemt zelf het adres dat nu in gebruik is */
function onthoudMac(i) { const m = (i.device || {}).wifiMac; if (S.tv && /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(m || '') && m !== S.tv.mac) { S.tv.mac = m; bewaar(); } }
async function zetAan(minuten = 1) {
  if (opent) return; opent = true;
  try { await zorgAan(meld, minuten); tril('goed'); } catch (e) { tril('fout'); if (e.slaapt) hulpAan(); else meld(e.message); } finally { opent = false; volgendeWens(); }
}
function hulpAan() {
  laag('De tv gaat niet aan', `<p>Waarschijnlijk slaapt hij te diep om Zapper te horen. Dit helpt meestal, en hoeft maar één keer:</p>
    <ol class="stappen"><li>Zet de tv aan met de gewone afstandsbediening.</li><li>Ga op de tv naar <b>Instellingen &gt; Algemeen &gt; Netwerk &gt; Expertinstellingen</b>.</li><li>Zet <b>Inschakelen met mobiel</b> aan.</li><li>Verbind je telefoon met de router waar ook de tv op zit.</li></ol>
    <button class="knop hoofd breed" id="weer">Nog eens proberen</button><button class="knop breed" id="blijf">Blijf 6 minuten proberen</button>
    <p class="zacht" style="margin-top:12px">Sommige tv's worden in hun slaap elke paar minuten even wakker. Dan kan blijven proberen toch lukken. Laat Zapper zolang open.</p>`);
  $('#weer').onclick = () => { sluitLaag(); zetAan(); };
  $('#blijf').onclick = () => { sluitLaag(); Native.awake(true); zetAan(6).finally(() => Native.awake(false)); };
}

/* ---------- apps openen ---------- */
const appUrl = id => basis() + 'applications/' + encodeURIComponent(id);
let opent = false, wens = null, opentNaam = '', aanSinds = 0, zelfGedrukt = 0;
async function openApp(id) {
  if (!S.tv) return zoekTv();
  const d = dienst(id), codes = d.ids.split(',');
  if (opent) { wens = id; meld(`${d.naam} opent zodra de tv klaar is`); return; }   // laatste keuze wint
  opent = true; wens = null; opentNaam = d.naam; tekenStatus(); meld(`${d.naam} openen`);
  try {
    await zorgAan(() => meld(`Tv gaat aan, daarna opent ${d.naam}`));
    if (wens) return;
    const t0 = Date.now(), vers = () => t0 - aanSinds < 45000;
    if (!vers()) {
      if (await startCode(codes)) { await wacht(2500); if (wens || zelfGedrukt > t0) return; const st = await kijkApp(codes); if (st !== 'uit') return; }
      else if (await kijkApp(codes) === 'weg') throw new Error(`${d.naam} staat niet op je tv. Installeer de app eerst op de tv.`);
    }
    await houdVol(d, codes, t0);
  } catch (e) { tril('fout'); if (e.slaapt) hulpAan(); else meld(e.message); }
  finally { opent = false; opentNaam = ''; tekenStatus(); volgendeWens(); }
}
function volgendeWens() { const w = wens; wens = null; if (w && S.tv) openApp(w); }
async function startCode(codes) { for (const c of codes) { const r = await http('POST', appUrl(c)); if (r.st >= 200 && r.st < 300) return true; } return false; }
/* zichtbaar, loopt (wel gestart, niet in beeld), uit, weg (tv kent de app niet) of stil (tv zegt niets) */
async function kijkApp(codes) {
  let uit = 'weg';
  for (const c of codes) {
    const r = await http('GET', appUrl(c)); if (r.st === 404) continue; if (r.st !== 200) { uit = 'stil'; continue; }
    try { const j = JSON.parse(r.body); if (j.visible) return 'zichtbaar'; uit = j.running ? 'loopt' : 'uit'; } catch (e) { uit = 'stil'; }
  }
  return uit;
}
/* Net na het aanzetten laadt het beginscherm nog. De tv weigert of negeert de app dan, of zet zijn beginscherm eroverheen.
   Daarom blijven we kijken en proberen, tot de app even stabiel in beeld staat of de kijker zelf een knop gebruikt. */
async function houdVol(d, codes, t0) {
  let goed = 0, vorige = 0, pogingen = 0, gelukt = false, gezien = false;
  const tot = t0 + (t0 - aanSinds < 45000 ? 45000 : 10000);   // staat de tv al langer aan, dan heeft lang proberen geen zin
  while (Date.now() < tot) {
    if (wens || zelfGedrukt > t0) return;
    const st = await kijkApp(codes), nu = Date.now(); if (st !== 'weg') gezien = true;
    if (st === 'zichtbaar') { goed = goed || nu; if (nu - goed > 5000 && nu - aanSinds > 15000) return; }
    else {
      goed = 0;
      if (gelukt && (st === 'loopt' || st === 'stil') && pogingen >= 2) return;    // sommige tv's melden nooit dat een app in beeld is
      if (nu - vorige > 3500 && !(wens || zelfGedrukt > t0)) { vorige = nu; if (await startCode(codes)) { gelukt = true; if (st === 'loopt' || st === 'stil') pogingen++; } }
    }
    await wacht(1000);
  }
  throw new Error(gelukt || gezien ? `${d.naam} start niet. Probeer het nog eens nu de tv aan is.` : `${d.naam} staat niet op je tv. Installeer de app eerst op de tv.`);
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
let inst = false;
const t = (key, inhoud, label = '', klas = '') => `<button class="rub ${klas}" data-key="${key}" ${label ? `aria-label="${label}"` : ''}>${inhoud}</button>`;
const met = (i, n) => `${ico(i)}<span>${n}</span>`;
const appKnop = d => `<button class="rub app" data-app="${d.id}"><i style="background:${d.kleur}"></i><span>${d.naam}</span></button>`;
/* Drie manieren om te navigeren. Vegen stuurt gewone pijltjes en werkt dus overal; de muis alleen waar de tv een aanwijzer toont. */
const MANIEREN = {pijl:'Pijltjes', veeg:'Vegen', muis:'Muis'};
const kruis = () => `<div class="kruis"><button data-key="KEY_UP" aria-label="Omhoog">${ico('op')}</button><button data-key="KEY_LEFT" aria-label="Links">${ico('li')}</button><button class="ok" data-key="KEY_ENTER">OK</button><button data-key="KEY_RIGHT" aria-label="Rechts">${ico('re')}</button><button data-key="KEY_DOWN" aria-label="Omlaag">${ico('neer')}</button></div>`;
const vlak = () => S.nav === 'muis'
  ? `<div class="muisvak"><div class="duim muis" id="duim"><b>Schuif om te wijzen</b><span id="tikuitleg">${tikUitleg()}</span></div><div class="twee">${[['ok', 'OK'], ['muis', 'Muisklik']].map(([k, n]) => `<button class="rub licht" data-klik="${k}">${n}</button>`).join('')}</div></div>`
  : '<div class="duim veeg" id="duim"><b>Veeg met je duim</b><span>Tik is OK, blijf duwen om door te lopen</span></div>';
const tikUitleg = () => `Tikken is ${S.klik === 'muis' ? 'muisklik' : 'OK'}`;
/* Dit blok staat in beide versies op precies dezelfde plek, onderin bij je duim. */
const basisblok = zenders => `<div class="manier" role="group" aria-label="Manier van bedienen">${Object.entries(MANIEREN).map(([k, n]) => `<button data-nav="${k}" aria-pressed="${S.nav === k}">${n}</button>`).join('')}</div>
  <div class="kern ${zenders && S.nav === 'pijl' ? 'metzender' : ''}"><div class="wip" role="group" aria-label="Volume">${t('KEY_VOLUP', ico('plus'), 'Harder', 'licht')}<small>Volume</small>${t('KEY_VOLDOWN', ico('min'), 'Zachter', 'licht')}${t('KEY_MUTE', ico('stil'), 'Geluid uit')}</div>
  ${S.nav === 'pijl' ? kruis() : vlak()}
  ${zenders && S.nav === 'pijl' ? `<div class="wip" role="group" aria-label="Zender">${t('KEY_CHUP', ico('op'), 'Volgende zender')}<small>Zender</small>${t('KEY_CHDOWN', ico('neer'), 'Vorige zender')}${t('KEY_CH_LIST', 'Lijst', 'Zenderlijst')}</div>` : ''}</div>
  <div class="twee onder">${t('KEY_RETURN', met('terug', 'Terug'), '', 'licht')}${t('KEY_HOME', met('huis', 'Home'), '', 'licht')}</div>`;
const simpel = () => `<div class="ab simpel"><div class="boven">${actief().length ? `<div class="appslijst">${actief().slice(0, 3).map(appKnop).join('')}</div>` : ''}</div>${basisblok(false)}</div>`;
const VAKKEN = {
  apps:['Apps', () => `<div class="drie">${actief().map(appKnop).join('') || '<button class="rub" data-tab="inst" style="grid-column:1/-1">Kies apps bij Instellingen</button>'}</div>`],
  cijfers:['Cijfers', () => `<div class="drie cijfers">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => t('KEY_' + n, n)).join('')}${t('KEY_PRECH', 'Vorige', 'Vorige zender')}${t('KEY_0', 0)}${t('KEY_GUIDE', 'Gids')}</div>`],
  tekst:['Typen', () => `<form class="rij" id="tikform"><input class="veld" id="tik" placeholder="Tekst naar de tv" aria-label="Tekst naar de tv" autocomplete="off"><button class="knop hoofd" style="flex:none">Stuur</button></form><p class="zacht" style="margin:10px 0 0">Zet op de tv eerst een zoekveld open. Niet elke app neemt tekst over.</p>`],
  meer:['Meer', () => `<div class="drie">${t('KEY_SOURCE', 'Bron')}${t('KEY_MENU', 'Menu')}${t('KEY_TOOLS', 'Opties')}${t('KEY_TTX_MIX', 'Teletekst')}${t('KEY_INFO', 'Info')}${t('KEY_EXIT', 'Sluiten')}</div><div class="vier kleur">${t('KEY_RED', '', 'Rood', 'kl r')}${t('KEY_GREEN', '', 'Groen', 'kl g')}${t('KEY_YELLOW', '', 'Geel', 'kl y')}${t('KEY_CYAN', '', 'Blauw', 'kl b')}</div>`],
};
const uitgebreid = () => `<div class="ab uitg"><div class="boven"><div class="kiesvak" role="tablist">${Object.entries(VAKKEN).map(([k, [n]]) => `<button role="tab" aria-selected="${S.vak === k}" data-vak="${k}">${n}</button>`).join('')}</div><div id="vak"></div></div>
  <div class="vijf">${t('KEY_REWIND', ico('achteruit'), 'Terugspoelen')}${t('KEY_PLAY', ico('play'), 'Afspelen')}${t('KEY_PAUSE', ico('pauze'), 'Pauze')}${t('KEY_STOP', ico('stop'), 'Stop')}${t('KEY_FF', ico('vooruit'), 'Vooruitspoelen')}</div>${basisblok(true)}</div>`;
function tekenVak() {
  const v = $('#vak'); if (!v) return; if (!VAKKEN[S.vak]) S.vak = 'apps';
  document.querySelectorAll('[data-vak]').forEach(b => b.setAttribute('aria-selected', b.dataset.vak === S.vak));
  v.innerHTML = VAKKEN[S.vak][1]();
  const f = $('#tikform'); if (f) f.onsubmit = e => { e.preventDefault(); const x = $('#tik').value; if (!S.tv) return zoekTv(); if (x) tekst(x).then(() => { $('#tik').value = ''; tril('goed'); }, g => { tril('fout'); meld(g.message); }); };
}
const GEVOEL = ['Heel rustig', 'Rustig', 'Normaal', 'Gevoelig', 'Heel gevoelig'];
function instellingen() {
  return `<h2 style="margin-top:8px">Tv</h2>${S.tv ? `<p>${esc(S.tv.naam)}<br><span class="zacht">${esc(S.tv.model || '')} ${esc(S.tv.ip)}</span></p>` : ''}<button class="knop" data-do="tv">${S.tv ? 'Andere tv kiezen' : 'Zoek mijn tv'}</button>
    <h2>Gevoel</h2><div class="schak"><button data-trilaan>Trillen bij aanraken<br><span class="zacht">volgt ook de trilinstelling van je telefoon</span></button><button class="schuif" role="switch" aria-checked="${S.tril !== false}" aria-label="Trillen bij aanraken" data-trilaan></button></div>
    <h2>Gevoeligheid</h2>${[['veegG', 'Vegen'], ['muisG', 'Muis']].map(([k, n]) => `<label for="${k}" class="regel"><span>${n}</span><output id="${k}o">${GEVOEL[S[k] - 1]}</output></label><input type="range" id="${k}" data-gevoel="${k}" min="1" max="5" step="1" value="${S[k]}">`).join('')}
    <div class="duim veeg proef" id="duim" data-proef><b id="proef" aria-live="polite">Probeer het vegen hier</b><span>Dit gaat niet naar de tv</span></div>
    <h2>Apps</h2><p class="zacht">Bij Uitgebreid zie je ze allemaal, bij Simpel de eerste drie.</p>${APPS.map(x => { const d = dienst(x.id); return `<div class="schak"><button data-schuif="${d.id}">${d.naam}</button><button class="schuif" role="switch" aria-checked="${!!d.aan}" aria-label="${d.naam}" data-schuif="${d.id}"></button></div>`; }).join('')}
    ${VERSIE ? `<h2>Versie 1.${VERSIE}</h2><button class="knop" data-do="zoekupdate">Zoek naar updates</button>` : ''}`;
}
function teken() {
  const nu = inst ? 'inst' : S.tab;
  $('#uit').innerHTML = ico('uit');
  $('#nav').innerHTML = [['simpel', 'Simpel'], ['uitgebreid', 'Uitgebreid'], ['inst', 'Instellingen']].map(([k, n]) => `<button data-tab="${k}" class="${k === nu ? 'nu' : ''}" ${k === nu ? 'aria-current="page"' : ''}>${ico(k)}${n}</button>`).join('');
  $('#main').innerHTML = '<div id="update"></div>' + (inst ? instellingen() : S.tab === 'simpel' ? simpel() : uitgebreid());
  $('#main').classList.toggle('vast', !inst);
  tekenVak(); tekenStatus(); toonUpdate();
}
function tekenStatus() {
  $('#lamp').className = wekt || opentNaam ? 'bezig' : status === 'aan' ? 'aan' : status === 'bezig' ? 'bezig' : '';
  $('#statustekst').textContent = !S.tv ? 'Tik om je tv te kiezen' : wekt ? 'Tv aanzetten… tik hier om te stoppen' : opentNaam ? opentNaam + ' openen…' : status === 'bezig' ? 'Verbinden met ' + S.tv.naam : S.tv.naam;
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
function meld(x) { const m = $('#melding'); m.textContent = x; m.style.display = 'block'; clearTimeout(meldKlok); meldKlok = setTimeout(() => { m.style.display = 'none'; }, Math.max(2500, x.length * 70)); }

let wachtNr = 0, uitKlok;
async function druk(k) {
  if (!S.tv) return zoekTv();
  if (!/VOL|MUTE/.test(k)) zelfGedrukt = Date.now();   // wie zelf bedient, wil niet dat een app er alsnog tussen springt
  try {
    if (k === 'KEY_POWER') {
      if (wekt) return meld('De tv start op, even geduld');   // ongeduldig tikken mag hem niet weer uitzetten
      if (!staatAan(await info())) return zetAan();     // altijd vragen: de tv kan met een andere afstandsbediening zijn uitgezet
    }
    if (status !== 'aan') {
      const n = ++wachtNr, i = await info(); if (n !== wachtNr) return;
      if (i && !staatAan(i)) return meld(wekt ? 'De tv start nog op' : 'De tv staat uit. Tik rechtsboven op aan/uit.');
      await verbind(); if (n !== wachtNr) return;
    }   // niet opsparen: alleen de laatste tik telt
    await toets(k);
    if (k === 'KEY_POWER') { clearTimeout(uitKlok); uitKlok = setTimeout(() => { Native.wsClose(); zetStatus('uit'); }, 1500); }
  } catch (e) { tril('fout'); meld(e.message); }
}
/* ---------- duimvlak ---------- */
const muis = o => stuur({method:'ms.remote.control', params:{...o, TypeOfRemote:'ProcessMouseDevice'}}).catch(e => { meld(e.message); });
let duim = null;
/* Niet elke tv-app luistert naar een muisklik; veel reageren alleen op OK. De knop die je het laatst gebruikte, hoort bij tikken op het vlak. */
async function klik() { if (S.klik === 'ok') return druk('KEY_ENTER'); await muis({Cmd:'LeftClick'}); muis({Cmd:'Move', Position:{x:0, y:0, Time:String(Date.now())}}); }
const stap = () => [66, 50, 38, 27, 18][S.veegG - 1];          // zoveel puntjes vegen voor één stap
const snelheid = () => [.45, .7, 1, 1.5, 2.2][S.muisG - 1];   // hoe ver de muis meegaat
/* In het proefvlak bij Instellingen zie je de stappen, maar gaat er niets naar de tv */
const PIJL = {KEY_UP:'↑', KEY_DOWN:'↓', KEY_LEFT:'←', KEY_RIGHT:'→', KEY_ENTER:'OK'};
function duimStuur(k) { if (duim && duim.proef) { const p = $('#proef'); p.textContent = ((p.dataset.vers = (p.dataset.vers || '') + ' ' + PIJL[k]).trim().split(' ').slice(-9).join(' ')); } else druk(k); }
const duimModus = () => duim && duim.proef ? 'veeg' : S.nav;
function duimStap(k) { tril('licht'); duimStuur(k); duim.stap = k; duim.gestapt = true; clearInterval(duim.loop); duim.loop = setTimeout(function n() { if (!duim || !duim.stap) return; tril('licht'); duimStuur(duim.stap); duim.loop = setTimeout(n, 140); }, 480); }
document.addEventListener('pointerdown', e => {
  const v = e.target.closest('#duim'); if (!v || duim) return;
  duim = {id:e.pointerId, x:e.clientX, y:e.clientY, bx:e.clientX, by:e.clientY, t:Date.now(), px:0, py:0, ver:false, proef:'proef' in v.dataset}; v.classList.add('raak');
  if (!S.tv && !duim.proef) { duimLos(); zoekTv(); }
});
document.addEventListener('pointermove', e => {
  if (!duim || e.pointerId !== duim.id) return;
  const dx = e.clientX - duim.x, dy = e.clientY - duim.y;
  if (Math.hypot(e.clientX - duim.bx, e.clientY - duim.by) > 9) duim.ver = true;
  if (duimModus() === 'veeg') {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < stap()) return;
    duimStap(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'KEY_RIGHT' : 'KEY_LEFT') : (dy > 0 ? 'KEY_DOWN' : 'KEY_UP'));
    duim.x = e.clientX; duim.y = e.clientY;
  } else if (duim.ver && (Date.now() - duim.t > 120 || Math.hypot(e.clientX - duim.bx, e.clientY - duim.by) > 20)) {
    // sneller schuiven gaat verder, langzaam schuiven is precies; hooguit 30 keer per seconde sturen
    const f = (2 + Math.min(4, Math.hypot(dx, dy) / 5)) * snelheid(); duim.px += dx * f; duim.py += dy * f; duim.x = e.clientX; duim.y = e.clientY;
    if (!duim.wacht) duim.wacht = setTimeout(() => { if (duim) muisStuur(duim); }, 33);
  }
});
function muisStuur(d) { d.wacht = 0; const x = Math.round(d.px), y = Math.round(d.py); d.px -= x; d.py -= y; if (x || y) muis({Cmd:'Move', Position:{x, y, Time:String(Date.now())}}); }
function duimLos() { if (duim) { clearTimeout(duim.loop); clearTimeout(duim.wacht); } duim = null; const v = $('#duim'); if (v) v.classList.remove('raak'); }
document.addEventListener('pointerup', e => {
  if (!duim || e.pointerId !== duim.id) return; const d = duim;
  const m = duimModus(), duur = Date.now() - d.t, ver = Math.hypot(e.clientX - d.bx, e.clientY - d.by);
  // een duim schuift bij een snelle tik altijd een beetje
  const tik = !d.gestapt && (!d.ver ? duur <= 600 : duur <= 300 && ver < 20);
  if (m === 'muis' && d.ver && !tik) muisStuur(d);
  if (tik && d.proef) duimStuur('KEY_ENTER');
  duimLos(); if (!tik) return;
  tril('zwaar'); if (d.proef) return; if (m === 'muis') klik(); else druk('KEY_ENTER');
});
document.addEventListener('pointercancel', duimLos);
window.addEventListener('blur', duimLos);

/* Tv-knoppen gaan af bij aanraken, niet bij loslaten: dat scheelt een merkbare vertraging. Aan/uit wacht wel, tegen vergissingen. */
let houd = null, direct = false;
const HERHAAL = /VOL|CH(UP|DOWN)$|_UP$|_DOWN$|_LEFT$|_RIGHT$/;
const los = () => { clearTimeout(houd); houd = null; document.querySelectorAll('button.druk').forEach(b => b.classList.remove('druk')); };
document.addEventListener('pointerdown', e => {
  if (e.button) return;
  const b = e.target.closest('button'); direct = false; clearTimeout(houd);
  if (!b || b.disabled) return;
  b.classList.add('druk'); const k = b.dataset.key;
  if (!k || k === 'KEY_POWER') return;
  direct = true; tril(k === 'KEY_ENTER' ? 'zwaar' : 'tik'); druk(k);
  if (HERHAAL.test(k)) houd = setTimeout(function n() { if (status === 'aan') { tril('licht'); druk(k); } houd = setTimeout(n, 110); }, 380);
});
for (const x of ['pointerup', 'pointercancel']) document.addEventListener(x, () => { los(); setTimeout(() => { direct = false; }, 60); });
document.addEventListener('input', e => {
  const k = e.target.dataset.gevoel; if (!k) return;
  S[k] = +e.target.value; bewaar(); $('#' + k + 'o').textContent = GEVOEL[S[k] - 1]; tril('licht');
});
document.addEventListener('contextmenu', e => { if (!e.target.closest('input')) e.preventDefault(); });
document.addEventListener('scroll', los, true);
window.addEventListener('blur', los);
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (direct) { direct = false; return; }              // al afgehandeld bij aanraken
  tril(d.key || d.klik ? 'zwaar' : 'tik');
  if (d.key) druk(d.key);
  else if ('trilaan' in d) { S.tril = S.tril === false; bewaar(); teken(); tril('goed'); }
  else if (d.tab) { const m = $('#main'); inst = d.tab === 'inst'; if (!inst) { S.tab = d.tab; bewaar(); } teken(); m.scrollTop = 0; m.classList.remove('wissel'); void m.offsetWidth; m.classList.add('wissel'); }
  else if (d.klik) { S.klik = d.klik; bewaar(); $('#tikuitleg').textContent = tikUitleg(); klik(); }
  else if (d.nav) { S.nav = d.nav; bewaar(); teken(); }
  else if (d.vak) { S.vak = d.vak; bewaar(); tekenVak(); }
  else if (d.app) openApp(d.app);
  else if (d.schuif) { const y = $('#main').scrollTop; zet(d.schuif, {aan:!dienst(d.schuif).aan}); teken(); $('#main').scrollTop = y; }
  else if (d.tv) kies(d.tv);
  else if (d.do === 'bijwerken') { if (nieuw && !haalt) { haalt = true; toonUpdate(); Native.update(nieuw.sha256); } }
  else if (d.do === 'zoekupdate') zoekUpdate(true);
  else if (d.do === 'tv') { if (wekt) { wens = null; wekt.stop = true; } else zoekTv(); }
  else if (d.do === 'dicht') sluitLaag();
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
    if (weg && Date.now() - weg > 60000 && status === 'aan') { Native.wsClose(); zetStatus('uit'); }
    weg = 0; zoekUpdate(); if (S.tv && status === 'uit') info().then(i => { if (i && (i.device || {}).PowerState !== 'standby') verbind().catch(() => {}); });
  },
  back() { if ($('#lagen').innerHTML) { sluitLaag(); return true; } if (inst) { inst = false; teken(); return true; } return false; },
};
teken(); App.resume();
if (!S.tv) zoekTv();

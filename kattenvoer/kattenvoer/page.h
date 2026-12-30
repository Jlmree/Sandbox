#pragma once
// Automatisch gemaakt door tools/maak_pagina.py uit dashboard/index.html. Niet met de hand aanpassen.
static const char PAGE[] PROGMEM = R"HTML(<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kattenvoer</title>
<meta name="theme-color" content="#2B2F27">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" media="print" onload="this.media='all'" href="https://fonts.googleapis.com/css2?family=Share+Tech+Mono&family=Inter:wght@400;600;750&family=Nunito:wght@400;600;800&display=swap">
<script>
// Thema van dit toestel (staat in de browser). "auto": overdag Strak, 's avonds/donkere modus Nacht.
function kvTheme(){let t='lcd';try{t=localStorage.getItem('kv-thema')||'lcd'}catch(e){}
const r=t==='auto'?(matchMedia('(prefers-color-scheme: dark)').matches?'nacht':'strak'):t;
document.documentElement.setAttribute('data-theme',r);
const m=document.querySelector('meta[name=theme-color]');if(m)m.content=getComputedStyle(document.documentElement).getPropertyValue('--case').trim()||'#2B2F27';return t}
kvTheme();try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',kvTheme)}catch(e){}
</script>
<style>
/* Thema's: elk toestel kiest zijn eigen (opgeslagen in de browser). Standaard: LCD-weegschaal. */
:root,[data-theme=lcd]{color-scheme:light;
--case:#2B2F27;--case-t:#CBD5B5;--case-line:#4A5240;--pill-bg:#1C2016;
--bg:#2B2F27;--card:#A9B78F;--well:#B8C59E;--t1:#1C2416;--t2:#34402A;--line:#8C9A73;--grid:#1C241626;
--accent:#1C2416;--accent-soft:#1C24161c;--on-accent:#A9B78F;--s1:#1C2416;--s2:#7A3B10;--s3:#2E5B52;--s4:#6B5300;--s5:#6A2C55;
--avg:#B8481A;--good:#1D4A18;--warn:#5A4600;--serious:#6A310A;--crit:#8A1D10;
--font:"Share Tech Mono",ui-monospace,"SFMono-Regular",Menlo,Consolas,monospace;--r:6px;--rs:3px;
--card-bd:2px solid #141A10;--card-sh:inset 0 2px 8px #0000002a,0 0 0 4px #23271F;--tile-sh:inset 0 2px 6px #00000024;
--caps:uppercase;--h-ls:.08em;--num-w:400;--num-ls:.05em;--dot:#7FBF5A;
--track:repeating-linear-gradient(90deg,var(--line) 0 9px,transparent 9px 12px);
--fill:repeating-linear-gradient(90deg,var(--t1) 0 9px,transparent 9px 12px)}
[data-theme=strak]{color-scheme:light;
--case:#F4F6F9;--case-t:#0B0D12;--case-line:#E3E6EB;--pill-bg:#FFFFFF;
--bg:#F4F6F9;--card:#FFFFFF;--well:#F4F6F9;--t1:#0B0D12;--t2:#59616E;--line:#E3E6EB;--grid:#0B0D1214;
--accent:#2453E8;--accent-soft:#2453E814;--on-accent:#FFFFFF;--s1:#2453E8;--s2:#D9480F;--s3:#0B7148;--s4:#9A6700;--s5:#8E3FB0;
--avg:#D9480F;--good:#0B7148;--warn:#9A6700;--serious:#C2410C;--crit:#C0262D;
--font:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--r:14px;--rs:8px;
--card-bd:1px solid var(--line);--card-sh:none;--tile-sh:none;
--caps:none;--h-ls:-.01em;--num-w:750;--num-ls:-.02em;--dot:#2453E8;
--track:var(--line);--fill:var(--accent)}
[data-theme=nacht]{color-scheme:dark;
--case:#0B0D12;--case-t:#F1F3F6;--case-line:#2A303C;--pill-bg:#171B24;
--bg:#0B0D12;--card:#171B24;--well:#0F1218;--t1:#F1F3F6;--t2:#A3ABB8;--line:#2A303C;--grid:#FFFFFF14;
--accent:#6E93FF;--accent-soft:#6E93FF22;--on-accent:#0B0D12;--s1:#6E93FF;--s2:#FF9A5C;--s3:#4CC38A;--s4:#E8C35A;--s5:#C79BFF;
--avg:#FF9A5C;--good:#4CC38A;--warn:#E8C35A;--serious:#FF9A5C;--crit:#FF6B6B;
--font:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--r:14px;--rs:8px;
--card-bd:1px solid var(--line);--card-sh:none;--tile-sh:none;
--caps:none;--h-ls:-.01em;--num-w:750;--num-ls:-.02em;--dot:#6E93FF;
--track:var(--line);--fill:var(--accent)}
[data-theme=kraft]{color-scheme:light;
--case:#F3E9D8;--case-t:#3B2A1A;--case-line:#D9C7A8;--pill-bg:#FAF3E6;
--bg:#F3E9D8;--card:#FAF3E6;--well:#F3E9D8;--t1:#3B2A1A;--t2:#6A5440;--line:#D9C7A8;--grid:#3B2A1A18;
--accent:#A8481F;--accent-soft:#A8481F18;--on-accent:#FFF8EE;--s1:#A8481F;--s2:#3B6E5A;--s3:#7A5A1A;--s4:#5A4A8A;--s5:#8A2E3E;
--avg:#3B6E5A;--good:#3B6E3A;--warn:#8A6100;--serious:#A8481F;--crit:#A32020;
--font:Georgia,"Times New Roman",serif;--r:6px;--rs:4px;
--card-bd:1px solid var(--line);--card-sh:0 1px 0 #D9C7A8;--tile-sh:none;
--caps:none;--h-ls:0;--num-w:700;--num-ls:0;--dot:#A8481F;
--track:var(--line);--fill:var(--accent)}
[data-theme=speels]{color-scheme:light;
--case:#FFF3F6;--case-t:#2B2140;--case-line:#F6D5DF;--pill-bg:#FFFFFF;
--bg:#FFF3F6;--card:#FFFFFF;--well:#FFF3F6;--t1:#2B2140;--t2:#6A5E7E;--line:#F6D5DF;--grid:#2B214014;
--accent:#C93D6B;--accent-soft:#C93D6B18;--on-accent:#FFFFFF;--s1:#C93D6B;--s2:#2E8C7A;--s3:#6A4FC4;--s4:#B87A00;--s5:#2F6FB8;
--avg:#2E8C7A;--good:#1F7A4F;--warn:#9A6700;--serious:#C2410C;--crit:#C0262D;
--font:Nunito,"Trebuchet MS",system-ui,sans-serif;--r:22px;--rs:14px;
--card-bd:1px solid var(--line);--card-sh:0 4px 14px #C93D6B12;--tile-sh:0 2px 8px #C93D6B10;
--caps:none;--h-ls:0;--num-w:800;--num-ls:-.01em;--dot:#C93D6B;
--track:var(--line);--fill:var(--accent)}
[data-theme=terminal]{color-scheme:dark;
--case:#070A07;--case-t:#7CE3A0;--case-line:#1C2A1F;--pill-bg:#0E140E;
--bg:#070A07;--card:#0E140E;--well:#070A07;--t1:#7CE3A0;--t2:#55A877;--line:#1C2A1F;--grid:#7CE3A01c;
--accent:#7CE3A0;--accent-soft:#7CE3A01c;--on-accent:#070A07;--s1:#7CE3A0;--s2:#E3C77C;--s3:#7CC7E3;--s4:#E37CB4;--s5:#B4A0FF;
--avg:#E3C77C;--good:#7CE3A0;--warn:#E3C77C;--serious:#E3A07C;--crit:#FF7B7B;
--font:ui-monospace,"SFMono-Regular",Menlo,Consolas,monospace;--r:2px;--rs:2px;
--card-bd:1px solid var(--line);--card-sh:none;--tile-sh:none;
--caps:lowercase;--h-ls:0;--num-w:400;--num-ls:0;--dot:#7CE3A0;
--track:repeating-linear-gradient(90deg,var(--line) 0 8px,transparent 8px 10px);
--fill:repeating-linear-gradient(90deg,var(--accent) 0 8px,transparent 8px 10px)}
[data-theme=lcd] button.b.sec,[data-theme=lcd] input,[data-theme=lcd] .seg{border-color:var(--t1)}
[data-theme=terminal] h2::before{content:"# ";color:var(--t2)}
[data-theme=terminal] h1::after{content:"_";animation:blink 1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}
@media(prefers-reduced-motion:reduce){[data-theme=terminal] h1::after{animation:none}}
*{box-sizing:border-box}
body{margin:0;font:15px/1.45 var(--font);background:var(--case);color:var(--t1)}
main{max-width:1080px;margin:0 auto;padding:16px 14px 40px}
header{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:4px 2px 14px}
h1{font-size:1.25em;margin:0;flex:1;color:var(--case-t);letter-spacing:calc(var(--h-ls) * 2);text-transform:var(--caps);font-weight:var(--num-w)}
h1::before{content:"";display:inline-block;width:10px;height:10px;margin-right:10px;border-radius:50%;background:var(--dot);vertical-align:1px}
h2{font-size:.95em;margin:0;letter-spacing:var(--h-ls);text-transform:var(--caps);font-weight:calc(var(--num-w) - 100)}
.pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:var(--rs);font-size:.85em;background:var(--pill-bg);color:var(--case-t);border:1px solid var(--case-line)}
.pill i{width:9px;height:9px;border-radius:50%;display:inline-block}
.demo{background:var(--pill-bg);color:var(--case-t);border:1px solid var(--case-line);border-radius:var(--r);padding:10px 14px;margin-bottom:14px;font-size:.9em}
.demo code{color:var(--case-t)}
.grid{display:grid;gap:12px;grid-template-columns:repeat(12,1fr)}
.card{background:var(--card);border:var(--card-bd);border-radius:var(--r);padding:16px;grid-column:span 12;min-width:0;box-shadow:var(--card-sh)}
@media(min-width:760px){.half{grid-column:span 6}.third{grid-column:span 4}}
.hero{display:flex;gap:18px;flex-wrap:wrap;align-items:center}
.hero .big{font-size:3.4em;font-weight:var(--num-w);letter-spacing:var(--num-ls);line-height:1;font-variant-numeric:tabular-nums}
.hero .big small{font-size:.34em;color:var(--t2);margin-left:6px;font-weight:600;text-transform:var(--caps)}
.hero .info{flex:1;min-width:220px}
.gauge{position:relative;height:14px;background:var(--track);border-radius:calc(var(--rs) / 2);margin:10px 0 6px;overflow:visible}
.gauge .fill{height:100%;border-radius:calc(var(--rs) / 2);background:var(--fill);transition:width .6s}
.gauge .tick{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--crit);border-radius:1px}
.muted{color:var(--t2)}.small{font-size:.85em}
.tiles{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;grid-column:span 12}
@media(min-width:760px){.tiles{grid-template-columns:repeat(3,1fr)}}
@media(min-width:1000px){.tiles{grid-template-columns:repeat(6,1fr)}}
.tile{background:var(--card);border:var(--card-bd);border-radius:var(--r);padding:12px 14px;min-width:0;box-shadow:var(--tile-sh)}
.tile .k{font-size:.78em;color:var(--t2);letter-spacing:var(--h-ls);text-transform:var(--caps)}
.tile .v{font-size:1.5em;font-weight:var(--num-w);letter-spacing:var(--num-ls);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tile .s{font-size:.8em;color:var(--t2);margin-top:2px}
.up{color:var(--crit)}.down{color:var(--good)}
.head{display:flex;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap}
.head h2{flex:1}
.seg{display:inline-flex;background:var(--well);border:1px solid var(--line);border-radius:var(--rs);padding:2px}
.seg button{border:0;background:none;color:var(--t2);padding:4px 10px;border-radius:calc(var(--rs) - 2px);font:inherit;font-size:.82em;cursor:pointer}
.seg button.on{background:var(--accent);color:var(--on-accent)}
.chart{position:relative;width:100%}
.chart svg{display:block;width:100%;height:auto;overflow:visible}
.chart text{fill:var(--t2);font-size:11px}
.tip{position:absolute;pointer-events:none;background:var(--t1);color:var(--card);font-size:12px;padding:6px 9px;border-radius:var(--rs);white-space:nowrap;transform:translate(-50%,-100%);margin-top:-10px;opacity:0;transition:opacity .1s;z-index:2}
.tip b{font-weight:700}
.legend{display:flex;gap:14px;flex-wrap:wrap;font-size:.82em;color:var(--t2);margin-top:6px}
.legend span{display:inline-flex;align-items:center;gap:6px}
.legend i{width:12px;height:12px;border-radius:3px;display:inline-block}
.legend i.ln{height:3px;border-radius:2px}
.empty{color:var(--t2);font-size:.9em;padding:24px 0;text-align:center}
.cats{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.cat{flex:1;min-width:130px;border:1px solid var(--line);border-radius:var(--rs);padding:10px 12px}
.best{display:flex;gap:16px;align-items:baseline;flex-wrap:wrap;margin-bottom:10px}
.best .p{font-size:2em;font-weight:var(--num-w);letter-spacing:var(--num-ls)}
.deal{display:flex;gap:10px;align-items:center;padding:9px 12px;border:1px solid var(--line);border-radius:var(--rs);margin:6px 0}
.deal .tag{background:var(--accent);color:var(--on-accent);font-size:.75em;padding:2px 7px;border-radius:calc(var(--rs) / 2);white-space:nowrap;text-transform:var(--caps)}
.deal .pr{margin-left:auto;text-align:right;white-space:nowrap}
s.old{color:var(--t2);font-size:.85em;margin-right:4px}
.catrow{margin:4px 0}.catrow .cn{width:150px}.catrow .cw{width:80px}.catrow .b{padding:5px 9px}
.chips .b{padding:5px 10px;margin:3px 4px 3px 0}
.cat .n{display:flex;align-items:center;gap:7px;font-weight:600}
.cat .n i{width:10px;height:10px;border-radius:50%}
.cat button{border:0;background:none;color:var(--t2);cursor:pointer;font-size:.9em;padding:0 2px}
ul.log{list-style:none;margin:0;padding:0;max-height:360px;overflow:auto}
ul.log li{display:flex;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);align-items:flex-start}
ul.log li:last-child{border:0}
ul.log .ic{width:26px;height:26px;border-radius:var(--rs);display:grid;place-items:center;font-size:13px;flex:none;background:var(--well)}
ul.log .when{margin-left:auto;color:var(--t2);font-size:.82em;white-space:nowrap}
table{border-collapse:collapse;width:100%;font-size:.88em}
td,th{padding:4px 8px 4px 0;text-align:left;border-bottom:1px solid var(--line)}
th{color:var(--t2);font-weight:600}
td.r,th.r{text-align:right}
details summary{cursor:pointer;color:var(--t2);font-size:.88em;margin-top:8px}
#pMore>summary{color:var(--t1);font-size:.92em;margin-top:10px;padding:6px 0;border-top:1px solid var(--line)}
dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;margin:0;font-size:.92em}
dt{color:var(--t2)}dd{margin:0}
button.b{font:inherit;font-size:.9em;padding:8px 13px;border:0;border-radius:var(--rs);background:var(--accent);color:var(--on-accent);cursor:pointer;margin:3px 0}
button.b.sec{background:var(--well);color:var(--t1);border:1px solid var(--line)}
input,select{font:inherit;padding:7px 9px;border:1px solid var(--line);border-radius:var(--rs);background:var(--well);color:var(--t1);width:110px}
input.w{width:100%}
ol{padding-left:20px;margin:8px 0}ol li{margin:8px 0}
a{color:var(--accent);text-decoration-thickness:1px}
[data-theme=lcd] a,:root:not([data-theme]) a{color:var(--t1)}
/* Katten (bezoek op de ton, voermomenten) staat voorlopig uit: TOON_KATTEN in het script */
.katten-uit [data-katten]{display:none!important}
.katten-uit #useCard{grid-column:span 12}
@media(min-width:1000px){.katten-uit .tiles{grid-template-columns:repeat(5,1fr)}}
[data-theme=lcd] .card a{color:var(--t1)}
a.pill{color:var(--case-t)!important}
#themeSel{width:auto;padding:4px 8px;font-size:.85em;background:var(--pill-bg);color:var(--case-t);border-color:var(--case-line)}
[data-theme=lcd] #status i{filter:brightness(2.4) saturate(1.2)}
@media(max-width:759px){.katten-uit .tiles .tile:last-child:nth-child(odd){grid-column:1/-1}.deal{flex-wrap:wrap}.deal .pr{margin-left:auto}}
@media(pointer:coarse){.pill,#themeSel,.seg button,button.b{min-height:38px}input,select,#themeSel{font-size:16px}}
/* Telefoon: drie tabbladen onderin. Computer: alles op een pagina. */
#tabs{display:none}
@media(max-width:759px){
body[data-t=ov] [data-tab]:not([data-tab=ov]),body[data-t=ve] [data-tab]:not([data-tab=ve]),body[data-t=in] [data-tab]:not([data-tab=in]){display:none!important}
body{padding-bottom:calc(72px + env(safe-area-inset-bottom))}
.katten-uit .tiles .tile:nth-child(3){display:none}.katten-uit .tiles .tile:last-child:nth-child(odd){grid-column:auto}
#tabs{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:20;background:var(--pill-bg);border-top:1px solid var(--case-line);padding-bottom:env(safe-area-inset-bottom)}
#tabs button{flex:1;min-height:54px;border:0;border-top:3px solid transparent;background:none;color:var(--case-t);font:inherit;font-size:.95em;cursor:pointer;opacity:.75}
#tabs button.on{opacity:1;font-weight:700;border-top-color:var(--case-t)}
#tabDot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--dot);margin-left:6px;vertical-align:middle}#tabDot[hidden]{display:none}
}
.plank{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0;padding:10px;border:2px solid var(--line);border-radius:var(--r)}
.hoek{min-height:74px;padding:9px 11px;border-radius:var(--rs);background:var(--well);border:2px solid transparent;font-size:.9em}.hoek b{display:block}.hoek.nu{border-color:var(--accent)}
.hoek.goed span{color:var(--good)}.hoek.fout span{color:var(--crit)}.hoek span{font-weight:600}
.htbar{height:12px;border-radius:6px;background:var(--track);overflow:hidden;margin:8px 0}.htbar i{display:block;height:100%;width:0;background:var(--accent)}
</style>
</head>
<body data-t="ov">
<main>
<header>
<h1>Kattenvoer</h1>
<label class="small" for="themeSel" style="position:absolute;left:-9999px">Thema</label>
<select id="themeSel" data-tab="in" title="Thema van dit toestel" onchange="try{localStorage.setItem('kv-thema',this.value)}catch(e){};kvTheme();render&&A&&render()">
<option value="lcd">LCD-weegschaal</option><option value="strak">Strak</option><option value="nacht">Nacht</option>
<option value="auto">Automatisch dag/nacht</option><option value="kraft">Kraftpapier</option><option value="speels">Speels</option><option value="terminal">Terminal</option>
</select>
<a class="pill" id="manual" data-tab="in" href="https://jlmree.github.io/Sandbox/kattenvoer/handleiding/" target="_blank" rel="noopener" style="text-decoration:none">Handleiding</a>
<span class="pill" id="status"><i></i><span>Laden…</span></span>
</header>
<div class="demo" id="demo" hidden>
<b>Voorbeeld met gesimuleerde gegevens.</b> Dit is een half jaar uit de simulatie (2 katten, bijvullen, storingen).
Op de weegschaal zelf (<code>http://kattenvoer.local</code>) zie je je eigen gegevens.
</div>
<div class="grid">
<section class="card" data-tab="ov">
<div class="hero">
<div>
<div class="muted small">In de ton</div>
<div class="big" id="food">–<small>kg</small></div>
</div>
<div class="info">
<div class="gauge" aria-hidden="true"><div class="fill" id="gfill" style="width:0"></div><div class="tick" id="gtick"></div></div>
<div id="left" style="font-weight:600"></div>
<div class="muted small" id="buy"></div>
</div>
</div>
</section>
<div class="tiles" id="tiles" data-tab="ov"></div>
<section class="card" id="priceCard" data-tab="ve">
<div class="head"><h2 id="pTitle">Prijs van je kattenvoer</h2><span class="muted small" id="pUpd"></span></div>
<div id="pSum" class="small">Prijzen laden…</div>
<details id="pMore"><summary id="pMoreSum">Alle prijzen en aanbiedingen</summary>
<div id="pBody" class="muted small" style="margin-top:10px"></div>
<details id="kies"><summary>Ander kattenvoer kiezen</summary>
<div style="display:grid;gap:8px;margin-top:8px;max-width:520px">
<label class="small">Kattenvoer<br><input id="voer" class="w" list="voerlijst" placeholder="bijv. Royal Canin Indoor 27"></label>
<datalist id="voerlijst">
<option>Royal Canin Sterilised 37</option><option>Royal Canin Indoor 27</option><option>Royal Canin Fit 32</option>
<option>Royal Canin Sensible 33</option><option>Royal Canin Hair &amp; Skin Care</option><option>Royal Canin Light Weight Care</option>
<option>Royal Canin Urinary Care</option><option>Royal Canin Sterilised 7+</option><option>Hill's Science Plan Sterilised Cat Adult</option>
<option>Purina Pro Plan Sterilised Adult</option><option>Purina ONE Sterilcat</option><option>Perfect Fit Sterile 1+</option>
<option>Josera Catelux</option><option>Whiskas 1+ droogvoer</option>
</datalist>
<label class="small">Zak<br><input id="zak" class="w" list="zaklijst" placeholder="bijv. 10 kg"></label>
<datalist id="zaklijst"><option>2 kg</option><option>4 kg</option><option>7 kg</option><option>10 kg</option><option>12 kg</option><option>15 kg</option></datalist>
<div><button class="b" onclick="kiesVoer()">Opslaan via GitHub</button></div>
<div class="muted small">GitHub opent met een ingevuld bericht; tik daar op <b>Create</b>. Binnen een minuut staat het nieuwe voer in de instellingen, en de volgende ochtend worden de prijzen gezocht.</div>
</div>
</details>
</details>
</section>
<section class="card" data-tab="ov">
<div class="head"><h2>Voer in de ton</h2>
<div class="seg" id="segLevel"><button data-v="14" class="on">14 dagen</button><button data-v="90">90 dagen</button></div></div>
<div class="chart" id="cLevel"></div>
</section>
<section class="card half" id="useCard" data-tab="ov">
<div class="head"><h2>Verbruik per dag</h2>
<div class="seg" id="segUse"><button data-v="30" class="on">30 dagen</button><button data-v="90">90 dagen</button></div></div>
<div class="chart" id="cUse"></div>
<div class="legend"><span><i style="background:var(--accent)"></i>Per dag</span><span><i class="ln" style="background:var(--avg)"></i>Gemiddelde van 7 dagen</span></div>
<details><summary>Als tabel</summary><div id="tUse"></div></details>
</section>
<section class="card half" data-katten data-tab="ve">
<div class="head"><h2>Wanneer wordt er gevoerd?</h2></div>
<div class="chart" id="cHour"></div>
<div class="muted small" style="margin-top:6px">Gemiddeld aantal gram per uur van de dag, over de afgelopen 14 dagen.</div>
</section>
<section class="card" data-katten data-tab="ve">
<div class="head"><h2>Kattenbezoek op de ton</h2></div>
<div class="cats" id="cats"></div>
<div class="chart" id="cVisits"></div>
<div class="legend" id="lVisits"></div>
</section>
<section class="card half" data-tab="ve">
<div class="head"><h2>Logboek</h2></div>
<ul class="log" id="log"></ul>
</section>
<section class="card half" data-tab="in">
<div class="head"><h2>Weegschaal</h2></div>
<dl id="dev"></dl>
<div style="margin-top:10px"><span class="muted small">Versie <span id="ver"></span></span> <span id="upd"></span></div>
<details><summary>Handmatig bijwerken</summary><input type="file" id="fw" accept=".bin" class="w"> <button class="b sec" onclick="upload()">Uploaden</button></details>
</section>
<section class="card half" data-tab="in">
<div class="head"><h2>Meldingen op je telefoon</h2></div>
<div id="ntfyOnBox">
<div class="small">Installeer de app <b>ntfy</b> en abonneer je op dit onderwerp:</div>
<input id="topic" class="w" style="margin:6px 0">
<a id="sublink" href="#" class="small">Abonneren in de ntfy-app</a><br>
<button class="b" onclick="act('topic','&t='+encodeURIComponent(v('topic')))">Onderwerp opslaan</button>
<button class="b sec" onclick="act('test')">Testmelding sturen</button>
</div>
<div id="ntfyOffBox" class="small" hidden>ntfy staat uit: meldingen komen alleen via Telegram.</div>
<div style="margin-top:10px"><button class="b sec" id="ntfyBtn" onclick="ntfyToggle()"></button>
<div class="muted small" id="ntfyHint"></div></div>
</section>
<section class="card half" id="tgCard" data-tab="in">
<div class="head"><h2>Telegram-bot</h2><span class="muted small" id="tgBot"></span></div>
<div id="tgOff" class="small">
<p style="margin:0 0 6px">Krijg de meldingen ook in Telegram, voor jou en je partner, en vraag de weegschaal zelf iets: <b>/voer</b> of <b>/prijs</b>.</p>
<ol style="margin:0 0 8px;padding-left:18px">
<li>Open in Telegram <b>@BotFather</b>, stuur <b>/newbot</b> en kies een naam.</li>
<li>Kopieer de sleutel die je krijgt (zoiets als <span class="muted">123456789:AAH…</span>) en plak hem hieronder.</li>
<li>Stuur je nieuwe bot daarna <b>/start</b>. Je partner doet hetzelfde, of je maakt een groep met jullie twee en de bot.</li>
</ol>
<input id="tgTok" class="w" type="password" autocomplete="off" placeholder="Sleutel van @BotFather" style="margin-bottom:6px">
<button class="b" onclick="tgSave()">Bot instellen</button>
</div>
<div id="tgOn" class="small" hidden>
<div id="tgPair" style="margin-bottom:6px"></div>
<div id="tgChats"></div>
<div style="margin-top:8px"><button class="b" onclick="act('tgpair')">Chat koppelen</button>
<button class="b sec" onclick="act('test')">Testmelding</button>
<button class="b sec" onclick="if(confirm('Bot loskoppelen? Alle gekoppelde chats worden gewist.'))tgSave(true)">Bot verwijderen</button></div>
</div>
</section>
<section class="card half" data-tab="in" id="testCard">
<div class="head"><h2>Hoektest</h2></div>
<div id="ht"></div>
</section>
<section class="card half" data-tab="in">
<details id="setup"><summary style="font-size:1em;color:var(--t1);font-weight:600;margin:0">Weegschaal instellen</summary>
<ol>
<li>Plateau leeg (geen ton erop):<br><button class="b" onclick="if(!A||!A.calibrated||confirm('Is het plateau echt leeg? Met de ton erop klopt daarna niets meer.'))act('tare')">Nulpunt zetten</button></li>
<li>Zet iets met een bekend gewicht erop, zoals een pak suiker of een fles water. Kies of typ het gewicht:<br>
<span class="chips"><button class="b sec" onclick="$('cal').value=500">500 g</button><button class="b sec" onclick="$('cal').value=1000">1 kg</button><button class="b sec" onclick="$('cal').value=2000">2 kg</button><button class="b sec" onclick="$('cal').value=5000">5 kg</button></span><br>
<input id="cal" type="number" value="1000" min="100"> g <button class="b" onclick="act('cal','&g='+v('cal'))">Kalibreren</button>
<div class="muted small">Hoe zwaarder, hoe nauwkeuriger. Een fles van 5 liter weegt met de fles zelf zo'n 5050 g.</div></li>
<li>Gewicht van de lege ton. Zet hem leeg op de weegschaal, of vul het gewicht in als je het weet:<br>
<button class="b" onclick="if(!A||!A.binSet||confirm('Is de ton echt leeg? Wat er nu op staat telt daarna als lege ton.'))act('bin')">Dit is de lege ton</button>
<span class="muted small">of</span> <input id="binkg" type="number" step="0.01" min="0.1" placeholder="2,6"> kg <button class="b sec" onclick="saveBin()">Opslaan</button></li>
<li>Vul de ton. Klaar!</li>
</ol>
<div id="catEdit" data-katten style="margin:10px 0"><b>Katten</b>
<div class="muted small">Naam en gewicht per kat (maximaal 4). Zo herkent de weegschaal wie er op de ton zit, en zie je het gemeten gewicht per kat.</div>
<div id="catRows" style="margin:6px 0"></div>
<button class="b sec" onclick="catRow()">Kat toevoegen</button> <button class="b" onclick="saveCats()">Katten opslaan</button></div>
<div>Melding onder <input id="thr" type="number"> g <button class="b" onclick="act('thr','&g='+v('thr'))">Opslaan</button></div>
<div>Prijs per kg € <input id="price" type="number" step="0.01" min="0"> <button class="b" onclick="act('price','&g='+v('price'))">Opslaan</button></div>
<div style="margin:8px 0"><label><input type="checkbox" id="qOn" style="width:auto"> Nachtrust</label>
van <input id="qFrom" type="time" style="width:auto"> tot <input id="qTo" type="time" style="width:auto">
<button class="b" onclick="saveQuiet()">Opslaan</button>
<div class="muted small">Meldingen in die tijd wachten tot de ochtend. De startmelding en "gekocht" komen altijd meteen.</div></div>
<button class="b sec" onclick="if(confirm('Gemiddeld verbruik wissen?'))act('resetavg')">Verbruik wissen</button>
<button class="b sec" onclick="if(confirm('Wifi-instellingen wissen? De weegschaal start daarna het netwerk Kattenvoer-instellen.'))act('wifireset')">Wifi opnieuw instellen</button>
<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)"><b>Pincode</b> <span id="pinState" class="small"></span>
<div class="muted small">Met een pincode kan niemand anders op je wifi instellingen veranderen, de Telegram-bot vervangen of andere software op de weegschaal zetten. Kijken blijft vrij. Dit toestel onthoudt de pincode. Vergeten? Houd de BOOT-knop op de ESP32 5 seconden ingedrukt.</div>
<label class="small" for="newpin">Nieuwe pincode (4 tot 8 cijfers)</label><br>
<input id="newpin" type="password" inputmode="numeric" autocomplete="new-password" maxlength="8"> <button class="b" onclick="setPin()">Opslaan</button>
<button class="b sec" id="pinOff" onclick="setPin(true)">Pincode uitzetten</button></div>
</details>
</section>
</div>
</main>
<nav id="tabs" aria-label="Onderdelen">
<button data-t="ov">Overzicht</button><button data-t="ve">Prijs &amp; log</button><button data-t="in">Instellen<i id="tabDot" hidden title="Er is een nieuwe versie"></i></button>
</nav>
<script>
const TOON_KATTEN=false;   // voorlopig uit: wanneer en hoe vaak de katten eten is niet goed te zien
if(!TOON_KATTEN)document.body.classList.add('katten-uit');
const FW='https://jlmree.github.io/Sandbox/kattenvoer/firmware/';
const PRICES='https://jlmree.github.io/Sandbox/kattenvoer/prijzen/prijzen.json';
const DEMO=location.protocol!=='http:'||/[?&]demo/.test(location.search);
const $=id=>document.getElementById(id),v=id=>$(id).value;
try{$('themeSel').value=localStorage.getItem('kv-thema')||'lcd'}catch(e){}
let A=null,H={h:[],d:[]},E={e:[],v:[]},P=null,first=true,lvlRange=14,useRange=30;
// ---------- opmaak ----------
const nf1=new Intl.NumberFormat('nl-NL',{minimumFractionDigits:1,maximumFractionDigits:1});
const nf0=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:0});
const eur=new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'});
const kg=g=>nf1.format(g/1000)+' kg';
const d0=t=>new Date(t*1000);
const fDate=t=>d0(t).toLocaleDateString('nl-NL',{day:'numeric',month:'short'});
const fDay=t=>d0(t).toLocaleDateString('nl-NL',{weekday:'short',day:'numeric',month:'short'});
const fFull=t=>d0(t).toLocaleString('nl-NL',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const now=()=>A&&A.now>1.7e9?A.now:Date.now()/1000;
function ago(t,real){const s=(real?Date.now()/1000:now())-t;if(s<3600)return Math.max(1,Math.round(s/60))+' min geleden';if(s<86400)return Math.round(s/3600)+' uur geleden';
const d=Math.round(s/86400);return d==1?'gisteren':d+' dagen geleden'}
function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
// ---------- grafieken (SVG, met hover) ----------
function niceMax(m){if(m<=0)return 4;const q=m/4,p=Math.pow(10,Math.floor(Math.log10(q))),n=q/p;return[1,1.5,2,2.5,3,4,5,6,8,10].find(k=>n<=k)*p*4}
function frame(el,W,H){el.innerHTML='';const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox',`0 0 ${W} ${H}`);
el.appendChild(s);const tip=document.createElement('div');tip.className='tip';el.appendChild(tip);return{s,tip}}
function add(s,tag,attrs,text){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const k in attrs)e.setAttribute(k,attrs[k]);if(text!=null)e.textContent=text;s.appendChild(e);return e}
function yAxis(s,W,top,bot,L,max,fmt){for(let i=0;i<=4;i++){const v=max*i/4,y=bot-(bot-top)*i/4;
add(s,'line',{x1:L,x2:W,y1:y,y2:y,stroke:'var(--grid)','stroke-width':1});add(s,'text',{x:L-6,y:y+4,'text-anchor':'end'},fmt(v))}}
function showTip(el,tip,x,y,html){const r=el.getBoundingClientRect(),sv=el.querySelector('svg').viewBox.baseVal,k=r.width/sv.width;
tip.innerHTML=html;tip.style.left=Math.min(Math.max(x*k,60),r.width-60)+'px';tip.style.top=y*k+'px';tip.style.opacity=1}
function hover(el,s,W,H,L,R,onMove,onLeave){const ov=add(s,'rect',{x:L,y:0,width:W-L-R,height:H,fill:'transparent'});
const mv=e=>{const r=s.getBoundingClientRect();const x=(e.touches?e.touches[0].clientX:e.clientX)-r.left;onMove(x*W/r.width)};
ov.addEventListener('pointermove',mv);ov.addEventListener('pointerdown',mv);ov.addEventListener('pointerleave',onLeave)}
function lineChart(el,pts,o){
if(pts.length<2){el.innerHTML='<div class="empty">'+o.empty+'</div>';return}
const W=Math.max(280,el.clientWidth||760),Hh=W<500?190:220,L=44,R=10,top=10,bot=Hh-24;const{s,tip}=frame(el,W,Hh);
const t0=pts[0][0],t1=pts[pts.length-1][0];const max=niceMax(Math.max(...pts.map(p=>p[1]),o.ref||0)*1.08);
const x=t=>L+(W-L-R)*(t-t0)/Math.max(1,t1-t0),y=g=>bot-(bot-top)*g/max;
yAxis(s,W,top,bot,L,max,o.fmtY);
const span=(t1-t0)/86400,fit=Math.max(2,Math.floor((W-L)/62)),step=[1,2,3,7,14,30].find(k=>span/k<=fit)||30;
const first=new Date(t0*1000);first.setHours(0,0,0,0);
for(let t=first.getTime()/1000+86400;t<=t1;t+=86400*step)add(s,'text',{x:x(t),y:Hh-6,'text-anchor':'middle'},fDate(t));
let d='M'+pts.map(p=>x(p[0]).toFixed(1)+','+y(p[1]).toFixed(1)).join('L');
add(s,'path',{d:d+`L${x(t1)},${bot}L${x(t0)},${bot}Z`,fill:'var(--accent-soft)'});
add(s,'path',{d,fill:'none',stroke:'var(--accent)','stroke-width':2,'stroke-linejoin':'round'});
if(o.ref){add(s,'line',{x1:L,x2:W-R,y1:y(o.ref),y2:y(o.ref),stroke:'var(--crit)','stroke-dasharray':'5 4','stroke-width':1.5});
add(s,'text',{x:W-R,y:y(o.ref)-5,'text-anchor':'end'},'meldingsgrens')}
const cx=add(s,'line',{y1:top,y2:bot,stroke:'var(--t2)','stroke-width':1,opacity:0}),dot=add(s,'circle',{r:5,fill:'var(--accent)',stroke:'var(--card)','stroke-width':2,opacity:0});
hover(el,s,W,Hh,L,R,px=>{let b=0,bd=1e9;pts.forEach((p,i)=>{const dd=Math.abs(x(p[0])-px);if(dd<bd){bd=dd;b=i}});const p=pts[b];
cx.setAttribute('x1',x(p[0]));cx.setAttribute('x2',x(p[0]));cx.setAttribute('opacity',.4);dot.setAttribute('cx',x(p[0]));dot.setAttribute('cy',y(p[1]));dot.setAttribute('opacity',1);
showTip(el,tip,x(p[0]),y(p[1]),o.tip(p))},()=>{tip.style.opacity=0;cx.setAttribute('opacity',0);dot.setAttribute('opacity',0)});
}
// bars: [{t,label,vals:[..]}], stacked per serie; line: optionele lijn [{t,v}]
function barChart(el,bars,o){
if(!bars.length){el.innerHTML='<div class="empty">'+o.empty+'</div>';return}
const W=Math.max(280,el.clientWidth||760),Hh=(o.h||220)-(W<500?20:0),L=o.int?30:44,R=10,top=10,bot=Hh-24;const{s,tip}=frame(el,W,Hh);
const tot=b=>b.vals.reduce((a,c)=>a+c,0);
let max=niceMax(Math.max(...bars.map(tot),...(o.line||[]).map(p=>p.v),1)*1.08);if(o.int)max=Math.max(4,Math.ceil(Math.max(...bars.map(tot))/4)*4);
const n=bars.length,slot=(W-L-R)/n,bw=Math.max(2,Math.min(28,slot-2)),y=g=>bot-(bot-top)*g/max;
yAxis(s,W,top,bot,L,max,o.fmtY);
const every=Math.ceil(n/Math.min(o.maxLabels||8,Math.floor((W-L)/52)));
bars.forEach((b,i)=>{const cx=L+slot*(i+.5);let acc=0;const segs=b.vals.map((v,j)=>({v,j})).filter(z=>z.v>0);
segs.forEach((z,k)=>{const y0=y(acc),y1=y(acc+z.v);acc+=z.v;const h=Math.max(0,y0-y1-(k>0?2:0));if(h<=0)return;
const r=k==segs.length-1?Math.min(4,bw/2,h):0,x0=cx-bw/2,yt=y0-(k>0?2:0)-h;
add(s,'path',{d:`M${x0},${yt+h}V${yt+r}Q${x0},${yt} ${x0+r},${yt}H${x0+bw-r}Q${x0+bw},${yt} ${x0+bw},${yt+r}V${yt+h}Z`,fill:o.colors[z.j]})});
if(i%every==0)add(s,'text',{x:cx,y:Hh-6,'text-anchor':'middle'},b.label)});
if(o.line&&o.line.length>1){const idx=new Map(bars.map((b,i)=>[b.t,i]));
const d=o.line.filter(p=>idx.has(p.t)).map((p,k)=>(k?'L':'M')+(L+slot*(idx.get(p.t)+.5)).toFixed(1)+','+y(p.v).toFixed(1)).join('');
add(s,'path',{d,fill:'none',stroke:'var(--avg)','stroke-width':2.5,'stroke-linejoin':'round'})}
const hl=add(s,'rect',{y:top,height:bot-top,width:slot,fill:'var(--t1)',opacity:0});s.insertBefore(hl,s.children[0]);
hover(el,s,W,Hh,L,R,px=>{const i=Math.max(0,Math.min(n-1,Math.floor((px-L)/slot)));const b=bars[i];
hl.setAttribute('x',L+slot*i);hl.setAttribute('opacity',.06);showTip(el,tip,L+slot*(i+.5),y(tot(b)),o.tip(b,i))},()=>{tip.style.opacity=0;hl.setAttribute('opacity',0)});
}
// ---------- afgeleide cijfers ----------
function usedDays(){return H.d.filter(r=>r[2]>=0)}
function avgOf(rows){return rows.length?rows.reduce((a,r)=>a+r[2],0)/rows.length:null}
function rolling(rows,k){return rows.map((r,i)=>{const w=rows.slice(Math.max(0,i-k+1),i+1);return{t:r[0],v:w.reduce((a,x)=>a+x[2],0)/w.length}})}
function refills(){return E.e.filter(e=>e[1]==1)}
function hourPattern(){const h=H.h.filter(r=>r[0]>now()-14*86400);const sum=new Array(24).fill(0);
for(let i=1;i<h.length;i++){const dt=h[i][0]-h[i-1][0],dg=h[i-1][1]-h[i][1];if(dt>4000||dg<=0||dg>800)continue;sum[d0(h[i][0]-1800).getHours()]+=dg}
const days=h.length>1?(h[h.length-1][0]-h[0][0])/86400:0;return days>=1?sum.map(x=>x/days):null}
// katten herkennen aan hun gewicht
function catList(){return (A&&A.cats?A.cats.split(';'):[]).map(x=>{const i=x.lastIndexOf(':');return{name:x.slice(0,i),w:parseFloat(x.slice(i+1))}}).filter(c=>c.name&&c.w>0)}
const SLOT=['var(--s1)','var(--s2)','var(--s3)','var(--s4)','var(--s5)'];
function catGroups(){const cats=catList();
if(cats.length){const g=cats.map((c,i)=>({name:c.name,w:c.w,col:SLOT[i]}));
g.push({name:'Samen',col:SLOT[cats.length]});g.push({name:'Onbekend',col:'var(--t2)'});
const assign=w=>{let b=-1,bd=1e9;cats.forEach((c,i)=>{const d=Math.abs(w-c.w);if(d<bd){bd=d;b=i}});
if(b>=0&&bd<=Math.max(.8,cats[b].w*.15))return b;
for(let i=0;i<cats.length;i++)for(let j=i+1;j<cats.length;j++)if(Math.abs(w-cats[i].w-cats[j].w)<=1)return cats.length;
return cats.length+1};
return{g,assign,named:true}}
const ws=E.v.map(r=>r[2]/10).filter(w=>w<8.5).sort((a,b)=>a-b);
let split=null;if(ws.length>=4){let bg=0;for(let i=1;i<ws.length;i++){const d=ws[i]-ws[i-1];if(d>bg){bg=d;split=(ws[i]+ws[i-1])/2}}if(bg<.5)split=null}
return{g:[{name:'Kat 1',col:SLOT[0]},{name:'Kat 2',col:SLOT[1]},{name:'Samen',col:SLOT[2]}],assign:w=>w>=8.5?2:(split!=null&&w>split?1:0),named:false}}
function median(a){if(!a.length)return null;const s=a.slice().sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2}
function editCats(){$('setup').open=true;$('catEdit').scrollIntoView({behavior:'smooth',block:'center'})}
function catRow(n='',w=''){const d=document.createElement('div');d.className='catrow';
d.innerHTML=`<input class="cn" placeholder="Naam" maxlength="20" value="${esc(n)}"> <input class="cw" type="number" step="0.1" min="0.5" max="15" placeholder="4,2" value="${w}"> kg <button class="b sec" onclick="this.parentNode.remove()" title="Verwijderen">✕</button>`;
$('catRows').appendChild(d)}
function fillCatRows(){$('catRows').innerHTML='';const c=catList();c.forEach(x=>catRow(x.name,x.w));if(!c.length){catRow();catRow()}}
function saveCats(){const parts=[];document.querySelectorAll('#catRows .catrow').forEach(r=>{const n=r.querySelector('.cn').value.replace(/[;:"\\]/g,'').trim(),w=parseFloat(r.querySelector('.cw').value.replace(',','.'));
if(n&&w>=.5&&w<=15)parts.push(n+':'+w.toFixed(1))});if(parts.length>4){alert('Maximaal 4 katten.');return}
act('cats','&c='+encodeURIComponent(parts.join(';')))}
// ---------- tekenen ----------
function setStatus(){let c='var(--good)',t='Alles in orde';
if(!A.sensorOk){c='var(--crit)';t='Sensor reageert niet'}
else if(!A.calibrated||!A.binSet){c='var(--warn)';t='Nog instellen'}
else if(A.state==1){c='var(--serious)';t='Ton staat eraf'}
else if(A.food<A.thr){c='var(--serious)';t='Bijna op'}
$('status').querySelector('i').style.background=c;$('status').querySelector('span').textContent=t}
function renderTg(){const t=A.tg||{set:false,bot:'',pair:0,chats:[]};
$('tgOff').hidden=t.set;$('tgOn').hidden=!t.set;$('tgBot').textContent=t.bot?'@'+t.bot:'';
$('tgPair').innerHTML=t.pair>0?'<b>Koppelen staat aan</b> (nog '+Math.ceil(t.pair/60)+' min): stuur <b>/start</b> naar <a href="https://t.me/'+encodeURIComponent(t.bot)+'">@'+esc(t.bot)+'</a> of in je groep.':'';
$('tgChats').innerHTML=t.chats.length?'Gekoppeld:<br>'+t.chats.map(c=>'<span style="display:inline-flex;gap:6px;align-items:center;margin:3px 6px 0 0;padding:2px 8px;border:1px solid var(--line,#ccc);border-radius:12px">'+
(c[0].startsWith('-')?'👥 ':'👤 ')+esc(c[1])+' <a href="#" title="Loskoppelen" onclick="if(confirm(\'Chat loskoppelen?\'))act(\'tgdel\',\'&id=\'+encodeURIComponent(\''+esc(c[0])+'\'));return false">✕</a></span>').join(''):
'<span class="muted">Nog geen chat gekoppeld. Druk op Chat koppelen en stuur de bot /start.</span>'}
async function tgSave(clear){if(DEMO){alert('Dit is een voorbeeld; op de echte weegschaal werkt deze knop.');return}
const t=clear?'':v('tgTok').trim();if(!clear&&!t){alert('Plak eerst de sleutel van @BotFather.');return}
try{const r=await post('/act?do=tgtoken',{body:new URLSearchParams({t})});alert(await r.text())}catch(e){alert('Geen verbinding met de weegschaal. Probeer het zo nog eens.');return}
$('tgTok').value='';first=true;load(true)}
function renderNtfy(){const on=A.ntfyOn!==false;$('ntfyOnBox').hidden=!on;$('ntfyOffBox').hidden=on;
$('ntfyBtn').textContent=on?'ntfy uitzetten':'ntfy weer aanzetten';
$('ntfyHint').textContent=on?(A.tg&&A.tg.chats&&A.tg.chats.length?'Gebruik je alleen Telegram? Dan kun je ntfy uitzetten.':'Uitzetten kan zodra de Telegram-bot een gekoppelde chat heeft.'):''}
/* Hoektest: zelfde gewicht op elke hoek, dan zie je per weegcel of hij werkt en goed om zit. */
const HOEK=['Links boven','Rechts boven','Links onder','Rechts onder'],HMIN=4000;
let HK=null;
function hOordeel(d){ // d: verschil per hoek in meetstappen, of null als er niets gebeurde
const g=d.filter(x=>x!=null),a=g.map(Math.abs).sort((x,y)=>x-y),med=a.length?a[a.length>>1]:0,pos=g.filter(x=>x>0).length,neg=g.length-pos,gelijk=pos===neg&&g.length>1,m=pos>=neg?1:-1;
const u=d.map(x=>x==null?'geen':gelijk?'half':Math.sign(x)!==m?'om':Math.abs(x)<med*.5?'zwak':'ok');
const t=[],n=k=>HOEK.filter((_,i)=>u[i]===k).join(' en ').toLowerCase();
if(!g.length)t.push('Geen enkele hoek reageert. Kijk of de vier rode draden goed op E+, E−, A− en A+ zitten.');
else{
if(u.includes('geen'))t.push('Geen reactie: '+n('geen')+'. Controleer de soldeerpunten van die weegcel en of het dopje de grond raakt en vrij kan bewegen.');
if(gelijk)t.push('De helft van de hoeken telt op en de andere helft trekt af. Controleer of E+ en E− schuin tegenover elkaar zitten, en A+ en A− ook.');
if(u.includes('om'))t.push('Andersom aangesloten: '+n('om')+'. Wissel bij die weegcel geel en zwart om.');
if(u.includes('zwak'))t.push('Te zwak: '+n('zwak')+'. Zet het gewicht precies boven die hoek en test opnieuw. Blijft het zo, kijk dan of het dopje de grond goed raakt.');
if(!t.length)t.push('Alle vier de weegcellen werken en zitten goed om. Je kunt nu het nulpunt zetten en kalibreren.');
}
return{u,t,goed:u.every(x=>x==='ok')};
}
const HT={ok:'✓ werkt',geen:'✗ geen reactie',om:'✗ andersom',zwak:'! te zwak',half:'✗ klopt niet'};
function hTeken(){
const e=$('ht');if(!e)return;
if(!HK){e.innerHTML='<div class="muted small">Test elke weegcel apart. Je hebt iets nodig van 1 tot 5 kg, zoals een vol pak water. Haal de plank eerst leeg.</div><button class="b" onclick="hStart()">Hoektest starten</button>';return}
const o=HK.klaar?hOordeel(HK.d):null;
const vak=i=>`<div class="hoek ${!HK.klaar&&HK.i===i&&HK.fase!=='nul'?'nu':''} ${o?(o.u[i]==='ok'?'goed':'fout'):''}"><b>${HOEK[i]}</b><span>${o?HT[o.u[i]]:i in HK.d?(HK.d[i]==null?'✗ geen reactie':'gemeten'):HK.i===i&&HK.fase!=='nul'?'nu testen':'…'}</span></div>`;
e.innerHTML=(HK.klaar?o.t.map(x=>`<div><b>${esc(x)}</b></div>`).join(''):`<div aria-live="polite"><b>${esc(HK.fout||HK.tekst)}</b></div><div class="htbar"><i id="htb"></i></div>`)+
`<div class="plank">${HOEK.map((_,i)=>vak(i)).join('')}</div><div class="muted small">Zoals je van bovenaf op de plank kijkt.</div>`+
(HK.klaar?'<button class="b" onclick="hStart()">Opnieuw testen</button> <button class="b sec" onclick="hStop()">Sluiten</button>':(HK.fase==='op'?'<button class="b sec" onclick="hGeen()">Er gebeurt niets</button> ':'')+'<button class="b sec" onclick="hStop()">Stoppen</button>');
}
function hFase(f){HK.fase=f;HK.r=[];HK.tekst=f==='nul'?'Plank leeg laten, even wachten…':f==='op'?'Zet het gewicht op: '+HOEK[HK.i].toLowerCase():'Gemeten. Haal het gewicht er weer af.';hTeken()}
function hVolgende(v){HK.d[HK.i]=v;if(v==null){HK.i++;HK.i>3?hEinde():hFase('op')}else hFase('af')}
function hEinde(){HK.klaar=true;hTeken()}
function hGeen(){if(HK)hVolgende(null)}
function hStop(){HK=null;hTeken()}
function hMeting(x){ // verwerkt een meetwaarde
HK.r.push(x);if(HK.r.length>4)HK.r.shift();
const v=x-(HK.nul||0),b=$('htb');if(b&&HK.fase!=='nul')b.style.width=Math.min(100,Math.abs(v)/HMIN*25)+'%';
if(HK.r.length<4)return;
const s=[...HK.r].sort((a,b)=>a-b),mid=(s[1]+s[2])/2,rust=s[3]-s[0]<Math.max(800,Math.abs(mid-(HK.nul||0))*.06);
if(!rust)return;
if(HK.fase==='nul'){HK.nul=mid;HK.i=0;hFase('op')}
else if(HK.fase==='op'&&Math.abs(mid-HK.nul)>HMIN)hVolgende(mid-HK.nul);
else if(HK.fase==='af'&&Math.abs(mid-HK.nul)<Math.max(HMIN/2,Math.abs(HK.d[HK.i])*.15)){HK.nul=mid;HK.i++;HK.i>3?hEinde():hFase('op')}
}
async function hStart(){
const ik=HK={d:[],i:0};hFase('nul');
while(HK===ik&&!HK.klaar){
let fout='';
try{const j=DEMO?hDemo():await(await fetch('/raw',{headers:{'X-Kv':'1'},cache:'no-store'})).json();
if(HK!==ik)return;
if(!j.ok)fout='De HX711 reageert niet. Controleer VCC, GND, DT (D16) en SCK (D4).';
else if(j.vast)fout='De meting staat vast op het uiterste. Er zit waarschijnlijk een draad los op E+, E−, A− of A+, of in de ring van geel en zwart.';
else if(j.raw===0||j.raw===-1)fout='Er komt alleen maar 0 binnen. DT en SCK zijn waarschijnlijk verwisseld, of een van die twee zit los.';
else if(!HK.fout)hMeting(j.raw);
}catch(e){fout='Geen verbinding met de weegschaal. Ik probeer het opnieuw…'}
if(HK!==ik||HK.klaar)return;
if(fout!==(HK.fout||'')){HK.fout=fout;hTeken()}
await new Promise(k=>setTimeout(k,350));
}
}
let hT=0;function hDemo(){hT++;const op=HK.fase==='op'&&hT%12>5;return{ok:true,raw:52000+Math.random()*200+(op?21000+HK.i*900:0)}}
hTeken();
function saveBin(){const g=Math.round(parseFloat(v('binkg').replace(',','.'))*1000);if(!(g>=100)){alert('Vul het gewicht van de lege ton in, bijvoorbeeld 2,6.');return}act('bin','&g='+g)}
function saveQuiet(){const mm=x=>{const[h,m]=(x||'0:0').split(':').map(Number);return h*60+m};
act('quiet','&on='+($('qOn').checked?1:0)+'&from='+mm(v('qFrom'))+'&to='+mm(v('qTo')))}
async function ntfyToggle(){const on=A.ntfyOn!==false;if(on&&!confirm('ntfy uitzetten? Meldingen komen dan alleen nog via Telegram.'))return;act('ntfy','&on='+(on?0:1))}
function render(){if(!A)return;setStatus();renderTg();renderNtfy();
const food=A.food,avg=A.avgDays>=3?A.avg:null;
$('food').innerHTML=(A.calibrated&&A.binSet?nf1.format(food/1000):'–')+'<small>kg</small>';
const top=Math.max(food,A.thr*1.5,...H.h.map(r=>r[1]),...H.d.map(r=>r[1]));
$('gfill').style.width=Math.min(100,100*food/top)+'%';$('gtick').style.left=(100*A.thr/top)+'%';
if(avg){const dl=food/avg,empty=now()+dl*86400;
$('left').textContent=`Nog ongeveer ${nf0.format(dl)} dagen · leeg rond ${fDate(empty)}`;
$('buy').textContent=food<=A.thr?'Tijd om nieuw voer te halen.':`Koop nieuw voer rond ${fDate(now()+(food-A.thr)/avg*86400)} (dan zit er nog ${kg(A.thr)} in).`}
else{$('left').textContent='Verbruik wordt nog geleerd';$('buy').textContent='Na 3 dagen zie je hier wanneer de ton leeg is.'}
// tegels
const ud=usedDays(),last7=ud.slice(-7),prev7=ud.slice(-14,-7),a7=avgOf(last7),p7=avgOf(prev7);
const rf=refills(),lastRf=rf[rf.length-1];
let bag='–',bagS='na 2 keer bijvullen';
if(rf.length>=2){const iv=[];for(let i=1;i<rf.length;i++)iv.push((rf[i][0]-rf[i-1][0])/86400);bag=nf0.format(iv.reduce((a,b)=>a+b,0)/iv.length)+' dagen';bagS='tussen twee keer bijvullen'}
else if(avg){const z=parseFloat(String(P&&P.zak||'').replace(',','.'))||8;bag='± '+nf0.format(z*1000/avg)+' dagen';bagS='per zak van '+nf0.format(z)+' kg (geschat)'}
const month=a7!=null?a7*30.4:avg?avg*30.4:null;
const ppk=A.price>0?A.price:(P&&P.beste&&P.beste.per_kg)||0;
const vs=E.v.filter(r=>r[0]>now()-7*86400).length;
const tiles=[
['Verbruik per dag',a7!=null?nf0.format(a7)+' g':'–',a7!=null&&p7?trend(a7,p7):'gemiddelde van 7 dagen'],
['Per maand',month!=null?kg(month):'–',month!=null&&ppk>0?'≈ '+eur.format(month/1000*ppk)+(A.price>0?'':' (beste prijs nu)'):'bij dit tempo'],
['Gegeten sinds start',A.eaten>0?kg(A.eaten):'–',A.firstDay?'sinds '+fDate(A.firstDay):''],
['Een zak gaat mee',bag,bagS],
['Laatst bijgevuld',lastRf?fDate(lastRf[0]):'–',lastRf?ago(lastRf[0])+' · +'+nf1.format(lastRf[2]/10)+' kg':'nog niet gezien'],
['Kattenbezoek',String(A.visitsToday??0)+' vandaag',nf1.format(vs/7)+' per dag deze week']].slice(0,TOON_KATTEN?6:5);
$('tiles').innerHTML=tiles.map(t=>`<div class="tile"><div class="k">${t[0]}</div><div class="v">${t[1]}</div><div class="s">${t[2]}</div></div>`).join('');
// niveau
const lv=lvlRange==14?H.h.filter(r=>r[0]>now()-14*86400):H.d.filter(r=>r[0]>now()-90*86400);
lineChart($('cLevel'),lv,{ref:A.thr,fmtY:g=>nf0.format(g/1000)+' kg',empty:'Na een paar uur verschijnt hier het verloop.',
tip:p=>`${lvlRange==14?fFull(p[0]):fDay(p[0])}<br><b>${kg(p[1])}</b>`});
// verbruik
const ur=ud.filter(r=>r[0]>now()-useRange*86400),roll=rolling(ud,7);
barChart($('cUse'),ur.map(r=>({t:r[0],label:fDate(r[0]),vals:[r[2]]})),{colors:['var(--accent)'],line:roll.filter(p=>p.t>now()-useRange*86400),
fmtY:g=>nf0.format(g)+' g',empty:'Na een paar dagen verschijnt hier het verbruik.',maxLabels:6,
tip:b=>{const r=roll.find(p=>p.t==b.t);return `${fDay(b.t)}<br><b>${nf0.format(b.vals[0])} g</b>${r?' · 7 dagen gem. '+nf0.format(r.v)+' g':''}`}});
$('tUse').innerHTML='<table><tr><th>Dag</th><th class="r">Verbruik</th><th class="r">Stand</th>'+(TOON_KATTEN?'<th class="r">Bezoek</th>':'')+'</tr>'+
ud.slice(-useRange).reverse().map(r=>`<tr><td>${fDay(r[0])}</td><td class="r">${nf0.format(r[2])} g</td><td class="r">${kg(r[1])}</td>${TOON_KATTEN?`<td class="r">${r[3]??''}</td>`:''}</tr>`).join('')+'</table>';
// voermomenten
const hp=hourPattern();
barChart($('cHour'),hp?hp.map((g,h)=>({t:h,label:String(h).padStart(2,'0'),vals:[g]})):[],{colors:['var(--accent)'],h:200,maxLabels:8,
fmtY:g=>nf0.format(g)+' g',empty:'Na een dag verschijnt hier wanneer er gevoerd wordt.',
tip:b=>`${String(b.t).padStart(2,'0')}:00 – ${String(b.t+1).padStart(2,'0')}:00<br><b>${nf0.format(b.vals[0])} g</b> per dag`});
// katten
const CG=catGroups(),G=CG.g,stats=G.map(()=>({n:0,dur:0,ws:[]}));
E.v.forEach(r=>{const i=CG.assign(r[2]/10),st=stats[i];st.n++;st.dur+=r[1];if(r[0]>now()-30*86400)st.ws.push(r[2]/10)});
const present=G.map((x,i)=>i).filter(i=>stats[i].n>0||(CG.named&&G[i].w));
$('cats').innerHTML=(present.length?present.map(i=>{const st=stats[i],c=G[i],m=median(st.ws);
const wtxt=c.w?`ingevoerd ${nf1.format(c.w)} kg${m!=null?' · gemeten '+nf1.format(m)+' kg':''}<br>`:(m!=null&&c.name!='Samen'&&c.name!='Onbekend'?'± '+nf1.format(m)+' kg · ':'');
return `<div class="cat"><div class="n"><i style="background:${c.col}"></i>${esc(c.name)}</div>
<div class="small muted">${wtxt}${st.n}× op de ton${st.n?' · gem. '+fmtDur(st.dur/st.n):''}</div></div>`}).join(''):'')+
`<div class="cat" style="display:flex;align-items:center"><button class="b sec" onclick="editCats()">${CG.named?'Katten aanpassen':'Namen en gewicht invullen'}</button></div>`;
const vb=[];const day0=new Date(now()*1000);day0.setHours(0,0,0,0);
for(let k=13;k>=0;k--){const a=day0.getTime()/1000-k*86400,b=a+86400;const vals=G.map(()=>0);
E.v.forEach(r=>{if(r[0]>=a&&r[0]<b)vals[CG.assign(r[2]/10)]++});vb.push({t:a,label:fDate(a),vals})}
barChart($('cVisits'),E.v.length?vb:[],{colors:G.map(x=>x.col),h:180,int:true,maxLabels:7,fmtY:x=>nf0.format(x),empty:'Nog geen kattenbezoek gezien. Springt er een kat op de ton, dan zie je dat hier.',
tip:b=>fDay(b.t)+'<br>'+present.map(i=>`${esc(G[i].name)}: <b>${b.vals[i]}</b>`).join('<br>')});
const used=present.filter(i=>stats[i].n>0);
$('lVisits').innerHTML=used.length>1?used.map(i=>`<span><i style="background:${G[i].col}"></i>${esc(G[i].name)}</span>`).join(''):'';
// logboek
const EVT={1:['🥫','var(--good)',v=>`Bijgevuld: +${nf1.format(v/10)} kg`],2:['⚠️','var(--serious)',v=>`Bijna op (nog ${nf1.format(v/10)} kg)`],
3:['🔔','var(--serious)',v=>`Herinnering: nog steeds bijna op`],4:['❗','var(--crit)',v=>`Waarschuwing: ${nf1.format(v/10)} kg meer zonder bijvullen`],
5:['❗','var(--crit)',v=>`Waarschuwing: ${nf1.format(v/10)} kg ineens verdwenen`],6:['🔌','var(--crit)',v=>'Waarschuwing: sensor reageerde niet'],
7:['↩️','var(--t2)',v=>'Correctie: toch niet bijgevuld'],10:['💶','var(--good)',v=>'Melding: kattenvoer in de aanbieding'],8:['⚖️','var(--t2)',v=>`Nulpunt automatisch bijgesteld (${v>0?'+':''}${v} g)`],9:['⏻','var(--t2)',v=>'Weegschaal opgestart'],11:['🛒','var(--good)',v=>'Nieuw voer gekocht'],12:['❗','var(--crit)',v=>'Ton stond 2 uur niet op de weegschaal']};
$('log').innerHTML=E.e.length?E.e.slice().reverse().map(e=>{const d=EVT[e[1]]||['•','var(--t2)',()=>'Gebeurtenis'];
return `<li><span class="ic" style="color:${d[1]}">${d[0]}</span><span>${d[2](e[2])}</span><span class="when">${e[0]?fFull(e[0]):''}</span></li>`}).join(''):'<li class="muted">Nog geen gebeurtenissen.</li>';
renderPrices();
// apparaat
const rz=E.e.filter(e=>e[1]==8),lastRz=rz[rz.length-1];
const up=A.uptime>86400?nf0.format(A.uptime/86400)+' dagen':nf0.format(A.uptime/3600)+' uur';
const dev=[['Sensor',A.sensorOk?'✓ werkt':'✗ reageert niet'],['Toestand',{0:'Ton staat erop',1:'Ton eraf',2:'Ton net teruggezet'}[A.state]],
['Totaal op plateau',kg(A.total)],['Lege ton',A.binSet?kg(A.bin):'nog niet ingesteld'],
['Nulpunt',lastRz?`bijgesteld ${ago(lastRz[0])} (${lastRz[2]>0?'+':''}${lastRz[2]} g drift)`:'nog niet automatisch bijgesteld'],
['Wifi',A.rssi+' dBm '+(A.rssi>-67?'(goed)':A.rssi>-77?'(matig)':'(zwak)')],['Aan sinds',up],['Meldingen in wachtrij',A.queue],
...(A.ip?[['Adres','http://'+A.ip]]:[]),...(A.stil>0?[['Meldingen','stil (via Telegram), nog '+Math.ceil(A.stil/60)+' min']]:A.quiet&&A.quiet.now?[['Meldingen','nachtrust: wachten tot de ochtend']]:[]),...(A.bought?[['Voer','gekocht, wacht op bijvullen']]:[]),['Pincode',A.pin?'aan':'uit: iedereen op je wifi kan instellingen veranderen']];
$('dev').innerHTML=dev.map(r=>`<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('');
$('pinState').innerHTML=A.pin?'· staat aan':'· <span style="color:var(--serious)">staat uit</span>';$('pinOff').hidden=!A.pin;
}
function money(x){return x!=null&&x!==''?eur.format(+x):''}
function link(u,t){return /^https?:\/\//.test(u||'')?`<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`:esc(t)}
function renderPrices(){const b=$('pBody');
if(!P||!P.bijgewerkt){$('pSum').textContent='Nog geen prijzen. De prijswaakhond controleert elke ochtend de webshops.';b.innerHTML='';$('pUpd').textContent='';return}
const nad=(P.aanbiedingen||[]).length;
$('pSum').innerHTML=P.beste?`Goedkoopst nu <b>${money(P.beste.prijs)}</b> bij ${link(P.beste.url,P.beste.winkel)}${nad?' · '+nad+(nad==1?' aanbieding':' aanbiedingen'):''}`:'Nog geen beste prijs gevonden.';
$('pMoreSum').textContent=nad?`Alle prijzen en ${nad} aanbieding${nad==1?'':'en'}`:'Alle prijzen';
$('pTitle').textContent='Prijs van '+((P.product||'').replace(/\s*\(.*\)\s*$/,'')||'je kattenvoer')+(P.zak?' · '+P.zak:'');
const t=Date.parse(P.bijgewerkt)/1000,nc=(P.gecontroleerd||[]).length;$('pUpd').textContent=(nc?nc+' winkels bekeken · ':'')+(t?'bijgewerkt '+ago(t,true):'');
let h='';
if(P.beste)h+=`<div class="best"><span class="p">${money(P.beste.prijs)}</span><span>${P.beste.per_kg?money(P.beste.per_kg)+' per kg · ':''}goedkoopst bij ${link(P.beste.url,P.beste.winkel)}${P.beste.actie?' · <b>'+esc(P.beste.actie)+'</b>':''}</span></div>`;
const ad=P.aanbiedingen||[];
h+=ad.length?ad.map(a=>`<div class="deal"><span class="tag">Actie</span><span>${link(a.url,a.winkel)}<br><span class="muted small">${esc(a.actie||'')}${a.geldig_tot?' · t/m '+esc(a.geldig_tot):''}</span></span>
<span class="pr">${a.normaal?'<s class="old">'+money(a.normaal)+'</s>':''}<b>${money(a.prijs)}</b></span></div>`).join(''):'<div class="muted small">Op dit moment geen aanbiedingen gevonden.</div>';
const w=(P.winkels||[]).slice().sort((x,y)=>(x.prijs||1e9)-(y.prijs||1e9));
if(w.length)h+=`<details><summary>Alle winkels (${w.length})</summary><table><tr><th>Winkel</th><th class="r">Prijs</th><th class="r">Per kg</th></tr>`+
w.map(x=>`<tr><td>${link(x.url,x.winkel)}${x.actie?' <span class="muted">· '+esc(x.actie)+'</span>':''}</td><td class="r">${money(x.prijs)}</td><td class="r">${money(x.per_kg)}</td></tr>`).join('')+'</table></details>';
b.innerHTML=h;if(!$('voer').value){$('voer').value=(P.product||'').replace(/\s*\(.*\)\s*$/,'');$('zak').value=P.zak||''}}
function kiesVoer(){const p=v('voer').trim(),z=v('zak').trim();if(!p||!z){alert('Vul het kattenvoer en de zak in.');return}
const body=`Voer: ${p}\nZak: ${z}\n\n(Dit bericht is gemaakt door het kattenvoer-dashboard. De instellingen worden automatisch bijgewerkt.)`;
open('https://github.com/Jlmree/Sandbox/issues/new?title='+encodeURIComponent('Kattenvoer kiezen: '+p+', '+z)+'&body='+encodeURIComponent(body),'_blank')}
try{const d=$('pMore');d.open=localStorage.getItem('kv-prijzen-open')==='1';d.addEventListener('toggle',()=>{try{localStorage.setItem('kv-prijzen-open',d.open?'1':'0')}catch(e){}})}catch(e){}
async function loadPrices(){try{P=await get(DEMO?'../prijzen/prijzen.json':PRICES);render()}catch(e){}}
function trend(a,b){const p=(a-b)/b*100;if(Math.abs(p)<3)return 'gelijk aan vorige week';return `<span class="${p>0?'up':'down'}">${p>0?'▲':'▼'} ${nf0.format(Math.abs(p))}%</span> t.o.v. vorige week`}
function fmtDur(s){return s<60?nf0.format(s)+' s':s<3600?nf0.format(s/60)+' min':nf1.format(s/3600)+' uur'}
// ---------- gegevens ophalen ----------
async function get(u){const r=await fetch(u,{cache:'no-store'});if(!r.ok)throw r.status;return r.json()}
async function load(full){try{
if(DEMO){if(!A){const d=await get('demo.json');A=d.api;H=d.history;E=d.events}}
else{A=await get('/api');if(full){H=await get('/history');E=await get('/events')}}
if(first){first=false;fillCatRows();$('thr').value=A.thr;$('price').value=A.price||'';$('topic').value=A.topic;if(A.quiet){const hm=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');$('qOn').checked=A.quiet.on;$('qFrom').value=hm(A.quiet.from);$('qTo').value=hm(A.quiet.to)}$('ver').textContent=A.version;
$('sublink').href='ntfy://ntfy.sh/'+A.topic;if(!A.calibrated||!A.binSet){$('setup').open=true;if(!load.gezien){load.gezien=1;tab('in')}}checkUpdate()}
render()}catch(e){$('status').querySelector('span').textContent='Geen verbinding';$('status').querySelector('i').style.background='var(--crit)'}}
// Pincode: dit toestel onthoudt hem en stuurt hem mee; bij 401 vraagt het erom.
function pinGet(){try{return localStorage.getItem('kv-pin')||''}catch(e){return ''}}
function pinSave(p){try{p?localStorage.setItem('kv-pin',p):localStorage.removeItem('kv-pin')}catch(e){}}
async function post(url,opt={}){let r;
for(let i=0;i<3;i++){r=await fetch(url,{method:'POST',...opt,headers:{'X-Pin':pinGet(),'X-Kv':'1'}});
if(r.status!==401)return r;
const p=prompt(i||pinGet()?'Pincode klopt niet. Probeer het opnieuw:':'Pincode van de weegschaal:');
if(!p)return r;pinSave(p.trim())}
return r}
async function act(a,x='',opt){if(DEMO){alert('Dit is een voorbeeld; op de echte weegschaal werkt deze knop.');return}
let r;try{r=await post('/act?do='+a+x,opt);alert(await r.text())}catch(e){alert('Geen verbinding met de weegschaal. Probeer het zo nog eens.');return}
first=true;load(true);return r}
async function setPin(off){if(DEMO)return act();
const n=off?'':v('newpin').trim();
if(!off&&!/^\d{4,8}$/.test(n)){alert('Kies een pincode van 4 tot 8 cijfers.');return}
if(off&&!confirm('Pincode uitzetten? Dan kan iedereen op je wifi weer instellingen veranderen.'))return;
const r=await act('pin','',{body:new URLSearchParams({n})});if(r&&r.ok){pinSave(n);$('newpin').value=''}}
async function checkUpdate(){if(DEMO){$('upd').innerHTML='';return}try{const r=await get(FW+'version.json');
$('tabDot').hidden=!r.version||r.version===A.version;$('upd').innerHTML=r.version&&r.version!==A.version?'· <button class="b" onclick="ota()">Bijwerken naar '+esc(r.version)+'</button>':'· <span class="muted small">up-to-date</span>'}catch(e){}}
async function send(blob){$('upd').textContent='· Bezig met bijwerken… niet uitzetten';const fd=new FormData();fd.append('firmware',blob,'kattenvoer.bin');
const r=await post('/update',{body:fd});$('upd').textContent='· '+await r.text();if(r.ok)setTimeout(()=>location.reload(),15000)}
async function ota(){if(!confirm('Nieuwe versie installeren? De weegschaal herstart daarna.'))return;
try{$('upd').textContent='· Downloaden…';const b=await (await fetch(FW+'kattenvoer-update.bin',{cache:'no-store'})).blob();await send(b)}catch(e){$('upd').textContent='· Mislukt: '+e}}
function upload(){if(DEMO)return act();const f=$('fw').files[0];if(f)send(f)}
function seg(id,cb){$(id).addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
[...$(id).children].forEach(x=>x.classList.toggle('on',x===b));cb(+b.dataset.v);render()})}
seg('segLevel',v=>lvlRange=v);seg('segUse',v=>useRange=v);
$('demo').hidden=!DEMO;
function tab(t){document.body.dataset.t=t;[...$('tabs').children].forEach(b=>{const on=b.dataset.t===t;b.classList.toggle('on',on);b.setAttribute('aria-current',on?'page':'false')});scrollTo(0,0);render()}
$('tabs').addEventListener('click',e=>{const b=e.target.closest('button');if(b)tab(b.dataset.t)});tab('ov');
let resizeT;addEventListener('resize',()=>{clearTimeout(resizeT);resizeT=setTimeout(render,150)});
load(true);loadPrices();setInterval(loadPrices,3600000);if(!DEMO){setInterval(()=>document.hidden||load(false),5000);document.addEventListener('visibilitychange',()=>document.hidden||load(true));setInterval(()=>load(true),300000)}
</script>
</body>
</html>)HTML";

// Test de schermen en startlogica met een nagebootste tv in de pagina
const {chromium}=require(process.env.PW||'playwright');const path=require('path');const out=process.env.OUT;
const assert=(b,n)=>{if(!b)throw new Error('FOUT '+n);console.log('ok  '+n);};
(async()=>{
 const br=await chromium.launch();const pg=await br.newPage({viewport:{width:360,height:780},deviceScaleFactor:2});
 const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>m.type()==='error'&&!/ERR_|Failed to load/.test(m.text())&&errs.push(m.text()));
 await pg.addInitScript(()=>{
  const st=window.setTimeout;window.setTimeout=(f,ms,...a)=>st(f,ms>=30000?ms:ms*(window.SNEL||.03),...a);
  const T=window.TV={on:true,deep:true,ids:['3202012022421','3201810017074','11111300404'],app:null,log:[],jw:null};
  const net=(t,d)=>st(()=>App.net(t,d),2);let ws=0;
  const dev=()=>JSON.stringify({device:{name:'[TV] Woonkamer',modelName:'QE55Q60',wifiMac:'aa:bb:cc:dd:ee:ff',type:'Samsung SmartTV',PowerState:'on'}});
  window.Native={versie:()=>3,update(h){T.upd=h;},buzz(s){(window.BZ=window.BZ||[]).push(s)},awake(){},wake(m){T.log.push('wake '+m);st(()=>T.on=true,30);},
   wsOpen(i,u){ws=i;T.log.push('open '+u);if(!T.on)return net('close',i+'|x');net('open',i+'|');net('msg',i+'|'+JSON.stringify({event:'ms.channel.connect',data:{token:'777'}}));},
   wsClose(){ws=0;},
   wsSend(s){if(!ws||!T.on)return false;const p=JSON.parse(s).params;if(p.DataOfCmd==='base64')T.log.push('txt '+decodeURIComponent(escape(atob(p.Cmd))));else if(p.Cmd)T.log.push(p.DataOfCmd);else if(p.event==='ed.apps.launch'){T.log.push('launch '+p.data.appId+' '+(p.data.metaTag||''));if(T.deep&&T.ids.includes(p.data.appId))T.app=p.data.appId;}return true;},
   http(i,m,u,b){let r='0|';if(u.includes('versie.json'))r=T.versie?'200|'+JSON.stringify(T.versie):'404|x';else if(u.includes('justwatch')){T.q=JSON.parse(b);r=T.jw?'200|'+JSON.stringify(T.jw):'500|x';}
    else if(T.on){const id=u.split('applications/')[1];if(!id)r='200|'+dev();else if(!T.ids.includes(id))r='404|{}';else if(m==='POST'){T.app=id;T.log.push('post '+id);r='200|{}';}else if(m==='DELETE'){T.app=null;T.log.push('del '+id);r='200|{}';}else r='200|'+JSON.stringify({visible:T.app===id,running:T.app===id});}net('http',i+'|'+r);},
   scan(){net('found','192.168.1.20|'+dev());net('scandone','254');}};
 });
 const shot=n=>out&&pg.screenshot({path:path.join(out,n+'.png')});
 const kijk=()=>pg.click('[data-tab=kijk]');const nee=async w=>{await pg.click('#nee');await pg.click(w);};
 const log=()=>pg.evaluate(()=>TV.log.splice(0));
 const st=()=>pg.evaluate(()=>JSON.parse(localStorage.zapper));
 const weg=()=>pg.waitForFunction(()=>!document.querySelector('#stap'),null,{timeout:20000});
 await pg.goto('file://'+path.resolve(__dirname,'../app/assets/index.html'));
 await pg.waitForSelector('[data-tv]');await shot('1-tv');
 await pg.click('[data-tv]');await pg.waitForFunction(()=>document.querySelector('#lamp').className==='aan');
 assert((await st()).tv.token==='777','koppelen bewaart toestemming');await log();
 const off=(n,u)=>({monetizationType:'FLATRATE',standardWebURL:u,package:{clearName:n}});
 await pg.evaluate(j=>TV.jw=j,{data:{popularTitles:{edges:[
  {node:{objectType:'SHOW',content:{title:'De <b>Testserie</b>',originalReleaseYear:2024,posterUrl:null},offers:[off('Videoland','https://www.videoland.com/nl/series/123-test'),off('Netflix','https://netflix.com/title/9')]}},
  {node:{objectType:'MOVIE',content:{title:'Nachttrein',originalReleaseYear:2021,posterUrl:null},offers:[off('NLZIET','https://app.nlziet.nl/x/55'),off('Viaplay','https://viaplay.com/nl-nl/film/nacht')]}},
  {node:{objectType:'MOVIE',content:{title:'Elders',originalReleaseYear:2020,posterUrl:null},offers:[off('Netflix','https://netflix.com/title/1')]}}]}}});
 await pg.fill('#q','test');await pg.waitForSelector('.gevonden');await shot('2-zoeken');
 assert(await pg.locator('.gevonden').count()===2,'alleen treffers op eigen diensten');
 assert(await pg.locator('.gevonden b').count()===0,'titel uit zoekresultaat is veilig');
 await pg.locator('.ster').nth(0).click();await pg.locator('.ster').nth(1).click();await shot('14-waar');await pg.click('#w0');assert((await st()).fav.length===2,'favorieten via ster');
 // profielkeuze bij een directe link
 await pg.click('[data-speelz="1,viaplay"]');await pg.waitForSelector('#nee');assert(!await pg.locator('.laag').count()&&await pg.locator('.kruis').count()===1,'bij de vraag blijft de afstandsbediening bruikbaar');await shot('12-vraag');await log();await pg.click('#nee');await shot('12b-nee');await pg.click('#prof');await pg.waitForSelector('#af:not([disabled])');
 assert((await log()).some(x=>x.startsWith('launch 11111300404 https://viaplay')),'profiel voordoen opent via de link');
 await pg.click('.laag [data-key=KEY_RIGHT]');await pg.click('.laag [data-key=KEY_ENTER]');await shot('13-profiel');await pg.click('#af');await pg.fill('#pn','Papa');await pg.waitForTimeout(200);await shot('23-naam');await pg.click('#pok');await pg.click('#ja');
 let v=(await st()).diensten.viaplay;assert(v.modus==='link'&&v.profielen.length===1&&v.profielen[0].naam==='Papa'&&v.profielen[0].stappen.length===2,'profiel en link onthouden');await log();await kijk();
 await pg.click('[data-speelz="1,viaplay"]');await weg();let r=(await log()).map(x=>x.split(' ')[0]).join();assert(await pg.locator('text=Nachttrein is gestart').count()===1,'na starten de afstandsbediening');await kijk();assert(r==='del,launch,KEY_RIGHT,KEY_ENTER','start met link en kiest daarna profiel ('+r+')');
 await pg.fill('#q','');await pg.click('[data-app=viaplay]');await pg.waitForFunction(()=>TV.log.includes('KEY_ENTER'));r=(await log()).map(x=>x.split(' ')[0]).join();assert(r==='del,post,KEY_RIGHT,KEY_ENTER','app openen kiest ook profiel');await pg.waitForSelector('.kruis');await kijk();await pg.fill('#q','test');await pg.waitForSelector('.gevonden');
 // directe link
 await pg.click('[data-speelz="0,videoland"]');await pg.waitForSelector('#ja');await shot('3-vraag');
 assert((await log()).includes('launch 3201810017074 https://www.videoland.com/nl/series/123-test'),'link meegestuurd');
 await nee('#anders');await pg.waitForFunction(()=>TV.log.some(x=>x==='launch 3201810017074 123-test'));await pg.waitForSelector('#ja');assert(true,'tweede linkvorm geprobeerd');
 await pg.click('#ja');assert((await st()).diensten.videoland.modus==='link','onthoudt dat link werkt');
 // tv negeert link -> app openen -> voordoen
 await log();await kijk();await pg.evaluate(()=>TV.deep=false);
 await pg.click('[data-speelz="1,nlziet"]');await pg.waitForSelector('#leer',{timeout:20000});assert((await log()).includes('post 3202012022421'),'app opent alsnog als link genegeerd wordt');await shot('4-voordoen');
 await pg.click('#leer');await pg.waitForSelector('#af:not([disabled])');
 await pg.click('.laag [data-key=KEY_UP]');await pg.click('.laag [data-key=KEY_ENTER]');await pg.click('#typ');await pg.click('#niet');assert(await pg.locator('#band .t').count()===0,'mislukte titel telt niet mee');await pg.click('#geen');
 await pg.click('#typ');await pg.click('#niet');await pg.click('#bord');await shot('15-bord');await pg.click('[data-n="1"]');assert((await st()).diensten.nlziet.toetsen.startsWith('abcdefg\nh'),'letters per rij aan te wijzen');await pg.click('[data-b="soort:qwerty"]');await shot('16-qwerty');await pg.click('[data-b="soort:abc"]');for(let i=0;i<25;i++)await pg.click('[data-n="1"]');await shot('18-breed');assert(await pg.evaluate(()=>document.querySelector('.laag .in').scrollWidth)<=360,'breed letterbord past');
 await log();await pg.click('#typbord');await pg.waitForSelector('#wel');const lt=(await log()).filter(x=>x==='KEY_ENTER').length;assert(lt===10,'titel letter voor letter ('+lt+')');await pg.click('#wel');await pg.evaluate(()=>zet('nlziet',{toetsen:''}));
 await pg.click('.laag [data-key=KEY_RIGHT]');await pg.click('.laag [data-key=KEY_ENTER]');await shot('5-opname');
 await pg.click('#af');const s=await st();assert(s.diensten.nlziet.modus==='stappen'&&s.diensten.nlziet.stappen.filter(x=>x.t).length===1&&s.diensten.nlziet.stappen.length===5,'stappen geleerd voor hele dienst');await log();
 // andere titel, zelfde stappen
 await pg.evaluate(()=>{App.shared('Kijk Avondshow\nhttps://app.nlziet.nl/serie/9')});await shot('6-delen');await pg.fill('#t','Café Avondshow');await pg.click('#ok');
 await pg.click('[data-fav="0"]');await pg.waitForTimeout(60);await shot('7-bezig');await weg();await kijk();
 const l=(await log()).filter(x=>!/^open/.test(x));assert(JSON.stringify(l)===JSON.stringify(['del 3202012022421','post 3202012022421','KEY_UP','KEY_ENTER','txt Café Avondshow','KEY_RIGHT','KEY_ENTER']),'stappen met nieuwe titel afgespeeld');
 // letterbord
 const g=await pg.evaluate(()=>rooster('abc\ndef\n_','fa b'));
 const sim=await pg.evaluate(g=>{const r=['abc','def','_'];let x=0,y=0,o='';for(const k of g){if(k==='KEY_UP')y--;if(k==='KEY_DOWN')y++;if(k==='KEY_LEFT')x--;if(k==='KEY_RIGHT')x++;if(!r[y]||!r[y][x])return 'buiten';if(k==='KEY_ENTER')o+=r[y][x];}return o+(x||y?'!':'');},g);assert(sim==='fa_b','letterbord typt goed en eindigt op eerste letter ('+sim+')');
 // live zender, terwijl NLZIET al titels zoekt
 await pg.click('.plus');await pg.fill('#zt2','nacht');await pg.waitForSelector('.gevonden');await shot('22-sug');
 assert(await pg.locator('.gevonden').count()===2&&!await pg.locator('.gevonden:has-text("Elders")').count(),'suggesties alleen van eigen diensten');
 const voor=(await st()).fav.length;await pg.click('button:has-text("+ Viaplay")');let f0=(await st()).fav[0];assert((await st()).fav.length===voor+1&&f0.dienst==='viaplay'&&f0.url.includes('viaplay.com'),'suggestie bewaart dienst en link');
 await pg.evaluate(()=>{TV.oud=TV.jw;TV.jw={data:{popularTitles:{edges:[]}}}});await pg.click('.plus');await pg.fill('#zt2','bestaatniet');await pg.waitForSelector('text=Niet gevonden bij jouw diensten');assert(!await pg.locator('[data-s]').count(),'niets verzonnen als het niet bestaat');
 await pg.evaluate(()=>TV.jw=null);await pg.fill('#zt2','storing');await pg.waitForSelector('text=Zoeken werkt nu niet');await pg.click('text=Zelf invullen');assert(await pg.inputValue('#t')==='storing','zelf invullen neemt de tekst over');await pg.click('[data-do=dicht]');await pg.evaluate(()=>TV.jw=TV.oud);
 await pg.click('.plus');await pg.click('#sl');await pg.waitForTimeout(250);await shot('19-zender');
 {const k=pg.locator('[data-s="1"]'),v=await k.boundingBox();await pg.mouse.move(v.x+v.width/2,v.y+v.height/2);await pg.mouse.down();const n=await k.boundingBox();await pg.mouse.move(2,300);await pg.mouse.up();assert(n.width>v.width*.9,'knop in een scherm krimpt niet weg bij indrukken');}
 await pg.fill('#zt2','npo');await pg.waitForTimeout(60);assert(await pg.locator('[data-s]').count()===3,'zenders filteren');await pg.click('[data-s="0"]');await log();
 await pg.click('[data-fav="0"]');await pg.waitForSelector('#leer',{timeout:20000});let z=await log();assert(!z.some(x=>x.startsWith('txt')),'zender wordt niet als titel gezocht');await pg.click('#leer');await pg.waitForSelector('#af:not([disabled])');assert(await pg.locator('#typ').isHidden(),'bij een zender geen titel typen');await shot('20-live');
 await pg.click('.laag [data-key=KEY_DOWN]');await pg.click('.laag [data-key=KEY_ENTER]');await pg.click('#af');await kijk();assert((await st()).fav[0].stappen.length===2&&(await st()).diensten.nlziet.stappen.length===5,'weg geldt alleen voor deze zender');await log();
 await pg.click('[data-fav="0"]');await pg.waitForSelector('text=NPO 1 is gestart',{timeout:20000});await kijk();z=(await log()).filter(x=>x.startsWith('KEY')).join();assert(z==='KEY_DOWN,KEY_ENTER','zender start daarna vanzelf');await shot('21-kijken');
 await pg.click('.plus');await pg.click('#sl');await pg.click('[data-s="0"]');assert(await pg.locator('.laag').count()===1,'geen dubbele favoriet');await pg.click('[data-do=dicht]');
 // tv uit
 await pg.evaluate(()=>{TV.on=false;});await pg.click('[data-fav="0"]');await weg();await kijk();assert((await log()).some(x=>x.startsWith('wake')),'tv wordt eerst aangezet');
 // stoppen
 await pg.evaluate(()=>SNEL=.3);await pg.click('[data-fav="0"]');await pg.waitForTimeout(100);await pg.click('[data-do=stop]');await pg.waitForTimeout(3000);await log();await pg.waitForTimeout(1500);assert((await log()).length===0&&await pg.evaluate(()=>bezig===null),'stoppen stopt echt');await pg.evaluate(()=>SNEL=.03);
 // zoekstoring
 await pg.evaluate(()=>TV.jw=null);await pg.fill('#q','iets');await pg.waitForSelector('text=Zoeken werkt nu niet');assert(true,'nette melding bij zoekstoring');await pg.fill('#q','');
 await pg.click('[data-do=wijzig]');await pg.click('[data-fav="0"]');assert(await pg.locator('#weg').count()===1,'wijzigen zonder verborgen vasthouden');await pg.click('[data-do=dicht]');await pg.click('[data-do=wijzig]');
 const du=await pg.evaluate(async()=>{const t=Date.now();SNEL=1;await speelAf([{k:'KEY_DOWN',d:300},{k:'KEY_DOWN',d:9000},{k:'KEY_ENTER',d:9000}],dienst('nlziet'),'x',()=>{},()=>{});SNEL=.03;return Date.now()-t});assert(du<2500,'twijfel tussen pijltjes wordt overgeslagen ('+du+' ms)');await log();
 await shot('8-kijken');await pg.click('[data-tab=ab]');await pg.click('[data-key=KEY_VOLUP]');assert((await log()).includes('KEY_VOLUP'),'volume');await shot('9-bediening');
 // gevoel
 const vak=await pg.locator('[data-key=KEY_VOLUP]').boundingBox();await pg.evaluate(()=>{BZ=[];SNEL=1});await pg.mouse.move(vak.x+20,vak.y+20);await pg.mouse.down();
 assert((await log()).filter(x=>x==='KEY_VOLUP').length===1,'knop gaat af bij aanraken');await pg.evaluate(()=>SNEL=1);await pg.mouse.up();await pg.waitForTimeout(150);assert(!(await log()).includes('KEY_VOLUP'),'loslaten geeft geen tweede druk');
 await pg.mouse.down();await pg.waitForTimeout(900);await pg.mouse.up();const n=(await log()).length;assert(n>=4&&n<=7,'vasthouden herhaalt ('+n+')');await pg.waitForTimeout(300);assert((await log()).length===0,'herhalen stopt bij loslaten');
 await pg.click('.ok');assert((await pg.evaluate(()=>BZ)).join().match(/^tik,tik,licht.*zwaar$/),'trillingen verschillen');
 await pg.evaluate(()=>document.querySelector('[data-key=KEY_LEFT]').click());await pg.waitForTimeout(50);assert((await log()).includes('KEY_LEFT'),'werkt ook met schermlezer');
 const past=await pg.evaluate(()=>{const m=document.querySelector('main');return m.scrollHeight-m.clientHeight});console.log('bediening scrolt',past);
 await pg.evaluate(()=>SNEL=.03);
 await pg.click('[data-tab=inst]');await shot('10-instellingen');await pg.click('[data-dienst=videoland]');await pg.click('summary');await pg.click('#lett');await pg.click('#klik');assert(await pg.locator('.bord').count()===1,'letterbord ook via instellingen');await shot('17-inst');await pg.click('#ineens');assert((await st()).diensten.videoland.toetsen==='','terug naar in één keer');await pg.click('[data-do=dicht]');
 await pg.evaluate(()=>TV.versie={code:3,naam:'1.3',nieuw:'x',sha256:'a'.repeat(64)});await pg.click('[data-do=zoekupdate]');await pg.waitForSelector('text=nieuwste versie');assert(!await pg.locator('.nieuw').count(),'geen melding als alles bij is');
 await pg.evaluate(()=>TV.versie={code:4,naam:'1.4',nieuw:'Snellere <i>start</i>',sha256:'b'.repeat(64)});await pg.click('[data-do=zoekupdate]');await pg.waitForSelector('.nieuw');await pg.click('[data-tab=kijk]');await pg.waitForTimeout(150);await shot('11-update');
 await pg.click('[data-do=bijwerken]');assert(await pg.evaluate(()=>TV.upd)==='b'.repeat(64)&&await pg.locator('.nieuw i').count()===0,'bijwerken vraagt de juiste versie op');assert(await pg.locator('[data-do=bijwerken]').isDisabled(),'niet dubbel te starten');
 await pg.evaluate(()=>App.net('update','fout|Geen internet'));await pg.waitForSelector('text=Geen internet');assert(!await pg.locator('[data-do=bijwerken]').isDisabled(),'na een fout opnieuw te proberen');await pg.click('[data-tab=inst]');
 const wijd=await pg.evaluate(()=>document.documentElement.scrollWidth);assert(wijd<=360,'geen horizontaal schuiven');
 assert(await pg.evaluate(()=>App.back())===true&&await pg.evaluate(()=>App.back())===false,'terugknop');
 assert(!errs.length,'geen fouten in de console '+errs);await br.close();
})().catch(e=>{console.error(e);process.exit(1);});

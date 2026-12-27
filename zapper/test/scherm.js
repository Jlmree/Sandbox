// Test beide afstandsbedieningen met een nagebootste tv in de pagina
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
   wsSend(s){if(!ws||!T.on)return false;const p=JSON.parse(s).params;if(p.DataOfCmd==='base64')T.log.push('txt '+decodeURIComponent(escape(atob(p.Cmd))));else if(p.TypeOfRemote==='ProcessMouseDevice')T.log.push(p.Cmd+(p.Position?' '+p.Position.x:''));else if(p.Cmd)T.log.push(p.DataOfCmd);else if(p.event==='ed.apps.launch'){T.log.push('launch '+p.data.appId+' '+(p.data.metaTag||''));if(T.deep&&T.ids.includes(p.data.appId))T.app=p.data.appId;}return true;},
   http(i,m,u,b){let r='0|';if(u.includes('versie.json'))r=T.versie?'200|'+JSON.stringify(T.versie):'404|x';else if(u.includes('justwatch')){T.q=JSON.parse(b);r=T.jw?'200|'+JSON.stringify(T.jw):'500|x';}
    else if(T.on){const id=u.split('applications/')[1];if(!id)r='200|'+dev();else if(!T.ids.includes(id))r='404|{}';else if(m==='POST'){T.app=id;T.log.push('post '+id);r='200|{}';}else if(m==='DELETE'){T.app=null;T.log.push('del '+id);r='200|{}';}else r='200|'+JSON.stringify({visible:T.app===id,running:T.app===id});}net('http',i+'|'+r);},
   scan(){net('found','192.168.1.20|'+dev());net('scandone','254');}};
 });
 const shot=n=>out&&pg.waitForTimeout(200).then(()=>pg.screenshot({path:path.join(out,n+'.png')}));
 const log=()=>pg.evaluate(()=>TV.log.splice(0));const st=()=>pg.evaluate(()=>JSON.parse(localStorage.zapper));
 const url='file://'+path.resolve(__dirname,'../app/assets/index.html');
 await pg.goto(url);await pg.waitForSelector('[data-tv]');await pg.click('[data-tv]');await pg.waitForFunction(()=>document.querySelector('#lamp').className==='aan');
 assert((await st()).tv.token==='777','koppelen bewaart toestemming');await log();await pg.evaluate(()=>SNEL=1);
 // simpel is het begin
 const ks=await pg.locator('main [data-key]').evaluateAll(b=>b.map(x=>x.dataset.key).sort().join());
 assert(ks==='KEY_DOWN,KEY_ENTER,KEY_HOME,KEY_LEFT,KEY_MUTE,KEY_RETURN,KEY_RIGHT,KEY_UP,KEY_VOLDOWN,KEY_VOLUP','simpel heeft alleen de basisknoppen');await shot('s1');
 for(const k of ks.split(',').filter(k=>k!=='KEY_POWER')){await pg.click(`main [data-key=${k}]`);const l=await log();assert(l.join()===k,'simpel '+k);}
 await pg.click('[data-app=videoland]');await pg.waitForTimeout(150);assert((await log()).join()==='post 3201810017074','app starten vanuit simpel');
 // wisselen en onthouden
 await pg.click('[data-tab=uitgebreid]');assert(await pg.locator('.uitg').count()===1&&await pg.locator('.simpel').count()===0,'wisselen naar uitgebreid');await shot('u1');
 await pg.reload();await pg.waitForSelector('.uitg');await pg.waitForFunction(()=>status==='aan');assert(true,'onthoudt uitgebreid na opnieuw openen');await log();await pg.evaluate(()=>SNEL=1);
 let n=0;for(const v of ['apps','cijfers','tekst','meer']){await pg.click(`[data-vak=${v}]`);await shot('u-'+v);const ka=await pg.locator(v==='apps'?'main [data-key]':'#vak [data-key]').evaluateAll(b=>b.map(x=>x.dataset.key));for(const k of ka){await pg.locator(`${v==='apps'?'main':'#vak'} [data-key=${k}]`).click();const l=await log();if(l.join()!==k)throw new Error('FOUT '+k+' gaf '+l);n++;}}
 assert(n>=35,'alle '+n+' knoppen van uitgebreid sturen precies hun toets');
 await pg.click('[data-vak=tekst]');await pg.fill('#tik','Café 1917');await pg.click('#tikform button');await pg.waitForTimeout(80);assert((await log()).join()==='txt Café 1917'&&await pg.inputValue('#tik')==='','tekst typen');
 await pg.click('[data-vak=apps]');await pg.click('[data-app=videoland]');await pg.waitForTimeout(150);assert((await log()).join()==='post 3201810017074','app openen');
 // instellingen en terugknop
 await pg.click('[data-tab=inst]');await shot('i1');await pg.click('.schak button:has-text("YouTube")');await pg.click('.schak button:has-text("Viaplay")');
 assert(await pg.evaluate(()=>App.back())===true&&await pg.evaluate(()=>App.back())===false,'terugknop');
 assert(await pg.locator('[data-app=youtube]').count()===1&&await pg.locator('[data-app=viaplay]').count()===0,'zelf apps kiezen');
 // gevoel
 const vak=await pg.locator('[data-key=KEY_VOLUP]').boundingBox();await log();await pg.evaluate(()=>BZ=[]);await pg.mouse.move(vak.x+20,vak.y+20);await pg.mouse.down();assert((await log()).join()==='KEY_VOLUP','knop gaat af bij aanraken');await pg.mouse.up();await pg.waitForTimeout(100);assert(!(await log()).length,'loslaten geeft geen tweede druk');
 await pg.mouse.down();await pg.waitForTimeout(900);await pg.mouse.up();n=(await log()).length;assert(n>=4&&n<=7,'vasthouden herhaalt ('+n+')');await pg.waitForTimeout(300);assert(!(await log()).length,'herhalen stopt');
 await pg.click('.ok');assert((await pg.evaluate(()=>BZ)).join().match(/^tik,tik,licht.*zwaar$/),'trillingen verschillen');await pg.waitForTimeout(80);await log();
 await pg.evaluate(()=>document.querySelector('[data-key=KEY_LEFT]').click());await pg.waitForTimeout(50);assert((await log()).join()==='KEY_LEFT','werkt ook met schermlezer');
 await pg.evaluate(()=>App.volume(true));await pg.waitForTimeout(30);assert((await log()).join()==='KEY_VOLUP','volumeknoppen van de telefoon');
 // update
 await pg.evaluate(()=>TV.versie={code:99,naam:'9.9',nieuw:'Iets <i>nieuws</i>',sha256:'b'.repeat(64)});await pg.click('[data-tab=inst]');await pg.click('[data-do=zoekupdate]');await pg.waitForSelector('.nieuw');await pg.click('[data-do=bijwerken]');assert(await pg.evaluate(()=>TV.upd)==='b'.repeat(64)&&await pg.locator('.nieuw i').count()===0,'bijwerken');
 await pg.evaluate(()=>{App.net('update','fout|Geen internet');nieuw=null});
 // duimvlak
 await pg.setViewportSize({width:384,height:760});await pg.click('[data-tab=simpel]');await pg.click('[data-nav=veeg]');await shot('veeg');let v,cx,cy;const pak=async()=>{await pg.locator('#duim').scrollIntoViewIfNeeded();v=await pg.locator('#duim').boundingBox();cx=v.x+v.width/2;cy=v.y+v.height/2};await pak();await log();
 const veeg=async(dx,dy,rust=0)=>{await pg.mouse.move(cx,cy);await pg.mouse.down();await pg.mouse.move(cx+dx,cy+dy,{steps:20});await pg.waitForTimeout(rust);await pg.mouse.up();await pg.waitForTimeout(80);return log();};
 assert((await veeg(45,4)).join()==='KEY_RIGHT','kort vegen is één stap');assert((await veeg(0,-82)).join()==='KEY_UP,KEY_UP','ver vegen is meer stappen');assert(!(await veeg(14,5)).length,'klein schuifje doet niets');
 n=(await veeg(-45,0,1000)).length;assert(n>=3&&n<=7,'blijven duwen loopt door ('+n+')');await pg.waitForTimeout(400);assert(!(await log()).length,'en stopt bij loslaten');assert((await veeg(0,0)).join()==='KEY_ENTER','tik is OK');
 await pg.mouse.move(cx,cy);await pg.mouse.down();await pg.mouse.move(cx+60,cy,{steps:9});await pg.evaluate(()=>window.dispatchEvent(new Event('blur')));await log();await pg.waitForTimeout(800);assert(!(await log()).length,'stopt ook als de app wegvalt');await pg.mouse.up();
 await pg.click('[data-nav=muis]');await shot('muis');const m1=(await veeg(50,0)).reduce((a,x)=>a+(+x.split(' ')[1]||0),0);assert(m1>60,'muis beweegt ('+m1+')');assert((await veeg(0,0)).join()==='KEY_ENTER','tik in muisstand is eerst OK');await pg.evaluate(([x,y])=>{const d=document.querySelector('#duim'),e=(t,a,b)=>d.dispatchEvent(new PointerEvent(t,{bubbles:true,pointerId:7,clientX:a,clientY:b}));e('pointerdown',x,y);e('pointermove',x+12,y+6);setTimeout(()=>{e('pointermove',x+13,y+7);e('pointerup',x+13,y+7)},90)},[cx,cy]);await pg.waitForTimeout(300);{const l=await log();assert(l.join()==='KEY_ENTER','tik met schuivende duim telt ook ('+l+')');}
 await pg.click('[data-klik=muis]');await pg.waitForTimeout(80);assert((await log()).join()==='LeftClick,Move 0','knop Muisklik');assert((await veeg(0,0)).join()==='LeftClick,Move 0'&&/muisklik/.test(await pg.innerText('#tikuitleg')),'tik volgt de laatst gebruikte knop');await pg.click('[data-klik=ok]');await pg.waitForTimeout(80);assert((await log()).join()==='KEY_ENTER','knop OK');assert((await veeg(30,0,200)).every(x=>x.startsWith('Move')),'schuiven klikt niet');await pg.waitForTimeout(200);await shot('muis2');
 // gevoeligheid
 await pg.click('[data-tab=inst]');await pg.locator('#muisG').fill('5');await pg.locator('#veegG').fill('5');assert(await pg.innerText('#veegGo')==='Heel gevoelig'&&(await st()).veegG===5,'gevoeligheid wordt bewaard');
 await log();await pak();await veeg(60,0);const pr=await pg.innerText('#proef');assert(pr.split('→').length-1===3&&!(await log()).length,'proefvlak toont stappen en stuurt niets ('+pr+')');await shot('gevoel');
 await pg.reload();await pg.waitForFunction(()=>status==='aan');await pg.evaluate(()=>SNEL=1);await log();await pak();const m5=(await veeg(50,0)).reduce((a,x)=>a+(+x.split(' ')[1]||0),0);assert(m5>m1*1.7,'muis is sneller na herstart ('+m5+')');
 await pg.click('[data-nav=veeg]');await pak();n=(await veeg(82,0)).length;assert(n===4,'gevoelig: meer stappen ('+n+')');await pg.click('[data-tab=inst]');await pg.locator('#veegG').fill('1');await pg.click('[data-tab=simpel]');await pak();n=(await veeg(82,0)).length;assert(n===1,'rustig: minder stappen ('+n+')');await pg.click('[data-nav=pijl]');
 // past op elk scherm, met het onderste blok op een vaste plek
 for(const [w,h] of [[360,640],[360,700],[384,760],[412,900]]){await pg.setViewportSize({width:w,height:h});const pos=new Set();for(const x of ['simpel','uitgebreid'])for(const nv of ['pijl','veeg','muis'])for(const vk of x==='simpel'?[0]:['apps','cijfers','tekst','meer']){await pg.click(`[data-tab=${x}]`);await pg.click(`[data-nav=${nv}]`);if(vk)await pg.click(`[data-vak=${vk}]`);
  const m=await pg.evaluate(()=>{const m=document.querySelector('main'),r=[...m.querySelectorAll('.rub,.kruis,.duim,.manier,.kiesvak,.veld')].map(b=>b.getBoundingClientRect());let ov=0;r.forEach((a,i)=>r.slice(i+1).forEach(b=>{if(a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1)ov++}));const q=k=>Math.round(document.querySelector(`[data-key=${k}]`).getBoundingClientRect().y);return{s:m.scrollHeight-m.clientHeight,b:document.documentElement.scrollWidth,ov,k:Math.min(...r.map(x=>x.height)),p:q('KEY_VOLUP')+'/'+q('KEY_HOME')}});pos.add(m.p);
  if(m.s>0||m.ov||m.b>w||m.k<27)throw new Error('FOUT past niet '+[w,h,x,nv,vk,JSON.stringify(m)]);}assert(pos.size===1,'past en verschuift niet: '+w+'x'+h);}
 assert(!errs.length,'geen fouten in de console '+errs);await br.close();
})().catch(e=>{console.error(e);process.exit(1);});

// Namaak-UE50TU7170 (2020, Tizen 5.5, kabel) op echte poorten: 8001 REST, 8002 wss, UDP 9 en 7 voor wake-on-LAN.
// Toestanden: on -> (uitknop) netstandby -> deep. Gedrag volgens beschrijvingen van TU7000-eigenaren; zie README.
const https=require('https'),http=require('http'),crypto=require('crypto'),dgram=require('dgram'),{execSync}=require('child_process'),fs=require('fs'),os=require('os');
const TOETSEN=new Set('UP DOWN LEFT RIGHT ENTER RETURN HOME VOLUP VOLDOWN MUTE CHUP CHDOWN CH_LIST PRECH GUIDE SOURCE MENU TOOLS INFO EXIT TTX_MIX RED GREEN YELLOW CYAN PLAY PAUSE STOP REWIND FF POWER 0 1 2 3 4 5 6 7 8 9'.split(' ').map(k=>'KEY_'+k));
module.exports=async()=>{
 const d=fs.mkdtempSync(os.tmpdir()+'/tu');execSync(`openssl req -x509 -newkey rsa:2048 -nodes -keyout ${d}/k -out ${d}/c -days 9 -subj /CN=SmartViewSDK 2>/dev/null`);
 const tv={staat:'on',log:[],fout:[],mobiel:true,boot:2500,netMs:120000,eerstStandby:0,geheugen:{token:'31337001'},vraag:'ja',vraagMs:300,hub:'',hubMs:8000,loopt:null,ime:false,mac:'5cc1d7000001',power:true,app:null,wissels:[],
  apps:{'3202012022421':'NLZIET','3201810017074':'Videoland','11111300404':'Viaplay','111299001912':'YouTube','3201907018807':'Netflix'},socks:new Set(),klok:null};
 const zet=s=>{if(tv.staat!==s){tv.staat=s;tv.wissels.push(s);}clearTimeout(tv.klok);
  if(s==='boot')tv.klok=setTimeout(()=>{zet('on');tv.hubKlaar=Date.now()+(tv.hub?tv.hubMs:0);if(tv.hub==='overschrijft')setTimeout(()=>{if(tv.staat==='on'&&tv.app){tv.log.push('beginscherm eroverheen');tv.app=null;}},tv.hubMs);},tv.boot);
  if(s==='netstandby')tv.klok=setTimeout(()=>zet('deep'),tv.netMs);
  if(s==='netstandby'||s==='deep'){tv.app=null;tv.loopt=null;}
  if(s==='deep')for(const x of tv.socks)x.stil=true;};      // slaapt: verbinding valt stil zonder afscheid
 tv.zet=zet;
 tv.uitknop=()=>{if(tv.staat==='on'){zet('netstandby');for(const x of tv.socks)setTimeout(()=>x.destroy(),800);}else if(tv.staat==='boot'){tv.fout.push('uitknop tijdens opstarten: tv gaat weer uit');zet('netstandby');}else zet('boot');};
 const dood=()=>tv.staat==='deep';
 const json=(r,c,o)=>{r.writeHead(c,{'Content-Type':'application/json'});r.end(JSON.stringify(o));};
 const rest=http.createServer((q,r)=>{if(dood())return;                        // geen antwoord, zoals een slapende tv
  if(q.url==='/api/v2/')return json(r,200,{device:{FrameTVSupport:'false',OS:'Tizen',...(tv.power?{PowerState:tv.staat==='on'?'on':'standby'}:{}),TokenAuthSupport:'true',id:'uuid:x',ip:'127.0.0.1',model:'20_KANTSU2E_UHD',modelName:'UE50TU7170SXXN',name:'[TV] Samsung 7 Series (50)',networkType:'wired',type:'Samsung SmartTV',wifiMac:'5c:c1:d7:00:00:01'},isSupport:'{}',name:'[TV] Samsung 7 Series (50)',type:'Samsung SmartTV',version:'2.0.25'});
  const m=q.url.match(/^\/api\/v2\/applications\/([^/?]+)$/);if(!m)return json(r,404,{code:404});
  if(!tv.apps[m[1]]||tv.staat!=='on')return json(r,404,{code:404,message:'Not found',status:404});
  // na het aanzetten laadt het beginscherm nog: opdrachten worden geweigerd, genegeerd of overschreven
  const laadt=Date.now()<(tv.hubKlaar||0);if(laadt&&tv.hub==='weigert')return json(r,404,{code:404});if(laadt&&tv.hub==='negeert'&&q.method==='POST'){tv.genegeerd=(tv.genegeerd||0)+1;return json(r,200,{ok:true});}
  if(q.method==='POST'){tv.loopt=m[1];tv.log.push('app '+tv.apps[m[1]]);tv.app=m[1];return json(r,200,{ok:true});}
  json(r,200,{id:m[1],name:tv.apps[m[1]],running:tv.loopt===m[1],visible:tv.nooitZichtbaar?false:tv.app===m[1],version:'1.0'});});
 rest.keepAliveTimeout=200;rest.listen(8001,'127.0.0.1');
 const frame=(p,op=1)=>{p=Buffer.from(p);return Buffer.concat([p.length<126?Buffer.from([128|op,p.length]):Buffer.from([128|op,126,p.length>>8,p.length&255]),p]);};
 const wss=https.createServer({key:fs.readFileSync(d+'/k'),cert:fs.readFileSync(d+'/c')});
 wss.on('connection',s=>{if(dood())s.pause();});
 wss.on('upgrade',(q,s)=>{const u=new URL(q.url,'https://x');s.on('error',()=>{});tv.socks.add(s);s.on('close',()=>tv.socks.delete(s));
  if(u.pathname!=='/api/v2/channels/samsung.remote.control'||Buffer.from(u.searchParams.get('name')||'','base64').toString()!=='Zapper')tv.fout.push('verkeerde aanroep '+q.url);
  s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+crypto.createHash('sha1').update(q.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')+'\r\n\r\n');
  const zeg=o=>{try{s.write(frame(JSON.stringify(o)));}catch(e){}};
  const ok=nieuw=>{s.mag=true;tv.verbonden=(tv.verbonden||0)+1;zeg({data:{clients:[],id:'a',...(nieuw?{token:tv.geheugen.token}:{})},event:'ms.channel.connect'});};
  if(u.searchParams.get('token')===tv.geheugen.token)ok(false);
  else{tv.gevraagd=(tv.gevraagd||0)+1;setTimeout(()=>tv.vraag==='ja'?ok(true):tv.vraag==='nee'?zeg({event:'ms.channel.unauthorized'}):zeg({event:'ms.channel.timeOut'}),tv.vraagMs);}
  let b=Buffer.alloc(0);s.on('data',x=>{if(s.stil)return;b=Buffer.concat([b,x]);for(;;){if(b.length<6)return;let n=b[1]&127,o=2;if(n===126){n=b.readUInt16BE(2);o=4;}if(!(b[1]&128)){tv.fout.push('frame zonder masker');return;}if(b.length<o+4+n)return;const m=b.subarray(o,o+4),p=Buffer.from(b.subarray(o+4,o+4+n));for(let i=0;i<n;i++)p[i]^=m[i&3];const op=b[0]&15;b=b.subarray(o+4+n);if(op===1)neem(String(p),s);}});
 });
 function neem(t,s){let j;try{j=JSON.parse(t);}catch(e){return tv.fout.push('geen json: '+t);}
  if(!s.mag)return tv.fout.push('commando zonder toestemming');const p=j.params||{};
  if(j.method==='ms.channel.emit')return p.event==='ed.installedApp.get'||p.event==='ed.apps.launch'?0:tv.fout.push('onbekend event '+p.event);  // 2020-tv geeft geen app-lijst
  if(j.method!=='ms.remote.control')return tv.fout.push('onbekende methode '+j.method);
  if(p.TypeOfRemote==='SendRemoteKey'){if(p.Cmd!=='Click'||p.Option!=='false'||!TOETSEN.has(p.DataOfCmd))return tv.fout.push('ongeldige toets '+t);
   if(p.DataOfCmd==='KEY_POWER'){tv.log.push('KEY_POWER@'+tv.staat);return tv.uitknop();}if(tv.staat==='on')tv.log.push(p.DataOfCmd);else tv.fout.push(p.DataOfCmd+' terwijl tv '+tv.staat+' is');}
  else if(p.TypeOfRemote==='SendInputString'){if(p.DataOfCmd!=='base64')return tv.fout.push('tekst fout');tv.log.push((tv.ime?'tekst ':'tekst genegeerd ')+Buffer.from(p.Cmd,'base64'));}
  else if(p.TypeOfRemote==='ProcessMouseDevice'){if(p.Cmd==='Move'&&!(Number.isInteger(p.Position.x)&&Number.isInteger(p.Position.y)&&typeof p.Position.Time==='string'))return tv.fout.push('muis fout '+t);tv.log.push(p.Cmd);}
  else tv.fout.push('onbekend '+t);}
 wss.listen(8002,'127.0.0.1');
 const udp=[9,7].map(p=>{const u=dgram.createSocket({type:'udp4',reuseAddr:true});u.on('message',m=>{const h=m.toString('hex');if(h!=='ff'.repeat(6)+tv.mac.repeat(16))return tv.wolFout=(tv.wolFout||0)+1;tv.wol=(tv.wol||0)+1;
   if(!tv.mobiel||tv.staat==='on'||tv.staat==='boot')return;if(tv.eerstStandby&&dood()){zet('netstandby');clearTimeout(tv.klok);tv.klok=setTimeout(()=>{tv.boot0=tv.boot;zet('boot');},tv.eerstStandby);}else if(!tv.eerstStandby)zet('boot');});u.bind(p,'0.0.0.0');return u;});
 tv.stop=()=>{rest.close();wss.close();udp.forEach(u=>u.close());for(const x of tv.socks)x.destroy();clearTimeout(tv.klok);};
 return tv;};

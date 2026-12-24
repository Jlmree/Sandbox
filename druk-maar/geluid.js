// Geluidjes worden ter plekke gemaakt (geen opnames), op gelijke sterkte gezet en kort gehouden.
(function(){
let C,ruisB;
function env(t,d,g,a=.012){const n=C.createGain();n.gain.setValueAtTime(0,t);n.gain.linearRampToValueAtTime(g,t+Math.min(a,d/2));n.gain.setValueAtTime(g,t+d*.55);n.gain.linearRampToValueAtTime(.0001,t+d);return n}
function pad(p,t,v){p.setValueAtTime(v[0][1],t);v.slice(1).forEach(([s,x])=>p.exponentialRampToValueAtTime(x,t+s))}
function filt(type,v,t,q=1){const f=C.createBiquadFilter();f.type=type;f.Q.value=q;pad(f.frequency,t,v);return f}
function toon(t,d,type,f,g=.5,fs=[],a){const o=C.createOscillator();o.type=type;pad(o.frequency,t,f);let x=o;fs.forEach(y=>{x.connect(y);x=y});const e=env(t,d,g,a);x.connect(e);e.connect(C.destination);o.start(t);o.stop(t+d+.02);return o}
function ruis(t,d,g,fs=[],a){const s=C.createBufferSource();s.buffer=ruisB;s.loop=true;let x=s;fs.forEach(y=>{x.connect(y);x=y});const e=env(t,d,g,a);x.connect(e);e.connect(C.destination);s.start(t,Math.random());s.stop(t+d+.02)}
function vib(o,t,d,hz,diep){const l=C.createOscillator(),g=C.createGain();l.frequency.value=hz;g.gain.value=diep;l.connect(g);g.connect(o.frequency);l.start(t);l.stop(t+d)}
const bel=(t,f,d,g=.3)=>{toon(t,d,'sine',[[0,f]],g,[],.004);toon(t,d*.5,'sine',[[0,f*2.76]],g*.25,[],.004)};
const G={
hond(){[0,.32].forEach(t=>{toon(t,.17,'sawtooth',[[0,300],[.04,430],[.17,170]],.6,[filt('bandpass',[[0,750],[.17,450]],t,1.4)]);ruis(t,.07,.12,[filt('bandpass',[[0,900]],t)])})},
poes(){const o=toon(0,.85,'sawtooth',[[0,480],[.25,760],[.85,400]],.5,[filt('bandpass',[[0,800],[.3,1900],[.85,700]],0,2.2)],.08);vib(o,0,.85,6,12)},
koe(){toon(0,1.35,'sawtooth',[[0,128],[.3,165],[1.35,108]],.6,[filt('lowpass',[[0,260],[.4,850],[1.35,320]],0,2)],.12)},
eend(){[0,.27].forEach(t=>toon(t,.19,'sawtooth',[[0,300],[.05,340],[.19,240]],.6,[filt('bandpass',[[0,1250],[.19,900]],t,3)]))},
geit(){const o=toon(0,.95,'sawtooth',[[0,400],[.2,450],[.95,370]],.5,[filt('bandpass',[[0,1200]],0,1.8)],.05);vib(o,0,.95,10,45)},
olifant(){const o=toon(0,.95,'sawtooth',[[0,300],[.25,640],[.6,680],[.95,430]],.4,[filt('bandpass',[[0,900],[.4,1500]],0,1.5)],.07);vib(o,0,.95,22,18)},
uil(){toon(0,.24,'sine',[[0,390],[.24,370]],.5,[],.05);toon(.42,.6,'sine',[[0,410],[.6,345]],.55,[],.09)},
vis(){[0,.2,.46].forEach((t,i)=>toon(t,.13,'sine',[[0,230+i*40],[.13,560+i*60]],.5))},
bal(){[[0,.24],[.38,.2],[.66,.15],[.86,.12]].forEach(([t,d],i)=>toon(t,d,'sine',[[0,270],[d,120]],.6/(1+i*.45)))},
fiets(){[0,.5].forEach(t=>{for(let i=0;i<4;i++)bel(t+i*.07,1450,.32,.18)})},
maan(){[[0,659],[.35,523],[.7,392]].forEach(([t,f])=>bel(t,f,.75,.3))},
regen(){ruis(0,1.4,.22,[filt('bandpass',[[0,2400]],0,.6)],.3);for(let i=0;i<9;i++)toon(.1+i*.13,.05,'sine',[[0,900+(i*337%600)],[.05,600]],.14)},
trekker(){for(let i=0;i<11;i++){const t=i*.115;toon(t,.09,'triangle',[[0,120],[.09,52]],.7);ruis(t,.05,.16,[filt('lowpass',[[0,500]],t)])}},
wolk(){ruis(0,1.5,.4,[filt('bandpass',[[0,280],[.7,700],[1.5,260]],0,1.6)],.5)},
zon(){[262,330,392,523].forEach((f,i)=>toon(i*.11,1.3-i*.11,'sine',[[0,f]],.22,[],.16))},
appel(){[0,.24,.44].forEach(t=>{for(let i=0;i<4;i++)ruis(t+i*.022,.03,.5,[filt('bandpass',[[0,1500+i*260]],t,1)])})},
citroen(){toon(0,.16,'triangle',[[0,520],[.16,880]],.4);toon(.2,.32,'triangle',[[0,880],[.32,480]],.4)},
deur(){[0,.24,.48].forEach(t=>{toon(t,.12,'triangle',[[0,210],[.12,95]],.8,[],.003);ruis(t,.03,.25,[filt('lowpass',[[0,1200]],t)],.003)})},
ijsje(){[0,.42].forEach(t=>ruis(t,.3,.4,[filt('bandpass',[[0,700],[.3,2300]],t,3)],.08))},
jas(){for(let i=0;i<20;i++)ruis(i*.028,.02,.4,[filt('bandpass',[[0,1300+i*90]],i*.028,2.5)],.003)},
lamp(){ruis(0,.025,.7,[filt('bandpass',[[0,1700]],0)],.002);bel(.12,784,.8,.25)},
neus(){[0,.34].forEach(t=>ruis(t,.22,.4,[filt('bandpass',[[0,1100],[.22,2100]],t,1.6)],.1))},
schoen(){[0,.3,.6].forEach(t=>{toon(t,.1,'sine',[[0,150],[.1,70]],.8,[],.003);ruis(t,.05,.2,[filt('lowpass',[[0,900]],t)],.003)})},
plop(){toon(0,.11,'sine',[[0,330],[.11,860]],.5,[],.004)},
rijden(){for(let i=0;i<5;i++)toon(i*.11,.09,'triangle',[[0,120],[.09,52]],.7)},
};
window.GELUID={namen:Object.keys(G),
 // sterkte: gelijke gemiddelde luidheid, met een vast maximum zodat niets hard uitschiet
 async maak(naam){const sr=44100;C=new OfflineAudioContext(1,sr*2.2,sr);ruisB=C.createBuffer(1,sr*2,sr);const r=ruisB.getChannelData(0);for(let i=0;i<r.length;i++)r[i]=Math.random()*2-1;
  G[naam]();const b=await C.startRendering();return GELUID.net(b,.11,.5)},
 net(b,rms,piek){const d=b.getChannelData(0);let m=0;for(const x of d)m=Math.max(m,Math.abs(x));if(m<.002)return null;
  let a=0,z=d.length-1;const dr=m*.03;while(a<z&&Math.abs(d[a])<dr)a++;while(z>a&&Math.abs(d[z])<dr)z--;a=Math.max(0,a-b.sampleRate*.02|0);z=Math.min(d.length,z+b.sampleRate*.05|0);
  let s=0;for(let i=a;i<z;i++)s+=d[i]*d[i];s=Math.sqrt(s/(z-a));const k=Math.min(rms/s,piek/m);
  const u=new AudioBuffer({length:z-a,sampleRate:b.sampleRate,numberOfChannels:1}),e=u.getChannelData(0);for(let i=a;i<z;i++)e[i-a]=d[i]*k;return u}
};
})();

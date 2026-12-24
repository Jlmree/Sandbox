// Alleen speelgeluidjes (plop, slaapdeuntje) worden hier gemaakt; echte opnames staan in echt.js. Alles wordt even hard gezet.
(function(){
let C,ruisB;
function env(t,d,g,a=.012){const n=C.createGain();n.gain.setValueAtTime(0,t);n.gain.linearRampToValueAtTime(g,t+Math.min(a,d/2));n.gain.setValueAtTime(g,t+d*.55);n.gain.linearRampToValueAtTime(.0001,t+d);return n}
function pad(p,t,v){p.setValueAtTime(v[0][1],t);v.slice(1).forEach(([s,x])=>p.exponentialRampToValueAtTime(x,t+s))}
function toon(t,d,type,f,g=.5,fs=[],a){const o=C.createOscillator();o.type=type;pad(o.frequency,t,f);let x=o;fs.forEach(y=>{x.connect(y);x=y});const e=env(t,d,g,a);x.connect(e);e.connect(C.destination);o.start(t);o.stop(t+d+.02);return o}
const bel=(t,f,d,g=.3)=>{toon(t,d,'sine',[[0,f]],g,[],.004);toon(t,d*.5,'sine',[[0,f*2.76]],g*.25,[],.004)};
const G={
nacht(){[[0,659],[.35,523],[.7,392]].forEach(([t,f])=>bel(t,f,.75,.3))},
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
  const u=new AudioBuffer({length:z-a,sampleRate:b.sampleRate,numberOfChannels:1}),e=u.getChannelData(0);for(let i=a;i<z;i++)e[i-a]=d[i]*k;return u},
 // een stukje uit een geluid, met zachte randen
 stuk(b,van,duur){const f=b.sampleRate,d=b.getChannelData(0),n=Math.min(duur*f|0,d.length-(van*f|0)),u=new AudioBuffer({length:n,sampleRate:f,numberOfChannels:1}),e=u.getChannelData(0),r=.06*f;for(let i=0;i<n;i++)e[i]=d[i+(van*f|0)]*Math.min(1,i/r,(n-i)/r);return u}
};
})();

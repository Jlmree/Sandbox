// Eerst het netwerk (altijd de nieuwste versie), zonder internet de bewaarde kopie.
const NAAM='diepzee-1',LIJST=['./','manifest.json','icoon-192.png','icoon-512.png',...['main','logic','kunst','licht','geluid'].map(n=>`js/${n}.js`),'lib/jersey-20-latin-400-normal.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(NAAM).then(c=>c.addAll(LIJST)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('diepzee-')&&n!==NAAM).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
 e.respondWith(fetch(e.request).then(r=>{if(r.ok){const k=r.clone();e.waitUntil(caches.open(NAAM).then(c=>c.put(e.request,k)))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||Response.error())))});

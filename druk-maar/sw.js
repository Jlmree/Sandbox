// Eerst het netwerk (altijd de nieuwste versie), zonder internet de bewaarde kopie.
const NAAM='drukmaar-2',LIJST=['./','stem.js','echt.js','plaatjes.js','geluid.js','manifest.json','icoon-192.png','icoon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(NAAM).then(c=>c.addAll(LIJST)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('drukmaar-')&&n!==NAAM).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
 e.respondWith(fetch(e.request).then(r=>{if(r.ok){const k=r.clone();e.waitUntil(caches.open(NAAM).then(c=>c.put(e.request,k)))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||Response.error())))});

const CACHE='manyam-community-v11';
const STATIC_FILES=/*__PRECACHE__*/['/','/manifest.webmanifest','/favicon.ico','/brand/manyam-emblem.webp','/brand/manyam-icon-64.png','/brand/manyam-icon-192.png'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(STATIC_FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
// Only this explicit list of public, immutable assets may ignore request Vary headers.
// Module requests include Origin while installation requests may omit it.
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin)return;if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match('/',{ignoreVary:true})));return}if(!STATIC_FILES.includes(url.pathname))return;event.respondWith(caches.match(event.request,{ignoreVary:true}).then(cached=>cached||fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy))}return response})))});

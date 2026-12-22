/* Daily Tracker service worker. Scope: this folder only. Works offline. Own cache name, never touches the old tracker's cache.
   Network first (updates arrive as soon as you are online), cache as the fallback. Only same-origin GETs are ever handled. */
const V='daily-tracker-v1';
const SHELL=['./','index.html','style.css','main.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png',
 'core/areas.js','core/backup.js','core/cats.js','core/config.js','core/crypto.js','core/dash.js','core/derive.js','core/events.js','core/format.js','core/health.js','core/ingest.js','core/insights.js','core/legacy-engine.js','core/legacy-import.js','core/link.js','core/vault.js','core/plan.js','core/plans.js','core/snap.js','core/quickadd.js','core/store.js','core/sync.js','core/streak.js','core/timer.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('daily-tracker-')&&k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);if(u.origin!==location.origin)return;
  e.respondWith(fetch(r,{cache:'no-cache'}).then(res=>{if(res.ok){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||caches.match('index.html'))));
});

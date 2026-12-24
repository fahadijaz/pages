/* Shajra: keeps a copy of the app on the device, so it opens without internet and on a weak connection.
   It handles only this app's own files, inside its own folder. No family data passes through here.
   Raise the number in C whenever this file changes. */
const NAME='shajra-app-v',C=NAME+'3',WAIT=3000;   /* WAIT: how long the network may take before the saved copy is shown */
const HOME=new URL('./index.html',self.registration.scope).href;
const FILES=[HOME,...['manifest.webmanifest','icon-192.png','icon-512.png'].map(f=>new URL(f,self.registration.scope).href)];

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(C).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'no-cache'})))).then(()=>self.skipWaiting()));
});
/* Other apps may share this web address, so only this app's own older copies are removed. */
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(a=>Promise.all(a.filter(n=>n.startsWith(NAME)&&n!==C).map(n=>caches.delete(n)))).then(()=>self.clients.claim()));
});

self.addEventListener('fetch',e=>{
  const q=e.request;if(q.method!=='GET')return;
  const u=new URL(q.url);u.search='';u.hash='';
  const key=u.href===self.registration.scope?HOME:u.href;   /* the folder and index.html are the same page, saved once */
  if(!FILES.includes(key))return;                           /* everything else, sync traffic included, goes straight to the network */
  const cache=caches.open(C),saved=cache.then(c=>c.match(key)).catch(()=>undefined);
  const net=saved.then(async old=>{
    const r=await fetch(q,{cache:'no-cache'});
    if(!r.ok||r.redirected)return {r};                      /* an error page is never saved */
    if(!old)return {r,save:keep(cache,key,r.clone())};      /* nothing saved yet: show the page while it arrives */
    const full=new Response(await r.arrayBuffer(),{status:r.status,statusText:r.statusText,headers:r.headers});   /* complete, or it throws */
    return {r:full,save:keep(cache,key,full.clone())};
  });
  e.waitUntil(net.then(n=>n.save).catch(()=>{}));           /* a late answer is still saved, for the next start */
  e.respondWith(saved.then(async old=>{
    if(!old)return (await net).r;
    const n=await Promise.race([net.catch(()=>null),new Promise(ok=>setTimeout(ok,WAIT,null))]);
    return n&&n.r.ok?n.r:old;
  }));
});
function keep(cache,key,r){return cache.then(c=>c.put(key,r)).catch(()=>{});}

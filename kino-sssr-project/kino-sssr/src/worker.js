'use strict';
// Only cache files generated with this exact build, within this Pages scope.
const prefix='kino-sssr:'+self.registration.scope+':';
const version=prefix+'@@VERSION@@';
const url=name=>new URL(name,self.registration.scope).href;
const urls=new Set(@@ASSETS@@.filter(name=>!name.startsWith('.')).map(url));
const index=url('index.html');

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(version);
    const remaining=[...urls];
    // Limit concurrent downloads on slow connections. The previous worker
    // stays usable if any file of the new release fails to arrive.
    async function batch(){
      while(remaining.length){
        const path=remaining.shift();
        const response=await fetch(path,{cache:'reload',credentials:'omit'});
        if(!response.ok||response.redirected)throw Error('Missing catalogue file');
        await cache.put(path,response);
      }
    }
    await Promise.all(Array.from({length:4},batch));
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==version)await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const parsed=new URL(req.url);
  if(parsed.origin!==self.location.origin)return;
  parsed.hash='';parsed.search='';
  const target=parsed.href===self.registration.scope?index:parsed.href;
  // Thumbnails have content hashes. Cache on first view, without making every
  // visitor download thousands of pictures to use the search or the map.
  if(!urls.has(target)){
    if(!target.startsWith(url('pictures/')) || !/\/pictures\/[a-f0-9]{24}\.webp$/.test(parsed.pathname))return;
    event.respondWith((async()=>{
      const cache=await caches.open(version);
      const saved=await cache.match(target);
      if(saved)return saved;
      let response;
      try {
        response=await fetch(req);
      } catch {
        // An unseen thumbnail is optional offline. A normal response keeps
        // WebKit from reporting a rejected service worker event to the page.
        return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}});
      }
      if(response.ok&&!response.redirected&&response.headers.get('content-type')?.startsWith('image/webp')){
        try{await cache.put(target,response.clone());}catch{}
      }
      return response;
    })());
    return;
  }
  event.respondWith(caches.open(version).then(async cache=>(await cache.match(target))||fetch(req)));
});

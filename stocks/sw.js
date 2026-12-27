'use strict';
const prefix='wangpan-shell-'+self.registration.scope;
const cacheName=prefix+'-v2';
const files=['./','./index.html','./manifest.json','./icon-192.png','./icon-512.png'];
const assets=new Set(files.map(x=>new URL(x,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const store=await caches.open(cacheName);
  await store.addAll(files.map(path=>new Request(path,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  u.search='';u.hash='';
  if(e.request.method!=='GET'||!assets.has(u.href))return;
  e.respondWith((async()=>{
    const store=await caches.open(cacheName);
    try{
      const r=await fetch(e.request,{cache:'no-cache'});
      if(!r.ok)throw Error('HTTP '+r.status);
      await store.put(u.href,r.clone());return r;
    }catch{
      return await store.match(u.href)||Response.error();
    }
  })());
});

"use strict";
// A separate scope avoids interfering with Scramjet's browsing worker.
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("push",event=>{
  let data={};try{data=event.data?.json()||{};}catch{}
  const call=data.kind==="call"||data.kind==="group-call";
  const title=call?"Incoming Bobert call":"Bobert Messages";
  const body=call?"Open Bobert Calls to answer.":"You have a new message.";
  const tag=typeof data.tag==="string"&&/^[a-f0-9]{32}$/.test(data.tag)?data.tag:"general";
  event.waitUntil(self.registration.showNotification(title,{
    body,icon:"/boberts-logo.png",tag:"bb-"+tag,requireInteraction:call,
    data:{path:call?"/calls.html":"/messages.html"}
  }));
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  const path=event.notification.data?.path==="/calls.html"?"/calls.html":"/messages.html";
  event.waitUntil((async()=>{
    const url=new URL(path,self.location.origin).href;
    const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const existing=windows.find(c=>c.url===url);
    if(existing){await existing.focus();return;}
    await self.clients.openWindow(url);
  })());
});

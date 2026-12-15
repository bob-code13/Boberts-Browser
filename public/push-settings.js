(()=>{
 "use strict";
 const toggle=document.getElementById("push-toggle"),status=document.getElementById("push-status");
 if(!toggle||!status)return;
 const scope=new URL("/push-notifications/",location.origin).href;
 const supported=window.isSecureContext&&"Notification" in window&&"PushManager" in window&&"serviceWorker" in navigator;
 let enabled=false,device;
 function setStatus(message){status.textContent=message;}
 function setEnabled(value){
  enabled=value;toggle.textContent=value?"Disable":"Enable";toggle.classList.toggle("secondary",value);toggle.disabled=false;
 }
 async function api(path,body){
  const r=await fetch("/api/push/"+path,body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{cache:"no-store"});
  const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||"Notification settings unavailable.");return data;
 }
 async function registration(create=false){
  let reg=await navigator.serviceWorker.getRegistration(scope);
  if(reg?.scope!==scope)reg=null;
  if(!reg&&create)reg=await navigator.serviceWorker.register("/push-worker.js",{scope,updateViaCache:"none"});
  if(!reg)return null;
  if(reg.active?.state==="activated")return reg;
  const worker=reg.installing||reg.waiting||reg.active;
  if(!worker)throw Error("Notification worker could not start.");
  await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>{worker.removeEventListener("statechange",check);reject(Error("Notification worker activation timed out."));},10000);
   function check(){if(worker.state==="activated"||worker.state==="redundant"){clearTimeout(timeout);worker.removeEventListener("statechange",check);worker.state==="activated"?resolve():reject(Error("Notification worker could not start."));}}
   worker.addEventListener("statechange",check);check();
  });
  return reg;
 }
 function keyBytes(key){const b=atob(key.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-key.length%4)%4));return Uint8Array.from(b,c=>c.charCodeAt(0));}
 async function refresh(){
  const reg=await registration(),sub=await reg?.pushManager.getSubscription();
  if(sub){const state=await api("sync",{device,endpoint:sub.endpoint});if(!state.enabled)await sub.unsubscribe();setEnabled(state.enabled&&Notification.permission==="granted");}
  else setEnabled(false);
  setStatus(enabled?"Enabled on this device.":Notification.permission==="denied"?"Notifications are blocked in your browser settings.":"Disabled on this device.");
 }
 if(!supported){setStatus("This browser does not support background notifications.");return;}
 try{device=localStorage.getItem("bb-push-device");if(!/^[a-f0-9]{32}$/.test(device||"")){device=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");localStorage.setItem("bb-push-device",device);}}catch{setStatus("Device storage is unavailable.");return;}
 toggle.onclick=async()=>{
  toggle.disabled=true;
  try{
   if(enabled){
    await api("unsubscribe",{device});const reg=await registration(),sub=await reg?.pushManager.getSubscription();await sub?.unsubscribe();setEnabled(false);setStatus("Disabled on this device.");return;
   }
   const permission=await Notification.requestPermission();if(permission!=="granted")throw Error("Allow notifications in your browser settings to enable this feature.");
   const {publicKey}=await api("config"),reg=await registration(true);
   const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(publicKey)});
   await api("subscribe",{device,subscription:sub.toJSON()});setEnabled(true);setStatus("Enabled on this device.");
  }catch(e){setStatus(e.message||"Notification settings unavailable.");toggle.disabled=false;}
 };
 refresh().catch(e=>{setStatus(e.message);toggle.disabled=false;});
})();

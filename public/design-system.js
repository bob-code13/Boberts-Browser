(()=>{"use strict";
const root=document.documentElement,media=matchMedia("(prefers-color-scheme: dark)");
function pref(){try{return localStorage.getItem("bb-theme")||"auto"}catch{return "auto"}}
function apply(){root.dataset.bbTheme=pref()==="auto"?(media.matches?"dark":"light"):pref()}
apply();media.addEventListener("change",apply);window.addEventListener("storage",apply);
// Active pages promptly respond to a revoked session or emergency shutdown.
if(!document.body.classList.contains("bb-login")&&location.pathname!=="/login"&&location.pathname!=="/maintenance-admin"){
 let checking=false;
 async function checkSession(){
  if(checking)return;checking=true;
  try{const res=await fetch("/api/session-status",{cache:"no-store"});
   if(res.status===503){location.replace("/");return;}
   if(res.status===401||res.status===403){location.replace("/login");return;}
  }catch{}finally{checking=false;}
 }
 checkSession();setInterval(checkSession,5000);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkSession();});
}
if(location.pathname==="/groups.html")return;
const tools=document.createElement("div");tools.className="bb-tools";
const panel=document.createElement("dialog");panel.className="bb-panel";
function button(label,fn){const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=fn;return b}
function show(kind){panel.replaceChildren();const title=document.createElement("h2");title.textContent=kind;panel.append(title);
if(kind==="Settings"){const label=document.createElement("label");label.textContent="Appearance ";const s=document.createElement("select");for(const [v,t] of [["auto","System"],["light","Light"],["dark","Dark"]]){const o=new Option(t,v);s.add(o)}s.value=pref();s.onchange=()=>{try{localStorage.setItem("bb-theme",s.value)}catch{}apply()};label.append(s);panel.append(label);const hint=document.createElement("p");hint.textContent="Shortcuts: Alt+Shift+A Apps, Alt+Shift+M Messages, Alt+Shift+C Calls.";panel.append(hint)}
else if(kind==="Notifications"){const data=window.bobertUnread;const p=document.createElement("p");p.textContent=data?data.total+" unread private messages":"Notifications are loading.";panel.append(p);for(const m of (data?.latest||[]).slice().reverse()){const a=document.createElement("a");a.href="/messages.html?peer="+encodeURIComponent(m.from);a.textContent="Message from "+m.name;panel.append(a)}}
else{for(const [name,url] of [["Browser","/"],["Apps","/apps.html"],["Messages","/messages.html"],["Calls","/calls.html"],["BobertGPT","/bobertgpt.html"]]){const a=document.createElement("a");a.href=url;a.textContent=name;panel.append(a)}}
panel.append(button("Close",()=>panel.close()));if(!panel.open)panel.showModal()}
const notify=button("Notifications",()=>show("Notifications")),settings=button("Settings",()=>location.href="/settings.html");const host=document.querySelector("#profile-menu");if(host){tools.classList.add("bb-profile-tools");tools.append(notify,settings);host.insertBefore(tools,host.querySelector('form[action="/logout"]'));document.body.append(panel);}else{panel.remove();}
function updateUnread(){const n=window.bobertUnread?.total||0;notify.textContent=n?"Notifications ("+n+")":"Notifications"}window.addEventListener("bobert-unread",updateUnread);updateUnread();
document.addEventListener("keydown",e=>{if(document.body.matches(".in-call,.direct,.finished,.call-only")||document.querySelector("#group-frame:not([hidden])")||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.target.closest("input,textarea,select,[contenteditable]"))return;const url={a:"/apps.html",m:"/messages.html",c:"/calls.html"}[e.key.toLowerCase()];if(url){e.preventDefault();location.href=url}});
})();

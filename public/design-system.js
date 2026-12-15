(()=>{"use strict";
const root=document.documentElement,media=matchMedia("(prefers-color-scheme: dark)");
function pref(){try{return localStorage.getItem("bb-theme")||"auto"}catch{return "auto"}}
function apply(){root.dataset.bbTheme=pref()==="auto"?(media.matches?"dark":"light"):pref()}
apply();
if(!document.body.classList.contains("bb-login")){
 const seasonalStyle=document.createElement("link");seasonalStyle.rel="stylesheet";seasonalStyle.href="/seasonal.css?v=2";document.head.append(seasonalStyle);
 import("/seasonal.js").then(({startSeasonal})=>startSeasonal()).catch(()=>{});
}
media.addEventListener("change",apply);window.addEventListener("storage",apply);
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
 // Reconcile existing opt-in subscriptions on account changes without requesting permission.
 if(navigator.serviceWorker&&location.pathname!=="/settings.html"){
  (async()=>{try{const device=localStorage.getItem("bb-push-device");if(!device)return;
   const scope=new URL("/push-notifications/",location.origin).href,reg=await navigator.serviceWorker.getRegistration(scope);
   if(reg?.scope!==scope)return;const sub=await reg.pushManager.getSubscription();if(!sub)return;
   const res=await fetch("/api/push/sync",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({device,endpoint:sub.endpoint})});
   if(res.ok&&!(await res.json()).enabled)await sub.unsubscribe();
  }catch{}})();
 }
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkSession();});
}
// Reports are explicitly submitted by the user. Never collect raw errors, URLs or chat contents.
if(!document.body.classList.contains("bb-login")){
 const contextByPage={"/":"Browser","/index.html":"Browser","/messages.html":"Messages","/community.html":"Community Bulletin Board","/bobertgpt.html":"BobertGPT","/calls.html":"Calls","/groups.html":"Group calls","/settings.html":"Settings","/apps.html":"Apps","/games.html":"Games","/admin":"Admin Dashboard"};
 const pageContext=contextByPage[location.pathname]||"Other";
 let reportDialog;
 function openReport(type="feedback",context=pageContext){
  if(reportDialog?.open)return;
  reportDialog?.remove();
  const d=document.createElement("dialog");reportDialog=d;d.className="bb-report-dialog";d.setAttribute("aria-labelledby","bb-report-title");
  const h=document.createElement("h2");h.id="bb-report-title";h.textContent=type==="error"?"Report Error":"User Feedback";
  const info=document.createElement("p");info.textContent=context+" · Sent privately to the administrator with your account name and submission time.";
  const form=document.createElement("form");
  const label=document.createElement("label");label.htmlFor="bb-report-description";label.textContent=type==="error"?"What happened? (optional)":"Your feedback";
  const area=document.createElement("textarea");area.id="bb-report-description";area.maxLength=2000;area.rows=5;area.required=type==="feedback";area.placeholder="Describe the issue or suggestion. Do not include passwords or private information.";
  const status=document.createElement("p");status.className="bb-report-status";status.setAttribute("role","status");
  const actions=document.createElement("div");actions.className="bb-report-actions";
  const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Cancel";cancel.onclick=()=>d.close();
  const send=document.createElement("button");send.type="submit";send.className="bb-report-send";send.textContent="Send report";
  actions.append(cancel,send);form.append(label,area,status,actions);d.append(h,info,form);document.body.append(d);
  d.addEventListener("close",()=>d.remove(),{once:true});
  form.onsubmit=async e=>{
   e.preventDefault();if(send.disabled)return;
   if(type==="feedback"&&!area.value.trim()){status.textContent="Please enter your feedback.";return;}
   send.disabled=true;status.textContent="Sending…";
   try{const res=await fetch("/api/feedback",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type,context,text:area.value})});
    const result=await res.json().catch(()=>({}));if(!res.ok||!result.ok)throw Error(result.error||"Report could not be sent. Try again.");
    status.textContent="Sent to the administrator. Thank you!";area.disabled=true;send.hidden=true;cancel.textContent="Done";
   }catch(err){status.textContent=err.message||"Report could not be sent.";send.disabled=false;}
  };
  d.showModal();area.focus();
 }
 const buttons=new WeakMap();
 function showError(anchor,context=pageContext){
  if(!anchor||!anchor.textContent.trim())return;
  let item=buttons.get(anchor);
  if(item){item.snapshot=anchor.textContent;return;}
  const b=document.createElement("button");b.type="button";b.className="bb-report-error";b.textContent="Report Error";b.onclick=()=>openReport("error",context);
  anchor.after(b);item={snapshot:anchor.textContent};buttons.set(anchor,item);
  const observer=new MutationObserver(()=>{if(anchor.textContent!==item.snapshot||!anchor.textContent){observer.disconnect();b.remove();buttons.delete(anchor);}});
  observer.observe(anchor,{childList:true,characterData:true,subtree:true});
 }
 window.bbReports={open:openReport,showError};
}
if(location.pathname==="/groups.html")return;
const tools=document.createElement("div");tools.className="bb-tools";
const panel=document.createElement("dialog");panel.className="bb-panel";
function button(label,fn){const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=fn;return b}
function show(kind){panel.replaceChildren();const title=document.createElement("h2");title.textContent=kind;panel.append(title);
if(kind==="Settings"){const label=document.createElement("label");label.textContent="Appearance ";const s=document.createElement("select");for(const [v,t] of [["auto","System"],["light","Light"],["dark","Dark"]]){const o=new Option(t,v);s.add(o)}s.value=pref();s.onchange=()=>{try{localStorage.setItem("bb-theme",s.value)}catch{}apply()};label.append(s);panel.append(label);const hint=document.createElement("p");hint.textContent="Shortcuts: Alt+Shift+A Apps, Alt+Shift+M Messages, Alt+Shift+C Calls.";panel.append(hint)}
else if(kind==="Notifications"){const manage=document.createElement("a");manage.href="/settings.html#notification-settings";manage.textContent="Desktop notification settings";panel.append(manage);const data=window.bobertUnread;const p=document.createElement("p");p.textContent=data?data.total+" unread private messages":"Notifications are loading.";panel.append(p);for(const m of (data?.latest||[]).slice().reverse()){const a=document.createElement("a");a.href="/messages.html?peer="+encodeURIComponent(m.from);a.textContent="Message from "+m.name;panel.append(a)}}
else{for(const [name,url] of [["Browser","/"],["Apps","/apps.html"],["Messages","/messages.html"],["Calls","/calls.html"],["BobertGPT","/bobertgpt.html"]]){const a=document.createElement("a");a.href=url;a.textContent=name;panel.append(a)}}
panel.append(button("Close",()=>panel.close()));if(!panel.open)panel.showModal()}
const notify=button("Notifications",()=>show("Notifications")),settings=button("Settings",()=>location.href="/settings.html");const host=document.querySelector("#profile-menu");if(host){try{const device=localStorage.getItem("bb-push-device");if(device){const logoutForm=host.querySelector('form[action="/logout"]');if(logoutForm){const input=document.createElement("input");input.type="hidden";input.name="pushDevice";input.value=device;logoutForm.append(input);}}}catch{}tools.classList.add("bb-profile-tools");tools.append(notify,settings,button("User Feedback",()=>window.bbReports?.open("feedback")));host.insertBefore(tools,host.querySelector('form[action="/logout"]'));document.body.append(panel);}else{panel.remove();}
function updateUnread(){const n=window.bobertUnread?.total||0;notify.textContent=n?"Notifications ("+n+")":"Notifications"}window.addEventListener("bobert-unread",updateUnread);updateUnread();
document.addEventListener("keydown",e=>{if(document.body.matches(".in-call,.direct,.finished,.call-only")||document.querySelector("#group-frame:not([hidden])")||!e.altKey||!e.shiftKey||e.ctrlKey||e.metaKey||e.target.closest("input,textarea,select,[contenteditable]"))return;const url={a:"/apps.html",m:"/messages.html",c:"/calls.html"}[e.key.toLowerCase()];if(url){e.preventDefault();location.href=url}});
})();

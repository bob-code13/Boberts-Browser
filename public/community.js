"use strict";
(() => {
const $=id=>document.getElementById(id);
let posts=[],admin=false,sending=false;
const status=message=>{$("board-status").textContent=message;};
const reportError=e=>status(e.message);
const attachment=createAttachment($("post-image"),$("post-preview"),$("post-form"),reportError,()=>{$("post-send").disabled=attachment.pending||sending;});
async function api(body){
  const r=await fetch("/api/community",body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{});
  if(r.status===401){location.replace("/login");throw Error("Session expired");}
  const data=await r.json();if(!r.ok)throw Error(data.error||"Request failed");return data;
}
function node(tag,value,cls){const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n;}
function button(label,fn){const b=node("button",label);b.type="button";b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){reportError(e);}finally{b.disabled=false;}};return b;}
async function action(body){await api(body);await load();}
function render(){
  const query=$("board-search").value.toLowerCase(),category=$("board-filter").value;
  const list=posts.filter(p=>(!category||p.category===category)&&[p.author,p.text,p.category].some(t=>t.toLowerCase().includes(query)));
  $("posts").replaceChildren();
  if(!list.length)$("posts").append(node("p","No posts found."));
  for(const p of list){
    const card=node("article",undefined,"board-card"),meta=node("div",undefined,"board-meta");
    meta.append(node("strong",p.author),node("span",(p.pinned?"Pinned · ":"")+p.category+" · "+new Date(p.at).toLocaleString()));
    card.append(meta,node("p",p.text,"board-text"));
    if(p.image){const img=node("img",undefined,"shared-image");img.src="/api/attachment/"+encodeURIComponent(p.id);img.alt="Post attachment";img.loading="lazy";card.append(img);}
    const actions=node("div",undefined,"board-actions");
    for(const r of p.reactions){const b=button(r.emoji+" "+r.count,()=>action({action:"react",id:p.id,emoji:r.emoji}));b.setAttribute("aria-pressed",String(r.own));actions.append(b);}
    if(!p.reported)actions.append(button("Report",async()=>{if(confirm("Report this post to the administrator?"))await action({action:"report",id:p.id});}));
    if(p.canDelete)actions.append(button("Delete",async()=>{if(confirm("Delete this post?"))await action({action:"delete",id:p.id});}));
    if(admin){actions.append(button(p.pinned?"Unpin":"Pin",()=>action({action:"pin",id:p.id})));if(p.reports)actions.append(button("Clear reports ("+p.reports+")",()=>action({action:"clear-reports",id:p.id})));}
    card.append(actions);
    const comments=node("div",undefined,"board-comments");
    for(const c of p.comments){const row=node("div",undefined,"board-comment");row.append(node("strong",c.author),node("p",c.text,"board-text"),node("small",new Date(c.at).toLocaleString()));if(c.canDelete)row.append(button("Delete comment",()=>action({action:"delete-comment",id:p.id,commentId:c.id})));comments.append(row);}
    const form=node("form",undefined,"board-actions"),input=node("input");input.placeholder="Write a comment";input.setAttribute("aria-label","Comment");input.maxLength=1000;input.required=true;const submit=node("button","Comment");submit.type="submit";form.append(input,submit);
    form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{await action({action:"comment",id:p.id,text:input.value});}catch(err){reportError(err);}finally{submit.disabled=false;}};
    card.append(comments,form);$("posts").append(card);
  }
}
async function load(){const data=await api();posts=data.posts;admin=data.admin;render();}
$("post-form").onsubmit=async e=>{e.preventDefault();if(sending||attachment.pending)return;const text=$("post-text").value.trim();if(!text&&!attachment.value){status("Write a post or attach an image.");return;}sending=true;$("post-send").disabled=true;$("post-image").disabled=true;try{status(attachment.value?"Checking image…":"Posting…");await api({text,category:$("category").value,image:attachment.value});$("post-text").value="";attachment.clear();status("Posted.");await load();}catch(err){reportError(err);}finally{sending=false;$("post-send").disabled=attachment.pending;$("post-image").disabled=false;}};
$("board-search").oninput=render;$("board-filter").onchange=render;$("board-refresh").onclick=()=>load().catch(reportError);load().catch(reportError);setInterval(()=>fetch("/api/heartbeat",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}).catch(()=>{}),30000);
})();

"use strict";
(() => {
const $=id=>document.getElementById(id);
let posts=[],admin=false,sending=false;
const status=message=>{$("board-status").textContent=message;};
const reportError=e=>{status(e.message);window.bbReports?.showError($("board-status"),"Community Bulletin Board");};
const postStatus=message=>{$("post-status").textContent=message;};
const dialog=$("post-dialog");
$("add-post").onclick=()=>{postStatus("");dialog.showModal();$("post-text").focus();};
$("post-cancel").onclick=()=>{if(!sending)dialog.close();};
dialog.addEventListener("cancel",e=>{if(sending)e.preventDefault();});
dialog.addEventListener("close",()=>{$("add-post").focus();});
const attachment=createAttachment($("post-image"),$("post-preview"),$("post-form"),e=>{postStatus(e.message);window.bbReports?.showError($("post-status"),"Community Bulletin Board");},()=>{$("post-send").disabled=attachment.pending||sending;});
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
  if(!list.length){const empty=node("div",undefined,"board-empty");empty.append(node("span","▤","board-empty-icon"),node("h3",posts.length?"No matching posts":"Nothing posted yet"),node("p",posts.length?"Try a different search or category.":"Start the conversation by sharing an update."));$("posts").append(empty);}
  for(const p of list){
    const card=node("article",undefined,"board-card"),meta=node("div",undefined,"board-meta");
    const avatar=node("span",p.author.trim().split(/\s+/).slice(0,2).map(x=>x[0]?.toUpperCase()).join(""),"board-avatar");
    const author=node("div",undefined,"board-author");author.append(node("strong",p.author),node("span",new Date(p.at).toLocaleString()));
    meta.append(avatar,author,node("span",(p.pinned?"Pinned · ":"")+p.category,"board-category"));
    card.append(meta);if(p.text)card.append(node("p",p.text,"board-text"));
    if(p.image){const img=node("img",undefined,"shared-image");img.src="/api/attachment/"+encodeURIComponent(p.id);img.alt="Post attachment";img.loading="lazy";card.append(img);}
    const actions=node("div",undefined,"board-actions");
    if(!p.reported)actions.append(button("Report",async()=>{if(confirm("Report this post to the administrator?"))await action({action:"report",id:p.id});}));
    if(p.canDelete)actions.append(button("Delete",async()=>{if(confirm("Delete this post?"))await action({action:"delete",id:p.id});}));
    if(admin){actions.append(button(p.pinned?"Unpin":"Pin",()=>action({action:"pin",id:p.id})));if(p.reports)actions.append(button("Clear reports ("+p.reports+")",()=>action({action:"clear-reports",id:p.id})));}
    if(actions.children.length){const menu=node("details",undefined,"post-menu");const summary=node("summary","⋯");summary.setAttribute("aria-label","Post actions");menu.append(summary,actions);meta.append(menu);}
    const comments=node("div",undefined,"board-comments");
    for(const c of p.comments){const row=node("div",undefined,"board-comment");row.append(node("strong",c.author),node("p",c.text,"board-text"),node("small",new Date(c.at).toLocaleString()));if(c.canDelete)row.append(button("Delete comment",()=>action({action:"delete-comment",id:p.id,commentId:c.id})));comments.append(row);}
    const form=node("form",undefined,"board-actions"),input=node("input");input.placeholder="Write a comment";input.setAttribute("aria-label","Comment");input.maxLength=1000;input.required=true;const submit=node("button","Comment");submit.type="submit";form.append(input,submit);
    form.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{await action({action:"comment",id:p.id,text:input.value});}catch(err){reportError(err);}finally{submit.disabled=false;}};
    const discussion=node("details",undefined,"board-discussion");
    discussion.append(node("summary",p.comments.length?(p.comments.length+" comment"+(p.comments.length===1?"":"s")):"Comment"),comments,form);
    card.append(discussion);$("posts").append(card);
  }
}
async function load(){const data=await api();posts=data.posts;admin=data.admin;render();}
$("post-form").onsubmit=async e=>{e.preventDefault();if(sending||attachment.pending)return;const text=$("post-text").value.trim();if(!text&&!attachment.value){postStatus("Write a post or attach an image.");return;}sending=true;$("post-send").disabled=true;$("post-image").disabled=true;$("post-cancel").disabled=true;try{postStatus(attachment.value?"Checking image…":"Posting…");await api({text,category:$("category").value,image:attachment.value});$("post-text").value="";attachment.clear();postStatus("");dialog.close();status("Posted.");await load().catch(reportError);}catch(err){postStatus(err.message);window.bbReports?.showError($("post-status"),"Community Bulletin Board");}finally{sending=false;$("post-send").disabled=attachment.pending;$("post-image").disabled=false;$("post-cancel").disabled=false;}};
$("board-search").oninput=render;$("board-filter").onchange=()=>{for(const b of document.querySelectorAll("[data-category]"))b.setAttribute("aria-pressed",String(b.dataset.category===$("board-filter").value));render();};
for(const b of document.querySelectorAll("[data-category]"))b.onclick=()=>{$("board-filter").value=b.dataset.category;$("board-filter").onchange();};$("board-refresh").onclick=()=>load().catch(reportError);load().catch(reportError);setInterval(()=>fetch("/api/heartbeat",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}).catch(()=>{}),30000);
})();




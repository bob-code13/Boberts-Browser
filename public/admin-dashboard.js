(()=>{
"use strict";
const nav=document.querySelector(".admin-nav");
if(!nav)return;
const panels=[...document.querySelectorAll("[data-admin-panel]")];
const links=[...nav.querySelectorAll("a[href^='#']")];
function selectPanel(){
 const hash=location.hash.slice(1);
 const fallback=nav.dataset.defaultPanel||"overview";
 const id=panels.some(panel=>panel.id===hash)?hash:panels.some(panel=>panel.id===fallback)?fallback:"overview";
 for(const panel of panels)panel.hidden=panel.id!==id;
 for(const link of links){
  if(link.getAttribute("href")==="#"+id)link.setAttribute("aria-current","page");
  else link.removeAttribute("aria-current");
 }
}
nav.classList.add("admin-nav-ready");
selectPanel();
window.addEventListener("hashchange",()=>{selectPanel();window.scrollTo(0,0);});
// Preserve native hash navigation and browser back/forward. A repeated click
// on the current section returns to its top without disturbing other controls.
for(const link of links)link.addEventListener("click",()=>{if(link.getAttribute("href")===location.hash)window.scrollTo(0,0);});
const filter=document.getElementById("feedback-filter");
if(filter){
 const reports=[...document.querySelectorAll("[data-feedback-state]")];
 const empty=document.getElementById("feedback-empty");
 function applyFilter(){
  let count=0;
  for(const report of reports){report.hidden=filter.value!=="all"&&report.dataset.feedbackState!==filter.value;if(!report.hidden)count++;}
  empty.hidden=count>0;
 }
 filter.value=reports.some(r=>r.dataset.feedbackState==="open")?"open":"all";
 filter.addEventListener("change",applyFilter);applyFilter();
}
})();

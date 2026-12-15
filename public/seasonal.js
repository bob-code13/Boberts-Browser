// Local calendar dates deliberately use the user's device timezone.
export function easterDate(year) {
  const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4;
  const f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30;
  const i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
  const n=h+l-7*m+114;
  return new Date(year,Math.floor(n/31)-1,n%31+1);
}
export function seasonFor(date=new Date()) {
  const y=date.getFullYear(), m=date.getMonth()+1, d=date.getDate();
  if(m===12&&d<=25)return "christmas";
  if(m===12||m===1&&d<=5)return "new-year";
  if(m===2&&d>=7&&d<=14)return "valentine";
  const easter=easterDate(y),start=new Date(y,easter.getMonth(),easter.getDate()-7),end=new Date(y,easter.getMonth(),easter.getDate()+2);
  if(date>=start&&date<end)return "easter";
  if(m===7&&d<=4)return "independence";
  if(m===10)return "halloween";
  if(m===11){
    const first=new Date(y,10,1),thanksgiving=1+(4-first.getDay()+7)%7+21;
    if(d>=thanksgiving-7&&d<=thanksgiving)return "thanksgiving";
    return "autumn";
  }
  return "";
}
export const SEASON_KEY="bb-seasonal-decorations";
const PREVIEW_KEY="bb-seasonal-preview";
export const SEASONS=["christmas","new-year","valentine","easter","independence","halloween","thanksgiving","autumn"];
export function resolveSeason(enabled,preview,date=new Date()){
  if(!enabled)return "";
  return SEASONS.includes(preview)?preview:seasonFor(date);
}
function decorateHome(){
  if(!document.body.classList.contains("bb-browser"))return;
  document.querySelectorAll(".homepage,.tab-home").forEach(home=>{
    if(home.querySelector(":scope > .seasonal-scene"))return;
    const scene=document.createElement("div");
    scene.className="seasonal-scene";scene.setAttribute("aria-hidden","true");
    for(let i=0;i<6;i++){
      const item=document.createElement("i");item.className="seasonal-object";scene.append(item);
    }
    home.prepend(scene);
  });
}
export function startSeasonal(){
  const root=document.documentElement, toggle=document.getElementById("seasonal-theme"),preview=document.getElementById("seasonal-preview");
  let enabled=true;
  function read(){try{return localStorage.getItem(SEASON_KEY)!=="off"}catch{return enabled}}
  function apply(){
    enabled=read();
    if(toggle)toggle.checked=enabled;
    let selection="auto";
    try{const value=sessionStorage.getItem(PREVIEW_KEY);if(SEASONS.includes(value))selection=value}catch{}
    if(preview){preview.value=selection;preview.disabled=!enabled}
    const season=resolveSeason(enabled,selection);
    if(season)decorateHome();
    if(season)root.dataset.bbSeason=season;
    else delete root.dataset.bbSeason;
  }
  if(toggle)toggle.addEventListener("change",()=>{
    enabled=toggle.checked;
    try{localStorage.setItem(SEASON_KEY,enabled?"on":"off")}catch{}
    apply();
  });
  if(preview)preview.addEventListener("change",()=>{
    try{if(SEASONS.includes(preview.value))sessionStorage.setItem(PREVIEW_KEY,preview.value);else sessionStorage.removeItem(PREVIEW_KEY)}catch{}
    apply();
  });
  if(document.body.classList.contains("bb-browser")){
    const frames=document.getElementById("tab-frames");
    if(frames)new MutationObserver(()=>{if(root.dataset.bbSeason)decorateHome()}).observe(frames,{childList:true,subtree:true});
  }
  apply();
  window.addEventListener("storage",apply);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)apply()});
  setInterval(apply,60000);
}

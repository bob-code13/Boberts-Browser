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
export function startSeasonal(){
  const root=document.documentElement, toggle=document.getElementById("seasonal-theme");
  let enabled=true;
  function read(){try{return localStorage.getItem(SEASON_KEY)!=="off"}catch{return enabled}}
  function apply(){
    enabled=read();
    if(toggle)toggle.checked=enabled;
    const season=enabled?seasonFor():"";
    if(season)root.dataset.bbSeason=season;
    else delete root.dataset.bbSeason;
  }
  if(toggle)toggle.addEventListener("change",()=>{
    enabled=toggle.checked;
    try{localStorage.setItem(SEASON_KEY,enabled?"on":"off")}catch{}
    apply();
  });
  apply();
  window.addEventListener("storage",apply);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)apply()});
  setInterval(apply,60000);
}

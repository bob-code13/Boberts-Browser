import {games,filterGames,checkCatalogGame} from "./games-catalog.js?v=7";
import {launchProxiedGame,disposeGameFrame} from "./game-proxy.js?v=3";
const $=id=>document.getElementById(id);
const library=$("game-library"),player=$("game-player"),grid=$("game-grid"),filters=$("game-filters"),search=$("game-search"),status=$("game-status"),frameHost=$("game-frame");
let gameFrame=null,active=null,category="All",favorites=[],recent=[],storageKey="",launching=false,fortniteSetupDone=false;
const categories=["All","Racing","Arcade","Puzzle","Cards","Favorites","Recent","Cloud Gaming"];
const pageSize=36;let limit=pageSize;
function save(){try{if(storageKey)localStorage.setItem(storageKey,JSON.stringify({favorites,recent,fortniteSetupDone}))}catch{}}
async function load(){
  try{
    const res=await fetch("/api/me",{cache:"no-store"});if(!res.ok)return;
    const account=await res.json();if(!account.email)return;
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(account.email.toLowerCase()));
    storageKey="bb-games-"+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
    const data=JSON.parse(localStorage.getItem(storageKey)||"{}");
    const valid=list=>Array.isArray(list)?[...new Set(list.filter(id=>games.some(g=>g.id===id)))]:[];
    favorites=valid(data.favorites);recent=valid(data.recent).slice(0,20);
    fortniteSetupDone=data.fortniteSetupDone===true;
  }catch{}
}
function updateRecent(game){recent=[game.id,...recent.filter(id=>id!==game.id)].slice(0,20);save()}
function showStatus(message){status.textContent=message;status.hidden=!message}
function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el}
function filterButton(name,current,onClick){
  const button=node("button","",name);button.type="button";
  button.setAttribute("aria-pressed",String(name===current));
  button.onclick=()=>onClick(name);return button;
}
function renderCard(game){
  const card=node("article","game-card"),open=node("button","game-open");
  open.type="button";open.onclick=()=>game.embed?launch(game):showCloudSetup(game);
  open.setAttribute("aria-label",game.title+(game.embed?", play here":", cloud gaming setup"));
  const cover=node("span","game-cover");cover.style.setProperty("--cover",game.cover);
  const glyph=node("span","game-glyph game-art-fallback",game.title);glyph.setAttribute("aria-hidden","true");cover.append(glyph);
  if(game.thumbnail){const img=node("img","game-thumbnail");img.alt="";img.loading="lazy";img.decoding="async";img.referrerPolicy="no-referrer";img.onload=()=>{img.classList.add("loaded");glyph.hidden=true};img.onerror=()=>img.remove();img.src=game.thumbnail;cover.append(img)}
  const play=node("span","game-play",game.embed?"▶":"›");play.setAttribute("aria-hidden","true");cover.append(play);
  const copy=node("span","game-copy");
  copy.append(node("span","game-name",game.title),node("span","game-meta",game.category+" · "+(game.embed?"Play here":(fortniteSetupDone?"GeForce NOW · Setup saved":"GeForce NOW · Setup"))));
  open.append(cover,copy);
  const favorite=node("button","game-favorite",favorites.includes(game.id)?"★":"☆");
  favorite.type="button";favorite.dataset.favorite=game.id;
  favorite.setAttribute("aria-label","Favorite "+game.title);favorite.setAttribute("aria-pressed",String(favorites.includes(game.id)));
  favorite.onclick=()=>{
    favorites=favorites.includes(game.id)?favorites.filter(id=>id!==game.id):[...favorites,game.id];save();
    if(category==="Favorites"){refresh();search.focus();return}
    // Update duplicate featured cards without losing keyboard focus.
    document.querySelectorAll("[data-favorite]").forEach(button=>{
      if(button.dataset.favorite===game.id){const selected=favorites.includes(game.id);button.textContent=selected?"★":"☆";button.setAttribute("aria-pressed",String(selected))}
    });
  };
  card.append(open,favorite);return card;
}
function refresh(){
  const activeFilter=document.activeElement;
  const focusGroup=activeFilter?.parentElement?.id;
  const focusText=activeFilter?.textContent;
  filters.replaceChildren(...categories.map(name=>filterButton(name,category,value=>{category=value;limit=pageSize;refresh()})));
  const featured=$("game-featured");
  featured.hidden=Boolean(search.value.trim()||category!=="All");
  if(!featured.hidden){
    $("featured-grid").replaceChildren(...["Moto X3M","Moto X3M Pool Party","Snake"].map(title=>games.find(g=>g.title===title&&g.embed)).filter(Boolean).map(renderCard));
  }
  const visible=filterGames(search.value,category,favorites,recent);
  $("library-heading").textContent=category==="All"?"All games":category;
  $("game-count").textContent=visible.length+" "+(visible.length===1?"game":"games");
  $("game-more").hidden=visible.length<=limit;
  grid.replaceChildren(...visible.slice(0,limit).map(renderCard));
  $("game-empty").hidden=visible.length>0;
  if(focusGroup==="game-filters"){
    Array.from($(focusGroup).children).find(button=>button.textContent===focusText)?.focus();
  }
}
function renderFortniteSetup(){
  $("fortnite-guide").hidden=fortniteSetupDone;
  $("fortnite-saved").hidden=!fortniteSetupDone;
}
async function showCloudSetup(game){
  if(launching||!game.cloud)return;
  launching=true;showStatus("Checking availability…");
  try{
    await checkCatalogGame(game,true);
    active=game;
    $("game-title").textContent=game.title;
    $("game-credit").textContent=game.provider;
    frameHost.hidden=true;disposeGameFrame(gameFrame);gameFrame=null;frameHost.replaceChildren();
    $("game-fullscreen").hidden=true;$("game-reload").hidden=true;
    $("fortnite-setup").hidden=false;renderFortniteSetup();
    $("player-status").textContent="In-app GeForce NOW streaming is not yet supported. Your setup can be completed on NVIDIA’s official site using an authorized personal device.";
    library.hidden=true;player.hidden=false;showStatus("");$("game-back").focus();
  }catch(err){showStatus(err.message||"The setup guide could not be opened.")}
  finally{launching=false}
}
$("fortnite-setup-complete").onclick=()=>{
  fortniteSetupDone=true;save();renderFortniteSetup();$("fortnite-show-guide").focus();
};
$("fortnite-show-guide").onclick=()=>{
  $("fortnite-guide").hidden=false;$("fortnite-setup-complete").focus();
};
async function launch(game){
  if(launching)return;launching=true;showStatus("");
  const notice=player.hidden?status:$("player-status");notice.hidden=false;notice.textContent="Checking availability…";
  try{
    const nextFrame=await launchProxiedGame(game,frameHost);
    disposeGameFrame(gameFrame);gameFrame=nextFrame;
    updateRecent(game);
    active=game;
    $("fortnite-setup").hidden=true;
    frameHost.hidden=false;$("game-fullscreen").hidden=false;$("game-reload").hidden=false;
    $("game-title").textContent=game.title;
    $("game-credit").textContent=(game.creator?game.creator+" · ":"")+game.provider;
    $("player-status").textContent="Playing inside Bobert’s Browser. If the game gets stuck, use Reload. Some publishers show an ad before the game.";
    library.hidden=true;player.hidden=false;
    $("game-back").focus();
  }catch(err){notice.textContent=err.message||"The game couldn't be opened."}
  finally{launching=false}
}
$("game-back").onclick=()=>{if(launching)return;disposeGameFrame(gameFrame);gameFrame=null;frameHost.replaceChildren();active=null;$("fortnite-setup").hidden=true;player.hidden=true;library.hidden=false;showStatus("");refresh();search.focus()};
$("game-reload").onclick=()=>{if(active&&active.embed)launch(active)};
$("game-fullscreen").onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await frameHost.requestFullscreen();}
  catch{$("player-status").textContent="Fullscreen is not available in this browser."}
};
document.addEventListener("fullscreenchange",()=>{$("game-fullscreen").textContent=document.fullscreenElement?"Exit fullscreen":"Fullscreen"});
search.addEventListener("input",()=>{limit=pageSize;refresh()});
$("game-more").onclick=()=>{limit+=pageSize;refresh()};
await load();refresh();


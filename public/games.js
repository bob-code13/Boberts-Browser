import {games,filterGames,checkCatalogGame} from "./games-catalog.js";
const $=id=>document.getElementById(id);
const library=$("game-library"),player=$("game-player"),grid=$("game-grid"),filters=$("game-filters"),search=$("game-search"),status=$("game-status"),frameHost=$("game-frame");
let active=null,category="All",favorites=[],recent=[],storageKey="",launching=false;
const categories=["All","Featured","Racing","Platformers","Multiplayer","Sports","Action","Strategy","Arcade","Puzzle","Board","Cards","Favorites","Recent"];
const pageSize=36;let limit=pageSize;
function save(){try{if(storageKey)localStorage.setItem(storageKey,JSON.stringify({favorites,recent}))}catch{}}
async function load(){
  try{
    const res=await fetch("/api/me",{cache:"no-store"});if(!res.ok)return;
    const account=await res.json();if(!account.email)return;
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(account.email.toLowerCase()));
    storageKey="bb-games-"+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
    const data=JSON.parse(localStorage.getItem(storageKey)||"{}");
    const valid=list=>Array.isArray(list)?[...new Set(list.filter(id=>games.some(g=>g.id===id)))]:[];
    favorites=valid(data.favorites);recent=valid(data.recent).slice(0,20);
  }catch{}
}
function updateRecent(game){recent=[game.id,...recent.filter(id=>id!==game.id)].slice(0,20);save()}
function showStatus(message){status.textContent=message;status.hidden=!message}
function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el}
function refresh(){
  filters.replaceChildren(...categories.map(name=>{
    const button=node("button","",name);button.type="button";button.setAttribute("aria-pressed",String(name===category));
    button.onclick=()=>{category=name;limit=pageSize;refresh()};return button;
  }));
  const visible=filterGames(search.value,category,favorites,recent);
  $("game-count").textContent=visible.length+" "+(visible.length===1?"game":"games");
  $("game-more").hidden=visible.length<=limit;
  grid.replaceChildren(...visible.slice(0,limit).map(game=>{
    const card=node("article","game-card"),open=node("button","game-open");
    open.type="button";open.onclick=()=>launch(game);open.setAttribute("aria-label",game.title+(game.embed?", play here":", open publisher site"));
    const cover=node("span","game-cover");cover.style.setProperty("--cover",game.cover);
    const glyph=node("span","game-glyph",game.glyph);glyph.setAttribute("aria-hidden","true");cover.append(glyph);
    if(game.thumbnail){const img=node("img","game-thumbnail");img.alt="";img.loading="lazy";img.decoding="async";img.referrerPolicy="no-referrer";img.crossOrigin="anonymous";img.onload=()=>{img.classList.add("loaded");glyph.hidden=true};img.onerror=()=>img.remove();img.src=game.thumbnail;cover.append(img)}
    const copy=node("span","game-copy");copy.append(node("span","game-name",game.title),node("span","game-meta",game.category+" · "+(game.embed?"Play here":"Publisher site ↗")));
    open.append(cover,copy);
    const favorite=node("button","game-favorite",favorites.includes(game.id)?"★":"☆");
    favorite.type="button";favorite.setAttribute("aria-label","Favorite "+game.title);favorite.setAttribute("aria-pressed",String(favorites.includes(game.id)));
    favorite.onclick=()=>{favorites=favorites.includes(game.id)?favorites.filter(id=>id!==game.id):[...favorites,game.id];save();refresh();};
    card.append(open,favorite);return card;
  }));
  $("game-empty").hidden=visible.length>0;
}
async function launch(game,external=false){
  if(launching)return;launching=true;showStatus("");
  const playing=Boolean(game.embed&&!external);
  const notice=player.hidden?status:$("player-status");notice.hidden=false;notice.textContent="Checking availability…";
  try{
    const url=await checkCatalogGame(game,external);
    updateRecent(game);
    if(!playing){location.assign(url);return}
    active=game;
    const iframe=node("iframe");iframe.title=game.title+" by "+game.provider;
    // Credentialless frame allows the authorized cross-origin embed without weakening
    // the browser's global cross-origin isolation. No top navigation or popups.
    iframe.setAttribute("credentialless","");
    iframe.setAttribute("sandbox","allow-scripts allow-same-origin allow-forms");
    iframe.setAttribute("allow","fullscreen; autoplay");iframe.allowFullscreen=true;
    iframe.referrerPolicy="no-referrer";iframe.src=url;
    frameHost.replaceChildren(iframe);
    $("game-title").textContent=game.title;
    $("game-credit").textContent=(game.creator?game.creator+" · ":"")+game.provider;
    $("player-status").textContent="If the game does not load, open the publisher site.";
    library.hidden=true;player.hidden=false;
    $("game-back").focus();
  }catch(err){notice.textContent=err.message||"The game couldn't be opened."}
  finally{launching=false}
}
$("game-back").onclick=()=>{frameHost.replaceChildren();active=null;player.hidden=true;library.hidden=false;showStatus("");refresh();search.focus()};
$("game-website").onclick=()=>{if(active)launch(active,true)};
$("game-fullscreen").onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await frameHost.requestFullscreen();}
  catch{$("player-status").textContent="Fullscreen is not available in this browser."}
};
document.addEventListener("fullscreenchange",()=>{$("game-fullscreen").textContent=document.fullscreenElement?"Exit fullscreen":"Fullscreen"});
search.addEventListener("input",()=>{limit=pageSize;refresh()});
$("game-more").onclick=()=>{limit+=pageSize;refresh()};
await load();refresh();


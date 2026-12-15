import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {seasonFor,easterDate} from "../public/seasonal.js";
import {games,filterGames,checkGameURL,checkCatalogGame,openCloudGame} from "../public/games-catalog.js";
const date=(y,m,d)=>new Date(y,m-1,d,12);
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("seasonal calendar switches off outside holidays and handles moving dates",()=>{
 for(const [y,m,d,expected] of [
  [2026,12,1,"christmas"],[2026,12,25,"christmas"],[2026,12,26,"new-year"],
  [2027,1,5,"new-year"],[2027,1,6,""],[2027,2,7,"valentine"],[2027,2,15,""],
  [2027,3,21,"easter"],[2027,3,28,"easter"],[2027,3,29,"easter"],[2027,3,30,""],
  [2026,7,4,"independence"],[2026,7,5,""],[2026,10,31,"halloween"],
  [2026,11,1,"autumn"],[2026,11,19,"thanksgiving"],[2026,11,26,"thanksgiving"],[2026,11,27,"autumn"]
 ])assert.equal(seasonFor(date(y,m,d)),expected,`${y}-${m}-${d}`);
 assert.equal(easterDate(2026).getMonth(),3);assert.equal(easterDate(2026).getDate(),5);
});
test("curated in-app catalog includes only reviewed launchers and a real cover for each",()=>{
 const playable=games.filter(g=>g.embed);
 assert.deepEqual(playable.map(g=>g.title),["Moto X3M","Moto X3M Pool Party","Snake","Bubble Shooter","Brick Breaker","Block Puzzle","Minesweeper","Solitaire"]);
 assert.equal(new Set(games.map(g=>g.id)).size,games.length);
 assert.equal(games.length,9);
 for(const game of games){
   assert.equal(new URL(game.url).protocol,"https:");
   assert.equal(new URL(game.thumbnail).protocol,"https:");
   assert.ok(["tibogames.com","img.cdn.famobi.com","store-images.s-microsoft.com"].includes(new URL(game.thumbnail).hostname));
   if(game.embed)assert.ok(["tibogames.com","play.famobi.com"].includes(new URL(game.embed).hostname));
 }
 assert.deepEqual(filterGames().map(g=>g.id),playable.map(g=>g.id));
 assert.deepEqual(filterGames("Drive Mad"),[]);
 assert.deepEqual(filterGames("House of Hazards"),[]);
 assert.deepEqual(filterGames("snake").map(g=>g.id),["snake"]);
 assert.deepEqual(filterGames("","Racing").map(g=>g.id),["fm-moto-x3m","fm-moto-x3m-pool-party"]);
 assert.deepEqual(filterGames("","Favorites",["snake","fortnite"]).map(g=>g.id),["snake"]);
 assert.deepEqual(filterGames("","Recent",[],["fortnite","snake","removed"]).map(g=>g.id),["snake"]);
 assert.deepEqual(filterGames("","Cloud Gaming").map(g=>g.id),["fortnite"]);
});
test("launch fails closed when blocked, rewritten or unavailable",async()=>{
 const url=games[0].embed;
 const mock=(body,ok=true)=>async(path,opts)=>{
  assert.equal(path,"/api/site-check");assert.equal(opts.method,"POST");assert.deepEqual(JSON.parse(opts.body),{url});
  return {ok,json:async()=>body};
 };
 assert.equal(await checkGameURL(url,mock({blocked:false})),url);
 await assert.rejects(checkGameURL(url,mock({blocked:true,message:"Custom admin message"})),/Custom admin message/);
 await assert.rejects(checkGameURL(url,mock({blocked:false,url:"https://example.org"})),/verified/);
 await assert.rejects(checkGameURL(url,mock({},false)),/Safety check unavailable/);
 await assert.rejects(checkGameURL(url,mock({})),/verified/);
});
test("games document uses normal cross-origin frames, while other pages keep isolation",()=>{
 const html=read("public/games.html"),js=read("public/games.js"),server=read("src/index.js");
 assert.match(read("public/apps.html"),/href="\/games.html"/);
 assert.match(html,/frame-src https:\/\/tibogames\.com https:\/\/play\.famobi\.com https:\/\/games\.cdn\.famobi\.com"/);
 assert.doesNotMatch(html,/play\.fancade\.com|www\.miniplay\.com/);
 assert.match(js,/setAttribute\("sandbox","allow-scripts allow-same-origin allow-forms"\)/);
 assert.doesNotMatch(js,/setAttribute\("credentialless"/);
 assert.doesNotMatch(js,/img\.crossOrigin/);
 assert.doesNotMatch(js,/iframe\.addEventListener\("load"/);
 assert.match(js,/await checkCatalogGame/);
 assert.match(js,/requestFullscreen\(\)/);
 assert.match(js,/\$\("game-website"\)\.hidden=true/);
 assert.match(server,/req\.url\?\.split\("\?"\)\[0\] === "\/games\.html"/);
 assert.match(server,/gamesPage \? "unsafe-none" : "require-corp"/);
 assert.match(server,/Cross-Origin-Opener-Policy", "same-origin"/);
 assert.match(read("public/settings.html"),/id="seasonal-theme"/);
 assert.match(read("public/design-system.js"),/startSeasonal/);
});
test("game titles and documented redirect host are checked before launching",async()=>{
 const famobi=games.find(g=>g.title==="Moto X3M");
 const requests=[];
 const fetcher=async(path,opts)=>{requests.push(JSON.parse(opts.body));return {ok:true,json:async()=>({blocked:false})}};
 assert.equal(await checkCatalogGame(famobi,false,fetcher),famobi.embed);
 assert.deepEqual(requests,[{url:"https://games.cdn.famobi.com/",input:"Moto X3M"},{url:famobi.embed,input:"Moto X3M"}]);
 await assert.rejects(checkCatalogGame(famobi,false,async()=>({ok:true,json:async()=>({blocked:true,message:"Blocked"})})),/Blocked/);
});

test("Tibo launch checks both publisher and embed URL, including custom ban messages",async()=>{
 const game=games.find(g=>g.id==="snake"),requests=[];
 const check=async(path,opts)=>{requests.push(JSON.parse(opts.body));return {ok:true,json:async()=>({blocked:false})}};
 assert.equal(await checkCatalogGame(game,false,check),game.embed);
 assert.deepEqual(requests,[{url:game.url,input:game.title},{url:game.embed,input:game.title}]);
 await assert.rejects(checkCatalogGame(game,false,async(path,opts)=>({ok:true,json:async()=>({blocked:JSON.parse(opts.body).url===game.embed,message:"Blocked"})})),/Blocked/);
});
test("Fortnite is a cloud-only publisher launch, searchable and subject to the existing safety check",async()=>{
 const game=games.find(g=>g.id==="fortnite");
 assert.equal(game.provider,"Xbox Cloud Gaming");
 assert.equal(game.cloud,true);
 assert.equal(game.embed,undefined);
 assert.equal(game.url,"https://play.xbox.com/en-us/products/BT5P2X999VH2/fortnite");
 assert.deepEqual(filterGames("","Cloud Gaming"),[game]);
 assert.deepEqual(filterGames("fortnite","All",[],[],"In-app"),[]);
 assert.deepEqual(filterGames("fortnite","All",[],[],"Publisher sites"),[game]);
 const requests=[];
 const fetcher=async(path,opts)=>{assert.equal(path,"/api/site-check");requests.push(JSON.parse(opts.body));return {ok:true,json:async()=>({blocked:false})}};
 assert.equal(await checkCatalogGame(game,true,fetcher),game.url);
 assert.deepEqual(requests,[{url:game.url,input:"Fortnite"}]);
 await assert.rejects(checkCatalogGame(game,true,async()=>({ok:true,json:async()=>({blocked:true,message:"Blocked"})})),/Blocked/);
 assert.match(read("public/games.js"),/"Cloud Gaming"/);
 assert.match(read("public/games.js"),/Play on Xbox/);
});

test("cloud launch reserves a separate tab before verification and closes it on denial",async()=>{
 const game=games.find(g=>g.id==="fortnite"),events=[];
 const popup={opener:{},document:{body:{}},closed:false,location:{replace(url){events.push(["navigate",url])}},close(){this.closed=true;events.push(["close"])}};
 const opener=(url,target)=>{events.push(["open",url,target]);return popup};
 const allow=async(path,opts)=>{events.push(["check",JSON.parse(opts.body)]);return {ok:true,json:async()=>({blocked:false})}};
 assert.equal(await openCloudGame(game,opener,allow),game.url);
 assert.equal(popup.opener,null);
 assert.deepEqual(events,[["open","about:blank","_blank"],["check",{url:game.url,input:"Fortnite"}],["navigate",game.url]]);
 events.length=0;
 const deny=async()=>({ok:true,json:async()=>({blocked:true,message:"Custom admin ban"})});
 await assert.rejects(openCloudGame(game,opener,deny),/Custom admin ban/);
 assert.equal(popup.closed,true);
 assert.deepEqual(events,[["open","about:blank","_blank"],["close"]]);
 await assert.rejects(openCloudGame(game,()=>null,allow),/Allow pop-ups/);
});

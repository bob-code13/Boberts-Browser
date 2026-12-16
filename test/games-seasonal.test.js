import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {games,filterGames,checkGameURL,checkCatalogGame} from "../public/games-catalog.js";
import {launchProxiedGame,disposeGameFrame} from "../public/game-proxy.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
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
test("games document uses the existing isolated browser player, not direct third-party frames",()=>{
 const html=read("public/games.html"),js=read("public/games.js"),proxy=read("public/game-proxy.js"),server=read("src/index.js");
 assert.match(read("public/apps.html"),/href="\/games.html"/);
 assert.ok(html.includes("frame-src 'self'"));
 assert.match(html,/register-sw\.js/);
 assert.match(html,/scramjet-plugins\.js/);
 assert.match(js,/await launchProxiedGame/);
 assert.doesNotMatch(js,/iframe\.src\s*=|location\.assign\(|window\.open\(|openCloudGame/);
 assert.match(proxy,/controller\.createFrame\(/);
 assert.match(proxy,/frame\.go\(url\)/);
 assert.match(proxy,/await checkCatalogGame/);
 assert.match(proxy,/await registerSW\(\)/);
 assert.match(js,/requestFullscreen\(\)/);
 assert.match(server,/Cross-Origin-Embedder-Policy", "require-corp"/);
 assert.doesNotMatch(server,/gamesPage|unsafe-none/);
 assert.match(server,/Cross-Origin-Opener-Policy", "same-origin"/);
 assert.doesNotMatch(read("public/settings.html"),/id="seasonal-theme"/);
 assert.doesNotMatch(read("public/design-system.js"),/startSeasonal/);
});
test("every in-app game uses a checked controller frame and releases it when closed",async()=>{
 for(const game of games.filter(g=>g.embed)){
  const events=[],frames=[];
  const element={setAttribute(name,value){events.push(["attribute",name,value])},remove(){events.push(["remove"])}};
  const controller={frames,createFrame(arg,opts){
   events.push(["create",opts.plugins]);
   const frame={controller,element,go(url){events.push(["go",url])}};
   frames.push(frame);return frame;
  }};
  const frame=await launchProxiedGame(game,{appendChild(el){assert.equal(el,element);events.push(["mount"])}},{
   getController:async()=>{events.push(["controller"]);return controller},
   getPlugins:()=>["plugin"],
   fetcher:async(path,opts)=>{events.push(["check",JSON.parse(opts.body)]);return {ok:true,json:async()=>({blocked:false})}}
  });
  assert.equal(events[0][0],"check");
  assert.ok(events.findIndex(e=>e[0]==="controller")>events.findLastIndex(e=>e[0]==="check"));
  assert.deepEqual(events.at(-1),["go",game.embed]);
  assert.equal(frames.length,1);disposeGameFrame(frame);assert.equal(frames.length,0);
 }
});
test("blocked games and controller failures never fall back to a direct launch",async()=>{
 const game=games[0],host={appendChild(){assert.fail("must not mount")}};
 await assert.rejects(launchProxiedGame(game,host,{getController:async()=>assert.fail("must not initialize"),fetcher:async()=>({ok:true,json:async()=>({blocked:true,message:"Blocked by admin"})})}),/Blocked by admin/);
 await assert.rejects(launchProxiedGame(game,host,{getController:async()=>{throw Error("Controller unavailable")},fetcher:async()=>({ok:true,json:async()=>({blocked:false})})}),/Controller unavailable/);
 await assert.rejects(launchProxiedGame(games.find(g=>g.cloud),host),/official player/);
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
test("GeForce NOW offers account setup without an unverified launch or direct iframe",async()=>{
 const game=games.find(g=>g.id==="fortnite");
 assert.equal(game.cloud,true);
 assert.equal(game.provider,"NVIDIA GeForce NOW");
 assert.equal(game.url,"https://play.geforcenow.com/");
 assert.equal(game.embed,undefined);
 assert.deepEqual(filterGames("","Cloud Gaming"),[game]);
 assert.deepEqual(filterGames("fortnite","All",[],[],"In-app"),[]);
 const js=read("public/games.js"),html=read("public/games.html"),catalog=read("public/games-catalog.js");
 assert.match(js,/showCloudSetup\(game\)/);
 assert.match(js,/await checkCatalogGame\(game,true\)/);
 assert.match(js,/fortniteSetupDone=data\.fortniteSetupDone===true/);
 assert.match(js,/JSON\.stringify\(\{favorites,recent,fortniteSetupDone\}\)/);
 assert.match(js,/fortniteSetupDone=true;save\(\);renderFortniteSetup\(\)/);
 assert.match(html,/id="fortnite-setup-complete"/);
 assert.match(html,/id="fortnite-show-guide"/);
 assert.match(html,/personal computer/);
 assert.match(html,/Settings, find Connections/);
 assert.match(html,/normally do not need to connect your Epic Games account again/);
 assert.match(js,/In-app GeForce NOW streaming is not yet supported/);
 assert.doesNotMatch(js,/window\.open|location\.assign|openCloudGame/);
 assert.doesNotMatch(catalog,/openCloudGame|popup\.location/);
 assert.doesNotMatch(html,/Play on Xbox|id="game-website"/);
});

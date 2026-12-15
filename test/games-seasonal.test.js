import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {seasonFor,easterDate} from "../public/seasonal.js";
import {games,filterGames,checkGameURL,checkCatalogGame} from "../public/games-catalog.js";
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
test("catalog has fixed HTTPS publisher destinations and distinct categories",()=>{
 assert.equal(new Set(games.map(g=>g.id)).size,games.length);
 for(const g of games){
  assert.equal(new URL(g.url).protocol,"https:");
  if(g.embed){const u=new URL(g.embed);
    assert.ok(["https://tibogames.com","https://play.fancade.com"].includes(u.origin));
    if(g.provider==="Tibo Games")assert.equal(u.pathname,"/embed/"+g.id+"/");
    if(g.provider==="Fancade"){assert.match(u.pathname,/^\/[A-F0-9]{16}$/);assert.ok(g.creator);}
    assert.equal(u.search,"");}
 }
 assert.ok(games.length>=100);
 assert.ok(games.filter(g=>g.embed).length>=100);
 assert.equal(games[0].title,"Drive Mad");
 assert.equal(games[0].embed,"https://play.fancade.com/5F084A0BCE06B710");
 assert.ok(games.some(g=>g.title==="Moto X3M"&&!g.embed));
 assert.ok(games.some(g=>g.title==="PolyTrack"&&!g.embed));
 for(const t of ["House of Hazards","Getaway Shootout","Rooftop Snipers","Monkey Mart"])assert.ok(games.some(g=>g.title===t&&!g.embed&&g.provider==="Poki"));
 assert.equal(games.filter(g=>g.embed).length,103);
 assert.ok(filterGames("","All",[],[],"In-app").every(g=>g.embed));
 assert.ok(filterGames("","All",[],[],"Publisher sites").every(g=>!g.embed));
 assert.deepEqual(filterGames("House of Hazards","Multiplayer",[],[],"Publisher sites").map(g=>g.id),["house-of-hazards"]);
 assert.ok(filterGames("","Featured").length<games.length);
 assert.ok(games.some(g=>g.title==="Tetris"&&!g.embed));
 assert.deepEqual(filterGames("  snake ").map(g=>g.id),["snake"]);
 assert.ok(filterGames("","Arcade").every(g=>g.category==="Arcade"));
 assert.deepEqual(filterGames("","Favorites",["snake"]).map(g=>g.id),["snake"]);
 assert.deepEqual(filterGames("","Recent",[],["chess","snake","unknown"]).map(g=>g.id),["chess","snake"]);
 assert.deepEqual(filterGames("qwerty"),[]);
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
test("games use existing session checks, restricted frames, and accessible controls",()=>{
 assert.match(read("public/apps.html"),/href="\/games.html"/);
 assert.match(read("public/games.html"),/design-system\.js/);
 assert.match(read("public/games.html"),/frame-src https:\/\/tibogames\.com/);
 assert.match(read("public/games.js"),/setAttribute\("sandbox","allow-scripts allow-same-origin allow-forms"\)/);
 assert.match(read("public/games.js"),/requestFullscreen\(\)/);
 assert.match(read("public/games.js"),/await checkCatalogGame/);
 assert.match(read("public/games.html"),/frame-src https:\/\/tibogames\.com https:\/\/play\.fancade\.com"/);
 assert.match(read("public/games.js"),/visible\.slice\(0,limit\)/);
 assert.match(read("public/settings.html"),/id="seasonal-theme"/);
 assert.match(read("public/design-system.js"),/startSeasonal/);
 assert.match(read("public/seasonal.js"),/delete root\.dataset\.bbSeason/);
});


test("game titles and documented redirect host are checked before launching",async()=>{
 const famobi=games.find(g=>g.title==="Moto X3M");
 const requests=[];
 const fetcher=async(path,opts)=>{requests.push(JSON.parse(opts.body));return {ok:true,json:async()=>({blocked:false})}};
 assert.equal(await checkCatalogGame(famobi,true,fetcher),famobi.url);
 assert.deepEqual(requests,[{url:"https://games.cdn.famobi.com/",input:"Moto X3M"},{url:famobi.url,input:"Moto X3M"}]);
 await assert.rejects(checkCatalogGame(famobi,true,async()=>({ok:true,json:async()=>({blocked:true,message:"Blocked"})})),/Blocked/);
});

test("embedded publisher games check both the publisher and embed and keep the original fallback",async()=>{
 const game=games.find(g=>g.id==="snake");
 const requests=[];
 const check=async(path,opts)=>{requests.push(JSON.parse(opts.body));return {ok:true,json:async()=>({blocked:false})}};
 assert.equal(await checkCatalogGame(game,false,check),game.embed);
 assert.deepEqual(requests,[{url:game.url,input:game.title},{url:game.embed,input:game.title}]);
 requests.length=0;
 assert.equal(await checkCatalogGame(game,true,check),game.url);
 assert.deepEqual(requests,[{url:game.url,input:game.title}]);
 await assert.rejects(checkCatalogGame(game,false,async(path,opts)=>({ok:true,json:async()=>({blocked:JSON.parse(opts.body).url===game.url,message:"Blocked"})})),/Blocked/);
 assert.doesNotMatch(read("public/games.html"),/www\.miniplay\.com|play\.famobi\.com/);
 assert.match(read("public/games.html"),/id="game-reload"/);
 assert.match(read("public/games.js"),/game.embed\?launch\(game\):showPublisher\(game\)/);
});

test("seasonal appearance changes only the homepage without logo overlays or page-wide borders",()=>{
 const css=read("public/seasonal.css");
 assert.match(css,/body\.bb-browser :is\(\.homepage,\.tab-home\)/);
 assert.doesNotMatch(css,/wordmark|::after|::before|box-shadow|clip-path|background-size|animation:/);
 assert.match(css,/data-bb-theme=dark/);
});
test("only the dedicated games document uses regular isolated-by-origin embeds",()=>{
 const source=read("src/index.js");
 assert.match(source,/req\.url\?\.split\("\?"\)\[0\] === "\/games\.html"/);
 assert.match(source,/gamesPage \? "unsafe-none" : "require-corp"/);
 assert.match(source,/Cross-Origin-Opener-Policy", "same-origin"/);
 const script=read("public/games.js");
 assert.doesNotMatch(script,/setAttribute\("credentialless"/);
 assert.doesNotMatch(script,/iframe\.addEventListener\("load"/);
 assert.match(script,/strict-origin-when-cross-origin/);
 assert.ok(read("public/games.html").indexOf('id="game-website"')<read("public/games.html").indexOf('id="game-frame"'));
});

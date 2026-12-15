import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {seasonFor,easterDate} from "../public/seasonal.js";
import {games,filterGames,checkGameURL} from "../public/games-catalog.js";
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
  if(g.embed){assert.equal(new URL(g.embed).origin,"https://tibogames.com");assert.equal(new URL(g.embed).pathname,"/embed/"+g.id+"/");}
 }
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
 assert.match(read("public/games.js"),/await checkGameURL/);
 assert.match(read("public/settings.html"),/id="seasonal-theme"/);
 assert.match(read("public/design-system.js"),/startSeasonal/);
 assert.match(read("public/seasonal.js"),/delete root\.dataset\.bbSeason/);
});

import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../public/sw.js",import.meta.url),"utf8");
const origin="https://browser.example";
function worker(decision){
 const records={checks:[],routes:0};
 const ctx=vm.createContext({
  URL,Response,importScripts(){},
  self:{location:{origin},addEventListener(){}},
  $scramjetController:{route:async()=>{records.routes++;return new Response("player")}},
  fetch:async(url,options)=>{records.checks.push([url.href,JSON.parse(options.body).url]);return {ok:true,json:async()=>decision}}
 });
 vm.runInContext(source,ctx);
 return {records,check:(prefix,target)=>ctx.checkedNavigation({request:{url:origin+prefix+encodeURIComponent(target),method:"GET",destination:"iframe"}})};
}
test("current Scramjet controller/frame URL is checked before routing an iframe",async()=>{
 const w=worker({blocked:true,message:"Blocked by admin"});
 const url="https://example.com/child";
 const response=await w.check("/~/sj/abc123/def456/",url);
 assert.equal(response.status,403);
 assert.match(await response.text(),/Blocked by admin/);
 assert.deepEqual(w.records.checks,[[origin+"/api/site-check",url]]);
 assert.equal(w.records.routes,0);
});
test("safe-search redirect retains controller and frame identity",async()=>{
 const prefix="/~/sj/abc123/def456/",target="https://example.com/?q=test",safe="https://example.com/?q=test&safe=1";
 const w=worker({blocked:false,url:safe});
 const response=await w.check(prefix,target);
 assert.equal(response.status,302);
 assert.equal(response.headers.get("location"),origin+prefix+encodeURIComponent(safe));
 assert.equal(w.records.routes,0);
});
test("approved, legacy, malformed, and incomplete decisions fail or route correctly",async()=>{
 const allow=worker({blocked:false});
 assert.equal((await allow.check("/~/sj/abc123/def456/","https://example.com/")).status,200);
 assert.equal((await allow.check("/scramjet/","https://example.com/")).status,200);
 assert.equal(allow.records.routes,2);
 const bad=worker({});
 assert.equal((await bad.check("/~/sj/abc123/def456/","https://example.com/")).status,403);
 assert.equal((await bad.check("/~/sj/abc123/","https://example.com/")).status,403);
 assert.equal(bad.records.routes,0);
});

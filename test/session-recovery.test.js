import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const source=readFileSync(new URL("../public/design-system.js",import.meta.url),"utf8");
async function run(response){
 const redirects=[];
 const listener=()=>{};
 runInNewContext(source,{
  document:{documentElement:{dataset:{}},body:{classList:{contains:()=>false}},addEventListener:listener},
  matchMedia:()=>({matches:false,addEventListener:listener}),
  localStorage:{getItem:()=>null},window:{addEventListener:listener},location:{pathname:"/groups.html",replace:path=>redirects.push(path)},
  navigator:{},fetch:async()=>response,setInterval:()=>{},AbortSignal
 });
 await new Promise(resolve=>setImmediate(resolve));
 return redirects;
}
test("session checks distinguish platform overload from explicit maintenance",async()=>{
 assert.deepEqual(await run(new Response("temporarily unavailable",{status:503})),[]);
 assert.deepEqual(await run(new Response(JSON.stringify({maintenance:true}),{status:503})),["/"]);
 assert.deepEqual(await run(new Response("expired",{status:401})),["/login"]);
 assert.deepEqual(await run(new Response("ok",{status:200})),[]);
});

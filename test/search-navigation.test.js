import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const source=readFileSync(new URL("../public/sw.js",import.meta.url),"utf8");
const origin="https://browser.invalid";
function harness(decision){
  let handler,calls=0,routes=0;
  const scope={
    importScripts(){}, URL, Response,
    self:{location:{origin},addEventListener(_,fn){handler=fn;}},
    $scramjetController:{shouldRoute:()=>true,route:()=>{routes++;return new Response("proxied");}},
    fetch:async(url,opts)=>{calls++;assert.equal(url.href,origin+"/api/site-check");assert.equal(opts.credentials,"same-origin");if(decision instanceof Error)throw decision;return new Response(JSON.stringify(decision),{headers:{"Content-Type":"application/json"}});}
  };
  runInNewContext(source,scope);
  return {async request(url,mode="navigate",destination="iframe"){let promise;handler({request:{url:origin+"/scramjet/"+encodeURIComponent(url),mode,destination,method:"GET"},respondWith(p){promise=p;}});return await promise;},get calls(){return calls;},get routes(){return routes;}};
}
test("proxy page navigation rejects unsafe search and safely escapes notice",async()=>{
  const h=harness({blocked:true,message:"No Beykert! <script>"});
  const response=await h.request("https://safe.duckduckgo.com/?q=porn");
  assert.equal(response.status,403);assert.match(await response.text(),/No Beykert! &lt;script&gt;/);
  assert.equal(h.calls,1);assert.equal(h.routes,0);
});
test("proxy navigation redirects to strict search and keeps safe pages working",async()=>{
  const safe="https://safe.duckduckgo.com/?q=biology&kp=1";
  const h=harness({blocked:false,url:safe});
  const response=await h.request("https://duckduckgo.com/?q=biology");
  assert.equal(response.status,302);assert.equal(response.headers.get("location"),origin+"/scramjet/"+encodeURIComponent(safe));
  assert.equal(h.routes,0);
  const allowed=harness({blocked:false});assert.equal(await (await allowed.request("https://example.org/")).text(),"proxied");
});
test("navigation fails closed while unrelated subresources go through existing router",async()=>{
  const h=harness(Error("unavailable"));
  assert.equal((await h.request("https://example.org/")).status,403);
  assert.equal(await (await h.request("https://example.org/asset.css","cors","style")).text(),"proxied");
  assert.equal(h.calls,1);assert.equal(h.routes,1);
});

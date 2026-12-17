import test from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {setTimeout as sleep} from "node:timers/promises";
import {createUsageWriter} from "../src/usage-writer.js";
import {createUpgradeHandler} from "../src/upgrade-handler.js";

test("usage writes coalesce and immediate durable writes cancel redundant saves",async()=>{
 let writes=0;
 const writer=createUsageWriter(()=>writes++,{delayMs:20});
 for(let i=0;i<10;i++)writer.schedule();
 assert.equal(writes,0);
 await sleep(50);assert.equal(writes,1);
 writer.schedule();writer.writeNow();
 await sleep(50);assert.equal(writes,2);
 writer.schedule();writer.flush();writer.flush();
 await sleep(50);assert.equal(writes,3);
});
test("failed deferred writes retry instead of throwing on the timer",async()=>{
 let writes=0,errors=0;
 const writer=createUsageWriter(()=>{if(++writes===1)throw Error("disk error");},{delayMs:10,onError:()=>errors++});
 writer.schedule();
 await sleep(50);assert.equal(errors,1);assert.equal(writes,2);
});
class Socket extends EventEmitter{destroy(){this.destroyed=true;}end(){this.ended=true;}}
test("upgrade authentication remains mandatory and connection failures stay isolated",()=>{
 let routed=0,tracked=0;
 const handler=createUpgradeHandler(req=>{tracked++;return req.auth;},()=>{routed++;throw Error("upgrade failed");});
 const unknown=new Socket();handler({url:"/other",auth:true},unknown);assert.ok(unknown.ended);assert.equal(tracked,0);
 const denied=new Socket();handler({url:"/wisp/"},denied);assert.ok(denied.ended);assert.equal(routed,0);
 const allowed=new Socket();handler({url:"/wisp/",auth:true},allowed);assert.equal(routed,1);assert.ok(allowed.destroyed);
 const ok=new Socket();createUpgradeHandler(()=>true,()=>{} )({url:"/wisp/"},ok);
 assert.equal(ok.destroyed,undefined);ok.emit("error",Error("socket reset"));assert.ok(ok.destroyed);
});

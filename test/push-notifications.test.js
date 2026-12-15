import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {createECDH,randomBytes} from "node:crypto";
import {validPushEndpoint,normalizeSubscription,installPushNotifications} from "../src/push-notifications.js";

function subscription(endpoint="https://fcm.googleapis.com/fcm/send/abc"){
 const ec=createECDH("prime256v1");ec.generateKeys();
 return {endpoint,keys:{p256dh:ec.getPublicKey().toString("base64url"),auth:randomBytes(16).toString("base64url")}};
}
test("web push restricts endpoints to HTTPS browser push services",()=>{
 assert.equal(validPushEndpoint("https://fcm.googleapis.com/fcm/send/a"),true);
 for(const url of ["http://fcm.googleapis.com/x","https://fcm.googleapis.com.evil.test/x","https://127.0.0.1/x","https://fcm.googleapis.com:8443/x","https://user@fcm.googleapis.com/x","https://169.254.169.254/x","https://notify.windows.com.evil.test/x"])assert.equal(validPushEndpoint(url),false,url);
 assert.ok(normalizeSubscription(subscription()));
 assert.equal(normalizeSubscription({endpoint:"https://fcm.googleapis.com/x",keys:{p256dh:"invalid",auth:"invalid"}}),null);
});
test("subscription ownership, logout, suspension and bounded background delivery",async()=>{
 const db={},handlers=new Map(),sent=[];let saved=0;
 const transport={generateVAPIDKeys:()=>({publicKey:"public",privateKey:"private"}),sendNotification:async(sub,data,opts)=>{sent.push({sub,data:JSON.parse(data),opts});if(sub.endpoint.endsWith("/gone"))throw {statusCode:410};}};
 const api=installPushNotifications({get:(p,h)=>handlers.set(p,h),post:(p,_,h)=>handlers.set(p,h)},{
  db,save:()=>saved++,currentUser:req=>req.user,validOrigin:req=>req.origin!=="bad",sessionNonce:req=>req.nonce,isSuspended:id=>id==="suspended",transport
 });
 const device="a".repeat(32),other="b".repeat(32);
 const sub=subscription(),expired=subscription("https://fcm.googleapis.com/fcm/send/gone");
 async function request(path,user,body,origin="ok",nonce="nonce"){
  const reply={status:200,code(n){this.status=n;return this;},send(v){this.value=v;return this;}};
  const result=await handlers.get("/api/push/"+path)({user:user?{id:user}:null,body,origin,nonce},reply);
  return {status:reply.status,value:reply.value??result};
 }
 assert.equal((await request("config",null)).status,401);
 assert.deepEqual((await request("config","alice")).value,{publicKey:"public"});
 assert.equal((await request("subscribe","alice",{device,subscription:sub},"bad")).status,403);
 assert.equal((await request("subscribe","alice",{device,subscription:sub})).status,200);
 assert.equal((await request("subscribe","bob",{device:other,subscription:expired})).status,200);
 assert.equal((await request("subscribe","suspended",{device,subscription:subscription("https://fcm.googleapis.com/fcm/send/suspended")})).status,200);
 await api.notify(["alice","bob","suspended"],"call","a".repeat(32));
 assert.equal(sent.length,2);
 assert.deepEqual(sent[0].data,{kind:"call",tag:"a".repeat(32)});
 assert.equal(sent[0].opts.TTL,45);
 assert.equal(db.pushSubscriptions.some(r=>r.user==="bob"),false);
 db.maintenance=true;await api.notify(["alice"],"message","b".repeat(32));assert.equal(sent.length,2);db.maintenance=false;
 assert.equal((await request("sync","alice",{device,endpoint:sub.endpoint},"ok","new")).value.enabled,true);
 api.logout({id:"alice"},"new");
 assert.equal(db.pushSubscriptions.some(r=>r.user==="alice"),false);
 assert.equal((await request("subscribe","alice",{device,subscription:sub})).status,200);
 assert.equal((await request("sync","bob",{device,endpoint:sub.endpoint})).value.enabled,false);
 assert.equal(db.pushSubscriptions.some(r=>r.user==="alice"),false);
 assert.ok(saved>0);
});
test("push worker displays notification without an open tab and only opens Bobert apps",async()=>{
 const handlers={},notices=[],opened=[];
 const source=readFileSync(new URL("../public/push-worker.js",import.meta.url),"utf8");
 runInNewContext(source,{URL,self:{location:{origin:"https://bobert.test"},addEventListener:(type,fn)=>handlers[type]=fn,registration:{showNotification:(title,opts)=>{notices.push({title,...opts});return Promise.resolve();}},clients:{matchAll:async()=>[],openWindow:async url=>opened.push(url)}}});
 let work;handlers.push({data:{json:()=>({kind:"call",tag:"c".repeat(32),url:"https://evil.test/"})},waitUntil:p=>{work=p;}});await work;
 assert.equal(notices[0].title,"Incoming Bobert call");assert.equal(notices[0].data.path,"/calls.html");
 handlers.notificationclick({notification:{data:{path:"https://evil.test"},close(){}},waitUntil:p=>{work=p;}});await work;
 assert.deepEqual(opened,["https://bobert.test/messages.html"]);
});
test("message alignment applies equally to light and dark modes",()=>{
 const css=readFileSync(new URL("../public/ui-refresh.css",import.meta.url),"utf8");
 assert.match(css,/body\.bb-messages \.msg\.mine\{margin-left:auto;margin-right:0\}/);
 assert.match(css,/body\.bb-messages \.msg:not\(\.mine\)\{margin-left:0;margin-right:auto\}/);
});

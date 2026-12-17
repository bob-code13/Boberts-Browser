import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {scryptSync} from "node:crypto";
import {EventEmitter} from "node:events";

test("timed suspension and emergency maintenance invalidate sessions and permit password-only recovery",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"bb-session-test-"));
 const password="test-password-123",salt="salt",id="a".repeat(32),other="b".repeat(32);
 process.env.ACCOUNT_DATA_FILE=join(dir,"accounts.json");process.env.ADMIN_EMAIL="admin@test.invalid";process.env.ADMIN_PASSWORD=password;process.env.SESSION_SECRET="testing-session-secret-".repeat(3);
 writeFileSync(process.env.ACCOUNT_DATA_FILE,JSON.stringify({users:[id,other].map((id,i)=>({id,name:"Member "+i,email:"member"+i+"@test.invalid",salt,hash:scryptSync(password,salt,32).toString("hex")})),usage:{},activity:[]}));
 const originalNow=Date.now;
 try{
  const {installAuth,trackSessionSocket,authenticated}=await import("../src/accounts.js");
  const routes=new Map();let hook;
  const register=method=>(path,...args)=>routes.set(method+" "+path,args.at(-1));
  installAuth({get:register("GET"),post:register("POST"),addContentTypeParser(){},addHook(_,fn){hook=fn;}});
  async function call(method,path,{cookie,body,origin="https://test.invalid"}={}){
   const req={url:path,method,headers:{cookie,host:"test.invalid",origin},body,ip:"127.0.0.1"};
   const reply={status:200,headers:{},sent:false,header(k,v){this.headers[k]=v;return this;},type(){return this;},code(n){this.status=n;return this;},send(v){this.sent=true;this.value=v;return this;},redirect(v){this.status=302;return this.send(v);}};
   await hook(req,reply);
   if(!reply.sent){const output=await routes.get(method+" "+path)?.(req,reply);if(!reply.sent)reply.value=output;}
   return reply;
  }
  const login=email=>call("POST","/login",{body:{email,password}});
  const cookieOf=r=>r.headers["Set-Cookie"].split(";")[0];
  const admin=cookieOf(await login("admin@test.invalid"));
  const member=cookieOf(await login("member0@test.invalid")),member2=cookieOf(await login("member0@test.invalid"));
  const unrelated=cookieOf(await login("member1@test.invalid"));
  const use=(cookie,method,path,body)=>call(method,path,{cookie,body});
  const pause={id,duration:15,unit:"minutes"};
  class Socket extends EventEmitter {destroy(){this.destroyed=true;this.emit("close");}}
  const socket=new Socket(),socket2=new Socket(),unrelatedSocket=new Socket();
  assert.equal(trackSessionSocket({headers:{cookie:member}},socket),true);
  assert.equal(trackSessionSocket({headers:{cookie:member2}},socket2),true);
  assert.equal(trackSessionSocket({headers:{cookie:unrelated}},unrelatedSocket),true);
  assert.equal((await use(member,"GET","/admin/status")).status,403);
  assert.deepEqual((await use(admin,"GET","/admin/status")).value.proxy,{active:3,peak:3,accepted:3,siteCheckSamples:0,siteCheckMeanMs:null});
  await use(member,"POST","/api/site-check",{url:"https://example.com"});
  const diagnostics=(await use(admin,"GET","/admin/status")).value.proxy;
  assert.equal(diagnostics.siteCheckSamples,1);assert.ok(diagnostics.siteCheckMeanMs>=0);
  assert.match((await use(admin,"GET","/admin")).value,/id="proxy-diagnostics"/);
  const descriptor=Array(1024).fill(0.05);
  const enrolled=await use(member,"POST","/api/face/enroll",{password,consent:true,embedding:descriptor});
  assert.equal(enrolled.status,200);const device=cookieOf(enrolled);
  assert.equal((await use(member,"POST","/admin/suspend",pause)).status,403);
  assert.equal((await use(admin,"POST","/admin/suspend",{...pause,id:"admin"})).status,404);
  assert.equal((await use(admin,"POST","/admin/suspend",{...pause,duration:-1})).status,400);
  assert.equal((await use(admin,"POST","/admin/suspend",pause)).status,302);
  assert.equal(socket.destroyed,true);assert.equal(socket2.destroyed,true);assert.equal(unrelatedSocket.destroyed,undefined);
  assert.equal((await use(admin,"GET","/admin/status")).value.proxy.active,1);
  assert.equal((await use(admin,"GET","/admin/status")).value.proxy.peak,3);
  assert.equal(authenticated({headers:{cookie:member}}),false);
  assert.equal((await use(member2,"GET","/api/session-status")).status,401);
  assert.equal((await use(unrelated,"GET","/api/session-status")).status,200);
  assert.equal((await login("member0@test.invalid")).status,403);
  assert.equal((await use(device,"POST","/api/face/login",{embedding:descriptor})).status,403);
  const persisted=JSON.parse(readFileSync(process.env.ACCOUNT_DATA_FILE,"utf8"));assert.ok(persisted.users[0].suspendedUntil>Date.now());
  assert.equal((await use(admin,"POST","/admin/suspend",{id,action:"lift"})).status,302);
  const restored=cookieOf(await login("member0@test.invalid"));
  assert.equal((await use(restored,"GET","/api/session-status")).status,200);
  assert.equal((await use(admin,"POST","/admin/suspend",{id,duration:1,unit:"minutes"})).status,302);
  const real=originalNow();Date.now=()=>real+61000;assert.equal((await login("member0@test.invalid")).status,302);Date.now=originalNow;
  assert.equal((await use(unrelated,"POST","/admin/maintenance",{})).status,403);
  assert.equal((await use(admin,"POST","/admin/maintenance",{})).status,302);
  assert.equal(unrelatedSocket.destroyed,true);
  const home=await call("GET","/");assert.equal(home.status,503);assert.match(home.value,/Under Construction/);assert.match(home.value,/>ADMIN</);
  assert.equal((await use(admin,"GET","/api/session-status")).status,503);
  assert.equal((await use(device,"POST","/api/face/login",{embedding:descriptor})).status,503);
  assert.equal((await login("admin@test.invalid")).status,503);
  assert.equal((await call("POST","/maintenance-admin",{body:{email:"member0@test.invalid",password}})).status,401);
  assert.equal((await call("POST","/maintenance-admin",{body:{email:"admin@test.invalid",password},origin:"https://untrusted.invalid"})).status,403);
  assert.equal(JSON.parse(readFileSync(process.env.ACCOUNT_DATA_FILE,"utf8")).maintenance,true);
  const reopened=await call("POST","/maintenance-admin",{body:{email:"admin@test.invalid",password}});
  assert.equal(reopened.status,302);assert.equal(reopened.value,"/");
  assert.equal(JSON.parse(readFileSync(process.env.ACCOUNT_DATA_FILE,"utf8")).maintenance,false);
  assert.equal((await use(admin,"GET","/api/session-status")).status,401);
  assert.equal((await use(unrelated,"GET","/api/session-status")).status,401);
  assert.equal((await use(cookieOf(reopened),"GET","/api/session-status")).status,200);
 }finally{Date.now=originalNow;rmSync(dir,{recursive:true,force:true});}
});

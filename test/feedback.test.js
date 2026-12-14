import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {scryptSync} from "node:crypto";

test("feedback is authenticated, private, persisted, escaped and manageable by admins",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"bb-feedback-"));
 const password="test-password-123",salt="salt",id="a".repeat(32);
 process.env.ACCOUNT_DATA_FILE=join(dir,"accounts.json");
 process.env.ADMIN_EMAIL="admin@test.invalid";process.env.ADMIN_PASSWORD=password;process.env.SESSION_SECRET="testing-session-secret-".repeat(3);
 writeFileSync(process.env.ACCOUNT_DATA_FILE,JSON.stringify({users:[{id,name:"Member",email:"user@test.invalid",salt,hash:scryptSync(password,salt,32).toString("hex")}],usage:{},activity:[]}));
 try{
  const {installAuth}=await import("../src/accounts.js");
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
  const login=async email=>(await call("POST","/login",{body:{email,password}})).headers["Set-Cookie"].split(";")[0];
  const admin=await login("admin@test.invalid"),member=await login("user@test.invalid");
  const payload={type:"feedback",context:"Browser",text:"<script>alert(1)</script>",name:"Imposter",url:"https://private.test/?token=secret"};
  assert.equal((await call("POST","/api/feedback",{body:payload})).status,401);
  assert.equal((await call("POST","/api/feedback",{cookie:member,body:payload,origin:"https://evil.invalid"})).status,403);
  assert.equal((await call("POST","/api/feedback",{cookie:member,body:{...payload,text:" "}})).status,400);
  assert.equal((await call("POST","/api/feedback",{cookie:member,body:{...payload,context:"https://private.test"}})).status,400);
  assert.equal((await call("POST","/api/feedback",{cookie:member,body:{...payload,text:"a".repeat(2001)}})).status,400);
  assert.equal((await call("POST","/api/feedback",{cookie:member,body:payload})).value.ok,true);
  assert.equal((await call("POST","/api/feedback",{cookie:member,body:{type:"error",context:"Messages",text:""}})).value.ok,true);
  const saved=()=>JSON.parse(readFileSync(process.env.ACCOUNT_DATA_FILE,"utf8")).feedback;
  assert.equal(saved()[0].userId,id);assert.equal(saved()[0].name,"Member");
  assert.equal(saved()[0].url,undefined);
  assert.equal((await call("GET","/admin",{cookie:member})).status,403);
  const dashboard=(await call("GET","/admin",{cookie:admin})).value;
  assert.match(dashboard,/Feedback &amp; error reports/);assert.match(dashboard,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);assert.doesNotMatch(dashboard,/<script>alert\(1\)<\/script>/);
  const rid=saved()[0].id;
  assert.equal((await call("POST","/admin/feedback",{cookie:member,body:{id:rid,action:"resolve"}})).status,403);
  assert.equal((await call("POST","/admin/feedback",{cookie:admin,body:{id:rid,action:"resolve"}})).status,302);
  assert.equal(saved()[0].resolved,true);
  assert.equal((await call("POST","/admin/feedback",{cookie:admin,body:{id:rid,action:"reopen"}})).status,302);
  assert.equal(saved()[0].resolved,false);
  for(let i=0;i<8;i++)assert.equal((await call("POST","/api/feedback",{cookie:member,body:payload})).status,200);
  assert.equal((await call("POST","/api/feedback",{cookie:member,body:payload})).status,429);
  assert.equal((await call("POST","/admin/feedback",{cookie:admin,body:{id:rid,action:"delete"}})).status,302);
  assert.ok(!saved().some(r=>r.id===rid));
 }finally{rmSync(dir,{recursive:true,force:true});}
});

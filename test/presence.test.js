import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {scryptSync} from "node:crypto";
import Fastify from "fastify";

test("shared session status updates presence without a usage heartbeat; logout clears presence",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"bb-presence-"));
 const password="test-password-123",salt="salt",id="a".repeat(32);
 process.env.ACCOUNT_DATA_FILE=join(dir,"accounts.json");process.env.ADMIN_EMAIL="admin@test.invalid";process.env.ADMIN_PASSWORD=password;process.env.SESSION_SECRET="testing-session-secret-".repeat(3);
 writeFileSync(process.env.ACCOUNT_DATA_FILE,JSON.stringify({users:[{id,name:"Member",email:"member@test.invalid",salt,hash:scryptSync(password,salt,32).toString("hex")}],usage:{},activity:[]}));
 const realNow=Date.now;
 const app=Fastify();
 try{
  const {installAuth}=await import("../src/accounts.js");
  installAuth(app);
  async function login(email){const r=await app.inject({method:"POST",url:"/login",payload:{email,password}});assert.equal(r.statusCode,302);return r.headers["set-cookie"].split(";")[0];}
  const admin=await login("admin@test.invalid"),member=await login("member@test.invalid");
  const req=(cookie,url,method="GET")=>app.inject({method,url,headers:{cookie}});
  const status=async()=>{const r=await req(admin,"/admin/status");assert.equal(r.statusCode,200);return r.json();};
  assert.equal((await status()).online[id],true);
  const now=realNow();Date.now=()=>now+121000;
  assert.equal((await status()).online[id],false);
  assert.equal((await req(member,"/api/session-status")).statusCode,200);
  const active=await status();assert.equal(active.online[id],true);assert.equal(active.hours[id],0);
  const people=(await req(admin,"/api/messages/people")).json().people;assert.equal(people.find(p=>p.id===id).online,true);
  assert.equal((await req(member,"/logout","POST")).statusCode,302);
  assert.equal((await status()).online[id],false);
  assert.equal((await req(member,"/api/session-status")).statusCode,401);
 }finally{Date.now=realNow;await app.close();rmSync(dir,{recursive:true,force:true});}
});

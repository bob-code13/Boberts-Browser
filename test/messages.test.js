import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {scryptSync} from "node:crypto";
import Fastify from "fastify";
test("private and group messaging permissions, replies, edits, rejected reactions, and call presence",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"bobert-test-"));
 process.env.ACCOUNT_DATA_FILE=join(dir,"accounts.json");
 process.env.ADMIN_PASSWORD="test-only-password";
 process.env.SESSION_SECRET="test-only-secret-not-used-in-production-123";
 const users=["a","b","c","d"].map(x=>({id:x.repeat(32),name:x,email:x+"@example.test",salt:x,hash:scryptSync("test-password",x,32).toString("hex")}));
 writeFileSync(process.env.ACCOUNT_DATA_FILE,JSON.stringify({users,usage:{},activity:[]}));
 const {installAuth}=await import("../src/accounts.js");
 const app=Fastify();installAuth(app);
 try{
  const cookies=[];
  for(const u of users){const res=await app.inject({method:"POST",url:"/login",payload:{email:u.email,password:"test-password"}});assert.equal(res.statusCode,302);cookies.push(res.headers["set-cookie"].split(";")[0]);}
  const req=(who,method,url,payload,headers={})=>app.inject({method,url,payload,headers:{cookie:cookies[who],...headers}});
  const post=(who,url,payload)=>req(who,"POST",url,payload);
  const good=async promise=>{const res=await promise;assert.equal(res.statusCode,200,res.body);return res.json()};
  const id=users[1].id;
  const m=await good(post(0,"/api/messages",{to:id,text:"hello"}));
  assert.equal((await post(1,"/api/message-action",{id:m.id,action:"edit",text:"no"})).statusCode,403);
  assert.equal((await post(2,"/api/message-action",{id:m.id,action:"react",emoji:"👍"})).statusCode,404);
  assert.equal((await req(0,"POST","/api/message-action",{id:m.id,action:"edit",text:"no"},{origin:"https://untrusted.example"})).statusCode,403);
  await good(post(0,"/api/message-action",{id:m.id,action:"edit",text:"edited"}));
  assert.equal((await post(1,"/api/message-action",{id:m.id,action:"react",emoji:"👍"})).statusCode,400);
  const reply=await good(post(1,"/api/messages",{to:users[0].id,text:"reply",replyTo:m.id}));assert.equal(reply.replyTo,m.id);
  const foreign=await good(post(2,"/api/messages",{to:id,text:"unrelated",replyTo:m.id}));assert.equal(foreign.replyTo,undefined);
  let rows=await good(req(1,"GET","/api/messages?peer="+users[0].id));assert.equal(rows[0].text,"edited");assert.ok(rows[0].editedAt);assert.equal(rows[0].reactions,undefined);
  assert.equal((await post(1,"/api/message-action",{id:m.id,action:"react",emoji:"👍"})).statusCode,400);
  rows=await good(req(1,"GET","/api/messages?peer="+users[0].id));assert.equal(rows[0].reactions,undefined);
  await good(post(0,"/api/typing",{target:id,group:false,typing:true}));
  assert.deepEqual((await good(req(1,"GET","/api/messages?peer="+users[0].id+"&typing=1"))).typing,[{id:users[0].id,name:"a"}]);
  assert.deepEqual((await good(req(2,"GET","/api/messages?peer="+users[0].id+"&typing=1"))).typing,[]);
  assert.equal((await req(0,"POST","/api/typing",{target:id,group:false,typing:true},{origin:"https://untrusted.example"})).statusCode,403);
  await good(post(0,"/api/typing",{target:id,group:false,typing:false}));
  assert.deepEqual((await good(req(1,"GET","/api/messages?peer="+users[0].id+"&typing=1"))).typing,[]);
  const g=await good(post(0,"/api/groups",{action:"create",name:"Test group",members:[id,users[2].id]}));
  assert.equal((await post(3,"/api/typing",{target:g.id,group:true,typing:true})).statusCode,404);
  await good(post(0,"/api/typing",{target:g.id,group:true,typing:true}));
  assert.deepEqual((await good(req(1,"GET","/api/group-messages?id="+g.id+"&typing=1"))).typing,[{id:users[0].id,name:"a"}]);
  assert.equal((await req(3,"GET","/api/group-messages?id="+g.id+"&typing=1")).statusCode,404);
  const realNow=Date.now,start=realNow();
  try{Date.now=()=>start+7000;assert.deepEqual((await good(req(1,"GET","/api/group-messages?id="+g.id+"&typing=1"))).typing,[]);}
  finally{Date.now=realNow;}
  await good(post(0,"/api/group-messages",{id:g.id,text:"group hello"}));
  const [gm]=await good(req(1,"GET","/api/group-messages?id="+g.id));
  assert.equal((await post(3,"/api/message-action",{group:g.id,id:gm.id,action:"react",emoji:"👍"})).statusCode,404);
  assert.equal((await post(1,"/api/message-action",{group:g.id,id:gm.id,action:"edit",text:"no"})).statusCode,403);
  assert.equal((await post(1,"/api/message-action",{group:g.id,id:gm.id,action:"react",emoji:"👍"})).statusCode,400);
  await good(post(0,"/api/message-action",{group:g.id,id:gm.id,action:"edit",text:"edited group"}));
  await good(post(1,"/api/group-messages",{id:g.id,text:"group reply",replyTo:gm.id}));
  const gr=await good(req(2,"GET","/api/group-messages?id="+g.id));assert.equal(gr[0].text,"edited group");assert.equal(gr[1].replyTo,gm.id);
  const call=await good(post(0,"/api/calls",{action:"start",to:id,mode:"voice",sdp:"test"}));
  let people=await good(req(2,"GET","/api/messages/people"));assert.equal(people.people.find(p=>p.id===id).busy,true);
  await good(post(0,"/api/calls",{action:"end",id:call.id}));
  people=await good(req(2,"GET","/api/messages/people"));assert.equal(people.people.find(p=>p.id===id).busy,false);
 }finally{await app.close();rmSync(dir,{recursive:true,force:true});}
});

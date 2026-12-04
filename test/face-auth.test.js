import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {scryptSync} from "node:crypto";
import Fastify from "fastify";
import {faceSimilarity,validDescriptor} from "../src/face-auth.js";
test("face descriptors are validated and compared",()=>{
 const a=Array.from({length:1024},(_,i)=>i%2===0?1:-1);
 assert.equal(validDescriptor(a),true);assert.equal(faceSimilarity(a,a),1);
 assert.equal(faceSimilarity(a,a.map(x=>-x))<0.65,true);
 assert.equal(validDescriptor(Array(1024).fill(0)),false);
 assert.equal(validDescriptor([Infinity]),false);
 assert.equal(validDescriptor(Array(128).fill(1)),false);
 assert.equal(faceSimilarity(a,a.map((x,i)=>x+(i%2===0?0.05:-0.05))),1);
});
test("device-bound face login requires password enrollment and supports revocation",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"bobert-face-"));
 process.env.ACCOUNT_DATA_FILE=join(dir,"accounts.json");
 process.env.ADMIN_PASSWORD="test-admin-password";
 process.env.SESSION_SECRET="test-face-secret-not-used-in-production-123";
 const user={id:"a".repeat(32),name:"Test",email:"test@example.test",salt:"test",hash:scryptSync("test-password","test",32).toString("hex")};
 writeFileSync(process.env.ACCOUNT_DATA_FILE,JSON.stringify({users:[user],usage:{},activity:[]}));
 const {installAuth}=await import("../src/accounts.js");
 const app=Fastify();installAuth(app);
 try{
  const req=(method,url,payload,cookie="")=>app.inject({method,url,payload,headers:{cookie}});
  const login=await req("POST","/login",{email:user.email,password:"test-password"});
  assert.equal(login.statusCode,302);const session=login.headers["set-cookie"].split(";")[0];
  const embedding=Array.from({length:1024},(_,i)=>i%2===0?1:-1);
  assert.equal((await req("POST","/api/face/enroll",{embedding,password:"test-password",consent:true})).statusCode,401);
  assert.equal((await req("POST","/api/face/enroll",{embedding,password:"wrong",consent:true},session)).statusCode,401);
  const enroll=await req("POST","/api/face/enroll",{embedding,password:"test-password",consent:true},session);
  assert.equal(enroll.statusCode,200,enroll.body);const device=enroll.headers["set-cookie"].split(";")[0];
  const data=JSON.parse(readFileSync(process.env.ACCOUNT_DATA_FILE,"utf8"));assert.ok(data.faceDevices[0].data);assert.equal(data.faceDevices[0].embedding,undefined);assert.notEqual(data.faceDevices[0].token,device.split("=")[1]);
  assert.equal((await req("POST","/api/face/login",{embedding})).statusCode,401);
  assert.equal((await req("POST","/api/face/login",{embedding:embedding.map(x=>-x)},device)).statusCode,401);
  const face=await req("POST","/api/face/login",{embedding},device);assert.equal(face.statusCode,200,face.body);
  const faceSession=face.headers["set-cookie"].split(";")[0];
  assert.equal((await req("GET","/api/me",undefined,faceSession)).json().email,user.email);
  assert.equal((await req("POST","/api/face/remove",{},faceSession+"; "+device)).statusCode,200);
  assert.equal((await req("POST","/api/face/login",{embedding},device)).statusCode,401);
 }finally{await app.close();rmSync(dir,{recursive:true,force:true});}
});

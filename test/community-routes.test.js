import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {scryptSync} from "node:crypto";

test("authenticated community and private attachment route authorization", async()=>{
  const dir=mkdtempSync(join(tmpdir(),"bb-community-test-"));
  const password="test-password-123", salt="test-salt";
  const ids=["a".repeat(32),"b".repeat(32),"c".repeat(32)];
  process.env.ACCOUNT_DATA_FILE=join(dir,"accounts.json");
  process.env.ADMIN_PASSWORD=password;
  process.env.ADMIN_EMAIL="admin@test.invalid";
  process.env.SESSION_SECRET="test-secret-".repeat(4);
  process.env.CONTENT_SAFETY_ENDPOINT="https://test.cognitiveservices.azure.com";
  process.env.CONTENT_SAFETY_KEY="mock";
  writeFileSync(process.env.ACCOUNT_DATA_FILE,JSON.stringify({users:ids.map((id,i)=>({id,name:"User "+i,email:"u"+i+"@test.invalid",salt,hash:scryptSync(password,salt,32).toString("hex")})),usage:{},activity:[]}));
  const originalFetch=globalThis.fetch;
  try {
    const {installAuth}=await import("../src/accounts.js");
    const routes=new Map();let hook;
    const register=method=>(path,...args)=>routes.set(method+" "+path,args.at(-1));
    installAuth({get:register("GET"),post:register("POST"),addContentTypeParser(){},addHook(_,fn){hook=fn;}});
    async function call(method,path,{cookie,body,query,params}={}){
      const req={url:path,method,headers:{cookie,host:"test.invalid",origin:"https://test.invalid"},body,query,params,ip:"127.0.0.1"};
      const reply={status:200,headers:{},sent:false,header(k,v){this.headers[k]=v;return this;},type(){return this;},code(n){this.status=n;return this;},send(v){this.sent=true;this.value=v;return this;},redirect(v){this.status=302;return this.send(v);}};
      await hook(req,reply);
      if(!reply.sent){const output=await routes.get(method+" "+path)(req,reply);if(!reply.sent)reply.value=output;}
      return reply;
    }
    const cookies=[];
    for(let i=0;i<3;i++){const r=await call("POST","/login",{body:{email:"u"+i+"@test.invalid",password}});assert.equal(r.status,302);cookies.push(r.headers["Set-Cookie"].split(";")[0]);}
    const use=(i,method,path,opts={})=>call(method,path,{cookie:cookies[i],...opts});
    assert.equal((await call("GET","/api/community")).status,401);
    assert.equal((await use(0,"POST","/api/community",{body:{text:"Hello",category:"Ideas"}})).status,200);
    let posts=(await use(1,"GET","/api/community")).value.posts;
    const id=posts[0].id;
    assert.equal(posts[0].text,"Hello");
    assert.equal((await use(1,"POST","/api/community",{body:{id,action:"delete"}})).status,403);
    assert.equal((await use(1,"POST","/api/community",{body:{id,action:"pin"}})).status,403);
    assert.equal((await use(1,"POST","/api/community",{body:{id,action:"comment",text:"Nice"}})).status,200);
    assert.equal((await use(1,"POST","/api/community",{body:{id,action:"react",emoji:"👍"}})).status,400);
    posts=(await use(0,"GET","/api/community")).value.posts;
    assert.equal(posts[0].comments[0].text,"Nice");assert.equal(posts[0].reactions,undefined);
    assert.equal((await use(1,"POST","/admin/site-rules",{body:{type:"keyword",value:"test phrase",message:"Notice"}})).status,403);
    const admin=await call("POST","/login",{body:{email:"admin@test.invalid",password}});
    assert.equal(admin.status,302);const adminCookie=admin.headers["Set-Cookie"].split(";")[0];
    const update=body=>call("POST","/admin/site-rules",{cookie:adminCookie,body});
    assert.equal((await update({type:"domain",value:"https://www.blocked.invalid/path",message:"Custom domain notice"})).status,302);
    assert.equal((await update({type:"keyword",value:"Test phrase",message:"Custom keyword notice"})).status,302);
    const check=body=>use(0,"POST","/api/site-check",{body});
    assert.deepEqual((await check({url:"https://sub.blocked.invalid"})).value,{blocked:true,message:"Custom domain notice"});
    assert.deepEqual((await check({url:"https://search.invalid/?q=TEST+phrase"})).value,{blocked:true,message:"Custom keyword notice"});
    assert.equal((await update({type:"keyword",value:"test phrase",message:"Updated"})).status,302);
    assert.deepEqual((await check({url:"https://search.invalid/",input:"Test phrase"})).value,{blocked:true,message:"Updated"});
    assert.equal((await update({type:"domain",value:"blocked.invalid",action:"delete"})).status,302);
    const stored=JSON.parse(readFileSync(process.env.ACCOUNT_DATA_FILE,"utf8"));
    assert.deepEqual(stored.siteRules,[{type:"keyword",value:"test phrase",message:"Updated"}]);
    const page=await call("GET","/admin",{cookie:adminCookie});
    assert.match(page.value,/Website &amp; keyword restrictions/);
    globalThis.fetch=async()=>({ok:true,json:async()=>({categoriesAnalysis:["Hate","SelfHarm","Sexual","Violence"].map(category=>({category,severity:0}))})});
    const image="data:image/jpeg;base64,/9j/2Q==";
    const msg=await use(0,"POST","/api/messages",{body:{to:ids[1],image}});
    assert.equal(msg.status,200);assert.equal(msg.value.image,true);
    const attachment=msg.value.id;
    assert.equal((await use(0,"POST","/api/message-action",{body:{id:attachment,action:"react",emoji:"👍"}})).status,400);
    assert.equal((await use(1,"GET","/api/attachment/:id",{params:{id:attachment}})).status,200);
    assert.equal((await use(2,"GET","/api/attachment/:id",{params:{id:attachment}})).status,404);
    const blocked=await use(2,"POST","/api/messages",{body:{to:ids[1],image:"bad"}});
    assert.equal(blocked.status,400);assert.equal(blocked.value.error,"No Beykert!");
  }finally{globalThis.fetch=originalFetch;rmSync(dir,{recursive:true,force:true});}
});


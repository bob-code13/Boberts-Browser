import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const source=readFileSync(new URL("../public/admin-dashboard.js",import.meta.url),"utf8");
const ids=["overview","accounts-section","site-rules","feedback-inbox","proxy-diagnostics","capacity"];
function harness(hash="",fallback="overview"){
 const panels=ids.map(id=>({id,hidden:false}));
 const links=ids.map(id=>({attrs:{href:"#"+id},setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},getAttribute(k){return this.attrs[k];},addEventListener(){}}));
 const handlers={};const location={hash};
 const reports=[{dataset:{feedbackState:"open"}},{dataset:{feedbackState:"resolved"}}];
 const filter={value:"",addEventListener(name,fn){handlers["filter-"+name]=fn;}},empty={};
 const nav={dataset:{defaultPanel:fallback},querySelectorAll:()=>links,classList:{add(){}}};
 let scrolls=0;
 runInNewContext(source,{document:{querySelector:()=>nav,querySelectorAll:s=>s==="[data-admin-panel]"?panels:reports,getElementById:id=>id==="feedback-filter"?filter:empty},location,window:{addEventListener(name,fn){handlers[name]=fn;},scrollTo(){scrolls++;}}});
 return {visible:()=>panels.filter(p=>!p.hidden).map(p=>p.id),current:()=>links.filter(l=>l.attrs["aria-current"]).map(l=>l.attrs.href),select(hash){location.hash=hash;handlers.hashchange();},filter,filterTo(v){filter.value=v;handlers["filter-change"]();},reports,empty,get scrolls(){return scrolls;}};
}
test("dashboard shows one section at a time and keeps deep links and back/forward navigation",()=>{
 const h=harness();assert.deepEqual(h.visible(),["overview"]);assert.deepEqual(h.current(),["#overview"]);
 h.select("#accounts-section");assert.deepEqual(h.visible(),["accounts-section"]);assert.deepEqual(h.current(),["#accounts-section"]);
 h.select("#feedback-inbox");assert.deepEqual(h.visible(),["feedback-inbox"]);assert.equal(h.scrolls,2);
 h.select("#unknown");assert.deepEqual(h.visible(),["overview"]);
 assert.deepEqual(harness("#proxy-diagnostics").visible(),["proxy-diagnostics"]);
 assert.deepEqual(harness("","site-rules").visible(),["site-rules"]);
});
test("feedback defaults to open and can switch to resolved or all",()=>{
 const h=harness("#feedback-inbox");assert.equal(h.filter.value,"open");assert.deepEqual(h.reports.map(r=>r.hidden),[false,true]);
 h.filterTo("resolved");assert.deepEqual(h.reports.map(r=>r.hidden),[true,false]);h.filterTo("all");assert.deepEqual(h.reports.map(r=>r.hidden),[false,false]);assert.equal(h.empty.hidden,true);
});

import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import Fastify from "fastify";
test("all sections are reachable, admin-only, and mutations return to the relevant panel",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"bb-admin-nav-"));
 process.env.ACCOUNT_DATA_FILE=join(dir,"accounts.json");process.env.ADMIN_EMAIL="admin@test.invalid";process.env.ADMIN_PASSWORD="test-admin-password";process.env.SESSION_SECRET="testing-secret-not-production-12345";
 writeFileSync(process.env.ACCOUNT_DATA_FILE,JSON.stringify({users:[],usage:{},activity:[]}));
 const app=Fastify();
 try{
  const {installAuth}=await import("../src/accounts.js");installAuth(app);
  const login=await app.inject({method:"POST",url:"/login",payload:{email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD}});assert.equal(login.statusCode,302);
  const cookie=login.headers["set-cookie"].split(";")[0],headers={cookie};
  const page=await app.inject({url:"/admin",headers});assert.equal(page.statusCode,200);
  for(const id of ids){assert.ok(page.body.includes('href="#'+id+'"'));assert.ok(page.body.includes('id="'+id+'" data-admin-panel'));}
  assert.match(page.body,/id="add-user"/);assert.match(page.body,/action="\/admin\/maintenance"/);
  const add=await app.inject({method:"POST",url:"/admin/add",headers,payload:{name:"Member",email:"member@test.invalid",password:"test-member-password"}});
  assert.equal(add.statusCode,302);assert.equal(add.headers.location,"/admin#accounts-section");
  const bad=await app.inject({method:"POST",url:"/admin/add",headers,payload:{name:"",email:"",password:""}});
  assert.equal(bad.statusCode,400);assert.match(bad.body,/data-default-panel="accounts-section"/);
  const capacity=await app.inject({method:"POST",url:"/admin/capacity",headers,payload:{limit:5}});assert.equal(capacity.headers.location,"/admin#capacity");
  const rule=await app.inject({method:"POST",url:"/admin/site-rules",headers,payload:{type:"domain",value:"example.org",message:"Blocked"}});
  assert.equal(rule.headers.location,"/admin#site-rules");
  assert.equal((await app.inject({url:"/admin"})).headers.location,"/login");
 }finally{await app.close();rmSync(dir,{recursive:true,force:true});}
});

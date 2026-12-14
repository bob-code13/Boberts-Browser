import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

const lifetime = 30 * 24 * 60 * 60 * 1000;
const cookieName = "bb_face_device";
const cookie = (token, age) => cookieName + "=" + token + "; HttpOnly; Secure; SameSite=Strict; Path=/api/face; Max-Age=" + age;
export function validDescriptor(value) {
  return Array.isArray(value) && value.length === 1024 && value.every(x => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 100) && value.some(x => x !== 0);
}
export function faceSimilarity(a,b) {
  if (!validDescriptor(a) || !validDescriptor(b)) return 0;
  const squared = a.reduce((s,x,i) => s + (x-b[i])**2, 0) * 25;
  return Math.round(100 * Math.max(0, Math.min(1, (1-Math.sqrt(squared)/100-0.2)/0.6)))/100;
}
export function installFaceAuth(app, ctx) {
  const key = createHmac("sha256", ctx.secret).update("bobert-face-template-v1").digest();
  const records = () => ctx.db.faceDevices ||= [];
  const digest = token => createHmac("sha256",key).update(token).digest("hex");
  const find = req => {
    const token = ctx.cookies(req.headers.cookie)[cookieName];
    return typeof token === "string" && /^[a-f0-9]{64}$/.test(token) ? records().find(x => x.token === digest(token) && x.expires > Date.now()) : null;
  };
  const seal = (descriptor,id) => {
    const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,iv);
    cipher.setAAD(Buffer.from(id));
    const data=Buffer.concat([cipher.update(JSON.stringify(descriptor),"utf8"),cipher.final()]);
    return {iv:iv.toString("hex"),data:data.toString("hex"),tag:cipher.getAuthTag().toString("hex")};
  };
  const unseal = record => {
    const d=createDecipheriv("aes-256-gcm",key,Buffer.from(record.iv,"hex"));
    d.setAAD(Buffer.from(record.id));d.setAuthTag(Buffer.from(record.tag,"hex"));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(record.data,"hex")),d.final()]).toString("utf8"));
  };
  const attempts=new Map();
  function limited(key) {
    const now=Date.now();
    for(const [id,v] of attempts)if(v.until<=now)attempts.delete(id);
    if(attempts.size>=1000&&!attempts.has(key))return true;
    const a=attempts.get(key)||{count:0,until:now+15*60*1000};
    if(a.count>=5)return true;
    a.count++;attempts.set(key,a);return false;
  }
  const fail=(reply,code,error)=>reply.code(code).send({error});
  const validRequest=req=>ctx.validOrigin(req)&&req.headers["sec-fetch-site"]!=="cross-site";
  app.get("/api/face/status",async req=>{
    const record=find(req);
    return {enrolled:!!record&&(!ctx.currentUser(req)||record.id===ctx.currentUser(req).id)};
  });
  app.post("/api/face/enroll",{bodyLimit:65536},async(req,reply)=>{
    const user=ctx.currentUser(req),q=req.body||{};
    if(!validRequest(req)||!user)return fail(reply,403,"Authentication required");
    if(limited("enroll:"+user.id))return fail(reply,429,"Try again in 15 minutes");
    if(!ctx.verifyPassword(user.id,q.password))return fail(reply,401,"Incorrect password");
    if(q.consent!==true||!validDescriptor(q.embedding))return fail(reply,400,"A valid face scan and consent are required");
    const token=randomBytes(32).toString("hex");
    ctx.db.faceDevices=records().filter(x=>x.id!==user.id&&x.expires>Date.now());
    ctx.db.faceDevices.push({id:user.id,token:digest(token),expires:Date.now()+lifetime,...seal(q.embedding,user.id)});
    ctx.save();attempts.delete("enroll:"+user.id);
    reply.header("Set-Cookie",cookie(token,lifetime/1000));return {ok:true};
  });
  app.post("/api/face/login",{bodyLimit:65536},async(req,reply)=>{
    if(!validRequest(req)||!ctx.configured)return fail(reply,403,"Face sign-in unavailable");
    const record=find(req);
    if(!record||!ctx.exists(record.id))return fail(reply,401,"Use your password to set up face sign-in on this device");
    if(limited("login:"+record.id))return fail(reply,429,"Try again in 15 minutes or use your password");
    const q=req.body||{};
    let matched=false;
    try{matched=validDescriptor(q.embedding)&&faceSimilarity(unseal(record),q.embedding)>=0.65;}catch{/* expired or unreadable template */}
    if(!matched)return fail(reply,401,"Face did not match. Try again or use your password");
    const denied=ctx.deniedReason?.(record.id);if(denied)return fail(reply,403,denied);
    if(!ctx.canSignIn(record.id))return fail(reply,503,"Too many people are using Bobert's Browser");
    attempts.delete("login:"+record.id);
    reply.header("Set-Cookie",ctx.sessionCookie(record.id,"face"));return {ok:true};
  });
  app.post("/api/face/remove",async(req,reply)=>{
    const user=ctx.currentUser(req);
    if(!validRequest(req)||!user)return fail(reply,403,"Authentication required");
    ctx.db.faceDevices=records().filter(x=>x.id!==user.id);ctx.save();
    reply.header("Set-Cookie",cookie("",0));return {ok:true};
  });
}


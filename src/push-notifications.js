import webpush from "web-push";

// Strictly restrict outbound subscription destinations to known browser push providers.
export function validPushEndpoint(value) {
  if(typeof value!=="string"||value.length>2048)return false;
  try{
    const u=new URL(value);
    if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash)return false;
    const host=u.hostname;
    return ["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"].includes(host)||
      /^(?:[a-z0-9-]+\.)+notify\.windows\.com$/.test(host);
  }catch{return false;}
}
export function normalizeSubscription(raw) {
  if(!raw||!validPushEndpoint(raw.endpoint))return null;
  const key=raw.keys?.p256dh,auth=raw.keys?.auth;
  if(typeof key!=="string"||typeof auth!=="string"||!/^[-\w]{87}$/.test(key)||!/^[-\w]{22}$/.test(auth))return null;
  const point=Buffer.from(key,"base64url");
  if(point.length!==65||point[0]!==4||Buffer.from(auth,"base64url").length!==16)return null;
  return {endpoint:raw.endpoint,keys:{p256dh:key,auth}};
}
const validDevice=value=>typeof value==="string"&&/^[a-f0-9]{32}$/.test(value);
export function installPushNotifications(fastify,{db,save,currentUser,validOrigin,sessionNonce,isSuspended,transport=webpush}){
  if(!Array.isArray(db.pushSubscriptions))db.pushSubscriptions=[];
  const records=()=>db.pushSubscriptions;
  const keys=()=>{
    if(!db.pushKeys){db.pushKeys=transport.generateVAPIDKeys();save();}
    return db.pushKeys;
  };
  const removeWhere=predicate=>{
    const before=records().length;db.pushSubscriptions=records().filter(r=>!predicate(r));
    if(before!==records().length)save();
  };
  const authorized=(req,reply)=>{
    if(!validOrigin(req)){reply.code(403).send({error:"Invalid origin"});return null;}
    const user=currentUser(req);if(!user)reply.code(401).send({error:"Authentication required"});return user;
  };
  fastify.get("/api/push/config",async(req,reply)=>{
    if(!currentUser(req))return reply.code(401).send({error:"Authentication required"});
    return {publicKey:keys().publicKey};
  });
  fastify.post("/api/push/subscribe",{bodyLimit:8192},async(req,reply)=>{
    const user=authorized(req,reply);if(!user)return;
    const {device,subscription:raw}=req.body||{},subscription=normalizeSubscription(raw);
    if(!validDevice(device)||!subscription)return reply.code(400).send({error:"Invalid notification subscription"});
    keys();
    const existing=records().filter(r=>r.user===user.id&&r.device!==device&&r.subscription.endpoint!==subscription.endpoint);
    if(existing.length>=5)return reply.code(409).send({error:"Notification device limit reached"});
    // A browser subscription belongs to only one signed-in account.
    db.pushSubscriptions=records().filter(r=>r.subscription.endpoint!==subscription.endpoint&&!(r.user===user.id&&r.device===device));
    db.pushSubscriptions.push({user:user.id,device,nonce:sessionNonce(req),subscription});
    save();return {ok:true};
  });
  fastify.post("/api/push/sync",{bodyLimit:8192},async(req,reply)=>{
    const user=authorized(req,reply);if(!user)return;
    const {device,endpoint}=req.body||{};
    if(!validDevice(device)||!validPushEndpoint(endpoint))return reply.code(400).send({error:"Invalid notification device"});
    const row=records().find(r=>r.subscription.endpoint===endpoint);
    if(!row)return {enabled:false};
    if(row.user!==user.id){
      // Require both the secret subscription endpoint and device id to detach a stale shared-device subscription.
      if(row.device===device)removeWhere(r=>r===row);
      return {enabled:false};
    }
    if(row.device!==device)return {enabled:false};
    const nonce=sessionNonce(req);if(row.nonce!==nonce){row.nonce=nonce;save();}
    return {enabled:true};
  });
  fastify.post("/api/push/unsubscribe",{bodyLimit:8192},async(req,reply)=>{
    const user=authorized(req,reply);if(!user)return;
    const {device}=req.body||{};if(!validDevice(device))return reply.code(400).send({error:"Invalid notification device"});
    removeWhere(r=>r.user===user.id&&r.device===device);return {ok:true};
  });
  function logout(user,nonce,device){if(user)removeWhere(r=>r.user===user.id&&(r.nonce===nonce||(validDevice(device)&&r.device===device)));}
  function removeUser(id){removeWhere(r=>r.user===id);}
  const pending=new Set();
  async function notify(ids,kind,tag){
    if(db.maintenance||!["message","call","group-message","group-call"].includes(kind)||!db.pushKeys)return;
    const recipients=new Set(ids);
    const targets=records().filter(r=>recipients.has(r.user)&&!isSuspended(r.user)&&validPushEndpoint(r.subscription.endpoint));
    // Bounded in-flight work: push delivery never blocks messaging or calls.
    await Promise.allSettled(targets.map(async row=>{
      if(pending.size>=40||pending.has(row.subscription.endpoint+"|"+tag))return;
      const key=row.subscription.endpoint+"|"+tag;pending.add(key);
      try{
        await transport.sendNotification(row.subscription,JSON.stringify({kind,tag}),{
          TTL:kind.includes("call")?45:3600,urgency:kind.includes("call")?"high":"normal",timeout:6000,
          vapidDetails:{subject:"https://boberts-browser-bfdecmemfbfaf8aw.canadacentral-01.azurewebsites.net",...db.pushKeys}
        });
      }catch(e){
        if(e?.statusCode===404||e?.statusCode===410)removeWhere(r=>r===row);
      }finally{pending.delete(key);}
    }));
  }
  return {notify,logout,removeUser};
}

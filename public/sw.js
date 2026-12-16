importScripts("/controller/controller.sw.js");

function restrictedPage(message) {
  const escaped=String(message).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Access restricted</title><style>html{color-scheme:light dark;font:16px system-ui}body{margin:0;display:grid;min-height:100vh;place-items:center}main{max-width:420px;margin:20px;padding:26px;border:1px solid #8392a544;border-radius:18px}h1{font-size:22px}p{white-space:pre-wrap;overflow-wrap:anywhere}</style><main><h1>Access restricted</h1><p>'+escaped+'</p><p>Go back using the browser controls.</p></main></html>',{status:403,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'"}});
}
function navigationError(context="Website navigation",status=502) {
  const safety=context==="Safety check";
  const message=safety?"Safety check unavailable. Please try again.":"The website could not be loaded. Try reloading or going back.";
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unable to open website</title><style>html{color-scheme:light dark;font:16px system-ui}body{margin:0;display:grid;place-items:center;min-height:100vh}main{max-width:420px;margin:20px;padding:26px;border:1px solid #8392a544;border-radius:18px}h1{font-size:22px}p{line-height:1.5}button{background:#285ab0;color:white;border:0;border-radius:8px;padding:10px 16px;font:600 14px system-ui;cursor:pointer}</style><main><h1>Unable to open website</h1><p>'+message+'</p><form method="post" action="/api/feedback"><input type="hidden" name="type" value="error"><input type="hidden" name="context" value="'+(safety?"Safety check":"Website navigation")+'"><input type="hidden" name="text" value=""><button type="submit">Report Error</button></form></main></html>',{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'self'"}});
}
async function routeNavigation(event) {
  try {
    const response=await $scramjetController.route(event);
    // A document-level server failure is an error screen, not a normal browsing control.
    if(response.status>=500&&response.status<=599)return navigationError("Website navigation",response.status);
    return response;
  }catch{return navigationError();}
}
async function checkedNavigation(event) {
  const request=event.request, outer=new URL(request.url);
  // Controller 0.1.0 uses /~/sj/<controller id>/<frame id>/<encoded URL>.
  // Retain the legacy prefix for older controlled tabs. Keep the frame's
  // complete prefix on safe-search redirects rather than orphaning the request.
  const match=outer.pathname.match(/^(\/\~\/sj\/[a-z0-9]+\/[a-z0-9]+\/)(.+)$/i)
    ||outer.pathname.match(/^(\/scramjet\/)(.+)$/);
  if(!match)return navigationError("Safety check",403);
  const prefix=match[1];
  let target;
  try{target=new URL(decodeURIComponent(match[2]));}catch{return navigationError("Safety check",403);}
  if(!["http:","https:"].includes(target.protocol))return routeNavigation(event);
  try {
    const response=await fetch(new URL("/api/site-check",self.location.origin),{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify({url:target.href})});
    if(!response.ok)return navigationError("Safety check",403);
    const decision=await response.json();
    if(decision.blocked===true)return restrictedPage(decision.message||"No Beykert!");
    if(decision.blocked!==false)return navigationError("Safety check",403);
    if(typeof decision.url==="string"&&decision.url!==target.href&&request.method==="GET"){
      const next=new URL(decision.url);
      if(!["http:","https:"].includes(next.protocol))return navigationError("Safety check",403);
      return Response.redirect(new URL(prefix+encodeURIComponent(next.href),self.location.origin),302);
    }
    return routeNavigation(event);
  }catch{return navigationError("Safety check",403);}
}

self.addEventListener("fetch", (event) => {
  if ($scramjetController.shouldRoute(event)) {
    const request=event.request;
    if(request.mode==="navigate"||request.destination==="document"||request.destination==="iframe"){
      event.respondWith(checkedNavigation(event));
    }else event.respondWith($scramjetController.route(event));
  }
});


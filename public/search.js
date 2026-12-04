"use strict";
function normalizeDestination(value, origin = location.origin) {
 let url=new URL(value);
 for(let i=0;i<4&&url.origin===origin&&url.pathname.startsWith("/scramjet/");i++){
   const decoded=decodeURIComponent(url.pathname.slice("/scramjet/".length));
   url=new URL(decoded);
 }
 if(!["http:","https:"].includes(url.protocol)||url.origin===origin)throw Error("Invalid external destination");
 return url.href;
}
function search(input, template) {
 let url;
 try {url=new URL(input);} catch {
   try {const candidate=new URL("https://"+input);if(candidate.hostname.includes(".")&&!/\s/.test(input))url=candidate;} catch {}
 }
 return normalizeDestination(url?url.href:template.replace("%s",encodeURIComponent(input)));
}

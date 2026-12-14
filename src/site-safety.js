import { Resolver } from "node:dns/promises";
export const familyDns = ["1.1.1.3", "1.0.0.3"];
const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]+$/i;
const configured = (process.env.BLOCKED_DOMAINS || "").split(/[\s,]+/).map(x=>x.toLowerCase().replace(/\.$/,"")).filter(x=>domainPattern.test(x));
export const blockedDomains = [...new Set(["example.com", ...configured])];
export function blockedHostname(name) {
  const host = name.toLowerCase().replace(/\.$/,"");
  return blockedDomains.some(domain=>host===domain||host.endsWith("."+domain));
}
export const hostnameBlacklist = blockedDomains.map(domain=>new RegExp("(?:^|\\.)"+domain.replaceAll(".","\\.")+"\\.?$","i"));
const resolver = new Resolver({timeout:1000,tries:1});
resolver.setServers(familyDns);
export async function siteBlocked(url) {
  const parsed=new URL(url);
  if(!["http:","https:"].includes(parsed.protocol))return true;
  if(blockedHostname(parsed.hostname))return true;
  const results=await Promise.allSettled([resolver.resolve4(parsed.hostname),resolver.resolve6(parsed.hostname)]);
  return results.some(r=>r.status==="fulfilled"&&r.value.some(ip=>ip==="0.0.0.0"||ip==="::"));
}

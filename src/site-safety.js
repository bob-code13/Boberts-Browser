import { Resolver } from "node:dns/promises";
export const familyDns = ["1.1.1.3", "1.0.0.3"];
export const DEFAULT_BLOCK_MESSAGE = "No Beykert!";
const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const configured = (process.env.BLOCKED_DOMAINS || "").split(/[\s,]+/).map(x=>x.toLowerCase().replace(/\.$/,"")).filter(x=>domainPattern.test(x));
export const blockedDomains = [...new Set(["example.com", ...configured])];
const regexFor = domain=>new RegExp("(?:^|\\.)"+domain.replaceAll(".","\\.")+"\\.?$","i");
// Keep this array identity stable: Wisp reads its configured hostname blacklist on connection.
export const hostnameBlacklist = blockedDomains.map(regexFor);
let rules=[];
const normalizeWords = value => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/\s+/g," ");
export function normalizeRule(type,value,message) {
  if(typeof value!=="string"||value.length>253||typeof message!=="string"||message.length>300)throw Error("Invalid rule or message.");
  let normalized;
  if(type==="domain") {
    const raw=value.trim();
    const parsed=new URL(/^https?:\/\//i.test(raw)?raw:"https://"+raw);
    if(parsed.username||parsed.password||!["http:","https:"].includes(parsed.protocol))throw Error("Enter a website domain.");
    normalized=parsed.hostname.toLowerCase().replace(/\.$/,"").replace(/^www\./,"");
    if(!domainPattern.test(normalized))throw Error("Enter a valid website domain.");
  }else if(type==="keyword"){
    normalized=normalizeWords(value);
    if(!normalized||normalized.length>100)throw Error("Enter a keyword or phrase (up to 100 characters).");
  }else throw Error("Invalid rule type.");
  return {type,value:normalized,message:message.trim()||DEFAULT_BLOCK_MESSAGE};
}
export function setSiteRules(items) {
  rules=Array.isArray(items)?items.flatMap(item=>{try{return [normalizeRule(item.type,item.value,item.message)];}catch{return [];}}):[];
  hostnameBlacklist.splice(0,hostnameBlacklist.length,...[...new Set([...blockedDomains,...rules.filter(r=>r.type==="domain").map(r=>r.value)])].map(regexFor));
}
const matchesDomain=(host,domain)=>host===domain||host.endsWith("."+domain);
export function blockedHostname(name) {
  const host=name.toLowerCase().replace(/\.$/,"");
  return hostnameBlacklist.some(re=>re.test(host));
}
export function configuredNotice(url,input="") {
  const parsed=new URL(url),host=parsed.hostname.toLowerCase().replace(/\.$/,"");
  const domain=rules.filter(r=>r.type==="domain"&&matchesDomain(host,r.value)).sort((a,b)=>b.value.length-a.value.length)[0];
  if(domain)return domain.message;
  if(blockedHostname(host))return DEFAULT_BLOCK_MESSAGE;
  const searches=[input,...["q","query","search","search_query","p","text"].flatMap(key=>parsed.searchParams.getAll(key))].filter(t=>typeof t==="string");
  const mentionedHosts=searches.flatMap(t=>t.toLowerCase().match(/(?:[a-z0-9-]+\.)+[a-z0-9-]+/g)||[]);
  const mentioned=rules.filter(r=>r.type==="domain"&&mentionedHosts.some(h=>matchesDomain(h,r.value))).sort((a,b)=>b.value.length-a.value.length)[0];
  if(mentioned)return mentioned.message;
  const terms=searches.map(t=>" "+normalizeWords(t)+" ");
  const hit=rules.filter(r=>r.type==="keyword"&&terms.some(t=>t.includes(" "+r.value+" "))).sort((a,b)=>b.value.length-a.value.length)[0];
  return hit?.message||null;
}
const resolver = new Resolver({timeout:1000,tries:1});
resolver.setServers(familyDns);
export async function siteDecision(url,input="") {
  const parsed=new URL(url);
  if(!["http:","https:"].includes(parsed.protocol))return {blocked:true,message:DEFAULT_BLOCK_MESSAGE};
  const message=configuredNotice(url,input);
  if(message)return {blocked:true,message};
  const results=await Promise.allSettled([resolver.resolve4(parsed.hostname),resolver.resolve6(parsed.hostname)]);
  const blocked=results.some(r=>r.status==="fulfilled"&&r.value.some(ip=>ip==="0.0.0.0"||ip==="::"));
  return blocked?{blocked:true,message:DEFAULT_BLOCK_MESSAGE}:{blocked:false};
}
export async function siteBlocked(url){return (await siteDecision(url)).blocked;}

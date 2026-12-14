import { Resolver } from "node:dns/promises";
export const familyDns = ["1.1.1.3", "1.0.0.3"];
export const DEFAULT_BLOCK_MESSAGE = "No Beykert!";
// Narrow explicit-intent words/phrases; avoid blocking ordinary medical terms on their own.
const explicitTerms = [
  "porn", "pornography", "porno", "pornographic", "xxx", "nsfw", "hentai", "erotica",
  "sex videos", "sex video", "sex clips", "adult videos", "adult movies", "adult content",
  "nude photos", "nude pictures", "nude images", "nudes", "naked women", "naked men",
  "naked girls", "naked boys", "explicit images", "explicit videos", "sexual videos",
  "hardcore porn", "softcore porn", "onlyfans leaks", "rule 34"
];
const explicitDomains = ["pornhub.com","xvideos.com","xnxx.com","xhamster.com","redtube.com","youporn.com","tube8.com","spankbang.com","brazzers.com","onlyfans.com"];

const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const configured = (process.env.BLOCKED_DOMAINS || "").split(/[\s,]+/).map(x=>x.toLowerCase().replace(/\.$/,"")).filter(x=>domainPattern.test(x));
export const blockedDomains = [...new Set(["example.com", ...configured, ...explicitDomains])];
const regexFor = domain=>new RegExp("(?:^|\\.)"+domain.replaceAll(".","\\.")+"\\.?$","i");
// Keep this array identity stable: Wisp reads its configured hostname blacklist on connection.
export const hostnameBlacklist = blockedDomains.map(regexFor);
let rules=[];
const normalizeWords = value => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/\s+/g," ");
// Normalize evasive spellings only for explicit-content detection, leaving normal admin
// keyword matching and ordinary all-numeric queries unchanged.
function explicitWords(value) {
  const substitutions={"0":"o","1":"i","3":"e","4":"a","5":"s","7":"t","8":"b","@":"a","$":"s"};
  let text=value.normalize("NFKD").toLowerCase().replace(/[\p{M}\p{Cf}]/gu,"");
  text=text.replace(/[@$]/g,c=>substitutions[c]);
  // Join runs of separated single letters/digits before de-obfuscating them.
  text=text.replace(/(?<![a-z0-9])(?:[a-z0-9][\s._*\-]+){2,}[a-z0-9](?![a-z0-9])/g,part=>part.replace(/[\s._*\-]+/g,""));
  text=text.replace(/[a-z0-9]+/g,word=>/[a-z]/.test(word)?word.replace(/[0134578]/g,c=>substitutions[c]):word);
  return normalizeWords(text);
}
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
  if(hit)return hit.message;
  // Also check named adult destinations in search text and encoded URL paths.
  if(mentionedHosts.some(h=>explicitDomains.some(d=>matchesDomain(h,d))))return DEFAULT_BLOCK_MESSAGE;
  let pathname=parsed.pathname;
  try { pathname=decodeURIComponent(pathname); } catch {}
  const checks=[...searches,pathname].flatMap(text=>[" "+normalizeWords(text)+" "," "+explicitWords(text)+" "]);
  return explicitTerms.some(term=>checks.some(text=>text.includes(" "+term+" ")))?DEFAULT_BLOCK_MESSAGE:null;
}
// Keep the default search provider on its dedicated strict-safe host. Google and Bing
// query parameters are best-effort and are not a replacement for provider-enforced DNS restrictions.
export function safeSearchURL(url) {
  const parsed=new URL(url), host=parsed.hostname.toLowerCase().replace(/\.$/,"");
  if(["duckduckgo.com","www.duckduckgo.com","html.duckduckgo.com","lite.duckduckgo.com","safe.duckduckgo.com"].includes(host)){
    if(host!=="html.duckduckgo.com"&&host!=="lite.duckduckgo.com")parsed.hostname="safe.duckduckgo.com";
    parsed.searchParams.set("kp","1");
  }else if(/^(?:www\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host)&&(/^\/(?:search|images|webhp)(?:\/|$)/.test(parsed.pathname)||parsed.searchParams.has("q"))){
    parsed.searchParams.set("safe","active");
  }else if(/^(?:www\.)?bing\.com$/.test(host)&&(/^\/(?:search|images|videos)(?:\/|$)/.test(parsed.pathname)||parsed.searchParams.has("q"))){
    parsed.searchParams.set("adlt","strict");
  }
  return parsed.href;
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
  if(blocked)return {blocked:true,message:DEFAULT_BLOCK_MESSAGE};
  const safe=safeSearchURL(parsed.href);
  return safe===parsed.href?{blocked:false}:{blocked:false,url:safe};
}
export async function siteBlocked(url){return (await siteDecision(url)).blocked;}



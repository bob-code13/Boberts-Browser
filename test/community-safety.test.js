import test from "node:test";
import assert from "node:assert/strict";
import {moderateImage} from "../src/image-moderation.js";
import {blockedHostname,hostnameBlacklist,siteBlocked,normalizeRule,setSiteRules,configuredNotice,safeSearchURL} from "../src/site-safety.js";
const jpeg="data:image/jpeg;base64,/9j/2Q==";
const env={CONTENT_SAFETY_ENDPOINT:"https://test.cognitiveservices.azure.com",CONTENT_SAFETY_KEY:"test"};
const scores=["Hate","SelfHarm","Sexual","Violence"].map(category=>({category,severity:0}));
test("no attachment requires no scanner",async()=>assert.equal(await moderateImage(null),null));
test("valid response accepts safe JPEG bytes",async()=>{
  const result=await moderateImage(jpeg,async(url,request)=>{
    assert.match(url.href,/contentsafety\/image:analyze/);assert.equal(JSON.parse(request.body).image.content,"/9j/2Q==");
    return {ok:true,json:async()=>({categoriesAnalysis:scores})};
  },env);
  assert.equal(result,"/9j/2Q==");
});
test("unsafe, missing and unavailable moderation all fail closed",async()=>{
  for(const response of [{ok:false},{ok:true,json:async()=>({categoriesAnalysis:scores.slice(1)})},{ok:true,json:async()=>({categoriesAnalysis:scores.map(s=>({...s,severity:s.category==="Sexual"?2:0}))})}])
    await assert.rejects(moderateImage(jpeg,async()=>response,env),/No Beykert!/);
  await assert.rejects(moderateImage(jpeg,fetch,{}),/No Beykert!/);
  await assert.rejects(moderateImage("data:image/svg+xml;base64,AAAA",fetch,env),/No Beykert!/);
});
test("configured domain matcher respects label boundaries",async()=>{
  assert.equal(blockedHostname("sub.example.com."),true);
  assert.equal(blockedHostname("notexample.com"),false);
  assert.equal(hostnameBlacklist.some(re=>re.test("sub.example.com.")),true);
  assert.equal(await siteBlocked("https://example.com/test"),true);
  assert.equal(await siteBlocked("file:///etc/passwd"),true);
});


test("custom rules update live and honor word/domain boundaries",()=>{
  const original=hostnameBlacklist;
  const domain=normalizeRule("domain","https://www.Example.org/a","Domain blocked");
  const phrase=normalizeRule("keyword","Test Phrase","Keyword blocked");
  setSiteRules([domain,phrase]);
  assert.equal(hostnameBlacklist,original);
  assert.equal(blockedHostname("sub.example.org"),true);
  assert.equal(blockedHostname("notexample.org"),false);
  assert.equal(configuredNotice("https://sub.example.org"),"Domain blocked");
  assert.equal(configuredNotice("https://search.invalid/?q=example.org+news"),"Domain blocked");
  assert.equal(configuredNotice("https://search.invalid/?q=notexample.org+news"),null);
  assert.equal(configuredNotice("https://search.invalid/?q=TEST+phrase"),"Keyword blocked");
  assert.equal(configuredNotice("https://search.invalid/?q=contest+phrase"),null);
  assert.equal(configuredNotice("https://search.invalid/","test-phrase"),"Keyword blocked");
  setSiteRules([]);
  assert.equal(blockedHostname("example.org"),false);
  assert.equal(blockedHostname("example.com"),true);
});


test("default explicit-intent filtering works without admin rules",()=>{
  setSiteRules([]);
  assert.equal(configuredNotice("https://search.invalid/?q=porn"),"No Beykert!");
  assert.equal(configuredNotice("https://search.invalid/?q=P0rn"),"No Beykert!");
  assert.equal(configuredNotice("https://search.invalid/?q=p.0.r.n"),"No Beykert!");
  assert.equal(configuredNotice("https://search.invalid/?q=p+o+r+n"),"No Beykert!");
  assert.equal(configuredNotice("https://search.invalid/?q=p%EF%BD%8Frn"),"No Beykert!");
  assert.equal(configuredNotice("https://search.invalid/","P0rn"),"No Beykert!");
  assert.equal(configuredNotice("https://search.invalid/?q=p%E2%80%8Born"),"No Beykert!");
  assert.equal(configuredNotice("https://search.invalid/?q=popcorn"),null);
  assert.equal(configuredNotice("https://search.invalid/?q=2026"),null);
  assert.equal(configuredNotice("https://search.invalid/?q=NUDE+PHOTOS"),"No Beykert!");
  assert.equal(configuredNotice("https://search.invalid/?q=sexual+health"),null);
  assert.equal(configuredNotice("https://search.invalid/?q=biology"),null);
  assert.equal(configuredNotice("https://search.invalid/porn"),"No Beykert!");
  assert.equal(blockedHostname("sub.pornhub.com"),true);
  assert.equal(blockedHostname("notpornhub.com"),false);
});

test("safe search destinations override unsafe settings",()=>{
 const duck=new URL(safeSearchURL("https://duckduckgo.com/?q=biology&kp=-2"));
 assert.equal(duck.hostname,"safe.duckduckgo.com");assert.equal(duck.searchParams.get("kp"),"1");
 const google=new URL(safeSearchURL("https://www.google.com/search?q=biology&safe=off"));
 assert.equal(google.searchParams.get("safe"),"active");
 const bing=new URL(safeSearchURL("https://www.bing.com/search?q=biology"));
 assert.equal(bing.searchParams.get("adlt"),"strict");
 assert.equal(safeSearchURL("https://example.org/path?a=1"),"https://example.org/path?a=1");
 assert.equal(safeSearchURL(duck.href),duck.href);
});


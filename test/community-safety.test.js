import test from "node:test";
import assert from "node:assert/strict";
import {moderateImage} from "../src/image-moderation.js";
import {blockedHostname,hostnameBlacklist,siteBlocked} from "../src/site-safety.js";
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

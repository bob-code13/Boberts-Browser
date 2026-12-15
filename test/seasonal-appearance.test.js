import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolveSeason,SEASONS} from "../public/seasonal.js";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const css=read("public/seasonal.css");
function luminance(color){
 const rgb=color.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
test("season preview is temporary, opt-out wins, invalid preview uses calendar",()=>{
 const now=new Date(2026,11,14,12);
 assert.equal(resolveSeason(true,"auto",now),"christmas");
 assert.equal(resolveSeason(false,"christmas",now),"");
 for(const season of SEASONS)assert.equal(resolveSeason(true,season,now),season);
 assert.equal(resolveSeason(true,"invalid",new Date(2026,5,1)),"");
 assert.match(read("public/seasonal.js"),/sessionStorage\.setItem\(PREVIEW_KEY/);
 assert.match(read("public/settings.html"),/id="seasonal-preview"/);
});
test("every holiday palette has readable action buttons and light and dark card text",()=>{
 for(const season of SEASONS){
  // Thanksgiving and autumn intentionally share the harvest palette.
  const key=season==="thanksgiving"?"autumn":season;
  const body=css.match(new RegExp("html\\[data-bb-season="+key+"\\]\\{([^}]+)\\}"))[1];
  const get=name=>body.match(new RegExp("--holiday-"+name+":(#[a-fA-F0-9]{6})"))[1];
  assert.ok(contrast(get("main"),"#ffffff")>=4.5,season+" action");
  assert.ok(contrast(get("ink"),get("card"))>=4.5,season+" light card");
  assert.ok(contrast(get("dark-ink"),get("dark-card"))>=4.5,season+" dark card");
 }
});
test("holiday artwork stays out of interactive content and browser games are untouched",()=>{
 assert.match(css,/\.seasonal-scene\{display:none\}/);
 assert.match(css,/pointer-events:none/);
 assert.match(css,/not\(\.in-call\):not\(\.call-only\)/);
 assert.match(css,/data-bb-season\]\[data-bb-theme=dark/);
 assert.match(css,/data-bb-season=christmas[\s\S]*seasonal-object/);
 assert.match(read("public/seasonal.js"),/scene\.setAttribute\("aria-hidden","true"\)/);
 assert.match(read("public/seasonal.js"),/new MutationObserver/);
 assert.match(read("public/design-system.js"),/seasonal\.css\?v=5/);
 assert.match(read("src/accounts.js"),/path === "\/seasonal\.css" \|\| path === "\/seasonal\.js"/);
});

test("seasonal new-tab layout retains the full-width footer and single focus indicator",()=>{
 assert.match(css,/grid-template-rows:minmax\(min-content,1fr\) auto/);
 assert.match(css,/\.tab-home > \.tab-home-footer\{[^}]*width:100%/);
 assert.match(css,/\.search-box:focus-within\{[^}]*outline:2px solid var\(--bb-focus\)/);
 assert.match(css,/\.search-box input:focus-visible\{[^}]*outline:none/);
 assert.match(css,/url\("\/christmas-garland\.webp\?v=1"\)/);
 assert.ok(readFileSync(new URL("../public/christmas-garland.webp",import.meta.url)).length>1000);
 assert.match(css,/data-bb-season=christmas\] \.seasonal-object\{display:none\}/);
 assert.doesNotMatch(css,/:is\(\.hero,\.tab-home-inner,\.tab-home-footer\)/);
});

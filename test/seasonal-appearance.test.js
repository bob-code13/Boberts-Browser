import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {startSeasonal} from "../public/seasonal.js";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("normal light, dark and system themes remain without any automatic seasonal loading",()=>{
 const js=read("public/design-system.js");
 assert.match(js,/prefers-color-scheme: dark/);
 assert.match(js,/localStorage\.getItem\("bb-theme"\)/);
 assert.match(js,/root\.dataset\.bbTheme=/);
 assert.doesNotMatch(js,/seasonal\.css|seasonal\.js|startSeasonal/);
 const settings=read("public/settings.html");
 for(const value of ["auto","light","dark"])assert.ok(settings.includes('value="'+value+'"'));
 assert.doesNotMatch(settings,/seasonal-theme|seasonal-preview/);
 assert.doesNotMatch(read("public/credits.html"),/seasonal\.css|seasonal\.js|startSeasonal/);
 assert.doesNotMatch(read("public/seasonal.css"),/data-bb-season|background-image/);
});
test("cached callers remove and never activate seasonal decorations",()=>{
 const original=globalThis.document;
 const scene={removed:false,remove(){this.removed=true}};
 globalThis.document={documentElement:{dataset:{bbSeason:"christmas",bbTheme:"dark"}},querySelectorAll:selector=>{assert.equal(selector,".seasonal-scene");return [scene]}};
 try{
  startSeasonal();
  assert.equal(globalThis.document.documentElement.dataset.bbSeason,undefined);
  assert.equal(globalThis.document.documentElement.dataset.bbTheme,"dark");
  assert.equal(scene.removed,true);
 }finally{if(original===undefined)delete globalThis.document;else globalThis.document=original}
});

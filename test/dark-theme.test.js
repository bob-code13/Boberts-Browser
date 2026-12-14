import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const css=readFileSync(new URL("../public/bobert.css",import.meta.url),"utf8");
const native=css.split("/* Native dark appearance:")[1];
const tokenBlock=native.match(/html\[data-bb-theme=dark\]\s*\{([^}]+)\}/)[1];
const tokens=Object.fromEntries([...tokenBlock.matchAll(/(--bb-[\w-]+):\s*(#[\da-f]{6})\s*;/gi)].map(m=>[m[1],m[2]]));
function luminance(hex){
  assert.match(hex,/^#[0-9a-f]{6}$/i);
  return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((n,c,i)=>n+c*[.2126,.7152,.0722][i],0);
}
function contrast(a,b){const [lo,hi]=[luminance(a),luminance(b)].sort((a,b)=>a-b);return (hi+.05)/(lo+.05)}
test("dark theme text and controls meet 4.5:1 contrast targets",()=>{
  for(const bg of ["page","bg","soft","field","hover"]){
    for(const fg of ["text","sub","link","soft-text","error","success"]){
      const ratio=contrast(tokens["--bb-"+fg],tokens["--bb-"+bg]);
      assert.ok(ratio>=4.5,fg+" on "+bg+": "+ratio.toFixed(2));
    }
  }
  for(const bg of ["action","danger"])assert.ok(contrast(tokens["--bb-action-text"],tokens["--bb-"+bg])>=4.5);
});
test("dark theme avoids blanket section painting and themes assistant and sender bubbles",()=>{
  assert.doesNotMatch(css,/html\[data-bb-theme=dark\] body\.bb-app section[,\{]/);
  assert.match(native,/\.bubble:not\(\.mine\)\)\{background:transparent/);
  assert.match(native,/\.bubble\.mine\{background:var\(--bb-soft\);color:var\(--bb-text\)/);
  assert.match(native,/\.msg\.mine\{background:var\(--bb-action\);color:var\(--bb-action-text\)/);
});

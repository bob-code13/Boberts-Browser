import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("normal browser chrome has feedback but no persistent error report buttons",()=>{
  assert.doesNotMatch(read("public/index.html"),/id="report-website-error"/);
  assert.doesNotMatch(read("public/index.js"),/getElementById\("report-website-error"\)/);
  const shared=read("public/design-system.js");
  const menu=shared.match(/tools\.append\(notify,settings[^;]+/)[0];
  assert.match(menu,/User Feedback/);
  assert.doesNotMatch(menu,/Report Error/);
  assert.match(read("public/index.js"),/report\.textContent="Report Error"/);
});
test("home dark palette stays scoped and provides readable foregrounds",()=>{
  const css=read("public/bobert.css"),home=css.split("/* Homepage-only dark treatment;")[1];
  assert.ok(home);
  const colors=Object.fromEntries([...home.matchAll(/(--bb-home-[\w-]+):(#[\da-f]{6})/gi)].map(m=>[m[1],m[2]]));
  const lum=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((n,c,i)=>n+c*[.2126,.7152,.0722][i],0);
  for(const fg of ["ink","muted"])for(const bg of ["canvas","chrome","control","hover","strip"]){
    const a=lum(colors["--bb-home-"+fg]),b=lum(colors["--bb-home-"+bg]);
    assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,fg+" on "+bg);
  }
  assert.doesNotMatch(home,/body\.bb-(?:admin|gpt|messages|community|settings|calls)\b/);
});

test("original account and profile button styles are not overridden by homepage polish",()=>{
  const css=read("public/bobert.css");
  const tail=css.split("/* Original account button styling,")[1];
  assert.ok(tail);
  assert.doesNotMatch(tail,/\.account-row-actions button\{[^}]*background:/);
  assert.doesNotMatch(tail,/\.profile-menu :is\(a,button/);
  assert.doesNotMatch(tail,/\.navigation-bar>\.chrome-button:not\(:disabled\)/);
  const row=read("src/accounts.js").match(/<div class="account-row-actions">.*?<\/div>/)[0];
  assert.match(row,/<button class="danger" type="submit">Delete<\/button>/);
  assert.match(row,/class="danger reset-trigger"/);
  assert.ok(row.indexOf(">Delete<")<row.indexOf(">Reset password<"));
});

test("account actions stay on one row without changing button appearance",()=>{
  const css=read("public/bobert.css");
  const row=css.match(/\.account-row-actions\{([^}]+)\}/)[1];
  assert.match(row,/flex-wrap:nowrap/);
  assert.match(row,/width:max-content/);
  const btn=css.match(/\.account-row-actions button\{([^}]+)\}/)[1];
  assert.doesNotMatch(btn,/background:|color:|padding:|font:|border-radius:/);
  assert.match(css,/\.account-table-scroll\{[^}]*overflow-x:auto/);
  assert.match(css,/#accounts-table :is\(th,td\):nth-child\(4\)\{white-space:nowrap/);
  assert.match(read("src/accounts.js"),/class="account-table-scroll" role="region" aria-label="Accounts table" tabindex="0"/);
});

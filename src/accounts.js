import { createHmac, timingSafeEqual, randomBytes, scryptSync } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { moderateImage, IMAGE_BODY_LIMIT, BLOCKED } from "./image-moderation.js";
import { normalizeRule, setSiteRules, siteDecision, DEFAULT_BLOCK_MESSAGE } from "./site-safety.js";
import { installFaceAuth } from "./face-auth.js";
import { installPushNotifications } from "./push-notifications.js";
import { proxyMonitor } from "./proxy-metrics.js";
import { createUsageWriter } from "./usage-writer.js";

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "rilanjia0001@mymail.lausd.net").trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const SESSION_SECRET = process.env.SESSION_SECRET || "";
const configured = ADMIN_PASSWORD.length >= 12 && SESSION_SECRET.length >= 32;
const cookieName = "bb_session";
const attempts = new Map();
const sessionLifetime = 4 * 60 * 60 * 1000; // Require sign-in again after four hours.
const idleTimeout = 30 * 60 * 1000; // Expire inactive sessions after 30 minutes.
const presenceWindow = 2 * 60 * 1000; // Active browser heartbeat window.
let maxConcurrentPeople = 5;
const activeSessions = new Map(); // One in-memory entry per signed-in browser session.
const dataFile = process.env.ACCOUNT_DATA_FILE || "/home/boberts-browser/accounts.json";
let db = { users: [], usage: {}, activity: [] };
try {
  db = JSON.parse(readFileSync(dataFile, "utf8"));
  if (!Array.isArray(db.users) || typeof db.usage !== "object" || !db.usage) throw new Error("Invalid account data");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
if (!Array.isArray(db.activity)) db.activity = [];
if (!Array.isArray(db.siteRules)) db.siteRules = [];
if (!Array.isArray(db.feedback)) db.feedback = [];
const reportContexts = new Set(["Browser", "Website navigation", "Safety check", "Messages", "Community Bulletin Board", "BobertGPT", "Calls", "Group calls", "Settings", "Apps", "Games", "Admin Dashboard", "Other"]);
const REPORT_LIMIT = 500;
db.maintenance = db.maintenance === true;
setSiteRules(db.siteRules);
if(Number.isInteger(db.maxConcurrentPeople)&&db.maxConcurrentPeople>=1&&db.maxConcurrentPeople<=10)maxConcurrentPeople=db.maxConcurrentPeople;
const usageWriter=createUsageWriter(()=>{
  mkdirSync(dirname(dataFile), { recursive: true });
  const temp = dataFile + ".tmp";
  writeFileSync(temp, JSON.stringify(db), { mode: 0o600 });
  renameSync(temp, dataFile);
});
function saveDb(){usageWriter.writeNow();}
export function flushPendingUsage(){usageWriter.flush();}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function cookies(header = "") {
  return Object.fromEntries(header.split(";").map((piece) => {
    const index = piece.indexOf("=");
    return index < 0 ? ["", ""] : [piece.slice(0, index).trim(), piece.slice(index + 1).trim()];
  }));
}
function signed(value) {
  return createHmac("sha256", SESSION_SECRET).update(value).digest("hex");
}
function suspendedUntil(id) {
  return Number(db.users.find(u=>u.id===id)?.suspendedUntil)||0;
}
function isSuspended(id) { return suspendedUntil(id)>Date.now(); }
function suspensionLabel(id) {return new Date(suspendedUntil(id)).toISOString().replace("T"," ").slice(0,16)+" UTC";}
function revokeSession(nonce) {
  const session=activeSessions.get(nonce);
  if(!session)return;
  activeSessions.delete(nonce);
  for(const socket of session.sockets||[])socket.destroy();
}
function revokeUser(id) {
  for(const [nonce,session] of activeSessions)if(session.id===id)revokeSession(nonce);
  if(db.usage[id])db.usage[id].last=0;
}
export function trackSessionSocket(req,socket) {
  if(!currentUser(req))return false;
  const session=activeSessions.get(sessionNonce(req));
  if(!session)return false;
  session.sockets||=new Set();session.sockets.add(socket);
  socket.once("close",()=>session.sockets.delete(socket));
  proxyMonitor.observe(socket);
  return true;
}
export function currentUser(req) {
  if (!configured || db.maintenance) return null;
  const token = cookies(req.headers.cookie)[cookieName];
  if (!token) return null;
  const [expiry, id, nonce, signature] = token.split(".");
  if (!expiry || !id || !nonce || !signature || !/^\d+$/.test(expiry) || !/^(admin|[a-f0-9]{32})$/.test(id) || !/^[a-f0-9]{32}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(signature)) return null;
  if (Number(expiry) <= Date.now()) return null;
  const expected = Buffer.from(signed(expiry + "." + id + "." + nonce), "hex");
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return null;
  const session = activeSessions.get(nonce);
  if (!session || session.id !== id || session.expires !== Number(expiry) || Date.now() - session.lastSeen > idleTimeout || isSuspended(id)) {
    revokeSession(nonce);
    return null;
  }
  if (id === "admin") return { id, name: "Robert Ilanjian", email: ADMIN_EMAIL, admin: true };
  const user = db.users.find((item) => item.id === id);
  return user ? { id, name: user.name, email: user.email, admin: false } : null;
}
export function authenticated(req) { return !!currentUser(req); }
function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || "").join("");
}
function cookieFor(id, method = "password") {
  const expires = Date.now() + sessionLifetime;
  const nonce = randomBytes(16).toString("hex");
  const value = expires + "." + id + "." + nonce;
  activeSessions.set(nonce, { id, expires, lastSeen: Date.now(), method });
  return cookieName + "=" + value + "." + signed(value) + "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=14400";
}
function sessionNonce(req) {
  return cookies(req.headers.cookie)[cookieName]?.split(".")[2];
}
function pruneSessions() {
  const now = Date.now();
  for (const [nonce, session] of activeSessions) {
    if (session.expires <= now || now - session.lastSeen > idleTimeout ||
        (session.id !== "admin" && (!db.users.some((user) => user.id === session.id)||isSuspended(session.id)))) {
      revokeSession(nonce);
    }
  }
}
function activePeople() {
  pruneSessions();
  const now = Date.now();
  return new Set([...activeSessions.values()]
    .filter((session) => now - session.lastSeen < presenceWindow)
    .map((session) => session.id));
}
function hashPassword(password, salt) {
  return scryptSync(password, salt, 32).toString("hex");
}
function validOrigin(req) {
  if (!req.headers.origin) return true;
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
}
function loginPage(message = "") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bobert's Browser — Web Browsing &amp; AI Assistant</title><meta name="description" content="Explore Bobert's Browser, a web-based browser featuring tabbed browsing, bookmarks, and BobertGPT AI assistance. Sign in to access your account."><link rel="canonical" href="https://boberts-browser-bfdecmemfbfaf8aw.canadacentral-01.azurewebsites.net/login"><meta property="og:type" content="website"><meta property="og:site_name" content="Bobert's Browser"><meta property="og:title" content="Bobert's Browser — Web Browsing &amp; AI Assistant"><meta property="og:description" content="Explore Bobert's Browser, a web-based browser featuring tabbed browsing, bookmarks, and BobertGPT AI assistance. Sign in to access your account."><meta property="og:url" content="https://boberts-browser-bfdecmemfbfaf8aw.canadacentral-01.azurewebsites.net/login"><meta property="og:image" content="https://boberts-browser-bfdecmemfbfaf8aw.canadacentral-01.azurewebsites.net/boberts-logo.png"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="Bobert's Browser — Web Browsing &amp; AI Assistant"><meta name="twitter:description" content="Explore Bobert's Browser, a web-based browser featuring tabbed browsing, bookmarks, and BobertGPT AI assistance. Sign in to access your account."><meta name="twitter:image" content="https://boberts-browser-bfdecmemfbfaf8aw.canadacentral-01.azurewebsites.net/boberts-logo.png"><link rel="icon" type="image/png" href="/boberts-logo.png?v=2"><link rel="stylesheet" href="/bobert.css?v=2"><script src="/design-system.js?v=8" defer></script></head><body class="bb-login"><main><img class="logo" src="/boberts-logo.png" alt="BB logo"><h1>Bobert's Browser</h1><p class="sub">Sign in to continue</p>${message ? '<p class="error" role="alert">' + escapeHtml(message) + '</p>' : ''}<form method="post" action="/login"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" required><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required><button type="submit">Sign in</button></form><div id="face-login-panel" hidden><p class="sub">Or use your enrolled webcam on this device.</p><button type="button" id="face-start">Sign in with face</button><video id="face-preview" autoplay playsinline muted hidden></video><p id="face-status" role="status"></p><button id="face-cancel" type="button" hidden>Cancel scan</button></div></main><script type="module" src="/face-login.js?v=3"></script></body></html>`;
}
function isOnline(id) {
  return activePeople().has(id);
}
function feedbackInbox() {
  const unread = db.feedback.filter(r=>!r.resolved).length;
  const rows = [...db.feedback].reverse().map(r=>`<article class="feedback-item" data-feedback-state="${r.resolved?"resolved":"open"}"><div class="feedback-meta"><strong>${r.type==="error"?"Error report":"User feedback"} · ${escapeHtml(r.context)}</strong><span>${r.resolved?"Resolved":"Open"}</span></div><p class="feedback-author">${escapeHtml(r.name)} · ${escapeHtml(r.email)} · <time datetime="${escapeHtml(r.created)}">${escapeHtml(r.created.replace("T"," ").slice(0,16))} UTC</time></p><p class="feedback-description">${escapeHtml(r.text||"No additional description.")}</p><form method="post" action="/admin/feedback"><input type="hidden" name="id" value="${escapeHtml(r.id)}"><button type="submit" name="action" value="${r.resolved?"reopen":"resolve"}" class="secondary">${r.resolved?"Reopen":"Mark resolved"}</button><button type="submit" name="action" value="delete" class="secondary" onclick="return confirm('Delete this report permanently?')">Delete</button></form></article>`).join("");
  return `<section id="feedback-inbox" data-admin-panel><div class="section-heading"><h2>Feedback &amp; error reports</h2><span class="metric-note">${unread} open · ${db.feedback.length} total</span></div><div class="feedback-toolbar"><label for="feedback-filter">Show</label><select id="feedback-filter"><option value="all">All reports</option><option value="open">Open reports</option><option value="resolved">Resolved reports</option></select><form class="feedback-refresh" method="get" action="/admin#feedback-inbox"><button class="secondary" type="submit">Refresh reports</button></form></div><div class="feedback-list">${rows}</div><p id="feedback-empty"${rows?" hidden":""}>No reports to show.</p></section>`;
}
function dashboard(message = "", defaultPanel = "overview") {
  const proxy = proxyMonitor.snapshot();
  const rows = db.users.map((u) => `<tr><td><button type="button" class="user-history" data-user-id="${u.id}" data-user-name="${escapeHtml(u.name)}">${escapeHtml(u.name)}</button></td><td>${escapeHtml(u.email)}</td><td><span class="status" data-user-id="${u.id}"><span class="status-dot ${isOnline(u.id) ? "online" : ""}"></span><span class="status-text">${isOnline(u.id) ? "Online" : "Offline"}</span></span></td><td class="usage-hours" data-user-id="${u.id}">${((db.usage[u.id]?.seconds || 0) / 3600).toFixed(2)} hours</td><td><div class="account-row-actions"><form method="post" action="/admin/delete" onsubmit="return confirm('Delete this account?')"><input type="hidden" name="id" value="${u.id}"><button class="danger" type="submit">Delete</button></form><button type="button" class="danger reset-trigger" data-reset-id="${u.id}" data-reset-name="${escapeHtml(u.name)}">Reset password</button><button type="button" class="secondary suspend-trigger" data-suspend-id="${u.id}" data-suspend-name="${escapeHtml(u.name)}">${isSuspended(u.id)?"Edit suspension":"End session"}</button></div>${isSuspended(u.id)?`<small class="suspension-note">Suspended until ${suspensionLabel(u.id)}</small><form method="post" action="/admin/suspend"><input type="hidden" name="id" value="${u.id}"><input type="hidden" name="action" value="lift"><button class="secondary">Lift suspension</button></form>`:""}</td></tr>`).join("");
  const siteRows = db.siteRules.map(rule=>`<div class="site-rule-row"><form method="post" action="/admin/site-rules"><input type="hidden" name="type" value="${escapeHtml(rule.type)}"><input type="hidden" name="value" value="${escapeHtml(rule.value)}"><div class="rule-label"><strong>${escapeHtml(rule.value)}</strong><small>${rule.type==="domain"?"Website":"Keyword"}</small></div><label>Message<input name="message" maxlength="300" value="${escapeHtml(rule.message)}" required></label><button type="submit">Save</button></form><form method="post" action="/admin/site-rules" onsubmit="return confirm('Remove this block rule?')"><input type="hidden" name="type" value="${escapeHtml(rule.type)}"><input type="hidden" name="value" value="${escapeHtml(rule.value)}"><input type="hidden" name="action" value="delete"><button type="submit" class="danger">Remove</button></form></div>`).join("");
  const adminHours = ((db.usage.admin?.seconds || 0) / 3600).toFixed(2);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Admin Dashboard — Bobert's Browser</title><link rel="icon" type="image/png" href="/boberts-logo.png?v=2"><link rel="stylesheet" href="/bobert.css?v=2"><link rel="stylesheet" href="/ui-refresh.css?v=3"><link rel="stylesheet" href="/admin-dashboard.css?v=1"><script src="/design-system.js?v=8" defer></script><script src="/admin-dashboard.js?v=1" defer></script></head><body class="bb-admin"><main><header><h1><img class="logo" src="/boberts-logo.png" alt="">Admin Dashboard</h1><div class="admin-actions"><a class="button secondary" href="/">Back to Browser</a><button type="button" id="add-user">＋ Add user</button><form class="emergency-form" method="post" action="/admin/maintenance" onsubmit="return confirm('Take the whole site offline and end every session? Your admin password will be required to reopen it.')"><button type="submit" class="danger emergency-stop">Emergency end site</button></form></div></header><nav class="admin-nav" aria-label="Admin dashboard sections" data-default-panel="${escapeHtml(defaultPanel)}">
  <a href="#overview">Overview</a><a href="#accounts-section">Accounts</a><a href="#site-rules">Restrictions</a><a href="#feedback-inbox">Feedback${db.feedback.filter(r=>!r.resolved).length?'<span class="admin-nav-count">'+db.feedback.filter(r=>!r.resolved).length+'</span>':""}</a><a href="#proxy-diagnostics">Diagnostics</a><a href="#capacity">Capacity</a>
</nav>
${message ? '<p class="message" role="alert">' + escapeHtml(message) + '</p>' : ''}
<div id="overview" data-admin-panel><div class="summary-grid" aria-label="Browser usage overview">
  <div class="metric"><span class="metric-label">People online</span><div class="metric-value" id="online-count">${activePeople().size} / ${maxConcurrentPeople}</div><span class="metric-note">Maximum ${maxConcurrentPeople} active accounts</span></div>
  <div class="metric"><span class="metric-label">Your usage</span><div class="metric-value" id="admin-usage">${adminHours} hours</div><span class="metric-note">Admin browsing time</span></div>
  <div class="metric"><span class="metric-label">Registered accounts</span><div class="metric-value">${db.users.length}</div><span class="metric-note">People with browser access</span></div>
</div></div>
<section id="proxy-diagnostics" data-admin-panel>
  <div class="section-heading"><h2>Proxy diagnostics</h2><span class="metric-note">Automatically updates every 30 seconds</span></div>
  <div class="summary-grid" aria-label="Proxy diagnostics">
    <div class="metric"><span class="metric-label">Active Wisp sockets</span><div class="metric-value" id="proxy-active">${proxy.active}</div><span class="metric-note">Observed by this server</span></div>
    <div class="metric"><span class="metric-label">Peak Wisp sockets</span><div class="metric-value" id="proxy-peak">${proxy.peak}</div><span class="metric-note">Since server startup</span></div>
    <div class="metric"><span class="metric-label">Average safety check</span><div class="metric-value" id="proxy-check">${proxy.siteCheckMeanMs===null?"—":proxy.siteCheckMeanMs+" ms"}</div><span class="metric-note">Last <span id="proxy-check-count">${proxy.siteCheckSamples}</span> checks (up to 50)</span></div>
    <div class="metric"><span class="metric-label">Accepted Wisp sockets</span><div class="metric-value" id="proxy-total">${proxy.accepted}</div><span class="metric-note">Since server startup</span></div>
    <div class="metric"><span class="metric-label">Process memory</span><div class="metric-value" id="proxy-memory">${Math.round(process.memoryUsage().rss/1048576)} MB</div><span class="metric-note">Node.js resident memory</span></div>
  </div>
  <p class="metric-note">Sockets are not people. These counters reset on restart and cannot see connections rejected by Azure before reaching the app. A safety check measures the website policy decision, not page load time.</p>
</section>
<section id="accounts-section" data-admin-panel><div class="section-heading"><h2>Accounts</h2><span class="metric-note">Automatically updates every 30 seconds</span></div><input id="account-search" type="search" placeholder="Search accounts by name or email" aria-label="Search accounts"><div class="account-table-scroll" role="region" aria-label="Accounts table" tabindex="0"><table id="accounts-table"><thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Status</th><th scope="col">Usage</th><th scope="col">Action</th></tr></thead><tbody>${rows || '<tr><td colspan="5">No accounts yet.</td></tr>'}</tbody></table></div></section>
${feedbackInbox()}
<section id="site-rules" data-admin-panel><div class="section-heading"><h2>Website &amp; keyword restrictions</h2><span class="metric-note">${db.siteRules.length} custom rules</span></div><p>Block a domain and its subdomains, or a keyword/phrase entered in the browser search bar. Choose the notice shown when a rule matches.</p><form class="site-rule-add" method="post" action="/admin/site-rules"><label>Rule type<select name="type"><option value="domain">Website</option><option value="keyword">Keyword / phrase</option></select></label><label>Website or keyword<input name="value" maxlength="253" placeholder="example.org or a phrase" required></label><label>Blocked message<input name="message" maxlength="300" value="${DEFAULT_BLOCK_MESSAGE}" required></label><button type="submit">Add rule</button></form><div class="site-rule-list">${siteRows || '<p>No custom restrictions yet.</p>'}</div><p class="metric-note">Existing family DNS filtering stays enabled. Keyword notices apply to Bobert’s address/search bar, not every search inside an external website.</p></section><section id="capacity" data-admin-panel><h2>Capacity</h2><form method="post" action="/admin/capacity"><label>Concurrent accounts (1–10)<input type="number" name="limit" min="1" max="10" value="${maxConcurrentPeople}" required></label><button>Save limit</button></form></section><dialog id="history-dialog" class="history-dialog"><button type="button" class="close-history" id="history-close">Close</button><h2 id="history-title">Account history</h2><p>Searches entered in the browser and websites opened through its navigation controls. In-page clicks and searches inside external websites may not appear.</p><table><thead><tr><th>Time</th><th>Type</th><th>Search or website</th></tr></thead><tbody id="history-body"></tbody></table></dialog><dialog id="reset-dialog" class="reset-dialog"><h2>Reset password</h2><p id="reset-name"></p><form method="post" action="/admin/reset-password"><input type="hidden" id="reset-id" name="id"><label for="reset-new-password">New password (8–256 characters)</label><input id="reset-new-password" type="password" name="password" minlength="8" maxlength="256" autocomplete="new-password" required><button type="submit">Save password</button><button type="button" class="cancel" id="reset-cancel">Cancel</button></form></dialog><dialog id="suspend-dialog" class="reset-dialog"><h2>End session</h2><p id="suspend-name"></p><form method="post" action="/admin/suspend"><input type="hidden" id="suspend-id" name="id"><label for="suspend-duration">Suspend access for</label><div class="suspend-fields"><input id="suspend-duration" name="duration" type="number" min="1" max="525600" value="30" required><select name="unit" aria-label="Duration unit"><option value="minutes">Minutes</option><option value="hours">Hours</option><option value="days">Days</option></select></div><p>Ends all sessions for this account immediately. Sign-in is restored automatically when the suspension expires.</p><button type="submit" class="danger">End session</button><button type="button" id="suspend-cancel" class="cancel">Cancel</button></form></dialog><dialog id="add-account-dialog" class="reset-dialog"><h2>Add an account</h2><form action="/admin/add" method="post"><label for="name">Full name</label><input id="name" name="name" maxlength="80" required><label for="email">Email</label><input id="email" type="email" name="email" maxlength="200" required><label for="password">Password (8+ characters)</label><input id="password" type="password" name="password" minlength="8" maxlength="256" autocomplete="new-password" required><button type="submit">Create account</button><button type="button" class="cancel" id="add-cancel">Cancel</button></form></dialog></main><script>
  const addDialog=document.getElementById("add-account-dialog");document.getElementById("add-user").onclick=()=>addDialog.showModal();document.getElementById("add-cancel").onclick=()=>addDialog.close();document.getElementById("account-search").oninput=e=>{const q=e.target.value.toLowerCase();document.querySelectorAll("#accounts-table tbody tr").forEach(row=>{row.hidden=!row.textContent.toLowerCase().includes(q)});};
  const suspendDialog=document.getElementById("suspend-dialog");
  document.querySelectorAll(".suspend-trigger").forEach(button=>button.addEventListener("click",()=>{
    document.getElementById("suspend-id").value=button.dataset.suspendId;
    document.getElementById("suspend-name").textContent="Suspend "+button.dataset.suspendName;
    suspendDialog.showModal();
  }));
  document.getElementById("suspend-cancel").onclick=()=>suspendDialog.close();
  const historyDialog = document.getElementById("history-dialog");
  document.getElementById("history-close").addEventListener("click", () => historyDialog.close());
  document.querySelectorAll(".user-history").forEach(button => button.addEventListener("click", async () => {
    document.getElementById("history-title").textContent = button.dataset.userName + " — Activity history";
    const body = document.getElementById("history-body");
    body.replaceChildren();
    const loading = document.createElement("tr"); loading.innerHTML = '<td colspan="3">Loading...</td>'; body.append(loading);
    historyDialog.showModal();
    try {
      const response = await fetch("/admin/history?id=" + encodeURIComponent(button.dataset.userId), {cache:"no-store"});
      if (!response.ok) throw new Error("Could not load history.");
      const events = await response.json();
      body.replaceChildren();
      if (!events.length) { const tr=document.createElement("tr");const td=document.createElement("td");td.colSpan=3;td.textContent="No activity recorded for this user yet.";tr.append(td);body.append(tr); }
      for (const event of events) {
        const tr=document.createElement("tr");
        for (const value of [new Date(event.at).toLocaleString(),event.type === "search" ? "Search" : "Website",event.value]) {
          const td=document.createElement("td");td.textContent=value;tr.append(td);
        }
        body.append(tr);
      }
    } catch(error) {body.replaceChildren();const tr=document.createElement("tr");const td=document.createElement("td");td.colSpan=3;td.textContent=error.message;tr.append(td);body.append(tr);}
  }));
  const resetDialog = document.getElementById("reset-dialog");
  document.querySelectorAll(".reset-trigger").forEach(button => button.addEventListener("click", () => {
    document.getElementById("reset-id").value = button.dataset.resetId;
    document.getElementById("reset-name").textContent = "Set a new password for " + button.dataset.resetName;
    resetDialog.showModal();
  }));
  document.getElementById("reset-cancel").addEventListener("click", () => resetDialog.close());
  async function refreshStatuses() {
    try {
      const response = await fetch("/admin/status", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      for (const element of document.querySelectorAll(".status[data-user-id]")) {
        const online = data.online[element.dataset.userId] === true;
        const usage = document.querySelector('.usage-hours[data-user-id="' + element.dataset.userId + '"]');
        if (usage && data.hours[element.dataset.userId] !== undefined) usage.textContent = Number(data.hours[element.dataset.userId]).toFixed(2) + " hours";
        element.querySelector(".status-dot").classList.toggle("online", online);
        element.querySelector(".status-text").textContent = online ? "Online" : "Offline";
        
      }
      document.getElementById("admin-usage").textContent = Number(data.adminHours).toFixed(2) + " hours";
      document.getElementById("online-count").textContent = data.onlineCount + " / " + data.limit;
      if (data.proxy) {
        document.getElementById("proxy-active").textContent = data.proxy.active;
        document.getElementById("proxy-peak").textContent = data.proxy.peak;
        document.getElementById("proxy-total").textContent = data.proxy.accepted;
        document.getElementById("proxy-check-count").textContent = data.proxy.siteCheckSamples;
        document.getElementById("proxy-check").textContent = data.proxy.siteCheckMeanMs === null ? "—" : data.proxy.siteCheckMeanMs + " ms";
        document.getElementById("proxy-memory").textContent = data.rssMB + " MB";
      }
    } catch { /* Keep previous status if network is unavailable. */ }
  }
  setInterval(refreshStatuses, 30000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshStatuses();
  });
</script></body></html>`;
}
function maintenancePage(admin=false,message="") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Under Construction</title><style>*{box-sizing:border-box}html{color-scheme:light dark;font:16px system-ui}body{margin:0;background:#f5f7fb;color:#203047;min-height:100dvh;display:grid;place-items:center}main{width:min(440px,calc(100% - 36px));text-align:center;padding:32px}h1{font-size:clamp(30px,6vw,44px);letter-spacing:-1px;margin:0 0 12px}p{color:#526278;line-height:1.5}.admin-link{position:fixed;top:16px;right:16px;color:#2456a6;font-size:12px;font-weight:700;text-decoration:none;border:1px solid #cbd8ed;padding:7px 11px;border-radius:8px}form{text-align:left;background:white;border:1px solid #dce4ef;border-radius:16px;padding:20px;display:grid;gap:10px}label{font-size:14px;font-weight:600}input{padding:12px;border:1px solid #dce4ef;border-radius:9px;font:inherit;background:white;color:#203047}button{border:0;border-radius:9px;padding:12px;background:#2456a6;color:white;font:600 15px system-ui;cursor:pointer}.error{color:#b3261e}@media(prefers-color-scheme:dark){body{background:#172337;color:#f1f5f9}p{color:#cbd5e1}form,input{background:#24354b;border-color:#40536d;color:#f1f5f9}.admin-link{color:#b9d4ff;border-color:#40536d}.error{color:#fca5a5}}</style></head><body><a class="admin-link" href="${admin?"/":"/maintenance-admin"}">${admin?"BACK":"ADMIN"}</a><main><h1>Under Construction</h1>${admin?`<p>Administrator sign-in</p>${message?`<p class="error" role="alert">${escapeHtml(message)}</p>`:""}<form method="post" action="/maintenance-admin"><label for="email">Email</label><input id="email" type="email" name="email" autocomplete="username" required><label for="password">Password</label><input id="password" type="password" name="password" autocomplete="current-password" required><button type="submit">Reopen site</button></form>`:"<p>We'll be back soon.</p>"}</main></body></html>`;
}
export function installAuth(fastify) {
  const push=installPushNotifications(fastify,{db,save:saveDb,currentUser,validOrigin,sessionNonce,isSuspended});
  fastify.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string", bodyLimit: 2048 }, (req, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(body)));
  });
  fastify.addHook("onRequest", async (req, reply) => {
    const path = req.url.split("?")[0];
    if (db.maintenance) {
      reply.header("Cache-Control","no-store");
      if(path==="/maintenance-admin"&&["GET","POST"].includes(req.method))return;
      if(path.startsWith("/api/"))return reply.code(503).send({error:"Under Construction",maintenance:true});
      return reply.code(503).type("text/html; charset=utf-8").send(maintenancePage());
    }
    if(path==="/maintenance-admin"&&["GET","POST"].includes(req.method))return;
    reply.header("Cache-Control", path.startsWith("/human/models/") ? "public, max-age=86400" : "no-store");
    if (path === "/login" || path === "/boberts-logo.png" || path === "/favicon.ico" || path === "/bobert.css" || path === "/design-system.js" || path === "/seasonal.css" || path === "/seasonal.js" || path === "/push-worker.js") return;
    if ((req.method === "GET" || req.method === "HEAD") && (path === "/face-login.js" || path.startsWith("/human/") || path === "/api/face/status")) return;
    if (req.method === "POST" && path === "/api/face/login") return;
    if ((req.method === "GET" || req.method === "HEAD") && (path === "/robots.txt" || path === "/sitemap.xml")) return;
    if ((req.method === "GET" || req.method === "HEAD") && path === "/google547bdb0c7bb6872b.html") return;
    pruneSessions();
    const user = currentUser(req);
    if (!user) {
      if (req.method === "GET" && !path.startsWith("/api/")) return reply.redirect("/login");
      return reply.code(401).send({ error: "Authentication required" });
    }
    if (path === "/api/bobertgpt" || path === "/api/bobertgpt/history") {
      const session = activeSessions.get(sessionNonce(req));
      if (session) session.lastSeen = Date.now();
    }
    if (path.startsWith("/admin") && !user.admin) return reply.code(403).send("Administrator only");
    if (path.startsWith("/admin") && activeSessions.get(sessionNonce(req))?.method === "face") return reply.code(403).send("Sign out and sign in with your password to access administration.");
  });
  installFaceAuth(fastify, {
    secret: SESSION_SECRET, configured, db, cookies, currentUser, validOrigin, save: saveDb,
    exists: id => id === "admin" || db.users.some(u => u.id === id),
    verifyPassword: (id, password) => {
      if (!configured || typeof password !== "string" || password.length > 256) return false;
      if (id === "admin") return timingSafeEqual(Buffer.from(hashPassword(ADMIN_PASSWORD,"boberts-browser-admin-v1"),"hex"),Buffer.from(hashPassword(password,"boberts-browser-admin-v1"),"hex"));
      const u=db.users.find(x=>x.id===id);
      return !!u && timingSafeEqual(Buffer.from(u.hash,"hex"),Buffer.from(hashPassword(password,u.salt),"hex"));
    },
    canSignIn: id => {if(db.maintenance||isSuspended(id))return false;const people=activePeople();return people.has(id)||people.size<maxConcurrentPeople;},
    deniedReason: id=>isSuspended(id)?"Account suspended until "+suspensionLabel(id):db.maintenance?"Under Construction":null,
    sessionCookie: cookieFor,
  });
  const boardCategories = ["General", "Announcements", "Questions", "Ideas"];
  const imageAttempts = new Map();
  const imageInFlight = new Set();
  async function acceptImage(user, value) {
    if (value == null || value === "") return null;
    if (imageInFlight.has(user.id) || Date.now() - (imageAttempts.get(user.id) || 0) < 10000) throw Error(BLOCKED);
    imageAttempts.set(user.id, Date.now());
    imageInFlight.add(user.id);
    try { return await moderateImage(value); } finally { imageInFlight.delete(user.id); }
  }
  function imageCapacity(image) {
    return !image || [db.community, db.messages, db.groupMessages].flatMap(x=>x||[]).reduce((n,m)=>n+(m.image?.length||0),0)+image.length <= 12*1024*1024;
  }
  function publicMessage(m) { const {image,reactions,...rest}=m; return {...rest, ...(image ? {image:true}: {})}; }
  const moderator = req => currentUser(req).admin && activeSessions.get(sessionNonce(req))?.method !== "face";
  fastify.get("/api/attachment/:id", async (req,reply) => {
    const me=currentUser(req).id, id=req.params.id;
    const m=(db.community||[]).find(x=>x.id===id) ||
      (db.messages||[]).find(x=>x.id===id&&(x.from===me||x.to===me)) ||
      (db.groupMessages||[]).find(x=>x.id===id&&groups().some(g=>g.id===x.group&&g.members.includes(me)));
    if (!m?.image) return reply.code(404).send({error:"Image unavailable"});
    return reply.header("X-Content-Type-Options","nosniff").type("image/jpeg").send(Buffer.from(m.image,"base64"));
  });
  fastify.get("/api/community", async req => {
    const user=currentUser(req), admin=moderator(req);
    const posts=(db.community||[]).slice().sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||b.at-a.at).slice(0,200);
    return {categories:boardCategories, admin, posts:posts.map(p=>({
      id:p.id, author:p.author, text:p.text, at:p.at, category:p.category||"General", pinned:!!p.pinned,
      image:!!p.image, canDelete:admin||p.authorId===user.id, reported:!!p.reports?.includes(user.id),
      reports:admin?(p.reports||[]).length:undefined,
      comments:(p.comments||[]).map(c=>({id:c.id,author:c.author,text:c.text,at:c.at,canDelete:admin||c.authorId===user.id}))
    }))};
  });
  fastify.post("/api/community", {bodyLimit:IMAGE_BODY_LIMIT}, async (req,reply) => {
    if (!validOrigin(req)) return reply.code(403).send({error:"Invalid origin"});
    const user=currentUser(req), body=req.body||{}, posts=db.community||=([]), admin=moderator(req);
    const action=body.action||"create", content=typeof body.text==="string"?body.text.trim():"";
    if (action==="create") {
      if (content.length>2000||(!content&&!body.image)||!boardCategories.includes(body.category||"General")) return reply.code(400).send({error:"Enter a post and valid category."});
      if (posts.some(p=>p.authorId===user.id&&Date.now()-p.at<10000)) return reply.code(429).send({error:"Wait before posting again."});
      let image; try { image=await acceptImage(user,body.image); } catch { return reply.code(400).send({error:BLOCKED}); }
      if (!currentUser(req)) return reply.code(401).send({error:"Authentication required"});
      if (posts.length>=1000||!imageCapacity(image)) return reply.code(409).send({error:"Board storage is full."});
      if (posts.some(p=>p.authorId===user.id&&Date.now()-p.at<10000)) return reply.code(429).send({error:"Wait before posting again."});
      posts.push({id:randomBytes(16).toString("hex"),authorId:user.id,author:user.name,text:content,category:body.category||"General",at:Date.now(),reports:[],comments:[],...(image?{image}:{})});
    } else {
      const index=posts.findIndex(p=>p.id===body.id), post=posts[index];
      if (!post) return reply.code(404).send({error:"Post not found"});
      if (action==="delete") {
        if (!admin&&post.authorId!==user.id) return reply.code(403).send({error:"Not permitted"});
        posts.splice(index,1);
      } else if (action==="report") {
        post.reports||=[]; if (!post.reports.includes(user.id)) post.reports.push(user.id);
      } else if (action==="pin"||action==="clear-reports") {
        if (!admin) return reply.code(403).send({error:"Password-authenticated administrator required"});
        if (action==="pin") post.pinned=!post.pinned; else post.reports=[];
      } else if (action==="comment") {
        if (!content||content.length>1000||body.image) return reply.code(400).send({error:"Enter a text comment."});
        post.comments||=[];
        if (post.comments.length>=100||post.comments.some(c=>c.authorId===user.id&&Date.now()-c.at<5000)) return reply.code(429).send({error:"Comment limit reached; try again later."});
        post.comments.push({id:randomBytes(16).toString("hex"),authorId:user.id,author:user.name,text:content,at:Date.now()});
      } else if (action==="delete-comment") {
        const comment=(post.comments||[]).find(c=>c.id===body.commentId);
        if (!comment||(!admin&&comment.authorId!==user.id)) return reply.code(403).send({error:"Not permitted"});
        post.comments=post.comments.filter(c=>c!==comment);
      } else return reply.code(400).send({error:"Invalid action"});
    }
    saveDb();return {ok:true};
  });
  fastify.get("/login", async (req, reply) => {
    if (authenticated(req)) return reply.redirect("/");
    return reply.type("text/html; charset=utf-8").send(loginPage(configured ? "" : "Administrator login is not configured yet."));
  });
  fastify.post("/login", async (req, reply) => {
    if (!validOrigin(req)) return reply.code(403).send("Invalid origin");
    if (!configured) return reply.code(503).type("text/html").send(loginPage("Administrator login is not configured yet."));
    const ip = req.ip;
    const state = attempts.get(ip) || { count: 0, until: 0 };
    if (state.until > Date.now()) return reply.code(429).type("text/html").send(loginPage("Too many attempts. Try again in 15 minutes."));
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const user = db.users.find((u) => u.email === email);
    const adminValid = email === ADMIN_EMAIL && timingSafeEqual(scryptSync(ADMIN_PASSWORD, "boberts-browser-admin-v1", 32), scryptSync(password.slice(0, 256), "boberts-browser-admin-v1", 32));
    const userValid = user && timingSafeEqual(Buffer.from(user.hash, "hex"), Buffer.from(hashPassword(password.slice(0, 256), user.salt), "hex"));
    if (!adminValid && !userValid) {
      state.count++;
      if (state.count >= 8) { state.until = Date.now() + 15 * 60 * 1000; state.count = 0; }
      attempts.set(ip, state);
      return reply.code(401).type("text/html").send(loginPage("Incorrect email or password."));
    }
    attempts.delete(ip);
    const signingInId = adminValid ? "admin" : user.id;
    if(isSuspended(signingInId))return reply.code(403).type("text/html; charset=utf-8").send(loginPage("Account suspended until "+suspensionLabel(signingInId)+"."));
    const people = activePeople();
    if (!people.has(signingInId) && people.size >= maxConcurrentPeople) {
      return reply.code(503).type("text/html; charset=utf-8")
        .send(loginPage("Too many people are using Bobert's Browser right now (maximum " + maxConcurrentPeople + "). Please try again in a few minutes."));
    }
    reply.header("Set-Cookie", cookieFor(signingInId));
    return reply.redirect("/");
  });
  fastify.get("/maintenance-admin",async(req,reply)=>db.maintenance?reply.type("text/html; charset=utf-8").send(maintenancePage(true)):reply.redirect("/login"));
  fastify.post("/maintenance-admin",async(req,reply)=>{
    if(!db.maintenance)return reply.redirect("/login");
    if(!validOrigin(req)||req.headers["sec-fetch-site"]==="cross-site")return reply.code(403).send("Invalid origin");
    const state=attempts.get(req.ip)||{count:0,until:0};
    if(state.until>Date.now())return reply.code(429).type("text/html").send(maintenancePage(true,"Too many attempts. Try again in 15 minutes."));
    const email=String(req.body?.email||"").trim().toLowerCase(),password=String(req.body?.password||"");
    const ok=configured&&email===ADMIN_EMAIL&&password.length<=256&&timingSafeEqual(scryptSync(ADMIN_PASSWORD,"boberts-browser-admin-v1",32),scryptSync(password,"boberts-browser-admin-v1",32));
    if(!ok){state.count++;if(state.count>=8){state.until=Date.now()+15*60*1000;state.count=0;}attempts.set(req.ip,state);return reply.code(401).type("text/html").send(maintenancePage(true,"Incorrect administrator credentials."));}
    attempts.delete(req.ip);
    db.maintenance=false;saveDb();
    reply.header("Set-Cookie",cookieFor("admin"));
    return reply.redirect("/");
  });
  fastify.get("/api/session-status",async(req)=>{
    const session=activeSessions.get(sessionNonce(req));
    if(session)session.lastSeen=Date.now();
    return {ok:true};
  });
  fastify.post("/logout", async (req, reply) => {
    if (!validOrigin(req)) return reply.code(403).send("Invalid origin");
    push.logout(currentUser(req),sessionNonce(req),req.body?.pushDevice);
    revokeSession(sessionNonce(req));
    reply.header("Set-Cookie", cookieName + "=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
    return reply.redirect("/login");
  });
  fastify.get("/api/me", async (req) => {
    const user = currentUser(req);
    return { name: user.name, email: user.email, initials: initials(user.name), admin: user.admin, hours: Number(((db.usage[user.id]?.seconds || 0) / 3600).toFixed(2)) };
  });
  fastify.post("/api/heartbeat", async (req, reply) => {
    if (!validOrigin(req)) return reply.code(403).send("Invalid origin");
    const user = currentUser(req);
    const session = activeSessions.get(sessionNonce(req));
    if (session) session.lastSeen = Date.now();
    const now = Date.now();
    const entry = db.usage[user.id] || { seconds: 0, last: 0 };
    if (entry.last && now - entry.last <= 90000 && now >= entry.last) entry.seconds += Math.min((now - entry.last) / 1000, 60);
    entry.last = now;
    db.usage[user.id] = entry;
    usageWriter.schedule();
    return { ok: true, hours: Number((entry.seconds / 3600).toFixed(2)) };
  });
  fastify.post("/api/activity", { bodyLimit: 4096 }, async (req, reply) => {
    if (!validOrigin(req)) return reply.code(403).send({error:"Invalid origin"});
    const user = currentUser(req);
    const type = req.body?.type;
    const value = String(req.body?.value || "").trim();
    if (!["search","visit"].includes(type) || !value || value.length > 500) return reply.code(400).send({error:"Invalid activity"});
    let stored = value;
    if (type === "visit") {
      try {
        const url = new URL(value);
        if (!["http:","https:"].includes(url.protocol)) throw Error("Invalid URL");
        stored = url.origin + url.pathname.slice(0,180);
      } catch { return reply.code(400).send({error:"Invalid URL"}); }
    }
    const cutoff = Date.now() - 30 * 86400000;
    db.activity = db.activity.filter((event) => event.at >= cutoff).slice(-4999);
    db.activity.push({at:Date.now(),id:user.id,name:user.name,type,value:stored});
    saveDb();
    return {ok:true};
  });
  fastify.get("/admin/history", async (req, reply) => {
    const id = String(req.query?.id || "");
    if (!db.users.some(user => user.id === id)) return reply.code(404).send({error:"Account not found"});
    const cutoff = Date.now() - 30 * 86400000;
    return db.activity.filter(event => event.id === id && event.at >= cutoff).slice(-150).reverse().map(({at,type,value}) => ({at,type,value}));
  });
  fastify.get("/admin/status", async () => ({
    online: Object.fromEntries(db.users.map((u) => [u.id, isOnline(u.id)])),
    hours: Object.fromEntries(db.users.map((u) => [u.id, (db.usage[u.id]?.seconds || 0) / 3600])),
    adminHours: (db.usage.admin?.seconds || 0) / 3600,
    onlineCount: activePeople().size, limit:maxConcurrentPeople, rssMB:Math.round(process.memoryUsage().rss/1048576), proxy:proxyMonitor.snapshot()
  }));
  fastify.post("/api/site-check", {bodyLimit:16384}, async (req,reply) => {
    if (!validOrigin(req)) return reply.code(403).send({error:"Invalid origin"});
    if (typeof req.body?.url !== "string" || req.body.url.length > 4096 || (req.body.input!==undefined&&(typeof req.body.input!=="string"||req.body.input.length>4096))) return reply.code(400).send({error:"Invalid URL"});
    const started = performance.now();
    try { return await siteDecision(req.body.url,req.body.input); } catch { return reply.code(400).send({error:"Invalid URL"}); }
    finally { proxyMonitor.recordCheck(performance.now()-started); }
  });
  fastify.post("/admin/site-rules", async (req,reply) => {
    if (!validOrigin(req)||!moderator(req)) return reply.code(403).send("Administrator only");
    const body=req.body||{};
    let rule;
    try {rule=normalizeRule(body.type,body.value,body.message??DEFAULT_BLOCK_MESSAGE);}catch(error){return reply.code(400).type("text/html").send(dashboard("Invalid restriction. Enter a valid domain or keyword and message.", "site-rules"));}
    const index=db.siteRules.findIndex(r=>r.type===rule.type&&r.value===rule.value);
    if(body.action==="delete"){if(index>=0)db.siteRules.splice(index,1);}
    else if(index>=0)db.siteRules[index]=rule;
    else {if(db.siteRules.length>=250)return reply.code(409).type("text/html").send(dashboard("Maximum 250 custom rules.", "site-rules"));db.siteRules.push(rule);}
    saveDb();setSiteRules(db.siteRules);
    return reply.redirect("/admin#site-rules");
  });
  fastify.post("/admin/suspend",async(req,reply)=>{
    if(!validOrigin(req)||!moderator(req))return reply.code(403).send("Administrator only");
    const user=db.users.find(u=>u.id===req.body?.id);
    if(!user)return reply.code(404).send("Account not found");
    if(req.body.action==="lift"){delete user.suspendedUntil;saveDb();return reply.redirect("/admin#accounts-section");}
    const factors={minutes:60000,hours:3600000,days:86400000};
    const amount=Number(req.body?.duration),unit=req.body?.unit;
    if(!Number.isInteger(amount)||amount<1||!Object.hasOwn(factors,unit)||amount*factors[unit]>365*86400000)return reply.code(400).type("text/html").send(dashboard("Choose a suspension between one minute and 365 days.", "accounts-section"));
    user.suspendedUntil=Date.now()+amount*factors[unit];
    saveDb();revokeUser(user.id);
    for(const c of calls.values())if([c.from,c.to].includes(user.id)&&c.state!=="ended"){recordCall(c);c.state="ended";c.updated=Date.now();}
    for(const room of groupRooms.values()){delete room.joined[user.id];room.signals=room.signals.filter(x=>x.from!==user.id&&x.to!==user.id);}
    saveDb();
    return reply.redirect("/admin#accounts-section");
  });
  fastify.post("/admin/maintenance",async(req,reply)=>{
    if(!validOrigin(req)||!moderator(req))return reply.code(403).send("Administrator only");
    db.maintenance=true;saveDb();
    for(const nonce of activeSessions.keys())revokeSession(nonce);
    for(const entry of Object.values(db.usage))if(entry)entry.last=0;
    for(const c of calls.values())if(c.state!=="ended")recordCall(c);
    calls.clear();groupRooms.clear();saveDb();
    reply.header("Set-Cookie",cookieName+"=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
    return reply.redirect("/");
  });
  fastify.post("/api/feedback", {bodyLimit:12288}, async (req,reply)=>{
    if(!validOrigin(req))return reply.code(403).send({error:"Invalid origin"});
    const user=currentUser(req),body=req.body||{};
    if(!user)return reply.code(401).send({error:"Authentication required"});
    const {type,context}=body,description=body.text;
    const nativeForm=String(req.headers["content-type"]||"").startsWith("application/x-www-form-urlencoded");
    const result=(status,error)=>{
      if(!nativeForm)return reply.code(status).send(error?{error}:{ok:true});
      return reply.code(status).type("text/html; charset=utf-8").send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${error?"Report not sent":"Report sent"}</title><style>html{color-scheme:light dark;font:16px system-ui}body{display:grid;place-items:center;min-height:100vh;margin:0}main{max-width:420px;margin:20px;padding:26px}h1{font-size:22px}</style><main><h1>${error?"Report not sent":"Report sent"}</h1><p>${escapeHtml(error||"Your report was sent privately to the administrator. Thank you!")}</p><p>Use the browser navigation controls to go back.</p></main></html>`);
    };
    if(!["feedback","error"].includes(type)||!reportContexts.has(context)||typeof description!=="string"||description.length>2000||(type==="feedback"&&!description.trim()))return result(400,"Enter a valid report (maximum 2,000 characters).");
    const since=Date.now()-86400000;
    if(db.feedback.filter(r=>r.userId===user.id&&Date.parse(r.created)>since).length>=10)return result(429,"Daily report limit reached. Try again tomorrow.");
    if(db.feedback.length>=REPORT_LIMIT)return result(503,"The feedback inbox is full. Please try later.");
    const report={id:randomBytes(16).toString("hex"),userId:user.id,name:user.name,email:user.email,type,context,text:description.trim(),created:new Date().toISOString(),resolved:false};
    db.feedback.push(report);
    try{saveDb();}catch(e){db.feedback.pop();throw e;}
    if(nativeForm)return result(200);
    return {ok:true};
  });
  fastify.post("/admin/feedback",async(req,reply)=>{
    if(!validOrigin(req))return reply.code(403).send("Invalid origin");
    const {id,action}=req.body||{},index=db.feedback.findIndex(r=>r.id===id);
    if(index<0)return reply.code(404).send("Report not found");
    if(!["resolve","reopen","delete"].includes(action))return reply.code(400).send("Invalid report action");
    if(action==="delete")db.feedback.splice(index,1);
    else db.feedback[index].resolved=action==="resolve";
    saveDb();
    return reply.redirect("/admin#feedback-inbox");
  });
  fastify.get("/admin", async (req, reply) => reply.type("text/html; charset=utf-8").send(dashboard()));
  fastify.post("/admin/capacity",async(req,reply)=>{if(!validOrigin(req))return reply.code(403).send("Invalid origin");const n=Number(req.body?.limit);if(!Number.isInteger(n)||n<1||n>10)return reply.code(400).send("Invalid limit");maxConcurrentPeople=n;db.maxConcurrentPeople=n;saveDb();return reply.redirect("/admin#capacity");});


  const groupRooms=new Map();
  const personName=id=>id==="admin"?"Robert":db.users.find(u=>u.id===id)?.name;
  const groups=()=>db.groups||(db.groups=[]);
  // Ephemeral per-session typing state, visible only to conversation participants.
  function typingUsers(me,target,memberIds,group){
    const now=Date.now(),ids=new Set();
    for(const session of activeSessions.values()){
      const state=session.typing;
      if(session.id===me||!state||state.until<=now||session.expires<=now||isSuspended(session.id)||!memberIds.includes(session.id))continue;
      if(state.group===group&&state.target===(group?target:me))ids.add(session.id);
    }
    return [...ids].map(id=>({id,name:personName(id)})).filter(p=>p.name);
  }
  fastify.post("/api/typing",{bodyLimit:1024},async(req,reply)=>{
    if(!validOrigin(req))return reply.code(403).send({error:"Invalid origin"});
    const me=currentUser(req).id,session=activeSessions.get(sessionNonce(req)),q=req.body||{};
    if(typeof q.target!=="string"||typeof q.group!=="boolean"||typeof q.typing!=="boolean")return reply.code(400).send({error:"Invalid typing state"});
    if(q.group?!groups().some(g=>g.id===q.target&&g.members.includes(me)):q.target===me||!personName(q.target))return reply.code(404).send({error:"Conversation unavailable"});
    if(!q.typing){if(session.typing?.target===q.target&&session.typing?.group===q.group)delete session.typing;}
    else session.typing={target:q.target,group:q.group,until:Date.now()+6500};
    return {ok:true};
  });
  fastify.get("/api/groups",async req=>{const id=currentUser(req).id;return groups().filter(g=>g.members.includes(id)).map(g=>({...g,members:g.members.map(id=>({id,name:personName(id)||"Former member"}))}));});
  fastify.post("/api/groups",async(req,reply)=>{
    if(!validOrigin(req))return reply.code(403).send({error:"Invalid origin"});
    const me=currentUser(req).id,q=req.body||{};
    if(q.action==="create"){
      const name=String(q.name||"").trim(),members=[...new Set([me,...(Array.isArray(q.members)?q.members:[])])];
      if(!name||name.length>80||members.length<3||members.length>10||members.some(id=>!personName(id))||groups().length>=100)return reply.code(400).send({error:"Invalid group"});
      const g={id:randomBytes(16).toString("hex"),name,members,owner:me};groups().push(g);saveDb();return g;
    }
    const g=groups().find(g=>g.id===q.id&&g.members.includes(me));if(!g)return reply.code(404).send({error:"Group unavailable"});
    if(q.action==="manage"&&g.owner===me){const name=String(q.name||"").trim(),members=[...new Set([me,...(Array.isArray(q.members)?q.members:[])])];if(!name||name.length>80||members.length>10||members.some(id=>!personName(id)))return reply.code(400).send({error:"Invalid group"});g.name=name;g.members=members;const room=groupRooms.get(g.id);if(room){for(const id of Object.keys(room.joined))if(!members.includes(id))delete room.joined[id];room.signals=room.signals.filter(s=>members.includes(s.from)&&members.includes(s.to));}saveDb();return {ok:true};}if(q.action==="leave"){const room=groupRooms.get(g.id);if(room){delete room.joined[me];room.signals=room.signals.filter(s=>s.from!==me&&s.to!==me);}g.members=g.members.filter(id=>id!==me);if(g.owner===me)g.owner=g.members[0];saveDb();return {ok:true};}
    return reply.code(400).send({error:"Invalid action"});
  });
  fastify.get("/api/group-messages",async(req,reply)=>{const me=currentUser(req).id,g=groups().find(g=>g.id===req.query.id&&g.members.includes(me));if(!g)return reply.code(404).send({error:"Group unavailable"});const messages=(db.groupMessages||[]).filter(m=>m.group===g.id).slice(-100).map(publicMessage);return req.query?.typing==="1"?{messages,typing:typingUsers(me,g.id,g.members,true)}:messages;});
  fastify.post("/api/group-messages",{bodyLimit:IMAGE_BODY_LIMIT},async(req,reply)=>{if(!validOrigin(req))return reply.code(403).send({error:"Invalid origin"});const me=currentUser(req),q=req.body||{},g=groups().find(g=>g.id===q.id&&g.members.includes(me.id)),body=String(q.text||"").trim();if(!g||(!body&&!q.image)||body.length>2000)return reply.code(400).send({error:"Invalid message"});let rows=db.groupMessages||(db.groupMessages=[]);if(rows.filter(m=>m.from===me.id&&m.at>Date.now()-10000).length>=10)return reply.code(429).send({error:"Slow down"});let image;try{image=await acceptImage(me,q.image);}catch{return reply.code(400).send({error:BLOCKED});}if(!imageCapacity(image))return reply.code(409).send({error:"Attachment storage is full"});if(!currentUser(req)||!groups().some(x=>x.id===g.id&&x.members.includes(me.id)))return reply.code(403).send({error:"Group unavailable"});rows=db.groupMessages||=[];if(rows.filter(m=>m.from===me.id&&m.at>Date.now()-10000).length>=10)return reply.code(429).send({error:"Slow down"});const parent=rows.find(m=>m.id===q.replyTo&&m.group===g.id);rows.push({group:g.id,from:me.id,name:me.name,text:body,...(image?{image}:{}),at:Date.now(),id:randomBytes(16).toString("hex"),...(parent?{replyTo:parent.id}:{})});db.groupMessages=rows.slice(-5000);saveDb();void push.notify(g.members.filter(id=>id!==me.id),"group-message",rows.at(-1).id);return {ok:true};});
  function pruneRooms(){for(const [id,r] of groupRooms){for(const [p,t] of Object.entries(r.joined))if(Date.now()-t>45000)delete r.joined[p];if(!Object.keys(r.joined).length)groupRooms.delete(id);}}
  fastify.get("/api/group-calls",async req=>{pruneRooms();const me=currentUser(req).id;return [...groupRooms.values()].filter(r=>groups().some(g=>g.id===r.group&&g.members.includes(me))).map(r=>({id:r.id,group:r.group,mode:r.mode,joined:Object.keys(r.joined),signals:r.joined[me]?r.signals.filter(s=>s.to===me):[]}));});
  fastify.post("/api/group-calls",{bodyLimit:65536},async(req,reply)=>{
    if(!validOrigin(req))return reply.code(403).send({error:"Invalid origin"});pruneRooms();const me=currentUser(req).id,q=req.body||{},g=groups().find(g=>g.id===q.group&&g.members.includes(me));if(!g)return reply.code(404).send({error:"Group unavailable"});
    let r=groupRooms.get(g.id);
    if(q.action==="join"){if(!r){if(!["voice","video"].includes(q.mode))return reply.code(400).send({error:"Invalid mode"});r={id:randomBytes(16).toString("hex"),group:g.id,mode:q.mode,joined:Object.create(null),signals:[]};groupRooms.set(g.id,r);void push.notify(g.members.filter(id=>id!==me),"group-call",r.id);}if(!r.joined[me]&&Object.keys(r.joined).length>=4)return reply.code(409).send({error:"Call is full"});r.joined[me]=Date.now();return {id:r.id,mode:r.mode};}
    if(!r||r.id!==q.id||!r.joined[me])return reply.code(404).send({error:"Call unavailable"});
    if(q.action==="leave"){delete r.joined[me];r.signals=r.signals.filter(s=>s.from!==me&&s.to!==me);}
    else if(q.action==="keep")r.joined[me]=Date.now();
    else if(q.action==="signal"){if(!r.joined[q.to]||!g.members.includes(q.to)||q.to===me||!["offer","answer","ice","camera"].includes(q.kind)||(JSON.stringify(q.data)||"").length>50000)return reply.code(400).send({error:"Invalid signal"});r.signals.push({id:randomBytes(12).toString("hex"),from:me,to:q.to,kind:q.kind,data:q.data});r.signals=r.signals.slice(-300);}
    else if(q.action==="ack")r.signals=r.signals.filter(s=>!(s.to===me&&s.id===q.signal));
    else return reply.code(400).send({error:"Invalid action"});return {ok:true};
  });
  fastify.get("/api/group-unread",async req=>{const me=currentUser(req).id;return groups().filter(g=>g.members.includes(me)).map(g=>({id:g.id,name:g.name,count:(db.groupMessages||[]).filter(m=>m.group===g.id&&m.from!==me&&m.at>(g.read?.[me]||0)).length}));});
  fastify.post("/api/group-read",async(req,reply)=>{if(!validOrigin(req))return reply.code(403).send({error:"Invalid origin"});const me=currentUser(req).id,g=groups().find(g=>g.id===req.body?.id&&g.members.includes(me));if(!g)return reply.code(404).send({error:"Group unavailable"});(g.read||(g.read={}))[me]=Math.min(Date.now(),Number(req.body.at)||0);saveDb();return {ok:true};});
  function recordCall(c){if(c.logged)return;c.logged=true;const rows=db.callHistory||(db.callHistory=[]);rows.push({id:c.id,from:c.from,to:c.to,fromName:c.fromName,toName:c.toName,mode:c.mode,at:c.created||c.updated,answered:!!c.answer});db.callHistory=rows.slice(-500);saveDb();}
  fastify.get("/api/call-history",async req=>{const me=currentUser(req).id;return (db.callHistory||[]).filter(c=>c.from===me||c.to===me).slice(-30).reverse().map(c=>({name:c.from===me?c.toName:c.fromName,mode:c.mode,at:c.at,direction:c.from===me?"Outgoing":"Incoming",answered:c.answered}));});
  const calls=new Map();
  function pruneCalls(){const now=Date.now();for(const [id,c] of calls)if(now-c.updated>(c.state==="ringing"?60000:120000)){recordCall(c);calls.delete(id);}}
  fastify.get("/api/calls",async(req)=>{pruneCalls();const me=currentUser(req).id;return [...calls.values()].filter(c=>c.from===me||c.to===me).map(c=>({...c,name:c.from===me?c.toName:c.fromName}));});
  fastify.post("/api/calls",{bodyLimit:65536},async(req,reply)=>{
    if(!validOrigin(req))return reply.code(403).send({error:"Invalid origin"});
    pruneCalls();const me=currentUser(req),q=req.body||{},now=Date.now();
    const fail=(code,error)=>reply.code(code).send({error});
    if(q.action==="start"){
      const to=String(q.to||""),person=to==="admin"?{name:"Robert"}:db.users.find(u=>u.id===to);
      if(!person||to===me.id||!["voice","video"].includes(q.mode)||typeof q.sdp!=="string"||q.sdp.length>50000)return fail(400,"Invalid call");
      if([...calls.values()].some(c=>[c.from,c.to].some(id=>id===me.id||id===to)&&c.state!=="ended"))return fail(409,"Someone is already in a call");
      const c={id:randomBytes(16).toString("hex"),from:me.id,to,fromName:me.name||"Contact",toName:person.name,mode:q.mode,fromCamera:q.mode==="video",toCamera:q.mode==="video",offer:q.sdp,answer:null,state:"ringing",created:now,updated:now};calls.set(c.id,c);void push.notify([to],"call",c.id);return c;
    }
    const c=calls.get(String(q.id||""));if(!c||![c.from,c.to].includes(me.id))return fail(404,"Call unavailable");
    if(q.action==="camera"){if(c.from===me.id)c.fromCamera=q.on===true;else c.toCamera=q.on===true;return {ok:true};}if(q.action==="end"){recordCall(c);c.state="ended";c.updated=now;return {ok:true};}
    if(q.action==="answer"&&c.to===me.id&&c.state==="ringing"&&typeof q.sdp==="string"&&q.sdp.length<=50000){c.answer=q.sdp;c.state="connected";c.updated=now;return {ok:true};}
    if(q.action==="keep"&&c.state==="connected"){c.updated=now;return {ok:true};}
    return fail(409,"Call no longer available");
  });
  fastify.get("/api/messages/unread",async(req)=>{const me=currentUser(req);const names=new Map([["admin","Robert"],...db.users.map(u=>[u.id,u.name])]);const rows=(db.messages||[]).filter(m=>m.to===me.id&&!m.readAt);const counts=Object.create(null);for(const m of rows)counts[m.from]=(counts[m.from]||0)+1;return {me:me.id,total:rows.length,counts,latest:rows.slice(-20).map(m=>({id:m.id,from:m.from,name:names.get(m.from)||"Contact",at:m.at}))};});
  fastify.post("/api/messages/read",{bodyLimit:8192},async(req,reply)=>{if(!validOrigin(req))return reply.code(403).send({error:"Invalid origin"});const me=currentUser(req),peer=String(req.body?.peer||""),ids=new Set(Array.isArray(req.body?.ids)?req.body.ids.slice(0,100):[]);let changed=false;for(const m of db.messages||[])if(m.to===me.id&&m.from===peer&&ids.has(m.id)&&!m.readAt){m.readAt=Date.now();changed=true;}if(changed)saveDb();return {ok:true};});
  fastify.get("/api/messages/people",async(req)=>{const me=currentUser(req);const online=activePeople();pruneCalls();pruneRooms();const busy=new Set();for(const c of calls.values())if(c.state!=="ended"){busy.add(c.from);busy.add(c.to);}for(const room of groupRooms.values())for(const id of Object.keys(room.joined))busy.add(id);return {me:me.id,people:[{id:"admin",name:"Robert"},...db.users.map(({id,name})=>({id,name}))].filter(u=>u.id!==me.id).map(u=>({...u,online:online.has(u.id),busy:busy.has(u.id)}))};});
  fastify.get("/api/messages",async(req,reply)=>{const me=currentUser(req),peer=String(req.query?.peer||"");if(peer===me.id||!(peer==="admin"||db.users.some(u=>u.id===peer)))return reply.code(400).send({error:"Invalid recipient"});const messages=(db.messages||[]).filter(m=>(m.from===me.id&&m.to===peer)||(m.from===peer&&m.to===me.id)).slice(-100).map(publicMessage);return req.query?.typing==="1"?{messages,typing:typingUsers(me.id,peer,[peer],false)}:messages;});
  fastify.post("/api/messages",{bodyLimit:IMAGE_BODY_LIMIT},async(req,reply)=>{if(!validOrigin(req))return reply.code(403).send({error:"Invalid origin"});const me=currentUser(req),to=String(req.body?.to||""),body=String(req.body?.text||"").trim();if(to===me.id||!(to==="admin"||db.users.some(u=>u.id===to))||(!body&&!req.body?.image)||body.length>2000)return reply.code(400).send({error:"Invalid message"});const now=Date.now();db.messages=Array.isArray(db.messages)?db.messages:[];if(db.messages.filter(m=>m.from===me.id&&m.at>now-10000).length>=10)return reply.code(429).send({error:"Slow down"});let image;try{image=await acceptImage(me,req.body?.image);}catch{return reply.code(400).send({error:BLOCKED});}if(!imageCapacity(image))return reply.code(409).send({error:"Attachment storage is full"});if(!currentUser(req)||!(to==="admin"||db.users.some(u=>u.id===to)))return reply.code(403).send({error:"Recipient unavailable"});if(db.messages.filter(m=>m.from===me.id&&m.at>Date.now()-10000).length>=10)return reply.code(429).send({error:"Slow down"});const m={id:randomBytes(16).toString("hex"),from:me.id,to,text:body,at:Date.now(),...(image?{image}:{})};const parent=db.messages.find(x=>x.id===req.body?.replyTo&&((x.from===me.id&&x.to===to)||(x.from===to&&x.to===me.id)));if(parent)m.replyTo=parent.id;db.messages.push(m);db.messages=db.messages.slice(-5000);saveDb();void push.notify([to],"message",m.id);return publicMessage(m);});
  fastify.post("/api/message-action",{bodyLimit:8192},async(req,reply)=>{
    if(!validOrigin(req))return reply.code(403).send({error:"Invalid origin"});
    const me=currentUser(req).id,q=req.body||{};
    const m=q.group?(db.groupMessages||[]).find(m=>m.id===q.id&&m.group===q.group&&groups().some(g=>g.id===q.group&&g.members.includes(me))):(db.messages||[]).find(m=>m.id===q.id&&(m.from===me||m.to===me));
    if(!m)return reply.code(404).send({error:"Message unavailable"});
    if(q.action==="edit"){if(m.from!==me)return reply.code(403).send({error:"Not your message"});const t=typeof q.text==="string"?q.text.trim():"";if(!t||t.length>2000)return reply.code(400).send({error:"Invalid text"});m.text=t;m.editedAt=Date.now();}
    else return reply.code(400).send({error:"Invalid action"});
    saveDb();return {ok:true};
  });
  fastify.post("/admin/add", async (req, reply) => {
    if (!validOrigin(req)) return reply.code(403).send("Invalid origin");
    const name = String(req.body?.name || "").trim();
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!name || name.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200 || password.length < 8 || password.length > 256) return reply.code(400).type("text/html").send(dashboard("Enter a valid name, email, and password (8–256 characters).", "accounts-section"));
    if (email === ADMIN_EMAIL || db.users.some((u) => u.email === email)) return reply.code(409).type("text/html").send(dashboard("This email already has an account.", "accounts-section"));
    const salt = randomBytes(16).toString("hex");
    db.users.push({ id: randomBytes(16).toString("hex"), name, email, salt, hash: hashPassword(password, salt) });
    saveDb();
    return reply.redirect("/admin#accounts-section");
  });
  fastify.post("/admin/reset-password", async (req, reply) => {
    if (!validOrigin(req)) return reply.code(403).send("Invalid origin");
    const id = String(req.body?.id || "");
    const password = String(req.body?.password || "");
    const user = db.users.find((item) => item.id === id);
    if (!user || password.length < 8 || password.length > 256) {
      return reply.code(400).type("text/html; charset=utf-8").send(dashboard("Select an existing account and a new password (8–256 characters).", "accounts-section"));
    }
    const salt = randomBytes(16).toString("hex");
    user.salt = salt;
    user.hash = hashPassword(password, salt);
    db.faceDevices=(db.faceDevices||[]).filter(x=>x.id!==id);
    for (const [nonce, session] of activeSessions) {
      if (session.id === id) revokeSession(nonce);
    }
    saveDb();
    return reply.redirect("/admin#accounts-section");
  });
  fastify.post("/admin/delete", async (req, reply) => {
    if (!validOrigin(req)) return reply.code(403).send("Invalid origin");
    const id = String(req.body?.id || "");
    db.users = db.users.filter((u) => u.id !== id);
    push.removeUser(id);
    db.faceDevices=(db.faceDevices||[]).filter(x=>x.id!==id);
    delete db.usage[id];for(const g of groups()){g.members=g.members.filter(x=>x!==id);if(g.owner===id)g.owner=g.members[0];}for(const room of groupRooms.values()){delete room.joined[id];room.signals=room.signals.filter(s=>s.from!==id&&s.to!==id);}
    if(Array.isArray(db.messages))db.messages=db.messages.filter(m=>m.from!==id&&m.to!==id);
    for (const [nonce, session] of activeSessions) {
      if (session.id === id) revokeSession(nonce);
    }
    saveDb();
    return reply.redirect("/admin#accounts-section");
  });
}

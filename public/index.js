"use strict";

const form = document.getElementById("sj-form");
const address = document.getElementById("sj-address");
const searchEngine = document.getElementById("sj-search-engine");
const error = document.getElementById("sj-error");
const errorCode = document.getElementById("sj-error-code");
const browserChrome = document.getElementById("browser-chrome");
const tabStrip = document.getElementById("tab-strip");
const newTabButton = document.getElementById("new-tab");
const homeButton = document.getElementById("home-button");
const reportButton=document.getElementById("report-website-error");
reportButton?.addEventListener("click",()=>window.bbReports?.open("error","Website navigation"));
const tabAddressForm = document.getElementById("tab-address-form");
const tabAddress = document.getElementById("tab-address");
const tabFrames = document.getElementById("tab-frames");
const backButton = document.getElementById("back-button");
const forwardButton = document.getElementById("forward-button");
const reloadButton = document.getElementById("reload-button");
const bookmarkButton = document.getElementById("bookmark-button");
const bookmarksToggle = document.getElementById("bookmarks-toggle");
const fullscreenButton = document.getElementById("fullscreen-button");
let websiteFullscreen = false;
const exitFullscreen = document.createElement("button");
exitFullscreen.type = "button";
exitFullscreen.className = "website-fullscreen-exit";
exitFullscreen.textContent = "Exit fullscreen";
exitFullscreen.hidden = true;
tabFrames.append(exitFullscreen);
function setWebsiteFullscreen(active) {
  websiteFullscreen = Boolean(active);
  document.body.classList.toggle("website-fullscreen", websiteFullscreen);
  exitFullscreen.hidden = !websiteFullscreen;
  fullscreenButton?.setAttribute("aria-pressed", String(websiteFullscreen));
}
async function leaveFullscreen() {
  if (document.fullscreenElement === tabFrames) {
    try { await document.exitFullscreen(); } catch {}
  }
  setWebsiteFullscreen(false);
}
fullscreenButton?.addEventListener("click", async () => {
  if (websiteFullscreen) return leaveFullscreen();
  setWebsiteFullscreen(true);
  if (tabFrames.requestFullscreen) {
    try { await tabFrames.requestFullscreen(); } catch { /* Embedded/browser policy: use CSS fallback. */ }
  }
});
exitFullscreen.addEventListener("click", leaveFullscreen);
document.addEventListener("fullscreenchange", () => {
  if (document.fullscreenElement === tabFrames) setWebsiteFullscreen(true);
  else if (websiteFullscreen) setWebsiteFullscreen(false);
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && websiteFullscreen) void leaveFullscreen();
});
const bookmarksPanel = document.getElementById("bookmarks-panel");
const bookmarksClose = document.getElementById("bookmarks-close");
const bookmarksList = document.getElementById("bookmarks-list");
const bookmarksKey = "boberts-browser-bookmarks-v1";
let bookmarks = [];
try {
  const stored = JSON.parse(localStorage.getItem(bookmarksKey) || "[]");
  if (Array.isArray(stored)) bookmarks = stored.filter((item) => item && typeof item.url === "string" && typeof item.title === "string").slice(0, 250);
} catch (err) {
  console.warn("Bookmarks storage unavailable", err);
}
function saveBookmarks() {
  try { localStorage.setItem(bookmarksKey, JSON.stringify(bookmarks)); }
  catch (err) { console.warn("Could not save bookmarks", err); alert("Bookmarks could not be saved on this device."); }
}
function renderBookmarks() {
  bookmarksList.replaceChildren();
  if (!bookmarks.length) {
    const empty = document.createElement("p");
    empty.className = "bookmarks-empty";
    empty.textContent = "No bookmarks yet. Open a website and click the star.";
    bookmarksList.append(empty);
  }
  for (const item of bookmarks) {
    const row = document.createElement("div");
    row.className = "bookmark-row";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "bookmark-open";
    open.textContent = item.title;
    open.title = item.url;
    open.addEventListener("click", () => {
      const tab = tabs.find((candidate) => candidate.id === activeTabId);
      if (tab) void navigateTab(tab, item.url);
      bookmarksPanel.hidden = true;
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "bookmark-remove";
    remove.textContent = "×";
    remove.title = "Remove bookmark";
    remove.setAttribute("aria-label", "Remove " + item.title);
    remove.addEventListener("click", () => {
      bookmarks = bookmarks.filter((entry) => entry.url !== item.url);
      saveBookmarks();
      renderBookmarks();
      renderNavigationControls();
    });
    row.append(open, remove);
    bookmarksList.append(row);
  }
}
function renderNavigationControls() {
  const tab = tabs.find((item) => item.id === activeTabId);
  // The embedded browser maintains its own history, including clicked links.
  // History length does not expose the current index, so buttons remain available
  // while a page is open; the browser ignores navigation past either end.
  const hasPage = Boolean(tab && tab.frame);
  backButton.disabled = !hasPage;
  forwardButton.disabled = !hasPage;
  reloadButton.disabled = !tab || !tab.url;
  bookmarkButton.disabled = !tab || !tab.url;
  bookmarkButton.textContent = tab && bookmarks.some((item) => item.url === tab.url) ? "★" : "☆";
}
function navigateHistory(tab, offset) {
  if (!tab.frame) return;
  if (offset < 0) tab.frame.back();
  else tab.frame.forward();
}

function removeFrame(tab) {
  if (!tab.frame) return;
  const { controller, element } = tab.frame;
  // The controller routes requests through its frame registry and has no disposal API.
  const index = controller.frames.indexOf(tab.frame);
  if (index !== -1) controller.frames.splice(index, 1);
  tab.frame = null;
  element.remove();
}

const tabs = [];
let activeTabId = null;
let nextTabId = 1;
let readyPromise = null;

function loadProxyScript(path, isLoaded) {
  if (isLoaded()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = path;
    function fail() {
      script.remove();
      reject(new Error("Unable to load browser component " + path + ". Reload Bobert's Browser and sign in again if prompted."));
    }
    script.onerror = fail;
    script.onload = () => {
      if (isLoaded()) resolve();
      else fail();
    };
    document.head.appendChild(script);
  });
}

function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      const serviceworker = await registerSW();
      await loadProxyScript("/scramjet/scramjet.js?v=2.1.0", () => Boolean(globalThis.$scramjet?.ScramjetClient));
      await loadProxyScript("/controller/controller.api.js?v=0.1.0", () => Boolean(globalThis.$scramjetController?.Controller));
      await loadProxyScript("/libcurl/index.js?v=2.0.6", () => Boolean(globalThis.LibcurlTransport?.LibcurlClient));
      const wispUrl = new URL("/wisp/", location.href);
      wispUrl.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const transport = new LibcurlTransport.LibcurlClient({ wisp: wispUrl.href });
      const controller = new $scramjetController.Controller({ serviceworker, transport });
      await controller.wait();
      return controller;
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

// The toolbar can be taller on narrow Chromebook windows and at non-default zoom.
const toolbarResizeObserver = typeof ResizeObserver !== "undefined"
  ? new ResizeObserver(() => {
      document.documentElement.style.setProperty("--browser-toolbar-height", browserChrome.getBoundingClientRect().height + "px");
    })
  : null;
if (toolbarResizeObserver) toolbarResizeObserver.observe(browserChrome);
window.addEventListener("resize", () => {
  document.documentElement.style.setProperty("--browser-toolbar-height", browserChrome.getBoundingClientRect().height + "px");
});
function renderTabs() {
  document.body.classList.add("tabs-open");
  browserChrome.hidden = false;
  tabFrames.hidden = false;
  tabStrip.replaceChildren();

  for (const tab of tabs) {
    const wrapper = document.createElement("div");
    wrapper.className = "browser-tab";
    wrapper.setAttribute("role", "tab");
    wrapper.setAttribute("aria-selected", String(tab.id === activeTabId));
    const select = document.createElement("button");
    select.type = "button";
    select.className = "tab-select";
    select.textContent = tab.title;
    select.title = tab.url || "New tab";
    select.addEventListener("click", () => activateTab(tab.id));
    const close = document.createElement("button");
    close.type = "button";
    close.className = "tab-close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close " + tab.title);
    close.addEventListener("click", () => closeTab(tab.id));
    wrapper.append(select, close);
    tabStrip.append(wrapper);
    if (tab.frame) tab.frame.element.hidden = tab.id !== activeTabId;
    if (tab.home) tab.home.hidden = tab.id !== activeTabId || Boolean(tab.frame);
  }
  const active = tabs.find((tab) => tab.id === activeTabId);
  tabAddress.value = active ? active.url : "";
  document.title = active ? active.title + " — Bobert's Browser" : "Bobert's Browser";
  renderNavigationControls();
}

function activateTab(id) {
  activeTabId = id;
  renderTabs();
}

function createTab(url = "") {
  const tab = { id: nextTabId++, url: "", title: "New Tab", frame: null, home: null, navigationId: 0, history: [], historyIndex: -1 };
  const home = document.getElementById("new-tab-template").content.firstElementChild.cloneNode(true);
  const homeForm = home.querySelector(".tab-home-form");
  const homeInput = home.querySelector(".tab-home-input");
  homeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (homeInput.value.trim()) void navigateTab(tab, homeInput.value);
  });
  tab.home = home;
  tabFrames.appendChild(home);
  tabs.push(tab);
  activateTab(tab.id);
  if (url) void navigateTab(tab, url);
  else homeInput.focus();
  return tab;
}

function closeTab(id) {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return;
  const tab = tabs[index];
  tab.navigationId++;
  removeFrame(tab);
  if (tab.home) tab.home.remove();
  tabs.splice(index, 1);
  if (activeTabId === id) {
    activeTabId = tabs[Math.min(index, tabs.length - 1)]?.id ?? null;
  }
  if (!tabs.length) createTab();
  else renderTabs();
}

function recordNavigation(input, url) {
  const raw = input.trim();
  const isSearch = !/^https?:\/\//i.test(raw) && !/^(localhost|[^\s]+\.[a-z]{2,})(\/|$)/i.test(raw);
  fetch("/api/activity", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:isSearch?"search":"visit",value:isSearch?raw:url})}).catch(()=>{});
}
function showBlockedNotice(message) {
  const existing=document.getElementById("blocked-notice");
  if(existing)existing.remove();
  const dialog=document.createElement("dialog");dialog.id="blocked-notice";dialog.className="blocked-notice";
  const title=document.createElement("h2");title.textContent="Access restricted";
  const notice=document.createElement("p");notice.textContent=message;
  const close=document.createElement("button");close.type="button";close.textContent="Go back";close.onclick=()=>dialog.close();
  dialog.append(title,notice,close);document.body.append(dialog);dialog.onclose=()=>dialog.remove();
  if(dialog.showModal)dialog.showModal();else{dialog.remove();alert(message);}
}
function showBrowserError(message,context="Website navigation") {
  const d=document.createElement("dialog");d.className="bb-report-dialog";
  const h=document.createElement("h2");h.textContent="Unable to open website";
  const p=document.createElement("p");p.textContent=message;
  const actions=document.createElement("div");actions.className="bb-report-actions";
  const close=document.createElement("button");close.type="button";close.textContent="Close";close.onclick=()=>d.close();
  const report=document.createElement("button");report.type="button";report.textContent="Report Error";report.className="bb-report-send";
  report.onclick=()=>{d.close();window.bbReports?.open("error",context);};
  actions.append(close,report);d.append(h,p,actions);document.body.append(d);d.addEventListener("close",()=>d.remove(),{once:true});d.showModal();
}
async function navigateTab(tab, input, addHistory = true) {
  if (!input.trim()) return;
  let url;try { url = search(input.trim(), searchEngine.value); } catch (err) { showBrowserError(err.message); return; }
  const navigationId = ++tab.navigationId;
  try {
    const response = await fetch("/api/site-check", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url,input:input.trim()})});
    if (!tabs.includes(tab) || navigationId !== tab.navigationId) return;
    if(response.ok){
      const decision=await response.json();
      if (!tabs.includes(tab) || navigationId !== tab.navigationId) return;
      if(decision.blocked){showBlockedNotice(decision.message||"No Beykert!");return;}
      if(typeof decision.url==="string")url=normalizeDestination(decision.url);
    }else{showBrowserError("Safety check unavailable. Please try again.","Safety check");return;}
  } catch { if(tabs.includes(tab)&&navigationId===tab.navigationId)showBrowserError("Safety check unavailable. Please try again.","Safety check");return; }
  if (!tabs.includes(tab) || navigationId !== tab.navigationId) return;
  if (addHistory) recordNavigation(input, url);
  if (addHistory && tab.history[tab.historyIndex] !== url) {
    tab.history = tab.history.slice(0, tab.historyIndex + 1);
    tab.history.push(url);
    tab.historyIndex = tab.history.length - 1;
  }
  tab.url = url;
  try {
    tab.title = new URL(url).hostname || "New Tab";
  } catch {
    tab.title = "New Tab";
  }
  renderTabs();
  try {
    const controller = await ensureReady();
    // A closed tab must not resurrect itself after async initialization.
    if (!tabs.includes(tab) || navigationId !== tab.navigationId) return;
    if (!tab.frame) {
      tab.frame = controller.createFrame(undefined, { plugins: browserFramePlugins() });
      tab.frame.element.classList.add("browser-page");
      tabFrames.appendChild(tab.frame.element);
    }
    tab.frame.element.hidden = tab.id !== activeTabId;
    if (tab.home) tab.home.hidden = true;
    tab.frame.go(url);
    renderNavigationControls();
  } catch (err) {
    error.textContent = "Unable to open website.";
    errorCode.textContent = String(err);
    console.error("Bobert's Browser navigation failed", err);
    if (tabs.includes(tab)) {
      activateTab(tab.id);
      showBrowserError("The website could not be loaded. Please try again.");
    }
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const tab = tabs.find((item) => item.id === activeTabId);
  if (tab && address.value.trim()) void navigateTab(tab, address.value);
});
tabAddressForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const tab = tabs.find((item) => item.id === activeTabId);
  if (tab) void navigateTab(tab, tabAddress.value);
});
newTabButton.addEventListener("click", () => createTab());
backButton.addEventListener("click", () => {
  const tab = tabs.find((item) => item.id === activeTabId);
  if (tab) navigateHistory(tab, -1);
});
forwardButton.addEventListener("click", () => {
  const tab = tabs.find((item) => item.id === activeTabId);
  if (tab) navigateHistory(tab, 1);
});
reloadButton.addEventListener("click", () => {
  const tab = tabs.find((item) => item.id === activeTabId);
  if (tab && tab.url) void navigateTab(tab, tab.url, false);
});
bookmarkButton.addEventListener("click", () => {
  const tab = tabs.find((item) => item.id === activeTabId);
  if (!tab || !tab.url) return;
  if (bookmarks.some((item) => item.url === tab.url)) {
    bookmarks = bookmarks.filter((item) => item.url !== tab.url);
  } else {
    bookmarks.unshift({ url: tab.url, title: tab.title });
  }
  saveBookmarks();
  renderBookmarks();
  renderNavigationControls();
});
bookmarksToggle.addEventListener("click", () => {
  bookmarksPanel.hidden = !bookmarksPanel.hidden;
  if (!bookmarksPanel.hidden) renderBookmarks();
});
bookmarksClose.addEventListener("click", () => { bookmarksPanel.hidden = true; });
homeButton.addEventListener("click", () => {
  const tab = tabs.find((item) => item.id === activeTabId);
  if (!tab) return;
  tab.navigationId++;
  removeFrame(tab);
  tab.url = "";
  tab.title = "New Tab";
  tab.history = [];
  tab.historyIndex = -1;
  tab.home.hidden = false;
  tab.home.querySelector(".tab-home-input").value = "";
  renderTabs();
  tab.home.querySelector(".tab-home-input").focus();
});
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "t") {
    event.preventDefault();
    createTab();
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "w" && tabs.length) {
    event.preventDefault();
    closeTab(activeTabId);
  }
});
// Open directly into the browser shell so tabs and address bar are always visible.
createTab();





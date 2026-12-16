import {checkCatalogGame} from "./games-catalog.js?v=5";

// This is the same isolated Scramjet runtime used by the browser shell.
// Do not fall back to ordinary third-party iframes when initialization fails.
let readyPromise=null;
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

export function ensureGameProxy() {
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


export function disposeGameFrame(frame){
  if(!frame)return;
  const {controller,element}=frame;
  const i=controller.frames.indexOf(frame);
  if(i!==-1)controller.frames.splice(i,1);
  element.remove();
}

// The fixed catalog game passes the app's existing safety check before a
// controller frame is created; the service worker checks document navigation too.
export async function launchProxiedGame(game,host,{
  getController=ensureGameProxy,
  getPlugins=()=>browserFramePlugins(),
  fetcher=fetch,
}={}){
  if(!game?.embed||game.cloud)throw new Error("This game requires its publisher's official player.");
  const url=await checkCatalogGame(game,false,fetcher);
  const controller=await getController();
  let frame;
  try{
    frame=controller.createFrame(undefined,{plugins:getPlugins()});
    frame.element.title=game.title+" by "+game.provider;
    frame.element.setAttribute("allow","fullscreen; autoplay");
    frame.element.allowFullscreen=true;
    host.appendChild(frame.element);
    frame.go(url);
    return frame;
  }catch(err){
    disposeGameFrame(frame);
    throw err;
  }
}

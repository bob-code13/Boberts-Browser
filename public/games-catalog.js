import {featuredGames,communityGames} from "./game-library.js?v=4";
export const games=Object.freeze([
  ...featuredGames,
  ...communityGames,
  {id:"fortnite",title:"Fortnite",category:"Cloud Gaming",cover:"linear-gradient(135deg,#125c44,#156baf)",provider:"Xbox Cloud Gaming",url:"https://play.xbox.com/en-us/products/BT5P2X999VH2/fortnite",thumbnail:"https://store-images.s-microsoft.com/image/apps.1768.70702278257994163.557d3957-ee83-46b3-8b3d-29aed65fd4dc.c5a144b8-7286-470a-b936-0b14601e85b6",cloud:true},
].map(Object.freeze));
export function filterGames(query="",category="All",favorites=[],recent=[],mode="All"){
  const q=query.trim().toLowerCase();
  const pool=category==="Cloud Gaming"||mode==="Publisher sites"?games.filter(g=>g.cloud):games.filter(g=>g.embed);
  const source=category==="Featured"?featuredGames:category==="Recent"?recent.map(id=>pool.find(g=>g.id===id)).filter(Boolean):pool;
  return source.filter(g=>(mode==="All"||mode==="In-app"&&Boolean(g.embed)||mode==="Publisher sites"&&!g.embed)&&(category==="All"||category==="Featured"||category==="Recent"||category==="Favorites"&&favorites.includes(g.id)||g.category===category)&&
    (!q||[g.title,g.category,g.provider,g.creator||""].some(s=>s.toLowerCase().includes(q))));
}
export async function checkGameURL(url,fetcher=fetch,title=""){
  const result=await fetcher("/api/site-check",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(title?{url,input:title}:{url})});
  if(!result.ok)throw new Error("Safety check unavailable. Please try again.");
  const data=await result.json();
  if(data.blocked===true)throw new Error(data.message||"No Beykert!");
  if(data.blocked!==false||(data.url&&data.url!==url))throw new Error("The game could not be verified.");
  return url;
}


// Check the human-readable title as well as the fixed share URL. Famobi's
// documented player redirects to its game CDN, so test that host too.
export async function checkCatalogGame(game,external=false,fetcher=fetch){
  const target=game.embed&&!external?game.embed:game.url;
  if(game.provider==="Famobi")await checkGameURL("https://games.cdn.famobi.com/",fetcher,game.title);
  if(target!==game.url)await checkGameURL(game.url,fetcher,game.title);
  return checkGameURL(target,fetcher,game.title);
}

// Reserve a tab during the user's click (before awaiting the safety check).
// Only navigate after the existing server-side policy approves the fixed URL.
export async function openCloudGame(game,openTab,fetcher=fetch){
  if(!game.cloud||!games.includes(game))throw new Error("Unknown cloud game.");
  const popup=openTab("about:blank","_blank");
  if(!popup)throw new Error("Allow pop-ups for Bobert's Games, then try again.");
  try{
    popup.opener=null;
    popup.document.title="Checking availability…";
    popup.document.body.textContent="Checking game availability…";
    const url=await checkCatalogGame(game,true,fetcher);
    if(popup.closed)throw new Error("The Xbox tab was closed. Try again.");
    popup.location.replace(url);
    return url;
  }catch(err){
    if(!popup.closed)popup.close();
    throw err;
  }
}

import {featuredGames,communityGames} from "./game-library.js";
// Publisher-authorized embeds, not game files hosted or recreated by Bobert.
// Source: https://tibogames.com/free-games-for-websites/
function tibo(id,title,category,glyph,cover){
  return {id,title,category,glyph,cover,provider:"Tibo Games",url:"https://tibogames.com/"+id+"/",embed:"https://tibogames.com/embed/"+id+"/"};
}
export const games=Object.freeze([
  ...featuredGames,
  {id:"fortnite",title:"Fortnite",category:"Cloud Gaming",glyph:"☁",cover:"linear-gradient(135deg,#125c44,#156baf)",provider:"Xbox Cloud Gaming",url:"https://play.xbox.com/en-us/products/BT5P2X999VH2/fortnite",cloud:true},
  ...communityGames,
  tibo("snake","Snake","Arcade","🐍","linear-gradient(135deg,#155d42,#3c9b59)"),
  {id:"tetris",title:"Tetris",category:"Puzzle",glyph:"▦",cover:"linear-gradient(135deg,#253f91,#883eb3)",provider:"Official Tetris",url:"https://play.tetris.com/games/"},
  {id:"2048-classic",title:"2048",category:"Puzzle",glyph:"2048",cover:"linear-gradient(135deg,#a96023,#e6a653)",provider:"Original 2048",url:"https://classic.play2048.co/"},
  tibo("bubble-shooter","Bubble Shooter","Arcade","🫧","linear-gradient(135deg,#2364ab,#8b53be)"),
  tibo("brick-breaker","Brick Breaker","Arcade","◈","linear-gradient(135deg,#b34555,#e6984b)"),
  {id:"chess",title:"Chess",category:"Board",glyph:"♞",cover:"linear-gradient(135deg,#283443,#62768a)",provider:"Lichess",url:"https://lichess.org/"},
  tibo("minesweeper","Minesweeper","Puzzle","🚩","linear-gradient(135deg,#2f5d79,#509cc3)"),
  tibo("solitaire","Solitaire","Cards","♠", "linear-gradient(135deg,#145a50,#27896a)"),
  tibo("block-puzzle","Block Puzzle","Puzzle","▩","linear-gradient(135deg,#914f84,#5741a7)"),
].map(Object.freeze));
export function filterGames(query="",category="All",favorites=[],recent=[],mode="All"){
  const q=query.trim().toLowerCase();
  const source=category==="Featured"?featuredGames:category==="Recent"?recent.map(id=>games.find(g=>g.id===id)).filter(Boolean):games;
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

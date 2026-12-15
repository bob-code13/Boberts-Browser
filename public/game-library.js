// Curated publisher launchers. Re-add games only after checking the actual player,
// not merely an HTTP 200. Cover art stays on its publisher's public CDN.
// Tibo's iframe and cover paths are published at:
// https://tibogames.com/free-games-for-websites/
// Famobi thumbnails are the og:image of each game's launcher.
function famobi(id,title,art,cover){
 const url="https://play.famobi.com/"+id;
 return {id:"fm-"+id,title,category:"Racing",provider:"Famobi",url,embed:url,thumbnail:"https://img.cdn.famobi.com/portal/html5games/images/tmp/"+art,cover};
}
function tibo(id,title,category,cover){
 const url="https://tibogames.com/"+id+"/";
 return {id,title,category,provider:"Tibo Games",url,embed:"https://tibogames.com/embed/"+id+"/",thumbnail:"https://tibogames.com/assets/covers/"+id+"-320.webp?v=2.24",cover};
}
export const featuredGames=Object.freeze([
 famobi("moto-x3m","Moto X3M","MotoX3mTeaser.jpg","linear-gradient(135deg,#572b13,#e99826)"),
 famobi("moto-x3m-pool-party","Moto X3M Pool Party","MotoX3mPoolPartyTeaser.jpg","linear-gradient(135deg,#077d97,#ecba60)"),
 tibo("snake","Snake","Arcade","linear-gradient(135deg,#155d42,#3c9b59)"),
]);
export const communityGames=Object.freeze([
 tibo("bubble-shooter","Bubble Shooter","Arcade","linear-gradient(135deg,#2364ab,#8b53be)"),
 tibo("brick-breaker","Brick Breaker","Arcade","linear-gradient(135deg,#b34555,#e6984b)"),
 tibo("block-puzzle","Block Puzzle","Puzzle","linear-gradient(135deg,#914f84,#5741a7)"),
 tibo("minesweeper","Minesweeper","Puzzle","linear-gradient(135deg,#2f5d79,#509cc3)"),
 tibo("solitaire","Solitaire","Cards","linear-gradient(135deg,#145a50,#27896a)"),
]);

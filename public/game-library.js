// Public Fancade community game identifiers (game title, creator, share GUID).
// Source: https://www.fancade.com/wiki/List_of_games_by_category
// The Fancade Wiki is CC BY-SA; the identifiers and creator credits are factual metadata.
// Fancade documents the linked-game iframe format at https://www.fancade.com/wiki/Fancade_Web.
// No game files are mirrored; source authors and providers remain credited.
const racc = [
 ["Monster Tracks","Martin Magni","60851784770864E1"],
 ["Turbo Tracks","Martin Magni","5B586BC84B91DF7A"],
 ["Rally Legend","DarkCube","6107D31161FD8F02"],
 ["Overtake","Emparans","621913A1EAF5CF24"],
 ["Drive Monster","Redjoyreza","61F6D3F355639936"],
 ["Desert Race","Frijokito","622FBF6ECA27FB32"],
 ["Stunt School","james1236","60CD072675A6DFC2"],
 ["Drive Classic","Martin Magni","5D01F6F45B7C4B73"],
 ["Park The Van","nmskr","5E85B18268189C91"],
 ["Transporter","nmskr","5E78D7A40B6741ED"],
 ["Hyper Car","Te Creater","6016D2F1979A13A3"],
 ["Smashy Tracks","ItsLol091","630D9A6E2577BEF5"],
 ["Pickup Truck","Super Gamer Man","5F88F34A0B4E1219"],
 ["Wheally RC","Artast","5F2567DA32EAAB92"],
 ["Drift Arrow 3D","goDlin","6257C294A9EDD7F0"],
 ["Parking Sim","JCGMaster YT","5F0E05AD68644331"],
 ["Park The Bus","DarkCube","5EFC38AE1AF56ADE"],
 ["Western RC","Artast","60B0B192C31A685D"],
 ["Tiny Trucks","Elias Sworth","5D34288C4EB9B91C"],
 ["RustbucketRumble","ojokenobi","5DEFB9809F1DF18A"],
 ["Tiny Tracks Plus","Mathias Elgaard","5D121B8091DEEAF6"],
 ["Tiny Car Racing","Elias Sworth","5D0DE961FAF4B1C7"],
 ["Drive and Jive 2","Redjoyreza","61935AABCEDC7B03"],
 ["The Climb","offilicus","6203F546DED1F2A6"],
 ["Drive Fun","RedDragon888","5FCD54E363E41F81"],
 ["Joyride","Sawdust","5E98A1CF61C43C22"],
 ["Pizza Delivery","Spolarium","5EAE3D1A8400B1FD"],
 ["Drifting Race","Valchaul","5D9874DE549E0BB5"],
 ["Tiny Tracks City","Alex","5E5B7EC962AFBD5B"],
 ["Cannon Car","GameCreator","5FF438D6BE16C6B8"],
];
const platformers=[
 ["Roper","Martin Magni","5EA3060C267794F9"],
 ["Flatland","Martin Magni","5BD5944CAA9BB5E0"],
 ["Shapeshift","LukaszM","6307241257C59ED8"],
 ["Jumpy Chirpz","Artast","60EABE94E7A92B70"],
 ["1bit Platformer","The Cicit","62DCA972D9889144"],
 ["UpDown","BruhName","5F645EEE28ED4F68"],
 ["Run","R3DZ3R","6171191D1D5C25BA"],
 ["Magnetic","Origedit","5E88C38AC87BF504"],
 ["Blob","Emparans","5F50D2641B5B3EBE"],
 ["Fall Off","Bryle","5DD9F42718DE9F12"],
 ["Jump Master","CaroladiPuglia24","62CDFA7BE2075B4D"],
 ["Apescape","james1236","62B8A84E67ED8766"],
 ["Outer Space","Emparans","618FAA36C93162C3"],
 ["Light Bounce","JoshuaTNTGamer","5F06B79199C1DE16"],
 ["Floppy Fish","Martin Magni","5CA0DA40A85D6208"],
 ["Knight Bot","JoshuaTNTGamer","5F3768557175EC27"],
 ["Little Jump","nmskr","5FE1D73210CDD9DD"],
 ["Cave Journey","GuffoChallenges","635FF527C120C54E"],
 ["Dungeon Explorer","John Sy","62F90E4D84D1F230"],
 ["Timebender","PotatoChronicler","5EECDD296375AB40"],
 ["Pogo Man","Sawdust","6157CB6FCF873E0F"],
 ["Ice N Lava","JoshuaTNTGamer","600A9F717A6644A2"],
];
const action=[
 ["Recoil","Martin Magni","5E9F40DA7F9C9FA8"],
 ["Railgunner","Martin Magni","5E144CA9724DEE22"],
 ["BOLT","Martin Magni","5D43327D2DCDAA22"],
 ["Red Shadow","Sawdust","609992DCED1B5BC5"],
 ["Cookie Blast","GameCreator","6020F44F3A287C88"],
 ["OddEye Shooter","nmskr","5EB02027C9BE8CDA"],
 ["Space Ambush","Emparans","60D5F35787E80417"],
 ["Asteroids","ViChyavIn","5CDD5DBD80C86BBE"],
 ["Bullet Infinity","Quazar2","5FAF825B7C73E420"],
 ["Tank Blitz","Baraa03","5F22D3ABE7754EED"],
 ["Kosmic Swarm","Arbonox","60BF253625C733A8"],
 ["Jetpack Boy","AzAr28 Lab","623E79947A73A544"],
 ["Snek Warfare","Spolarium","60F1B83DF7DC76E0"],
];
const multiplayer=[
 ["Colors Battle","Drackass","62E505FE215783C5"],
 ["Billiards","Mathias Elgaard","5D36098A423B8F8F"],
 ["Jenga","Origedit","5E3D15571BFC6C7B"],
 ["FriendGame","BruhName","5F2EF6B7ADA8C05F"],
 ["Hands Fighter","Mercvrio","62FA6657A5A7176D"],
 ["Spinning Turret","BomBillo","624C9AF2D222185F"],
 ["Finger Hockey","Djovani","5E569F6787AA41E1"],
 ["Connect Four","Origedit","5E63ED31BFAF3782"],
 ["Pong","Tzomby","5C4152F9ACB8B79F"],
];
const sports=[
 ["Pool","Martin Magni","62036F2322BA7282"],
 ["Little Archery","LukaszM","612018FAD2270A39"],
 ["Hoops","james1236 & Martin Magni","62AC38A51E0432AF"],
 ["Blocky Goal","Sawdust","5FF8DD1A02698194"],
 ["Trampoline","Emparans","614EF51CB0E894B2"],
 ["Downhill Ski Bot","000","617FB91C58DE3C32"],
 ["TapPing Pong","JoshuaTNTGamer","61BF1BCBD54D5537"],
];
const strategy=[
 ["Build A Bridge","nmskr","5FEBEF7E39AF147C"],
 ["Hex Brawl","RF","5FF92C50A58D31FA"],
 ["Heist","Spolarium","5F34CA1B8EB9A50A"],
 ["Bots VS Aliens","R3DZ3R","6035B9C2AF4B9A67"],
 ["Magic Tower","RF","5F16C0C271E66679"],
];
const arcade=[
 ["Speed King","Martin Magni & Mathias Elgaard","60F001B50971B850"],
 ["Flappy Chirpz","Artast","60D2F534EC209A8D"],
 ["Flip Out","DarkCube","6050CBA84FA9E22B"],
 ["Bounce Down","R3DZ3R","604419DD712FC463"],
 ["Snap Dash","Origedit","5E65044F49BF5E9C"],
 ["PopCorn","R3DZ3R","5F4BB658A8D82AAA"],
 ["BreakPix","R3DZ3R","5F750EDC0079733F"],
 ["Wave Runner","GM637","5FE00D5667AD6CB0"],
 ["Cake Factory","Spolarium","5EDA2A6995AD4384"],
 ["ToastMaster","MrCrocodile","6162822CF9AC52F7"],
];
const styles={
 Racing:["🏎️","#375bb7","#de7241"],
 Platformers:["🚀","#6359bb","#38a195"],
 Action:["⚡","#b94a52","#524597"],
 Multiplayer:["🎮","#7454bb","#cc6378"],
 Sports:["🏆","#23866c","#6eab46"],
 Strategy:["♟","#43618c","#647a9d"],
 Arcade:["🕹️","#5458b7","#ad5b9f"],
 Puzzle:["◆","#9767ad","#467ab8"],
};
function style(category){const [glyph,a,b]=styles[category];return {glyph,cover:`linear-gradient(135deg,${a},${b})`}}
export function fancade([title,creator,guid],category){
 const url="https://play.fancade.com/"+guid;
 return {id:"fc-"+guid.toLowerCase(),title,creator,category,provider:"Fancade",url,embed:url,...style(category),
  thumbnail:"https://fancade.com/images/"+guid+".jpg"};
}
function famobi(id,title,category,thumbnail){
 const url="https://play.famobi.com/"+id;
 return {id:"fm-"+id,title,category,provider:"Famobi",url,embed:url,...style(category),...(thumbnail?{thumbnail}:{})};
}
function external(id,title,category,provider,url){return {id,title,category,provider,url,...style(category)}}
// Miniplay publishes these exact iframe URLs on its game pages. Keep the
// original publisher page available as a fallback; do not copy game assets.
function miniplay(id,title,category,creator){
 return {...external(id,title,category,"Miniplay","https://poki.com/en/g/"+id),
  creator,embed:"https://www.miniplay.com/embed/"+id};
}
export const featuredGames=[
 fancade(["Drive Mad","Martin Magni","5F084A0BCE06B710"],"Racing"),
 famobi("moto-x3m","Moto X3M","Racing","https://img.cdn.famobi.com/portal/html5games/images/tmp/MotoX3mTeaser.jpg"),
 external("polytrack","PolyTrack","Racing","CrazyGames","https://www.crazygames.com/game/polytrack"),
 miniplay("house-of-hazards","House of Hazards","Multiplayer","New Eich"),
 fancade(racc[0],"Racing"),
 external("basketball-stars","Basketball Stars","Sports","Poki","https://poki.com/en/g/basketball-stars"),
 famobi("cars-arena","Cars Arena","Racing"),
 external("stickman-hook","Stickman Hook","Platformers","Poki","https://poki.com/en/g/stickman-hook"),
 fancade(platformers[0],"Platformers"),
 miniplay("getaway-shootout","Getaway Shootout","Multiplayer","New Eich"),
 famobi("fun-race-3d","Fun Race 3D","Platformers"),
 miniplay("monkey-mart","Monkey Mart","Strategy","TinyDobbins"),
 external("level-devil","Level Devil","Platformers","Poki","https://poki.com/en/g/level-devil"),
 famobi("om-nom-run","Om Nom Run","Arcade"),
 famobi("moto-x3m-pool-party","Moto X3M Pool Party","Racing"),
 miniplay("rooftop-snipers","Rooftop Snipers","Multiplayer","New Eich"),
 famobi("slope","Slope (football)","Sports"),
 famobi("racing-cars","Racing Cars","Racing"),
 famobi("sprint-club-nitro","Sprint Club Nitro","Racing"),
 famobi("soccer-heads","Soccer Heads","Sports"),
 famobi("table-tennis-world-tour","Table Tennis World Tour","Sports"),
 famobi("3d-free-kick","3D Free Kick","Sports"),
 famobi("world-cup-penalty","World Cup Penalty","Sports"),
 famobi("8-ball-billiards-classic","8 Ball Billiards Classic","Sports"),
 famobi("the-little-giant","The Little Giant","Platformers"),
 fancade(action[0],"Action"),
];
export const communityGames=[
 ...racc.slice(1).map(g=>fancade(g,"Racing")),
 ...platformers.slice(1).map(g=>fancade(g,"Platformers")),
 ...action.slice(1).map(g=>fancade(g,"Action")),
 ...multiplayer.map(g=>fancade(g,"Multiplayer")),
 ...sports.map(g=>fancade(g,"Sports")),
 ...strategy.map(g=>fancade(g,"Strategy")),
 ...arcade.map(g=>fancade(g,"Arcade")),
];

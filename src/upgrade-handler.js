// An invalid upgrade or a broken individual connection must not crash the HTTP server.
export function createUpgradeHandler(trackSessionSocket,routeRequest){
 return (req,socket,head)=>{
  socket.on("error",()=>socket.destroy());
  try{
   if(req.url?.split("?")[0]!=="/wisp/"||!trackSessionSocket(req,socket)){socket.end();return;}
   routeRequest(req,socket,head);
  }catch{
   // Do not log URLs, cookie contents, or upstream error payloads.
   socket.destroy();
  }
 };
}

// Usage heartbeats are approximate telemetry. Coalesce their writes while keeping
// account changes, content, and audit records synchronously durable as before.
export function createUsageWriter(write,{delayMs=5000,onError=()=>console.error("Deferred usage save failed")}={}){
 let timer=null,dirty=false;
 function cancel(){if(timer!==null){clearTimeout(timer);timer=null;}}
 function schedule(){
   dirty=true;
   if(timer!==null)return;
   timer=setTimeout(()=>{
     timer=null;
     try{flush();}catch{onError();schedule();}
   },delayMs);
   timer.unref?.();
 }
 function writeNow(){
   write();
   dirty=false;
   cancel();
 }
 function flush(){if(dirty)writeNow();}
 return {schedule,writeNow,flush};
}

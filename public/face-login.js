// Human runs on this device. Only the face descriptor is sent to the server.
const byId=id=>document.getElementById(id);
const panel=byId("face-login-panel")||byId("face-enroll-panel");
const enroll=!!byId("face-enroll-panel");
const start=byId("face-start"),cancel=byId("face-cancel"),preview=byId("face-preview"),status=byId("face-status");
let stream=null,running=false,controller=null;
let humanReady=null;
const setStatus=message=>{if(status.textContent!==message)status.textContent=message;};
const request=async(path,body)=>{const res=await fetch("/api/face/"+path,{method:body===undefined?"GET":"POST",credentials:"same-origin",headers:body===undefined?{}:{"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});const data=await res.json();if(!res.ok)throw Error(data.error||"Face sign-in unavailable");return data;};
function stop(){stream?.getTracks().forEach(t=>t.stop());stream=null;preview.srcObject=null;preview.hidden=true;cancel.hidden=true;}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function getHuman(){
 if(!humanReady)humanReady=(async()=>{
  const {default:Human}=await import("/human/human.esm.js");
  const human=new Human({backend:"webgl",modelBasePath:"/human/models/",cacheModels:true,cacheSensitivity:0,debug:false,face:{enabled:true,detector:{maxDetected:2,rotation:true,skipFrames:0,skipTime:0},mesh:{enabled:true},iris:{enabled:false},description:{enabled:true,modelPath:"faceres.json",skipFrames:0,skipTime:0},emotion:{enabled:false},antispoof:{enabled:true,skipFrames:0,skipTime:0},liveness:{enabled:true,skipFrames:0,skipTime:0}},body:{enabled:false},hand:{enabled:false},object:{enabled:false},gesture:{enabled:false},segmentation:{enabled:false}});
  try { await human.load(); } catch (error) {
   // Some browsers disable IndexedDB; retry without persistent model caching.
   human.config.cacheModels=false;
   await human.load();
  }
  // Avoid a separate warmup inference while a login is already waiting.
  return human;
 })().catch(error=>{humanReady=null;throw error;});
 return humanReady;
}
async function scan(signal){
 // Start camera and model preparation concurrently, even on a cold load.
 const ready=getHuman().then(human=>({human}),error=>({error}));
 setStatus("Waiting for camera permission…");
 stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:"user",width:{ideal:640},height:{ideal:480}}});
 if(signal.aborted){stop();throw Error("Scan cancelled");}
 preview.srcObject=stream;preview.hidden=!enroll;await preview.play();
 setStatus("Preparing face recognition…");
 const prepared=await ready;if(signal.aborted)throw Error("Scan cancelled");
 if(prepared.error)throw prepared.error;
 const human=prepared.human;
 const until=Date.now()+(enroll?45000:12000);let samples=[],lastHint="",hintCount=0;
 function hint(message){
  if(message===lastHint)hintCount++;else{lastHint=message;hintCount=1;}
  if(hintCount>=2||!status.textContent.includes("Hold still"))setStatus(message);
 }
 setStatus("Center your face and hold still.");
 while(!signal.aborted&&Date.now()<until){
  const result=await human.detect(preview);if(signal.aborted)throw Error("Scan cancelled");
  const face=result.face?.[0],embedding=face?.embedding;
  if(result.face?.length!==1){samples=[];hint("Keep exactly one face in view.");}
  else if(!embedding||embedding.length===0){hint("Detecting facial features…");}
  else if(embedding.length!==1024){throw Error("Unexpected face descriptor ("+embedding.length+" values). Use your password and report this error.");}
  else if(!Array.from(embedding).every(Number.isFinite)){hint("Detecting facial features…");}
  else if((face.faceScore??face.boxScore??0)<0.6||Math.min(face.box[2],face.box[3])<100){hint("Move a little closer and face the camera.");}
  else if((face.real??0)<0.6||(face.live??0)<0.6){hint("Improve lighting and look directly at the camera.");}
  else{
   const candidate=Array.from(embedding);
   if(samples.length&&human.match.similarity(samples[0],candidate)<0.65)samples=[];
   samples.push(candidate);
   setStatus("Hold still · "+samples.length+"/3");
   if(samples.length===3){setStatus("Face captured. Verifying…");return samples[1];}
  }
  await wait(30);
 }
 throw Error(signal.aborted?"Scan cancelled":"Scan timed out. Check lighting and camera position, or use your password.");
}
if(panel&&start&&preview){
 let passwordInteraction=false;
 if(!enroll){
  const usePassword=()=>{passwordInteraction=true;if(running){controller?.abort();stop();}};
  for(const id of ["email","password"]){byId(id)?.addEventListener("input",usePassword);byId(id)?.addEventListener("focus",usePassword);}
  byId("password")?.form?.addEventListener("submit",usePassword);
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&running){controller?.abort();stop();}});
 }
 request("status").then(data=>{if(!enroll){panel.hidden=!data.enrolled;if(data.enrolled&&navigator.mediaDevices?.getUserMedia&&!passwordInteraction&&!document.hidden){start.click();}}else {byId("face-remove").hidden=!data.enrolled;status.textContent=data.enrolled?"Face sign-in enabled on this device.":"Not enabled on this device.";}}).catch(()=>{if(enroll)status.textContent="Face sign-in unavailable.";});
 cancel.onclick=()=>{controller?.abort();stop();};
 start.onclick=async()=>{
  if(running)return;
  const password=enroll?byId("face-password").value:"";
  if(enroll&&(!password||!byId("face-consent").checked)){status.textContent="Enter your current password and confirm consent first.";return;}
  if(!navigator.mediaDevices?.getUserMedia){status.textContent="Camera unavailable. Use a supported browser or password sign-in.";return;}
  running=true;start.disabled=true;cancel.hidden=false;controller=new AbortController();
  if(!enroll){start.hidden=true;cancel.textContent="Use password instead";}
  const timeout=!enroll?setTimeout(()=>{controller.abort();stop();setStatus("Face sign-in timed out. Use your password.");},20000):null;
  try{
   const embedding=await scan(controller.signal);stop();
   if(controller.signal.aborted)throw Error("Scan cancelled");
   if(enroll){await request("enroll",{password,consent:true,embedding});byId("face-password").value="";byId("face-remove").hidden=false;status.textContent="Face sign-in enabled on this device for 30 days.";}
   else{await request("login",{embedding});location.replace("/");}
  }catch(e){status.textContent=controller.signal.aborted&&!enroll?"Use your password or retry face sign-in.":e.message||"Face scan failed. Use your password.";}
  finally{clearTimeout(timeout);stop();running=false;start.disabled=false;start.hidden=false;if(!enroll)start.textContent="Retry face sign-in";if(enroll&&controller.signal.aborted)byId("face-password").value="";}
 };
 if(enroll)byId("face-remove").onclick=async()=>{if(running)return;try{await request("remove",{});byId("face-remove").hidden=true;status.textContent="Face sign-in removed.";}catch(e){status.textContent=e.message;}};
 window.addEventListener("pagehide",()=>{controller?.abort();stop();});
}


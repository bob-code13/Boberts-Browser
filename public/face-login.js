// Human runs on this device. Only the face descriptor is sent to the server.
const byId=id=>document.getElementById(id);
const panel=byId("face-login-panel")||byId("face-enroll-panel");
const enroll=!!byId("face-enroll-panel");
const start=byId("face-start"),cancel=byId("face-cancel"),preview=byId("face-preview"),status=byId("face-status");
let stream=null,running=false,controller=null;
const request=async(path,body)=>{const res=await fetch("/api/face/"+path,{method:body===undefined?"GET":"POST",credentials:"same-origin",headers:body===undefined?{}:{"Content-Type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});const data=await res.json();if(!res.ok)throw Error(data.error||"Face sign-in unavailable");return data;};
function stop(){stream?.getTracks().forEach(t=>t.stop());stream=null;preview.srcObject=null;preview.hidden=true;cancel.hidden=true;}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function scan(signal){
 status.textContent="Loading face recognition…";
 const {default:Human}=await import("/human/human.esm.js");
 const human=new Human({backend:"webgl",modelBasePath:"/human/models/",cacheModels:false,cacheSensitivity:0,debug:false,face:{enabled:true,detector:{maxDetected:2,rotation:true,skipFrames:0,skipTime:0},mesh:{enabled:true},iris:{enabled:false},description:{enabled:true,skipFrames:0,skipTime:0},emotion:{enabled:false},antispoof:{enabled:true,skipFrames:0,skipTime:0},liveness:{enabled:true,skipFrames:0,skipTime:0}},body:{enabled:false},hand:{enabled:false},object:{enabled:false},gesture:{enabled:false},segmentation:{enabled:false}});
 await human.load();if(signal.aborted)throw Error("Scan cancelled");
 stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:"user",width:{ideal:640},height:{ideal:480}}});
 if(signal.aborted){stop();throw Error("Scan cancelled");}
 preview.srcObject=stream;preview.hidden=false;await preview.play();
 const until=Date.now()+45000;let previous=null,accepted=0;
 while(!signal.aborted&&Date.now()<until){
  status.textContent="Look at the camera in good light.";
  const result=await human.detect(preview);if(signal.aborted)throw Error("Scan cancelled");
  const face=result.face?.[0];
  if(result.face?.length===1&&face?.embedding?.length===128&&(face.real??0)>=0.6&&(face.live??0)>=0.6&&(face.faceScore??face.boxScore??0)>=0.6&&Math.min(face.box[2],face.box[3])>=160){
   if(previous&&human.match.similarity(previous,face.embedding)<0.65)accepted=0;
   previous=Array.from(face.embedding);accepted++;
   if(accepted>=3)return previous;
  }else{previous=null;accepted=0;status.textContent="Center one real face in the camera and move closer if needed.";}
  await wait(220);
 }
 throw Error(signal.aborted?"Scan cancelled":"No reliable face scan. Try better lighting or use your password.");
}
if(panel&&start&&preview){
 request("status").then(data=>{if(!enroll)panel.hidden=!data.enrolled;else {byId("face-remove").hidden=!data.enrolled;status.textContent=data.enrolled?"Face sign-in enabled on this device.":"Not enabled on this device.";}}).catch(()=>{if(enroll)status.textContent="Face sign-in unavailable.";});
 cancel.onclick=()=>{controller?.abort();stop();};
 start.onclick=async()=>{
  if(running)return;
  const password=enroll?byId("face-password").value:"";
  if(enroll&&(!password||!byId("face-consent").checked)){status.textContent="Enter your current password and confirm consent first.";return;}
  if(!navigator.mediaDevices?.getUserMedia){status.textContent="Camera unavailable. Use a supported browser or password sign-in.";return;}
  running=true;start.disabled=true;cancel.hidden=false;controller=new AbortController();
  try{
   const embedding=await scan(controller.signal);stop();
   if(controller.signal.aborted)throw Error("Scan cancelled");
   if(enroll){await request("enroll",{password,consent:true,embedding});byId("face-password").value="";byId("face-remove").hidden=false;status.textContent="Face sign-in enabled on this device for 30 days.";}
   else{await request("login",{embedding});location.replace("/");}
  }catch(e){status.textContent=e.message||"Face scan failed. Use your password.";}
  finally{stop();running=false;start.disabled=false;if(enroll)byId("face-password").value="";}
 };
 if(enroll)byId("face-remove").onclick=async()=>{if(running)return;try{await request("remove",{});byId("face-remove").hidden=true;status.textContent="Face sign-in removed.";}catch(e){status.textContent=e.message;}};
 window.addEventListener("pagehide",()=>{controller?.abort();stop();});
}

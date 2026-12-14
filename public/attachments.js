"use strict";
window.createAttachment = function(input, preview, target, onError, onChange=()=>{}) {
  let value=null, sequence=0, pending=false;
  const image=preview.querySelector("img"), clearButton=preview.querySelector("button");
  function clear(){sequence++;pending=false;value=null;input.value="";image.removeAttribute("src");preview.hidden=true;onChange();}
  async function select(file){
    const ticket=++sequence; value=null;pending=true;preview.hidden=true;onChange();
    let bitmap;
    try {
      if (!file || !["image/jpeg","image/png","image/webp"].includes(file.type) || file.size>12*1024*1024) throw Error("Choose a JPEG, PNG or WebP under 12 MB.");
      bitmap=await createImageBitmap(file);
      if(Math.min(bitmap.width,bitmap.height)<50)throw Error("Image must be at least 50 × 50 pixels.");
      const canvas=document.createElement("canvas"), scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
      const ctx=canvas.getContext("2d",{alpha:false});ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      let data;for(let q=.85;q>=.3;q-=.1){data=canvas.toDataURL("image/jpeg",q);if(data.length<349500)break;}
      if(data.length>=349500)throw Error("Image is too large after compression.");
      if(ticket!==sequence)return;
      value=data;image.src=data;preview.hidden=false;
    }catch(e){if(ticket===sequence)onError(e);}finally{bitmap?.close();if(ticket===sequence){pending=false;onChange();}}
  }
  input.addEventListener("change",()=>{if(input.files[0])select(input.files[0]);});
  target.addEventListener("paste",e=>{const file=[...e.clipboardData.files].find(f=>f.type.startsWith("image/"));if(file&&!input.disabled){e.preventDefault();select(file);}});
  target.addEventListener("dragover",e=>{if(!input.disabled&&e.dataTransfer.types.includes("Files"))e.preventDefault();});
  target.addEventListener("drop",e=>{if(!input.disabled&&e.dataTransfer.files.length){e.preventDefault();select(e.dataTransfer.files[0]);}});
  clearButton.onclick=clear;
  return {clear,get value(){return value;},get pending(){return pending;}};
};

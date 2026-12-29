"use strict";
// macOS AppKit uses the default system file picker via WKUIDelegate. Exports
// are bounded chunks sent to our own WKScriptMessageHandlerWithReply only.
(()=>{
  const port=globalThis.webkit?.messageHandlers?.oyudentCAD;
  if(!port||globalThis.oyudentDesktop)return;
  let occupied=false,dirty=false;
  const message=(op,value="")=>port.postMessage({op,value});
  async function transfer(data,name){
    if(occupied)throw Error("Finish the other save or verification first.");
    occupied=true;
    try{
      const bytes=data instanceof Uint8Array?data:new Uint8Array(data);
      if(!bytes.length||bytes.length>256*1024*1024)throw Error("This desktop operation supports up to 256 MiB.");
      await message(1);
      for(let i=0;i<bytes.length;i+=768*1024){
        const part=bytes.subarray(i,i+768*1024);
        const b64=await new Promise((resolve,reject)=>{
          const r=new FileReader();
          r.onload=()=>resolve(r.result.slice(r.result.indexOf(",")+1));
          r.onerror=()=>reject(Error("Could not read the generated file."));
          r.readAsDataURL(new Blob([part]));
        });
        await message(2,b64);
      }
      if(name)return (await message(3,name))==="saved";
      const outcome=await message(4);
      return outcome?JSON.parse(outcome):null;
    }finally{occupied=false}
  }
  function checkClick(){
    if(!navigator.userActivation?.isActive)throw Error("Select a library source to continue.");
  }
  async function openLibrary(key){
    if(key!=="dundee"&&key!=="teethzip")throw Error("Unknown library source.");
    checkClick();
    return await message(5,key)==="opened";
  }
  let downloading=false;
  async function downloadLibrary(){
    checkClick();
    if(downloading)throw Error("A library download is already in progress.");
    downloading=true;
    try{
      const parts=[],deadline=Date.now()+45000;
      let bytes=0;
      if(await message(6)!=="started")throw Error("Could not start library download.");
      for(;;){
        if(Date.now()>deadline)throw Error("Library transfer timed out. Use the offline copy.");
        const chunk=await message(7);
        if(chunk==="")break;
        if(chunk==="."){await new Promise(resolve=>setTimeout(resolve,180));continue}
        if(typeof chunk!=="string"||chunk.length>1048576)throw Error("Unexpected library response.");
        const raw=atob(chunk);
        if(!raw.length||(!bytes&&!raw.startsWith("PK\x03\x04"))||(bytes+=raw.length)>4194304)
          throw Error("A library ZIP up to 4 MiB is required.");
        parts.push(Uint8Array.from(raw,c=>c.charCodeAt(0)));
      }
      if(bytes<30)throw Error("Incomplete library ZIP. Use the offline copy.");
      return new File(parts,"Dundee.zip",{type:"application/zip"});
    }finally{
      try{await message(8)}finally{downloading=false}
    }
  }
  globalThis.oyudentDesktop=Object.freeze({
    platform:"macos",save:transfer,auditSTL:bytes=>transfer(bytes,null),openLibrary,downloadLibrary
  });
  Object.defineProperty(window,"oyudentDirty",{get:()=>dirty,set:value=>{
    if(dirty!==!!value){dirty=!!value;message(0,dirty?1:0).catch(()=>{})}
  }});
})();

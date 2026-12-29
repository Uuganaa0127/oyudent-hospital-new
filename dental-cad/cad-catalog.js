"use strict";
// An offline anatomy catalog. The anatomy is already converted into checked
// .oylib data. A downloaded GLB can select only its exact known conversion.
// Never load executable extensions, textures, links or paths from the ZIP.
const CadCatalog=(()=>{
  const node=typeof module!=="undefined";
  const data=node?require("./cad-dundee"):CadDundee;
  const library=node?require("./cad-library"):CadLibrary;
  const byFile=new Map(data.files.map(r=>[r.file,Object.freeze(r)]));
  const byFDI=new Map(data.files.map(r=>[r.fdi,r]));
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const valid=fdi=>Number.isInteger(fdi)&&/^[1-4][1-8]$/.test(String(fdi));
  const family=n=>n%10<=2?1:n%10===3?2:n%10<=5?3:4;
  const opposite=n=>n+([1,3].includes(Math.floor(n/10))?10:-10);
  let cached;
  function included(){
    if(!cached){
      const bytes=Uint8Array.from(atob(data.encoded),ch=>ch.charCodeAt(0));
      const pack=library.decode(bytes);
      check(pack.items.length===byFile.size&&pack.items.every(i=>byFDI.get(i.fdi)?.label===i.label),
        "The bundled study pack is incomplete.");
      cached=pack;
    }
    return cached;
  }
  const record=file=>byFile.get(file.toLowerCase());
  async function verify(file,input){
    const row=record(file);
    const invalid="Use the unchanged Dundee permanent tooth GLB from the source ZIP, or install the offline copy.";
    check(row&&input?.byteLength===row.bytes,invalid);
    check(globalThis.crypto?.subtle,"Local verification unavailable. Install the offline copy instead.");
    const digest=new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",input));
    check(Array.from(digest,v=>v.toString(16).padStart(2,"0")).join("")===row.sha256,invalid);
    return row.fdi;
  }
  function subset(numbers){
    const fdis=[...new Set(numbers)].sort((a,b)=>a-b);
    check(fdis.length&&fdis.every(n=>byFDI.has(n)),"Choose a known permanent tooth from the source archive.");
    const pack=included();
    if(fdis.length===pack.items.length)return pack;
    const items=pack.items.filter(i=>fdis.includes(i.fdi));
    // Preserve the complete author and source notices when sharing subsets.
    return library.create("Dundee "+fdis.join(" "),items,pack);
  }
  function targets(p){
    if(p.kind==="cast"||!valid(p.tooth))return [];
    const span=["bridge","rpd"].includes(p.kind);
    const count=span?p.options?.units:1;
    if(Array.isArray(p.targets)&&p.targets.length===count&&p.targets.every(valid))return p.targets;
    return Array.from({length:count},(_,i)=>{
      const n=p.tooth+i-(p.kind==="bridge"?1:0);
      return valid(n)&&Math.floor(n/10)===Math.floor(p.tooth/10)?n:null;
    });
  }
  function donors(items,fdi,mode="target"){
    if(!valid(fdi)||mode==="all")return items;
    if(mode==="family")return items.filter(i=>(fdi<30)===(i.fdi<30)&&family(fdi)===family(i.fdi));
    return [fdi,opposite(fdi)].map(n=>items.find(i=>i.fdi===n)).filter(Boolean).slice(0,1);
  }
  return Object.freeze({included,record,verify,subset,targets,donors,opposite});
})();
if(typeof module!=="undefined")module.exports=CadCatalog;

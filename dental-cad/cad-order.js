"use strict";
// All numbers are permanent FDI. Ordered spans traverse a physical arch,
// including 11–21 and 41–31. Neither the scan nor its geometry is renumbered.
const CadOrder=(()=>{
  const P=typeof module==="undefined"?CadProject:require("./cad-project");
  const auto=typeof module==="undefined"?CadAuto:require("./cad-auto");
  const rows=[1,4].map(q=>Array.from({length:16},(_,i)=>i<8?10*q+8-i:10*(q===1?2:3)+i-7));
  const limits={crown:[1,1],bridge:[3,6],veneer:[1,1],rpd:[1,8],cast:[0,0]};
  const upper=n=>n<30;
  function range(a,b){
    const row=rows[upper(a)?0:1],x=row.indexOf(a),y=row.indexOf(b);
    if(x<0||y<0)throw Error("Select both ends on the same arch.");
    return x<=y?row.slice(x,y+1):row.slice(y,x+1).reverse();
  }
  function targets(p){
    if(p.kind==="cast")return [];
    if(p.targets?.length)return p.targets.slice();
    const t=p.tooth-(p.kind==="bridge"?1:0);
    return Array.from({length:p.options.units||1},(_,i)=>t+i).filter(auto.validFDI);
  }
  function validate(kind,list){
    const [min,max]=limits[kind];
    if(list.length<min||list.length>max)throw Error(kind==="bridge"?"Choose two supports spanning 3–6 teeth.":kind==="rpd"?"Select 1–8 adjacent replacement teeth.":"Choose a tooth first.");
    if(!list.length)return;
    const ordered=range(list[0],list.at(-1));
    if(ordered.length!==list.length||ordered.some((x,i)=>x!==list[i]))throw Error("Select continuous teeth in the order of the span.");
  }
  function select(kind,prior,n){
    if(!auto.validFDI(n))throw Error("Select a permanent tooth.");
    if(kind==="cast")return [];
    if(limits[kind][1]===1||prior.length!==1||upper(prior[0])!==upper(n))return [n];
    const list=range(prior[0],n);
    if(list.length>limits[kind][1])throw Error("This restoration supports up to "+limits[kind][1]+" units.");
    return list;
  }
  function aroundPontic(n){
    const row=rows[upper(n)?0:1],i=row.indexOf(n);
    if(i<=0||i===row.length-1)throw Error("Select a pontic with one support on each side.");
    return row.slice(i-1,i+2);
  }
  function reset(p,kind,list){
    validate(kind,list);
    const next=P.reset(p,kind);
    next.targets=list.slice();
    next.tooth=list[kind==="bridge"?1:0]||p.tooth;
    if(kind==="crown")next.options.kind=auto.toothForm(next.tooth);
    if(kind==="bridge")next.options.fdiAnatomy=true;
    if(kind==="bridge"||kind==="rpd")next.options.units=list.length;
    return next;
  }
  function title(kind,list){
    return P.kinds[kind]+(list.length?" · "+list.join(" / "):"");
  }
  return {rows,limits,select,targets,validate,reset,title,aroundPontic};
})();
if(typeof module!=="undefined")module.exports=CadOrder;

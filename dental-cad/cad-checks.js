"use strict";
// Navigation uses explicit prerequisites. A visit alone is never a successful check.
const CadChecks=(()=>{
  const node=typeof module!=="undefined",P=node?require("./cad-project"):CadProject,O=node?require("./cad-order"):CadOrder;
  function missing(p,step){
    if(!p.raw||!p.scan?.triangles?.length)return "Load a working scan.";
    if(step===7){
      try{O.validate(p.kind,O.targets(p))}catch(e){return e.message}
    }
    if(step===5&&(!P.axes.includes(p.axis)||!p.tilt?.every(Number.isFinite)))return "Select the insertion axis.";
    if(step===1){
      const need=P.siteCount(p.kind);
      if(p.sites.length<need)return need===2?"Pick "+(p.sites.length?"the second support.":"two supports on the scan."):"Pick the working site.";
      if(p.kind==="crown"&&!p.trace)return "Detect or close the margin.";
      if(need===2&&Math.hypot(...p.sites[0].slice(0,2).map((v,i)=>v-p.sites[1][i]))<1)
        return "Pick two different support centers.";
    }
    if([2,3,6,4].includes(step)&&!p.result)return p.kind==="cast"?"Build the study model.":p.kind==="bridge"?"Build the bridge.":"Generate a design.";
    if(p.result&&[2,3,6,4].includes(step)){
      if(!p.result.mesh?.triangles?.length||p.kind!==p.result.kind)return "Regenerate the design.";
      if(p.kind==="bridge"&&p.result.anatomy?.teeth?.length!==p.options.units)return "Review bridge unit count.";
    }
    return "";
  }
  function route(p,step){
    if([2,3,4,6].includes(step)&&!p.result){
      if(p.kind!=="cast"&&missing(p,1))return {step:1,hint:missing(p,1)};
      if(step!==2)return {step:2,hint:missing(p,2)};
    }
    return {step};
  }
  function inspect(p,i){
    const issue=missing(p,i);if(issue)throw Error(issue);
    const report=(title,detail,review=false)=>({title,detail,review});
    const fixed=v=>Number.isFinite(v)?v.toFixed(2)+" mm":"No sample";
    if(i===7){
      const names=O.targets(p);
      return report(P.kinds[p.kind],p.kind==="cast"?"No tooth selection required.":(p.kind==="bridge"?
        "Supports "+names[0]+" and "+names.at(-1)+". Pontics "+names.slice(1,-1).join(", "):"FDI "+names.join(", "))+". Confirm the site on the scan.");
    }
    if(i===5){
      const map=(node?require("./cad-survey"):CadSurvey).map(p.scan);
      if(!map.count)throw Error("No surface samples along this axis.");
      return report("Survey along "+p.axis,map.count.toLocaleString()+" sampled vertices. "+(100*map.blocked).toFixed(1)+"% obscured. Check Show undercuts before choosing the insertion direction.");
    }
    if(i===1){
      if(p.kind==="crown"){
        if(p.trace.ring.length!==96||p.trace.ring.some(v=>!v.every(Number.isFinite)))throw Error("Check the margin for missing samples.");
        let length=0;
        const ring=p.trace.ring;
        for(let j=0;j<ring.length;j++)length+=Math.hypot(...ring[j].map((v,k)=>v-ring[(j+1)%ring.length][k]));
        if(!(length>0))throw Error("Trace the margin again.");
        return report("Closed margin","96 surface samples · "+fixed(length)+" circumference. Check the full outline from the sides.");
      }
      const q=p.result?p:P.generate(p);
      return report("Sites support a preview",p.kind==="veneer"?"The selected site produced a veneer.":q.result.anatomy.teeth.length+" units generated from the marked sites. Confirm their order and placement.");
    }
    if(i===6){
      const map=p.opposing?(node?require("./cad-analysis"):CadAnalysis).clearance(p.result.mesh,p.opposing,p.result):
        (node?require("./cad-contacts"):CadContacts).proximal(p.result,p.scan,p.trace);
      if(!p.opposing)return report("Opposing scan missing","Bite check unavailable. Nearest working surface "+fixed(map.min)+". Load an aligned opposing arch for a bite check.",true);
      return report("Registered bite",map.count?"Smallest sampled vertical gap "+fixed(map.min)+". Coverage "+Math.round(100*map.coverage)+"%. Negative values indicate overlap.":"No overlapping samples. Check the two scan frames.",!map.count||map.min<0);
    }
    if([2,3,4].includes(i)){
      const bytes=P.exportSTL(p),count=(bytes.byteLength-84)/50;
      return report("STL geometry passed",count.toLocaleString()+" triangles. The full mesh was checked in scan coordinates. Inspect fit and contacts independently.");
    }
    throw Error("Open the scan inspector.");
  }
  // Rebuild from native vertices. An edited working surface invalidates margin
  // indices and the former fit. A new opposing surface invalidates bite checks.
  function repaired(p,role,preview){
    if(!preview?.changed)return p;
    if(p.kind==="splint"&&["working","opposing"].includes(role)){
      const S=typeof module!=="undefined"?require("./cad-splint-case"):CadSplintCase;
      return role==="opposing"?S.opposing(p,preview.mesh):S.create(preview.mesh,p);
    }
    if(role==="opposing")return P.opposite(p,preview.mesh);
    if(role!=="working")throw Error("Choose the working or opposing scan.");
    P.create(preview.mesh,p.kind,p.axis);
    const next=P.reset({...p,raw:preview.mesh});
    return {...next,options:p.options};
  }
  return {missing,route,inspect,repaired};
})();
if(typeof module!=="undefined")module.exports=CadChecks;

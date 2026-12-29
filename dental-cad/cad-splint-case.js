"use strict";
// A splint owns its records, border and editable paired surfaces. Native
// geometry stays untouched by camera changes, insertion and excursions.
const CadSplintCase=(()=>{
  const node=typeof module!=="undefined";
  const P=node?require("./cad-project"):CadProject,F=node?require("./cad-file"):CadFile;
  const O=node?require("./cad-outline"):CadOutline,G=node?require("./cad-splint"):CadSplint;
  const T=node?require("./cad-splint-tools"):CadSplintTools,W=node?require("./cad-worksite"):CadWorksite;
  const V=node?require("./cad-view"):CadView,STL=node?require("./restoration-export"):RestorationExport;
  const R=node?require("./cad-splint-relief"):CadSplintRelief;
  const assert=(ok,message="Check splint settings.")=>{if(!ok)throw Error(message)};
  const limits={opening:["Bite opening",0,12,.1,0,"mm"],minWall:["Wall warning",.1,5,.05,.8,"mm"],target:["Target clearance",0,2,.05,.1,"mm"],limit:["Maximum cut",0,2,.05,.4,"mm"]};
  const presets={
    anatomy:{name:"Anatomic",values:{flatness:0,smooth:.35,edgeRound:.45}},
    balance:{name:"Balanced",values:{flatness:.3,smooth:.5,edgeRound:.45}},
    flat:{name:"Flat plane",values:{flatness:1,smooth:.7,edgeRound:.6}}
  };
  function settings(options={},specs=G.params){
    const out={};
    for(const [key,[label,min,max,,init]] of Object.entries(specs)){
      const n=options[key]===undefined?init:options[key];
      assert(Number.isFinite(n)&&n>=min&&n<=max,"Check "+label.toLowerCase()+".");
      out[key]=n;
    }
    return out;
  }
  function create(raw,{other=null,arch="upper",axis="+Z",tilt=[0,0],title="New splint",demo=false,options={},checks={}}={}){
    assert(["upper","lower"].includes(arch)&&typeof title==="string"&&title.trim()&&title.length<=64,"Check arch and case ID.");
    assert(P.axes.includes(axis)&&Array.isArray(tilt)&&tilt.length===2&&tilt.every(v=>Number.isFinite(v)&&Math.abs(v)<=70),"Check insertion axis.");
    function check(m){const {span}=V.bounds(m);assert(span>=10&&span<=180&&m.triangles?.length,"Use one full arch in millimetres.")}
    check(raw);if(other)check(other);
    return {kind:"splint",raw,other,arch,axis,tilt,title,demo:demo===true,scan:P.work(raw,axis,tilt),opposing:P.work(other,axis,tilt),
      options:settings(options),checks:settings(checks,limits),outline:[],result:null,base:null,edited:false};
  }
  function orient(p,axis,tilt){return create(p.raw,{...p,axis,tilt})}
  function opposing(p,other){
    if(other){const {span}=V.bounds(other);assert(span>=10&&span<=180,"Check the opposing scan scale.")}
    return {...p,other,opposing:P.work(other,p.axis,p.tilt),checks:{...p.checks,opening:0}};
  }
  function contour(p,line){
    if(line.length)O.validate(line);
    return {...p,outline:line,result:null,base:null,edited:false};
  }
  function build(p,options=p.options,line=p.outline){
    const ring=line?.length?line:O.suggest(p.scan);
    O.validate(ring);
    const opts=settings(options),result=G.generate(p.scan,ring,opts);
    return {...p,outline:ring,result,options:opts,base:result.mesh.vertices,edited:false};
  }
  function pose(p,motion={}){
    if(!p.opposing)return null;
    const pivot=V.bounds(p.scan).center;
    return W.articulate(p.opposing,pivot,{...motion,vertical:p.checks.opening+(motion.vertical||0)});
  }
  // All poses are simulated, using the same axes for the two registered scans.
  // A vertical translation shifts every available axial gap by the same amount.
  function firstContact(p,motion={}){
    const reference={...motion,vertical:0};
    const map=T.bite(p.result,pose(p,reference));
    assert(map.count>0,"No opposing samples in this pose. Check the scan coordinates.");
    const cross=node?require("./cad-splint-cross"):CadSplintCross;
    const minimum=cross.index(p.result,0).compare(pose(p,reference),map.min).min;
    const vertical=Math.round(-minimum*1000)/1000;
    assert(vertical>=-5&&vertical<=8,"First contact is outside the movement range. Inspect the registration and opening.");
    return {...reference,vertical};
  }
  function referenceBite(p){
    assert(p.opposing&&p.result,"A built splint and opposing arch are required.");
    return T.bite(p.result,pose(p));
  }
  function sweep(p,motion={}){
    return sweepFrom(p,motion,referenceBite(p));
  }
  function sweepFrom(p,motion,reference,fullPaths){
    const source=p.result.mesh,values=new Float32Array(source.vertices.length/3).fill(NaN);
    const hits=new Uint8Array(values.length),positions=[];
    for(const t of [0,.25,.5,.75,1]){
      const step={arm:motion.arm};
      for(const k of ["side","vertical","forward","angle"])step[k]=(motion[k]??0)*t;
      const at=t===0?reference:T.bite(p.result,pose(p,step));
      positions.push({t,min:at.min,count:at.count,coverage:at.coverage});
      for(let i=1;i<values.length;i+=2)if(Number.isFinite(at.values[i])){
        if(!hits[i]||at.values[i]<values[i])values[i]=at.values[i];
        hits[i]++;
      }
    }
    let count=0,complete=0,min=Infinity,max=-Infinity;
    for(let i=1;i<values.length;i+=2)if(hits[i]){
      if(hits[i]===positions.length){
        complete++;
        if(fullPaths)fullPaths[i]++;
      }
      count++;min=Math.min(min,values[i]);max=Math.max(max,values[i]);
    }
    return {mode:"gap",values,source,positions,route:true,min:count?min:NaN,max:count?max:NaN,count,
      coverage:count/(values.length/2),complete:complete/(values.length/2)};
  }
  // Each path starts at the saved opening. Share the initial projection and
  // count each exterior vertex once, at its smallest measured axial gap.
  function motionReview(p,excursion=2){
    assert(Number.isFinite(excursion)&&excursion>0&&excursion<=8,"Set excursion above zero and up to 8 mm.");
    const reference=referenceBite(p),{opening,target}=p.checks,v=p.result.mesh.vertices;
    const values=reference.values.slice(),fullPaths=new Uint8Array(values.length);
    function review(id,side,forward){
      const motion={side,forward};
      const map=id==="reference"?reference:sweepFrom(p,motion,reference,fullPaths);
      const {min,count,coverage,complete=coverage,positions=[{t:0,min,count,coverage}]}=map;
      let belowTarget=0,overlap=0,focus=null;
      for(let i=1;i<map.values.length;i+=2){
        const gap=map.values[i];
        if(!Number.isFinite(gap))continue;
        if(!Number.isFinite(values[i])||gap<values[i])values[i]=gap;
        if(gap<target-1e-5)belowTarget++;
        if(gap< -1e-5)overlap++;
        if(!focus&&gap===min)focus=[v[3*i],v[3*i+1],v[3*i+2]];
      }
      const row={id,motion,min,count,belowTarget,overlap,coverage,complete,positions};
      // Navigation only. Exclude scan coordinates from JSON and object spreads.
      return Object.defineProperty(row,"focus",{value:focus});
    }
    const rows=[review("reference",0,0),review("left",-excursion,0),
      review("right",excursion,0),review("front",0,-excursion)];
    // Combine the minimum per vertex across every path. A sample is complete
    // only when all poses on every path had opposing geometry there.
    let count=0,complete=0,min=Infinity,max=-Infinity;
    for(let i=1;i<values.length;i+=2)if(Number.isFinite(values[i])){
      count++;min=Math.min(min,values[i]);max=Math.max(max,values[i]);
      if(fullPaths[i]===rows.length-1)complete++;
    }
    const envelope={source:p.result.mesh,mode:"gap",route:true,values,min:count?min:NaN,max:count?max:NaN,
      count,coverage:count/(values.length/2),complete:complete/(values.length/2)};
    Object.defineProperty(envelope,"completeMask",{value:fullPaths.map(n=>Number(n===rows.length-1))});
    return Object.defineProperty({excursion,opening,target,rows},"envelope",{value:envelope});
  }
  function edited(p,change){
    if(!change.changed||change.result===p.result)return p;
    return {...p,result:change.result,edited:true};
  }
  function save(p,credits){
    if(p.outline.length)O.validate(p.outline);
    const {kind,arch,axis,tilt,options,checks,outline,demo,title,edited}=p;
    const local=R.encode(p.result);
    const version=local||options.blockSlope!==G.defaults.blockSlope?2:1;
    const meta={kind,version,arch,title,axis,tilt,options,checks,outline,demo,edited,generated:!!p.result};
    if(local)meta.local=local;
    if(demo&&credits)meta.studyCredits=credits;
    return F.encode({meta,scan:p.raw,opposing:p.other,base:p.base,final:p.result?.mesh.vertices??null});
  }
  function load(bytes){
    const {meta:m,scan,opposing,base,final}=F.decode(bytes);
    const customSlope=m.options?.blockSlope!==undefined&&m.options.blockSlope!==G.defaults.blockSlope;
    assert(m.kind==="splint"&&m.version===(m.local!==undefined||customSlope?2:1)&&
      typeof m.generated==="boolean"&&!!base===m.generated&&typeof m.edited==="boolean","Choose an editable .oysplint case.");
    if(m.local!==undefined)assert(m.version===2&&m.generated,"Invalid splint edit map.");
    assert(Array.isArray(m.outline)&&m.outline.length<=256&&m.outline.every(v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e5)),"Damaged border.");
    const p=contour(create(scan,{...m,other:opposing}),m.outline);
    if(!m.generated)return p;
    assert(p.outline.length,"A generated splint needs a border.");
    const built=build(p),q=m.local===undefined?built:R.decode(built,m.local);
    assert(!q.result.relief||m.edited,"Missing relief edit flag.");
    assert(q.base.length===base.length&&base.every((v,i)=>Math.abs(v-q.base[i])<.0002),"This file uses different splint geometry. Reopen in the original version.");
    if(!m.edited)assert(final.every((v,i)=>v===base[i]),"Unexpected exterior edits.");
    return {...q,result:T.resume(q.result,final),edited:m.edited};
  }
  function stl(p){
    assert(p.result,"Build the shell first.");
    return STL.encode(p.result.mesh,P.native(p.axis,p.tilt));
  }
  function check(p){
    assert(p.result,"Build the shell first.");
    const {minWall,target}=p.checks;
    return T.preflight(p.result,pose(p),{minWall,gap:target});
  }
  const previousScans=new WeakMap(),priorPaths=new WeakMap(),priorChecks=new WeakMap();
  function scanReview(mesh){
    if(!mesh)return null;
    if(!previousScans.has(mesh)){
      const R=node?require("./cad-repair"):CadRepair;
      const s=R.inspect(mesh,{maxHole:0});
      const fields=["faces","duplicateFaces","degenerateFaces","windingErrors","nonManifoldEdges","ambiguousBoundaryEdges","orientationConflicts","openLoops","components","limited"];
      previousScans.set(mesh,Object.fromEntries(fields.map(k=>[k,s[k]])));
    }
    return previousScans.get(mesh);
  }
  function paths(p){
    if(!p.opposing)return null;
    if(!priorPaths.has(p)){
      const cross=node?require("./cad-splint-cross"):CadSplintCross;
      priorPaths.set(p,cross.review(p,motionReview(p),pose));
    }
    return priorPaths.get(p);
  }
  function inspect(p){
    if(priorChecks.has(p))return priorChecks.get(p);
    const fitTool=node?require("./cad-splint-fit"):CadSplintFit;
    const summary=check(p),warnings=summary.warnings.slice();
    const motion=paths(p),fit=fitTool.map(p);
    const scans={working:scanReview(p.raw),opposing:scanReview(p.other)};
    for(const [role,m] of Object.entries(scans)){
      if(!m)continue;
      const problems=[];
      if(m.nonManifoldEdges)problems.push(m.nonManifoldEdges+" non-manifold edges");
      if(m.windingErrors||m.orientationConflicts)problems.push("inconsistent winding");
      if(m.duplicateFaces||m.degenerateFaces)problems.push("duplicate or collapsed triangles");
      if(m.limited)problems.push("incomplete inspection");
      if(problems.length)warnings.push((role==="working"?"Working":"Opposing")+" scan has "+problems.join(", ")+".");
    }
    if(fit.above)warnings.push(fit.above+" fitting samples are more than 0.50 mm from the working scan. Inspect the highlighted regions.");
    if(p.result.relief)warnings.push("Local relief moves both surfaces. Recheck the fit, wall distances and bite after editing.");
    if(motion){
      if(motion.rows[0].surface.belowFaces)warnings.push("The reference bite falls below the target between or at sampled vertices.");
      const groups=motion.rows.slice(1).filter(row=>row.surface.belowFaces>0);
      if(groups.length)warnings.push("Simulated paths below the gap target include "+groups.map(row=>row.id+" ("+row.surface.belowFaces+" triangle checks)").join(", ")+".");
      if(motion.envelope.complete<.99999)warnings.push((100*motion.envelope.complete).toFixed(1)+"% of exterior samples have opposing data in all 13 simulated positions.");
    }
    const result={...summary,warnings,scans,motion,fit};
    const regions=node?require("./cad-splint-regions"):CadSplintRegions;
    result.regions=regions.audit(p,result);
    priorChecks.set(p,result);
    return result;
  }
  function report(p,quality,audit){
    const m=quality,range=a=>a?{minimum:a.min,maximum:a.max,samples:a.count,coverage:a.coverage}:null;
    return {format:"Oyudent splint review 1",units:"mm",arch:p.arch,example:p.demo,orientation:{axis:p.axis,tilt:p.tilt},
      shell:p.options,review:p.checks,outlinePoints:p.outline.length,estimatedSamples:p.result.metrics.estimated,
      blockOut:{method:"Axial lift above supported samples before clearance and painted relief",slope:p.options.blockSlope,
        maximum:p.result.metrics.maxLift,mean:p.result.metrics.meanLift,aboveFiveMicrons:p.result.metrics.lifted},
      localRelief:R.summary(p.result),regions:m.regions,
      inspection:{wall:range(m.wall),vertical:range(m.vertical),thin:m.thin,bite:range(m.bite),overlap:m.overlap,belowTarget:m.belowGap},
      ...(m.scans?{scans:m.scans,fit:{...range(m.fit),aboveHalfMillimetre:m.fit.above,rimP95:m.fit.rimP95},
        motion:m.motion?{...m.motion,axisConvention:"Left -X, right +X, front -Y in the insertion frame. Simulated movements, not measured jaw motion.",
          minimum:m.motion.surfaceMin,vertexMinimum:m.motion.envelope.min,complete:m.motion.envelope.complete,any:m.motion.envelope.coverage}:null}:{}),
      triangles:p.result.mesh.triangles.length/3,audit,warnings:[
        ...(p.demo?["Teaching study with illustrative alignment. No measured bite registration."]:[]),
        ...(audit?.nativeUnavailable?["The native audit was unavailable."]:[]),...m.warnings
      ],
      scope:"Geometric estimates for research only. No clinical or manufacturing validation."};
  }
  return Object.freeze({create,orient,opposing,contour,build,edited,pose,firstContact,sweep,motionReview,settings,save,load,stl,check,inspect,scanReview,paths,report,limits,presets});
})();
if(typeof module!=="undefined")module.exports=CadSplintCase;

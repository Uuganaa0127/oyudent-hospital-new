"use strict";
// A local, bounded search. Keep scan coordinates, the accepted finish line,
// fitting surface, insertion axis and axial gap fixed. No score is a claim
// about tissue, material strength or suitability for fabrication.
const CadProposals=(()=>{
  const node=typeof module!=="undefined";
  const P=node?require("./cad-project"):CadProject;
  const analysis=node?require("./cad-analysis"):CadAnalysis;
  const contacts=node?require("./cad-contacts"):CadContacts;
  const span=node?require("./cad-span"):CadSpan;
  const crown=node?require("./cad-crown"):CadCrown;
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
  const finite=Number.isFinite;
  const validFDI=n=>Number.isInteger(n)&&/^[1-4][1-8]$/.test(String(n));
  const family=n=>n%10<3?"incisor":n%10===3?"canine":n%10<6?"premolar":"molar";
  const body=n=>n>30&&n%10===6?"five":family(n);
  const quadrant=n=>Math.floor(n/10);
  const mirrorOf=n=>n+(quadrant(n)%2?10:-10);
  const pct=portion=>Math.round(portion*100)+"%";
  const mm=value=>value.toFixed(2)+" mm";
  const kinds=["crown","veneer","bridge","rpd"];

  function settings({target=.1,minWall=.5,limit=.3,adapt=true}={}){
    check(finite(target)&&target>=0&&target<=2&&finite(minWall)&&minWall>=.1&&minWall<=5&&
      finite(limit)&&limit>=0&&typeof adapt==="boolean","Review the gap, wall and reduction controls.");
    // Even when the manual controls allow a deeper cut, automatic reduction
    // does one pass and caps the change from that proposal at 0.30 mm.
    return {target,minWall,limit:Math.min(.3,limit),adapt};
  }
  function clearance(p){
    return p.opposing?analysis.clearance(p.result.mesh,p.opposing,p.result):null;
  }
  const covered=gap=>gap?.count>=32&&gap.coverage>=.65;
  function measure(p,controls,change,clear){
    const wall=analysis.thickness(p.result);
    const sorted=wall.values.filter(finite).sort();
    check(sorted.length,"No sampled fitting surface is available.");
    const wallP10=sorted[Math.floor(.1*(sorted.length-1))];
    const near=contacts.proximal(p.result,p.scan,p.trace);
    const flags=[];
    const gap=clear?.count?clear.min:null;
    let overlap=null;
    if(gap!==null){
      let count=0;
      for(const d of clear.values)if(d<0)count++;
      overlap=count/clear.count;
    }
    if(!p.opposing)flags.push("No opposing scan. Bite gap unknown.");
    else if(gap===null)flags.push("No opposing samples. Check alignment and bite direction.");
    else{
      if(!covered(clear))flags.push("Limited bite samples ("+pct(clear.coverage)+" coverage). Check registration.");
      if(gap>2)flags.push("Large bite gap. Verify scan alignment.");
      if(gap<0)flags.push("Vertical overlap remains. Review the bite map.");
      else if(gap<controls.target-.005)flags.push("Some bite samples fall below the requested gap.");
    }
    if(wallP10<controls.minWall)flags.push("At least 10% of sampled wall distances fall below the selected floor.");
    else if(wall.min<controls.minWall)flags.push("Local wall distances below the selected floor. Inspect the rim.");
    if(!near.count)flags.push("No working surface sampled within 2 mm.");
    else if(near.min<.025)flags.push("Very close to the working scan. Unsigned distance cannot detect penetration.");
    return {wall:wall.min,wallP10,gap,gapCoverage:clear?.coverage||0,overlap,
      near:near.count?near.min:null,nearCoverage:near.coverage,reduction:change?.maxReduction||0,
      changed:change?.changed||0,flags,verified:false};
  }
  function verify(p,metrics){
    // Use precisely the same closed-surface, winding and intersection
    // checks (in the same coordinate frame) as the final STL export.
    P.exportSTL(p);
    metrics.verified=true;
  }
  function inspect(p,args={}){
    check(p?.result&&kinds.includes(p.kind),"Generate a restoration to inspect.");
    const metrics=measure(p,settings(args),null,clearance(p));
    try{verify(p,metrics)}catch(e){metrics.flags.push(e.message)}
    return metrics;
  }
  function sameFittingSide(first,next){
    const a=first.mesh.vertices,b=next.mesh.vertices;
    if(a.length!==b.length||first.kind!==next.kind)return false;
    if(first.kind==="crown"){
      if(next.outerStart!==first.outerStart)return false;
      for(let i=0;i<3*first.outerStart;i++)if(a[i]!==b[i])return false;
    }else for(let i=0;i<a.length;i+=6){
      if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])return false;
    }
    return true;
  }
  function sameShape(a,b){
    const v=a.mesh.vertices,w=b.mesh.vertices;
    if(v.length!==w.length)return false;
    for(let i=0;i<v.length;i++)if(Math.abs(v[i]-w[i])>.002)return false;
    return true;
  }

  // Estimate the unsigned local tangent from occupied sectors outside
  // the prep. Count each sector once, independent of scan tessellation.
  // Require bilateral support and keep the operator's nonzero rotation.
  function archAngle(p){
    if(p.options.angle)return p.options.angle;
    const {ring,center:[cx,cy],profiles}=p.trace;
    const radius=ring.reduce((s,q)=>s+Math.hypot(q[0]-cx,q[1]-cy),0)/ring.length;
    const n=72,bins=new Uint8Array(n),v=p.scan.vertices;
    const floor=profiles[0][0]-.6;
    for(let i=0;i<v.length;i+=3){
      if(v[i+2]<floor)continue;
      const x=v[i]-cx,y=v[i+1]-cy,r2=x*x+y*y;
      if(r2<(1.32*radius)**2||r2>(3.2*radius)**2)continue;
      const k=Math.round(Math.atan2(y,x)*n/(2*Math.PI));
      bins[(k+n)%n]=1;
    }
    let c=0,s=0,count=0,paired=0;
    for(let i=0;i<n;i++)if(bins[i]){
      const a=i*4*Math.PI/n;
      c+=Math.cos(a);s+=Math.sin(a);count++;
      paired+=bins[(i+n/2)%n];
    }
    if(paired<6||paired<.3*count||Math.hypot(c,s)<.45*count)return 0;
    const angle=Math.round(90*Math.atan2(s,c)/Math.PI);
    return Math.abs(angle)<3?0:angle;
  }
  function dimensions(p,angle){
    const {ring,center}=p.trace,t=angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t);
    let x=0,y=0;
    for(const q of ring){
      const u=q[0]-center[0],v=q[1]-center[1];
      x=Math.max(x,Math.abs(c*u+s*v));y=Math.max(y,Math.abs(c*v-s*u));
    }
    return [2*x,2*y];
  }
  // Library teeth are never silently taken from the other arch. Prefer the
  // ordered FDI, then its contralateral. A same-family fallback must be named.
  function matches(items,tooth,width,depth){
    if(!validFDI(tooth))return [];
    const choices=[];
    for(const item of items){
      const fdi=item?.fdi,r=item?.reference;
      if(!validFDI(fdi)||(fdi<30)!==(tooth<30)||family(fdi)!==family(tooth)||
        !finite(r?.width)||!finite(r.depth)||!finite(r.coverage)||
        typeof item.name!=="string"||!item.name.trim()||item.name.length>112||
        /[\u0000-\u001f\u007f<>]/.test(item.name))continue;
      const mirror=quadrant(tooth)!==quadrant(fdi);
      const aspect=Math.abs(Math.log(r.width*depth/(r.depth*width)));
      const size=Math.abs(Math.log(r.width*r.depth/(width*depth)));
      if(!(aspect<=.8&&size<=1.8))continue;
      const preference=fdi===tooth?0:fdi===mirrorOf(tooth)?1:2+Math.abs(tooth%10-fdi%10);
      const loss=preference+aspect*.32+size*.11+(1-r.coverage)*.1;
      choices.push({fdi,mirror,name:item.name.trim(),reference:r,loss});
    }
    choices.sort((a,b)=>a.loss-b.loss);
    const valid=[];
    for(const choice of choices){
      try{crown.validateReference(choice.reference);valid.push(choice)}
      catch{continue}
      if(valid.length>=3)break;
    }
    return valid;
  }
  function quantize(key,value){
    const [,lo,hi,step]=P.params[key];
    return +clamp(lo+Math.round((value-lo)/step)*step,lo,hi).toFixed(4);
  }
  function personalOptions(p,preferred){
    const o={...p.options};
    for(const k of p.kind==="crown"?["extra","detail","scale","angle"]:["thickness"]){
      if(finite(preferred?.[k]))o[k]=quantize(k,preferred[k]);
    }
    return o;
  }
  function recipes(p,first,items,preferred,prediction){
    const o=p.options,plans=[];
    function add(title,detail,options,prior,meta={}){
      plans.push({title,detail,options,prior,...meta});
    }
    if(prediction?.count>0||preferred&&Object.keys(preferred).length){
      const learned=prediction?.count>0;
      add(learned?"Learned style":"Preferred settings",
        learned?"Local model from "+prediction.count+" saved example"+(prediction.count===1?"":"s")+".":"Uses the preferred exterior settings.",
        personalOptions(p,preferred||prediction?.options),-.08,{style:true,learned});
    }
    if(p.kind==="crown"){
      const angle=archAngle(p),dims=dimensions(p,angle);
      const donors=matches(items,p.tooth,...dims);
      for(const d of donors.slice(0,2)){
        const title=(d.mirror?"Mirrored ":"")+"FDI "+d.fdi;
        const angleText=angle===o.angle?"":" Neighbour axis "+angle+"°.";
        const detail=d.name+" · "+(d.fdi===p.tooth?"same tooth":d.fdi===mirrorOf(p.tooth)?"contralateral":"same family")+angleText;
        add(title,detail,{...o,reference:d.reference,library:{name:d.name,fdi:d.fdi},
          donor:"custom",kind:body(p.tooth),mirror:d.mirror,shiftX:0,shiftY:0,angle,blend:1},
          .025*d.loss,{donor:true,angle:angle!==o.angle});
      }
    }else if(p.kind!=="veneer"){
      const donors={...o.donors},names=[];
      const units=first.anatomy.teeth;
      for(let i=0;i<units.length;i++){
        if(donors[i])continue;
        const fdi=p.targets?.[i]??(p.tooth+i-(p.kind==="bridge"?1:0));
        if(!p.targets&&quadrant(fdi)!==quadrant(p.tooth))continue;
        const {width,height}=units[i];
        const choices=matches(items,fdi,width,height);
        const d=choices.find(x=>x.fdi===fdi||x.fdi===mirrorOf(fdi));
        if(!d)continue;
        try{
          donors[i]={name:d.name,mirror:d.mirror,fdi:d.fdi,reference:span.compact(d.reference)};
          names.push("unit "+(i+1)+" from "+d.fdi+(d.mirror?" mirrored":""));
        }catch{continue}
      }
      if(names.length)add("Library span",names.join(", ")+".",{...o,donors},0,{donor:true,span:true});
    }
    add("Order settings","Rebuilt with the current anatomy and dimensions.",{...o},.055,{baseline:true});
    if(p.kind==="crown"){
      for(const sign of [-1,1]){
        const detail=quantize("detail",o.detail+sign*.15),scale=quantize("scale",o.scale+sign*.02);
        const extra=quantize("extra",o.extra+sign*.15);
        add(sign<0?"Lower profile":"Fuller profile","Height "+mm(extra)+" · width "+scale.toFixed(2)+"× · relief "+detail.toFixed(2)+"×.",
          {...o,detail,scale,extra},.10);
      }
    }else{
      for(const delta of [-.15,.15,-.3,.3]){
        const thickness=quantize("thickness",o.thickness+delta);
        if(thickness===o.thickness||plans.some(x=>x.options.thickness===thickness))continue;
        add("Base "+mm(thickness),"Exterior variation around the same fitting surface.",{...o,thickness},.08+Math.abs(delta)/5);
        if(plans.filter(x=>x.title.startsWith("Base ")).length===2)break;
      }
    }
    return plans;
  }
  function evaluate(p,controls){
    let clear=clearance(p),change=null;
    const {target,minWall,limit,adapt}=controls;
    if(adapt&&limit>0&&p.kind!=="veneer"&&covered(clear)&&clear.min<target&&clear.min>=-2){
      change=contacts.adapt(p.result,p.opposing,{gap:target,minWall,limit,base:p.base});
      if(change.changed){
        p={...p,result:change.result,sculpted:true};
        clear=clearance(p);
      }
    }
    const metrics=measure(p,controls,change,clear);
    if(clear?.count&&clear.min< -2)metrics.flags.push("Large overlap. Verify registration before adaptation.");
    return {project:p,metrics};
  }
  // All penalties below rank these alternatives relative to one another.
  // Do not turn the loss into a confidence, pass rate or clinical score.
  function loss(m,controls,prior,opposing){
    const shortfall=Math.max(0,controls.minWall-m.wallP10);
    let score=prior+Math.min(1,shortfall)*.75+.2*m.reduction;
    if(opposing){
      score+=.3*(1-m.gapCoverage);
      if(m.gap===null)score+=2;
      else score+=Math.min(2,Math.max(0,controls.target-m.gap))*2+m.overlap*5;
    }
    if(m.near!==null)score+=Math.max(0,.04-m.near)*2;
    return score;
  }
  function run(p,args={}){
    const {items=[],lab=null,progress=()=>{}}=args;
    const prediction=args.prediction||(args.preferred?.count?args.preferred:null);
    const preferred=args.preferred?.options||args.preferred||prediction?.options;
    check(kinds.includes(p?.kind),"Choose a crown, veneer, bridge or partial denture.");
    check(Array.isArray(items)&&typeof progress==="function","Check the proposal inputs.");
    const controls=settings(args);
    progress(.03,"Rebuilding the fitting surface");
    const original=P.generate(p,lab);
    const plans=recipes(p,original.result,items,preferred,prediction);
    const candidates=[];
    let failed=null,styleFailed=false;
    for(const [index,plan] of plans.entries()){
      progress(.08+.7*index/plans.length,"Comparing design "+(index+1)+" of "+plans.length);
      try{
        let q=plan.baseline?original:P.generate({...p,options:plan.options},lab);
        if(plan.learned)q=(node?require("./cad-learn"):CadLearn).apply(q,prediction);
        if(candidates.some(c=>sameShape(c.project.result,q.result)&&!c.metrics.changed))continue;
        const {project,metrics}=evaluate(q,controls);
        check(sameFittingSide(original.result,project.result),"A proposal changed the fitting surface.");
        if(candidates.some(c=>sameShape(c.project.result,project.result)))continue;
        if(plan.span&&p.targets)metrics.flags.push("Confirm the marked sites follow FDI "+p.targets.join(" → ")+".");
        if(plan.span&&!p.targets)metrics.flags.push("Check unit order. FDI "+p.tooth+" is assumed first missing, followed by ascending numbers.");
        if(plan.angle)metrics.flags.push("Check the estimated arch angle and facial direction.");
        const detail=plan.detail+(metrics.changed?" Reduced up to "+mm(metrics.reduction)+".":"");
        const score=loss(metrics,controls,plan.prior,!!p.opposing);
        candidates.push({project,metrics,title:plan.title,detail,score,plan});
      }catch(e){
        if(plan.style)styleFailed=true;
        failed=e;
      }
    }
    candidates.sort((a,b)=>a.score-b.score);
    // Guarantee an explicit learned alternative when valid, but do not
    // rank it above a design with more favorable measured geometry.
    const priority=[...candidates.filter(x=>x.plan.style),...candidates.filter(x=>!x.plan.style)];
    const accepted=[];
    for(const [index,candidate] of priority.entries()){
      progress(.80+.18*index/priority.length,"Checking closed surfaces and intersections");
      try{
        verify(candidate.project,candidate.metrics);
        accepted.push(candidate);
        if(accepted.length===3)break;
      }catch(e){
        if(candidate.plan.style)styleFailed=true;
        failed=e;
      }
    }
    if(!accepted.length)throw failed||Error("No usable designs. Check the marked site and settings.");
    accepted.sort((a,b)=>a.score-b.score);
    if(styleFailed)accepted[0].metrics.flags.push("Learned variation unavailable. Review the alternate designs.");
    progress(1,"Ready for review");
    return accepted.map(({project,metrics,title,detail})=>({project,metrics,title,detail}));
  }
  return Object.freeze({run,inspect});
})();
if(typeof module!=="undefined")module.exports=CadProposals;

"use strict";
// Transfer just the geometry and modelling choices required by this job. No
// patient identifiers, office notes, source paths, passwords or cloud calls.
const CadAuto=(()=>{
  const node=typeof module!=="undefined";
  const project=node?require("./cad-project"):CadProject,crown=node?require("./cad-crown"):CadCrown;
  const prep=node?require("./cad-prep"):CadPrep,proposal=node?require("./cad-proposals"):CadProposals;
  const learn=node?require("./cad-learn"):CadLearn;
  const validFDI=v=>Number.isInteger(v)&&/^[1-4][1-8]$/.test(String(v));
  function toothForm(fdi){
    if(!validFDI(fdi))throw Error("Choose a permanent FDI tooth.");
    const i=fdi%10;
    return i<=2?"incisor":i===3?"canine":i<=5?"premolar":i===6&&fdi>30?"five":"molar";
  }
  function namedFDI(name){
    const list=[...String(name).replace(/\.[^.]+$/,"").matchAll(/(?:^|[^0-9])([1-4][1-8])(?=$|[^0-9])/g)];
    return list.length===1?Number(list[0][1]):null;
  }
  function input(p,config={}){
    const {kind,tooth,targets,sites,options,demo,trace}=p;
    const triangles=m=>m&&({vertices:m.vertices,triangles:m.triangles});
    const packet={kind,tooth,targets,sites,options,demo,axis:p.axis,tilt:p.tilt,scan:triangles(p.scan),opposing:triangles(p.opposing),
      indices:trace?Array.from(trace.indices):null};
    const {lab=null,items=[],adapt=false,profile=null,target=.1,limit=.3,minWall=.5,
      search=false,hint=null,candidate=null,autoSites=false}=config;
    const native=config.orient&&!hint&&!candidate&&kind==="crown"&&(search||!trace);
    if(native){
      const same=p.raw===p.scan;
      packet.raw=same?packet.scan:triangles(p.raw);
      packet.other=same?packet.opposing:triangles(p.other);
    }
    return {packet,lab,items,adapt,profile,target,limit,minWall,search,hint,candidate,autoSites};
  }
  const brief=({center,indices,score,support,ambiguous})=>({center:Array.from(center),indices:indices?Array.from(indices):null,score,support,ambiguous:!!ambiguous});
  function solve(job,progress=()=>{}){
    const {packet,lab,items,adapt=false,profile,target,limit,minWall,search,hint,candidate,autoSites}=job;
    const {kind,tooth,sites,indices}=packet;
    let scan=packet.scan;
    if(kind==="cast")throw Error("Study casts use the separate Build cast tool.");
    if(!validFDI(tooth))throw Error("Select the FDI tooth before running the design.");
    let p={...packet},alternatives=[],origin="Marked sites",chosen=null,orientation=null;
    const alerts=[];
    progress(.04,"Reading the working scan");
    if(kind==="crown"){
      let trace;
      if(indices&&!search&&!candidate&&!hint){
        trace=crown.restore(scan,sites[0],indices);
        origin="Existing margin";
      }else{
        progress(.11,hint?"Tracing around your point":"Looking for a preparation");
        if(candidate)chosen=candidate;
        else if(hint){
          trace=prep.trace(scan,hint);origin="Point-guided margin";
        }else{
          alternatives=prep.find(scan,{tooth,limit:3,hint:!search?sites[0]:undefined}).map(brief);
          if(!alternatives.length&&packet.raw){
            progress(.18,"Checking other insertion directions");
            const fit=prep.orient(packet.raw,{tooth});
            if(fit){
              const {axis,tilt}=fit;
              orientation={axis,tilt};
              scan=project.work(packet.raw,axis,tilt);
              p={...p,scan,opposing:project.work(packet.other,axis,tilt),axis,tilt};
              alternatives=[brief(fit)];
              alerts.push("Proposed insertion "+axis+" at "+tilt.join("° / ")+"°. Check this orientation.");
            }
          }
          if(!alternatives.length)throw Error("No distinct preparation found. Check the bite axis or pick the preparation center.");
          chosen=alternatives[0];
        }
        if(chosen){
          trace=chosen.indices?crown.restore(scan,chosen.center,chosen.indices):prep.trace(scan,chosen.center);
          origin=candidate?"Selected preparation":"Detected preparation";
          if(chosen.ambiguous)alerts.push("More than one site is plausible. Check the selected tooth.");
          if(Number.isFinite(chosen.support)&&chosen.support<.65)alerts.push("Only part of the margin has clear edge evidence.");
        }
        alerts.push("Compare this proposed line with the preparation before editing.");
      }
      p=project.mark(p,[trace.center],trace);
    }else if(sites.length!==project.siteCount(kind)){
      if(!autoSites)throw Error(kind==="veneer"?"Mark the veneer site in Sites or enable suggested sites.":"Mark both supports in Sites or enable suggested sites.");
      p=project.suggest(p);origin="Suggested sites";
      alerts.push("Confirm site positions and order on the scan.");
    }
    if(p.demo)alerts.push("Teaching case. Site labels and any bite alignment are illustrative.");
    progress(.24,"Matching tooth surfaces");
    const prediction=profile?learn.predict(profile,p):null;
    const plans=proposal.run(p,{items,lab,preferred:prediction?.options??{},prediction:prediction?.count?prediction:null,
      adapt,target,limit,minWall,progress:(v,msg)=>progress(.26+.72*Math.min(1,Math.max(0,v)),msg)});
    if(!plans.length)throw Error("No editable proposal passed the geometry checks. Inspect the site and margin.");
    const results=plans.map(({project:q,title,detail,metrics})=>{
      const {base,options,sculpted,learned}=q;
      return {title,detail,metrics,options,sculpted,learned,base,final:q.result.mesh.vertices};
    });
    progress(1,"Ready to compare");
    return {origin,chosen,alternatives,orientation,sites:p.sites,indices:p.trace?Array.from(p.trace.indices):null,
      alerts,results,examples:prediction?.count||0};
  }
  function restore(source,output,i){
    const plan=output?.results?.[i];
    if(!plan)throw Error("Choose a computed proposal.");
    const {sites,indices,orientation}=output;
    if(orientation)source=project.reset(source,source.kind,orientation.axis,orientation.tilt);
    const trace=indices?crown.restore(source.scan,sites[0],indices):null;
    const p=project.mark({...source,options:plan.options},sites,trace);
    return project.resume(p,plan.base,plan.final,plan);
  }
  // Each job owns one isolated worker. Termination releases large scan
  // buffers and guarantees that a canceled run can never update a case.
  function workerMain(){
    self.onmessage=e=>{
      try{
        const data=CadAuto.solve(e.data,(fraction,message)=>self.postMessage({fraction,message}));
        const buffers=new Set();
        for(const r of data.results){buffers.add(r.base.buffer);buffers.add(r.final.buffer)}
        self.postMessage({data},[...buffers]);
      }catch(e){self.postMessage({error:e.message||"The design calculation stopped."})}
    };
  }
  let blob;
  function execute(job,progress=()=>{}){
    let cancel,worker,done=false,fallback=false,started=false;
    const promise=new Promise((resolve,reject)=>{
      function end(value,error){
        if(done)return;
        done=true;worker?.terminate();
        if(error)reject(error);else resolve(value);
      }
      cancel=()=>end(null,new DOMException("Calculation cancelled","AbortError"));
      function computeHere(){
        if(done||fallback)return;
        fallback=true;worker?.terminate();worker=null;
        progress(0,"Background worker unavailable. Using local processor");
        setTimeout(()=>{if(!done)try{
          const data=solve(job,progress);
          data.inline=true;end(data);
        }catch(e){end(null,e)}},40);
      }
      const modules=document.querySelectorAll("script[data-cad-kernel]");
      if(!modules.length||typeof Worker==="undefined"){
        return computeHere();
      }
      try{
        blob??=URL.createObjectURL(new Blob([...Array.from(modules,e=>e.textContent+"\n;\n"),
          "("+workerMain.toString()+")();"],{type:"text/javascript"}));
        worker=new Worker(blob);
        worker.onmessage=({data})=>{
          if(done||fallback)return;
          started=true;
          if(data.error)end(null,Error(data.error));
          else if(data.data)end(data.data);
          else progress(data.fraction,data.message);
        };
        worker.onerror=e=>{e.preventDefault();if(!started)return computeHere();end(null,Error(e.message||"The design worker stopped."))};
        worker.onmessageerror=()=>end(null,Error("Could not read the local design result."));
        worker.postMessage(job);
      }catch(e){if(!worker||e.name==="SecurityError")computeHere();else end(null,e)}
    });
    return {promise,cancel};
  }
  return Object.freeze({input,solve,restore,execute,workerMain,namedFDI,toothForm,validFDI});
})();
if(typeof module!=="undefined")module.exports=CadAuto;

"use strict";
// A project represents one restoration and its working and opposing scans.
// Scans stay in native coordinates on disk. History shares immutable meshes.
const CadProject=(()=>{
  const node=typeof module!=="undefined";
  const crown=node?require("./cad-crown"):CadCrown,cast=node?require("./cad-cast"):CadCast;
  const anatomy=node?require("./cad-anatomy"):CadAnatomy;
  const span=node?require("./cad-span"):CadSpan;
  const {ponticAt,pontics,ponticForms}=node?require("./span-generator"):SpanGenerator;
  const shapes=node?require("./restoration-shapes"):RestorationShapes;
  const edits=node?require("./restoration-edits"):RestorationEdits;
  const model=node?require("./restoration-studio"):RestorationStudio;
  const reader=node?require("./cad-import"):CadImport,files=node?require("./cad-file"):CadFile;
  const view=node?require("./cad-view"):CadView,stl=node?require("./restoration-export"):RestorationExport;
  const kinds={crown:"Full crown",bridge:"Bridge",veneer:"Veneer",rpd:"Partial denture",cast:"Study cast"};
  const names={molar:"Four-cusp molar",five:"Five-cusp molar",premolar:"Premolar",incisor:"Incisor",canine:"Canine"};
  const axes=["+Z","-Z","+Y","-Y","+X","-X"];
  const check=(ok,msg="Invalid CAD case settings.")=>{if(!ok)throw Error(msg)};
  // Pitch/roll change the frame of both meshes. Geometry is always rebuilt
  // from native vertices so successive direction changes cannot accumulate.
  function rotation([pitch,roll]){
    check([pitch,roll].every(n=>Number.isFinite(n)&&Math.abs(n)<=70));
    const x=pitch*Math.PI/180,y=roll*Math.PI/180,a=Math.sin(x),b=Math.cos(x),c=Math.sin(y),d=Math.cos(y);
    return [[d,c*a,c*b],[0,b,-a],[-c,d*a,d*b]];
  }
  function work(raw,axis,tilt=[0,0]){
    if(!raw)return null;
    if(axis==="+Z"&&!tilt[0]&&!tilt[1])return raw;
    const out=reader.orient(raw,axis),rows=rotation(tilt);
    for(const data of [out.vertices,out.normals]){
      if(!data)continue;
      for(let i=0;i<data.length;i+=3){
        const x=data[i],y=data[i+1],z=data[i+2];
        for(let j=0;j<3;j++)data[i+j]=x*rows[j][0]+y*rows[j][1]+z*rows[j][2];
      }
    }
    return out;
  }
  function native(axis,tilt=[0,0]){
    const rows=rotation(tilt),convert=reader.native(axis);
    return ([x,y,z])=>convert([0,1,2].map(j=>x*rows[0][j]+y*rows[1][j]+z*rows[2][j]));
  }
  const params={
    extra:["Crown height",.5,2.5,.05,1.5,"mm"],gap:["Axial gap",0,.15,.005,.06,"mm"],
    ...anatomy.params,
    scale:["Overall size",.95,1.15,.01,1,"×"],detail:["Cusp relief",.5,1.5,.05,1,"×"],
    angle:["Rotation",-180,180,1,0,"°"],thickness:["Base thickness",.3,3,.05,1,"mm"],
    claspReach:["Clasp reach",.75,1.15,.05,1,"×"],base:["Base depth",1,12,.5,3,"mm"],
    pitch:["Target pitch",.15,1,.05,.25,"mm"],
    connector:["Connector width",.75,1.35,.05,1,"x"],
    embrasure:["Embrasure lift",0,1.5,.05,0,"mm"]
  };
  const fields={crown:["extra","gap","scale","detail","angle",...Object.keys(anatomy.params)],bridge:["thickness","connector","embrasure"],veneer:["thickness"],
    rpd:["thickness","claspReach"],cast:["base","pitch"]};
  function settings(kind){
    check(Object.hasOwn(kinds,kind));
    const opt={};
    for(const key of fields[kind])opt[key]=params[key][4];
    if(kind==="crown")Object.assign(opt,{kind:"molar",mirror:false,shiftX:0,shiftY:0,blend:1});
    if(kind==="veneer"){opt.face=1;opt.thickness=.6}
    if(kind==="rpd"||kind==="bridge")opt.units=kind==="rpd"?2:4;
    return opt;
  }
  function reset(p,kind=p.kind,axis=p.axis,tilt=p.tilt||[0,0]){
    check(axes.includes(axis));
    rotation(tilt);
    return {...p,kind,axis,tilt,options:settings(kind),scan:work(p.raw,axis,tilt),opposing:work(p.other,axis,tilt),
      sites:[],trace:null,result:null,base:null,learned:false,sculpted:false};
  }
  function create(raw,kind="crown",axis="+Z",other=null){
    const box=view.bounds(raw);
    check(box.span>=3&&box.span<=180,"Check scan units. Expect a dental scan in millimetres, 3–180 mm across.");
    return reset({raw,other,title:"Untitled case",tooth:36,demo:false,material:"Unspecified",shade:"",notes:""},kind,axis);
  }
  function opposite(p,other){
    if(other){
      const b=view.bounds(other);
      check(b.span>=3&&b.span<=180,"Check opposing scan scale in millimetres.");
    }
    return {...p,other,opposing:work(other,p.axis,p.tilt)};
  }
  function siteCount(kind){return kind==="cast"?0:kind==="bridge"||kind==="rpd"?2:1}
  function generate(p,lab=null){
    const {kind,options,sites,trace,scan}=p;
    let result;
    check(!lab||lab.kind===kind,"Choose a model for this restoration type.");
    if(kind==="crown"){
      check(trace,"Mark a preparation and review the margin first.");
      result=crown.generate(trace,{...options,weights:lab?.weights,shapeExterior:anatomy.shapeExterior});
    }else if(kind==="cast")result=cast.generate(scan,options);
    else{
      check(sites.length===siteCount(kind),"Mark the working site on the scan first.");
      const args={...options,kind,points:sites.map(s=>s.slice(0,2))};
      if(kind==="bridge"&&options.fdiAnatomy)args.targets=checkedTargets(p);
      result=lab?model.generate(scan,args,lab):shapes.generate(scan,args);
      if(options.donors&&Object.keys(options.donors).length)result=span.apply(result,options.donors);
    }
    return {...p,result,base:result.mesh.vertices,learned:!!lab,sculpted:false};
  }
  function mark(p,sites,trace=null){
    return {...p,sites,trace,result:null,base:null,learned:false,sculpted:false};
  }
  function suggest(p){
    if(p.kind==="cast")return p;
    if(p.kind==="crown"){
      const center=p.sites[0]||view.bounds(p.scan).center;
      const trace=crown.trace(p.scan,center);
      return mark(p,[trace.center],trace);
    }
    const sites=shapes.suggest(p.scan,p.kind,p.options.units).map(([x,y])=>{
      const hit=view.hit(p.scan,[x,y,0],view.basis(0,Math.PI/2));
      check(hit,"Choose a point on the scan.");return hit;
    });
    return mark(p,sites);
  }
  function demo(kind="crown"){
    const single=kind==="crown"||kind==="cast";
    const {mesh,center}=single?crown.fixture():{mesh:shapes.fixture()};
    // The opposing object is an illustration, not a registered clinical bite.
    const other=reader.orient(mesh,"-Z");
    for(let i=0;i<other.vertices.length;i+=3){
      other.vertices[i]+=single?8.7:0;
      other.vertices[i+1]+=.55;
      other.vertices[i+2]+=single?14.4:13.1;
    }
    const p=create(mesh,kind,"+Z",other);
    p.tooth=kind==="veneer"?11:36;
    p.demo=true;p.title=kind==="crown"?"Posterior crown":kinds[kind]+" study";
    if(kind==="crown")p.sites=[center];
    return generate(suggest(p));
  }
  function sculpt(p,stroke){
    check(p.result&&p.kind!=="cast","Generate a restoration to sculpt.");
    const result=(p.kind==="crown"?crown:edits).apply(p.result,stroke);
    return result===p.result?p:{...p,result,sculpted:true};
  }
  function checkedTargets(p){
    const {targets,kind,tooth,options}=p;
    if(targets===undefined)return undefined;
    const size=kind==="cast"?0:kind==="bridge"||kind==="rpd"?options.units:1;
    check(Array.isArray(targets)&&targets.length===size&&new Set(targets).size===size&&
      targets.every(t=>Number.isInteger(t)&&/^[1-4][1-8]$/.test(String(t))&&(t<30)===(tooth<30))&&
      (!size||targets[kind==="bridge"?1:0]===tooth),"Verify the selected FDI teeth and unit order.");
    return targets.slice();
  }
  function save(p){
    const {title,tooth,demo,options,axis,sites,kind,learned,sculpted}=p;
    const meta={title,tooth,targets:checkedTargets(p),demo,options,axis,sites,kind,learned,sculpted,generated:!!p.result,
      material:p.material,shade:p.shade,notes:p.notes,sample:p.sample,tilt:p.tilt,
      indices:p.trace?Array.from(p.trace.indices):null};
    const store=p.result&&kind!=="cast";
    return files.encode({meta,scan:p.raw,opposing:p.other,base:store?p.base:null,final:store?p.result.mesh.vertices:null});
  }
  function load(buffer){
    const {meta:m,scan,opposing,base,final}=files.decode(buffer);
    const {kind,axis,sites,indices,tooth,title,options}=m;
    check(typeof kind==="string"&&Object.hasOwn(kinds,kind)&&axes.includes(axis)&&
      Number.isInteger(tooth)&&/^[1-4][1-8]$/.test(String(tooth))&&typeof title==="string"&&title.length<=64);
    check(Array.isArray(sites)&&sites.length<=siteCount(kind)&&sites.every(p=>
      Array.isArray(p)&&p.length===3&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<=100000)));
    check(options&&typeof options==="object"&&typeof m.generated==="boolean");
    let p=create(scan,kind,axis,opposing);
    if(m.tilt){
      check(Array.isArray(m.tilt)&&m.tilt.length===2);
      p=reset(p,kind,axis,m.tilt);
    }
    for(const k of ["material","shade","notes"])if(m[k]!=null){
      check(typeof m[k]==="string"&&m[k].length<=(k==="notes"?512:60));p[k]=m[k];
    }
    if(["molar","incisor","scan"].includes(m.sample))p.sample=m.sample;
    for(const k of fields[kind]){
      // Older saved cases predate exterior controls and reopen at neutral settings.
      if(kind==="crown"&&Object.hasOwn(anatomy.params,k)&&options[k]===undefined)continue;
      if(kind==="bridge"&&(k==="connector"||k==="embrasure")&&options[k]===undefined)continue;
      const v=options[k];check(Number.isFinite(v)&&v>=params[k][1]&&v<=params[k][2]);p.options[k]=v;
    }
    if(kind==="crown"){
      check(typeof options.kind==="string"&&Object.hasOwn(names,options.kind));
      p.options.kind=options.kind;
      if(options.reference){
        p.options.reference=crown.validateReference(options.reference);
        check(typeof options.donor==="string"&&/^(?:[1-4][1-8]|custom|scan)$/.test(options.donor));
        p.options.donor=options.donor;
        if(options.library){
          const {name,fdi}=options.library;
          check(typeof name==="string"&&name.length<=112&&Number.isInteger(fdi)&&/^[1-4][1-8]$/.test(String(fdi)));
          p.options.library={name,fdi};
        }
        for(const k of ["shiftX","shiftY","blend"])if(options[k]!=null){
          check(Number.isFinite(options[k])&&options[k]>=(k==="blend"?0:-1)&&options[k]<=1);
          p.options[k]=options[k];
        }
        p.options.mirror=options.mirror===true;
      }
      if(indices!==null){
        check(Array.isArray(indices)&&sites.length===1);
        p.trace=crown.restore(p.scan,sites[0],indices);
      }
    }
    if(kind==="veneer"){check([1,-1].includes(options.face));p.options.face=options.face}
    if(kind==="rpd"||kind==="bridge"){
      check(Number.isInteger(options.units)&&options.units>=(kind==="bridge"?3:1)&&options.units<=(kind==="bridge"?6:8));
      p.options.units=options.units;
      if(kind==="bridge"&&options.pontics!==undefined)p.options.pontics=pontics(options);
      if(kind==="bridge"&&options.fdiAnatomy!==undefined){
        check(typeof options.fdiAnatomy==="boolean"&&(!options.fdiAnatomy||Array.isArray(m.targets)),
          "Verify the tooth numbers for this bridge.");
        p.options.fdiAnatomy=options.fdiAnatomy;
      }
      if(options.donors)p.options.donors=span.validate(options.donors,options.units);
    }
    Object.assign(p,{title,tooth,sites,demo:m.demo===true});
    if(m.targets!==undefined)p.targets=checkedTargets({...p,targets:m.targets});
    check(!!base===(m.generated&&kind!=="cast"));
    if(!m.generated)return p;
    return resume(p,base,final,m);
  }
  // Workers and saved cases both cross a structured data boundary. Rebuild
  // topology locally to reestablish protected surfaces and brush ownership.
  function resume(p,base,final,{learned=false,sculpted=false}={}){
    const next=generate(p);
    if(next.kind==="cast")return next;
    next.result=(next.kind==="crown"?crown:edits).resume(next.result,base,final);
    return {...next,base,learned:learned===true,sculpted:sculpted===true};
  }
  function exportSTL(p){
    check(p.result?.kind===p.kind,"Generate a design before exporting.");
    return stl.encode(p.result.mesh,native(p.axis,p.tilt));
  }
  return {kinds,names,axes,params,fields,ponticAt,ponticForms,reset,create,opposite,siteCount,mark,suggest,generate,demo,sculpt,save,load,resume,exportSTL,native,work};
})();
if(typeof module!=="undefined")module.exports=CadProject;

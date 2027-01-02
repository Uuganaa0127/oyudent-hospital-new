// Inlined in the offline editor. The same code runs on the bundled geometry in tests.
'use strict';
function applianceStudio(S, surface, mode) {
  const night = mode === 'nightguard';
  const appliance = night ? 'nightguard' : 'splint';
  const name = night ? 'Night Guard' : 'Auto Splint';
  const profile = S.presets[night ? 'balance' : 'flat'];
  const filename = night ? 'Night-Guard' : 'Splint';
  const axisFor = arch => arch === 'upper' ? '-Z' : '+Z';
  const titleFor = arch => (arch === 'upper' ? 'Upper ' : 'Lower ') + (night ? 'night guard' : 'splint');
  function create(raw, {arch, other=null, axis=axisFor(arch), title=titleFor(arch), demo=false}) {
    return S.create(raw, {arch, axis, title, other, demo, appliance, options:profile.values});
  }
  // A continuous analytic arch with rounded ridges. Both meshes share one frame.
  // No files, anatomy datasets or patient coordinates are used for this example.
  function practice(arch) {
    function mesh(upper) {
      const v=[], t=[], length=280, width=36, sign=upper?1:-1;
      for(let i=0;i<=length;i++) {
        const u=i/length, theta=(u-.5)*Math.PI, molar=Math.abs(2*u-1);
        const ripple=Math.pow(Math.sin(Math.PI*14*u),2);
        const span=(4.3+2.2*molar)*(upper?1:.96);
        for(let j=0;j<=width;j++) {
          const w=2*j/width-1, r=span*w*(.9+.10*ripple);
          const x=(23+r)*Math.sin(theta),y=18-(40+r)*Math.cos(theta);
          const cusp=Math.exp(-Math.pow((Math.abs(w)-.34)*5,2));
          const z=sign*(1.65+5*Math.pow(w,4)+.9*(1-ripple)+.42*(1-cusp)*molar);
          v.push(x,y,z);
          if(i&&j) {
            const d=i*(width+1)+j,b=d-1,c=d-width-1,a=c-1;
            if(upper)t.push(a,b,c,b,d,c);
            else t.push(a,c,b,b,c,d);
          }
        }
      }
      return surface.fromTriangles(new Float32Array(v),new Uint32Array(t),[231,220,206]);
    }
    const upper=arch==='upper';
    return create(mesh(upper), {arch,other:mesh(!upper),demo:true,title:'Practice · '+titleFor(arch)});
  }
  async function linked(files, read) {
    if(!Array.isArray(files)||!files.length||files.length>2)throw Error('Choose one or two arch scans.');
    const meshes=new Map();
    for(const file of files) {
      if(!['lower','upper'].includes(file?.kind)||meshes.has(file.kind))throw Error('Use one scan per arch.');
      meshes.set(file.kind,read(await file.arrayBuffer(),file.name).mesh);
    }
    const arch=meshes.has('upper')?'upper':'lower';
    return create(meshes.get(arch),{arch,other:meshes.get(arch==='upper'?'lower':'upper')});
  }
  function swap(project,arch) {
    if(!project.other || arch===project.arch)throw Error('Choose an opposing scan before changing arches.');
    return create(project.other,{arch,other:project.raw,demo:project.demo,title:project.title===titleFor(project.arch)?titleFor(arch):project.title});
  }
  function load(bytes) {
    const q=S.load(bytes);
    if(q.appliance&&q.appliance!==appliance)throw Error('Open this project in '+(q.appliance==='nightguard'?'Night Guard':'Auto Splint')+'.');
    return {...q,appliance};
  }
  function worklist(p,quality) {
    const open=[];
    if(!p.result)open.push('Generate the shell');
    if(!p.other)open.push('Opposing scan missing. Bite was not checked');
    if(p.result&&!quality)open.push('Run the geometry checks');
    if(quality) {
      if(quality.thin)open.push(quality.thin+' wall samples below the selected limit');
      if(quality.bite&&quality.belowGap)open.push(quality.belowGap+' gaps below the selected target');
      if(p.other&&!quality.bite?.count)open.push('No measured bite samples');
      if(p.result.metrics.estimated)open.push(p.result.metrics.estimated+' estimated fitting samples');
    }
    const match=Object.values(S.presets).find(preset=>Object.entries(preset.values).every(([k,v])=>p.options[k]===v));
    return {appliance,profile:match?.name||'Custom',scope:'Research only. No clinical or manufacturing validation.',
      review:night?['Inspect fitting surface and border','Check wall distances','Review opposing contacts']:
        ['Review insertion and block-out','Inspect the plane and border','Check static and simulated gaps'],
      open};
  }
  return {name,appliance,profile,filename,create,practice,linked,swap,load,titleFor,worklist};
}

// A browser download can be requested but its completion cannot be observed.
// Keep unsaved state until a native write or a File System Access write succeeds.
async function hospitalDownload(bytes,name) {
  if(window.oyudentDesktop?.save)return window.oyudentDesktop.save(bytes,name);
  if(typeof window.showSaveFilePicker==='function' && navigator.userActivation?.isActive) {
    try {
      const file=await window.showSaveFilePicker({suggestedName:name});
      const stream=await file.createWritable();
      try {await stream.write(bytes);await stream.close()}
      catch(e){await stream.abort().catch(()=>{});throw e}
      return true;
    }catch(e){
      if(e.name==='AbortError')return false;
      if(e.name!=='SecurityError')throw e;
    }
  }
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
  const a=document.createElement('a');
  a.download=name;a.href=url;document.body.append(a);
  try{a.click()}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
  const text=document.createElement('div');
  text.setAttribute('role','status');
  text.style.cssText='position:fixed;left:50%;bottom:46px;transform:translateX(-50%);z-index:150000;background:#21374b;color:#fff;padding:12px 20px;border-radius:10px;box-shadow:0 4px 20px #0004;pointer-events:none';
  text.textContent='Download requested. Check your downloads for '+name+'.';
  document.body.append(text);setTimeout(()=>text.remove(),6800);
  return false;
}
module.exports={applianceStudio,hospitalDownload};

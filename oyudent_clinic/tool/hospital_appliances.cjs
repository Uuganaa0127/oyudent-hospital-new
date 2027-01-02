'use strict';
const {applianceStudio,hospitalDownload}=require('./appliance_studio.js');

// Keep the integration reproducible when rebuilding the standalone CAD bundle.
// Fail the build on upstream changes rather than dropping a route or an access guard.
module.exports=function hospitalAppliances(source) {
  if(source.includes('const hospitalAppliance = '))return source;
  let html=source.replace(/\r\n/g,'\n');
  function once(from,to) {
    if(html.split(from).length!==2)throw Error('Review appliance integration point '+from.slice(0,95));
    html=html.replace(from,()=>to);
  }
  function between(start,end,to) {
    const i=html.indexOf(start),j=html.indexOf(end,i);
    if(i<0||j<=i)throw Error('Missing integration point '+start);
    once(html.slice(i,j),to);
  }
  once('function create(raw,{other=null,arch="upper",',
    'function create(raw,{other=null,appliance=null,arch="upper",');
  once('return {kind:"splint",raw,other,arch,axis,tilt,title,',
    'assert(appliance===null||appliance==="splint"||appliance==="nightguard","Unknown appliance type.");\n    return {kind:"splint",appliance,raw,other,arch,axis,tilt,title,');
  once('const meta={kind,version,arch,title,axis,tilt,options,checks,outline,demo,edited,generated:!!p.result};',
    'const meta={kind,version,appliance:p.appliance,arch,title,axis,tilt,options,checks,outline,demo,edited,generated:!!p.result};');
  once('return {format:"Oyudent splint review 1",units:"mm",',
    'return {format:"Oyudent splint review 1",appliance:p.appliance,units:"mm",');
  const marker='const CadSplintUI=(()=>{';
  once(marker,'const hospitalAppliance = ('+applianceStudio.toString()+')(CadSplintCase, Surface, new URLSearchParams(location.search).get("mode"));\n'+marker+'\n  const A=hospitalAppliance, linkedCase=!!window.hospitalCase;');
  once('const native=await window.oyudentDesktop.auditSTL(bytes);','const native=await window.oyudentDesktop?.auditSTL?.(bytes);');
  between('  async function download(bytes,name){','  const fileName=()=>["Oyudent",','  const download='+hospitalDownload.toString()+';\n');
  once('const filename=()=>"Oyudent-Splint-"+','const filename=()=>"Oyudent-"+A.filename+"-"+');
  once('S.save(p,CadSamples.license)','S.save(p,null)');
  once('JSON.stringify({...S.report(p,quality,audit),...additions()}','JSON.stringify({...S.report(p,quality,audit),worklist:A.worklist(p,quality),...additions()}');
  once('const q=S.load(bytes);use(q);note("Editable splint opened.");',
    'const q=A.load(bytes);use(q);note(A.name+" project opened.");');
  once('use(S.load(bytes));','use(A.load(bytes));');
  once('const q=S.create(raw,{arch,axis,title,other});','const q=A.create(raw,{arch,axis,title,other});');
  once('const title=$("CaseName").value.trim()||(arch==="upper"?"Upper splint":"Lower splint");',
    'const title=$("CaseName").value.trim()||A.titleFor(arch);');
  once('use(S.create(mesh,{arch:setupArch,title:setupArch==="upper"?"Upper splint":"Lower splint"}),false);',
    'use(A.create(mesh,{arch:setupArch}),false);');
  once('const pair=CadSamples.studyPair(arch);\n    use(S.create(pair.raw,{...pair,arch,demo:true,title:arch==="upper"?"Upper arch study":"Lower arch study"}));',
    'use(A.practice(arch));');
  // An embedded appliance is opened as its own workspace. Hospital owns navigation.
  once('document.body.append(root);\n    canvas=$("View");',`document.body.append(root);
    root.querySelector(".spBrand span").textContent=A.name;
    find("restoreApp").hidden=true;
    $("NewTitle").textContent="New "+A.name;
    canvas=$("View");`);
  once('const list=[["design","Splint","#68dfee",p.result]', 'const list=[["design",A.name,"#68dfee",p.result]');
  once('Isolate splint (I)','Isolate appliance (I)');
  once('button("inside","Fitting side")+button("wall","Wall map")','(A.appliance==="nightguard"?"":button("inside","Fitting side"))+button("wall","Wall map")');
  once('group(button("plain","Surface")+button("section","Section")+button("ruler","Measure"))','button("plain","Show surface","","secondary wide")');
  once('    else if(!draft)tools.push(["measure","Measure","measure"]);\n','');
  once('document.title="Oyudent CAD · Splint · "+p.title','document.title="Oyudent · "+A.name+" · "+p.title');
  once('$("Study").textContent=p.demo?"Teaching scan":"Local case";',
    '$("Study").textContent=p.demo?"Synthetic practice":linkedCase?"Hospital draft":"Local draft";');
  once('button("auto","Auto design splint"','button("auto",A.appliance==="nightguard"?"Generate night guard":"Generate splint"');
  once('button("build","Build splint"','button("build","Build shell"');
  // A linked working scan and opposing scan must always belong to the selected case.
  between('      setupArch=id.slice(5);','    if(id.startsWith("shape-"))',`      const arch=id.slice(5);
      if(p.arch===arch)return;
      if(p.demo)return replaceCase(()=>demo(arch));
      if(!p.other){
        if(linkedCase)return note("Attach the other arch to this Hospital case first.",true);
        setupArch=arch;newCase();return;
      }
      const change=()=>{commit(A.swap(p,arch));setupArch=p.arch;go(0);note("Working and opposing scans swapped. Check the insertion direction.")};
      if(p.outline.length||p.result)return confirmAction("Change working arch?","This clears the current border, shell and adjustments. Undo restores this version.","Swap arches",change);
      change();return;
    }
`);
  once('if(busy||!id||!p)return;',`if(busy||!id||!p)return;
    if(linkedCase&&["new","open","scan","opposing","noOpp","freshUpper","freshLower","demoUpper","demoLower","restoreApp"].includes(id))return;`);
  once('if(!file||busy)return;\n    if(role==="motion"||role==="rescan")',
    'if(!file||busy||linkedCase&&role!=="motion"&&role!=="rescan")return;\n    if(role==="motion"||role==="rescan")');
  once('    if($("Name"))$("Name").value=p.title;',`    if($("Name"))$("Name").value=p.title;
    find("export").hidden=stage===6;
    if(linkedCase){
      for(const key of ["new","open","scan","opposing","noOpp"])if(find(key))find(key).hidden=true;
      if(!p.other&&find("arch-"+(p.arch==="upper"?"lower":"upper")))find("arch-"+(p.arch==="upper"?"lower":"upper")).disabled=true;
    }`);
  once('hint("Select the arch before importing. Use de-identified STL, PLY or OBJ files in mm.")',
    'hint(linkedCase?"Verify the working arch, scale in mm and insertion direction. To replace scans, return to the chart.":"Select the arch before importing. Use de-identified STL, PLY or OBJ files in mm.")');
  once('block("Practice from scans",group(', '(linkedCase?"":block("Synthetic practice",group(');
  once('group(button("demoUpper","Upper example")+button("demoLower","Lower example")));',
    'group(button("demoUpper","Upper example")+button("demoLower","Lower example"))));');
  once('    if(clip)html=block("Section",',`    if(stage===0||stage===3||stage===6&&reviewTab==="summary"){
      const work=A.worklist(p,quality);
      const start=A.appliance==="nightguard"?"Review the fitting surface, edges and wall map.":"Review the insertion direction, trim line and opposing gaps.";
      const next=A.appliance==="nightguard"?button("inside","Inspect fitting side","focus","secondary wide"):
        button("stage-5","Inspect occlusion","focus","secondary wide",!p.other);
      const description=stage===6?work.review.map((item,i)=>hint((i+1)+". "+item)).join("")+work.open.map(t=>hint(t,true)).join(""):
        hint("Profile · "+work.profile+". "+start)+(stage===3&&r?next:"");
      html=block(stage===6?"Review guide":A.name,description+(!p.other&&stage!==6?hint("No opposing scan. Bite unchecked.",true):""))+html;
    }
    if(clip)html=block("Section",`);
  // The restoration editor no longer initializes a fake tooth behind the guard.
  // A broken chart transfer remains a visible failure until the user leaves.
  between('    }else if(!p)demo("upper");else{draw();view.update()}','  return {open,get dirty(){return dirty()||!!draft?.length}',`    }else if(!p&&linkedCase){
      task("Reading Hospital scans…",async()=>{
        try{
          const project=await A.linked(await window.hospitalCase,CadImport.read);
          use(project);layers.opposing=project.other?45:0;draw();
          note("Verify the working arch, scale and insertion direction before generating.");
        }catch(e){
          const failure=document.createElement("dialog");failure.setAttribute("role","alertdialog");
          failure.textContent="Cannot open the selected scans. "+e.message+" Return to the chart to check the files.";
          failure.oncancel=event=>event.preventDefault();document.body.append(failure);failure.showModal();
        }
      });
    }else if(!p)demo("upper");else{draw();view.update()}
  }
`);
  between('  (async()=>{\n    try{\n      await CadSamples.init();\n      start(CadSamples.upper?', '\n})();\n\n</script>\n</body>',`  try{
    splints();
    $("initial").hidden=true;
  }catch(e){
    $("initial").textContent="Could not start "+hospitalAppliance.name+". "+e.message;
  }`);
  return html;
};

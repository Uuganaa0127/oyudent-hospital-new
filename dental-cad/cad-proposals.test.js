"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const P=require("./cad-project"),Auto=require("./cad-proposals"),Learn=require("./cad-learn");
const A=require("./cad-analysis"),C=require("./cad-contacts"),L=require("./cad-library");
const S=require("./cad-samples"),V=require("./cad-view"),I=require("./cad-incisor");
const Surface=require("./surface"),Packs=require("./cad-pack.cjs");
require("./restoration-trainer");

function intact(p,candidates){
  assert.equal(candidates.length,3);
  for(const [i,{project:q,metrics:m}] of candidates.entries()){
    assert(m.verified);assert(m.wall>0&&m.wallP10>=m.wall);
    assert.equal(q.tooth,p.tooth);assert.equal(q.axis,p.axis);
    assert.deepEqual(q.sites,p.sites);assert.equal(q.kind,p.kind);
    const before=p.result.mesh.vertices,after=q.result.mesh.vertices;
    assert.equal(before.length,after.length);
    if(q.kind==="crown"){
      assert.equal(q.options.gap,p.options.gap);
      assert.deepEqual(q.trace.ring,p.trace.ring);
      const cut=q.result.outerStart*3;
      assert.deepEqual(before.slice(0,cut),after.slice(0,cut));
    }else{
      for(let k=0;k<after.length;k+=6)
        assert(before[k]===after[k]&&before[k+1]===after[k+1]&&before[k+2]===after[k+2]);
    }
    for(const other of candidates.slice(0,i))assert.notDeepEqual(after,other.project.result.mesh.vertices);
    assert.deepEqual(P.load(P.save(q)).result.mesh.vertices,after);
  }
}

test("bounded clearance uses the opposing geometry, remeasures after editing and leaves both scans intact",()=>{
  const original=P.demo(),p=P.opposite(original,C.pose(original.other,{close:.78}));
  const snapshot=P.save(p),progress=[];
  const candidates=Auto.run(p,{limit:1.5,progress:(v,label)=>{assert(label.length);progress.push(v)}});
  intact(p,candidates);
  assert(progress.every((x,i)=>x>=0&&x<=1&&(!i||x>=progress[i-1])));
  assert.equal(progress.at(-1),1);
  const {metrics,project:q}=candidates.find(x=>x.title==="Order settings");
  assert(metrics.changed>0&&metrics.reduction>0&&metrics.reduction<=.3);
  assert(metrics.gap>A.clearance(p.result.mesh,p.opposing,p.result).min);
  assert.equal(metrics.gap,A.clearance(q.result.mesh,q.opposing,q.result).min);
  const actual=Auto.inspect(q);
  assert.equal(actual.wall,metrics.wall);assert.equal(actual.overlap,metrics.overlap);
  assert(actual.verified&&metrics.flags.some(s=>/overlap/.test(s)));
  assert.deepEqual(P.save(p),snapshot);
});

test("zero opposed coverage cannot count as clearance, no reduction is applied",()=>{
  const original=P.demo("veneer"),far=structuredClone(original.other);
  // Move past the full arch width, irrespective of where the veneer was placed.
  const shift=2*V.bounds(original.other).span;
  for(let i=0;i<far.vertices.length;i+=3)far.vertices[i]+=shift;
  const p=P.opposite(original,far),m=Auto.inspect(p);
  assert.equal(m.gapCoverage,0);assert.equal(m.gap,null);assert.equal(m.overlap,null);
  assert(m.flags.some(s=>/alignment/.test(s)));
  const bad={...p,result:{...p.result,mesh:{...p.result.mesh,triangles:p.result.mesh.triangles.slice(3)}}};
  assert.equal(Auto.inspect(bad).verified,false);
});

test("local learned style and imported lab weights combine while retaining the original fitting side",()=>{
  const p=P.demo(),prefs={...p.options,extra:1.7,scale:1.02,detail:.85};
  const a=P.generate({...p,options:prefs});
  const edited=P.sculpt(a,{mode:"add",center:Array.from(a.result.mesh.vertices.slice(-3)),radius:3,strength:.15});
  const state=Learn.add(Learn.empty(),edited),prediction=Learn.predict(state,p);
  assert(prediction.count===1&&prediction.sculpt);
  const lab={kind:"crown",weights:CrownPractice.crown};
  const rows=Auto.run(p,{preferred:{...prediction.options,gap:.15},prediction,lab,adapt:false});
  intact(p,rows);
  const style=rows.find(x=>x.title==="Learned style");
  assert(style.project.learned&&style.project.sculpted);
  assert.deepEqual(style.project.result.mesh.vertices,
    Learn.apply(P.generate({...p,options:{...p.options,...prediction.options}},lab),prediction).result.mesh.vertices);
  assert(rows.every(r=>!r.metrics.changed&&!r.metrics.reduction));
});

test("local orientation estimates follow the neighbouring teeth, preserving the scan and source meshes",()=>{
  const source=P.demo(),mesh=L.exterior(source.result);
  const teeth=L.create("Practice",[{fdi:16,label:"Molar",mesh},{fdi:26,label:"Contralateral",mesh}]);
  const items=teeth.items.map(item=>({...item,name:teeth.name}));
  const a=.55,c=Math.cos(a),s=Math.sin(a),v=source.scan.vertices.slice();
  for(let i=0;i<v.length;i+=3){
    const x=v[i],y=v[i+1];v[i]=x*c-y*s;v[i+1]=s*x+y*c;
  }
  const p=P.generate(P.suggest({...P.create(Surface.fromTriangles(v,source.scan.triangles,[238,225,208])),
    tooth:16,sites:[[0,0,4]]}));
  const before=P.save(p);
  const rows=Auto.run(p,{items});
  const left=rows.find(x=>x.project.options.library?.fdi===26);
  assert(left.project.options.mirror);
  assert(Math.abs(left.project.options.angle-a*180/Math.PI)<6);
  assert(left.metrics.flags.some(x=>/facial direction/.test(x)));
  assert.deepEqual(before,P.save(p));
});

test("invalid controls and unfinished cases are rejected before generation",()=>{
  const p=P.demo();
  for(const args of [{target:-1},{minWall:0},{limit:NaN},{items:1},{adapt:"yes"}])
    assert.throws(()=>Auto.run(p,args));
  assert.throws(()=>Auto.run(P.mark(p,[])),/preparation/);
  assert.throws(()=>Auto.run(p,{lab:{kind:"bridge"}}),/model/);
  assert.throws(()=>Auto.run({...p,kind:"cast"}),/crown/);
});

const study=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
const example=process.env.OYUDENT_PREP||process.env.OYUDENT_CAD_DATA||"C:/workspace/oyudent-cad-data";
const arches=["upper","lower"].map(k=>path.join(study,k+"-jaw.ply.gz"));
const die=path.join(example,"incisor-21.ply"),line=path.join(example,"incisor-21-margin.json");
const hasArch=arches.every(file=>fs.existsSync(file)),hasDie=[die,line].every(file=>fs.existsSync(file));
const optional={skip:hasArch?false:"Install the public DenCT arch pair."};
const items=[];
if(hasArch){
  S.install(...arches.map(file=>zlib.gunzipSync(fs.readFileSync(file))),
    hasDie?fs.readFileSync(die):null,hasDie?JSON.parse(fs.readFileSync(line,"utf8")):null);
  for(const side of ["upper","lower"]){
    const pack=Packs.make(side,study);
    for(const {reference,fdi,label} of pack.items)items.push({reference,fdi,label,name:pack.name});
  }
}
test("DenCT molar proposes direct and mirrored anatomy, flags poor coverage and large vertical gaps",optional,()=>{
  const p=S.posterior(),rows=Auto.run(p,{items});
  intact(p,rows);
  assert.equal(rows[0].project.options.library.fdi,16);
  assert(rows.some(c=>c.project.options.library?.fdi===26&&c.project.options.mirror));
  for(const {metrics:m} of rows){
    assert(m.gap>2&&m.gapCoverage>0&&m.gapCoverage<.65);
    assert(!m.changed&&m.flags.some(x=>/Limited/.test(x))&&m.flags.some(x=>/Large bite/.test(x)));
  }
});
test("the measured incisor keeps its accepted margin and never invents opposing contacts",{
  skip:hasArch&&hasDie?false:"Install the public incisor and arch samples."
},()=>{
  const p=I.create(S.incisor,S.incisorLine,S.profiles.get(21).reference);
  const rows=Auto.run(p,{items});
  intact(p,rows);
  assert(rows.every(c=>c.metrics.gap===null&&c.metrics.overlap===null&&c.metrics.gapCoverage===0));
  assert(rows.some(c=>c.project.options.library?.fdi===21));
});
for(const kind of ["bridge","rpd","veneer"])test("observed "+kind+" alternatives stay editable and preserve all fitting vertices",optional,()=>{
  const p=S.arch(kind),rows=Auto.run(p,{items});
  intact(p,rows);
  assert(rows.every(c=>c.metrics.flags.some(x=>/No opposing/.test(x))));
  if(kind==="bridge"){
    const row=rows.find(c=>c.project.options.donors?.[0]);
    assert.equal(row.project.options.donors[0].fdi,44);
    assert.equal(row.project.options.donors[3].fdi,47);
    assert(row.metrics.flags.some(x=>/unit order/.test(x)));
  }
  const q=rows[0].project,weights=q.result.anatomy.weight;
  const k=weights.indexOf(Math.max(...weights))*6+3;
  const center=Array.from(q.result.mesh.vertices.slice(k,k+3));
  const edited=P.sculpt(q,{mode:"add",center,radius:1.5,strength:.08});
  assert(edited.sculpted);assert(V.bounds(q.result.mesh).span>0);
  assert.deepEqual(P.exportSTL(P.load(P.save(edited))),P.exportSTL(edited));
});

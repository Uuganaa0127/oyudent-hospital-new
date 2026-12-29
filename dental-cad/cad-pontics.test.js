"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const P=require("./cad-project"),O=require("./cad-order"),File=require("./cad-file"),A=require("./cad-auto");
const C=require("./cad-catalog"),Span=require("./cad-span"),S=require("./cad-samples");
const Learn=require("./cad-learn");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const first=P.demo("bridge");
const generate=(p,updates)=>P.generate({...p,options:{...p.options,...updates}});
const open=p=>P.load(P.save(p));
const v=p=>p.result.mesh.vertices;

test("all five pontic forms have distinct basal geometry, preserving each other, both supports and the occlusal surface",()=>{
  const {unit,u,weight}=first.result.anatomy;
  const base=v(first),seen=[];
  assert.deepEqual(P.ponticAt(first.options,1),{form:"convex",clearance:.12});
  for(const form of Object.keys(P.ponticForms)){
    const p=generate(first,{pontics:{1:{form,clearance:.12}}});
    assert.deepEqual(p.result.mesh.triangles,first.result.mesh.triangles);
    assert.deepEqual(p.result.anatomy.weight,weight);
    const a=v(p);
    for(const older of seen)assert.ok(a.some((x,i)=>Math.abs(x-older[i])>.05));
    seen.push(a);
    let changes=0;
    for(let i=0;i<a.length;i++){
      if(a[i]===base[i])continue;
      const id=Math.floor(i/6);
      assert.equal(i%6,2);assert.equal(unit[id],1);assert.ok(Math.abs(u[id])<.71);
      // Existing skin at a taper can already be thinner than the internal
      // edit limit. A basal lift must never reduce it further.
      assert.ok(a[i+3]-a[i]>=Math.min(.38,base[i+3]-base[i])-1e-5);changes++;
    }
    if(form==="convex")assert.equal(changes,0);
    else assert.ok(changes>150);
    const m=p.result.metrics.pontics[0];
    assert.equal(m.form,form);assert.ok(m.samples>150&&m.minGap>=.11999);
    assert.equal(m.limited,0);
  }
  assert.equal(seen.length,5);
});

test("bridge gap, connector and embrasure controls affect separate aspects of the mesh",()=>{
  const gap=generate(first,{pontics:{2:{form:"ridge",clearance:.9}}});
  const report=gap.result.metrics.pontics;
  assert.ok(report[1].minGap>=.89999&&report[1].limited===0);
  assert.deepEqual(report[0],first.result.metrics.pontics[0]);
  const wide=generate(first,{connector:1.3}),high=generate(first,{embrasure:1.2});
  assert.ok(v(wide).some((x,i)=>i%6<2&&Math.abs(x-v(first)[i])>.1));
  assert.ok(v(high).some((x,i)=>i%6===2&&x-v(first)[i]>.1));
  assert.ok(v(high).every((x,i)=>i%3===2||x===v(first)[i]));
  assert.deepEqual(v(open(gap)),v(gap));
});

test("three through six units export connected bridges, following forward and reverse selection across midline",()=>{
  for(let units=3;units<=6;units++){
    const targets=[13,12,11,21,22,23].slice(0,units);
    if(units%2===0)targets.reverse();
    const q=O.reset(first,"bridge",targets),sites=P.suggest(q).sites;
    const marked=P.mark(q,units%2===0?sites.reverse():sites);
    const pontics=Object.fromEntries(targets.slice(1,-1).map((_,i)=>[i+1,{
      form:["conical","ridge","ovate","hygienic"][i],clearance:i===0?3:.18
    }]));
    const p=generate(marked,{pontics,connector:units%2?.75:1.35,embrasure:1.5});
    assert.equal(p.result.units,units);assert.equal(p.result.metrics.pontics.length,units-2);
    assert.deepEqual(p.result.anatomy.teeth.map(t=>t.role),targets.map((_,i)=>i&&i<units-1?"pontic":"abutment"));
    const restored=open(p);
    assert.deepEqual(restored.targets,targets);assert.deepEqual(restored.options,p.options);
    assert.deepEqual(v(restored),v(p));assert.ok(P.exportSTL(restored).length>84);
  }
});

test("saved cases from before pontic controls recover their original baseline and brush edits",()=>{
  const edited=P.sculpt(first,{mode:"height",unit:1,strength:.1});
  const data=File.decode(P.save(edited));
  for(const key of ["connector","embrasure","pontics"])delete data.meta.options[key];
  const q=P.load(File.encode(data));
  assert.deepEqual(v(q),v(edited));assert.equal(q.options.connector,1);assert.equal(q.options.embrasure,0);
});

test("FDI body profiles follow both arch directions and survive local learning, proposal selection and reopening",()=>{
  const anterior=[13,12,11,21,22,23];
  for(const targets of [anterior,anterior.slice().reverse(),[44,45,46,47]]){
    const q=O.reset(first,"bridge",targets);
    const p=P.generate(P.mark(q,first.sites));
    const expected=targets.map(n=>n%10<=2?"incisor":n%10===3?"canine":n%10<6?"premolar":"molar");
    const teeth=p.result.anatomy.teeth;
    assert.deepEqual(teeth.map(t=>t.fdi),targets);
    assert.deepEqual(teeth.map(t=>t.type),expected);
    assert.deepEqual(teeth.filter(t=>t.fifth).map(t=>t.fdi),targets.filter(n=>n===46));
    if(targets.length===6){
      assert.deepEqual(teeth.map(t=>t.distal),[-1,-1,-1,1,1,1]);
      assert.notDeepEqual(v(p),v(generate(p,{fdiAnatomy:false})));
    }
    const restored=open(p);
    assert.deepEqual(v(restored),v(p));
    assert.deepEqual(restored.result.anatomy.teeth,teeth);
    if(targets[0]===13){
      const profile=Learn.add(Learn.empty(),generate(p,{thickness:1.25}));
      const pending=P.mark(p,p.sites);
      const output=A.solve(A.input(pending,{profile}));
      assert.equal(output.examples,1);
      const proposal=open(A.restore(pending,output,0));
      assert.equal(proposal.options.fdiAnatomy,true);
      assert.deepEqual(proposal.targets,targets);
      assert.deepEqual(proposal.result.anatomy.teeth.map(t=>t.type),expected);
    }
  }
  assert.throws(()=>generate(first,{fdiAnatomy:true}),/FDI/);
  assert.throws(()=>generate({...first,targets:[34,36,37,38]},{fdiAnatomy:true}),/continuous/);
});

test("inverted abutment and pontic assignments or malformed settings fail before generation or project restore",()=>{
  const pending=P.mark(first,[]);
  for(const pontics of [null,[],{0:{}},{3:{}},{"01":{}},{1:{form:"unknown"}},{1:{clearance:-.1}},
     {1:{clearance:3.1}},{1:null},{1:{form:2}},{1:{clearance:"0"}}]){
    assert.throws(()=>generate(first,{pontics}));
    assert.throws(()=>open({...pending,options:{...pending.options,pontics}}));
  }
  for(const fields of [{connector:1.6},{connector:.7},{embrasure:-1},{embrasure:2}]){
    assert.throws(()=>generate(first,fields));
    assert.throws(()=>open({...pending,options:{...pending.options,...fields}}));
  }
  assert.throws(()=>P.generate(P.mark(first,[first.sites[0],first.sites[0]])),/spacing/);
});

test("auto design and a copied library donor retain each pontic's settings through proposal acceptance",()=>{
  const item=C.included().items.find(i=>i.fdi===36);
  const donors=Span.validate({1:{name:"Study",fdi:item.fdi,mirror:true,reference:item.reference,
    angle:25,scaleMD:1.1,scaleBL:.96,shiftMD:.25,shiftBL:-.1,blend:1.2}},4);
  const options={...first.options,donors,pontics:{1:{form:"ovate",clearance:.21},2:{form:"hygienic",clearance:.4}}};
  const p=P.mark({...first,options},first.sites);
  const output=A.solve(A.input(p));
  const q=open(A.restore(p,output,0));
  assert.deepEqual(q.options.pontics,options.pontics);assert.deepEqual(q.options.donors,donors);
  assert.equal(q.result.metrics.pontics[0].form,"ovate");
  assert.ok(q.result.donorChanges[1]>100);
});

for(const kind of ["bridge","rpd"]){
  test(kind+" donor transforms keep the basal surface and adjacent units fixed and can be disabled",()=>{
    const project=kind==="bridge"?first:P.demo("rpd");
    const item=C.included().items.find(i=>i.fdi===36);
    const donor={name:"Study 36",fdi:36,reference:item.reference,mirror:true};
    const apply=settings=>Span.apply(project.result,{1:{...donor,...settings}}).mesh.vertices;
    const old=apply({}),neutral=Object.fromEntries(Object.entries(Span.donorParams).map(([k,a])=>[k,a[4]]));
    assert.deepEqual(apply(neutral),old);
    assert.deepEqual(apply({blend:0}),v(project));
    const {unit,u}=project.result.anatomy;
    for(const [key,[,lo,hi]] of Object.entries(Span.donorParams)){
      const value=key==="angle"?42:hi;
      const modified=apply({[key]:value});
      let count=0;
      for(let i=0;i<modified.length;i++){
        if(old[i]===modified[i])continue;
        assert.equal(i%6,5);assert.ok(modified[i]>modified[i-3]);
        const owner=Math.floor(i/6);
        assert.equal(unit[owner],1);assert.ok(Math.abs(u[owner])<.71);count++;
      }
      assert.ok(count>100,key+" did not change enough surface points");
      for(const invalid of [lo-.001,hi+.001,null,NaN,Infinity,"1"]){
        assert.throws(()=>apply({[key]:invalid}),/Check/);
      }
    }
    const donors=Span.validate({1:{...donor,blend:1.5,angle:-122,shiftMD:-1.5,shiftBL:1.5,scaleMD:.75,scaleBL:1.25}},project.options.units);
    const changed=generate(project,{donors});
    const edited=P.sculpt(changed,{mode:"height",unit:1,strength:.13});
    const restored=open(edited);
    assert.deepEqual(restored.options.donors,donors);
    assert.deepEqual(v(restored),v(edited));assert.ok(P.exportSTL(restored).length>84);
  });
}

const root=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
const archives=["upper","lower"].map(k=>path.join(root,k+"-jaw.ply.gz"));
test("the native DenCT lower gap accepts a mixed-form bridge and the intact upper study does not invent one",t=>{
  if(!archives.every(f=>fs.existsSync(f)))return t.skip("Optional study scans unavailable.");
  S.install(...archives.map(f=>zlib.gunzipSync(fs.readFileSync(f))));
  assert.throws(()=>P.suggest(O.reset(S.natural(false),"bridge",[14,15,16])),/gap/);
  const q=P.suggest(O.reset(S.natural(true),"bridge",[44,45,46,47]));
  const p=generate(q,{pontics:{1:{form:"ovate",clearance:.2},2:{form:"ridge",clearance:.28}},connector:1.1,embrasure:.4});
  assert.ok(p.result.metrics.coverage>.9);
  assert.deepEqual(v(open(p)),v(p));assert.ok(P.exportSTL(p).length>84);
});

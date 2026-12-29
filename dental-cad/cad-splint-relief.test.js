"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),zlib=require("node:zlib");
const P=require("./cad-splint-case"),R=require("./cad-splint-relief"),T=require("./cad-splint-tools");
const F=require("./cad-file"),S=require("./surface"),I=require("./cad-import");
const line=[[-10,10,0],[-10,-10,0],[10,-10,0],[10,10,0],[4,10,0],[4,-4,0],[-4,-4,0],[-4,10,0]];
const plane=(z,right=12)=>S.fromTriangles([-12,-12,z,right,-12,z,right,12,z,-12,12,z],[0,1,2,0,2,3],[220,220,220]);
function shell(right=12){
  const p=P.create(plane(0,right),{other:plane(2.5),options:{pitch:.6,gap:.1,edgeRound:0}});
  return P.build(P.contour(p,line));
}
function site(p){
  const {edge,support,mesh:{vertices:v}}=p.result;
  let id=-1,score=-Infinity;
  for(let i=0;i<edge.length;i++)if(!edge[i]&&support[i]){
    const s=p.demo?v[6*i+2]:-Math.hypot(v[6*i]+7,v[6*i+1]);
    if(s>score){score=s;id=i}
  }
  assert.ok(id>=0);return id;
}
function point(p,i,outer=false){
  const k=6*i+(outer?3:0);
  return Array.from(p.result.mesh.vertices.slice(k,k+3));
}
const stroke=(p,i,extra={})=>R.paint(p,{center:point(p,i),mode:"relieve",amount:.25,radius:2,...extra});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+" differs from "+b);

test("relief translates both surfaces, retains previous sculpt, and refreshes fit and bite",()=>{
  const p=shell(),i=site(p),original=p.base.slice();
  const sculpt=P.edited(p,T.brush(p.result,{mode:"add",center:point(p,i,true),radius:2,strength:.2}));
  const before=P.inspect(sculpt),edit=stroke(sculpt,i),q=edit.project,v=q.result.mesh.vertices;
  assert.ok(edit.changed>1&&q.edited);
  assert.deepEqual(p.base,original);assert.equal(q.result.stock,p.base);
  assert.equal(q.result.relief[i],250);
  const lift=R.map(q.result,"lift"),relief=R.map(q.result,"relief");
  assert.equal(T.sample(q.result,lift,point(q,i)),0);
  assert.equal(T.sample(q.result,relief,point(q,i)),.25);
  assert.equal(relief.values[2*i],relief.values[2*i+1]);
  for(let j=0;j<q.result.edge.length;j++){
    const k=6*j,delta=q.result.relief[j]/1000;
    close(v[k+2]-original[k+2],delta);
    close(v[k+5]-sculpt.result.mesh.vertices[k+5],delta);
    if(q.result.edge[j])assert.equal(delta,0);
  }
  const after=P.inspect(q),report=P.report(q,after,null);
  close(after.bite.min,before.bite.min-.25);
  close(after.fit.max,before.fit.max+.25);
  assert.ok(after.warnings.some(w=>/relief/i.test(w)));
  assert.deepEqual(report.localRelief,{count:edit.changed,max:.25,protectedCount:0});
  assert.equal(report.blockOut.maximum,0);
  const restored=T.brush(q.result,{mode:"restore",center:point(q,i,true),strength:1});
  assert.ok(restored.changed);close(restored.result.mesh.vertices[6*i+5],q.base[6*i+5]);
  assert.deepEqual(restored.result.relief,q.result.relief);
});

test("relief stops at 1.5 mm and erases back to stock without drift or residual edits",()=>{
  const p=shell(),i=site(p),tap=(q,mode="relieve")=>stroke(q,i,{mode,amount:1,radius:.5});
  const first=tap(p),next=tap(first.project);
  assert.equal(first.changed,1);assert.equal(next.limited,1);
  assert.equal(next.project.result.relief[i],1500);
  assert.equal(tap(next.project).project,next.project);
  const once=tap(P.load(P.save(next.project)),"eraseRelief").project;
  close(point(once,i)[2],point(p,i)[2]+.5);
  const clear=tap(once,"eraseRelief").project;
  assert.deepEqual(clear.base,p.base);assert.deepEqual(clear.result.mesh.vertices,p.base);
  assert.equal(clear.edited,false);assert.equal(R.encode(clear.result),null);
  assert.deepEqual(P.stl(clear),P.stl(p));
});

test("only fitting contacts can add relief and unsupported samples remain unknown",()=>{
  const p=shell(9),r=p.result,i=site(p),rim=r.edge.findIndex(Boolean);
  const missing=r.support.findIndex((s,j)=>!s&&!r.edge[j]);assert.ok(missing>=0);
  const side=point(p,rim);side[2]+=1;
  for(const center of [point(p,i,true),side,[0,0,0],[NaN,0,0]])assert.throws(()=>stroke(p,i,{center}),/fitting/);
  for(const bad of [{radius:0},{amount:1.01},{mode:"remove"},{radius:NaN}])assert.throws(()=>stroke(p,i,bad),/brush/);
  const edit=stroke(p,missing),q=edit.project;
  assert.ok(edit.changed>0&&edit.limited>0);
  for(let j=0;j<r.edge.length;j++)if(!r.support[j]||r.edge[j])assert.equal(q.result.relief[j],0);
  for(const mode of ["lift","relief"]){
    const map=R.map(q.result,mode);
    assert.equal(map.count,r.support.filter(Boolean).length);
    assert.ok(Number.isNaN(T.sample(q.result,map,point(q,missing))));
  }
  const field=new Uint16Array(r.edge.length);field[missing]=10;
  assert.throws(()=>R.apply(p,field),/estimated/);
});

test("saved protection locks existing relief against erasing, adding, sculpting and bite cuts",()=>{
  const p=shell(),i=site(p),q=stroke(p,i,{amount:.6}).project;
  const lock=T.paintMask(q.result,{center:point(q,i,true),mode:"protect",radius:1});
  const locked={...q,result:{...q.result,mask:lock.mask}},bytes=P.save(locked);
  assert.equal(F.decode(bytes).meta.version,2);
  const loaded=P.load(bytes),r=loaded.result,mask=r.mask;
  assert.deepEqual(mask,lock.mask);assert.equal(R.summary(r).protectedCount,lock.count);
  assert.deepEqual(r.relief,q.result.relief);assert.deepEqual(P.stl(loaded),P.stl(q));
  for(const mode of ["eraseRelief","relieve"]){
    const edit=stroke(loaded,i,{mode,radius:3});
    assert.ok(edit.changed&&edit.limited);
    for(let j=0;j<mask.length;j++)if(mask[j])assert.equal(edit.project.result.relief[j],r.relief[j]);
  }
  const sculpt=T.brush(r,{mode:"groove",center:point(loaded,i,true),radius:3,mask});
  const bite=T.adapt(r,P.pose(loaded),{gap:.5,mask});
  for(const edit of [sculpt,bite]){
    assert.ok(edit.changed&&edit.masked);
    for(let j=0;j<mask.length;j++)if(mask[j])assert.equal(edit.result.mesh.vertices[6*j+5],r.mesh.vertices[6*j+5]);
  }
  const maskOnly=P.load(P.save({...p,result:{...p.result,mask}}));
  assert.deepEqual(maskOnly.result.mask,mask);assert.deepEqual(maskOnly.base,p.base);
  assert.equal(R.summary(maskOnly.result).count,0);
});

test("legacy projects reopen with the original slope and damaged edit records are rejected",()=>{
  const p=shell(),i=site(p),old=F.decode(P.save(p));
  assert.equal(old.meta.version,1);delete old.meta.options.blockSlope;
  const legacy=P.load(F.encode(old));
  assert.equal(legacy.options.blockSlope,3.8);assert.deepEqual(legacy.base,p.base);
  const custom=P.build(p,{...p.options,blockSlope:2});
  assert.equal(P.load(P.save(custom)).options.blockSlope,2);
  const q=stroke(p,i).project,bytes=P.save(q),rim=q.result.edge.findIndex(Boolean);
  function reject(change){
    const record=F.decode(bytes);change(record.meta,record);
    assert.throws(()=>P.load(F.encode(record)));
  }
  function replace(j,code){reject(m=>m.local=m.local.slice(0,3*j)+code+m.local.slice(3*j+3))}
  reject(m=>m.local=m.local.slice(3));reject(m=>m.local=null);reject(m=>m.version=1);
  reject(m=>m.edited=false);reject((m,r)=>r.final[6*i+2]+=.05);
  reject(m=>m.options.blockSlope=9);
  replace(i,"00g");replace(i,"5dd");replace(i,"001");replace(rim,"800");replace(rim,"001");
  old.meta.version=2;assert.throws(()=>P.load(F.encode(old)));
  old.meta.version=1;old.meta.options.blockSlope=2;assert.throws(()=>P.load(F.encode(old)));
});

function ridge(minWall=.8){
  const scan=S.fromTriangles([-12,-12,0,12,-12,0,12,12,0,-12,12,0,
    -12,-12,4,-8,-12,4,-8,12,4,-12,12,4],[0,1,2,0,2,3,4,5,6,4,6,7],[220,220,220]);
  const draft=P.create(scan,{checks:{minWall},options:{pitch:.6,gap:.1,edgeRound:0,blockSlope:8,flatness:0}});
  const p=P.build(P.contour(draft,line)),built=P.build(p,{...p.options,blockSlope:.5});
  return {p,built};
}
test("changing slope preserves the mask, relief and signed exterior deltas on the new stock",()=>{
  const {p,built}=ridge(),i=site(p);
  assert.equal(R.rebase(p,built),built);
  assert.ok(Math.abs(point(p,i)[2]-point(built,i)[2])>2);
  const relieved=stroke(p,i).project;
  const add=P.edited(relieved,T.brush(relieved.result,{mode:"add",center:point(relieved,i,true),radius:.8,strength:.35}));
  const cut=P.edited(add,T.brush(add.result,{mode:"remove",center:[7,0,2.1],radius:1,strength:.25}));
  const {mask}=T.paintMask(cut.result,{mode:"protect",center:point(cut,i,true),radius:.9});
  const locked={...cut,result:{...cut.result,mask}},source=P.save(locked),stock=P.save(built);
  const q=R.rebase(locked,built),v=q.result.mesh.vertices;
  assert.deepEqual(P.save(locked),source);assert.deepEqual(P.save(built),stock);
  assert.equal(q.result.stock,built.base);assert.deepEqual(q.result.lift,built.result.lift);
  assert.deepEqual(q.result.mask,mask);assert.notEqual(q.result.mask,mask);
  assert.deepEqual(q.result.relief,cut.result.relief);assert.notEqual(q.result.relief,cut.result.relief);
  let positive=false,negative=false;
  for(let k=0;k<v.length;k+=6){
    const delta=cut.result.mesh.vertices[k+5]-cut.base[k+5];
    positive||=delta>0;negative||=delta<0;
    close(v[k+2]-built.base[k+2],q.result.relief[k/6]/1000);
    close(v[k+5]-q.base[k+5],delta);
  }
  assert.ok(positive&&negative&&q.edited);
  const loaded=P.load(P.save(q));
  assert.deepEqual(loaded.result.mesh.vertices,v);
  assert.deepEqual(loaded.result.relief,q.result.relief);
  assert.deepEqual(loaded.result.mask,mask);
  assert.deepEqual(loaded.base,q.base);
  const maskOnly=R.rebase({...p,result:{...p.result,mask}},built);
  assert.deepEqual(maskOnly.result.mask,mask);assert.equal(maskOnly.result.mesh,built.result.mesh);
  assert.equal(maskOnly.edited,false);
});
test("changing slope rejects incompatible references, moved borders, missing support and damaged edits",()=>{
  const {p,built}=ridge(),i=site(p),q=stroke(p,i).project;
  assert.throws(()=>R.rebase(q,ridge().built),/same working scan/);
  assert.throws(()=>R.rebase(q,{...built,tilt:[1,0]}),/insertion/);
  assert.throws(()=>R.rebase(q,{...built,outline:[[-9,10,0],...line.slice(1)]}),/border/);
  assert.throws(()=>R.rebase(q,{...built,edited:true}),/fresh/);
  assert.throws(()=>R.rebase(q,P.build(q,{...q.options,gap:.2})),/slope/);
  for(const key of ["edge","support"]){
    const bad=built.result[key].slice();bad[i]^=1;
    assert.throws(()=>R.rebase(q,{...built,result:{...built.result,[key]:bad}}),/grid/);
  }
  function damaged(k,value){
    const vertices=q.result.mesh.vertices.slice();vertices[k]=value;
    return {...q,result:{...q.result,mesh:{...q.result.mesh,vertices}}};
  }
  assert.throws(()=>R.rebase(damaged(6*i+5,NaN),built),/coordinate/);
  assert.throws(()=>R.rebase(damaged(6*i,70),built),/grid/);
  assert.throws(()=>R.rebase(damaged(6*i+5,q.base[6*i+5]+8.5),built),/limits/);
  const rim=q.result.edge.findIndex(Boolean)*6;
  assert.throws(()=>R.rebase(damaged(rim+5,q.base[rim+5]+.1),built),/rim/);
  // A geometrically possible old cut could cross the freshly raised seat.
  const deep=p.base.slice();deep[6*i+5]-=2.5;
  const prior={...p,edited:true,result:T.resume(p.result,deep)};
  assert.throws(()=>R.rebase(prior,built),/too little room/);
});
test("slope changes reject new and worsened thin nearest walls even when the vertical wall clears the floor",()=>{
  for(const [floor,strength,expected] of [[1.85,.18,"new"],[2,.05,"worse"],[1.7,.18,"ok"]]){
    const {p,built}=ridge(floor);
    const i=p.result.edge.findIndex((edge,j)=>!edge&&Math.abs(p.base[6*j]+4.5)<.01&&Math.abs(p.base[6*j+1]-.3)<.01);
    const cut=T.brush(p.result,{mode:"remove",center:point(p,i,true),radius:.25,strength,minWall:floor});
    assert.equal(cut.changed,1);
    const q=P.edited(p,cut),j=2*i+1;
    assert.ok(T.wall(q.result).values[j]>floor);
    assert.ok(T.wall(built.result,"vertical").values[j]-strength>floor);
    const thinStock=T.wall(built.result).values[j]<floor;
    assert.equal(thinStock,expected==="worse");
    if(expected==="ok")assert.ok(T.wall(R.rebase(q,built).result).values[j]>floor);
    else assert.throws(()=>R.rebase(q,built),/thin wall/);
  }
});

const root=process.env.OYUDENT_DENCT||"C:/workspace/oyudent-example";
for(const arch of ["upper","lower"]){
  const file=path.join(root,arch+"-jaw.ply.gz");
  test(arch+" teaching arch exports the relieved seat and sculpted exterior in scan coordinates after reopening",
    {skip:!fs.existsSync(file)&&"Install DenCT sample arches."},()=>{
      const raw=I.read(zlib.gunzipSync(fs.readFileSync(file)),arch+".ply").mesh;
      const sign=arch==="upper"?-1:1,axis=sign<0?"-Z":"+Z";
      const p=P.build(P.create(raw,{arch,axis,demo:true,options:{blockSlope:2.5}})),i=site(p);
      const q=stroke(p,i).project;
      const sculpt=T.brush(q.result,{mode:"add",center:point(q,i,true),strength:.1});
      assert.ok(sculpt.changed>0);
      const edited=P.edited(q,sculpt),saved=P.load(P.save(edited));
      assert.deepEqual(saved.result.relief,q.result.relief);assert.deepEqual(saved.result.stock,p.base);
      assert.deepEqual(saved.result.mesh.vertices,edited.result.mesh.vertices);
      assert.deepEqual(saved.result.lift,p.result.lift);
      const bytes=P.stl(saved),view=new DataView(bytes.buffer),t=saved.result.mesh.triangles;
      assert.deepEqual(bytes,P.stl(edited));assert.equal(view.getUint32(80,true),t.length/3);
      for(const outer of [false,true]){
        const pt=point(saved,i,outer);
        assert.ok(pt[2]>point(p,i,outer)[2]+.2499);
        // Search all corners because the upper arch reverses face winding.
        let found=false;
        for(let k=84;k<bytes.length&&!found;k+=50)for(let j=k+12;j<k+48;j+=12){
          if(view.getFloat32(j,true)===pt[0]&&view.getFloat32(j+4,true)===pt[1]&&
            view.getFloat32(j+8,true)===sign*pt[2])found=true;
        }
        assert.ok(found);
      }
    });
}

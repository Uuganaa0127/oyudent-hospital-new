"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),zlib=require("node:zlib");
const Library=require("./cad-library"),Catalog=require("./cad-catalog"),Archive=require("./cad-zip");
const P=require("./cad-project"),A=require("./cad-auto");
const bank=Catalog.included(),positions=items=>items.map(t=>t.fdi);

test("the offline Dundee conversion contains 16 illustrated positions with source links and bite-facing relief",()=>{
  assert.deepEqual(positions(bank.items),[21,22,23,24,25,26,27,28,31,32,33,34,35,36,37,38]);
  assert.match(bank.source,/University of Dundee/);
  assert.match(bank.license,/creativecommons.org\/licenses\/by\/4.0/);
  assert.equal(bank.license.match(/sketchfab.com\/3d-models\//g).length,16);
  for(const {reference:r} of bank.items){
    assert.ok(r.width>4.5&&r.width<12&&r.depth>4.5&&r.depth<12&&r.coverage>.65);
    assert.ok(r.heights.every((v,i)=>v!==null||Math.hypot(i%97-48,Math.floor(i/97)-48)>20));
  }
  assert.deepEqual(Library.decode(Library.encode(bank)),bank);
});

test("limit to the current unit, mirror opposite positions, allow compatible and unrestricted donor alternatives",()=>{
  const p={kind:"bridge",tooth:21,targets:[11,21,22,23],options:{units:4}};
  assert.deepEqual(Catalog.targets(p),[11,21,22,23]);
  assert.deepEqual(Catalog.targets({...p,tooth:36,targets:undefined}),[35,36,37,38]);
  assert.deepEqual(Catalog.targets({kind:"rpd",tooth:45,options:{units:2},targets:[45,46]}),[45,46]);
  assert.deepEqual(Catalog.targets({kind:"crown",tooth:47,options:{}}),[47]);
  assert.deepEqual(Catalog.targets({kind:"cast",tooth:45}),[]);
  for(const quadrant of [1,2,3,4])for(let i=1;i<=8;i++){
    const fdi=10*quadrant+i,mirror=Catalog.opposite(fdi);
    assert.equal(Catalog.opposite(mirror),fdi);
    assert.deepEqual(positions(Catalog.donors(bank.items,fdi)),[[1,4].includes(quadrant)?mirror:fdi]);
  }
  assert.deepEqual(positions(Catalog.donors(bank.items,36,"family")),[36,37,38]);
  assert.deepEqual(positions(Catalog.donors(bank.items,14,"family")),[24,25]);
  assert.deepEqual(positions(Catalog.donors(bank.items,32,"all")),positions(bank.items));
  assert.deepEqual(Catalog.donors(bank.items.filter(t=>t.fdi<30),47),[]);
  assert.deepEqual(positions(Catalog.donors([{fdi:26},{fdi:16}],16)),[16]);
});

test("all verified study teeth remain editable through case storage and mesh checks",()=>{
  const p=P.demo("crown");
  for(const {fdi,reference} of bank.items){
    const q=P.generate({...p,tooth:fdi,targets:[fdi],options:{...p.options,kind:A.toothForm(fdi),
      reference,donor:"custom",mirror:false,library:{name:bank.name,fdi}}});
    const reopened=P.load(P.save(q));
    assert.equal(reopened.options.library.fdi,fdi);
    assert.deepEqual(q.result.mesh.vertices,reopened.result.mesh.vertices);
    assert.ok(P.exportSTL(reopened).length>84);
  }
});

function archive(file,data){
  const name=Buffer.from("dental-3d-models-main/"+file),packed=zlib.deflateRawSync(data);
  const local=Buffer.alloc(30),center=Buffer.alloc(46),end=Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);
  local.writeUInt32LE(zlib.crc32(data),14);local.writeUInt32LE(packed.length,18);
  local.writeUInt32LE(data.length,22);local.writeUInt16LE(name.length,26);
  center.writeUInt32LE(0x02014b50);center.writeUInt16LE(0x0314,4);
  local.copy(center,6,4);center.writeUInt16LE(0x81a4,40);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);
  end.writeUInt32LE(center.length+name.length,12);
  end.writeUInt32LE(local.length+name.length+packed.length,16);
  return Buffer.concat([local,name,packed,center,name,end]);
}
test("an unchanged archive tooth maps to the converted surface and altered GLBs fail even with valid ZIP CRC",async()=>{
  const name="mandibular_left_lateral_incisor.glb",original=Buffer.from(glb,"base64");
  const pack=await Archive.read(archive(name,original),"study.zip");
  assert.deepEqual(positions(pack.items),[32]);
  assert.deepEqual(pack.items[0],bank.items.find(t=>t.fdi===32));
  assert.equal(pack.license,bank.license);
  const changed=Buffer.from(original);changed[changed.length-2]^=7;
  await assert.rejects(Archive.read(archive(name,changed),"study.zip"),/unchanged/);
  await assert.rejects(Archive.read(archive(name,original.subarray(10)),"study.zip"),/changed/);
  await assert.rejects(Archive.read(archive("other.glb",original),"study.zip"),/No FDI/);
  await assert.rejects(Archive.read(archive("../"+name,original),"study.zip"),/Unsafe/);
});

// Unchanged CC BY 4.0 source fixture, excluded from the desktop resource.
// University of Dundee, School of Dentistry. Mandibular Left Lateral Incisor.
// https://sketchfab.com/3d-models/mandibular-left-lateral-incisor-00fa4f74e10b4769830bf60469c65e27
// https://creativecommons.org/licenses/by/4.0/
const glb=
  "Z2xURgIAAAAkJQAA0AcAAEpTT057ImFzc2V0Ijp7ImdlbmVyYXRvciI6ImdsVEYtVHJhbnNmb3JtIHY0LjQuMCIsInZlcnNpb24iOiIyLjAiLCJleHRyYXMiOnsiYXV0"+
  "aG9yIjoiVW5pdmVyc2l0eSBvZiBEdW5kZWUsIFNjaG9vbCBvZiBEZW50aXN0cnkgKGh0dHBzOi8vc2tldGNoZmFiLmNvbS9EdW5kZWVEZW50YWwpIiwibGljZW5zZSI6"+
  "IkNDLUJZLTQuMCAoaHR0cDovL2NyZWF0aXZlY29tbW9ucy5vcmcvbGljZW5zZXMvYnkvNC4wLykiLCJzb3VyY2UiOiJodHRwczovL3NrZXRjaGZhYi5jb20vM2QtbW9k"+
  "ZWxzL21hbmRpYnVsYXItbGVmdC1sYXRlcmFsLWluY2lzb3ItMDBmYTRmNzRlMTBiNDc2OTgzMGJmNjA0NjljNjVlMjciLCJ0aXRsZSI6Ik1hbmRpYnVsYXIgTGVmdCBM"+
  "YXRlcmFsIEluY2lzb3IifX0sImFjY2Vzc29ycyI6W3sidHlwZSI6IlNDQUxBUiIsImNvbXBvbmVudFR5cGUiOjUxMjMsImNvdW50IjoxMTIyfSx7InR5cGUiOiJWRUM0"+
  "IiwiY29tcG9uZW50VHlwZSI6NTEyNiwiY291bnQiOjIwM30seyJ0eXBlIjoiVkVDMyIsImNvbXBvbmVudFR5cGUiOjUxMjYsImNvdW50IjoyMDN9LHsidHlwZSI6IlZF"+
  "QzMiLCJjb21wb25lbnRUeXBlIjo1MTI2LCJjb3VudCI6MjAzLCJtYXgiOlswLjIxNDIwMjkxMDY2MTY5NzQsLTYuODE0ODc3OTg2OTA3OTU5LDMuNDgzMjEwNTYzNjU5"+
  "NjY4XSwibWluIjpbLTAuMzI3NTM5NTAzNTc0MzcxMzQsLTcuNzA4NDIxMjMwMzE2MTYyLDEuNDc2MjI0MTg0MDM2MjU0OV19LHsidHlwZSI6IlZFQzIiLCJjb21wb25l"+
  "bnRUeXBlIjo1MTI2LCJjb3VudCI6MjAzfV0sImJ1ZmZlclZpZXdzIjpbeyJidWZmZXIiOjAsImJ5dGVPZmZzZXQiOjAsImJ5dGVMZW5ndGgiOjQ3NDZ9LHsiYnVmZmVy"+
  "IjowLCJieXRlT2Zmc2V0Ijo0NzUyLCJieXRlTGVuZ3RoIjoyNzI1fV0sInNhbXBsZXJzIjpbeyJtYWdGaWx0ZXIiOjk3MjgsIm1pbkZpbHRlciI6OTcyOCwid3JhcFMi"+
  "OjEwNDk3LCJ3cmFwVCI6MTA0OTd9XSwidGV4dHVyZXMiOlt7InNhbXBsZXIiOjAsImV4dGVuc2lvbnMiOnsiRVhUX3RleHR1cmVfd2VicCI6eyJzb3VyY2UiOjB9fX1d"+
  "LCJpbWFnZXMiOlt7Im1pbWVUeXBlIjoiaW1hZ2Uvd2VicCIsImJ1ZmZlclZpZXciOjB9XSwiYnVmZmVycyI6W3siYnl0ZUxlbmd0aCI6NzQ3N31dLCJtYXRlcmlhbHMi"+
  "Olt7Im5hbWUiOiJkZWZhdWx0TWF0IiwiZG91YmxlU2lkZWQiOnRydWUsInBick1ldGFsbGljUm91Z2huZXNzIjp7InJvdWdobmVzc0ZhY3RvciI6MC42LCJtZXRhbGxp"+
  "Y0ZhY3RvciI6MCwiYmFzZUNvbG9yVGV4dHVyZSI6eyJpbmRleCI6MH19fV0sIm1lc2hlcyI6W3sibmFtZSI6Ik9iamVjdF8wIiwicHJpbWl0aXZlcyI6W3siYXR0cmli"+
  "dXRlcyI6eyJDT0xPUl8wIjoxLCJOT1JNQUwiOjIsIlBPU0lUSU9OIjozLCJURVhDT09SRF8wIjo0fSwibW9kZSI6NCwibWF0ZXJpYWwiOjAsImluZGljZXMiOjAsImV4"+
  "dGVuc2lvbnMiOnsiS0hSX2RyYWNvX21lc2hfY29tcHJlc3Npb24iOnsiYnVmZmVyVmlldyI6MSwiYXR0cmlidXRlcyI6eyJDT0xPUl8wIjowLCJOT1JNQUwiOjEsIlBP"+
  "U0lUSU9OIjoyLCJURVhDT09SRF8wIjozfX19fV19XSwibm9kZXMiOlt7Im5hbWUiOiJTa2V0Y2hmYWJfbW9kZWwiLCJyb3RhdGlvbiI6Wy0wLjcwNzEwNjc4MTE4NjU0"+
  "NzQsMCwwLDAuNzA3MTA2NzgxMTg2NTQ3Nl0sInNjYWxlIjpbMC40NDA3MTY5NTIwODU0OTUsMC40NDA3MTY5NTIwODU0OTUsMC40NDA3MTY5NTIwODU0OTVdLCJjaGls"+
  "ZHJlbiI6WzFdfSx7Im5hbWUiOiJMTDFza2V0Y2hfMS5PQkouY2xlYW5lciIsImNoaWxkcmVuIjpbMl19LHsibmFtZSI6Ik9iamVjdF8yIiwibWVzaCI6MH1dLCJzY2Vu"+
  "ZXMiOlt7Im5hbWUiOiJTa2V0Y2hmYWJfU2NlbmUiLCJub2RlcyI6WzBdfV0sInNjZW5lIjowLCJleHRlbnNpb25zVXNlZCI6WyJFWFRfdGV4dHVyZV93ZWJwIiwiS0hS"+
  "X2RyYWNvX21lc2hfY29tcHJlc3Npb24iXSwiZXh0ZW5zaW9uc1JlcXVpcmVkIjpbIkVYVF90ZXh0dXJlX3dlYnAiLCJLSFJfZHJhY29fbWVzaF9jb21wcmVzc2lvbiJd"+
  "fSAgIDgdAABCSU4AUklGRoISAABXRUJQVlA4IHYSAABwiQCdASoAAgACPm02lkkkIyykI9ZoWZANiWlu/HyX5qmNAzxx1fazyVtw6/PfnTBuDuelfUf2P/xnbH/hf7H6"+
  "E9VVJH91/4XsA7D+AX+L/yz/YbzaAD6q+lNMg6ovcA4FOgB+kfP3+rPP19Tewn5WHr+/c32YwtOHTjX8Yxk5L9r2ptTalqcJr64RWu//uqXxA0ecxk42ptTam0scbMlX"+
  "ep0NGsvIe5lDSRyAMz+Q4rE1wXx/LHbvHdKvCGeHJtfeUgJJlZVd+yc0YbDPyfk/J+HcsHNfKToRmoSrHwchx/4p9zfnQFuXawi90YgOjUtbIA/ld0Z+UQFeKBDqxaxT"+
  "IQxYRuZluWcPOmBsBCJi5+oCzVBugz8n5P2uxlBwhGC0/cdrapoev+KSCI/hI/RhTPE+ggWqM65laNbNBKz8nG1Nsu0UbPCR+Ma+SxZnBvs/SDv0VizV93dGgLDZOMO0"+
  "Od7py8n4qt5c+o3zJROaQ8bRMuN5MYGjhEO1ZKeXEVdoEKJ02BNC1IoPoX/pM44TAYN9uuDh2LFwFpRytlRI/Vr15hXpqULvcQ5oxFXEkGyUzPvqAfl+8sWZYCwGTVcd"+
  "eQkjYURcpnmGXY9zt9xybuAoMw4uFQkBYCr4YwMwZ1HaeHUnv0H9nmaxJf7X1h3M6H4RdqHSSxFY+EC/WzlFv48AzSIRJrO8EOa+ApEjA+Ai7CAVHovkxWSn+tf8Cpy4"+
  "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"+
  "DAAAAA==";

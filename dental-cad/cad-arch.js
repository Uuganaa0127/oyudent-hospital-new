"use strict";
// Teaching landmarks for the bundled DenCT meshes only. CadImport drops
// unreferenced PLY vertices, so these indices differ from the raw PLY IDs.
// Coordinates below identify the landmarks. Generation uses the full
// precision point in the imported scan, never the rounded check values.
const CadArch=(()=>{
  const arches={
    upper:{axis:"-Z",vertices:29968,faces:61142,
      check:[14984,-10.37775,30.54548,6.05903],
      sites:[[3640,7.33634,-21.42183,4.52142]]},
    lower:{axis:"+Z",vertices:28842,faces:58119,
      check:[14421,11.37979,-13.86415,-3.94301],
      sites:[[6696,-11.68288,-5.43671,2.39005],[5386,-18.39288,13.84864,-.51044]]}
  };
  const cases={
    veneer:{title:"Upper incisor veneer · 21",tooth:21,arch:"upper",options:{face:-1}},
    bridge:{title:"Four-unit bridge · 44–47",tooth:45,arch:"lower",options:{units:4}},
    rpd:{title:"Partial denture · 45–46",tooth:45,arch:"lower",options:{units:2}},
    cast:{title:"Upper arch study cast",tooth:16,arch:"upper",options:{}}
  };

  function create(kind,upper,lower){
    if(!Object.hasOwn(cases,kind))throw Error("Choose a veneer, bridge, partial denture or cast example.");
    const project=typeof module==="undefined"?CadProject:require("./cad-project");
    const {arch,title,tooth,options}=cases[kind],mesh=arch==="upper"?upper:lower;
    const {axis,vertices,faces,sites,check}=arches[arch];
    const matches=([id,...xyz])=>xyz.every((x,j)=>Math.abs(mesh.vertices[id*3+j]-x)<.0001);
    if(mesh?.vertices?.length!==vertices*3||mesh?.triangles?.length!==faces*3||
      !matches(check)||!sites.every(matches))
      throw Error("Load the matching DenCT "+arch+" sample in its native coordinates.");

    // These arches have independent coordinate frames. Use one original
    // scan per study, and let CadProject reverse its axis on STL export.
    const p=project.create(mesh,kind,axis);
    Object.assign(p,{demo:true,sample:"scan",title,tooth,
      notes:"DenCT teaching scan. Site labels and design settings are illustrative."});
    Object.assign(p.options,options);
    if(kind!=="cast")p.sites=sites.map(([id])=>Array.from(p.scan.vertices.subarray(id*3,id*3+3)));
    return project.generate(p);
  }
  return Object.freeze({create});
})();
if(typeof module!=="undefined")module.exports=CadArch;

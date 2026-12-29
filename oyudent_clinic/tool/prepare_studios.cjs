// Build the exact offline editions. Include no project files, photos or clinician preferences.
'use strict';
const fs = require('node:fs'), path=require('node:path'),vm=require('node:vm');
const {createHash} = require('node:crypto');
const assert=require('node:assert/strict');
const cad = require('../../dental-cad/cad-build.cjs');
const here = path.resolve(__dirname,'../assets/studios');
const orthoPath = process.argv[2] || 'C:/workspace/Oyudent-Ortho-060/outputs/Oyudent-Ortho-0.6.0.html';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const input = fs.readFileSync(orthoPath);
assert.equal(digest(input),'a89d388213b54043e67fcdbA64d0354570976fc61a1eb2f3844ea677c10dabf7'.toLowerCase(),
  'Expected the verified standalone Oyudent Ortho 0.6.0 release');
function replaceOne(text,from,to) {
  assert.equal(text.split(from).length,2, 'Review integration point: '+from);
  return text.replace(from,()=>to);
}
const bridge = fs.readFileSync(path.resolve(__dirname,'studio_bridge.js'),'utf8');
new vm.Script(bridge);
function emit(name,html) {
  // A separate private origin is used for linked cases on desktop. Only the
  // desktop host enables same-origin fetch for the one-shot binary resources.
  html=replaceOne(html,'</head>','<script>\n'+bridge+'\n</script>\n</head>');
  fs.mkdirSync(here,{recursive:true});
  const data=Buffer.from(html);
  fs.writeFileSync(path.join(here,name+'.html'),data);
  console.log(name,data.length,digest(data));
}
const ortho=replaceOne(input.toString('utf8'),'if(CaseDesk.hasSample())busy(',
  "if(window.hospitalCase){window.hospitalCase.then(async files=>{"+
  "const study=files.filter(f=>f.kind==='cbct');if(study.length){await readVolume(study);if(!vol||demo)return;}"+
  "for(const file of files)if(file.kind!=='cbct')addArch(await file.arrayBuffer(),file.kind,false);"+
  "if(!study.length)go('Ortho');"+
  "}).catch(showError);return;}if(CaseDesk.hasSample())busy(");
// The local optional teaching case is never committed to the public repository.
const publicOrtho = ortho.split('\n').filter(line =>
  !line.startsWith('globalThis.DenCTExample=') && !line.startsWith('globalThis.DenCTDetail=')).join('\n');
emit('ortho',publicOrtho);
const splint=replaceOne(cad.bundle(path.resolve(__dirname,'../../dental-cad'),{includeTeachingData:false}),
  '}else if(!p)demo("upper");else{draw();view.update()}',
  '}else if(!p&&window.hospitalCase){'+
  'task("Opening hospital scans",async()=>{const files=await window.hospitalCase;'+
  'const meshes=await Promise.all(files.map(async f=>CadImport.read(await f.arrayBuffer(),f.name).mesh));'+
  'const arch=files[0].kind,other=meshes[1]||null;'+
  'use(S.create(meshes[0],{arch,axis:arch==="upper"?"-Z":"+Z",title:"Hospital splint",other}),false);'+
  'layers.opposing=other?45:0;draw();note("Inspect the arches and insertion direction before auto design.");'+
  '});}else if(!p)demo("upper");else{draw();view.update()}');
emit('splint',splint);

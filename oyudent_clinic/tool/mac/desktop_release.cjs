'use strict';
// Reproduce the universal build from the exact earlier desktop shell. Never
// collect arbitrary files from the web root or a user's data directory.
const {parseArgs}=require('node:util');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {update}=require('./update_rim.cjs');
const web=path.resolve(__dirname,'../../web');
const files=[
 'hub/app.js','hub/model.js','hub/start.js','hub/studies.js','hub/studios.js','hub/qr.js',
 'hub/style.css','hub/ops.js','hub/ops.css','hub/passports.js','hub/passports.css',
 'hub/directory.js','hub/directory.css','hub/launcher.js','hub/launcher.css',
 'jaw/index.html','jaw/rim.html','jaw/rim.css','jaw/rim.js','jaw/rim-geometry.js',
 'jaw/rim-landmarks-worker.js','jaw/rim-launch.js','jaw/rim-profile.png','jaw/rim-front.png',
 'jaw/precision.html','jaw/precision.css','jaw/precision.js','jaw/precision-core.js'
];
function stage(overlay){
 const page=fs.readFileSync(path.join(web,'index.html'),'utf8');
 if(!page.includes('$FLUTTER_BASE_HREF')||!page.includes('hub/start.js'))throw Error('Unexpected entry point');
 fs.writeFileSync(path.join(overlay,'index.html'),page.replace('$FLUTTER_BASE_HREF','/'));
 for(const name of files){
  const source=path.join(web,name),dest=path.join(overlay,name);
  if(!fs.lstatSync(source).isFile())throw Error('Expected regular file '+name);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.copyFileSync(source,dest);
 }
}
if(require.main===module){
 const {values}=parseArgs({options:{base:{type:'string'},out:{type:'string'},verify:{type:'boolean'}}});
 const overlay=fs.mkdtempSync(path.join(os.tmpdir(),'oyudent-release-'));
 try{stage(overlay);console.log(JSON.stringify(update({...values,overlay}),null,2))}
 finally{fs.rmSync(overlay,{recursive:true,force:true})}
}
module.exports={stage,files};

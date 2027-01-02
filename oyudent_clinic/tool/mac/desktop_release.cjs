'use strict';
// Reproduce the universal build from the exact earlier desktop shell. Never
// collect arbitrary files from the web root or a user's data directory.
const {parseArgs}=require('node:util');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const web=path.resolve(__dirname,'../../web');
const files=[
 'hub/app.js','hub/model.js','hub/start.js','hub/version.js','hub/studies.js','hub/studios.js','hub/qr.js',
 'hub/style.css','hub/ops.js','hub/ops.css','hub/passports.js','hub/passports.css',
 'hub/directory.js','hub/directory.css','hub/launcher.js','hub/launcher.css',
 'hub/handover.js','hub/handover.css','hub/frontdesk.js','hub/frontdesk.css','hub/reporting.js','hub/reporting.css',
 'hub/desk-shift.js','hub/desk-shift.css',
 'hub/reception.js','hub/reception.css','hub/desk-flow.js','hub/desk-flow.css','hub/desk-payments.js','hub/desk-payments.css','hub/desk-public.js','hub/desk-public.css',
 'hub/renderer.js','hub/scene.js','hub/chairs.js','hub/chairs.css','hub/clinic.png',
 'hub/equipment.js','hub/equipment.css','hub/lab-qr.js','hub/care.js','hub/care.css',
 'hub/supply.js','hub/supply.css','hub/hospital.css','hub/receipt-qr.js',
 'hub/finance.js','hub/finance.css','hub/finance-reports.js','hub/finance-reports.css',
 'hub/taxes.js','hub/taxes.css','hub/doctors.js','hub/doctors.css','hub/hr.js','hub/hr.css',
 'hub/floors.js','hub/floors.css','hub/layout-editor.js','hub/layout-editor.css','hub/intake.js','hub/intake.css',
 'jaw/index.html','jaw/rim.html','jaw/rim.css','jaw/rim.js','jaw/rim-geometry.js',
 'jaw/rim-landmarks-worker.js','jaw/rim-launch.js','jaw/rim-profile.png','jaw/rim-front.png',
 'jaw/precision.html','jaw/precision.css','jaw/precision.js','jaw/precision-core.js'
];
function stage(overlay){
 const cad=path.join(overlay,'assets/assets/studios/splint.html');
 fs.mkdirSync(path.dirname(cad),{recursive:true});
 fs.copyFileSync(path.resolve(web,'../assets/studios/splint.html'),cad);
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
 const {update}=require('./update_rim.cjs');
 const {values}=parseArgs({options:{base:{type:'string'},out:{type:'string'},verify:{type:'boolean'}}});
 const overlay=fs.mkdtempSync(path.join(os.tmpdir(),'oyudent-release-'));
 try{stage(overlay);console.log(JSON.stringify(update({...values,overlay}),null,2))}
 finally{fs.rmSync(overlay,{recursive:true,force:true})}
}
module.exports={stage,files};

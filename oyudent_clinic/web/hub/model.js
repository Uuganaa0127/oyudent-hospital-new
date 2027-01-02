/* Patient 360 shares Clinic v4 with Flutter. Only the demo uses browser storage. */
((root) => {
'use strict';
const key='oyudent.clinic.demo.v1';
const digits=n=>String(n).padStart(2,'0');
const day=d=>[d.getFullYear(),digits(d.getMonth()+1),digits(d.getDate())].join('-');
const clock=d=>digits(d.getHours())+':'+digits(d.getMinutes());
const chart=id=>'PT-'+String(id).padStart(4,'0');
const privateFields={birthDate:null,gender:'',address:'',emergency:'',allergies:'',medicalNotes:''};
const patient=(id,name,phone)=>({id,name,phone,...privateFields});
const visit=(id,patient,dentist,service,start,minutes)=>({id,patient,dentist,service,start,minutes,stage:'booked',checkedInAt:null,startedAt:null,endedAt:null,examined:[]});
function seed(demo,now=new Date()){
 const doctors=['Dr. Anu','Dr. Temuulen','Dr. Enkhjin'].map((name,i)=>({name,id:name,specialty:'General dentistry',room:'Chair '+(i+1),phone:'',email:''}));
 const catalog=['Consultation','Cleaning','Restoration','Crown fitting','Follow-up'].map((name,i)=>({id:i+1,name,category:['General','Preventive','Restorative','Prosthodontics','General'][i],minutes:[30,45,45,60,15][i],price:[30000,80000,120000,200000,0][i]}));
 const c={version:4,doctors,catalog,visits:[],patients:[],entries:[],tables:{}};
 if(demo){
  c.patients=['Ariunaa Bold','Bilguun Enkh','Nomin Ganbaatar','Tenuun Bat','Anujin Dorj','Saruul Erdene'].map((n,i)=>patient(i+1,n,'0000 000'+(i+1)));
  c.visits=['09:00','09:45','10:30','11:30','13:30','15:00'].map((t,i)=>visit(i+1,i+1,doctors[i%3].id,catalog[i%5].name,day(now)+'T'+t+':00.000',[30,45,30,60,45,30][i]));
  c.visits[0].stage='finished'; c.visits[1].stage='arrived'; c.visits[1].checkedInAt=c.visits[1].start;
  Object.assign(c.tables,root.OyudentOps?.examples(c,now)||{});
 }
 return c;
}
function decode(raw){
 let data=JSON.parse(raw);if(typeof data==='string')data=JSON.parse(data);
 if(data?.version!==4||!data.tables||!['patients','visits','doctors','catalog','entries'].every(k=>Array.isArray(data[k])))throw Error('Open the previous workspace in Flutter. The original data has been preserved.');
 return data;
}
const encode=c=>JSON.stringify(JSON.stringify(c));
const grouping=key=>['entries','patients','visits','doctors','catalog'].includes(key);
const table=(c,k)=>(grouping(k)?c:c.tables)[k]||[];
const next=rows=>rows.reduce((n,r)=>Math.max(n,r.id+1),1);
function matches(p,s){
 const k=s.trim().toLowerCase();
 return !k||[p.name,chart(p.id),p.phone].some(x=>x.toLowerCase().includes(k))||(/^[+()\s0-9-]+$/.test(k)&&k.replace(/\D/g,'')&&p.phone.replace(/\D/g,'').includes(k.replace(/\D/g,'')));
}
function sameRoom(c,a,b){
 const room=id=>c.doctors.find(d=>d.id===id)?.room?.trim().toLowerCase();
 return !!room(a)&&room(a)===room(b);
}
function collision(v,rows,c){
 const start=Date.parse(v.start);
 return rows.some(r=>v.id!==r.id&&r.stage!=='cancelled'&&(v.patient===r.patient||v.dentist===r.dentist||(c&&sameRoom(c,v.dentist,r.dentist)))&&start<Date.parse(r.start)+r.minutes*60000&&Date.parse(r.start)<start+v.minutes*60000);
}
const permissions={
 admin:'patients visits entries history files plans employees staffing attendance leaveRequests lab stock usage invoices payments tailan annualResources doctors',
 doctor:'patients visits entries history files plans lab',reception:'patients visits',stock:'stock usage',lab:'lab',billing:'payments invoices'
};
function apply(c,changes,role,doctorId){
 const result={...c,tables:{...c.tables}};
 for(const [k,input] of Object.entries(changes)){
  if(!permissions[role]?.split(' ').includes(k)||(role==='doctor'&&!doctorId))throw Error('Access denied.');
  const previous=table(c,k), rows=previous.slice();
  if(k==='doctors'){
   // Roster IDs are strings. Only update the existing profile's specialty.
   const row=input?.[0];
   if(!Array.isArray(input)||input.length!==1||typeof row?.id!=='string'||!row.id.trim()||
      !Object.hasOwn(row,'id')||!Object.hasOwn(row,'specialty')||Object.keys(row).length!==2)
    throw Error('Choose one doctor and change only the specialty.');
   const i=rows.findIndex(d=>d.id===row.id);
   if(i<0)throw Error('Choose a doctor in this branch.');
   if(typeof row.specialty!=='string'||row.specialty.length>120||/[\p{C}\p{Zl}\p{Zp}]/u.test(row.specialty))
    throw Error('Use up to 120 printable characters for the specialty.');
   rows[i]={...rows[i],specialty:row.specialty.trim()};
   result.doctors=rows;
   continue;
  }
  const ids=new Set();
  for(const row of input){
   if(!Number.isSafeInteger(row.id)||row.id<1||ids.has(row.id))throw Error('Invalid record identifier.');
   ids.add(row.id);
   const i=rows.findIndex(r=>r.id===row.id);
   if(i>=0&&['entries','files','history','payments','usage','invoices','tailan','annualResources'].includes(k))throw Error('Record is locked.');
   if(k==='lab'){
    if(role==='doctor'&&(row.dentist!==doctorId||i>=0&&previous[i].dentist!==doctorId))throw Error('Choose your own lab order.');
    if(role==='lab'&&row.stage==='Fitted')throw Error('Only the clinical team can record fitting.');
   }
   if(k==='visits'){
    if(role==='doctor'&&(i<0||row.dentist!==doctorId))throw Error('Choose your own checked-in appointment.');
    if((i<0||previous[i].missed&&row.stage==='booked')&&collision(row,rows,c))throw Error('This doctor, chair or patient already has an appointment at that time.');
    if(row.stage==='arrived'&&row.startedAt&&rows.some(r=>r.id!==row.id&&r.stage==='arrived'&&r.startedAt&&(r.dentist===row.dentist||r.patient===row.patient)))throw Error('Finish the current treatment first.');
   }
   if(i<0)rows.push(row);else rows[i]=row;
  }
  (grouping(k)?result:result.tables)[k]=rows;
 }
 return result;
}
function link(endpoint){
 let session=null,branch=1;
 async function api(path,method='GET',data){
  const headers={};
  if(session){headers.Authorization='Bearer '+session.token;headers['X-Oyudent-Branch']=String(branch)}
  const raw=path==='blob';
  if(method==='POST')headers['Content-Type']=raw?'application/octet-stream':'application/json';
  // A failure to receive the response does not imply that a write failed.
  // Stop waiting on a disconnected workstation, never replay generic saves.
  const deadline=path.startsWith('blob')?120000:path.startsWith('briefing')?60000:20000;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),deadline);
  try{
   const res=await fetch(endpoint+'/api/'+path,{method,headers,
    body:method==='POST'?(raw?data:JSON.stringify(data||{})):undefined,
    cache:'no-store',redirect:'error',credentials:'omit',signal:controller.signal});
   if(!res.ok){
    const error=await res.json().catch(()=>({}));
    throw Object.assign(Error(error.error||'Server error '+res.status),{status:res.status});
   }
   if(method==='GET'&&path.startsWith('blob/'))return new Uint8Array(await res.arrayBuffer());
   return await res.json();
  }catch(e){
   if(controller.signal.aborted)throw Error('The clinic server timed out. Check your connection.');
   throw e;
  }finally{clearTimeout(timer)}
 }
 return {api,login:async (setup,user,password)=>{
  session=await api(setup?'setup':'login','POST',{user,password,...(setup?{clinic:seed(false)}:{})});branch=session.branch;
  return {role:session.role,branch,user:session.user};
 },logout:async()=>{try{if(session)await api('logout','POST')}finally{session=null}},use:id=>{branch=id}};
}
const model={day,clock,chart,seed,decode,encode,patient,visit,key,table,next,matches,collision,apply,link};
if(typeof module!=='undefined')module.exports=model;else root.OyudentClinic=model;
})(globalThis);

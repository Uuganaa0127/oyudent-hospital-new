'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../web/hub/model.js');
const C=require('../web/hub/chairs.js');
const ctx=()=>{const now=new Date(2028,1,28,10);return {clinic:M.seed(true,now),role:'reception',now,T:s=>s,E:s=>String(s).replaceAll('<','&lt;')}};
test('Appointment book protects shared rooms, patient and doctor across the entire interval',()=>{
 const {clinic}=ctx(),[a,b,d]=clinic.doctors;
 b.room='   CHAIR 1 ';
 const probe=(time,minutes=30)=>M.visit(99,8,b.id,'Cleaning','2028-02-28T'+time,minutes);
 assert.ok(C.conflict(clinic,probe('09:15')));
 assert.ok(!C.conflict(clinic,probe('09:30',15)));
 assert.ok(C.conflict(clinic,probe('09:30',30)));
 assert.ok(C.conflict(clinic,{...probe('10:30'),patient:3}));
 clinic.visits[0].stage='cancelled';
 assert.ok(!C.conflict(clinic,probe('09:00')));
 a.room=b.room='';
 assert.ok(!C.conflict(clinic,probe('11:30')));
 assert.ok(C.conflict(clinic,{...probe('10:30'),dentist:d.id}));
 clinic.visits.push(M.visit(90,8,b.id,'Long','2028-02-27T23:45',60));
 assert.ok(C.conflict(clinic,probe('00:15')));
});
test('Only actual chairs and authorized providers are shown, with dedicated fallback for unnamed rooms',()=>{
 const c=ctx();
 assert.equal(C.chairs(c).length,3);
 c.clinic.doctors[1].room=' chair 1 ';
 assert.equal(C.chairs(c).length,2);
 c.clinic.doctors[0].room=c.clinic.doctors[1].room='';
 assert.equal(C.chairs(c).length,3);
 for(const role of ['billing','stock','lab','patient','doctor'])assert.deepEqual(C.chairs({...c,role}),[]);
 const doc={...c,role:'doctor',doctorId:c.clinic.doctors[1].id};
 assert.equal(C.chairs(doc).length,1);
 assert.ok(C.ask('How busy today?',doc).text.includes('2 appointments'));
 assert.ok(C.ask('Earliest tomorrow',doc).options.every(v=>v.doctorId===doc.doctorId));
});
test('Secretary reads real visits, matches arbitrary catalog and doctor labels and honors fixed constraints',()=>{
 const c=ctx(), [a,b]=c.clinic.doctors;
 assert.equal(C.ask('Chair 1 today at 9',c).options.length,0);
 assert.equal(C.ask('Chair 1 after 9 today',c).options[0].start,'2028-02-28T09:30');
 assert.equal(C.ask('Tomorrow after 2pm',c).options[0].start,'2028-02-29T14:15');
 assert.equal(C.ask('Friday at 10am',c).options[0].start,'2028-03-03T10:00');
 assert.equal(C.ask('earliest tomorrow',c,{duration:90}).options[0].duration,90);
 assert.equal(C.ask('cleaning today at 9:15 with Dr. Temuulen',c).options.length,0);
 assert.equal(C.ask('Dr. Anu in Chair 2',c).options.length,0);
 assert.equal(C.ask('today at 9:30 with Dr Anu',c).options[0].doctorId,a.id);
 assert.equal(C.ask('Chair 1 today at 09:00',c).options.length,0);
 assert.match(C.ask('How busy today?',c).text,/6 appointments/);
 assert.equal(C.ask('Move appointment',c).options.length,0);
 for(const s of ['Unknown treatment today','Dr. Bob','Chair 8','tomorrow 27:90','2027-02-29'])assert.deepEqual(C.ask(s,c).options,[],s);
 a.name='Dr. Aster';a.room='Olive';c.clinic.catalog[2].name='Orthodontic review';
 assert.deepEqual(C.ask('Orthodontic review with Dr Aster in Olive tomorrow at 11am',c).options,[
  {day:'2028-02-29',start:'2028-02-29T11:00',chair:'Olive',doctorId:a.id,serviceId:3,duration:45}]);
 assert.equal(C.ask('with Dr. Anu tomorrow',c).options.length,0);
 assert.equal(c.clinic.visits.length,6);
});
test('Mongolian questions and empty schedules',()=>{
 const c=ctx();c.T=(_,mn)=>mn;c.clinic.doctors[0].name='Цэцэг эмч';
 assert.equal(C.ask('Маргааш 10:00 цагт Цэцэг эмчид шүд цэвэрлэх',c).options[0].duration,45);
 assert.equal(C.ask('Маргааш 14 цагаас хойш',c).options[0].start,'2028-02-29T14:15');
 assert.match(C.ask('Өнөөдрийн ачаалал',c).text,/6 захиалга/);
 c.clinic.doctors=[];const view={}; C.render(view,c);
 assert.ok(view.innerHTML);assert.deepEqual(C.ask('Маргааш',c).options,[]);
});
test('Browser event flow paginates more than four chairs and passes an untouched proposal for review',()=>{
 const c=ctx(); c.clinic.visits=[];
 for(let i=4;i<=7;i++)c.clinic.doctors.push({id:'d'+i,name:'Doctor '+i,room:'Chair '+i});
 let proposed,selectedDay; c.onChairDay=day=>{selectedDay=day};
 const fields=new Map(),pins=Array.from({length:4},()=>({dataset:{},setAttribute(){}}));
 const field=id=>{if(!fields.has(id))fields.set(id,{querySelectorAll:()=>pins,focus(){this.focused=true}});return fields.get(id)};
 const view={querySelector:field},state={openSecretary:true};
 C.render(view,c,state,v=>{proposed=v});
 const hit=cm=>view.onclick({target:{closest:()=>({dataset:{cm}})}});
 assert.equal(field('#cm-message').focused,true);
 assert.equal(state.openSecretary,false);
 hit('next');assert.equal(state.doctorId,'d5');
 hit('room-6');hit('time-600');hit('book');
 assert.equal(proposed.chair,'Chair 7');assert.equal(proposed.start,'2028-02-28T10:00');
 hit('ex-0');hit('choose-0');
 assert.equal(proposed.day,'2028-02-29');assert.equal(selectedDay,proposed.day);
 assert.deepEqual(c.clinic.visits,[]);
 C.dispose();
});
test('Dynamic scene draws one through four real stations and disposes observers without a page reload',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 let observers=0,drawn=0,restored=0;
 const browser={window:{devicePixelRatio:1},matchMedia:()=>({matches:true}),cancelAnimationFrame(){},
  ResizeObserver:class{observe(){observers++}disconnect(){observers--}}};
 vm.createContext(browser);
 for(const name of ['renderer','scene'])vm.runInContext(fs.readFileSync(require.resolve('../web/hub/'+name+'.js'),'utf8'),browser);
 const draw={createImageData:(w,h)=>({data:new Uint8ClampedArray(4*w*h)}),putImageData:image=>{
  assert.ok(image.data.some(n=>n>0));drawn++;
 }};
 for(const count of [1,2,3,4]){
  const events={},canvas={getContext:key=>key==='2d'?draw:null,isConnected:true,
   addEventListener:(key,fn)=>{events[key]=fn},getBoundingClientRect:()=>({width:240,height:175})};
  const pins=Array.from({length:count},()=>({style:{}}));
  const controller=browser.ChairScene.mount(canvas,pins,id=>{assert.equal(id,null);restored++});
  assert.equal(observers,1);
  assert.ok(pins.every(p=>parseFloat(p.style.left)>0&&parseFloat(p.style.left)<100));
  events.webglcontextrestored();
  controller.dispose();controller.dispose();
  events.webglcontextrestored();
  assert.equal(observers,0);
 }
 assert.equal(restored,4);assert.equal(drawn,4);
});

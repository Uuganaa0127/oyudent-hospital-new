'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../web/hub/care.js'),'utf8');

function sample(){
 const devices=['mill','printer','furnace'].map(id=>({
  id,name:'Unit '+id,status:'idle',mode:id==='printer'?'file':'simulation',cycles:200,faults:0,plans:[],issues:[],history:[]
 }));
 const plan={id:1,title:'Weekly check',days:7,cycles:100,baseDate:'2026-12-25',baseCycles:100,
  nextDate:'2027-01-01',remainingCycles:0,due:'due',note:'Check <cover>'};
 devices[0].plans=[plan,{...plan,id:2,title:'Past due',remainingCycles:-2,due:'overdue'}];
 devices[1].plans=[{...plan,id:3,title:'Cycle only',days:0,nextDate:'',remainingCycles:5,due:'soon'}];
 devices[1].issues=[{id:4,title:'Noise',priority:'urgent',note:'<unsafe>',actor:'<staff>',at:'2027-01-01T12:00:00Z',status:'open'}];
 devices[1].history=Array.from({length:7},(_,id)=>({id,action:'service',title:'Task '+id,at:'2027-01-01T12:00:00Z',actor:'<actor>',cycles:id,note:'<note>'}));
 return {version:5,today:'2027-01-01',manage:true,devices};
}

// Host modal and clinic transport are isolated. Exercise the real controller.
function harness(role='admin',equipmentFocus,mn=false){
 const state=sample(),calls=[],notices=[],errors=[],listeners=new Map(),timers=new Set(),window={};
 let page,dialog,machine,nextGet,failure;
 const board={innerHTML:''},alert={};
 const document={activeElement:null,hidden:false,
  addEventListener:(key,cb)=>listeners.set(key,cb),removeEventListener:key=>listeners.delete(key),
  createElement:()=>({
   querySelector:selector=>selector==='#ec-board'?board:selector==='#ec-alert'?alert:null,
   setAttribute(){},removeAttribute(){},contains:()=>false,remove(){this.isConnected=false}
  })};
 vm.runInNewContext(source,{window,document,setInterval:cb=>{timers.add(cb);return cb},clearInterval:cb=>timers.delete(cb)});
 const ctx={role,equipmentFocus,mn,T:(en,mo)=>mn?mo:en,E:v=>String(v??'').replaceAll('<','&lt;').replaceAll('"','&quot;'),
  error:e=>errors.push(e),notice:s=>notices.push(s),openMachine:id=>machine=id,
  careRequest:async body=>{
   calls.push(body?{...body}:null);
   if(body&&failure){const err=failure;failure=null;throw err}
   if(!body&&nextGet){const promise=nextGet;nextGet=null;return promise}
   return structuredClone(state);
  },
  modal:(title,content,ok,submit)=>{
   const events={};
   dialog={title,content,ok,submit,addEventListener:(k,f)=>events[k]=f,close(){events.close();dialog=null}};
   return dialog;
  }};
 const api=window.OyudentCare;
 const mount=()=>api.mount(ctx,{replaceChildren:n=>page=n});
 const click=(ec,key='')=>page.onclick({target:{closest:()=>({dataset:{ec,key:String(key)}})}});
 return {mount,unmount:api.unmount,click,calls,state,notices,errors,alert,document,
  get html(){return board.innerHTML},get dialog(){return dialog},get machine(){return machine},
  submit:async f=>{const d=dialog;await d.submit(f);d.close()},
  pending:p=>nextGet=p,fail:status=>failure=Object.assign(new Error('Failed'),{status}),
  counts:()=>[timers.size,listeners.size],poll:()=>[...timers][0]()};
}

test('Prioritize urgent issues, show cycle-only progress, switch machines and link to monitor',async()=>{
 const h=harness();
 await h.mount();
 assert.match(h.html,/data-key="printer" aria-pressed="true"/);
 assert.match(h.html,/width:95%/);
 assert.match(h.html,/5 cycles left/);
 assert.doesNotMatch(h.html,/<(unsafe|staff|note|actor)>/);
 assert.match(h.html,/&lt;unsafe>/);
 assert.doesNotMatch(h.html,/Task 0/);
 h.click('more');
 assert.match(h.html,/Task 0/);
 h.click('select','mill');
 assert.ok(h.html.indexOf('Past due')<h.html.indexOf('Weekly check'));
 assert.match(h.html,/2 cycles over/);
 assert.doesNotMatch(h.html,/width:102%/);
 h.click('monitor');
 assert.equal(h.machine,'mill');
 h.click('select','furnace');
 assert.match(h.html,/Add a plan/);
 h.unmount();
});

test('Lab can add, edit, record and archive plans with the mode and version originally reviewed',async()=>{
 const h=harness('lab','mill');
 await h.mount();
 h.click('plan');
 const fields={title:'  Check  ',days:'',cycles:'',baseDate:'2026-12-31',note:' '};
 await assert.rejects(h.submit(fields),/positive interval/);
 assert.deepEqual(h.calls,[null]);
 await h.submit({...fields,cycles:'250'});
 assert.deepEqual(h.calls.at(-1),{action:'plan',device:'mill',mode:'simulation',version:5,title:'Check',days:0,
  cycles:250,baseDate:'2026-12-31',note:''});
 h.click('edit',1);
 assert.match(h.dialog.content,/Weekly check/);
 assert.doesNotMatch(h.dialog.content,/<cover>/);
 await h.submit({...fields,days:'12'});
 assert.equal(h.calls.at(-1).id,1);
 assert.equal(h.calls.at(-1).days,12);
 h.click('service',2);
 await assert.rejects(h.submit({note:'   '}),/work performed/);
 await h.submit({note:' Cleaned '});
 assert.deepEqual(h.calls.at(-1),{action:'service',device:'mill',mode:'simulation',version:5,id:2,note:'Cleaned'});
 h.click('archive',1);
 assert.match(h.dialog.content,/Past records/);
 await h.submit({});
 assert.deepEqual(h.calls.at(-1),{action:'archive',device:'mill',mode:'simulation',version:5,id:1});
 h.unmount();
});

test('Only admin and lab mount Equipment Care or start requests and timers',async()=>{
 for(const role of ['doctor','reception','stock','billing','patient','unknown']){
  const h=harness(role,'mill');
  await h.mount();
  assert.equal(h.html,'');
  assert.deepEqual(h.calls,[]);
  assert.deepEqual(h.counts(),[0,0]);
 }
});
test('Lab can report issues. Management actions also require server permission.',async()=>{
 const h=harness('lab');
 h.state.manage=false;
 await h.mount();
 for(const action of ['edit','plan','service','resolve','archive']){
  assert.ok(!h.html.includes('data-ec="'+action+'"'));
  h.click(action,4);assert.equal(h.dialog,undefined);
 }
 h.click('report');
 await assert.rejects(h.submit({title:' NOISE ',priority:'normal',note:''}),/active record/);
 await h.submit({title:' Belt ',priority:'urgent',note:'Whistling'});
 assert.deepEqual(h.calls.at(-1),{action:'report',device:'printer',mode:'file',version:5,title:'Belt',priority:'urgent',note:'Whistling'});
 h.unmount();
 const a=harness('admin');
 a.state.manage=false;
 await a.mount();
 assert.doesNotMatch(a.html,/data-ec="resolve"/);
 a.unmount();
});

test('Resolution needs notes and a conflict refreshes changed equipment without replaying the write',async()=>{
 const h=harness();
 await h.mount();
 h.click('resolve',4);
 await assert.rejects(h.submit({note:''}),/work performed/);
 h.state.version=6;h.state.devices[1].name='Updated printer';
 h.fail(409);
 await h.submit({note:'Repaired'});
 assert.deepEqual(h.calls,[null,{action:'resolve',id:4,mode:'file',device:'printer',version:5,note:'Repaired'},null]);
 assert.match(h.html,/Updated printer/);
 assert.match(h.notices.at(-1),/changed/);
 h.unmount();
});

test('An older poll cannot overwrite a write. Hidden tabs and detached workspaces do not poll.',async()=>{
 const h=harness('admin','furnace',true);
 await h.mount();
 assert.match(h.html,/Хуваарь нэмэх/);
 assert.deepEqual(h.counts(),[1,1]);
 h.document.hidden=true;
 await h.poll();
 assert.equal(h.calls.length,1);
 h.document.hidden=false;
 let release;
 h.pending(new Promise(resolve=>release=resolve));
 const old=h.poll();
 h.click('plan');
 await h.poll();
 assert.equal(h.calls.length,2);
 h.state.devices[2].name='Current furnace';
 await h.submit({title:'Plan',days:'10',cycles:'',baseDate:h.state.today,note:''});
 release(sample());await old;
 assert.match(h.html,/Current furnace/);
 h.click('report');
 const previous=h.dialog;
 h.unmount();
 assert.deepEqual(h.counts(),[0,0]);
 await previous.submit({title:'Late',note:'',priority:'normal'});
 assert.equal(h.calls.length,3);
});

test('Permission failures stop the view and delegate to the hospital session',async()=>{
 const h=harness();
 await h.mount();
 h.click('report');h.fail(403);
 await h.dialog.submit({title:'Belt',priority:'normal',note:''});
 assert.equal(h.errors[0].status,403);
 assert.deepEqual(h.counts(),[0,0]);
});

test('Manual refresh recovers from a read failure and renders a date-only interval',async()=>{
 const h=harness('admin','mill');
 h.state.devices[0].plans=[{...h.state.devices[0].plans[0],cycles:0,remainingCycles:null,days:14,nextDate:'2027-01-08',due:'soon'}];
 h.pending(Promise.reject(new Error('Offline')));
 await h.mount();
 assert.equal(h.alert.hidden,false);
 await h.click('refresh');
 assert.equal(h.alert.hidden,true);
 assert.match(h.html,/width:50%/);
 assert.match(h.html,/Due 8 Jan 2027/);
 assert.doesNotMatch(h.html,/null cycles|cycles left/);
 h.unmount();
});

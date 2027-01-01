'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const P=require('../web/hub/passports.js'),M=require('../web/hub/model.js');
const {matrix}=require('../web/hub/qr.js');
const id='Y3sOkbs6e2Las7PSxCyp_A';
const row=(n,dentist,stage='Received')=>({id:n,dentist,patient:n,stage,work:'Crown',tooth:12,lab:'Lab A',created:'2026-12-01',due:'2026-12-30',history:[]});
const lab=[row(1,'d1'),row(2,'d1'),row(3,'d2'),row(4,'d1','Cancelled')];
const issued={id,kind:'Crown',labId:1,produced:'2026-12-02',brand:'Zirconia',lot:'Private lot',issuedBy:'Tech',issuedAt:'2026-12-03',terms:'Example',care:'Demo',contact:'test@example.invalid',claims:[]};
const T=(en,mn)=>en;
const E=value=>String(value??'').replaceAll('<','&lt;').replaceAll('>','&gt;');
test('only authorized roles see passports and assigned cases, pending work comes first',()=>{
 assert(!P.allowed('doctor',null));assert(!P.allowed('reception'));assert(!P.allowed('patient'));
 assert(P.allowed('doctor','d1'));assert(P.allowed('admin'));assert(P.allowed('lab'));
 const ctx={rows:()=>lab,doctorId:'d1',role:'doctor'};
 assert.deepEqual(P.cases(ctx,[issued]).map(x=>x.r.id),[1,2]);
 assert.deepEqual(P.cases({...ctx,role:'lab'},[issued,{labId:3,claims:[{status:'Pending'}]}]).map(x=>x.r.id),[3,1,2]);
});
test('the printable projection has no lot, lab, claim, notes, patient name or tooth',()=>{
 const card=P.card({...issued,patient:'Patient name',tooth:31,claims:[{reason:'Private reason'}],brand:'<x>'},{T,E},false);
 assert.match(card,/&lt;x&gt;/);assert.ok(card.includes(id));
 for(const secret of ['Patient name','Private lot','Tech','<x>','Private reason','FDI','test@example.invalid'])assert(!card.includes(secret));
 const url=P.certificateLink('http://192.168.1.11:8797',id);
 assert.equal(url,'http://192.168.1.11:8797/p/'+id);assert(matrix(url));
 for(const address of ['file:///a','javascript:1','https://test.invalid/example','https://user@clinic'])assert.throws(()=>P.certificateLink(address,id));
 assert.throws(()=>P.certificateLink('https://a',id+'?token=1'));
});
test('lab prescriptions validate permanent tooth lists',()=>{
 assert.deepEqual(P.parseTeeth('11, 12 13'),[11,12,13]);
 for(const invalid of ['99','11 11','19','','3a','0'])assert.equal(P.parseTeeth(invalid),null);
});
const source=fs.readFileSync(path.resolve(__dirname,'../web/hub/passports.js'),'utf8');
test('staff desk actions bind to the selected order and send only the expected fields',async()=>{
 const events={},list={},detail={querySelector:()=>({})},input={},desk={querySelector:s=>({'.rp-list':list,'.rp-detail':detail,input}[s]),querySelectorAll:()=>[]};
 const document={getElementById:()=>desk};
 const view={ownerDocument:document,isConnected:true,querySelector:()=>desk,addEventListener:(k,fn)=>events[k]=fn};
 const context={URL,OyudentClinic:M,oyudentQR:()=>true,window:{matchMedia:()=>({matches:false})}};
 vm.runInNewContext(source,context);
 const writes=[];let submit;let active={...issued};
 const ctx={role:'admin',T,E,clinic:{patients:[{id:1,name:'Test patient'}],doctors:[]},remote:true,rows:()=>lab,
  modal:(_a,_b,_c,fn)=>{submit=fn;return {classList:{add(){}}}},
  notice:()=>{},error:err=>{throw err},api:async(action,method,body)=>{
   if(!method)return {passports:[active],baseUrl:'https://example.org'};
   writes.push([action,JSON.parse(JSON.stringify(body))]);return {id};
  }};
 const open=(s={})=>context.OyudentPassports.render(view,ctx,s,async()=>{});
 const click=rp=>events.click({target:{closest:()=>({dataset:{rp}})}});
 await open({labId:2});await click('issue');await submit({kind:'Crown',brand:'Demo'});
 assert.deepEqual(writes.pop(),['passports',{labId:2,kind:'Crown',brand:'Demo'}]);
 await open({labId:1});await click('claim');await submit({reason:'Test'});
 assert.deepEqual(writes.pop(),['passports/claim',{id,reason:'Test'}]);
 active={...issued,claims:[{id:3,status:'Pending',submittedBy:'Dentist',submittedAt:'2026-12-04',reason:'Private'}]};
 await open();await click('review');await submit({status:'Approved',decision:'Test'});
 assert.deepEqual(writes.pop(),['passports/review',{id,claimId:3,status:'Approved',decision:'Test'}]);
 ctx.role='doctor';ctx.doctorId='d1';await open();
 assert.doesNotMatch(detail.innerHTML,/data-rp="review"/);assert.doesNotMatch(view.innerHTML,/data-rp="ready"/);
 ctx.role='lab';await open();
 assert.doesNotMatch(detail.innerHTML,/data-rp="claim"/);assert.match(detail.innerHTML,/data-rp="review"/);
});
test('keyboard and button printing expose only one isolated card and discard it afterwards',()=>{
 const listeners={},printed=[];
 const card={querySelector:()=>true,cloneNode:()=>({cardOnly:true})};
 const document={querySelector:()=>card,getElementById:()=>printed[0],createElement:()=>({append:node=>assert.ok(node.cardOnly),remove:()=>printed.pop()}),body:{append:p=>printed.push(p)}};
 vm.runInNewContext(source,{document,addEventListener:(k,v)=>listeners[k]=v});
 listeners.beforeprint();listeners.beforeprint();
 assert.equal(printed.length,1);assert.equal(printed[0].id,'rp-print');
 listeners.afterprint();assert.equal(printed.length,0);
});

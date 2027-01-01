/* Local, non-posting Mongolian tax worksheet. Sources for 1 Jan 2027:
   https://legalinfo.mn/mn/detail?lawId=11227   VAT 11.1, 13.5.10, 13.7
   https://legalinfo.mn/mn/detail?lawId=14410   PIT 21.1.1
   https://legalinfo.mn/mn/detail?lawId=14407   CIT 20.1
   https://legalinfo.mn/mn/detail?lawId=16760148379551   social insurance 18.1, 18.5
   Health rates require manual confirmation. No assumed payroll cap or credit. */
(function(global){
'use strict';
const fmt=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const money=n=>n==null?'—':fmt.format(n)+' ₮';
const monthOK=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const pitBands=[[9504000,0],[120000000,10],[180000000,15],[Infinity,20]];
const citBands=[[6000000000,10],[10000000000,15],[Infinity,25]];
// Use the same clinic-local calendar as the finance journal.
function monthOf(value){
 const s=String(value||'');
 if(!/^\d{4}-\d\d-\d\d(T| |$)/.test(s))return '';
 if(!s.includes('T'))return s.slice(0,7);
 const d=new Date(s);
 return Number.isFinite(d.getTime())?d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'):'';
}
function amount(raw,max=9999999999999){
 const s=String(raw).trim();
 if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s))return null;
 const value=Number(s.replaceAll(',',''));
 return value<=max?value:null;
}
const cents=n=>Math.round(n*100);
function percent(base,rate){
 if(base==null||rate==null)return null;
 return Number((BigInt(cents(base))*BigInt(cents(rate))+5000n)/10000n)/100;
}
function annual(base,kind){
 if(base==null||!['pit','cit'].includes(kind))return null;
 let last=0,total=0;
 for(const [limit,rate] of kind==='pit'?pitBands:citBands){
  total+=cents(percent(Math.min(limit,base)-last,rate));
  if(base<=limit)break;
  last=limit;
 }
 return total/100;
}
function vat(base,mode){
 if(base==null||!['included','excluded','free','unregistered'].includes(mode))return null;
 const tax=mode==='included'?Math.round(cents(base)/11):mode==='excluded'?cents(percent(base,10)):0;
 const gross=cents(base)+(mode==='excluded'?tax:0);
 return {net:(gross-tax)/100,tax:tax/100,gross:gross/100};
}
function insurance(employee,employer,tier,employeeHealthRate,employerHealthRate){
 const social=percent(employee,9.5);
 const company=[10.4,11.3,12.3].includes(tier)?percent(employer,tier):null;
 const health=percent(employee,employeeHealthRate),companyHealth=percent(employer,employerHealthRate);
 const both=(a,b)=>a==null||b==null?null:(cents(a)+cents(b))/100;
 return {social,company,health,companyHealth,employeeTotal:both(social,health),employerTotal:both(company,companyHealth)};
}
function reconcile(data,month){
 if(!monthOK(month))throw RangeError('Invalid reporting month');
 const receipts=data.receipts||[],byId=new Map(receipts.map(row=>[row.invoice,row]));
 const invoices=data.invoices||(data.journal||[]).filter(row=>row.kind==='invoice');
 const paid=new Map();
 for(const p of data.payments||[])paid.set(p.invoice,(paid.get(p.invoice)||0)+p.amount);
 const bucket=()=>({count:0,gross:0,tax:0});
 const rows={issued:bucket(),queued:bucket(),draft:bucket(),check:bucket(),missing:bucket(),open:bucket()};
 const sales={taxable:bucket(),free:bucket(),other:bucket(),all:bucket()};
 const attention=[];
 function add(b,value,tax=0){b.count++;b.gross+=cents(value);b.tax+=cents(tax)}
 for(const r of receipts){
  if(r.status!=='issued'||monthOf(r.updatedAt)!==month)continue;
  const b=r.taxType==='VAT_ABLE'?sales.taxable:r.taxType==='VAT_FREE'?sales.free:sales.other;
  add(b,r.amount,r.totalVAT);add(sales.all,r.amount,r.totalVAT);
 }
 for(const i of invoices){
  if(monthOf(i.date)!==month)continue;
  const r=byId.get(i.id);
  const status=r?.status;
  const key=['issued','queued','draft'].includes(status)?status:
   status&&!['cancelled','canceled'].includes(status)?'check':
   Array.isArray(data.payments)&&(paid.get(i.id)||0)<i.amount?'open':'missing';
  add(rows[key],i.amount,r&&['issued','queued','draft'].includes(key)?r.totalVAT:0);
  if((key==='missing'||key==='check')&&Number.isSafeInteger(i.id))attention.push(i.id);
 }
 for(const item of [...Object.values(sales),...Object.values(rows)]){item.gross/=100;item.tax/=100}
 return {sales,rows,attention};
}
function render(host,data,t){
 const root=document.createElement('section');
 root.className='tx-sheet';
 const label=t('Estimates only. Entries clear when you leave. No filing or ledger entry is created.',
  'Зөвхөн тооцоолол. Гарахад оруулсан дүн арилна. Тайлан илгээхгүй, журналд бичихгүй.');
 const input=(key,text,rate=false)=>'<label>'+text+'<input type="text" inputmode="decimal" autocomplete="off" maxlength="22" data-tx="'+key+'" placeholder="'+(rate?'%':'₮')+'"></label>';
 const pick=(key,text,opts)=>'<label>'+text+'<select data-tx="'+key+'">'+opts.map(([value,caption])=>'<option value="'+value+'">'+caption+'</option>').join('')+'</select></label>';
 const result=(id,caption)=>'<div class="tx-pair"><span>'+caption+'</span><output data-out="'+id+'">—</output></div>';
 const tool=(name,inputs,results,note,open=false)=>'<details class="tx-panel" '+(open?'open':'')+'><summary>'+name+'</summary><div class="tx-fields">'+inputs+'</div><div class="tx-output" aria-live="polite">'+results+'</div><small>'+note+'</small></details>';
 const vatLabel=t('VAT','НӨАТ');
 const header=t('Monthly VAT check','Сарын НӨАТ-ын тулгалт');
 const month=monthOf(data.today);
 const hints=[
  t('Use the branch’s approved classifications. VAT Act 13.5.10 covers healthcare services. Under 13.7, that exemption excludes making or selling medicines and medical equipment.',
    'Салбарын баталгаажуулсан ангиллыг хэрэглэнэ. НӨАТ-ын тухай хуулийн 13.5.10-д эрүүл мэндийн үйлчилгээг чөлөөлнө. 13.7-д зааснаар эм, эмнэлгийн хэрэгслийн үйлдвэрлэл, борлуулалт уг заалтад хамаарахгүй.'),
  t('2027 standard rates before credits. PIT 21.1.1 applies 0%, 10%, 15% and 20% across bands at ₮9,504,000, ₮120M and ₮180M. CIT 20.1 applies 10%, 15% and 25% at ₮6B and ₮10B. Special regimes excluded.',
    '2027 оны ердийн шатлал, хөнгөлөлтийн өмнө. ХХОАТ 21.1.1-д 9,504,000, 120 сая, 180 сая ₮-ийн заагаар 0%, 10%, 15%, 20%. ААНОАТ 20.1-д 6 болон 10 тэрбум ₮-ийн заагаар 10%, 15%, 25%. Тусгай горим ороогүй.'),
  t('General Social Insurance Law 18.1 and 18.5. Use monthly bases after limits, the assigned employer rate and confirmed health rates. Leave health blank to show social insurance alone.',
    'Нийгмийн даатгалын ерөнхий хуулийн 18.1, 18.5. Сарын хязгаар тооцсон суурь, байгууллагад тогтоосон хувь, баталгаатай ЭМД-ын хувийг оруулна. ЭМД-ыг хоосон үлдээвэл зөвхөн НДШ харагдана.')
 ];
 root.innerHTML='<header class="tx-head"><div><h2>'+header+'</h2><small>'+label+'</small></div><label>'+t('Month','Сар')+'<input type="month" data-tx="month" value="'+month+'"></label></header>'+
  '<div class="tx-grid"><section class="tx-panel"><h3>'+t('Issued at POS','ПОС-оор олгосон')+'</h3>'+
  '<div data-sales></div>'+input('credit',t('Verified deductible input VAT','Хасах боломжтой, баталгаажсан НӨАТ'))+
  '<div class="tx-output" aria-live="polite">'+result('net',t('Output less input VAT','Борлуулалтын НӨАТ − хасах НӨАТ'))+'</div>'+
  '<small>'+t('By local issue month. Excludes unissued receipts and prior balances. A negative difference needs review. Confirm against the tax portal.',
    'Дотоод системд олгосон сараар. Олгоогүй баримт, өмнөх үлдэгдэл ороогүй. Сөрөг дүнг шалгана. Татварын системтэй тулгана уу.')+'</small></section>'+
  '<section class="tx-panel"><h3>'+t('Invoices raised this month','Сонгосон сард үүсгэсэн нэхэмжлэл')+'</h3><div data-rows></div>'+
  '<small>'+t('Shows current status by invoice month. Issuance can fall in another month. Check uncertain receipts before taking action.',
    'Нэхэмжлэлийг үүссэн сараар нь одоогийн төлөвтэй харуулна. Баримт өөр сард олгогдож болно. Тодорхойгүй төлөвийг эхлээд шалгана уу.')+'</small></section></div>'+
  '<div class="tx-head"><h2>'+t('Tax calculators','Татварын тооцоолуур')+'</h2><small>'+t('Enter amounts in MNT. Up to two decimals.','Төгрөгөөр, таслалаас хойш хоёр орон хүртэл.')+'</small></div>'+
  '<div class="tx-grid">'+
  tool(t('VAT on one sale','Нэг борлуулалтын НӨАТ'),
   pick('mode',t('Tax treatment','Татварын төрөл'),[['',t('Choose treatment','Төрөл сонгох')],['included',t('10% included','10% багтсан')],['excluded',t('Add 10%','10% нэмэх')],['free',t('Exempt','Чөлөөлөгдсөн')],['unregistered',t('Non-VAT payer','НӨАТ төлөгч биш')]])+
   input('sale',t('Sale amount','Борлуулалтын дүн')),result('base',t('Before VAT','НӨАТ-гүй үнэ'))+result('tax',vatLabel)+result('gross',t('Total','Нийт')),hints[0],true)+
  tool(t('Annual income tax · 2027','Жилийн орлогын татвар · 2027'),
   input('personal',t('Individual taxable income','Иргэний татвар ногдох орлого'))+input('enterprise',t('Company taxable income','ААН-ийн татвар ногдох орлого')),
   result('pit',t('Personal income tax','ХХОАТ'))+result('cit',t('Corporate income tax','ААНОАТ')),hints[1],true)+
  tool(t('Monthly insurance · 2027','Сарын даатгал · 2027'),
   input('staff',t('Employee base','Ажилтны суурь'))+input('firm',t('Employer base','Ажил олгогчийн суурь'))+
   input('workerRate',t('Employee health %','Ажилтны ЭМД %'),true)+input('firmRate',t('Employer health %','Ажил олгогчийн ЭМД %'),true)+
   pick('tier',t('Employer social rate','Ажил олгогчийн НДШ'),[['',t('Select rate','Хувь сонгох')],['10.4','10.4%'],['11.3','11.3%'],['12.3','12.3%']]),
   result('social',t('Employee social · 9.5%','Ажилтны НДШ · 9.5%'))+result('health',t('Employee health','Ажилтны ЭМД'))+
   result('employeeTotal',t('Employee total','Ажилтны нийт'))+result('company',t('Employer social','Ажил олгогчийн НДШ'))+
   result('companyHealth',t('Employer health','Ажил олгогчийн ЭМД'))+result('employerTotal',t('Employer total','Ажил олгогчийн нийт')),hints[2])+
  tool(t('Other tax or levy','Бусад татвар, төлбөр'),input('otherBase',t('Assessment base','Татвар ногдох суурь'))+input('otherRate',t('Rate %','Хувь %'),true),
   result('extra',t('Estimated amount','Тооцоолсон дүн')),t('Apply a verified flat rate to a separate base.','Тусдаа суурьт баталгаажуулсан тогтмол хувь хэрэглэнэ.'))+
  '</div>';
 host.replaceChildren(root);
 const field=id=>root.querySelector('[data-tx="'+id+'"]');
 const output=(id,n)=>{root.querySelector('[data-out="'+id+'"]').textContent=money(n)};
 const read=(id,max)=>{
  const el=field(id),n=amount(el.value,max);
  el.setAttribute('aria-invalid',String(el.value!==''&&n===null));
  return n;
 };
 const row=(caption,value)=>'<div class="tx-pair"><span>'+caption+'</span><b>'+value+'</b></div>';
 let outputVat=null;
 function period(){
  const val=field('month').value;
  const salesBox=root.querySelector('[data-sales]'),queue=root.querySelector('[data-rows]');
  if(!monthOK(val)){
   outputVat=null;salesBox.textContent=queue.textContent=t('Select a month','Сар сонгоно уу');return;
  }
  const {sales,rows,attention}=reconcile(data,val);
  outputVat=sales.all.tax;
  const line=(caption,b)=>row(caption+' · '+b.count,money(b.gross));
  salesBox.innerHTML=line(t('Taxable gross','Татвартай нийт'),sales.taxable)+line(t('Exempt','Чөлөөлөгдсөн'),sales.free)+
    line(t('Other treatment','Бусад төрөл'),sales.other)+row(t('Output VAT','Борлуулалтын НӨАТ'),money(outputVat));
  const missing=Array.isArray(data.payments)?t('Paid, no receipt','Төлсөн, баримтгүй'):t('No receipt','Баримтгүй');
  queue.innerHTML=line(t('Issued','Олгосон'),rows.issued)+line(t('Reviewed, queued','Хянасан, хүлээгдэж буй'),rows.queued)+
    line(t('Draft','Ноорог'),rows.draft)+line(t('Verify at POS','ПОС дээр шалгах'),rows.check)+line(missing,rows.missing)+
    (Array.isArray(data.payments)?line(t('Unpaid or partial','Үлдэгдэлтэй'),rows.open):'')+
    (attention.length?'<div class="tx-flag">'+t('Review invoices','Шалгах нэхэмжлэл')+' '+attention.slice(0,12).map(n=>'#'+n).join(', ')+(attention.length>12?' …':'')+'</div>':'');
 }
 function calc(){
  const inputVat=read('credit');
  output('net',outputVat==null||inputVat==null?null:(cents(outputVat)-cents(inputVat))/100);
  const sale=vat(read('sale'),field('mode').value);
  output('base',sale?.net);output('tax',sale?.tax);output('gross',sale?.gross);
  output('pit',annual(read('personal'),'pit'));output('cit',annual(read('enterprise'),'cit'));
  const contributions=insurance(read('staff'),read('firm'),read('tier',100),read('workerRate',100),read('firmRate',100));
  for(const [name,value] of Object.entries(contributions))output(name,value);
  output('extra',percent(read('otherBase'),read('otherRate',100)));
 }
 root.oninput=ev=>{
  if(ev.target===field('month')){field('credit').value='';period()}
  calc();
 };
 field('credit').disabled=data.vatRegistered===false;
 period();calc();
}
const api=Object.freeze({render,amount,vat,annual,insurance,percent,reconcile});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else global.HospitalTaxes=api;
})(globalThis);

// Hospital Finance. The host binds API calls to one session and one branch.
(function(global){
'use strict';
const E=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const amount=n=>Number(n).toLocaleString('en-US')+' ₮';
const total=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
const art={
 reports:'M3 3v18h18M8 16v-4m5 4V5m5 11V9',
 collections:'M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM2 11h20M6 16h4',
 expenses:'M5 3h14v18l-3-2-4 2-4-2-3 2ZM9 8h6m-6 5h4',
 journal:'M4 3h16v18H4ZM8 3v18M12 8h4m-4 4h4m-4 4h2',
 reconcile:'M5 5h14v16H5zM9 3v4m6-4v4M5 10h14M9 15l2 2 4-4',
 receipts:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14v3h3v4m4-7v7m-7 0h.1',
 taxes:'M5 19 19 5M8 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M20 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 setup:'M3 7h4m5 0h9M3 17h10m5 0h3M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
 refresh:'M20 10a8 8 0 1 0-2 7M20 4v6h-6',add:'M5 12h14m-7-7v14'
};
const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+art[name]+'"/></svg>';
const button=(key,title,primary=false,glyph='')=>'<button type="button" data-fn="'+key+'" class="hbtn'+(primary?' primary':'')+'">'+(glyph?icon(glyph):'')+E(title)+'</button>';
const field=(key,title,value='',attrs='')=>'<label>'+E(title)+'<input name="'+key+'" value="'+E(value)+'" '+attrs+'></label>';
const select=(key,title,values,selected)=>'<label>'+E(title)+'<select name="'+key+'" required>'+values.map(([k,v])=>'<option value="'+E(k)+'"'+(k===selected?' selected':'')+'>'+E(v)+'</option>').join('')+'</select></label>';
const hint=(text,warn=false)=>'<p class="fn-hint'+(warn?' fn-warning':'')+'">'+E(text)+'</p>';
const pair=(a,b)=>'<div class="pair">'+a+b+'</div>';
const line=(label,value)=>'<div class="fn-line"><span>'+E(label)+'</span><b>'+E(value)+'</b></div>';
const badge=(text,warn=false)=>'<span class="fn-badge'+(warn?' fn-warning':'')+'">'+E(text)+'</span>';
function day(value){
 if(!value||!value.includes('T'))return value;
 const d=new Date(value);
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
let dispose,hasEdits;
function unmount(){dispose?.();dispose=null;hasEdits=null}
function mount(ctx,root){
 unmount();
 const admin=ctx.role==='admin',demo=!!ctx.tour;
 const t=(en,mn)=>ctx.mn?mn:en;
 const pane=document.createElement('section');pane.className='fn-desk';root.replaceChildren(pane);
 if(!admin&&ctx.role!=='billing'){pane.textContent=t('Finance access required.','Санхүүгийн эрх шаардлагатай.');return}
 let active=true,busy=false,state,dialog,month,filter='all',tab='reports',dirty=false;
 let closeDay,dueOnly=false;
 const alive=()=>active&&pane.isConnected;
 const titles={reports:t('Reports','Тайлан'),collections:t('Collections','Авлага'),expenses:t('Expenses','Зардал'),reconcile:t('Day close','Өдрийн хаалт'),journal:t('Journal','Журнал'),receipts:'eBarimt',taxes:t('Taxes','Татвар')};
 if(admin)titles.setup=t('Setup','Тохиргоо');
 if(Object.hasOwn(titles,ctx.financeTab))tab=ctx.financeTab;
 if(tab==='expenses')filter='due';
 const labels={
  expense:t('New expense','Зардал нэмэх'),settle:t('Record payment','Төлөлт бүртгэх'),draft:t('Prepare receipt','Ноорог үүсгэх'),
  queue:t('Queue receipt','Дараалалд оруулах'),send:t('Send to POS','POS руу илгээх'),cancel:t('Cancel draft','Ноорог цуцлах'),settings:t('Save settings','Хадгалах')
 };
 const stages={draft:t('Draft','Ноорог'),queued:t('Queued','Дараалалд'),sending:t('Sending','Илгээж байна'),issued:t('Issued','Олгосон'),cancelled:t('Cancelled','Цуцалсан'),unknown:t('Check POS','POS шалгах')};
 const types={VAT_ABLE:t('VAT included','НӨАТ шингэсэн'),VAT_FREE:t('VAT exempt · code required','НӨАТ-аас чөлөөлсөн · кодтой'),VAT_NOT_PAYER:t('Outside VAT · code required','НӨАТ ногдохгүй · кодтой')};
 const methods=[['Cash',t('Cash','Бэлэн')],['Card',t('Card','Карт')],['Bank transfer',t('Bank transfer','Шилжүүлэг')],['Other',t('Other','Бусад')]];
 const method=v=>methods.find(([k])=>k===v)?.[1]||v;
 const bill=id=>t('Invoice #','Нэхэмжлэл №')+id;
 const refresh=t('Refresh','Шинэчлэх');
 const canSend=()=>admin&&!demo&&state.allowSend===true;
 pane.innerHTML='<header class="heading hrow"><h1>'+t('Finance','Санхүү')+'</h1><div class="actions">'+(demo?badge(t('Sample clinic','Туршилтын эмнэлэг')):'')+button('refresh',refresh,false,'refresh')+'</div></header>'+
  '<nav class="fn-tabs" aria-label="'+t('Finance tools','Санхүүгийн цэс')+'">'+Object.entries(titles).map(([key,title])=>button(key,title,false,key)).join('')+'</nav>'+
  '<p class="fn-status" role="status" aria-live="polite"></p><div class="fn-content"></div>';
 const $=selector=>pane.querySelector(selector);
 const host=$('.fn-content'),status=$('.fn-status');
 const notify=(msg='',err=false)=>{status.textContent=msg;status.classList.toggle('fn-warning',err)};
 const fail=e=>e?.message||t('Unable to load Finance.','Санхүүгийн мэдээлэл татаж чадсангүй.');
 function loading(value){
  busy=value;pane.setAttribute('aria-busy',String(value));
  pane.querySelectorAll('.fn-tabs button,[data-fn=refresh]').forEach(b=>b.disabled=value);
  host.inert=value;
 }
 function close(){dialog?.close();dialog?.remove();dialog=null}
 dispose=()=>{active=false;close();pane.remove();state=null};
 hasEdits=()=>alive()&&dirty;
 const discard=async()=>!dirty||await (global.oyudentConfirm||global.confirm.bind(global))(t('Discard unsaved changes?','Хадгалаагүй өөрчлөлтийг орхих уу?'),ctx.mn);
 function render(){
  if(!alive())return;
  dirty=false;
  pane.querySelectorAll('.fn-tabs button').forEach(b=>{if(b.dataset.fn===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  host.replaceChildren();
  if(tab==='reports')global.HospitalFinanceReports.render(host,{...state,t,month,onMonth:value=>{month=value},onTask:key=>{
   if(busy||!alive())return;
   dueOnly=key==='collections';
   if(key==='expenses')filter='due';
   if(key==='reconcile')closeDay=state.today;
   tab=key;notify();render();
  }});
  if(tab==='collections')ctx.renderCollections(host,dueOnly);
  if(tab==='expenses')expenses();
  if(tab==='reconcile')dayClose();
  if(tab==='journal')journal();
  if(tab==='receipts')receipts();
  if(tab==='taxes')ctx.renderTaxes(host,state);
  if(tab==='setup'&&admin)setup();
 }
 async function load(){
  loading(true);notify(t('Loading finance records…','Санхүүгийн мэдээлэл татаж байна…'));
  try{
   const data=await ctx.financeRequest();
   if(!alive())return;
   state=data;notify();render();
  }catch(e){if(alive())notify(fail(e),true)}
  finally{if(alive())loading(false)}
 }
 function modal(title,html,ok,onSubmit){
  close();
  const d=document.createElement('dialog');
  d.className='hmodal fn-modal';d.setAttribute('aria-label',title);
  d.innerHTML='<form autocomplete="off"><div class="hrow"><h2>'+E(title)+'</h2>'+button('close',t('Close','Хаах'))+'</div>'+html+
   '<div role="alert" class="fn-error"></div>'+(ok?'<button type="submit" class="hbtn primary">'+E(ok)+'</button>':'')+'</form>';
  const form=d.querySelector('form');
  d.querySelector('[data-fn=close]').onclick=()=>{if(!busy)close()};
  d.oncancel=e=>{if(busy)e.preventDefault()};
  d.onclose=()=>{if(dialog===d)dialog=null;d.remove()};
  form.onsubmit=ev=>{
   ev.preventDefault();
   if(!busy&&onSubmit&&alive()&&dialog===d&&d.open)onSubmit(Object.fromEntries(new FormData(form)),form);
  };
  dialog=d;document.body.append(d);d.showModal();
  return form;
 }
 async function post(action,fields,form){
  if(busy||!alive()||!form.isConnected||action==='send'&&!canSend())return;
  loading(true);form.inert=true;
  const err=form.querySelector('.fn-error');err.textContent='';
  try{
   const data=await ctx.financeRequest({action,version:state.version,...fields});
   if(!alive())return;
   state=data;
   const printed=state.printReceipt;state.printReceipt=null;
   close();render();
   notify(action==='send'&&!printed?t('Check receipt status in POS before any further action.','Дараагийн үйлдлийн өмнө POS дээр баримтын төлөв шалгана уу.'):t('Saved','Хадгалагдлаа'),action==='send'&&!printed);
   if(printed)showReceipt(printed);
  }catch(e){
   if(!alive())return;
   if(action==='send'){
    close();state=null;host.replaceChildren();
    notify(t('Delivery is unconfirmed. Check POS and refresh before continuing.','Илгээлт баталгаажаагүй. POS дээр шалгаад мэдээллээ шинэчилнэ үү.'),true);
   }else if(form.isConnected)err.textContent=fail(e);
   else notify(fail(e),true);
  }finally{if(alive()){form.inert=false;loading(false)}}
 }
 function expenses(){
  const rows=state.expenses,open=rows.filter(r=>r.balance>0).sort((a,b)=>a.due.localeCompare(b.due)||a.id-b.id);
  const due=open.filter(r=>r.due&&r.due<=state.today),late=due.filter(r=>r.due<state.today);
  const shown=({open,due,late})[filter]||rows;
  const choices=[['all',t('All','Бүгд'),rows],['open',t('Unpaid','Өглөг'),open],['due',t('Due now','Төлөх хугацаа болсон'),due],['late',t('Overdue','Хэтэрсэн'),late]];
  host.innerHTML='<section class="fn-box"><header class="hrow"><div><small>'+t('Supplier balance','Нийлүүлэгчид төлөх')+'</small><h2>'+amount(total(open,'balance'))+'</h2></div>'+button('expense',labels.expense,true,'add')+'</header>'+
   '<div class="fn-filter">'+choices.map(([key,title,list])=>'<button type="button" data-fn="filter-'+key+'" aria-pressed="'+(key===filter)+'">'+title+' · '+list.length+'</button>').join('')+'</div>'+
   (filter!=='all'?hint(t('Selected balance · ','Сонгосон үлдэгдэл · ')+amount(total(shown,'balance'))):'')+
   (shown.map(r=>'<article class="fn-entry"><div><b>#'+E(r.id)+' · '+E(r.category)+'</b><small>'+E(r.supplier||r.description)+'</small></div><div>'+E(r.date)+'<small>'+E(r.due?t('Due ','Хугацаа ')+r.due:method(r.method))+'</small></div>'+
    '<div><b>'+amount(r.amount)+'</b><small>'+t('Paid ','Төлсөн ')+amount(r.paid)+'</small></div><div>'+badge(r.balance?amount(r.balance):t('Paid','Төлсөн'),!!r.balance&&r.due<state.today)+'</div>'+
    '<div>'+button('detail-'+r.id,r.balance?t('Pay','Төлөх'):t('Details','Дэлгэрэнгүй'))+'</div></article>').join('')||hint(t('No expenses in this view.','Энэ хэсэгт зардал алга.')))+'</section>';
 }
 function dayClose(){
  if(!state.movements||!state.counts){
   host.innerHTML=hint(t('Update the Hospital host to enable day close.','Өдрийн хаалтыг ашиглахын тулд үндсэн серверийг шинэчилнэ үү.'),true);
   return;
  }
  const {reconcile,closeStatus,closeCsv}=global.HospitalFinanceReports;
  const labels={open:t('Uncounted','Тулгаагүй'),matched:t('Matched','Таарсан'),changed:t('Recheck · postings changed','Гүйлгээ өөрчлөгдсөн · дахин тулга'),variance:t('Difference','Зөрүүтэй')};
  const tag=row=>{
   const key=closeStatus(row);
   return badge(labels[key],key==='changed'||key==='variance');
  };
  closeDay=closeDay&&closeDay<=state.today?closeDay:state.today;
  const movements=state.movements[closeDay]||{};
  const history=state.counts.filter(r=>r.date===closeDay),latest=history[0];
  const sum=Object.values(movements).reduce((n,r)=>n+r.entries,0);
  const index=new Map();
  for(const r of state.counts)if(!index.has(r.date))index.set(r.date,r);
  const dates=[...new Set([closeDay,state.today,...index.keys(),...Object.keys(state.movements)])].filter(d=>d<=state.today).sort().reverse();
  const urgent=new Set(dates.filter(d=>['changed','variance'].includes(closeStatus(index.get(d)))));
  const choices=[...urgent,...dates.filter(d=>!urgent.has(d))];
  const signed=n=>n===null?'—':(n>0?'+':'')+amount(n);
  const countInput='type="number" step="1" max="999999999999" required placeholder="₮" autocomplete="off"';
  const header=[t('Method','Хэлбэр'),t('In','Орлого'),t('Out','Зарлага'),t('Expected','Тооцоолсон'),t('Actual · MNT','Бодит · ₮'),t('Difference','Зөрүү')];
  const revision=latest?t('Save revised count','Дахин тулгаж хадгалах'):t('Save count','Хадгалах');
  const historyRows=history.map((r,i)=>{
   const lines=reconcile(r.movements,r.opening,r.actual);
   return '<details class="fn-snapshot"'+(!i?' open':'')+'><summary>#'+E(r.id)+' · '+E(r.actor)+' · '+E(new Date(r.at).toLocaleString())+' '+tag(r)+'</summary>'+
    '<p>'+t('Opening cash','Эхний бэлэн мөнгө')+' · '+amount(r.opening)+'</p>'+
    '<div class="fn-journal"><table><thead><tr>'+header.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+
    lines.map(l=>'<tr><td>'+method(l.method)+'</td><td>'+amount(l.received)+'</td><td>'+amount(l.spent)+'</td><td>'+amount(l.expected)+'</td><td>'+amount(l.counted)+'</td><td>'+signed(l.gap)+'</td></tr>').join('')+'</tbody></table></div>'+
    (r.note?'<p>'+E(r.note)+'</p>':'')+button('countcsv-'+i,t('Count · CSV','Тулгалт · CSV'))+'</details>';
  }).join('');
  host.innerHTML='<section class="fn-box fn-close"><header class="hrow"><div><h2>'+titles.reconcile+' '+tag(latest)+'</h2>'+
    '<small>'+E(sum)+t(' payments and expense settlements',' төлбөр, зардлын гүйлгээ')+'</small></div>'+
    '<div class="actions">'+field('date',t('Branch day','Салбарын өдөр'),closeDay,'type="date" max="'+E(state.today)+'" required')+
    select('history',t('Activity by day','Өдрөөр харах'),[['',t('Select day','Өдөр сонгох')],...choices.map(d=>[d,d+' · '+labels[closeStatus(index.get(d))]])],closeDay)+'</div></header>'+
    (latest?.changed?hint(t('New entries changed the saved totals. Compare the original count below and enter a fresh count.','Гүйлгээ өөрчлөгдсөн байна. Доорх өмнөх бүртгэлтэй харьцуулж дахин тулгана уу.'),true):'')+
    '<form autocomplete="off">'+
    '<div class="fn-opening">'+field('opening',t('Opening cash · MNT','Эхний бэлэн мөнгө · ₮'),'',countInput+' min="0"')+
    '<p>'+t('Count the cash in the drawer. For card, bank and other methods, enter net receipts less payments from your independent records. Enter 0 for unused methods.','Кассын бэлэн мөнгөө тоолно уу. Карт, банк болон бусад хэлбэрээр хуулга дахь орлогоос зарлагыг хассан дүнг оруулна уу. Ашиглаагүй хэлбэрт 0 бичнэ үү.')+'</p></div>'+
    '<div class="fn-tender fn-tender-head">'+header.map(s=>'<span>'+s+'</span>').join('')+'</div>'+
    methods.map(([k,title],i)=>{
     const row=movements[k]||{};
     const number=(label,body)=>'<div><small>'+label+'</small>'+body+'</div>';
     return '<div class="fn-tender"><b>'+title+'</b>'+number(header[1],amount(row.received||0))+number(header[2],amount(row.spent||0))+
      number(header[3],'<b data-expected="'+i+'"></b>')+
      field('actual'+i,header[4],'',countInput+' aria-label="'+title+' · '+header[4]+'" min="'+(i?'-999999999999':'0')+'"')+
      number(header[5],'<output data-gap="'+i+'"></output>')+'</div>';
    }).join('')+
    '<div class="fn-close-foot">'+field('note',t('Reason for difference or recount · no patient details','Зөрүү, дахин тулгалтын шалтгаан · үйлчлүүлэгчийн мэдээлэлгүй'),'','maxlength="240"')+
    '<button class="hbtn primary" type="submit">'+revision+'</button></div>'+
    '<div class="fn-error" role="alert"></div><p class="fn-hint" role="status"></p></form>'+
    '<small>'+t('This records a review. Payments can still be posted. No transfer or adjusting entry is made.','Энэ үйлдлээр зөвхөн тулгалт бүртгэнэ. Цаашид төлбөр бүртгэх боломжтой. Шилжүүлэг, залруулгын гүйлгээ үүсэхгүй.')+'</small></section>'+
    (latest?'<section class="fn-box"><h2>'+t('Saved counts','Хадгалсан тулгалт')+' · '+E(closeDay)+'</h2>'+historyRows+'</section>':'');
  const form=host.querySelector('form'),inputs=form.elements;
  const pick=host.querySelector('[name=date]'),list=host.querySelector('[name=history]');
  pick.onchange=list.onchange=async ev=>{
   const v=ev.target.value;
   if(!v||v>state.today||!await discard()||!form.isConnected){
    pick.value=list.value=closeDay;return;
   }
   closeDay=v;dirty=false;dayClose();
  };
  function update(){
   const actual=Object.fromEntries(methods.map(([m],i)=>[m,inputs['actual'+i].value]));
   const rows=reconcile(movements,inputs.opening.value,actual);
   rows.forEach((r,i)=>{
    form.querySelector('[data-expected="'+i+'"]').textContent=r.expected===null?'—':amount(r.expected);
    const output=form.querySelector('[data-gap="'+i+'"]');
    output.textContent=signed(r.gap);
    output.classList.toggle('fn-warning',!!r.gap);
   });
   const gaps=rows.filter(r=>r.gap).length,remaining=rows.filter(r=>r.gap==null).length;
   inputs.note.required=!!gaps||!!latest;
   const msg=form.querySelector('.fn-hint');
   msg.classList.toggle('fn-warning',!!gaps);
   msg.textContent=gaps?t('Explain each difference before saving.','Хадгалахаас өмнө зөрүү бүрийг тайлбарлана уу.'):
    remaining?t('Enter independent totals for every method.','Бүх хэлбэрээр бодит дүнг оруулна уу.'):
    latest?t('All methods match. Include a reason for the new count.','Бүх дүн таарлаа. Дахин тулгасан шалтгаанаа бичнэ үү.'):
    t('All four methods match.','Дөрвөн хэлбэрийн дүн таарлаа.');
   return rows;
  }
  form.oninput=()=>{dirty=true;update()};
  form.onsubmit=e=>{
   e.preventDefault();
   const rows=update();
   if(!form.reportValidity()||rows.some(r=>r.gap===null))return;
   post('reconcile',{date:closeDay,opening:Number(inputs.opening.value),note:inputs.note.value,previous:latest?.id||0,
    actual:Object.fromEntries(rows.map(r=>[r.method,r.counted])),movements},form);
  };
  update();
  host.querySelectorAll('[data-fn^="countcsv-"]').forEach(b=>b.onclick=()=>{
   const count=history[Number(b.dataset.fn.split('-')[1])];
   const a=document.createElement('a');
   a.href=URL.createObjectURL(new Blob([closeCsv(count,t)],{type:'text/csv;charset=utf-8'}));
   a.download='Oyudent-Count-'+count.date+'-'+count.id+'.csv';
   document.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  });
 }
 function journal(){
  const labels={invoice:t('Invoice','Нэхэмжлэл'),payment:t('Payment','Төлбөр'),expense:t('Expense','Зардал'),settlement:t('Settlement','Төлсөн өр')};
  const accounts={'Accounts payable':'Өглөг','Accounts receivable':'Авлага','Gross sales':'Нийт борлуулалт'};
  const account=x=>ctx.mn?(accounts[x]||method(x).replace(/^Expense · /,'Зардал · ')):x;
  const period=month||state.today.slice(0,7);
  const entries=state.journal.filter(r=>r.date.slice(0,7)===period&&r.date<=state.today);
  host.innerHTML='<section class="fn-box"><header class="hrow"><h2>'+t('Transaction journal','Гүйлгээний журнал')+'</h2>'+
    field('period',t('Month','Сар'),period,'type="month" required')+'</header>'+
    hint(t('Gross amounts before tax adjustments. Each line records an equal debit and credit.','Татварын тохируулгаас өмнөх нийт дүн. Мөр бүрд дебет, кредит тэнцүү.'))+
    '<div class="fn-journal"><table><thead><tr>'+[t('Date','Огноо'),t('Reference','Гүйлгээ'),t('Debit','Дебет'),t('Credit','Кредит'),t('Amount','Дүн')].map(h=>'<th>'+h+'</th>').join('')+
    '</tr></thead><tbody>'+entries.map(r=>'<tr><td>'+E(r.date)+'</td><td>'+E(labels[r.kind])+' #'+E(r.id)+'</td><td>'+E(account(r.debit))+'</td><td>'+E(account(r.credit))+'</td><td>'+amount(r.amount)+'</td></tr>').join('')+
    '</tbody></table></div>'+(entries.length?'':hint(t('No entries for this month.','Энэ сард гүйлгээ алга.')))+'</section>';
  host.querySelector('[name=period]').onchange=e=>{if(e.target.value){month=e.target.value;journal()}};
 }
 function expense(row){
  const action=row?'settle':'expense';
  const details=row?line(row.category,row.supplier||'#'+row.id)+line(t('Outstanding','Үлдэгдэл'),amount(row.balance))+
   (row.description?'<p>'+E(row.description)+'</p>':'')+row.settlements.map(r=>line(r.date+' · '+method(r.method),amount(r.amount))).join(''):'';
  if(row&&!row.balance)return modal(t('Expense details','Зардлын дэлгэрэнгүй'),details);
  const due=t('Due date','Төлөх хугацаа');
  const form=modal(labels[action],details+
   pair(field('date',t('Date','Огноо'),state.today,'type="date" required max="'+E(state.today)+'"'+(row?' min="'+E(row.date)+'"':'')),
   field('amount',t('Amount · MNT','Дүн · ₮'),row?.balance,'type="number" min="1" step="1" required'+(row?' max="'+row.balance+'"':'')))+
   (row?'':pair(field('category',t('Category','Ангилал'),'','required maxlength="64" list="fn-types"'),field('supplier',t('Supplier','Нийлүүлэгч'),'','maxlength="120"'))+
    '<datalist id="fn-types">'+[t('Materials','Материал'),t('Equipment','Тоног төхөөрөмж'),t('Rent','Түрээс'),t('Utilities','Ашиглалт'),t('Services','Үйлчилгээ')].map(c=>'<option value="'+c+'"></option>').join('')+'</datalist>'+
    field('description',t('Memo · no patient details','Тайлбар · үйлчлүүлэгчийн мэдээлэлгүй'),'','maxlength="240"'))+
   select('method',t('Payment method','Төлбөрийн хэлбэр'),[['',t('Choose a method','Сонгоно уу')],...methods,...(row?[]:[['Payable',t('Pay later','Дараа төлөх')]])])+
   (row?'':field('due',due,'','type="date"'))+hint(t('Check the amount and date before saving. Entries are permanent.','Дүн болон огноогоо нягтална уу. Бүртгэл хадгалагдсаны дараа өөрчлөх боломжгүй.')),
   labels[action],(values,f)=>post(action,{...values,amount:Number(values.amount),...(row?{id:row.id}:{due:values.due||''})},f));
  if(!row){
   const {method,due,date,supplier}=form.elements;
   function sync(){
    const later=method.value==='Payable';
    due.parentElement.hidden=due.disabled=!later;
    supplier.required=due.required=later;due.min=date.value;
   }
   method.onchange=date.onchange=sync;sync();
  }
 }
 function receipts(){
  const paid=new Map(),blocked=new Set(),used=new Set(state.receipts.filter(r=>r.status!=='cancelled').map(r=>r.invoice));
  for(const p of state.payments){
   if(day(p.date)>state.today)blocked.add(p.invoice);
   paid.set(p.invoice,(paid.get(p.invoice)||0)+p.amount);
  }
  const ready=state.invoices.filter(r=>!used.has(r.id)&&!blocked.has(r.id)&&day(r.date)<=state.today&&paid.get(r.id)===r.amount);
  const allowed=state.vatRegistered?['VAT_ABLE','VAT_FREE','VAT_NOT_PAYER']:['VAT_FREE','VAT_NOT_PAYER'];
  const prepare=!state.configured?hint(t('An administrator must verify the issuer and service codes first.','Эхлээд админ байгууллага болон үйлчилгээний кодыг баталгаажуулна уу.'),true)+(admin?button('setup',titles.setup):''):
   !ready.length?hint(t('Fully paid invoices without a receipt will appear here.','Бүрэн төлөгдсөн, баримтгүй нэхэмжлэл энд харагдана.')):
   '<form class="fn-prepare">'+select('invoice',t('Paid invoice','Төлөгдсөн нэхэмжлэл'),[['',t('Select invoice','Нэхэмжлэл сонгох')],...ready.map(i=>[i.id,'#'+i.id+' · '+day(i.date)+' · '+amount(i.amount)])])+
    select('taxType',t('VAT treatment','НӨАТ-ын төрөл'),[['',t('Select treatment','Төрөл сонгох')],...allowed.map(key=>[key,types[key]])])+
    '<button class="hbtn primary" type="submit">'+labels.draft+'</button><p class="fn-error" role="alert"></p></form>';
  const notice=demo?t('Demo only. No receipt will be sent.','Туршилтын горим. Баримт илгээхгүй.'):
   !canSend()?t('Draft and review only. Live sending is unavailable here.','Ноорог болон хяналтын горим. Эндээс баримт илгээх боломжгүй.'):
   t('Queued receipts stay local until an administrator confirms each send.','Админ илгээхийг баталгаажуулах хүртэл баримтууд дотоодод үлдэнэ.');
  host.innerHTML='<div class="fn-box"><header><h2>'+t('Receipt preparation','Баримт бэлтгэх')+'</h2><p>'+notice+'</p><p>'+t('Use one service classification per receipt. The invoice total includes any applicable VAT.','Баримт бүрд нэг үйлчилгээний ангилал ашиглана. Нэхэмжлэлийн дүнд холбогдох НӨАТ багтсан.')+'</p></header>'+prepare+'</div>'+
   '<div class="fn-box"><header><h2>'+t('Receipt register','Баримтын бүртгэл')+' · '+state.receipts.length+'</h2></header>'+
   (state.receipts.map((r,i)=>'<article class="fn-entry"><div><b>'+E(bill(r.invoice))+'</b><small>'+E(day(r.updatedAt))+'</small></div><div>'+E(types[r.taxType])+'</div>'+
    '<div><b>'+amount(r.amount)+'</b><small>'+t('VAT ','НӨАТ ')+amount(r.totalVAT)+'</small></div><div>'+badge(stages[r.status],['unknown','sending'].includes(r.status))+'</div><div>'+button('review-'+i,t('Review','Хянах'))+'</div></article>').join('')||hint(t('No receipts yet.','Баримт алга.')))+'</div>';
  const form=host.querySelector('form');
  if(form)form.onsubmit=e=>{
   e.preventDefault();
   const {invoice,taxType}=form.elements;
   post('draft',{invoice:Number(invoice.value),taxType:taxType.value},form);
  };
 }
 function review(r){
  const draft=r.status==='draft',queued=r.status==='queued',send=queued&&canSend();
  const op=draft?'queue':send?'send':'';
  const details=line(t('Status','Төлөв'),stages[r.status])+line(t('VAT treatment','НӨАТ-ын төрөл'),types[r.taxType])+
   line(t('Net','Суурь дүн'),amount(r.amount-r.totalVAT))+line(t('VAT','НӨАТ'),amount(r.totalVAT))+line(t('Total','Нийт дүн'),amount(r.amount))+
   (r.result?line(t('Receipt ID','Баримтын дугаар'),r.result.id):'')+
   (r.payload?'<details><summary>'+t('POS payload','POS мэдээлэл')+'</summary><pre>'+E(JSON.stringify(r.payload,null,2))+'</pre></details>':'')+
   (ctx.openBill?button('bill',t('View invoice','Нэхэмжлэл харах')):'')+
   (draft||queued?button('cancel',labels.cancel):'')+
   (['unknown','sending'].includes(r.status)?hint(t('Verify this transaction in POS. Do not send it again.','Энэ гүйлгээг POS дээр шалгана уу. Дахин илгээж болохгүй.'),true):'')+
   (send?hint(t('This sends a real receipt to the connected POS.','Энэ үйлдлээр холбогдсон POS руу бодит баримт илгээнэ.'),true)+
    '<label class="fn-check"><input type="checkbox" required>'+E(t('Send for merchant TIN ','Илгээх ТТД ')+(r.payload?.merchantTin||state.settings.merchantTin)+' · '+amount(r.amount)+' · '+bill(r.invoice))+'</label>':'');
  const form=modal(bill(r.invoice),details,op&&labels[op],(_,f)=>post(op,{invoice:r.invoice,...(send?{confirm:true}:{})},f));
  const cancel=form.querySelector('[data-fn=cancel]');
  if(cancel)cancel.onclick=()=>modal(labels.cancel,line(bill(r.invoice),amount(r.amount))+hint(t('The invoice and its payments are kept.','Нэхэмжлэл болон төлбөрүүд хэвээр үлдэнэ.')),labels.cancel,(_,f)=>post('cancel',{invoice:r.invoice},f));
  const open=form.querySelector('[data-fn=bill]');
  if(open)open.onclick=()=>{close();ctx.openBill(r.invoice)};
 }
 function showReceipt(result){
  const form=modal(t('Receipt issued','Баримт олгогдлоо'),
    line(t('Receipt ID','Баримтын дугаар'),result.id)+line(t('Date','Огноо'),result.date)+
    (result.lottery?line(t('Lottery','Сугалаа'),result.lottery):'')+hint(result.qrData?t('QR data is only shown once.','QR мэдээллийг зөвхөн нэг удаа харуулна.'):t('Issued without QR data. Retrieve the original from POS.','QR мэдээлэлгүй баримт олгогдсон. Эх баримтыг POS-оос авна уу.'))+
    '<div class="fn-qr"></div>');
  if(!result.qrData)return;
  const output=form.querySelector('.fn-qr');
  try{global.OyudentReceiptQR?.(result.qrData,output)}catch{output.replaceChildren()}
  if(!output.children.length)output.textContent=result.qrData;
 }
 function setup(){
  const s=state.settings||{},tin=demo?'00000000000':s.merchantTin||'';
  const digits=(key,title,val,pattern,n,extra='')=>field(key,title,val,'inputmode="numeric" pattern="'+pattern+'" maxlength="'+n+'" '+extra);
  host.innerHTML='<section class="fn-box"><header class="hrow"><h2>'+t('Receipt issuer','Баримт олгогч')+'</h2>'+badge(state.configured?t('Verified by admin','Админ баталсан'):t('Setup required','Тохируулах шаардлагатай'),!state.configured)+'</header>'+
    (demo?hint(t('Sample issuer only. Use fictional codes.','Туршилтын байгууллага. Зохиомол код ашиглана уу.')):'')+
    '<details class="fn-guide"><summary>'+t('How to connect eBarimt and find the codes','eBarimt холбох, код олох заавар')+'</summary><ol>'+
    '<li>'+t('Have your POS operator activate PosAPI 3.0 on the main PC, link your business TIN and confirm the assigned POS number. Approve the request in your business eBarimt account.','Үндсэн компьютерт PosAPI 3.0 идэвхжүүлж, оператороор байгууллагын ТТД-г холбоно. Кассын дугаарыг шалгаад байгууллагын eBarimt эрхээр хүсэлтийг зөвшөөрнө.')+'</li>'+
    '<li>'+t('Sign in as administrator on the main PC. Find a business TIN uses the seven-digit registration number. Enter the branch, POS number, local port and VAT status.','Үндсэн компьютерт админаар нэвтэрнэ. 7 оронтой регистрээр ТТД хайна. Салбар, кассын дугаар, дотоод порт, НӨАТ-ын төлөв оруулна.')+'</li>'+
    '<li>'+t('Select Load official codes. Choose the district and, if applicable, the tax product code by name. Look up the separate seven-digit service classification in the eBarimt catalog. Never enter a law article number as a code.','Албан ёсны код татах товчоор дүүрэг болон шаардлагатай бол татварын кодоо нэрээр сонгоно. Үйлчилгээний 7 оронтой ангиллыг eBarimt лавлахаас тусад нь шалгана. Хуулийн заалтын дугаарыг кодын оронд бүү оруул.')+'</li>'+
    '<li>'+t('Verify, save and use Test saved POS. This only checks the connection. The sample clinic cannot issue receipts.','Шалгаж хадгалаад Хадгалсан POS шалгах товчийг дарна. Энэ нь зөвхөн холболтыг шалгана. Туршилтын эмнэлэг баримт илгээхгүй.')+'</li></ol></details>'+
    (canSend()?'<details class="fn-find-tin"><summary>'+t('Find a business TIN','Байгууллагын ТТД хайх')+'</summary>'+
     hint(t('Look up a seven-digit business registration number at api.ebarimt.mn. Verify the result before saving.','Байгууллагын 7 оронтой регистрийг api.ebarimt.mn рүү илгээнэ. Хадгалахын өмнө ТТД-г шалгана уу.'))+
     '<div class="actions"><input inputmode="numeric" maxlength="7" autocomplete="off" aria-label="'+t('Business registration','Байгууллагын регистр')+'">'+
     button('tin',t('Look up on eBarimt','eBarimt-аас хайх'))+'</div><p role="status"></p></details>':'')+
    '<form class="fn-settings" autocomplete="off"><div class="fn-fields">'+
      digits('merchantTin',t('Merchant TIN · 11 or 14 digits','ТТД · 11 эсвэл 14 орон'),tin,'[0-9]{11}|[0-9]{14}',14,demo?'readonly':'required')+
      digits('branchNo',t('Branch number','Салбарын дугаар'),s.branchNo,'[0-9]{1,3}',3,'required')+
      digits('districtCode',t('District code · 4 digits','Дүүргийн код · 4 орон'),s.districtCode,'[0-9]{4}',4,'required list="fn-districts"')+
      digits('posNo',t('POS number','Кассын дугаар'),s.posNo,'[0-9]{1,12}',12,'required')+
      field('posPort',t('Local POS port','Дотоод POS порт'),s.posPort??7080,'type="number" required min="1024" max="65535"')+
      select('vatRegistered',t('VAT registration','НӨАТ-ын бүртгэл'),[['',t('Select status','Төлөв сонгох')],['yes',t('Registered','Бүртгэлтэй')],['no',t('Not registered','Бүртгэлгүй')]],s.vatRegistered==null?'':s.vatRegistered?'yes':'no')+
      digits('classificationCode',t('Service classification · 7 digits','Үйлчилгээний ангилал · 7 орон'),s.classificationCode,'[0-9]{7}',7)+
      digits('taxProductCode',t('Exempt or outside VAT code','Чөлөөлсөн эсвэл НӨАТ ногдохгүй код'),s.taxProductCode,'[0-9]{1,12}',12,'list="fn-codes"')+
    '</div><datalist id="fn-codes"></datalist><datalist id="fn-districts"></datalist>'+
    '<div class="actions">'+button('lookup',t('Load official codes','Албан ёсны код татах'))+(canSend()?button('pos',t('Test saved POS','Хадгалсан POS шалгах')):'')+'</div>'+
    '<p class="fn-lookup" role="status"></p>'+
    hint(t('Changing issuer settings invalidates outstanding drafts and queued receipts. Cancel and prepare them again.','Тохиргоо өөрчлөхөд өмнөх ноорог, дарааллын баримтыг цуцалж дахин бэлтгэх шаардлагатай.'))+
    '<label class="fn-check"><input type="checkbox" name="verified"'+(s.verified?' checked':'')+'>'+t('I verified the issuer, VAT status and applicable service codes.','Байгууллага, НӨАТ-ын төлөв болон үйлчилгээний кодыг шалгасан.')+'</label>'+
    '<div class="fn-error" role="alert"></div><div><button type="submit" class="hbtn primary">'+labels.settings+'</button></div></form></section>';
  const form=host.querySelector('form'),fields=form.elements;
  const find=host.querySelector('.fn-find-tin');
  if(find){
   const action=find.querySelector('button'),reg=find.querySelector('input'),reply=find.querySelector('[role=status]');
   action.onclick=async()=>{
    const code=reg.value.trim(),initial=fields.merchantTin.value;
    if(!/^[0-9]{7}$/.test(code)){reply.textContent=t('Enter seven digits.','7 орон оруулна уу.');return}
    action.disabled=true;reply.textContent=t('Checking…','Шалгаж байна…');
    try{
     const result=await ctx.findTin(code);
     if(!alive()||!find.isConnected)return;
     if(reg.value.trim()!==code||initial!==fields.merchantTin.value){
      reply.textContent=t('Details changed. Check again.','Мэдээлэл өөрчлөгдлөө. Дахин шалгана уу.');return
     }
     fields.merchantTin.value=result.tin;
     fields.merchantTin.dispatchEvent(new Event('input',{bubbles:true}));
     reply.textContent=t('TIN filled in. Confirm the merchant details.','ТТД олдлоо. Мэдээллээ шалгана уу.');
    }catch(e){if(alive())reply.textContent=fail(e)}
    finally{action.disabled=false}
   };
  }
  form.oninput=ev=>{
   dirty=true;
   if(ev.target!==fields.verified)fields.verified.checked=false;
   fields.classificationCode.required=fields.verified.checked;
  };
  form.onsubmit=e=>{
   e.preventDefault();
   const values=Object.fromEntries(new FormData(form));
   post('settings',{...values,merchantTin:demo?tin:values.merchantTin,vatRegistered:values.vatRegistered==='yes',verified:fields.verified.checked,posPort:Number(values.posPort)},form);
  };
  const status=form.querySelector('.fn-lookup');
  async function lookup(pos){
   const live=()=>alive()&&form.isConnected;
   const buttons=form.querySelectorAll('[type=button]');
   buttons.forEach(b=>b.disabled=true);
   status.textContent=t('Checking…','Шалгаж байна…');
   try{
    if(pos){
     const result=await ctx.posInfo();
     if(live())status.textContent=result.message||(result.connected?t('POS connected','POS холбогдсон'):t('POS unavailable','POS холбогдоогүй'));
    }else{
     const result=await ctx.taxCodes();
     if(!live())return;
     // Zero-rated exports are not supported by this domestic receipt flow.
     const codes=(result.codes||[]).filter(c=>c.type==='VAT_FREE'||c.type==='NOT_VAT'),districts=result.districts||[];
     function populate(id,rows){
      const list=form.querySelector(id);
      list.replaceChildren();
      for(const item of rows){
       const option=document.createElement('option');
       option.value=item.code;option.label=[item.type,item.name].filter(Boolean).join(' · ');
       list.append(option);
      }
     }
     populate('#fn-codes',codes);populate('#fn-districts',districts);
     status.textContent=t('Tax codes ','Татварын код ')+codes.length+t(' · Districts ',' · Дүүрэг ')+districts.length+
      (result.error?' · '+result.error:t(' · Choose from the corresponding inputs above.',' · Дээрх талбараас сонгоно уу.'));
    }
   }catch(e){if(live())status.textContent=fail(e)}
   finally{if(live())buttons.forEach(b=>b.disabled=false)}
  }
  form.querySelector('[data-fn=lookup]').onclick=()=>lookup(false);
  if(canSend())form.querySelector('[data-fn=pos]').onclick=()=>lookup(true);
 }
 pane.onclick=async ev=>{
  const btn=ev.target.closest('[data-fn]');
  if(!btn||busy||dialog?.open||btn.disabled||!alive())return;
  const key=btn.dataset.fn;
  if(key==='lookup'||key==='pos'||key==='tin')return;
  if(key==='refresh'||Object.hasOwn(titles,key)){
   if(dirty&&(!await discard()||!alive()||busy))return;
   if(key==='refresh'||!state)return load();
   dueOnly=false;
   if(key==='expenses')filter='all';
   tab=key;notify();render();return;
  }
  if(key==='expense')return expense();
  if(key.startsWith('filter-')){filter=key.slice(7);expenses();return}
  if(key.startsWith('detail-'))return expense(state.expenses.find(r=>r.id===Number(key.slice(7))));
  if(key.startsWith('review-'))review(state.receipts[Number(key.slice(7))]);
 };
 return load();
}
global.OyudentFinance=Object.freeze({mount,unmount,dirty:()=>!!hasEdits?.()});
})(typeof window!=='undefined'?window:globalThis);

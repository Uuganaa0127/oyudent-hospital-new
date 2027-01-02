// Reads only the active branch's authorized financial snapshot. The cashbook
// deliberately projects a tiny allowlist, excluding clinical and supplier data.
(function(global){
'use strict';
const format=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const money=n=>format.format(n)+' ₮';
const pad=n=>String(n).padStart(2,'0');
const dateOf=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
const localDay=value=>{
  const s=String(value||'');
  if(!/^\d{4}-\d\d-\d\d(?:T|$)/.test(s))return '';
  const d=new Date(s);
  if(!Number.isFinite(d.getTime()))return '';
  return s.length===10?s:dateOf(d);
};
const validMonth=v=>/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(v);
function monthAt(month,delta){
  const [y,m]=month.split('-').map(Number);
  return new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);
}
function monthEnd(month){
  const [y,m]=month.split('-').map(Number);
  return new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
}
const methods=['Cash','Card','Bank transfer','Other'];
const paymentMethod=v=>methods.includes(v)?v:'Other';
const safeId=v=>Number.isSafeInteger(v)&&v>0?v:0;
function addAging(bands,amount,due,cutoff){
  const days=Math.round((Date.parse(cutoff)-Date.parse(due))/86400000);
  const index=days>90?4:days>60?3:days>30?2:days>0?1:0;
  bands[index]+=amount;
}
// Compute balances at the report cutoff. Current paid totals on the source
// expense cannot be used because they include later settlements.
function snapshot(data,month){
  const today=localDay(data.today)||dateOf(new Date());
  const maximum=today.slice(0,7);
  if(!validMonth(month)||month>maximum)month=maximum;
  const end=monthEnd(month),cutoff=end<today?end:today, prior=monthAt(month,-1);
  const last=monthEnd(prior);
  const previousEnd=cutoff===end?last:prior+'-'+(cutoff.slice(-2)<last.slice(-2)?cutoff.slice(-2):last.slice(-2));
  const empty=()=>({invoiced:0,received:0,spent:0,net:0});
  const now=empty(),previous=empty(),ar=[0,0,0,0,0],ap=[0,0,0,0,0];
  const due={collections:0,bills:0};
  const ledger=[],mix=Object.fromEntries(methods.map(m=>[m,0])),paid=new Map();
  const period=d=>d.startsWith(month)&&d<=cutoff?now:d.startsWith(prior)&&d<=previousEnd?previous:null;
  function record(date,kind,id,amount,tender){
    const totals=period(date);
    if(!totals)return;
    totals[kind]+=amount;
    if(totals===now){
      const method=paymentMethod(tender);
      if(kind==='received')mix[method]+=amount;
      ledger.push({date,kind,id:safeId(id),method,amount});
    }
  }
  for(const p of data.payments||[]){
    const d=localDay(p.date);
    if(!d||d>cutoff)continue;
    paid.set(p.invoice,(paid.get(p.invoice)||0)+p.amount);
    record(d,'received',p.id,p.amount,p.method);
  }
  for(const invoice of data.invoices||[]){
    const d=localDay(invoice.date);
    if(!d||d>cutoff)continue;
    const totals=period(d);
    if(totals)totals.invoiced+=invoice.amount;
    let credit=paid.get(invoice.id)||0;
    // Hospital posts payments to the earliest installment first.
    const schedule=invoice.installments?.length?invoice.installments.slice().sort((a,b)=>a.due.localeCompare(b.due)):[invoice];
    for(const part of schedule){
      const applied=Math.min(part.amount,credit);
      credit-=applied;
      const dueOn=localDay(part.due);
      if(dueOn&&dueOn<=cutoff)due.collections+=part.amount-applied;
      addAging(ar,part.amount-applied,dueOn,cutoff);
    }
  }
  for(const expense of data.expenses||[]){
    const d=localDay(expense.date);
    if(!d||d>cutoff)continue;
    let balance=expense.amount;
    for(const item of expense.settlements||[]){
      const date=localDay(item.date);
      if(!date||date>cutoff)continue;
      balance-=item.amount;
      record(date,'spent',expense.id,item.amount,item.method);
    }
    if(balance>0){
      const dueOn=localDay(expense.due);
      if(dueOn&&dueOn<=cutoff)due.bills+=balance;
      addAging(ap,balance,dueOn,cutoff);
    }
  }
  now.net=now.received-now.spent;
  previous.net=previous.received-previous.spent;
  ledger.sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
  return {month,cutoff,previousEnd,maximum,now,previous,ar,ap,ledger,mix,due};
}
function closeStatus(count){
  if(!count)return 'open';
  if(count.changed)return 'changed';
  return Object.values(count.difference).some(Boolean)?'variance':'matched';
}
// Retain missing counts as unknown. Negative net card or bank flows are
// legitimate when expense payments exceeded collections for that tender.
function reconcile(movements,opening,actual){
  const number=(v,min)=>v!==''&&v!=null&&Number.isSafeInteger(+v)&&+v>=min&&+v<=999999999999?+v:null;
  const start=number(opening,0);
  return methods.map(method=>{
    const cash=method==='Cash',row=movements[method]||{};
    const received=row.received||0,spent=row.spent||0;
    const counted=number(actual[method],cash?0:-999999999999);
    const expected=cash&&start===null?null:received-spent+(cash?start:0);
    const gap=counted===null||expected===null?null:counted-expected;
    return {method,received,spent,expected,counted,gap};
  });
}
function methodName(t,m){
  return t(m,{'Cash':'Бэлэн','Card':'Карт','Bank transfer':'Шилжүүлэг','Other':'Бусад'}[m]);
}
const heading=t=>[t('Date','Огноо'),t('Reference','Дугаар'),t('Method','Хэлбэр'),t('In (MNT)','Орлого (₮)'),t('Out (MNT)','Зарлага (₮)')];
function fields(t,r){
  const credit=r.kind==='received';
  return [r.date,(credit?t('Payment','Төлбөр'):t('Expense','Зардал'))+' #'+safeId(r.id),methodName(t,paymentMethod(r.method)),credit?r.amount:'',credit?'':r.amount];
}
function csvRows(rows){
  const cell=v=>{
    let s=String(v);
    if(typeof v!=='number'&&/^\s*[=+\-@]/.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  };
  return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
function csv(ledger,t=en=>en){
  return csvRows([heading(t),...ledger.map(r=>fields(t,r))]);
}
function closeCsv(count,t=en=>en){
  const title=[t('Day','Огноо'),t('Count ID','Тулгалтын дугаар'),t('Status','Төлөв'),t('Method','Хэлбэр'),
    t('Opening cash','Эхний бэлэн мөнгө'),t('In','Орлого'),t('Out','Зарлага'),
    t('Expected','Тооцоолсон'),t('Actual','Бодит'),t('Difference (MNT)','Зөрүү (₮)')];
  const rows=reconcile(count.movements,count.opening,count.actual);
  return csvRows([title,...rows.map(r=>[count.date,safeId(count.id),closeStatus(count),methodName(t,r.method),
    r.method==='Cash'?count.opening:'',r.received,r.spent,r.expected,r.counted,r.gap])]);
}
function el(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
}
function button(text,fn,label){
  const b=el('button','hbtn',text);
  b.type='button';b.onclick=fn;
  if(label)b.setAttribute('aria-label',label);
  return b;
}
function panel(title,cls){
  const section=el('section','fr-box '+(cls||''));
  section.append(el('h3','',title));
  return section;
}
function exportFile(report,t){
  const a=el('a');
  a.href=URL.createObjectURL(new Blob([csv(report.ledger,t)],{type:'text/csv;charset=utf-8'}));
  a.download='Oyudent-Cashbook-'+report.month+'.csv';
  document.body.append(a);
  a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
function render(root,ctx){
  const t=ctx.t||(en=>en);
  const host=el('section','fr-view');
  root.replaceChildren(host);
  const top=el('div','fr-top'),filters=el('div','fr-month');
  const month=el('input');
  month.type='month';month.min='1000-01';
  month.setAttribute('aria-label',t('Report month','Тайлангийн сар'));
  const back=button('‹',()=>change(monthAt(report.month,-1)),t('Previous month','Өмнөх сар'));
  const next=button('›',()=>change(monthAt(report.month,1)),t('Next month','Дараах сар'));
  const today=button(t('This month','Энэ сар'),()=>change(report.maximum));
  const download=button(t('Cashbook · CSV','Мөнгөн гүйлгээ · CSV'),()=>exportFile(report,t));
  const body=el('div','fr-report');
  filters.append(back,month,next,today);top.append(filters,download);host.append(top,body);
  let report;
  function change(value){
    if(!validMonth(value)||value>report.maximum){month.value=report.month;return}
    display(value);
    ctx.onMonth?.(value);
  }
  month.onchange=()=>change(month.value);
  function display(value){
    report=snapshot(ctx,value);
    const {maximum,now,previous,ar,ap,cutoff,previousEnd,mix,ledger}=report;
    month.max=maximum;month.value=report.month;
    next.disabled=today.disabled=report.month===maximum;
    back.disabled=report.month===month.min;
    download.disabled=!ledger.length;
    const period=end=>end.slice(0,7)+'-01 – '+end;
    const caption=el('small','fr-caption',period(cutoff)+t(' · Change from ',' · Харьцуулсан хугацаа ')+period(previousEnd));
    caption.setAttribute('role','status');
    const cards=el('div','fr-metrics');
    for(const [key,label] of [['net',t('Net cash flow','Цэвэр мөнгөн урсгал')],['received',t('Collected','Орсон төлбөр')],['spent',t('Expenses paid','Төлсөн зардал')],['invoiced',t('Invoiced','Нэхэмжилсэн')]]){
      const kpi=el('div','fr-kpi fr-'+key),diff=now[key]-previous[key];
      const change=diff===0?t('No change','Өөрчлөлтгүй'):(diff>0?'+':'')+money(diff);
      kpi.append(el('span','',label),el('strong','',money(now[key])),el('small','',change));
      cards.append(kpi);
    }
    const charts=el('div','fr-charts');
    const bands=[t('Not overdue','Хугацаандаа'),t('1–30 days','1–30 хоног'),t('31–60 days','31–60 хоног'),t('61–90 days','61–90 хоног'),t('91+ days','91+ хоног')];
    const sum=values=>values.reduce((a,b)=>a+b,0);
    function distribution(title,cls,labels,values,empty){
      const box=panel(title,cls);
      const total=sum(values);
      box.append(el('b','fr-total',money(total)));
      if(!total){box.append(el('p','fr-blank',empty));return box}
      labels.forEach((label,i)=>{
        const row=el('div','fr-distribution');
        const bar=el('progress');
        bar.max=total;bar.value=values[i];
        bar.setAttribute('aria-label',label);
        bar.setAttribute('aria-valuetext',money(values[i]));
        row.append(el('span','',label),el('b','',money(values[i])),bar);
        box.append(row);
      });
      return box;
    }
    charts.append(
      distribution(t('Receivables','Авлага'),'fr-ar',bands,ar,t('No open installments.','Төлөгдөөгүй нэхэмжлэл алга.')),
      distribution(t('Payables','Өглөг'),'fr-ap',bands,ap,t('No open supplier bills.','Төлөгдөөгүй нийлүүлэгчийн өр алга.')),
      distribution(t('Collection methods','Төлбөрийн хэлбэр'),'fr-mix',methods.map(m=>methodName(t,m)),Object.values(mix),t('No payments this month.','Энэ сард төлбөр орж ирээгүй.'))
    );
    const balances=el('small','fr-caption',t('Balances at ','Үлдэгдэл · ')+cutoff+t(' · Installments are paid oldest first.',' · Эхний төлөлтөөс дараалан хасна.'));
    const book=panel(t('Cashbook','Мөнгөн гүйлгээ')+' · '+ledger.length,'fr-book');
    book.append(el('small','',t('Collections less expense payments. No patient or supplier names are exported.','Орсон төлбөрөөс төлсөн зардлыг хасна. Үйлчлүүлэгч, нийлүүлэгчийн нэрийг экспортлохгүй.')));
    if(ledger.length){
      const scroll=el('div','fr-scroll'),table=el('table'),head=el('thead'),tr=el('tr'),rows=el('tbody');
      heading(t).forEach(h=>tr.append(el('th','',h)));
      head.append(tr);table.append(head,rows);scroll.append(table);book.append(scroll);
      let page=0;
      const pager=el('div','fr-pager'),count=el('span');
      const prev=button('‹',()=>paint(page-1),t('Previous page','Өмнөх хуудас'));
      const more=button('›',()=>paint(page+1),t('Next page','Дараах хуудас'));
      function paint(n){
        page=n;
        const offset=page*15,end=Math.min(offset+15,ledger.length);
        rows.replaceChildren();
        ledger.slice(offset,end).forEach(row=>{
          const line=el('tr');
          fields(t,row).forEach(v=>line.append(el('td','',typeof v==='number'?format.format(v):v||'—')));
          rows.append(line);
        });
        count.textContent=(offset+1)+'–'+end+' / '+ledger.length;
        prev.disabled=!page;more.disabled=end===ledger.length;
      }
      paint(0);
      if(ledger.length>15){pager.append(prev,count,more);book.append(pager)}
    }else book.append(el('p','fr-blank',t('No cash movements in this period.','Энэ хугацаанд мөнгөн гүйлгээ алга.')));
    const actions=[];
    if(ctx.onTask&&report.month===maximum){
      const strip=el('div','fr-tasks');
      const task=(key,label,value,warn)=>{
        const b=button('',()=>ctx.onTask(key));
        b.className='fr-task'+(warn?' fr-attention':'');
        b.append(el('span','',label),el('b','',value+'  ›'));
        strip.append(b);
      };
      const status=closeStatus(ctx.counts?.find(r=>r.date===cutoff));
      const labels={open:t('Count now','Тулгах'),matched:t('Matched','Таарсан'),variance:t('Difference','Зөрүүтэй'),changed:t('Recheck','Дахин тулгах')};
      task('collections',t('Installments due','Төлөх авлага'),money(report.due.collections),!!report.due.collections);
      task('expenses',t('Bills due','Төлөх өглөг'),money(report.due.bills),!!report.due.bills);
      if(ctx.movements)task('reconcile',t('Day close','Өдрийн хаалт')+' · '+cutoff,labels[status],['changed','variance'].includes(status));
      actions.push(strip);
    }
    body.replaceChildren(caption,cards,...actions,balances,charts,book);
  }
  display(ctx.month);
}
const api=Object.freeze({render,snapshot,csv,reconcile,closeStatus,closeCsv});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else global.HospitalFinanceReports=api;
})(globalThis);

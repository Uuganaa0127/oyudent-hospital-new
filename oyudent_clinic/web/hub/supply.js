// Smart Supply shares the branch stock ledger and its forecast model with Operations.
(function(){
'use strict';
const key=row=>JSON.stringify([row.material,row.unit].map(s=>s.trim().toLowerCase()));
const left=o=>o.quantity-o.received;
const open=o=>['requested','approved','ordered','partial'].includes(o.status);

function plan({orders,stock,usage,today,lowReferences={}},horizon){
 const active=orders.filter(open), closed=orders.filter(o=>!open(o));
 const pending=new Map(active.map(o=>[key(o),o]));
 const {rows}=window.OyudentOps.inventory(stock,usage,today,horizon);
 const watch=[];
 for(const g of rows){
  g.order=pending.get(key(g));
  g.incoming=g.order?left(g.order):0;
  g.target=g.min+Math.ceil(g.used*horizon/28);
  g.shortage=Math.max(0,g.buy-g.incoming);
  g.low=g.usable<=g.min;
  const first=g.lots.reduce((id,lot)=>Math.min(id,lot.id),Infinity);
  g.reference=g.low&&lowReferences[first]?'#'+lowReferences[first]:'';
  for(const lot of g.lots){
   const days=(Date.parse(lot.expiry)-Date.parse(today))/86400000;
   if(days<=30&&lot.quantity>0&&lot.received<=today)watch.push({...lot,days});
  }
 }
 rows.sort((a,b)=>b.shortage-a.shortage||a.material.localeCompare(b.material));
 rows.forEach((row,index)=>{row.index=index});
 watch.sort((a,b)=>a.days-b.days);
 return {rows,active,closed,watch};
}

const icons={
 back:'M20 12H4m7-7-7 7 7 7',
 box:'M12 2 2 7l10 5 10-5z M2 7v10l10 5 10-5V7M12 12v10M7 4.5l10 5',
 add:'M12 5v14M5 12h14',
 stock:'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z',
 plan:'M3 19h18M4 15l6-7 4 4 6-8M14 4h6v6',
 orders:'M2 4h3l3 12h11l3-9H6M10 20h.01M18 20h.01M10 19a1 1 0 1 0 .01 0M18 19a1 1 0 1 0 .01 0',
 watch:'M5 4h14v17H5zM9 2v4m6-4v4M5 9h14M12 12v3m0 3v.1',
 history:'M3 11a9 9 0 1 1 1 5M3 5v6h6M12 7v6l3 2',
 reload:'M20 10a8 8 0 1 0-2 7M20 4v6h-6',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
 arrow:'M5 12h14m-6-6 6 6-6 6'
};
const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
const btn=(action,label,glyph,style='',id='')=>'<button type="button" class="hbtn '+style+'" data-sp="'+action+'" data-id="'+id+'">'+
 (glyph?icon(glyph):'')+'<span>'+label+'</span></button>';
const pill=(name,alert=false)=>'<span class="sp-pill'+(alert?' sp-warn':'')+'">'+name+'</span>';

let dispose;
function unmount(){dispose?.();dispose=null}

function mount(ctx,view){
 unmount();
 const {T,E,role}=ctx;
 const admin=role==='admin',manage=admin||role==='stock';
 const pane=document.createElement('section');
 pane.className='sp-desk';view.replaceChildren(pane);
 if(!manage&&role!=='reception'){
  pane.textContent=T('Supply access is unavailable.','Хангамжийн хэсэгт нэвтрэх эрхгүй.');return;
 }
 const $=id=>pane.querySelector('#sp-'+id);
 const label={
  plan:T('Reorder plan','Нөхөн захиалга'),orders:T('Open orders','Идэвхтэй захиалга'),
  watch:T('Expiry watch','Хугацааны хяналт'),history:T('History','Түүх'),
  requested:T('Needs approval','Батлуулах'),approved:T('Approved','Баталсан'),
  ordered:T('Ordered','Захиалсан'),partial:T('Partly received','Хэсэгчлэн ирсэн'),
  received:T('Received','Хүлээн авсан'),cancelled:T('Cancelled','Цуцалсан'),
  request:T('New request','Шинэ хүсэлт'),approve:T('Approve','Батлах'),order:T('Record order','Захиалга бүртгэх'),
  receive:T('Receive stock','Орлого авах'),cancel:T('Cancel order','Захиалга цуцлах'),
  details:T('Details','Дэлгэрэнгүй'),expired:T('Expired','Хугацаа дууссан'),
  soon:T('Within 30 days','30 хоногийн дотор'),material:T('Material','Материал'),
  unit:T('Unit','Нэгж'),quantity:T('Quantity','Тоо хэмжээ'),lot:T('Lot code','Цувралын дугаар'),
  expiry:T('Expiry date','Дуусах огноо'),minimum:T('Minimum','Доод үлдэгдэл'),
  stock:T('Stock ledger','Агуулах'),reload:T('Refresh orders','Захиалга шинэчлэх'),
  suggested:T('Suggested','Санал болгох'),all:T('All materials','Бүх материал')
 };
 const statuses={orders:['requested','approved','ordered','partial'],history:['received','cancelled'],watch:['expired','soon']};
 const messages={request:T('Request submitted for approval','Хүсэлт илгээлээ'),approve:T('Request approved','Хүсэлтийг баталлаа'),
  order:T('Order recorded','Захиалга бүртгэлээ'),receive:T('Stock and order updated','Үлдэгдэл болон захиалгыг шинэчиллээ'),
  cancel:T('Order cancelled','Захиалгыг цуцаллаа')};
 let data,model,dialog,tab='plan',filter='',query='',horizon=14,busy=false,mounted=true;
 const alive=()=>mounted&&pane.isConnected;
 const num=n=>n.toLocaleString(ctx.mn?'mn-MN':'en-US');
 const amount=(n,row)=>{
  const unit=row.unit.trim();
  if(ctx.mn||n===1)return num(n)+' '+E(unit);
  const plural=/^box$/i.test(unit)?'es':/^(disc|pack|bottle|kit|piece|unit|tube|roll|bag|set|cartridge)$/i.test(unit)?'s':'';
  return num(n)+' '+E(unit+plural);
 };
 const deskButton=ctx.returnToDesk?btn('desk',T('Back to Front desk','Хүлээн авах руу буцах'),'back','quiet'):'';
 const stockButton=role!=='reception'&&ctx.openStock?btn('stock',label.stock,'stock'):'';
 dispose=()=>{
  mounted=false;pane.onclick=pane.oninput=pane.onchange=null;
  dialog?.close();pane.remove();
 };
 function reset(next){tab=next;query='';filter=''}
 function show(){
  model=plan(data,horizon);
  const {rows,active,watch,closed}=model;
  const count={plan:rows.filter(g=>g.shortage).length,orders:active.length,watch:watch.length,history:closed.length};
  const expired=watch.filter(g=>g.days<0).length;
  const hints={
   plan:T('Below target','Дутуу материал'),
   orders:num(active.filter(o=>o.status==='requested').length)+' '+T('awaiting approval','батлуулах'),
   watch:num(expired)+' '+T(expired===1?'expired lot':'expired lots','хугацаа дууссан'),
   history:T('Closed orders','Хаасан захиалга')
  };
  label.low=T('At or below minimum','Доод хэмжээнд хүрсэн');
  const options=(tab==='plan'?['','low','suggested']:['',...statuses[tab]]).map(k=>
   '<option value="'+k+'"'+(k===filter?' selected':'')+'>'+(k?label[k]:tab==='plan'?label.all:T('All statuses','Бүх төлөв'))+'</option>').join('');
  const find=T('Search material, lot or alert ID','Материал, цуврал, мэдэгдлийн дугаар');
  pane.innerHTML='<div class="hrow heading"><div><h1>'+T('Smart Supply','Ухаалаг хангамж')+'</h1><p>'+
   (manage?T('Plan purchases and record deliveries. Orders stay in this clinic.','Худалдан авалт төлөвлөж, орлого бүртгэнэ. Захиалга зөвхөн эмнэлэгт хадгалагдана.'):
    T('Request materials and follow your clinic’s orders.','Материалын хүсэлт гаргаж, эмнэлгийн захиалгыг хянана.'))+'</p></div>'+
   '<div class="actions">'+deskButton+stockButton+btn('request',label.request,'add','primary')+'</div></div>'+
   '<div class="sp-nav">'+Object.keys(count).map((k,i)=>
    '<button type="button" data-sp="tab" data-id="'+k+'" aria-pressed="'+(k===tab)+'"><span class="tile tone'+[0,2,1,3][i]+'">'+icon(k)+
    '</span><span>'+label[k]+'<small>'+hints[k]+'</small></span><strong>'+num(count[k])+'</strong></button>').join('')+'</div>'+
   '<div class="panel sp-board"><div class="sp-tools"><label>'+icon('search')+'<input id="sp-search" type="search" aria-label="'+find+
   '" placeholder="'+find+'" value="'+E(query)+'"></label><select id="sp-filter" aria-label="'+T('Filter','Шүүх')+'">'+options+'</select>'+
   (tab==='plan'?'<select id="sp-days" aria-label="'+T('Forecast horizon','Тооцох хугацаа')+'">'+[7,14,30].map(n=>'<option value="'+n+'"'+
    (n===horizon?' selected':'')+'>'+T(n+'-day forecast',n+' хоногийн тооцоо')+'</option>').join('')+'</select>':'')+
   btn('reload',label.reload,'reload','square')+'</div>'+
   (tab==='plan'?'<div class="sp-hint">'+icon('plan')+T('Based on 28 days of usage plus minimum stock. Usable stock and open requests reduce the suggestion.',
    '28 хоногийн хэрэглээ, доод үлдэгдлээр тооцож, ашиглах нөөц болон хүлээгдэж буй захиалгыг хасна.')+'</div>':'')+
   '<div id="sp-results" aria-live="polite"></div></div>';
  results();
 }
 function bar(value,max){
  return '<progress aria-hidden="true" value="'+Math.min(value,max)+'" max="'+Math.max(1,max)+'"></progress>';
 }
 function material(row,note){
  return '<div class="sp-material">'+icon('box')+'<div><b>'+E(row.material)+'</b><small>'+note+'</small></div></div>';
 }
 function forecastRow(g){
  const flag=g.low?'<span class="sp-low">'+T('Low stock','Нөөц бага')+(g.reference?' '+E(g.reference):'')+'</span>':'';
  return '<div class="sp-row">'+material(g,T(amount(g.used,g)+' used in 28 days','28 хоногийн хэрэглээ '+amount(g.used,g))+flag)+
   '<div><small>'+T('Usable / target','Ашиглах нөөц / зорилт')+'</small><b>'+num(g.usable)+' / '+num(g.target)+'</b>'+
   bar(g.usable,g.target)+'</div><div><small>'+label.minimum+'</small><b>'+num(g.min)+'</b></div>'+
   '<div><small>'+label.suggested+'</small><b class="sp-qty">'+(g.shortage?'+'+amount(g.shortage,g):'—')+'</b>'+
   (g.order?'<small>'+T('Open','Хүлээгдэж буй')+' '+num(g.incoming)+'</small>':'')+'</div>'+
   '<div class="actions">'+(g.order?btn('details',label[g.order.status],'arrow','mini',g.order.id):
    btn('suggest',T('Request','Хүсэлт'),'add',g.shortage?'mini':'',g.index))+'</div></div>';
 }
 function watchRow(g){
  return '<div class="sp-row sp-lot">'+material(g,label.lot+' · '+E(g.lot))+'<div><small>'+label.quantity+'</small><b>'+amount(g.quantity,g)+'</b></div>'+
   '<div><small>'+label.expiry+'</small><b>'+E(g.expiry)+'</b></div><div>'+pill(g.days<0?label.expired:
    g.days===0?T('Today','Өнөөдөр'):T(g.days===1?'1 day left':g.days+' days left',g.days+' хоног үлдсэн'),true)+'</div></div>';
 }
 function nextAction(o){
  return admin&&o.status==='requested'?'approve':manage&&o.status==='approved'?'order':
   manage&&['ordered','partial'].includes(o.status)?'receive':'';
 }
 function orderRow(o){
  const next=nextAction(o);
  const late=o.expected&&o.expected<data.today&&open(o);
  return '<div class="sp-row sp-order">'+material(o,'#'+o.id+' · '+(manage&&o.supplier?E(o.supplier):E(o.createdAt.slice(0,10))))+
   '<div><small>'+label.received+'</small><b>'+num(o.received)+' / '+amount(o.quantity,o)+'</b>'+bar(o.received,o.quantity)+'</div><div>'+
   pill(label[o.status],!!late||o.status==='requested')+(open(o)&&o.expected?'<small>'+(late?T('Late','Хоцорсон'):T('Due','Ирэх'))+' '+E(o.expected)+'</small>':'')+
   '</div><div class="actions">'+btn('details',label.details,'','',o.id)+(next?btn(next,label[next],'arrow','mini',o.id):'')+'</div></div>';
 }
 function results(){
  const {rows,active,watch,closed}=model;
  const needle=query.trim().toLowerCase();
  const list={plan:rows,watch,orders:active,history:closed}[tab];
  const matched=list.filter(row=>{
   if(filter&&!(tab==='plan'?(filter==='low'?row.low:row.shortage):tab==='watch'?(row.days<0?'expired':'soon')===filter:row.status===filter))return false;
   if(!needle)return true;
   const text=[row.material,row.unit,row.lot,row.reference,...(row.lots||[]).map(l=>l.lot)];
   if(row.id)text.push('#'+row.id);
   if(manage)text.push(row.supplier,row.requestedBy,...(row.history||[]).map(e=>e.lot));
   return text.join(' ').toLowerCase().includes(needle);
  });
  const empty={plan:T('Start by adding a lot or requesting a material.','Цуврал нэмэх эсвэл материалын хүсэлт гаргана уу.'),
   orders:T('No open orders.','Идэвхтэй захиалга алга.'),history:T('Received and cancelled orders will appear here.','Хүлээн авсан болон цуцалсан захиалга энд харагдана.'),
   watch:T('No expired lots or lots expiring within 30 days.','Хугацаа дууссан эсвэл 30 хоногийн дотор дуусах цуврал байхгүй.')};
  $('results').innerHTML=matched.length?matched.map(tab==='plan'?forecastRow:tab==='watch'?watchRow:orderRow).join(''):
   '<div class="sp-empty">'+icon(needle||filter?'search':tab)+'<p>'+(needle||filter?T('No matches.','Илэрц алга.'):empty[tab])+'</p>'+
   (needle||filter?btn('clear',T('Clear filters','Шүүлт цэвэрлэх'),'','mini'):'')+'</div>';
 }
 function summary(o){
  return '<div class="sp-summary">'+material(o,'#'+o.id+' · '+amount(o.quantity,o)+' · '+label[o.status])+
   (manage&&o.requestedBy?'<small>'+T('Requested by','Хүсэлт гаргасан')+' '+E(o.requestedBy)+'</small>':'')+
   (manage&&o.note?'<p>'+E(o.note)+'</p>':'')+
   (manage&&o.supplier?'<small>'+T('Supplier','Нийлүүлэгч')+' · '+E(o.supplier)+'</small>':'')+
   (o.expected?'<small>'+T('Expected delivery','Ирэх огноо')+' · '+E(o.expected)+'</small>':'')+
   '<small>'+label.received+' '+amount(o.received,o)+(open(o)?' · '+T('Remaining','Үлдсэн')+' '+amount(left(o),o):'')+'</small></div>';
 }
 function details(o){
  const events={request:T('Requested','Хүсэлт гаргасан'),approve:label.approved,order:label.ordered,receive:label.received,cancel:label.cancelled};
  const history=manage?'<ol class="sp-events">'+o.history.map(e=>'<li><b>'+events[e.action]+'</b> · '+E(e.actor)+
   '<small>'+E(new Date(e.at).toLocaleString(ctx.mn?'mn-MN':'en-GB'))+'</small>'+
   (e.action==='receive'?'<small>+'+amount(e.quantity,o)+' · '+label.lot+' '+E(e.lot)+' · '+label.expiry+' '+E(e.expiry)+'</small>':'')+
   '</li>').join('')+'</ol>':'';
  const cancel=manage&&open(o),next=nextAction(o);
  const detail=ctx.modal(label.details,summary(o)+history+(next?btn(next,label[next],'arrow','primary'):'')+
   (cancel?btn('cancel',label.cancel,'','sp-cancel'):''));
  dialog=detail;
  for(const action of [next,cancel?'cancel':''].filter(Boolean))detail.querySelector('[data-sp='+action+']').onclick=()=>{
   if(!alive()||busy||!detail.open||dialog!==detail)return;
   detail.close();edit(action,o);
  };
 }
 function edit(action,o,g){
  const field=(name,title,attrs='',value='')=>'<label>'+title+'<input name="'+name+'" '+attrs+' value="'+E(value)+'"></label>';
  const amountField=(value,max=999999999)=>field('quantity',label.quantity,'required type="number" min="1" step="1" max="'+max+'"',value);
  const date='type="date" min="'+data.today+'"';
  let html=o?summary(o):'';
  if(action==='request'){
   html+=(g?'<small>'+label.suggested+' · '+amount(g.shortage,g)+' · '+T('Usable stock','Ашиглах нөөц')+' '+amount(g.usable,g)+'</small>':'')+
    field('material',label.material,'required maxlength="120"',g?.material)+
    '<div class="pair">'+field('unit',label.unit,'required maxlength="32"',g?.unit)+amountField(Math.min(g?.shortage||1,999999999))+'</div>'+
    field('note',T('Note (optional)','Тайлбар (заавал биш)'),'maxlength="240"')+
    '<small>'+T('Do not enter patient information. An administrator reviews each request.',
     'Үйлчлүүлэгчийн мэдээлэл бүү оруулна уу. Хүсэлт бүрийг админ хянана.')+'</small>';
  }else if(action==='approve'){
   html+='<p>'+T('Allow the stock team to record this order. No supplier will be contacted.',
    'Агуулахын ажилтан захиалгыг бүртгэх эрхтэй болно. Нийлүүлэгч рүү илгээхгүй.')+'</p>';
  }else if(action==='order'){
   html+=field('supplier',T('Supplier','Нийлүүлэгч'),'required maxlength="120"')+
    field('expected',T('Expected delivery (optional)','Ирэх огноо (заавал биш)'),date)+
    '<small>'+T('Record a purchase already placed with the supplier. This does not send an order.',
     'Нийлүүлэгчид өгсөн захиалгыг бүртгэнэ. Шинэ захиалга илгээхгүй.')+'</small>';
  }else if(action==='receive'){
   html+=amountField(left(o),left(o))+field('lot',label.lot,'required maxlength="80"')+
    field('expiry',label.expiry,date+' required')+
    field('minimum',T('Minimum for new lots (optional)','Шинэ цувралын доод үлдэгдэл (заавал биш)'),
     'type="number" min="0" max="999999999" step="1" placeholder="'+(model.rows.find(row=>key(row)===key(o))?.min||0)+'"')+
    '<small>'+T('Record one lot at a time. This quantity enters stock immediately. Leave the minimum blank to keep the current setting.',
     'Цуврал бүрийг тусад нь бүртгэнэ. Энэ тоо хэмжээгээр нөөц шууд нэмэгдэнэ. Доод үлдэгдлийг өөрчлөхгүй бол хоосон үлдээнэ.')+'</small>';
  }else if(action==='cancel'){
   html+='<p>'+T('Close the remaining balance? Received lots stay in stock. Contact the supplier separately.',
    'Үлдэгдлийг цуцлах уу? Хүлээн авсан цувралууд хэвээр үлдэнэ. Нийлүүлэгчтэй тусдаа холбогдоно уу.')+'</p>';
  }
  const version=data.version;
  const form=ctx.modal(label[action],html,action==='request'?T('Submit request','Хүсэлт илгээх'):label[action],async fields=>{
   if(!alive()||busy||dialog!==form||!form.open||data.version!==version)return;
   const body={action,version,...fields};
   if(o)body.id=o.id;
   if('quantity' in body)body.quantity=Number(body.quantity);
   if(action==='request'&&model.active.some(order=>key(order)===key(body))){
    throw Error(T('This material already has an open order. Check Open orders first.',
     'Энэ материалын захиалга байна. Идэвхтэй захиалгыг шалгана уу.'));
   }
   if(action==='receive'){
    if(body.minimum==null||body.minimum==='')delete body.minimum;
    else body.minimum=Number(body.minimum);
   }
   await request(body);
  });
  dialog=form;
  form.oncancel=e=>{if(busy)e.preventDefault()};
  form.querySelector('[data-do=dismiss]').onclick=()=>{if(!busy)form.close()};
  if(action==='receive'){
   const lot=form.querySelector('[name=lot]'),minimum=form.querySelector('[name=minimum]');
   lot.oninput=()=>{
    minimum.disabled=data.stock.some(l=>key(l)===key(o)&&l.lot.trim().toLowerCase()===lot.value.trim().toLowerCase());
   };
  }
 }
 async function request(body){
  if(!alive()||busy)return;
  busy=true;pane.setAttribute('aria-busy','true');
  try{
   const next=await ctx.supplyRequest(body);
   if(!alive())return;
   data=next;
   if(body){
    const order=next.orders.find(o=>o.id===body.id);
    reset(order&&!open(order)?'history':'orders');
   }
   show();
   if(body)ctx.notice(messages[body.action]);
  }catch(e){
   if(!alive())return;
   if([401,403].includes(e.status)){unmount();ctx.error(e);return}
   if(body&&e.status&&e.status<500&&e.status!==409)throw e;
   // A timed-out receipt may already have posted. Invalidate the old screen
   // and require a fresh snapshot before allowing any further stock changes.
   data=null;
   const message=e.status===409?T('Orders changed. Refresh before continuing.','Захиалга өөрчлөгдлөө. Шинэчилнэ үү.'):
    body?T('Save uncertain. Refresh and check the order before trying again.','Хадгалсан эсэх тодорхойгүй. Шинэчилж захиалгыг шалгана уу.'):
    T('Unable to load supply data.','Хангамжийн мэдээлэл ачаалж чадсангүй.');
   pane.innerHTML='<div class="panel sp-empty" role="alert"><p>'+message+'</p>'+deskButton+btn('reload',label.reload,'reload')+'</div>';
  }finally{busy=false;pane.setAttribute('aria-busy','false')}
 }
 pane.onclick=e=>{
  const b=e.target.closest('[data-sp]');
  if(!b||!alive()||busy||dialog?.open)return;
  const a=b.dataset.sp,id=b.dataset.id;
  if(a==='desk')return ctx.returnToDesk?.();
  if(a==='reload')return request();
  if(!data)return;
  if(a==='stock'&&stockButton)return ctx.openStock();
  if(a==='tab'||a==='clear'){reset(a==='tab'?id:tab);show();pane.querySelector('[aria-pressed=true]')?.focus();return}
  if(a==='request')return edit(a);
  if(a==='suggest'){
   const row=model.rows[+id];
   if(row&&!row.order)edit('request',null,row);
   return;
  }
  const o=data.orders.find(order=>order.id===+id);
  if(!o)return;
  if(a==='details')return details(o);
  if(a&&a===nextAction(o))edit(a,o);
 };
 pane.oninput=e=>{
  if(alive()&&data&&e.target.id==='sp-search'){query=e.target.value;results()}
 };
 pane.onchange=e=>{
  if(!alive()||!data)return;
  if(e.target.id==='sp-filter'){filter=e.target.value;results()}
  if(e.target.id==='sp-days'){horizon=+e.target.value;show();$('days').focus()}
 };
 pane.innerHTML='<div class="panel sp-empty" role="status">'+T('Loading supplies…','Хангамжийг ачаалж байна…')+'</div>';
 return request();
}
window.OyudentSupply=Object.freeze({mount,unmount});
})();

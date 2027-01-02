'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const path=require('node:path');
const fs=require('node:fs');
// Optional integration test, no runtime dependency for the clinic.
test('operations in Chromium • responsive English and Mongolian views, saves, modal validation and export',async t=>{
  let chromium;
  try{chromium=require('playwright').chromium}catch{t.skip('Install Playwright for browser integration');return}
  const executablePath=[process.env.CHROME_PATH,chromium.executablePath(),'/usr/lib/chromium/chromium'].find(p=>p&&fs.existsSync(p));
  if(!executablePath){t.skip('Set CHROME_PATH to Chromium');return}
  const browser=await chromium.launch({headless:true,executablePath});
  t.after(()=>browser.close());
  const p=await browser.newPage({viewport:{width:1100,height:850}});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(3200);
  const file=name=>path.join(__dirname,'../web/hub',name);
  await p.setContent('<style>body{font:14px Arial,sans-serif;background:#f3f6fa}</style><main></main>');
  await p.addStyleTag({path:file('style.css')});
  await p.addStyleTag({path:file('ops.css')});
  await p.addScriptTag({path:file('ops.js')});
  await p.addScriptTag({path:file('model.js')});
  await p.evaluate(()=>{
    const M=window.OyudentClinic;
    const ctx=window.desk={scope:{},branch:{id:1,name:'Branch A'},actor:'Demo',role:'admin',clinic:M.seed(true),
      now:new Date(),mn:false,ask:s=>window.question=s,openPatient:id=>window.person=id,
      commitMany:async c=>{ctx.clinic=M.apply(ctx.clinic,c,ctx.role);window.renderDesk()},
      commit:async(k,rows)=>ctx.commitMany({[k]:rows})
    };
    ctx.clinic.patients[0].name='<img src=x onerror="throw Error()">';
    window.renderDesk=()=>{const e=document.createElement('section');document.querySelector('main').replaceChildren(e);window.OyudentOps.render(e,ctx)};
    window.renderDesk();
  });
  const text=name=>p.getByRole('button',{name,exact:true});
  const tab=n=>p.locator('.ops-tabs button').nth(n).click();
  assert.equal(await p.locator('img').count(),0);
  await text('Ask assistant').click();
  assert.doesNotMatch(await p.evaluate(()=>window.question),/img src|Ariunaa/);
  await text('Check in').first().click();
  await p.locator('dialog button[type=submit]').click();
  assert.equal(await p.evaluate(()=>window.desk.clinic.visits[2].stage),'arrived');
  await tab(1);
  await text('Approve').click();
  await p.locator('dialog button[type=submit]').click();
  assert.equal(await p.evaluate(()=>window.desk.clinic.tables.leaveRequests[0].status),'approved');
  await text('Add employee').click();
  await p.locator('dialog input[name=name]').fill('New employee');
  await p.locator('dialog button[type=submit]').click();
  assert.equal(await p.locator('.ops-list .ops-row').count(),4);
  await tab(2);
  await text('Clock in').first().click();
  await p.locator('dialog button[type=submit]').click();
  assert.equal(await text('Clock out').count(),1);
  await tab(4);
  await text('Record movement').first().click();
  await p.locator('dialog select').selectOption('Use');
  const submit=p.locator('dialog button[type=submit]');
  await submit.click();
  assert.ok((await p.locator('.ops-error').innerText()).length>0);
  await p.locator('dialog input[name=note]').fill('Training room');
  await submit.click();
  assert.equal(await p.evaluate(()=>window.desk.clinic.tables.usage.length),7);
  const [download]=await Promise.all([p.waitForEvent('download'),text('Order list · CSV').click()]);
  assert.match(download.suggestedFilename(),/^order-.*-14d\.csv$/);
  await tab(5);
  await text('Start production').first().click();
  await submit.click();
  assert.equal(await text('Confirm receipt').count(),0);
  assert.equal(await text('Sign QC').count(),1);
  await text('Put on hold').click();
  await p.locator('dialog input[name=note]').fill('Review test shade');
  await submit.click();
  assert.equal(await text('Confirm receipt').count(),0);
  await text('Resolve hold').click();
  await p.locator('dialog input[name=lot]').fill('DEMO-021');
  await p.locator('dialog input[name=note]').fill('Corrected');
  await p.locator('dialog input[name=orderChecked]').check();
  await p.locator('dialog input[name=finishChecked]').check();
  await submit.click();
  await text('Confirm receipt').click();
  await submit.click();
  await text('Record fitting').click();
  await submit.click();
  assert.equal(await p.evaluate(()=>window.desk.clinic.tables.lab[0].stage),'Fitted');
  for(const mn of [false,true]){
    await p.evaluate(mn=>{document.body.dataset.theme=mn?'dark':'light';window.desk.mn=mn;window.renderDesk()},mn);
    for(const width of [1100,690,338]){
      await p.setViewportSize({width,height:850});
      for(let n=0;n<6;n++){
        await tab(n);
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow in view '+n+' at '+width);
      }
    }
  }
  await p.evaluate(()=>{window.desk.role='stock';window.desk.mn=false;window.renderDesk()});
  assert.equal(await text('Ask assistant').count(),0);
  assert.equal(await p.locator('.ops-tabs').count(),0);
  assert.deepEqual(errors,[]);
});

'use strict';
const {test,expect} = require('@playwright/test');
const {resolve} = require('node:path');
const {registerViaApi} = require('./owner.cjs');
const {syntheticGstin} = require('../../../test-support/gstin.cjs');
const {settings,withDatabase} = require('./database.cjs');
const base='/api/v1/customers';
test.skip(!settings || process.env.POINTPAL_029_ISOLATED!=='1','Requires an isolated verified 007 fixture');
test.setTimeout(90000);
test.beforeEach(({page})=>{ page.setDefaultTimeout(10000); });
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const link=(p,name)=>p.getByRole('link',{name,exact:true});
const heading=(p,name)=>p.getByRole('heading',{name,exact:true});
const dialog=p=>p.getByRole('dialog');
const submit=p=>btn(p,'Save customer').click();
const name=p=>p.getByRole('textbox',{name:'Customer name',exact:true});
const buyer='Orchid Stationery';
// Resolve the fixture's tenant independently from its synthetic signup.
async function persisted(user,check) {
  return withDatabase(async db=>{
    const owner=await db.collection('users').findOne({emailNormalized:user.email},{projection:{_id:1}});
    const tenant=await db.collection('tenants').findOne({ownerId:owner._id},{projection:{_id:1}});
    const scope={tenantId:tenant._id};
    const rows=await db.collection('customers').find(scope).toArray();
    const audit=await db.collection('auditLogs').find({...scope,domain:'customers'}).sort({_id:1}).toArray();
    const receipts=await db.collection('idempotencyKeys').find({...scope,operation:'customers.v1'}).toArray();
    expect([...audit,...receipts].every(r=>r.actorId.equals(owner._id) &&
      rows.some(c=>c._id.equals(r.targetId??r.resultId) && c.version>=r.customerVersion))).toBe(true);
    for(const name of ['invoices','payments','documentBalances','stockMovements','counters'])
      expect(await db.collection(name).countDocuments(scope)).toBe(0);
    await check(rows,audit,receipts);
  });
}
async function capture(page,file) {
  if (process.env.POINTPAL_029_CAPTURE!=='1') return;
  await page.screenshot({path:resolve(__dirname,'../../dist/029',file+'.png'),fullPage:!file.includes('dialog') && !file.startsWith('directory-'),maskColor:'#bacade',
    animations:'disabled',mask:[page.locator('#gstin'),page.locator('.timeline small'),page.locator('.shell-account a')]});
}
async function open(page,path='/customers') {
  const user=await registerViaApi(page,true);
  await page.goto(path);
  await expect(page.locator('pp-customers h1')).toBeVisible();
  return user;
}
async function create(page,value=buyer) {
  await link(page,'Add customer').click();
  await name(page).fill(value);
  await submit(page);
  await expect(heading(page,value)).toBeVisible();
}
async function fits(page) {
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
}
test('directory, create, edit and archive with scoped private history',async({page})=>{
  await page.setViewportSize({width:1440,height:960});
  const user=await open(page);
  await expect(heading(page,'No active customers yet')).toBeVisible();
  await create(page);
  await expect(page.getByText('Retail · Business default')).toBeVisible();
  await link(page,'Edit customer').click();
  await page.locator('#customerKind').selectOption('business');
  await page.locator('#preferredPriceTier').selectOption('wholesale');
  await page.locator('#phone').fill('98765 43210');
  await page.locator('#creditDays').fill('0');
  await capture(page,'edit-desktop');
  await page.getByLabel('Notes').fill('<b>Private test note</b>');
  await submit(page);
  await expect(page.getByText('Wholesale',{exact:true})).toBeVisible();
  await expect(page.locator('pp-customers dd b')).toHaveCount(0);
  await expect(page.getByText('<b>Private test note</b>',{exact:true})).toBeVisible();
  await expect(page.getByText('0',{exact:true})).toBeVisible();
  await link(page,'Activity').click();
  await expect(heading(page,'Customer updated')).toBeVisible();
  await expect(page.locator('.timeline')).not.toContainText(/Private test note|98765|Orchid|Wholesale/);
  await expect(page.locator('.timeline')).toContainText('IST');
  await capture(page,'activity-desktop');
  await page.locator('.back').click();
  await btn(page,'Archive').click();
  await btn(dialog(page),'Archive customer').click();
  await expect(btn(page,'Restore')).toBeVisible();
  await persisted(user,([row])=>{
    expect(!row.active && !!row.archivedBy && row.archivedAt instanceof Date && row.version===3).toBe(true);
  });
  await page.locator('.back').click();
  await expect(heading(page,'No active customers yet')).toBeVisible();
  await btn(page,'View archived').click();
  await link(page,buyer).click();
  await btn(page,'Restore').click();
  await btn(dialog(page),'Restore customer').click();
  await expect(btn(page,'Archive')).toBeVisible();
  await link(page,'Activity').click();
  await expect(page.locator('.timeline h2')).toHaveText(['Customer restored','Customer archived','Customer updated','Customer created']);
  await persisted(user,(rows,audit,receipts)=>{
    expect(rows.length).toBe(1);
    const [r]=rows;
    expect(r.active && !r.archivedAt && !r.archivedBy && r.version===4 && r.creditDays===0 &&
      r.preferredPriceTier==='wholesale' && r.registrationType==='unregistered' && !r.gstin).toBe(true);
    expect(audit.map(e=>e.customerVersion)).toEqual([1,2,3,4]);
    expect(receipts.map(e=>e.customerVersion).sort()).toEqual([1,2,3,4]);
    expect(/Private test note|Orchid|98765 43210/.test(JSON.stringify([audit,receipts]))).toBe(false);
  });
});

test('GST and independent addresses, duplicate review and keyboard focus',async({page})=>{
  const user=await open(page,'/customers/new');
  await submit(page);
  await expect(page.getByRole('alert')).toBeFocused();
  await name(page).fill('Cedar Books');
  await page.locator('#registrationType').selectOption('regular');
  await page.locator('#customerKind').selectOption('individual');
  await page.locator('#stateCode').selectOption('07');
  await page.locator('#gstin').fill(syntheticGstin('33'));
  await btn(page,'Add Billing address').click();
  const billing=page.getByRole('group',{name:'Billing address',exact:true});
  await billing.getByLabel('Address line 1').fill('Sample street');
  await billing.getByLabel('City').fill('Sample city');
  await billing.getByRole('combobox',{name:'State',exact:true}).selectOption('33');
  await billing.getByLabel('PIN code').fill('000000');
  await submit(page);
  await expect(page.getByText('GSTIN must start with the selected state code.')).toBeVisible();
  await expect(page.getByText('Billing state must match the customer state.')).toBeVisible();
  await expect(page.getByText('Enter six digits starting with 1–9.')).toBeVisible();
  await page.locator('#stateCode').selectOption('33');
  await billing.getByLabel('PIN code').fill('');
  await btn(page,'Copy billing address').click();
  const shipping=page.getByRole('group',{name:'Shipping address',exact:true});
  await shipping.getByRole('combobox',{name:'State',exact:true}).selectOption('07');
  await btn(page,'Copy billing address').click();
  await btn(dialog(page),'Cancel').click();
  await billing.getByLabel('City').fill('Updated city');
  await expect(shipping.getByLabel('City')).toHaveValue('Sample city');
  await expect(shipping.getByRole('combobox',{name:'State',exact:true})).toHaveValue('07');
  await submit(page);
  await expect(heading(page,'Cedar Books')).toBeVisible();
  await persisted(user,([r])=>{
    expect(r.customerKind==='individual' && r.registrationType==='regular' && r.gstin===syntheticGstin('33') &&
      r.stateCode==='33' && r.billingAddress.stateCode==='33' && r.shippingAddress.stateCode==='07' &&
      r.billingAddress.city==='Updated city' && r.shippingAddress.city==='Sample city' &&
      !r.billingAddress.postalCode && !r.preferredPriceTier).toBe(true);
  });
  await page.locator('.back').click();
  await link(page,'Add customer').click();
  await name(page).fill('Separate books');
  await page.locator('#registrationType').selectOption('regular');
  await page.locator('#stateCode').selectOption('33');
  await page.locator('#gstin').fill(syntheticGstin('33'));
  await submit(page);
  await expect(dialog(page)).toHaveAccessibleName('Matching GSTIN');
  await expect(btn(dialog(page),'Save separately')).toBeDisabled();
  await expect(dialog(page)).not.toContainText(syntheticGstin('33'));
  await page.keyboard.press('Escape');
  await expect(btn(page,'Save customer')).toBeFocused();
  await submit(page);
  await dialog(page).getByRole('checkbox').check();
  await btn(dialog(page),'Save separately').click();
  await expect(heading(page,'Separate books')).toBeVisible();
  await link(page,'Edit customer').click();
  await page.locator('#registrationType').selectOption('unregistered');
  await submit(page);
  await btn(dialog(page),'Remove and continue').click();
  await expect(page.getByText('Unregistered',{exact:true})).toBeVisible();
  await expect(page.locator('pp-customers')).not.toContainText(syntheticGstin('33'));
  await persisted(user,(rows,audit,receipts)=>{
    expect(rows.length).toBe(2);
    expect(rows.filter(r=>r.gstin).length).toBe(1);
    expect(audit.filter(e=>e.action==='customer.duplicateOverride').length).toBe(1);
    expect(receipts.length).toBe(3);
    expect(JSON.stringify([audit,receipts]).includes(syntheticGstin('33'))).toBe(false);
  });
});

test('draft protection, concurrent editing and deliberate reapplication preserve other changes',async({page,context})=>{
  await open(page);
  await create(page);
  const path=new URL(page.url()).pathname;
  await link(page,'Edit customer').click();
  await name(page).fill('Orchid North');
  await page.locator('.back').click();
  await btn(dialog(page),'Stay').click();
  await expect(name(page)).toHaveValue('Orchid North');
  const other=await context.newPage();
  await other.goto(path+'/edit');
  await other.locator('#creditDays').fill('12');
  await submit(other);
  await expect(heading(other,buyer)).toBeVisible();
  await submit(page);
  await expect(page.getByRole('alert')).toContainText('Another change');
  await expect(name(page)).toHaveValue('Orchid North');
  await btn(page,'Reapply my changes').click();
  await expect(page.locator('#creditDays')).toHaveValue('12');
  await expect(name(page)).toHaveValue('Orchid North');
  await submit(page);
  await expect(heading(page,'Orchid North')).toBeVisible();
  await expect(page.getByText('12',{exact:true})).toBeVisible();
  await link(page,'Edit customer').click();
  await name(page).fill('Unsaved private draft');
  await btn(other,'Sign out').click();
  await expect(page).toHaveURL(/auth\/login/);
  await expect(page.locator('pp-customers')).toHaveCount(0);
});

test('uncertain success and missing receipt require deliberate reconciliation, never automatic resubmit',async({page})=>{
  await open(page,'/customers/new');
  const attempts=[];
  let lose=true;
  await page.route('**/api/v1/customers',async route=>{
    if(route.request().method()!=='POST')return route.continue();
    attempts.push(route.request().headers()['idempotency-key']);
    if(attempts.length===1) {
      const response=await route.fetch();
      expect(response.status()).toBe(201);
    }
    if(lose) return route.abort('failed');
    return route.continue();
  });
  await name(page).fill('Save once');
  await submit(page);
  await expect(page.getByRole('alert')).toContainText('Save result unknown');
  await expect(btn(page,'Save customer')).toBeDisabled();
  await btn(page,'Check save result').click();
  await expect(heading(page,'Save once')).toBeVisible();
  expect(attempts).toHaveLength(1);
  await page.locator('.back').click();
  await link(page,'Add customer').click();
  await name(page).fill('Retry once');
  await submit(page);
  await btn(page,'Check save result').click();
  await expect(page.getByRole('alert')).toContainText('still unconfirmed');
  expect(attempts).toHaveLength(2);
  lose=false;
  await btn(page,'Retry original request').click();
  await expect(heading(page,'Retry once')).toBeVisible();
  expect(attempts.length===3 && attempts[1]===attempts[2]).toBe(true);
});

test('paged directory, filters, cursor rejection, narrow layouts and enlarged text',async({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  const loaded=page.waitForRequest(r=>new URL(r.url()).pathname===base && r.method()==='GET');
  await open(page);
  const authorization=(await loaded).headers().authorization;
  for(let i=1;i<=27;i++){
    const data={name:i===1?'Maple Stores':i===2?'Cobalt Trading':i===3?'Lotus Textiles':'Sample customer '+String(i).padStart(2,'0'),
      registrationType:i===1?'regular':'unregistered',...(i===1?{gstin:syntheticGstin('33'),stateCode:'33',phone:'9876543210'}:{}),
      ...(i%3===0?{preferredPriceTier:'wholesale'}:{})};
    const response=await page.request.post(base,{data,headers:{Authorization:authorization,'Idempotency-Key':require('node:crypto').randomUUID()}});
    expect(response.status()).toBe(201);
  }
  await btn(page,'Apply').click();
  const rows=page.locator('tbody tr');
  await expect(rows).toHaveCount(25);
  await expect(rows.first()).toContainText('Cobalt Trading');
  await expect(page.locator('tbody')).not.toContainText(syntheticGstin('33'));
  await capture(page,'directory-desktop');
  await btn(page,'Next').click();
  await expect(rows).toHaveCount(2);
  await link(page,'Sample customer 27').click();
  await expect(heading(page,'Sample customer 27')).toBeVisible();
  await page.goBack();
  await expect(rows).toHaveCount(2);
  await btn(page,'Previous').click();
  await expect(rows).toHaveCount(25);
  await page.route('**/api/v1/customers?*cursor*',async r=>{
    const url=new URL(r.request().url());
    url.searchParams.set('cursor','invalid');
    await r.continue({url:url.toString()});
  },{times:1});
  await btn(page,'Next').click();
  await expect(page.getByRole('alert')).toContainText('expired');
  await btn(page,'First page').click();
  await page.getByLabel('Order').selectOption('nameDesc');
  await btn(page,'Apply').click();
  await expect(rows.first()).toContainText('Sample customer 27');
  await page.getByLabel('GST registration').selectOption('regular');
  await btn(page,'Apply').click();
  await expect(rows).toHaveCount(1);
  const term=page.getByRole('searchbox');
  for(const [mode,value] of [['name','map'],['phone','9876543210'],['gstin',syntheticGstin('33')]]){
    await page.getByLabel('Search by').selectOption(mode);
    await term.fill(value);
    const result=page.waitForResponse(r=>new URL(r.url()).pathname===base+'/search');
    await term.press('Enter');
    expect((await result).status()).toBe(200);
    await expect(rows.first()).toContainText('Maple Stores');
    expect(new URL(page.url()).search).toBe('');
  }
  await btn(page,'Clear filters').click();
  // Measure the next paint opportunity and the no-match result in one page clock.
  // Keep telemetry numeric and independent of customer data.
  await term.evaluate(input=>{
    input.addEventListener('input',()=>{
      const begin=performance.now();
      window.feedback=new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>
        resolve(performance.now()-begin))));
    },{once:true});
  });
  await term.fill('missing');
  await btn(page,'Apply').evaluate(button=>button.addEventListener('click',()=>{
    window.submittedAt=performance.now();
  },{once:true,capture:true}));
  await btn(page,'Apply').click();
  await expect(heading(page,'No matching customers')).toBeVisible();
  const latency=await page.evaluate(async()=>{
    const resultMs=performance.now()-window.submittedAt;
    return [await window.feedback,resultMs].map(Math.round);
  });
  expect(latency.every(n=>Number.isFinite(n) && n>=0)).toBe(true);
  console.log('Search feedback and observed result ms',JSON.stringify(latency));
  await btn(page,'Clear filters').click();
  await expect(rows).toHaveCount(25);
  for(const width of [768,320]) {
    await page.setViewportSize({width,height:900});
    await fits(page);
    await capture(page,'directory-'+width);
  }
  await page.evaluate(()=>document.documentElement.style.fontSize='200%');
  await fits(page);
  await link(page,'Add customer').click();
  await name(page).fill('Sample entry');
  await btn(page,'Add Billing address').click();
  await fits(page);
  await page.evaluate(()=>document.documentElement.style.fontSize='');
  await capture(page,'form-mobile');
  await page.setViewportSize({width:1440,height:1000});
  await capture(page,'form-desktop');
  await link(page,'Cancel').click();
  await btn(dialog(page),'Leave').click();
  await expect(heading(page,'Customers')).toBeVisible();
});

test('long multilingual names reflow on detail and directory with enlarged text',async({page})=>{
  await page.setViewportSize({width:320,height:850});
  await open(page);
  const label='மலர் बही '+ 'Example'.repeat(13);
  await create(page,label);
  await page.evaluate(()=>document.documentElement.style.fontSize='200%');
  await fits(page);
  await page.locator('.back').click();
  await expect(link(page,label)).toBeVisible();
  await fits(page);
});

test('ordinary warning expires, requires fresh review and supports a keyboard override',async({page})=>{
  await open(page);
  await create(page);
  await page.locator('.back').click();
  await link(page,'Add customer').click();
  await name(page).fill(buyer);
  await page.route('**/customers/duplicate-check',async r=>{
    const response=await r.fetch(),body=await response.json();
    await r.fulfill({response,json:{...body,expiresAt:new Date(Date.now()-1000).toISOString()}});
  },{times:1});
  await submit(page);
  await expect(dialog(page).getByRole('alert')).toContainText('expired');
  await expect(btn(dialog(page),'Save separately')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(btn(page,'Save customer')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveAccessibleName('Possible duplicates');
  await expect(btn(dialog(page),'Review entry')).toBeFocused();
  await capture(page,'duplicate-dialog');
  await btn(dialog(page),'Save separately').focus();
  await page.keyboard.press('Enter');
  await expect(heading(page,buyer)).toBeVisible();
  await link(page,'Activity').click();
  await expect(heading(page,'Duplicate override confirmed')).toBeVisible();
  await page.setViewportSize({width:320,height:800});
  await fits(page);
  await page.locator('.back').click();
  await expect(heading(page,buyer)).toBeVisible();
  await fits(page);
  await capture(page,'detail-mobile');
});

test('expired session during mutation clears private state without replay',async({page})=>{
  await open(page,'/customers/new');
  await name(page).fill('Discarded private name');
  let count=0;
  await page.route('**/api/v1/customers',async r=>{
    count++;
    await r.fulfill({status:401,json:{code:'UNAUTHORIZED'}});
  });
  await submit(page);
  await expect(page).toHaveURL(/auth\/login/);
  expect(count).toBe(1);
  await expect(page.locator('body')).not.toContainText('Discarded private name');
  expect(await page.evaluate(()=>[localStorage,sessionStorage].every(s=>!JSON.stringify(s).includes('Discarded private name')))).toBe(true);
});

test('restoration requires fresh duplicate approval and preserves the archived identity',async({page})=>{
  await open(page);
  await create(page);
  const original=new URL(page.url()).pathname;
  await btn(page,'Archive').click();
  await btn(dialog(page),'Archive customer').click();
  await expect(btn(page,'Restore')).toBeVisible();
  await page.locator('.back').click();
  await link(page,'Add customer').click();
  await name(page).fill(buyer);
  await submit(page);
  await expect(dialog(page)).toContainText('Archived');
  await btn(dialog(page),'Save separately').click();
  await expect(heading(page,buyer)).toBeVisible();
  await page.goto(original);
  await btn(page,'Restore').click();
  await btn(dialog(page),'Restore customer').click();
  await expect(dialog(page)).toContainText('Active');
  await btn(dialog(page),'Review entry').click();
  await expect(btn(page,'Restore')).toBeEnabled();
  await btn(page,'Restore').click();
  await btn(dialog(page),'Restore customer').click();
  await btn(dialog(page),'Restore separately').click();
  await expect(btn(page,'Archive')).toBeVisible();
  expect(new URL(page.url()).pathname===original).toBe(true);
});

test('signed-out navigation to a protected customer form redirects to login',async({page})=>{
  await page.goto('/customers/new');
  await expect(page).toHaveURL(/auth\/login/);
  await expect(page.locator('pp-customers')).toHaveCount(0);
});

test('guarded detail, tenant isolation and fail-closed reads',async({page,browser})=>{
  await open(page);
  await create(page);
  const path=new URL(page.url()).pathname;
  const guest=await browser.newPage({baseURL:require('./owner.cjs').ORIGIN});
  try {
    await open(guest,path);
    await expect(guest.getByRole('alert')).toContainText('This customer is unavailable.');
    await expect(guest.locator('body')).not.toContainText(buyer);
    await guest.route('**/customers?*',r=>r.fulfill({status:503,json:{code:'DATABASE_NOT_READY'}}),{times:1});
    await guest.locator('.back').click();
    await expect(guest.getByRole('alert')).toContainText('Could not complete');
    await expect(heading(guest,'No active customers yet')).toHaveCount(0);
    await btn(guest,'Retry').click();
    await expect(heading(guest,'No active customers yet')).toBeVisible();
  } finally { await guest.close(); }
});

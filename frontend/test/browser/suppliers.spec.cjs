'use strict';
const {test,expect} = require('@playwright/test');
const {randomUUID} = require('node:crypto');
const {resolve} = require('node:path');
const {registerViaApi,ORIGIN} = require('./owner.cjs');
const {syntheticGstin} = require('../../../test-support/gstin.cjs');
const {settings,withDatabase} = require('./database.cjs');
const base='/api/v1/suppliers', seller='Orchid Mills', tax=syntheticGstin('33');
test.skip(!settings || process.env.POINTPAL_047_ISOLATED!=='1','Requires an isolated verified 010 fixture');
test.setTimeout(90000);
test.beforeEach(({page})=>{ page.setDefaultTimeout(10000); });
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const link=(p,name)=>p.getByRole('link',{name,exact:true});
const heading=(p,name)=>p.getByRole('heading',{name,exact:true});
const dialog=p=>p.getByRole('dialog');
const field=(p,id)=>p.locator('[id="'+id+'"]');
const alert=p=>p.locator('pp-suppliers [role=alert]');
const value=(p,label)=>p.locator('dl > div').filter({has:p.getByText(label,{exact:true})}).locator('dd');
const submit=p=>btn(p,'Save supplier').click();

// Read or add stored rows for this synthetic owner, independently of the API.
async function stored(user,work) {
  return withDatabase(async db=>{
    const owner=await db.collection('users').findOne({emailNormalized:user.email},{projection:{_id:1}});
    const {_id:tenantId}=await db.collection('tenants').findOne({ownerId:owner._id},{projection:{_id:1}});
    const {_id:outletId}=await db.collection('outlets').findOne({tenantId},{projection:{_id:1}});
    await work(db,{tenantId,outletId,userId:owner._id});
  });
}
const persisted=(user,check)=>stored(user,async(db,{tenantId})=>{
  const rows=await db.collection('suppliers').find({tenantId}).sort({_id:1}).toArray();
  const audit=await db.collection('auditLogs').find({tenantId,domain:'suppliers'}).sort({_id:1}).toArray();
  const receipts=await db.collection('idempotencyKeys').find({tenantId,operation:'suppliers.v1'}).toArray();
  for(const name of ['purchases','supplierPayments','documentBalances','stockMovements','customers'])
    expect(await db.collection(name).countDocuments({tenantId})).toBe(0);
  expect((await db.collection('settings').findOne({tenantId})).firstFiscalUseAt).toBeUndefined();
  await check(rows,audit,receipts);
});
async function open(page,path='/suppliers') {
  const loaded=page.waitForRequest(r=>new URL(r.url()).pathname.startsWith(base) && r.method()==='GET').catch(()=>null);
  const user=await registerViaApi(page,true);
  await page.goto(path);
  await expect(page.locator('pp-suppliers h1')).toBeVisible();
  const add=async data=>{
    const {authorization}=(await loaded).headers();
    const response=await page.request.post(base,{data:{registrationType:'unregistered',...data},headers:{Authorization:authorization,'Idempotency-Key':randomUUID()}});
    expect(response.status()).toBe(201);
    return (await response.json()).resultId;
  };
  return {user,add};
}
async function create(page,name=seller) {
  await link(page,'Add supplier').click();
  await field(page,'name').fill(name);
  await submit(page);
  await expect(heading(page,name)).toBeVisible();
}
async function fits(page) {
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
}
async function capture(page,file) {
  if(process.env.POINTPAL_047_CAPTURE!=='1') return;
  await page.screenshot({path:resolve(__dirname,'../../dist/047',file+'.png'),fullPage:!file.includes('dialog'),animations:'disabled',
    maskColor:'#bacade',mask:[page.locator('#gstin'),page.locator('.timeline small'),page.locator('.shell-account a')]});
}

test('add, edit, archive and restore with private history',async({page})=>{
  await page.setViewportSize({width:1440,height:960});
  const {user}=await open(page);
  await expect(heading(page,'No active suppliers yet')).toBeVisible();
  await create(page);
  await expect(value(page,'Total owed')).toHaveText('₹0.00');
  await link(page,'Edit supplier').click();
  await field(page,'phone').fill('98765 43210');
  await field(page,'paymentDays').fill('0');
  await page.getByLabel('Notes').fill('<b>Private test note</b>');
  await submit(page);
  await expect(value(page,'Payment days')).toHaveText('0');
  await expect(page.locator('pp-suppliers dd b')).toHaveCount(0);
  await link(page,'Activity').click();
  await expect(heading(page,'Supplier updated')).toBeVisible();
  await expect(page.locator('.timeline')).toContainText('Payment days');
  await expect(page.locator('.timeline')).not.toContainText(/Private test note|98765|Orchid/);
  await page.locator('.back').click();
  await btn(page,'Archive').click();
  await btn(dialog(page),'Archive supplier').click();
  await expect(btn(page,'Restore')).toBeVisible();
  await expect(link(page,'Edit supplier')).toHaveCount(0);
  await page.locator('.back').click();
  await btn(page,'View archived').click();
  await link(page,seller).click();
  await btn(page,'Restore').click();
  await btn(dialog(page),'Restore supplier').click();
  await expect(btn(page,'Archive')).toBeVisible();
  await link(page,'Activity').click();
  await expect(page.locator('.timeline h2')).toHaveText(['Supplier restored','Supplier archived','Supplier updated','Supplier created']);
  await persisted(user,(rows,audit,receipts)=>{
    expect(rows.length).toBe(1);
    expect(rows[0].active && rows[0].version===4 && rows[0].paymentDays===0 && !rows[0].archivedAt).toBe(true);
    expect(audit.map(e=>e.supplierVersion)).toEqual([1,2,3,4]);
    expect(receipts.length).toBe(4);
    expect(/Private test note|Orchid|98765/.test(JSON.stringify([audit,receipts]))).toBe(false);
  });
});

test('composition registration, address rules, duplicate review and GSTIN removal',async({page})=>{
  const {user}=await open(page,'/suppliers/new');
  await submit(page);
  await expect(alert(page)).toBeFocused();
  await field(page,'name').fill('Cedar Mills');
  await field(page,'registrationType').selectOption('composition');
  await field(page,'stateCode').selectOption('07');
  await field(page,'gstin').fill(tax);
  await btn(page,'Add address').click();
  await field(page,'address.line1').fill('Sample street');
  await field(page,'address.city').fill('Sample city');
  await field(page,'address.stateCode').selectOption('33');
  await field(page,'paymentDays').fill('366');
  await submit(page);
  for(const text of ['GSTIN must start with the selected state code.','Address state must match the supplier state.','Enter a whole number from 0 to 365.'])
    await expect(page.getByText(text)).toBeVisible();
  await field(page,'stateCode').selectOption('33');
  await field(page,'paymentDays').fill('30');
  await capture(page,'form');
  await submit(page);
  await expect(heading(page,'Cedar Mills')).toBeVisible();
  await expect(value(page,'GST registration')).toHaveText('Composition');
  await expect(value(page,'Address')).toContainText('Sample street, Sample city, Tamil Nadu');
  await link(page,'Edit supplier').click();
  await btn(page,'Remove address').click();
  await btn(dialog(page),'Remove address').click();
  await submit(page);
  await expect(value(page,'Address')).toHaveText('Not set');
  await page.locator('.back').click();
  await link(page,'Add supplier').click();
  await field(page,'name').fill('Separate mills');
  await field(page,'registrationType').selectOption('regular');
  await field(page,'stateCode').selectOption('33');
  await field(page,'gstin').fill(tax);
  await submit(page);
  await expect(dialog(page)).toHaveAccessibleName('Matching GSTIN');
  await expect(btn(dialog(page),'Save separately')).toBeDisabled();
  await expect(dialog(page)).not.toContainText(tax);
  await capture(page,'duplicate-dialog');
  await page.keyboard.press('Escape');
  await expect(btn(page,'Save supplier')).toBeFocused();
  await submit(page);
  await dialog(page).getByRole('checkbox').check();
  await btn(dialog(page),'Save separately').click();
  await expect(heading(page,'Separate mills')).toBeVisible();
  await link(page,'Edit supplier').click();
  await field(page,'registrationType').selectOption('unregistered');
  await submit(page);
  await btn(dialog(page),'Remove and continue').click();
  await expect(value(page,'GSTIN')).toHaveText('Not set');
  await persisted(user,(rows,audit)=>{
    expect(rows.map(r=>[r.registrationType,!!r.gstin,!!r.address])).toEqual([['composition',true,false],['unregistered',false,false]]);
    expect(audit.filter(e=>e.action==='supplier.duplicateOverride').length).toBe(1);
  });
});

test('amounts owed and overdue are shown exactly in the list and details',async({page})=>{
  const {user,add}=await open(page);
  const [first,second]=[await add({name:'Alpha Mills'}),await add({name:'Beta Mills'})];
  await stored(user,async(db,owner)=>{
    const {balance}=require('../../../backend/test/047/helpers.cjs');
    const {ObjectId}=require('../../../backend/node_modules/mongoose').mongo;
    const past={documentDate:'2026-01-01',lastEventDate:'2026-01-01'};
    await db.collection('documentBalances').insertMany([balance(owner,new ObjectId(first),12345678,{...past,dueDate:'2026-01-31'}),
      balance(owner,new ObjectId(first),5,past),balance(owner,new ObjectId(second),7,past)]);
  });
  await page.reload();
  const rows=page.locator('tbody tr');
  await expect(rows.nth(0)).toContainText('₹1,23,456.83');
  await expect(rows.nth(0)).toContainText('₹1,23,456.78 overdue');
  await expect(rows.nth(1)).toContainText('₹0.07');
  await expect(rows.nth(1)).not.toContainText('overdue');
  await capture(page,'directory');
  await link(page,'Alpha Mills').click();
  await expect(value(page,'Total owed')).toHaveText('₹1,23,456.83');
  await expect(value(page,'Overdue')).toHaveText('₹1,23,456.78');
  await capture(page,'detail');
});

test('draft protection and a change from another tab',async({page,context})=>{
  await open(page);
  await create(page);
  const path=new URL(page.url()).pathname;
  await link(page,'Edit supplier').click();
  await field(page,'name').fill('Orchid North');
  await page.locator('.back').click();
  await btn(dialog(page),'Stay').click();
  await expect(field(page,'name')).toHaveValue('Orchid North');
  const other=await context.newPage();
  await other.goto(path+'/edit');
  await field(other,'paymentDays').fill('12');
  await submit(other);
  await expect(heading(other,seller)).toBeVisible();
  await submit(page);
  await expect(alert(page)).toContainText('Another change');
  await btn(page,'Reapply my changes').click();
  await expect(field(page,'paymentDays')).toHaveValue('12');
  await submit(page);
  await expect(heading(page,'Orchid North')).toBeVisible();
  await link(page,'Edit supplier').click();
  await field(page,'name').fill('Unsaved private draft');
  await btn(other,'Sign out').click();
  await expect(page).toHaveURL(/auth\/login/);
  await expect(page.locator('pp-suppliers')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Unsaved private draft');
});

test('an unknown save result is checked, never sent again by itself',async({page})=>{
  await open(page,'/suppliers/new');
  const attempts=[];
  let lose=true;
  await page.route('**/api/v1/suppliers',async route=>{
    if(route.request().method()!=='POST') return route.continue();
    attempts.push(route.request().headers()['idempotency-key']);
    if(attempts.length===1) expect((await route.fetch()).status()).toBe(201);
    return lose?route.abort('failed'):route.continue();
  });
  await field(page,'name').fill('Save once');
  await submit(page);
  await expect(alert(page)).toContainText('Save result unknown');
  await expect(btn(page,'Save supplier')).toBeDisabled();
  await btn(page,'Check save result').click();
  await expect(heading(page,'Save once')).toBeVisible();
  expect(attempts).toHaveLength(1);
  await page.locator('.back').click();
  await link(page,'Add supplier').click();
  await field(page,'name').fill('Retry once');
  await submit(page);
  await btn(page,'Check save result').click();
  await expect(alert(page)).toContainText('still unconfirmed');
  lose=false;
  await btn(page,'Retry original request').click();
  await expect(heading(page,'Retry once')).toBeVisible();
  expect(attempts.length===3 && attempts[1]===attempts[2]).toBe(true);
});

test('paging, search and filters, then narrow and enlarged layouts',async({page})=>{
  const {add}=await open(page);
  await add({name:'Maple Mills',registrationType:'regular',gstin:tax,stateCode:'33',phone:'9876543210'});
  for(let i=2;i<=27;i++) await add({name:'Sample supplier '+String(i).padStart(2,'0')});
  await btn(page,'Apply').click();
  const rows=page.locator('tbody tr'),term=page.getByRole('searchbox');
  await expect(rows).toHaveCount(25);
  await expect(page.locator('tbody')).not.toContainText(tax);
  await btn(page,'Next').click();
  await expect(rows).toHaveCount(2);
  await link(page,'Sample supplier 27').click();
  await expect(heading(page,'Sample supplier 27')).toBeVisible();
  await page.goBack();
  await expect(rows).toHaveCount(2);
  await btn(page,'Previous').click();
  for(const [mode,text] of [['name','map'],['phone','9876543210'],['gstin',tax]]) {
    await page.getByLabel('Search by').selectOption(mode);
    await term.fill(text);
    await term.press('Enter');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Maple Mills');
    expect(new URL(page.url()).search).toBe('');
  }
  await btn(page,'Clear filters').click();
  await expect(rows).toHaveCount(25);
  await page.getByLabel('GST registration').selectOption('composition');
  await btn(page,'Apply').click();
  await expect(heading(page,'No matching suppliers')).toBeVisible();
  await btn(page,'Clear filters').click();
  await expect(rows).toHaveCount(25);
  for(const width of [768,320]) {
    await page.setViewportSize({width,height:900});
    await fits(page);
    await capture(page,'directory-'+width);
  }
  await page.evaluate(()=>document.documentElement.style.fontSize='200%');
  await fits(page);
  await link(page,'Add supplier').click();
  await field(page,'name').fill('மலர் '+'Example'.repeat(13));
  await btn(page,'Add address').click();
  await fits(page);
  await btn(page,'Remove address').click();
  await btn(dialog(page),'Remove address').click();
  await submit(page);
  await expect(btn(page,'Archive')).toBeVisible();
  await fits(page);
});

test('signed-out navigation to a protected supplier form redirects to login',async({page})=>{
  await page.goto('/suppliers/new');
  await expect(page).toHaveURL(/auth\/login/);
  await expect(page.locator('pp-suppliers')).toHaveCount(0);
});

test('another business and an unavailable service show no private data',async({page,browser})=>{
  await open(page);
  await create(page);
  const path=new URL(page.url()).pathname;
  const guest=await browser.newPage({baseURL:ORIGIN});
  try {
    await open(guest,path);
    await expect(alert(guest)).toContainText('This supplier is unavailable.');
    await expect(guest.locator('body')).not.toContainText(seller);
    await guest.route('**/suppliers?*',r=>r.fulfill({status:503,json:{code:'SERVICE_UNAVAILABLE'}}),{times:1});
    await guest.locator('.back').click();
    await expect(alert(guest)).toContainText('Suppliers are not available on this server right now.');
    await expect(heading(guest,'No active suppliers yet')).toHaveCount(0);
    await btn(guest,'Retry').click();
    await expect(heading(guest,'No active suppliers yet')).toBeVisible();
  } finally { await guest.close(); }
});

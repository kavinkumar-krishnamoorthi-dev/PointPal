'use strict';
const {test,expect}=require('@playwright/test');
const {randomUUID}=require('node:crypto');
const {resolve}=require('node:path');
const {registerViaApi,ORIGIN}=require('./owner.cjs');
const {settings,withDatabase}=require('./database.cjs');
const base='/api/v1/inventory';
test.skip(!settings || process.env.POINTPAL_041_ISOLATED!=='1','Requires an isolated verified 009 fixture');
test.setTimeout(90000);
test.beforeEach(({page})=>{ page.setDefaultTimeout(10000); });
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const link=(p,name)=>p.getByRole('link',{name,exact:true});
const heading=(p,name)=>p.getByRole('heading',{name,exact:true});
const dialog=p=>p.getByRole('dialog');
const field=(p,id)=>p.locator('#'+id);
const value=(p,label)=>p.locator('dl > div').filter({has:p.getByText(label,{exact:true})}).locator('dd');
const alert=p=>p.locator('pp-inventory [role=alert]');
const row=p=>p.locator('tbody tr');
const day=(offset=0)=>new Date(Date.now()+19800000+offset*86400000).toISOString().slice(0,10);

async function open(page,{gst=false,path='/inventory'}={}) {
  const loaded=page.waitForRequest(r=>new URL(r.url()).pathname.startsWith(base) && r.method()==='GET');
  const user=await registerViaApi(page,true,true,gst);
  await page.goto(path);
  const headers={Authorization:(await loaded).headers().authorization};
  await expect(page.locator('pp-inventory h1')).toBeVisible();
  const call=async(method,url,data)=>{
    const response=await page.request[method](url,{data,headers:{...headers,...(method==='get'?{}:{'Idempotency-Key':randomUUID()})}});
    expect(response.ok(),url+' '+response.status()).toBe(true);
    return response.json();
  };
  const add=async(sku,extra={})=>(await call('post','/api/v1/products',{sku,name:'Product '+sku,type:'goods',unit:'pack',retailPrice:'180',
    ...(gst?{priceMode:'inclusive'}:{}),...extra})).resultId;
  const entry=(productId,kind,quantity,extra={})=>call('post',base+'/adjustments',{productId,kind,quantity,businessDate:day(),version:0,
    acknowledge:['registrationLock'],...extra});
  return {user,call,add,entry};
}
// Read stored rows independently of the API.
async function persisted(user,check) {
  return withDatabase(async db=>{
    const owner=await db.collection('users').findOne({emailNormalized:user.email},{projection:{_id:1}});
    const {_id:tenantId}=await db.collection('tenants').findOne({ownerId:owner._id},{projection:{_id:1}});
    const rows=name=>db.collection(name).find({tenantId}).sort({sequence:1}).toArray();
    await check(await rows('stockMovements'),await rows('stockBalances'),await db.collection('settings').findOne({tenantId}));
  });
}
async function fill(page,{quantity='5',cost,reason,note}={}) {
  await field(page,'quantity').fill(quantity);
  if(cost!==undefined) await field(page,'unitCost').fill(cost);
  if(reason) await field(page,'reason').selectOption(reason);
  if(note) await field(page,'note').fill(note);
}
async function fits(page) {
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
}
async function capture(page,file) {
  if(process.env.POINTPAL_041_CAPTURE!=='1') return;
  await page.screenshot({path:resolve(__dirname,'../../dist/042',file+'.png'),fullPage:!file.includes('dialog'),animations:'disabled',
    maskColor:'#bacade',mask:[page.locator('.shell-account a')]});
}

test('non-GST seller records opening stock, adds, removes and reads the permanent history',async({page})=>{
  const {user,add}=await open(page);
  await expect(heading(page,'No active goods yet')).toBeVisible();
  await add('TEA',{lowStockThreshold:'20',indicativePurchaseCost:'95'});
  await page.reload();
  await expect(row(page)).toContainText('Not recorded');
  await link(page,'Product TEA').click();
  await expect(link(page,'Add stock')).toHaveCount(0);
  await link(page,'Record opening stock').click();
  await expect(page.getByText('including GST you paid.')).toBeVisible();
  await expect(page.getByText('The reference cost was entered without GST.')).toBeVisible();
  await expect(field(page,'reason')).toHaveCount(0);
  await expect(field(page,'unitCost')).toHaveValue('');
  await fill(page,{quantity:'2.5'});
  await btn(page,'Review entry').click();
  await expect(alert(page)).toBeFocused();
  await expect(alert(page)).toContainText('2 fields need attention');
  await expect(page.getByText('Use a whole number for this unit.')).toBeVisible();
  await btn(page,'Use reference cost ₹95.00').click();
  await expect(field(page,'unitCost')).toHaveValue('95');
  await fill(page,{quantity:'10',cost:'100'});
  await capture(page,'opening-form');
  await btn(page,'Review entry').click();
  await expect(heading(page,'Review entry')).toBeFocused();
  await expect(row(page).nth(0)).toContainText('Not recorded');
  await expect(row(page).nth(2)).toContainText('₹1,000.00');
  await btn(page,'Save entry').click();
  await expect(dialog(page)).toHaveAccessibleName('Save your first stock entry?');
  await expect(dialog(page)).toContainText('you can’t change your GST registration, GSTIN, business state or shop state');
  await expect(btn(dialog(page),'Cancel')).toBeFocused();
  await capture(page,'first-entry-dialog');
  await page.keyboard.press('Escape');
  await expect(btn(page,'Save entry')).toBeFocused();
  await persisted(user,(m,b,s)=>expect([m.length,b.length,s.firstFiscalUseAt]).toEqual([0,0,undefined]));
  await btn(page,'Save entry').click();
  await btn(dialog(page),'Continue').click();
  await expect(page.getByText('Stock entry saved.')).toBeVisible();
  await expect(value(page,'Quantity')).toHaveText('10 pack');
  await link(page,'Add stock').click();
  await fill(page,{quantity:'10',cost:'140',reason:'found'});
  await btn(page,'Review entry').click();
  await expect(row(page).nth(2)).toContainText('₹120.00 average');
  await capture(page,'review');
  await btn(page,'Save entry').click();
  // Only the first entry of the business asks about registration.
  await expect(value(page,'Average cost for one')).toHaveText('₹120.00');
  await link(page,'Remove stock').click();
  await expect(field(page,'unitCost')).toHaveCount(0);
  await fill(page,{quantity:'5',reason:'other'});
  await btn(page,'Review entry').click();
  await expect(page.getByText('Describe the reason.')).toBeVisible();
  await fill(page,{quantity:'5',reason:'damaged',note:'Water leak'});
  await expect(page.getByText('This may affect GST credit')).toHaveCount(0);
  await btn(page,'Review entry').click();
  await btn(page,'Save entry').click();
  await expect(value(page,'Stock value')).toHaveText('₹1,800.00');
  await expect(row(page)).toHaveCount(3);
  await expect(row(page).first()).toContainText('Stock removed');
  await expect(row(page).first()).toContainText('Water leak');
  await expect(row(page).first()).toContainText('−5 pack');
  await expect(row(page).first()).toContainText('You');
  await capture(page,'stock-page');
  await persisted(user,(m,[b],s)=>{
    expect(m.map(x=>String(x.deltaQty))).toEqual(['10','10','-5']);
    expect([String(b.quantity),String(b.value),!!s.firstFiscalUseAt]).toEqual(['15','1800',true]);
  });
  await page.goto('/settings/tax');
  await expect(page.getByText('Registration is locked by stock entries')).toBeVisible();
  await expect(btn(page,'Edit registration')).toHaveCount(0);
});

test('GST seller sees the credit rules, zero cost confirmation and alerts',async({page})=>{
  const {user,add,entry}=await open(page,{gst:true});
  const id=await add('OIL',{unit:'litre',lowStockThreshold:'2.5'}), other=await add('NIL',{lowStockThreshold:'0'});
  await entry(id,'opening','2.5',{unitCost:'10'});
  await page.goto('/inventory/products/'+id+'/entry?type=remove');
  await fill(page,{quantity:'0.5',reason:'ownUse'});
  await expect(page.getByText('This may affect GST credit you claimed.')).toBeVisible();
  await field(page,'direction').selectOption('increase');
  await expect(field(page,'reason')).toHaveValue('');
  await expect(page.getByText('without GST you can claim back.')).toBeVisible();
  await fill(page,{quantity:'0.125',cost:'0',reason:'found'});
  await btn(page,'Review entry').click();
  await btn(page,'Save entry').click();
  await expect(dialog(page)).toHaveAccessibleName('Save with a cost of zero?');
  await btn(dialog(page),'Save at zero cost').click();
  await expect(value(page,'Quantity')).toHaveText('2.625 litre');
  await page.goto('/inventory/alerts');
  await expect(heading(page,'No low-stock alerts')).toBeVisible();
  await page.goto('/inventory/products/'+other+'/entry');
  await fill(page,{quantity:'0'});
  await expect(field(page,'unitCost')).toHaveCount(0);
  await btn(page,'Review entry').click();
  await btn(page,'Save entry').click();
  await expect(value(page,'Quantity')).toHaveText('0 pack');
  await link(page,'Remove stock').click();
  await fill(page,{quantity:'1',reason:'expired'});
  await btn(page,'Review entry').click();
  await expect(alert(page)).toContainText('not enough stock');
  await expect(field(page,'quantity')).toHaveAttribute('aria-invalid','true');
  await link(page,'Cancel').click();
  await btn(dialog(page),'Leave').click();
  await expect(value(page,'Quantity')).toHaveText('0 pack');
  await page.goto('/inventory/alerts');
  await expect(row(page)).toHaveCount(1);
  await expect(row(page)).toContainText('Low');
  await capture(page,'alerts');
  await persisted(user,m=>expect(m.length).toBe(3));
});

test('stock changed after review stops the save and keeps the draft',async({page})=>{
  const {user,add,entry}=await open(page);
  const id=await add('RACE');
  await entry(id,'opening','5',{unitCost:'10'});
  await page.goto('/inventory/products/'+id+'/entry?type=remove');
  await fill(page,{quantity:'4',reason:'damaged',note:'Draft note'});
  await btn(page,'Review entry').click();
  await expect(heading(page,'Review entry')).toBeVisible();
  await entry(id,'decrease','2',{version:1,reason:'expired'});
  await btn(page,'Save entry').click();
  await expect(alert(page)).toContainText('Stock changed after your review');
  await expect(page.getByText('Current stock 3 pack')).toBeVisible();
  await expect(field(page,'note')).toHaveValue('Draft note');
  await btn(page,'Review entry').click();
  await expect(alert(page)).toContainText('not enough stock');
  await fill(page,{quantity:'3'});
  await btn(page,'Review entry').click();
  await btn(page,'Save entry').click();
  await expect(value(page,'Quantity')).toHaveText('0 pack');
  await persisted(user,m=>expect(m.length).toBe(3));
  // An opening recorded elsewhere makes the owner choose again.
  const second=await add('TWICE');
  await page.goto('/inventory/products/'+second+'/entry');
  await fill(page,{quantity:'4',cost:'1'});
  await btn(page,'Review entry').click();
  await expect(heading(page,'Review entry')).toBeVisible();
  await entry(second,'opening','9',{unitCost:'1'});
  await btn(page,'Save entry').click();
  await expect(alert(page)).toContainText('Opening stock is already recorded');
  await expect(field(page,'direction')).toHaveValue('');
});

test('a lost save reply is checked, never sent again automatically',async({page})=>{
  const {user,add}=await open(page);
  const id=await add('ONCE');
  await page.goto('/inventory/products/'+id+'/entry');
  await fill(page,{quantity:'4',cost:'10'});
  await btn(page,'Review entry').click();
  const keys=[];
  let deliver=false;
  await page.route('**'+base+'/adjustments',async r=>{
    keys.push(r.request().headers()['idempotency-key']);
    if(deliver) expect((await r.fetch()).status()).toBe(201);
    return r.abort('failed');
  });
  await btn(page,'Save entry').click();
  await btn(dialog(page),'Continue').click();
  await expect(alert(page)).toContainText('Save result unknown');
  await expect(btn(page,'Save entry')).toBeDisabled();
  await btn(page,'Check save result').click();
  await expect(alert(page)).toContainText('Save still unconfirmed');
  deliver=true;
  await btn(page,'Retry original request').click();
  await expect(alert(page)).toContainText('Save result unknown');
  await link(page,'‹ Product stock').click();
  await expect(dialog(page)).toHaveAccessibleName('Leave an unconfirmed save?');
  await btn(dialog(page),'Stay').click();
  await btn(page,'Check save result').click();
  await expect(value(page,'Quantity')).toHaveText('4 pack');
  expect(keys.length===2 && keys[0]===keys[1]).toBe(true);
  await persisted(user,m=>expect(m.length).toBe(1));
});

test('product screens show quantity and refuse to archive stock',async({page})=>{
  const {add,entry}=await open(page);
  const id=await add('KEEP',{lowStockThreshold:'5'});
  await add('CUT',{type:'service',unit:'hour'});
  await entry(id,'opening','4',{unitCost:'321.5'});
  await page.goto('/products');
  await expect(row(page).filter({hasText:'KEEP'}).locator('[data-label=Stock]')).toHaveText(/4 pack\s+Low/);
  await expect(row(page).filter({hasText:'CUT'}).locator('[data-label=Stock]')).toHaveText('–');
  await expect(page.locator('pp-products')).not.toContainText('321');
  await capture(page,'products-stock');
  await link(page,'Product KEEP').click();
  await expect(value(page,'Current stock')).toContainText('4 pack');
  await btn(page,'Archive').click();
  await btn(dialog(page),'Archive product').click();
  await expect(page.locator('pp-products [role=alert]')).toContainText('still has stock');
  await link(page,'View stock').click();
  await link(page,'Remove stock').click();
  await fill(page,{quantity:'4',reason:'countCorrection'});
  await btn(page,'Review entry').click();
  await btn(page,'Save entry').click();
  await link(page,'View product').click();
  await btn(page,'Archive').click();
  await btn(dialog(page),'Archive product').click();
  await expect(btn(page,'Restore')).toBeVisible();
  await page.goto('/inventory/products/'+id+'/entry');
  await expect(page.getByText('This product is archived.')).toBeVisible();
  await expect(field(page,'quantity')).toHaveCount(0);
});

test('search, filters, history, paging and narrow layouts',async({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  const {add,entry}=await open(page);
  const ids=[];
  for(let i=1;i<=27;i++) ids.push(await add('SKU-'+String(i).padStart(2,'0'),{name:(i===1?'Alpha':'Sample')+' item '+String(i).padStart(2,'0'),
    ...(i===1?{category:'Tea',barcode:'Ab-900',lowStockThreshold:'5'}:{})}));
  await entry(ids[0],'opening','123456',{unitCost:'1234.5',businessDate:day(-3),note:'மலர் '+'Count'.repeat(30)});
  await entry(ids[1],'opening','0',{businessDate:day(-2)});
  await entry(ids[0],'decrease','6',{version:1,reason:'freeSample',businessDate:day(-1)});
  await page.reload();
  await expect(row(page)).toHaveCount(25);
  await expect(row(page).first()).toContainText('1,23,450 pack');
  await capture(page,'directory-desktop');
  await btn(page,'Next').click();
  await expect(row(page)).toHaveCount(2);
  await link(page,'Sample item 27').click();
  await page.goBack();
  await expect(row(page)).toHaveCount(2);
  const stock=page.locator('[formcontrolname=stock]');
  for(const [state,count] of [['inStock',1],['zero',1],['notRecorded',25]]) {
    await stock.selectOption(state);
    await btn(page,'Apply').click();
    await expect(row(page)).toHaveCount(count);
  }
  await btn(page,'Clear filters').click();
  await page.getByLabel('Search by').selectOption('barcode');
  await btn(page,'Apply').click();
  await expect(alert(page)).toContainText('Enter the full barcode');
  await page.getByRole('searchbox').fill('Ab-900');
  await page.getByRole('searchbox').press('Enter');
  await expect(row(page)).toHaveCount(1);
  await link(page,'History').click();
  await expect(link(page,'History')).toHaveAttribute('aria-current','page');
  await expect(row(page)).toHaveCount(3);
  await expect(row(page).first()).toContainText('Free sample');
  await page.locator('[formcontrolname=kind]').selectOption('opening');
  await btn(page,'Apply').click();
  await expect(row(page)).toHaveCount(2);
  await page.getByLabel('From').fill(day(-2));
  await page.getByLabel('To',{exact:true}).fill(day(-3));
  await btn(page,'Apply').click();
  await expect(alert(page)).toContainText('must not be after');
  await page.getByLabel('To',{exact:true}).fill(day());
  await btn(page,'Apply').click();
  await expect(row(page)).toHaveCount(1);
  await btn(page,'Clear filters').click();
  await expect(row(page)).toHaveCount(3);
  await capture(page,'history-desktop');
  const views=[['history','/inventory/history'],['directory','/inventory'],['stock','/inventory/products/'+ids[0]],['entry','/inventory/products/'+ids[0]+'/entry?type=remove']];
  for(const [name,path] of views) {
    await page.goto(path);
    await expect(name==='entry'?field(page,'quantity'):row(page).first()).toBeVisible();
    for(const width of [1100,768,320]) {
      await page.setViewportSize({width,height:900});
      await fits(page);
      if(width!==1100) await capture(page,name+'-'+width);
    }
    await page.evaluate(()=>document.documentElement.style.fontSize='200%');
    await fits(page);
    await page.evaluate(()=>document.documentElement.style.fontSize='');
  }
  await fill(page,{quantity:'1',reason:'lostOrStolen'});
  await field(page,'reason').press('Tab');
  await expect(field(page,'note')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(heading(page,'Review entry')).toBeFocused();
  await fits(page);
  await capture(page,'review-320');
});

test('failed reads recover, other tenants stay hidden and session loss clears drafts',async({page,browser})=>{
  const {user,add,entry}=await open(page);
  const id=await add('MINE',{name:'Private item'});
  await entry(id,'opening','7',{unitCost:'1'});
  const guest=await browser.newPage({baseURL:ORIGIN});
  try {
    for(const suffix of ['','/entry']) {
      if(suffix) await guest.goto('/inventory/products/'+id+suffix);
      else await open(guest,{path:'/inventory/products/'+id});
      await expect(alert(guest)).toContainText('Stock for this product is unavailable.');
      await expect(guest.locator('body')).not.toContainText('Private item');
    }
    await guest.route('**'+base,r=>r.fulfill({status:404,json:{code:'NOT_FOUND'}}),{times:1});
    await guest.goto('/inventory');
    await expect(alert(guest)).toContainText('not available on this server yet');
    await btn(guest,'Retry').click();
    await expect(heading(guest,'No active goods yet')).toBeVisible();
  } finally { await guest.close(); }
  await page.goto('/inventory/products/'+id+'/entry?type=add');
  await fill(page,{quantity:'3',cost:'1',reason:'found',note:'Discarded draft'});
  await page.route('**'+base+'/adjustments/preview',r=>r.fulfill({status:401,json:{code:'UNAUTHORIZED'}}));
  await btn(page,'Review entry').click();
  await expect(page).toHaveURL(/auth\/login/);
  await expect(page.locator('body')).not.toContainText('Discarded draft');
  expect(await page.evaluate(()=>[localStorage,sessionStorage].every(s=>!JSON.stringify(s).includes('Discarded draft')))).toBe(true);
  await persisted(user,m=>expect(m.length).toBe(1));
});

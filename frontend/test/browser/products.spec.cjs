'use strict';
const {test,expect}=require('@playwright/test');
const {randomUUID}=require('node:crypto');
const {resolve}=require('node:path');
const {registerViaApi,ORIGIN}=require('./owner.cjs');
const {settings,withDatabase}=require('./database.cjs');
const base='/api/v1/products';
test.skip(!settings || process.env.POINTPAL_035_ISOLATED!=='1','Requires an isolated verified 008 fixture');
test.setTimeout(90000);
test.beforeEach(({page})=>{ page.setDefaultTimeout(10000); });
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const link=(p,name)=>p.getByRole('link',{name,exact:true});
const heading=(p,name)=>p.getByRole('heading',{name,exact:true});
const dialog=p=>p.getByRole('dialog');
const submit=p=>btn(p,'Save product').click();
const field=(p,id)=>p.locator('#'+id);
const value=(p,label)=>p.locator('dl > div').filter({has:p.getByText(label,{exact:true})}).locator('dd');
const alert=p=>p.locator('pp-products [role=alert]');
const row=p=>p.locator('tbody tr');

// Resolve the fixture's tenant independently from its synthetic signup.
async function tenantOf(db,user) {
  const owner=await db.collection('users').findOne({emailNormalized:user.email},{projection:{_id:1}});
  return (await db.collection('tenants').findOne({ownerId:owner._id},{projection:{_id:1}}))._id;
}
async function persisted(user,check) {
  return withDatabase(async db=>{
    const scope={tenantId:await tenantOf(db,user)};
    const audit=await db.collection('auditLogs').find({...scope,domain:'products'}).sort({_id:1}).toArray();
    const receipts=await db.collection('idempotencyKeys').find({...scope,operation:'products.v1'}).toArray();
    for(const name of ['invoices','purchases','stockBalances','stockMovements','counters'])
      expect(await db.collection(name).countDocuments(scope)).toBe(0);
    await check(await db.collection('products').find(scope).toArray(),audit,receipts);
  });
}
async function open(page,{path='/products',gst=false}={}) {
  const loaded=page.waitForRequest(r=>new URL(r.url()).pathname.startsWith(base) && r.method()==='GET');
  const user=await registerViaApi(page,true,true,gst);
  await page.goto(path);
  const headers={Authorization:(await loaded).headers().authorization};
  await expect(page.locator('pp-products h1')).toBeVisible();
  const call=async(method,url,data)=>{
    const response=await page.request[method](url,{data,headers:{...headers,...(method==='get'?{}:{'Idempotency-Key':randomUUID()})}});
    expect(response.ok(),url+' '+response.status()).toBe(true);
    return response.json();
  };
  return {user,call,add:(sku,extra={})=>call('post',base,{sku,name:'Product '+sku,type:'goods',unit:'pack',retailPrice:'180',
    ...(gst?{priceMode:'inclusive'}:{}),...extra})};
}
async function fill(page,sku,{name='Assam Tea',price='180',unit='pack'}={}) {
  await field(page,'name').fill(name);
  await field(page,'sku').fill(sku);
  await field(page,'unit').selectOption(unit);
  await field(page,'retailPrice').fill(price);
}
async function fits(page) {
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
}
async function capture(page,file) {
  if(process.env.POINTPAL_035_CAPTURE!=='1') return;
  await page.screenshot({path:resolve(__dirname,'../../dist/035',file+'.png'),fullPage:!file.includes('dialog'),animations:'disabled',
    maskColor:'#bacade',mask:[page.locator('.timeline small'),page.locator('.shell-account a')]});
}
async function addTax(call,name='GST 18',extra={}) {
  const {version}=await call('get','/api/v1/settings');
  const effectiveFrom=new Date(Date.now()+19800000).toISOString().slice(0,10);
  await call('post','/api/v1/settings/tax-rates',{version,categoryName:name,treatment:'taxable',rate:'18',effectiveFrom,sourceRef:'Synthetic',...extra});
}

test('non-GST seller creates, edits, archives and restores without tax fields or stock',async({page})=>{
  const {user}=await open(page);
  await expect(heading(page,'No active products yet')).toBeVisible();
  await link(page,'Add product').click();
  await expect(field(page,'name')).toBeVisible();
  for(const id of ['priceMode','taxCategoryId','hsnSac']) await expect(field(page,id)).toHaveCount(0);
  await submit(page);
  await expect(alert(page)).toBeFocused();
  await expect(alert(page)).toContainText('4 fields need attention');
  await fill(page,'tea-250',{price:'1,800'});
  await field(page,'category').fill('Tea');
  await field(page,'lowStockThreshold').fill('5');
  await submit(page);
  await expect(page.getByText('without commas or symbols')).toBeVisible();
  await field(page,'retailPrice').fill('1800.50');
  await submit(page);
  await expect(heading(page,'Assam Tea')).toBeVisible();
  await expect(value(page,'Retail price')).toHaveText('₹1,800.50');
  await expect(value(page,'Wholesale price')).toHaveText('₹1,800.50 · Same as retail');
  await expect(page.locator('pp-products')).not.toContainText(/GST|stock quantity|in stock/i);
  await link(page,'Edit product').click();
  await field(page,'type').selectOption('service');
  await expect(page.getByText('Saving removes the low-stock alert level')).toBeVisible();
  await field(page,'unit').selectOption('hour');
  await field(page,'wholesalePrice').fill('1500');
  await submit(page);
  await expect(value(page,'Wholesale price')).toHaveText('₹1,500.00');
  await link(page,'Edit product').click();
  await field(page,'type').selectOption('goods');
  await expect(field(page,'unit')).toHaveValue('');
  await expect(field(page,'unit').locator('option[value=hour]')).toHaveCount(0);
  await link(page,'Cancel').click();
  await btn(dialog(page),'Leave').click();
  await btn(page,'Archive').click();
  await btn(dialog(page),'Archive product').click();
  await expect(btn(page,'Restore')).toBeVisible();
  await expect(link(page,'Edit product')).toHaveCount(0);
  await page.locator('.back').click();
  await btn(page,'View archived').click();
  await link(page,'Assam Tea').click();
  await btn(page,'Restore').click();
  await btn(dialog(page),'Restore product').click();
  await expect(btn(page,'Archive')).toBeVisible();
  await link(page,'Activity').click();
  await expect(page.locator('.timeline h2')).toHaveText(['Product restored','Product archived','Product updated','Product created']);
  await expect(page.locator('.timeline')).toContainText('Low-stock alert level');
  await expect(page.locator('.timeline')).not.toContainText(/1500|1800|Assam|tea-250/);
  await persisted(user,([r,...rest],audit,receipts)=>{
    expect(rest.length).toBe(0);
    expect(r.version===4 && r.active && r.type==='service' && String(r.wholesalePrice)==='1500' && !('lowStockThreshold' in r)).toBe(true);
    expect(audit.length===4 && receipts.length===4).toBe(true);
  });
});

test('GST seller chooses a basis, confirms the first tax category and sees tax states',async({page})=>{
  const {user,call}=await open(page,{gst:true,path:'/products/new'});
  await expect(page.getByText('You have no tax categories yet.')).toBeVisible();
  await addTax(call);
  await page.reload();
  await fill(page,'A1');
  await submit(page);
  await expect(page.getByText('Choose whether your selling prices include GST.')).toBeVisible();
  await field(page,'priceMode').selectOption('inclusive');
  await field(page,'hsnSac').fill('9983');
  await submit(page);
  await expect(page.getByText('does not start with 99')).toBeVisible();
  await field(page,'hsnSac').fill('0902');
  await field(page,'taxCategoryId').selectOption({label:'GST 18 · 18%'});
  await submit(page);
  await expect(dialog(page)).toHaveAccessibleName('Use a tax category?');
  await expect(dialog(page)).toContainText('Restore archived products first');
  await capture(page,'tax-dialog');
  await btn(dialog(page),'Cancel').click();
  await persisted(user,rows=>expect(rows.length).toBe(0));
  await submit(page);
  await btn(dialog(page),'Continue').click();
  await expect(value(page,'Tax category')).toHaveText('GST 18 · 18%');
  await expect(value(page,'GST basis')).toHaveText('Includes GST');
  await capture(page,'detail-desktop');
  await page.goto('/products/new');
  await fill(page,'A2',{name:'Second'});
  await field(page,'priceMode').selectOption('exclusive');
  await field(page,'taxCategoryId').selectOption({label:'GST 18 · 18%'});
  await submit(page);
  await expect(heading(page,'Second')).toBeVisible();
  await page.goto('/products/new');
  await fill(page,'A3',{name:'Untaxed'});
  await field(page,'priceMode').selectOption('exclusive');
  await submit(page);
  await expect(value(page,'Tax category')).toHaveText('Tax not set');
  await page.goto('/products');
  await expect(row(page)).toHaveCount(3);
  await page.locator('[formcontrolname=taxStatus]').selectOption('notSet');
  await btn(page,'Apply').click();
  await expect(row(page)).toHaveCount(1);
  await expect(row(page)).toContainText('Untaxed');
  await page.goto('/settings/tax');
  await expect(page.getByText('If a product has a tax category')).toBeVisible();
});

test('repeated SKU keeps the draft and repeated barcode needs review',async({page})=>{
  const {user,add}=await open(page);
  await add('OLD-1',{barcode:'890100'});
  await link(page,'Add product').click();
  await fill(page,'old-1');
  await field(page,'barcode').fill('890100');
  await submit(page);
  await expect(alert(page)).toContainText('already used by another product');
  await expect(field(page,'sku')).toHaveAttribute('aria-invalid','true');
  await expect(field(page,'name')).toHaveValue('Assam Tea');
  await field(page,'sku').fill('NEW-1');
  await submit(page);
  await expect(dialog(page)).toHaveAccessibleName('Barcode already used');
  await expect(dialog(page)).toContainText('SKU OLD-1');
  await expect(btn(dialog(page),'Review entry')).toBeFocused();
  await capture(page,'barcode-dialog');
  await page.keyboard.press('Escape');
  await expect(btn(page,'Save product')).toBeFocused();
  await submit(page);
  await btn(dialog(page),'Save separately').click();
  await expect(heading(page,'Assam Tea')).toBeVisible();
  await link(page,'Activity').click();
  await expect(heading(page,'Repeated barcode confirmed')).toBeVisible();
  await persisted(user,rows=>expect(rows.map(r=>r.sku).sort()).toEqual(['NEW-1','OLD-1']));
});

test('used products lock type and unit, including when use begins during an edit',async({page})=>{
  const {user,add}=await open(page);
  const {resultId}=await add('USED');
  await page.goto('/products/'+resultId+'/edit');
  await field(page,'unit').selectOption('box');
  await field(page,'retailPrice').fill('200');
  // Intercept the reply only. The rule itself is covered by the backend suite.
  await page.route('**'+base+'/duplicate-check',r=>r.fulfill({status:409,json:{code:'PRODUCT_IN_USE'}}),{times:1});
  await submit(page);
  await expect(alert(page)).toContainText('type and unit can no longer change');
  await expect(field(page,'unit')).toBeDisabled();
  await expect(field(page,'unit')).toHaveValue('pack');
  await submit(page);
  await expect(value(page,'Retail price')).toHaveText('₹200.00');
  await page.route('**'+base+'/'+resultId,async r=>{
    const response=await r.fetch();
    await r.fulfill({response,json:{...await response.json(),used:true}});
  });
  await page.reload();
  await expect(page.getByText('Locked after first use')).toHaveCount(2);
  await persisted(user,([r])=>expect(r.unit==='pack' && r.version===2).toBe(true));
});

test('concurrent edits compare and reapply only the draft',async({page,context})=>{
  const {add}=await open(page,{gst:true});
  const {resultId}=await add('BOTH');
  await page.goto('/products/'+resultId+'/edit');
  await field(page,'retailPrice').fill('199');
  const other=await context.newPage();
  await other.goto('/products/'+resultId+'/edit');
  await field(other,'category').fill('Tea');
  await submit(other);
  await expect(value(other,'Category')).toHaveText('Tea');
  await submit(page);
  await expect(alert(page)).toContainText('Another change was saved');
  await btn(page,'Reapply my changes').click();
  await expect(field(page,'category')).toHaveValue('Tea');
  await expect(field(page,'retailPrice')).toHaveValue('199');
  await submit(page);
  await expect(value(page,'Retail price')).toHaveText('₹199.00');
  await link(page,'Edit product').click();
  await field(page,'name').fill('Unsaved draft');
  await btn(other,'Sign out').click();
  await expect(page).toHaveURL(/auth\/login/);
  await expect(page.locator('pp-products')).toHaveCount(0);
});

test('a lost save reply is checked, never sent again automatically',async({page})=>{
  const {user}=await open(page,{path:'/products/new'});
  await fill(page,'ONCE',{name:'Save once'});
  const keys=[];
  await page.route('**'+base,async r=>{
    if(r.request().method()!=='POST') return r.continue();
    keys.push(r.request().headers()['idempotency-key']);
    expect((await r.fetch()).status()).toBe(201);
    return r.abort('failed');
  });
  await submit(page);
  await expect(alert(page)).toContainText('Save result unknown');
  await expect(btn(page,'Save product')).toBeDisabled();
  await btn(page,'Check save result').click();
  await expect(heading(page,'Save once')).toBeVisible();
  expect(keys).toHaveLength(1);
  await persisted(user,rows=>expect(rows.length).toBe(1));
});

test('search, filters, paging and narrow layouts',async({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  const {add}=await open(page,{gst:true});
  for(let i=1;i<=27;i++) await add('SKU-'+String(i).padStart(2,'0'),{name:(i===1?'Alpha':'Sample')+' item '+String(i).padStart(2,'0'),
    ...(i===1?{barcode:'Ab-900',category:'Tea',wholesalePrice:'123456.5'}:{}),...(i===2?{type:'service',unit:'hour'}:{})});
  await page.reload();
  await expect(row(page)).toHaveCount(25);
  await expect(row(page).first()).toContainText('₹1,23,456.50');
  await expect(row(page).nth(1)).toContainText('Same as retail');
  await capture(page,'directory-desktop');
  await btn(page,'Next').click();
  await expect(row(page)).toHaveCount(2);
  await link(page,'Sample item 27').click();
  await page.goBack();
  await expect(row(page)).toHaveCount(2);
  const search=async(mode,term,count)=>{
    await page.getByLabel('Search by').selectOption(mode);
    await page.getByRole('searchbox').fill(term);
    await page.getByRole('searchbox').press('Enter');
    await expect(row(page)).toHaveCount(count);
  };
  await search('sku','sku-0',9);
  await search('barcode','Ab-900',1);
  await page.getByRole('searchbox').fill('');
  await btn(page,'Apply').click();
  await expect(alert(page)).toContainText('Enter the full barcode');
  await search('barcode','ab-900',0);
  await expect(heading(page,'No matching products')).toBeVisible();
  await btn(page,'Clear filters').click();
  await page.getByLabel('Category').fill('tea');
  await btn(page,'Apply').click();
  await expect(row(page)).toHaveCount(1);
  await btn(page,'Clear filters').click();
  await page.locator('[formcontrolname=type]').selectOption('service');
  await btn(page,'Apply').click();
  await expect(row(page)).toHaveCount(1);
  await btn(page,'Clear filters').click();
  await expect(row(page)).toHaveCount(25);
  for(const width of [1100,768,320]) {
    await page.setViewportSize({width,height:900});
    await fits(page);
    await capture(page,'directory-'+width);
  }
  await page.evaluate(()=>document.documentElement.style.fontSize='200%');
  await fits(page);
  await link(page,'Add product').click();
  await expect(field(page,'name')).toBeVisible();
  await field(page,'name').fill('மலர் '+'Example'.repeat(13));
  await submit(page);
  await fits(page);
  await page.evaluate(()=>document.documentElement.style.fontSize='');
  await capture(page,'form-320');
  await page.setViewportSize({width:1440,height:1000});
  await capture(page,'form-desktop');
});

test('signed-out navigation to a protected product form redirects to login',async({page})=>{
  await page.goto('/products/new');
  await expect(page).toHaveURL(/auth\/login/);
  await expect(page.locator('pp-products')).toHaveCount(0);
});

test('failed reads recover, other tenants stay hidden and session loss clears drafts',async({page,browser})=>{
  const {add}=await open(page);
  const {resultId}=await add('MINE',{name:'Private item'});
  const guest=await browser.newPage({baseURL:ORIGIN});
  try {
    await open(guest,{path:'/products/'+resultId});
    await expect(alert(guest)).toContainText('This product is unavailable.');
    await expect(guest.locator('body')).not.toContainText('Private item');
    await guest.route('**'+base+'/options',r=>r.fulfill({status:503,json:{code:'DATABASE_NOT_READY'}}),{times:1});
    await guest.goto('/products/new');
    await expect(alert(guest)).toContainText('Could not complete');
    await expect(field(guest,'name')).toHaveCount(0);
    await btn(guest,'Retry').click();
    await expect(field(guest,'name')).toBeVisible();
  } finally { await guest.close(); }
  await page.goto('/products/new');
  await fill(page,'GONE',{name:'Discarded draft'});
  await page.route('**'+base+'/duplicate-check',r=>r.fulfill({status:401,json:{code:'UNAUTHORIZED'}}));
  await submit(page);
  await expect(page).toHaveURL(/auth\/login/);
  await expect(page.locator('body')).not.toContainText('Discarded draft');
  expect(await page.evaluate(()=>[localStorage,sessionStorage].every(s=>!JSON.stringify(s).includes('Discarded draft')))).toBe(true);
});

test('registration, tax categories, products and customers stay consistent across modules',async({page})=>{
  // One address may confirm a password 20 times in 15 minutes, and the full suite uses that allowance.
  // Run this case alone so that it gets a new server. Keep the limit unchanged.
  test.skip(process.env.POINTPAL_037_JOURNEY!=='1','Run alone with POINTPAL_037_JOURNEY=1');
  const {user,call,add}=await open(page,{gst:true});
  await addTax(call);
  const options=await call('get',base+'/options');
  const {resultId}=await add('LOCK',{taxCategoryId:options.taxCategories[0].id,hsnSac:'0902'});
  const customer=await call('post','/api/v1/customers',{name:'Regular buyer',registrationType:'unregistered'});
  // An archived product still holds the lock.
  await page.goto('/products/'+resultId);
  await btn(page,'Archive').click();
  await btn(dialog(page),'Archive product').click();
  await expect(btn(page,'Restore')).toBeVisible();
  await page.goto('/settings/tax');
  await expect(page.getByText('If a product has a tax category')).toBeVisible();
  await expect(btn(page,'Edit registration')).toHaveCount(0);
  // Follow the guidance: restore, clear the category, then leave GST.
  await page.goto('/products/'+resultId);
  await btn(page,'Restore').click();
  await btn(dialog(page),'Restore product').click();
  await expect(btn(page,'Archive')).toBeVisible();
  await link(page,'Edit product').click();
  await field(page,'taxCategoryId').selectOption('');
  await submit(page);
  await expect(value(page,'Tax category')).toHaveText('Tax not set');
  await page.goto('/settings/tax');
  await btn(page,'Edit registration').click();
  await field(page,'registration').selectOption('unregistered');
  await btn(page,'Save changes').click();
  await field(page,'verify-current').fill(user.password);
  await btn(dialog(page),'Verify and save').click();
  await expect(page.getByText('Changes saved.',{exact:true})).toBeVisible();
  // GST details disappear from the screens but stay stored. Ordinary edits still work.
  await page.goto('/products/'+resultId+'/edit');
  await expect(field(page,'retailPrice')).toBeVisible();
  for(const id of ['priceMode','taxCategoryId','hsnSac']) await expect(field(page,id)).toHaveCount(0);
  await field(page,'retailPrice').fill('190');
  await submit(page);
  await expect(value(page,'Retail price')).toHaveText('₹190.00');
  await expect(page.locator('dl')).toHaveCount(3);
  await persisted(user,([r])=>expect(r.priceMode==='inclusive' && r.hsnSac==='0902' && !('taxCategoryId' in r) && r.version===5).toBe(true));
  await page.goto('/customers/'+customer.resultId);
  await expect(heading(page,'Regular buyer')).toBeVisible();
});

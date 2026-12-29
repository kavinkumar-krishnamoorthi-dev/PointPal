'use strict';
const {test,expect}=require('@playwright/test');
const {randomUUID}=require('node:crypto');
const {resolve}=require('node:path');
const {registerViaApi,ORIGIN}=require('./owner.cjs');
const {syntheticGstin}=require('../../../test-support/gstin.cjs');
const {settings,withDatabase}=require('./database.cjs');
const base='/api/v1/purchases', all=['registrationLock','startsStock','zeroCost'];
test.skip(!settings || process.env.POINTPAL_047_ISOLATED!=='1','Requires an isolated verified 010 fixture');
test.setTimeout(120000);
test.beforeEach(({page})=>{ page.setDefaultTimeout(10000); });
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const link=(p,name)=>p.getByRole('link',{name,exact:true});
const heading=(p,name)=>p.getByRole('heading',{name,exact:true});
const dialog=p=>p.getByRole('dialog');
const field=(p,id)=>p.locator('[id="'+id+'"]');
const at=(p,i,name)=>field(p,'lines.'+i+'.'+name);
const alert=p=>p.locator('pp-purchases [role=alert]');
const value=(p,label)=>p.locator('dl > div').filter({has:p.getByText(label,{exact:true})}).locator('dd');
const total=p=>p.locator('output');
const day=(offset=0)=>new Date(Date.now()+19800000+offset*86400000).toISOString().slice(0,10);
const taxed=(rate,claimable)=>({treatment:'taxable',rate,...(claimable===undefined?{}:{claimable})});

async function open(page,{gst=false,path='/purchases'}={}) {
  const loaded=page.waitForRequest(r=>/\/api\/v1\/(?:purchases|settings|suppliers)/.test(r.url()) && !!r.headers().authorization);
  const user=await registerViaApi(page,true,true,gst);
  await page.goto(path);
  const headers={Authorization:(await loaded).headers().authorization};
  await expect(page.locator('pp-purchases h1')).toBeVisible();
  const call=async(method,url,data)=>{
    const response=await page.request[method](url,{data,headers:{...headers,...(method==='get'?{}:{'Idempotency-Key':randomUUID()})}});
    expect(response.ok(),url+' '+response.status()).toBe(true);
    return response.json();
  };
  const product=async(sku,extra={})=>(await call('post','/api/v1/products',{sku,name:'Product '+sku,type:'goods',unit:'pack',retailPrice:'180',
    ...(gst?{priceMode:'inclusive'}:{}),...extra})).resultId;
  const supplier=async(name,extra={})=>(await call('post','/api/v1/suppliers',{name,registrationType:'unregistered',...extra})).resultId;
  const regular=(name,extra={})=>supplier(name,{registrationType:'regular',stateCode:'33',gstin:syntheticGstin('33'),...extra});
  const draft=async(supplierId,lines,extra={})=>(await call('post',base,{supplierId,billNumber:'B'+randomUUID().slice(0,8),billDate:day(-3),receivedDate:day(-3),
    priceMode:'exclusive',lines,...extra})).purchaseId;
  const post=async id=>{
    const r=await call('get',base+'/'+id+'/review');
    expect(r.problems).toEqual([]);
    await call('post',base+'/'+id+'/post',{version:r.version,supplierVersion:r.supplierVersion,totalMinor:r.totals.totalMinor,acknowledge:r.required});
    return id;
  };
  const posted=async(...args)=>post(await draft(...args));
  return {user,call,product,supplier,regular,draft,post,posted};
}
// Read stored rows independently of the API.
async function persisted(user,check) {
  return withDatabase(async db=>{
    const owner=await db.collection('users').findOne({emailNormalized:user.email},{projection:{_id:1}});
    const {_id:tenantId}=await db.collection('tenants').findOne({ownerId:owner._id},{projection:{_id:1}});
    const rows=name=>db.collection(name).find({tenantId}).sort({_id:1}).toArray();
    await check(await rows('purchases'),await rows('supplierPayments'),await rows('stockMovements'),await db.collection('settings').findOne({tenantId}));
  });
}
async function pick(page,id,text) {
  await field(page,id).fill(text);
  await field(page,id).press('Enter');
  await expect(field(page,id)).not.toHaveValue(text);
}
async function details(page,seller,number='INV 1') {
  await pick(page,'supplier',seller);
  await field(page,'billNumber').fill(number);
  await field(page,'billDate').fill(day(-3));
  await field(page,'receivedDate').fill(day(-2));
}
async function line(page,i,sku,quantity,price,rate) {
  await pick(page,'lines.'+i+'.product',sku);
  await at(page,i,'quantity').fill(quantity);
  await at(page,i,'unitPrice').fill(price);
  if(rate) { await at(page,i,'treatment').selectOption('taxable'); await at(page,i,'rate').fill(rate); }
}
async function fits(page) {
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
}
async function capture(page,file) {
  if(process.env.POINTPAL_049_CAPTURE!=='1') return;
  await page.screenshot({path:resolve(__dirname,'../../dist/049',file+'.png'),fullPage:!file.includes('dialog'),animations:'disabled',
    maskColor:'#bacade',mask:[page.locator('.shell-account a')]});
}

test('enter, review, post, pay, reverse and cancel a taxed bill',async({page})=>{
  await page.setViewportSize({width:1440,height:960});
  const {user,product,regular}=await open(page,{gst:true});
  await product('RICE',{unit:'kilogram',hsnSac:'1006'}); await product('FREIGHT',{type:'service',unit:'service'});
  await regular('Orchid Mills',{paymentDays:30});
  await expect(heading(page,'No purchase bills yet')).toBeVisible();
  await link(page,'Add purchase bill').click();
  await details(page,'orchid');
  await expect(field(page,'dueDate')).toHaveValue(day(27));
  await expect(page.getByText('PointPal can’t record bills with reverse charge or cess yet.')).toBeVisible();
  await line(page,0,'RICE','2.5','100.10','18');
  await expect(total(page)).toHaveText('₹295.29');
  await btn(page,'Add line').click();
  await expect(at(page,1,'product')).toBeFocused();
  await line(page,1,'FREIGHT','1','40','18');
  await expect(total(page)).toHaveText('₹342.49');
  await field(page,'paperTotal').fill('342');
  await btn(page,'Use a round-off of −₹0.49').click();
  await expect(page.getByText('The total matches the paper bill.')).toBeVisible();
  // The claim question starts without an answer, and the review asks for it.
  await expect(field(page,'claim')).toHaveValue('');
  await capture(page,'entry');
  await btn(page,'Save and review').click();
  await expect(heading(page,'Fix these before posting')).toBeVisible();
  await expect(btn(page,'Post bill')).toBeDisabled();
  await page.locator('.problems button').first().click();
  await expect(field(page,'claim')).toBeFocused();
  await expect(field(page,'claim')).toHaveAttribute('aria-invalid','true');
  await field(page,'claim').selectOption('yes');
  await btn(page,'Save and review').click();
  await expect(value(page,'Bill total')).toHaveText('₹342.00');
  await expect(value(page,'CGST')).toHaveText('₹26.12');
  await expect(value(page,'SGST')).toHaveText('₹26.12');
  await expect(page.getByRole('table',{name:'Effect on stock'})).toContainText('Not recorded');
  await capture(page,'review');
  await btn(page,'Post bill').click();
  await expect(dialog(page)).toContainText('you can’t change your GST registration, GSTIN, business state or shop state in PointPal');
  await capture(page,'lock-dialog');
  await btn(dialog(page),'Continue').click();
  await expect(dialog(page)).toContainText('These products have no stock recorded: Product RICE.');
  await btn(dialog(page),'Go back').click();
  await expect(btn(page,'Post bill')).toBeFocused();
  await persisted(user,(bills,_,moves,shop)=>{ expect([bills[0].status,moves.length,shop.firstFiscalUseAt]).toEqual(['draft',0,undefined]); });
  await btn(page,'Post bill').click();
  await btn(dialog(page),'Continue').click();
  await btn(dialog(page),'Post anyway').click();
  await expect(page.getByText('Bill posted.')).toBeVisible();
  await expect(value(page,'Still owed')).toHaveText('₹342.00');
  await expect(value(page,'Supplier when posted')).toContainText('Orchid Mills · Regular');
  await btn(page,'Record payment').click();
  await expect(heading(page,'Record payment')).toBeFocused();
  await btn(page,'Save payment').click();
  await expect(alert(page)).toBeFocused();
  await expect(alert(page)).toContainText('2 fields need attention');
  await field(page,'amount').fill('342.01');
  await expect(page.getByText('Enter no more than ₹342.00.')).toBeVisible();
  await field(page,'amount').fill('142');
  await field(page,'method').selectOption('UPI');
  await field(page,'reference').fill('REF 9');
  await btn(page,'Save payment').click();
  await expect(value(page,'Still owed')).toHaveText('₹200.00');
  await expect(page.locator('.cm-title .badge').first()).toHaveText('Part paid');
  await btn(page,'Cancel bill').click();
  await expect(alert(page)).toContainText('Reverse the payments on this bill first.');
  await page.getByRole('button',{name:/^Reverse payment of ₹142\.00/}).click();
  await field(page,'reason').fill('Wrong amount');
  await btn(page,'Reverse this payment').click();
  await expect(value(page,'Still owed')).toHaveText('₹342.00');
  await expect(page.getByRole('table',{name:'Payments'}).locator('tbody tr')).toHaveCount(2);
  await expect(page.getByRole('button',{name:/^Reverse payment/})).toHaveCount(0);
  await capture(page,'bill');
  await btn(page,'Cancel bill').click();
  await field(page,'reason').fill('Entered twice');
  await btn(page,'Cancel this bill').click();
  await expect(dialog(page)).toContainText('Ask your tax adviser if you already claimed GST on this bill.');
  await btn(dialog(page),'Keep bill').click();
  await expect(btn(page,'Cancel this bill')).toBeFocused();
  await btn(page,'Cancel this bill').click();
  await btn(dialog(page),'Cancel bill').click();
  await expect(heading(page,'Cancelled')).toBeVisible();
  await expect(value(page,'Reason')).toHaveText('Entered twice');
  await expect(btn(page,'Record payment')).toHaveCount(0);
  await persisted(user,(bills,payments,moves,shop)=>{
    expect(bills.map(b=>b.status)).toEqual(['cancelled']);
    expect(payments.map(p=>p.kind)).toEqual(['payment','reversal']);
    expect(moves.map(m=>m.kind)).toEqual(['purchase','purchaseCancellation']);
    expect(!!shop.firstFiscalUseAt).toBe(true);
  });
  await link(page,'Orchid Mills').click();
  await link(page,'Transactions').click();
  const rows=page.getByRole('table',{name:'Supplier transactions'}).locator('tbody tr');
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({hasText:'UPI'}).filter({hasText:'Payment'}).first()).toContainText('₹142.00');
  await expect(rows.last()).toContainText('+₹342.00');
  await capture(page,'supplier-transactions');
  await rows.last().getByRole('link').click();
  await expect(heading(page,'Bill INV 1')).toBeVisible();
  await page.goto('/inventory/history');
  await expect(link(page,'Purchase bill')).toBeVisible();
  await link(page,'Cancelled bill').click();
  await expect(heading(page,'Bill INV 1')).toBeVisible();
});

test('the running total equals the server total for every price basis and supplier',async({page})=>{
  const {product,regular,supplier,draft,call}=await open(page,{gst:true});
  const a=await product('A',{unit:'kilogram'}), b=await product('B');
  const near=await regular('Near'), far=await regular('Far',{stateCode:'07',gstin:syntheticGstin('07')}), farm=await supplier('Farm');
  for(const [seller,mode] of [[near,'exclusive'],[near,'inclusive'],[far,'exclusive'],[far,'inclusive'],[farm,'exclusive']]) {
    const gst=(...x)=>seller===farm?{}:{gst:taxed(...x)};
    const id=await draft(seller,[{productId:a,quantity:'3.333',unitPrice:'17.123456',discountMinor:'111',...gst('5',true)},
      {productId:b,quantity:'7',unitPrice:'0.99',...gst('18',true)},{productId:b,quantity:'1',unitPrice:'0.3',...gst('0.25',false)}],
      {priceMode:mode,billDiscountMinor:'101',roundOffMinor:-13});
    const minor=(await call('get',base+'/'+id)).totals.totalMinor;
    await page.goto('/purchases/'+id+'/edit');
    await expect(total(page)).toHaveText('₹'+minor.slice(0,-2)+'.'+minor.slice(-2));
    await expect(field(page,'roundOff')).toHaveValue('-0.13');
  }
  // The last supplier cannot charge GST, so none can be entered.
  await expect(at(page,0,'treatment')).toHaveCount(0);
  await expect(page.getByText('This supplier can’t charge GST')).toBeVisible();
});

test('a 100-line bill is entered with the keyboard alone',async({page})=>{
  test.setTimeout(300000);
  const {user,product,supplier}=await open(page);
  await product('KEY'); await supplier('Farm');
  await link(page,'Add purchase bill').click();
  await details(page,'farm','LONG 1');
  await at(page,0,'product').focus();
  for(let i=0;i<100;i++) {
    await expect(at(page,i,'product')).toBeFocused();
    await page.keyboard.type('KEY');
    await page.keyboard.press('Enter');
    await expect(at(page,i,'product')).toHaveValue('Product KEY');
    await page.keyboard.press('Enter');
    await expect(at(page,i,'quantity')).toBeFocused();
    await page.keyboard.type('2');
    // The price follows the quantity in the tab order.
    await page.keyboard.press('Tab');
    await expect(at(page,i,'unitPrice')).toBeFocused();
    await page.keyboard.type('1.5');
    await page.keyboard.press('Enter');
  }
  await expect(total(page)).toHaveText('₹300.00');
  await expect(btn(page,'Add line')).toBeDisabled();
  await btn(page,'Save draft').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await expect(page).toHaveURL(/\/purchases\/[a-f0-9]{24}\/edit$/);
  await btn(page,'Remove line 100').click();
  await btn(page,'Save and review').click();
  await expect(value(page,'Bill total')).toHaveText('₹297.00');
  await persisted(user,bills=>{ expect(bills.map(b=>[b.lines.length,b.version])).toEqual([[99,2]]); });
});

test('drafts survive incomplete entry, another tab and leaving',async({page,context})=>{
  const {product,regular}=await open(page);
  await product('TEA'); await regular('Orchid Mills');
  await link(page,'Add purchase bill').click();
  await btn(page,'Save draft').click();
  await expect(alert(page)).toBeFocused();
  await expect(page.getByText('Choose a supplier from the list.')).toBeVisible();
  await details(page,'Orchid');
  await btn(page,'Save draft').click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await line(page,0,'TEA','1','10');
  // A shop without GST may record a bill that shows none, and is never asked about claims.
  await at(page,0,'treatment').selectOption({label:'Not shown on the bill'});
  await expect(field(page,'claim')).toHaveCount(0);
  await page.locator('.back').click();
  await btn(dialog(page),'Stay').click();
  await expect(page).toHaveURL(/\/purchases\/[a-f0-9]{24}\/edit$/);
  await expect(at(page,0,'quantity')).toHaveValue('1');
  const other=await context.newPage();
  await other.goto(page.url());
  await field(other,'billNumber').fill('INV 2');
  await btn(other,'Save draft').click();
  await expect(other.getByText('Draft saved.')).toBeVisible();
  await btn(page,'Save draft').click();
  await expect(alert(page)).toContainText('saved somewhere else');
  await expect(page.getByText('Bill INV 2 from Orchid Mills')).toBeVisible();
  await btn(page,'Keep my entries').click();
  await btn(page,'Save draft').click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await btn(other,'Save draft').click();
  await btn(other,'Use the other version').click();
  await expect(field(other,'billNumber')).toHaveValue('INV 1');
  await expect(at(other,0,'quantity')).toHaveValue('1');
  await page.locator('.back').click();
  await expect(page.getByText('It has not changed your stock')).toBeVisible();
  await btn(page,'Discard draft').click();
  await btn(dialog(page),'Discard draft').click();
  await expect(page.getByText('Draft discarded.')).toBeVisible();
  await expect(heading(page,'No purchase bills yet')).toBeVisible();
});

test('review explains problems and a change before posting',async({page})=>{
  const {product,supplier,draft,call,posted}=await open(page);
  const pack=await product('PACK'), farm=await supplier('Farm');
  const first=await posted(farm,[{productId:pack,quantity:'2',unitPrice:'10'}],{billNumber:'SAME'});
  const id=await draft(farm,[{productId:pack,quantity:'1.5',unitPrice:'0'}],{billNumber:'same'});
  await page.goto('/purchases/'+id+'/review');
  await expect(page.locator('.problems li')).toHaveCount(2);
  await page.getByRole('button',{name:/^Fix: line 1,/}).click();
  await expect(at(page,0,'quantity')).toBeFocused();
  await at(page,0,'quantity').fill('1');
  await field(page,'billNumber').fill('DIFFERENT');
  await btn(page,'Save and review').click();
  await expect(value(page,'Bill total')).toHaveText('₹0.00');
  await expect(page.getByRole('table',{name:'Effect on stock'})).toContainText('₹6.666667 average');
  // The supplier changes after the review was shown.
  await call('patch','/api/v1/suppliers/'+farm,{version:1,name:'Farm North'});
  await btn(page,'Post bill').click();
  await btn(dialog(page),'Post at zero cost').click();
  await expect(alert(page)).toContainText('changed');
  await expect(page.getByText('from Farm North')).toBeVisible();
  await btn(page,'Post bill').click();
  await btn(dialog(page),'Post at zero cost').click();
  await expect(page.getByText('Bill posted.')).toBeVisible();
  await expect(btn(page,'Record payment')).toHaveCount(0);
  // Cancelling now names both values, because the average cost has moved.
  await page.goto('/purchases/'+first);
  await btn(page,'Cancel bill').click();
  await expect(page.getByText('The stock leaving is worth ₹13.333333, and the bill added ₹20.00.')).toBeVisible();
  await btn(page,'Keep bill').click();
  await call('post','/api/v1/inventory/adjustments',{productId:pack,kind:'decrease',quantity:'2',reason:'damaged',businessDate:day(),
    version:(await call('get','/api/v1/inventory/products/'+pack)).version});
  await btn(page,'Cancel bill').click();
  await expect(alert(page)).toContainText('Some of these goods have already left your stock, so this bill can’t be cancelled.');
});

test('an unknown result is checked and never sent again by itself',async({page})=>{
  const {user,product,supplier,posted}=await open(page);
  const pack=await product('PACK'), id=await posted(await supplier('Farm'),[{productId:pack,quantity:'2',unitPrice:'10'}]);
  await page.goto('/purchases/'+id);
  const keys=[];
  let lose=true;
  await page.route('**/payments',async route=>{
    if(route.request().method()!=='POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    if(keys.length===1) expect((await route.fetch()).status()).toBe(201);
    return lose?route.abort('failed'):route.continue();
  });
  const pay=async amount=>{
    await btn(page,'Record payment').click();
    await field(page,'amount').fill(amount);
    await field(page,'method').selectOption('cash');
    await btn(page,'Save payment').click();
    await expect(alert(page)).toContainText('Save result unknown');
    await expect(btn(page,'Save payment')).toBeDisabled();
  };
  await pay('5');
  await btn(page,'Check save result').click();
  await expect(value(page,'Still owed')).toHaveText('₹15.00');
  expect(keys).toHaveLength(1);
  await pay('6');
  await btn(page,'Check save result').click();
  await expect(alert(page)).toContainText('still unconfirmed');
  await page.locator('.back').click();
  await expect(dialog(page)).toContainText('Leave an unconfirmed save?');
  await btn(dialog(page),'Stay').click();
  lose=false;
  await btn(page,'Retry original request').click();
  await expect(value(page,'Still owed')).toHaveText('₹9.00');
  expect(keys.length===3 && keys[1]===keys[2]).toBe(true);
  await persisted(user,(_,payments)=>{ expect(payments.map(p=>String(p.amountMinor))).toEqual(['500','600']); });
});

test('tabs, filters, paging, narrow and enlarged layouts',async({page})=>{
  const {product,supplier,draft,posted,call}=await open(page);
  const pack=await product('PACK'), farm=await supplier('Farm'), mill=await supplier('Mill'), lines=[{productId:pack,quantity:'1',unitPrice:'10'}];
  await posted(farm,lines,{billNumber:'LATE',billDate:day(-9),dueDate:day(-1)});
  const gone=await posted(mill,lines,{billNumber:'GONE'}), {version}=await call('get',base+'/'+gone+'/cancellation');
  await call('post',base+'/'+gone+'/cancel',{version,date:day(),reason:'Mistake',valuationDifference:'0'});
  for(let i=0;i<25;i++) await draft(mill,[],{billNumber:'D'+String(i).padStart(2,'0')});
  await page.reload();
  const rows=page.getByRole('table',{name:'Purchase bills'}).locator('tbody tr');
  await expect(rows).toHaveCount(25);
  await btn(page,'Next').click();
  await expect(rows).toHaveCount(2);
  await link(page,'LATE').click();
  await expect(heading(page,'Bill LATE')).toBeVisible();
  await page.goBack();
  await expect(rows).toHaveCount(2);
  for(const [tab,count,text] of [['Drafts',25,'Draft'],['Owed',1,'Unpaid · Overdue'],['Overdue',1,'LATE'],['Cancelled',1,'GONE']]) {
    await btn(page,tab).click();
    await expect(rows).toHaveCount(count);
    await expect(rows.first()).toContainText(text);
    await expect(btn(page,tab)).toHaveAttribute('aria-current','true');
  }
  await btn(page,'All bills').click();
  await pick(page,'filter-supplier','far');
  await btn(page,'Apply').click();
  await expect(rows).toHaveCount(1);
  await btn(page,'Clear filters').click();
  await expect(rows).toHaveCount(25);
  await page.getByLabel('Bill number starts with').fill('d1');
  await btn(page,'Apply').click();
  await expect(rows).toHaveCount(10);
  await page.getByLabel('Bill date from').fill(day());
  await btn(page,'Apply').click();
  await expect(heading(page,'No matching bills')).toBeVisible();
  await btn(page,'Clear filters').click();
  await expect(rows).toHaveCount(25);
  await capture(page,'list');
  const id=await draft(mill,[{productId:pack,quantity:'1',unitPrice:'123456789.123456'}],{billNumber:'W'.repeat(50)});
  for(const [size,name] of [['100%','320'],['200%','zoom']]) {
    await page.setViewportSize({width:320,height:900});
    for(const path of ['','/new','/'+id,'/'+id+'/edit','/'+id+'/review','/'+gone]) {
      await page.goto('/purchases'+path);
      await expect(page.locator('pp-purchases .cm-panel').first()).toBeVisible();
      await expect(page.locator('pp-purchases [aria-busy=true]')).toHaveCount(0);
      await page.evaluate(x=>document.documentElement.style.fontSize=x,size);
      await fits(page);
      await capture(page,name+(path.replaceAll('/','-').replace(id,'draft').replace(gone,'cancelled') || '-list'));
    }
    await page.goto('/suppliers/'+mill+'/transactions');
    await expect(page.getByRole('table')).toBeVisible();
    await fits(page);
  }
});

test('session loss and another business show no private data',async({page,browser,context})=>{
  const {product,supplier,posted}=await open(page);
  const pack=await product('PACK'), id=await posted(await supplier('Private Farm'),[{productId:pack,quantity:'1',unitPrice:'10'}],{billNumber:'SECRET 1'});
  const guest=await browser.newPage({baseURL:ORIGIN});
  try {
    await open(guest,{path:'/purchases/'+id});
    for(const path of ['','/edit','/review']) {
      await guest.goto('/purchases/'+id+path);
      await expect(alert(guest)).toContainText('This bill is unavailable.');
      await expect(guest.locator('body')).not.toContainText(/SECRET|Private Farm/);
    }
    await guest.route('**/api/v1/purchases',r=>r.fulfill({status:503,json:{code:'SERVICE_UNAVAILABLE'}}),{times:1});
    await guest.goto('/purchases');
    await expect(alert(guest)).toContainText('Purchases are not available on this server right now.');
    await btn(guest,'Retry').click();
    await expect(heading(guest,'No purchase bills yet')).toBeVisible();
  } finally { await guest.close(); }
  await page.goto('/purchases/'+id);
  await btn(page,'Record payment').click();
  await field(page,'reference').fill('Unsaved private text');
  const other=await context.newPage();
  await other.goto('/purchases');
  await btn(other,'Sign out').click();
  await expect(page).toHaveURL(/auth\/login/);
  await expect(page.locator('body')).not.toContainText(/SECRET|Unsaved private text/);
  await page.goto('/purchases/new');
  await expect(page).toHaveURL(/auth\/login/);
});

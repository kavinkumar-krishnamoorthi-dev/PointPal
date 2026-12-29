import { HttpErrorResponse, provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { Subject } from 'rxjs';
import { Bill, billProblem, PurchasesApi } from '../../core/purchases/purchases-api';
import type { SupplierRegistration } from '../../core/suppliers/suppliers-api';
import { billForm, comparePaper, dropBlankLines, formField, gstField, lineForm, populate, problemField, roundMinor, runningTotal, serialize, validate } from './bill';
import { estimate, shareDiscount } from './calculation';
import { Choice, Picker } from './picker';
import { addDays, defaults, fromMinor, message, signedRupees, statusText, toMinor } from './shared';

const id='a'.repeat(24), other='b'.repeat(24), shop={registered:true,stateCode:'33'};
const seller=(registrationType:SupplierRegistration='regular',stateCode='33')=>({id,name:'Sample Mills',registrationType,stateCode});
const rice={id:other,name:'Rice',sku:'RICE',unit:'kilogram' as const};
function sample(registrationType?:SupplierRegistration,stateCode?:string) {
  const form=billForm(), line=lineForm('taxable');
  form.patchValue({supplier:seller(registrationType,stateCode),billNumber:' INV  7 ',billDate:'2026-12-01',receivedDate:'2026-12-02'});
  line.patchValue({product:rice,quantity:'2.5',unitPrice:'100.10',rate:'18'});
  form.controls.lines.push(line);
  return form;
}
describe('Purchase bill form',()=>{
  it('converts rupees and paise exactly',()=>{
    for(const [text,minor] of [['0','0'],['0.05','5'],['10','1000'],['10.5','1050'],['9999999999999.99','999999999999999']]) {
      expect(toMinor(text)).toBe(minor);
      expect(toMinor(fromMinor(minor))).toBe(minor);
    }
    expect(['-0.4','−0.40','1','0'].map(roundMinor)).toEqual([-40,-40,100,0]);
    expect(signedRupees('-12345678')).toBe('−₹1,23,456.78');
    expect(addDays('2027-12-31',60)).toBe('2028-02-29');
  });
  it('calculates totals like the server for both price bases and places of supply',()=>{
    const line=(quantity:string,unitPrice:string,rate:string,discount=0n)=>({quantity,unitPrice,rate,discount});
    expect(estimate([line('2.5','100.10','18')],0n,false,false)?.total).toBe(29529n);
    // Each half rounds up on its own within the state.
    expect(estimate([line('1','0.10','5')],0n,false,false)?.total).toBe(10n);
    expect(estimate([line('1','0.10','5')],0n,false,true)?.total).toBe(11n);
    expect(estimate([line('1','0.30','5')],0n,false,false)?.total).toBe(32n);
    expect(estimate([line('1','0.30','5')],0n,false,true)?.total).toBe(32n);
    expect(estimate([line('3','10','18',5n)],10n,true,false)?.total).toBe(2985n);
    expect(estimate([line('1','1','0',101n)],0n,false,false)).toBeUndefined();
    expect(estimate([line('1','1','0')],101n,false,false)).toBeUndefined();
    expect(shareDiscount(100n,[1n,1n,1n])).toEqual([34n,33n,33n]);
    expect(shareDiscount(0n,[0n,0n])).toEqual([0n,0n]);
  });
  it('shows no total until every used line is complete',()=>{
    const form=sample();
    expect(runningTotal(form,shop)?.total).toBe(29529n);
    form.controls.lines.push(lineForm('taxable'));
    expect(runningTotal(form,shop)?.total).toBe(29529n);
    form.controls.lines.at(1).patchValue({quantity:'1'});
    expect(runningTotal(form,shop)).toBeUndefined();
  });
  it('offers a round-off only within one rupee of the unrounded total',()=>{
    const form=sample(), compare=(paper:string)=>comparePaper(paper,runningTotal(form,shop));
    expect(compare('295')).toEqual({matches:false,lower:true,difference:'29',round:-29});
    expect(compare('296.29')?.round).toBe(100);
    expect(compare('296.30')?.round).toBeUndefined();
    form.controls.roundOff.setValue('-0.29');
    expect(compare('295')?.matches).toBe(true);
    // An existing round-off is replaced, not added to.
    expect(compare('295.29')).toEqual({matches:false,lower:false,difference:'29',round:0});
    expect(compare('')).toBeUndefined();
  });
  it('sends one claim answer for every taxed line, or one answer each',()=>{
    const form=sample();
    form.controls.lines.push(lineForm('exempt'));
    form.controls.lines.at(1).patchValue({product:rice,quantity:'1',unitPrice:'5',rate:'5',claimable:'yes'});
    const gst=()=>serialize(form,shop).lines.map(l=>l.gst);
    expect(gst()).toEqual([{treatment:'taxable',rate:'18'},{treatment:'exempt'}]);
    form.controls.claim.setValue('no');
    expect(gst()[0]).toEqual({treatment:'taxable',rate:'18',claimable:false});
    form.controls.claim.setValue('mixed');
    expect(gst()[0]).toEqual({treatment:'taxable',rate:'18'});
    form.controls.lines.at(0).controls.claimable.setValue('yes');
    expect(gst()[0]?.claimable).toBe(true);
    expect(serialize(form,{...shop,registered:false}).lines[0].gst).toEqual({treatment:'taxable',rate:'18'});
    expect(serialize(form,shop).billNumber).toBe('INV  7');
  });
  it('sends no GST for a supplier that cannot charge it',()=>{
    for(const type of ['composition','unregistered'] as const) {
      const form=sample(type);
      expect(serialize(form,shop).lines[0].gst).toBeUndefined();
      expect(runningTotal(form,shop)?.total).toBe(25025n);
    }
  });
  it('saves an incomplete draft but refuses what cannot be stored',()=>{
    const form=sample();
    form.controls.lines.at(0).patchValue({treatment:'',rate:''});
    expect(validate(form)).toEqual({});
    form.patchValue({supplier:null,billNumber:'',billDate:'',dueDate:'2026-01-01',roundOff:'1.01',billDiscount:'1,000'});
    form.controls.lines.at(0).patchValue({product:null,quantity:'1.2345',unitPrice:'-1',discount:'x'});
    expect(Object.keys(validate(form)).sort()).toEqual(['billDate','billDiscount','billNumber','lines.0.discount','lines.0.product',
      'lines.0.quantity','lines.0.unitPrice','roundOff','supplier']);
    form.patchValue({billDate:'2026-12-01'});
    expect(validate(form)['dueDate']).toContain('later date');
  });
  it('drops blank lines so that positions match the saved bill',()=>{
    const form=sample();
    form.controls.lines.insert(0,lineForm('taxable'));
    form.controls.lines.push(lineForm());
    dropBlankLines(form);
    expect(form.controls.lines.length).toBe(1);
    expect(form.controls.lines.at(0).controls.product.value).toBe(rice);
  });
  it('restores a saved draft without changing it',()=>{
    const line=(lineId:string,claimable?:boolean)=>({lineId,productId:other,sku:'RICE',name:'Rice',type:'goods' as const,unit:'kilogram' as const,
      quantity:'1',unitPrice:'20',discountMinor:'5',gst:{treatment:'taxable' as const,rate:'5',...(claimable===undefined?{}:{claimable})}});
    const saved=(lines:Bill['lines']):Bill=>({id,status:'draft',supplierId:id,supplierName:'Sample Mills',billNumber:'A1',billDate:'2026-12-01',receivedDate:'2026-12-01',
      priceMode:'inclusive',lines,billDiscountMinor:'50',roundOffMinor:-7,version:3,createdAt:'',updatedAt:''});
    for(const [claims,answer] of [[[true,true],'yes'],[[false],'no'],[[undefined],''],[[true,false],'mixed'],[[true,undefined],'mixed']] as const) {
      const form=billForm(), bill=saved(claims.map((c,i)=>line(String(i+1),c)));
      populate(form,bill,seller());
      expect(form.controls.claim.value).toBe(answer);
      expect(form.dirty).toBe(false);
      const sent=serialize(form,shop);
      expect(sent.lines.map(l=>l.gst?.claimable)).toEqual([...claims]);
      expect([sent.billDiscountMinor,sent.roundOffMinor,sent.lines[0].discountMinor,sent.dueDate]).toEqual(['50',-7,'5',undefined]);
    }
  });
  it('does not carry an automatic GST answer over to another supplier',()=>{
    const form=billForm();
    populate(form,{id,status:'draft',supplierId:id,supplierName:'Farm',billNumber:'A1',billDate:'2026-12-01',receivedDate:'2026-12-01',priceMode:'exclusive',version:1,createdAt:'',updatedAt:'',
      lines:[{lineId:'1',productId:other,sku:'RICE',name:'Rice',type:'goods',unit:'kilogram',quantity:'1',unitPrice:'20',gst:{treatment:'notCharged'}}]},seller('unregistered'));
    form.patchValue({supplier:seller()});
    expect(serialize(form,shop).lines[0].gst).toBeUndefined();
  });
  it('links each problem to the field that fixes it',()=>{
    expect(problemField({code:'QUANTITY',lineId:'3'})).toBe('lines.2.quantity');
    expect(problemField({code:'STOCK_DATE',lineId:'3'})).toBe('receivedDate');
    expect(problemField({code:'DISCOUNT'})).toBe('billDiscount');
    expect(problemField({code:'NO_LINES'})).toBe('lines');
    const form=sample(), line=form.controls.lines.at(0);
    expect(gstField(form,0)).toBe('claim');
    form.controls.claim.setValue('mixed');
    expect(gstField(form,0)).toBe('lines.0.claimable');
    line.controls.rate.setValue('');
    expect(gstField(form,0)).toBe('lines.0.rate');
    line.controls.treatment.setValue('');
    expect(gstField(form,0)).toBe('lines.0.treatment');
    expect(['supplierId','lines.4.productId','lines.4.discountMinor','lines.4.gst.rate','lines.4.gst'].map(formField))
      .toEqual(['supplier','lines.4.product','lines.4.discount','lines.4.rate','lines.4.treatment']);
  });
  it('names each bill status',()=>{
    expect(statusText({status:'draft'})).toBe('Draft');
    expect(statusText({status:'posted',state:'partial',overdue:true})).toBe('Part paid · Overdue');
    expect(statusText({status:'cancelled',state:'cancelled'})).toBe('Cancelled');
  });
});
describe('Record picker',()=>{
  const item:Choice={id,name:'Rice'};
  function setup() {
    const found=new Subject<Choice[]>(), search=jasmine.createSpy().and.returnValue(found);
    const f=TestBed.createComponent(Picker<Choice>), control=new FormControl<Choice|null>(null);
    Object.assign(f.componentInstance,{control,field:'pick',label:'Product',search});
    f.detectChanges();
    const enter=new KeyboardEvent('keydown',{key:'Enter',cancelable:true});
    return {picker:f.componentInstance,control,found,search,enter};
  }
  it('chooses the only match when a scanner presses Enter before results arrive',()=>{
    const {picker,control,found,search,enter}=setup();
    picker.type('89010');
    picker.key(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(search).toHaveBeenCalledOnceWith('89010');
    expect(control.value).toBeNull();
    found.next([item]);
    expect(control.value).toBe(item);
    expect(picker.text).toBe('Rice');
  });
  it('does not guess between matches, and clears the choice when the text changes',()=>{
    const {picker,control,found,enter}=setup();
    picker.type('ri');
    picker.key(enter);
    found.next([item,{id:other,name:'Rice flour'}]);
    expect(control.value).toBeNull();
    picker.pick(item);
    picker.type('Ric');
    expect(control.value).toBeNull();
    picker.leave();
    expect(picker.status).toContain('Nothing chosen yet');
    picker.ngOnDestroy();
  });
  it('ignores results for text that has changed',()=>{
    const {picker,control,found,enter}=setup();
    picker.type('rice');
    picker.key(enter);
    picker.type('wheat');
    found.next([item]);
    expect(control.value).toBeNull();
    picker.ngOnDestroy();
  });
});
describe('Purchase requests',()=>{
  let http:HttpTestingController, api:PurchasesApi;
  const root='/api/v1/purchases', receipt={kind:'purchase',resultId:id,purchaseId:id,version:1,changed:true}, key='k'.repeat(32);
  beforeEach(()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(withXhr()),provideHttpClientTesting()]});
    http=TestBed.inject(HttpTestingController);
    api=TestBed.inject(PurchasesApi);
  });
  afterEach(()=>http.verify());
  it('sends only the filters in use',()=>{
    api.list(defaults()).subscribe();
    http.expectOne(root).flush({items:[]});
    api.list({...defaults(),view:'owed',billNumber:' A/1 ',supplierId:id},'next').subscribe();
    const call=http.expectOne(r=>r.url===root && r.params.keys().length>0);
    expect(Object.fromEntries(call.request.params.keys().map(k=>[k,call.request.params.get(k)]))).toEqual({view:'owed',billNumber:'A/1',supplierId:id,cursor:'next'});
    call.flush({items:[]});
  });
  it('keeps keys in headers and checks identifiers',async()=>{
    const write=api.act(id,{action:'discard',body:{version:2}},key), post=http.expectOne(root+'/'+id+'/discard');
    expect(post.request.headers.get('Idempotency-Key')).toBe(key);
    expect(post.request.body).toEqual({version:2});
    post.flush(receipt);
    await write;
    const read=api.receipt(key), get=http.expectOne(root+'/receipt');
    expect(get.request.headers.get('Purchase-Receipt-Key')).toBe(key);
    get.flush(receipt);
    expect(await read).toEqual(receipt);
    expect(()=>api.detail('../settings')).toThrowError();
  });
  it('accepts only known field positions and never shows server text',()=>{
    const error=new HttpErrorResponse({status:400,error:{code:'VALIDATION_ERROR',message:'private',
      fieldErrors:[{field:'lines.12.gst.rate'},{field:'billDate'},{field:'lines.0.<b>'},{field:5},null]}});
    expect(billProblem(error).fields).toEqual(['lines.12.gst.rate','billDate']);
    expect(message(error)).not.toContain('private');
    expect(message(new HttpErrorResponse({status:409,error:{code:'PURCHASE_HAS_PAYMENTS'}}))).toBe('Reverse the payments on this bill first.');
  });
});

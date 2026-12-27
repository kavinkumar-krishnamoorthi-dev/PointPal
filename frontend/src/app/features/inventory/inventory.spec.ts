import { HttpErrorResponse, provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { InventoryApi, Stock, StockEntry } from '../../core/inventory/inventory-api';
import { commandKey } from '../../core/records/records-api';
import { stockText } from '../products/shared';
import { entryForm, serialize, validate } from './entry';
import { dateText, defaults, historyDefaults, listMessage, message, moneyChange, quantityChange, quantityText } from './shared';

const id='a'.repeat(24), today='2026-12-26';
const fresh:Stock={productId:id,sku:'TEA',name:'Tea',unit:'pack',recorded:false,low:false,active:true,version:0,firstEntry:true,registrationType:'regular'};
const held:Stock={...fresh,recorded:true,version:4,firstEntry:false,quantity:'5',averageCost:'10',value:'50',lastEntryDate:'2026-12-20'};
describe('Stock entry form',()=>{
  const filled=(patch:object)=>{
    const form=entryForm();
    form.patchValue({quantity:'5',unitCost:'10',businessDate:today,...patch});
    return form;
  };
  it('sends opening stock without a reason and zero without a cost',()=>{
    expect(serialize(filled({quantity:'5.0',unitCost:'10.50',note:'  Cafe\u0301 '}),fresh))
      .toEqual({productId:id,kind:'opening',quantity:'5',unitCost:'10.5',businessDate:today,version:0,acknowledge:[],note:'Café'});
    const zero=filled({quantity:'0.000',unitCost:''});
    expect(validate(zero,fresh,today)).toEqual({});
    expect(serialize(zero,fresh)).toEqual({productId:id,kind:'opening',quantity:'0',businessDate:today,version:0,acknowledge:[]});
  });
  it('never sends a hidden cost or reason',()=>{
    const form=filled({direction:'decrease',reason:'damaged',unitCost:'999'});
    expect(serialize(form,held)).toEqual({productId:id,kind:'decrease',quantity:'5',reason:'damaged',businessDate:today,version:4,acknowledge:[]});
    expect('reason' in serialize(form,fresh)).toBeFalse();
  });
  it('requires a type, a matching reason and a note for Other',()=>{
    expect(Object.keys(validate(filled({}),held,today))).toEqual(['direction']);
    expect(Object.keys(validate(filled({direction:'increase'}),held,today))).toEqual(['reason']);
    expect(Object.keys(validate(filled({direction:'increase',reason:'damaged'}),held,today))).toEqual(['reason']);
    expect(Object.keys(validate(filled({direction:'decrease',reason:'other',note:' '}),held,today))).toEqual(['note']);
    expect(validate(filled({direction:'decrease',reason:'other',note:'Gift'}),held,today)).toEqual({});
  });
  it('checks quantities, whole units, costs and dates',()=>{
    const issue=(patch:object,stock=held)=>Object.keys(validate(filled({direction:'increase',reason:'found',...patch}),stock,today));
    for (const quantity of ['','0','-1','1.2345','1,000','1e3','2.5']) expect(issue({quantity})).withContext(quantity).toEqual(['quantity']);
    expect(issue({quantity:'2.5'},{...held,unit:'kilogram'})).toEqual([]);
    for (const unitCost of ['','1.1234567','₹5']) expect(issue({unitCost})).withContext(unitCost).toEqual(['unitCost']);
    for (const businessDate of ['','2026-12-27','2026-12-19','1999-12-31']) expect(issue({businessDate})).withContext(businessDate).toEqual(['businessDate']);
    expect(issue({businessDate:'2026-12-20'})).toEqual([]);
  });
});
describe('Stock text',()=>{
  it('formats exact quantities, changes and dates',()=>{
    expect(['0','1234567','2.5','2.375','0.05'].map(v=>quantityText(v,'kilogram')))
      .toEqual(['0 kilogram','12,34,567 kilogram','2.5 kilogram','2.375 kilogram','0.05 kilogram']);
    expect(['-5','5','0'].map(v=>quantityChange(v,'pack'))).toEqual(['−5 pack','+5 pack','0 pack']);
    expect(moneyChange('-1234.5')).toBe('−₹1,234.50');
    expect(dateText('2026-01-05')).toContain('5 Jan 2026');
  });
  it('tells zero, not recorded and services apart on product screens',()=>{
    const text=(stock?:object)=>stockText({unit:'pack',stock} as never);
    expect([text({recorded:true,quantity:'0',low:true}),text({recorded:false,low:false}),text()]).toEqual(['0 pack','Not recorded','–']);
  });
  it('never shows server echoes',()=>{
    const error=(status:number,code?:string)=>new HttpErrorResponse({status,error:{code,message:'private'}});
    expect(message(error(409,'STALE_VERSION'))).toContain('Review your entry again');
    expect(listMessage(error(404))).toBe('Inventory is not available on this server yet.');
    for (const e of [error(422),error(500),error(409,'NEW_CODE')]) expect(message(e)).not.toContain('private');
  });
});
describe('Inventory requests',()=>{
  const root='/api/v1/inventory';
  let http:HttpTestingController, api:InventoryApi;
  beforeEach(()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(withXhr()),provideHttpClientTesting()]});
    http=TestBed.inject(HttpTestingController); api=TestBed.inject(InventoryApi);
  });
  afterEach(()=>http.verify());
  it('sends only the filters in use',()=>{
    const sent=(path:string)=>{
      const call=http.expectOne(r=>r.url===root+path);
      call.flush({items:[]});
      return Object.fromEntries(call.request.params.keys().map(k=>[k,call.request.params.get(k)]));
    };
    api.list({...defaults(),mode:'sku'}).subscribe();
    expect(sent('')).toEqual({});
    api.list({mode:'sku',term:' tea ',category:'Tea',stock:'zero'},'next').subscribe();
    expect(sent('')).toEqual({mode:'sku',term:'tea',category:'Tea',stock:'zero',cursor:'next'});
    api.history({...historyDefaults(),from:today},id).subscribe();
    expect(sent('/movements')).toEqual({from:today,productId:id});
  });
  it('keeps the key in headers and checks the same key',async()=>{
    const key=commandKey(), entry:StockEntry={productId:id,kind:'opening',quantity:'0',businessDate:today,version:0,acknowledge:[]};
    const save=api.save(entry,key), post=http.expectOne(root+'/adjustments');
    expect(post.request.headers.get('Idempotency-Key')).toBe(key);
    expect(post.request.body).toEqual(entry);
    post.flush({}); await save;
    const read=api.receipt(key), get=http.expectOne(root+'/receipt');
    expect(get.request.headers.get('Inventory-Receipt-Key')).toBe(key);
    get.flush({}); await read;
  });
});

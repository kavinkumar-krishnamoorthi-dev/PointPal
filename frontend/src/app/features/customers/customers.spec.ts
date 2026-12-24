import { provideHttpClient, withXhr, HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthSession } from '../../core/auth/auth-session';
import { CustomersApi, commandKey, Customer, Page, Summary } from '../../core/customers/customers-api';
import { Subject } from 'rxjs';
import { customerForm, changes, serialize, validate, populate, contactIssue, Block } from './profile';
import { DirectoryMemory, defaults, Pager, message } from './shared';

const buyer:Customer={id:'a'.repeat(24),name:'Sample',registrationType:'unregistered',
  active:true,version:4,createdAt:'',updatedAt:'',effectivePriceTier:'retail',creditDays:0,
  billingAddress:{country:'IN',city:'Sample',stateCode:'33',line1:'Sample road'}};
const tax='33'+'X'.repeat(5)+'0'.repeat(4)+'X1Z0';
describe('Customer forms',()=>{
  const enabled=new Set<Block>(['billingAddress']);
  it('omits absent fields and all server-owned fields, keeps normalized spelling and zero',()=>{
    const form=customerForm();
    form.patchValue({name:'  Cafe\u0301  ',creditDays:'0'});
    expect(serialize(form,new Set())).toEqual({name:'Café',registrationType:'unregistered',creditDays:0});
  });
  it('only patches changed fields, clearing optional data explicitly',()=>{
    const form=customerForm();
    populate(form,buyer);
    expect(changes(buyer,serialize(form,enabled))).toEqual({version:4});
    form.patchValue({creditDays:'',preferredPriceTier:'wholesale'});
    expect(changes(buyer,serialize(form,new Set()))).toEqual({version:4,billingAddress:null,creditDays:null,preferredPriceTier:'wholesale'});
  });
  it('leaves the tier inherited and restores inheritance by clearing a preference',()=>{
    const customer={...buyer,preferredPriceTier:'retail' as const};
    const form=customerForm();
    populate(form,customer);
    form.controls.preferredPriceTier.setValue('');
    expect(changes(customer,serialize(form,enabled))).toEqual({version:4,preferredPriceTier:null});
  });
  it('requires regular GSTIN and billing state agreement, never guesses shipping state',()=>{
    const form=customerForm();
    populate(form,buyer);
    form.patchValue({registrationType:'regular',stateCode:'07',gstin:tax});
    expect(Object.keys(validate(form,enabled))).toEqual(['gstin','billingAddress.stateCode']);
    form.patchValue({stateCode:'33',shippingAddress:{stateCode:'07',line1:'Other road',city:'Other'}});
    expect(validate(form,new Set(['billingAddress','shippingAddress']))).toEqual({});
    form.patchValue({registrationType:'unregistered'});
    expect(serialize(form,enabled).gstin).toBeUndefined();
  });
  it('validates optional PIN and whole-number credit limits',()=>{
    const form=customerForm();
    populate(form,buyer);
    for(const creditDays of ['-1','366','0.2','1e2']) {
      form.patchValue({creditDays,billingAddress:{postalCode:'012345'}});
      expect(Object.keys(validate(form,enabled))).toEqual(['creditDays','billingAddress.postalCode']);
    }
    form.patchValue({creditDays:'365',billingAddress:{postalCode:'600001'}});
    expect(validate(form,enabled)).toEqual({});
  });
  it('counts code points and rejects controls and invalid search terms',()=>{
    expect(contactIssue('name','😀'.repeat(200))).toBe('');
    expect(contactIssue('name','😀'.repeat(201))).toBeTruthy();
    expect(contactIssue('name','a\nb')).toBeTruthy();
    expect(contactIssue('phone','+91 98765 43210')).toBe('');
    expect(contactIssue('phone','123')).toBeTruthy();
    expect(contactIssue('gstin',tax.toLowerCase())).toBe('');
    expect(contactIssue('gstin','99'+tax.slice(2))).toBeTruthy();
  });
  it('never shows server echoes in error messages',()=>{
    expect(message(new HttpErrorResponse({status:400,error:{message:'private'}}))).not.toContain('private');
    expect(message(new HttpErrorResponse({status:404}))).toBe('This customer is unavailable.');
  });
});

describe('Customer requests',()=>{
  const state={phase:'authenticated',session:{tenantId:'tenant',userId:'owner',familyId:'one',onboardingStatus:'complete'}};
  let http:HttpTestingController;
  let api:CustomersApi;
  const root='/api/v1/customers';
  beforeEach(()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(withXhr()),provideHttpClientTesting(),DirectoryMemory,{provide:AuthSession,useValue:{state:()=>state}}]});
    http=TestBed.inject(HttpTestingController);
    api=TestBed.inject(CustomersApi);
  });
  afterEach(()=>http.verify());
  it('keeps phone search in the body and enforces exact sort',()=>{
    api.list({...defaults(),mode:'phone',term:'9876543210'},'cursor').subscribe();
    const call=http.expectOne(root+'/search');
    expect(call.request.method).toBe('POST');
    expect(call.request.urlWithParams).not.toContain('9876543210');
    expect(call.request.body).toEqual({status:'active',sort:'idAsc',mode:'phone',term:'9876543210',cursor:'cursor'});
    call.flush({items:[]});
  });
  it('sends browse and activity cursors only on the correct reads',()=>{
    api.list({...defaults(),status:'archived',registrationType:'regular'}).subscribe();
    const list=http.expectOne(r=>r.url===root);
    expect(list.request.params.get('registrationType')).toBe('regular');
    expect(list.request.params.get('status')).toBe('archived');
    list.flush({items:[]});
    api.activity(buyer.id,'cursor').subscribe();
    http.expectOne(root+'/'+buyer.id+'/activity?cursor=cursor').flush({items:[]});
  });
  it('binds review, restore and receipt lookup to a single key in headers only',async()=>{
    const key=commandKey();
    expect(key).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(key).not.toBe(commandKey());
    const intent={operation:'restore' as const,id:buyer.id,input:{version:4}};
    const review=api.review(intent,key);
    const check=http.expectOne(root+'/duplicate-check');
    expect(check.request.headers.get('Idempotency-Key')).toBe(key);
    expect(check.request.body).toEqual(intent);
    check.flush({level:'none',matches:[],more:false});
    await review;
    const write=api.save({intent,key,proof:'synthetic'});
    const post=http.expectOne(root+'/'+buyer.id+'/restore');
    expect(post.request.headers.get('Idempotency-Key')).toBe(key);
    expect(post.request.headers.get('Customer-Duplicate-Confirmation')).toBe('synthetic');
    expect(post.request.body).toEqual({version:4});
    const receipt={version:5,resultId:buyer.id,changed:true};
    post.flush(receipt);
    expect(await write).toEqual(receipt);
    const read=api.receipt(key);
    const get=http.expectOne(root+'/receipt');
    expect(get.request.headers.get('Customer-Receipt-Key')).toBe(key);
    get.flush(receipt);
    expect(await read).toEqual(receipt);
  });
  it('rejects path substitution before issuing requests',()=>{
    expect(()=>api.detail('../settings')).toThrow();
    expect(()=>api.activity('receipt')).toThrow();
  });
  it('cancels superseded requests, ignores stale results and discards session data',()=>{
    const memory=TestBed.inject(DirectoryMemory);
    const reads=[new Subject<Page<Summary>>(),new Subject<Page<Summary>>()];
    let n=0;
    const pager=TestBed.runInInjectionContext(()=>new Pager<Summary>([],()=>reads[n++]));
    pager.load(); pager.load();
    expect(reads[0].observed).toBeFalse();
    reads[0].next({items:[buyer]});
    expect(pager.items).toEqual([]);
    state.session.familyId='other';
    reads[1].next({items:[buyer]});
    expect(pager.items).toEqual([]);
  });
});

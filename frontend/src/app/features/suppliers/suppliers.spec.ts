import { HttpErrorResponse, provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Supplier, SuppliersApi } from '../../core/suppliers/suppliers-api';
import { changes, populate, serialize, supplierForm, validate } from './profile';
import { defaults, message, rupees } from './shared';

const seller:Supplier={id:'a'.repeat(24),name:'Sample',registrationType:'unregistered',active:true,version:4,createdAt:'',updatedAt:'',
  paymentDays:0,outstandingMinor:'0',overdueMinor:'0',address:{country:'IN',city:'Sample',stateCode:'33',line1:'Sample road'}};
const tax='33'+'X'.repeat(5)+'0'.repeat(4)+'X1Z0';
describe('Supplier forms',()=>{
  it('omits blank fields, keeps zero payment days and never sends amounts',()=>{
    const form=supplierForm();
    form.patchValue({name:'  Cafe\u0301  ',paymentDays:'0'});
    expect(serialize(form,false)).toEqual({name:'Café',registrationType:'unregistered',paymentDays:0});
    populate(form,seller);
    expect(Object.keys(serialize(form,true)).sort()).toEqual(['address','name','paymentDays','registrationType']);
  });
  it('patches only changed fields and clears with null',()=>{
    const form=supplierForm();
    populate(form,seller);
    expect(changes(seller,serialize(form,true))).toEqual({version:4});
    form.patchValue({paymentDays:'',phone:'98765 43210'});
    expect(changes(seller,serialize(form,false))).toEqual({version:4,address:null,paymentDays:null,phone:'98765 43210'});
  });
  it('requires GSTIN and state for regular and composition, and one state throughout',()=>{
    for(const registrationType of ['regular','composition'] as const) {
      const form=supplierForm();
      populate(form,seller);
      form.patchValue({registrationType});
      expect(Object.keys(validate(form,true))).toEqual(['stateCode','gstin']);
      form.patchValue({stateCode:'07',gstin:tax});
      expect(Object.keys(validate(form,true))).toEqual(['gstin','address.stateCode']);
      form.patchValue({stateCode:'33',gstin:tax.toLowerCase()});
      expect(validate(form,true)).toEqual({});
      expect(serialize(form,true).gstin).toBe(tax);
    }
  });
  it('limits payment days to whole numbers up to 365',()=>{
    const form=supplierForm();
    populate(form,seller);
    for(const paymentDays of ['-1','366','0.2','1e2']) {
      form.patchValue({paymentDays});
      expect(Object.keys(validate(form,true))).toEqual(['paymentDays']);
    }
  });
  it('shows paise text exactly in Indian grouping',()=>{
    for(const [minor,text] of [['0','₹0.00'],['7','₹0.07'],['70','₹0.70'],['12345683','₹1,23,456.83'],['11999999999999989','₹11,99,99,99,99,99,999.89']])
      expect(rupees(minor)).toBe(text);
  });
  it('never shows server echoes in messages',()=>{
    expect(message(new HttpErrorResponse({status:400,error:{message:'private'}}))).not.toContain('private');
    expect(message(new HttpErrorResponse({status:503}))).toContain('not available on this server');
  });
});
describe('Supplier requests',()=>{
  let http:HttpTestingController, api:SuppliersApi;
  const root='/api/v1/suppliers';
  beforeEach(()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(withXhr()),provideHttpClientTesting()]});
    http=TestBed.inject(HttpTestingController);
    api=TestBed.inject(SuppliersApi);
  });
  afterEach(()=>http.verify());
  it('sends search terms only in the body',()=>{
    api.list({...defaults(),mode:'gstin',term:tax},'cursor').subscribe();
    const call=http.expectOne(root+'/search');
    expect(call.request.urlWithParams).not.toContain(tax);
    expect(call.request.body).toEqual({status:'active',sort:'idAsc',mode:'gstin',term:tax,cursor:'cursor'});
    call.flush({items:[]});
  });
  it('uses the supplier confirmation and receipt headers',async()=>{
    const write=api.save({intent:{operation:'restore',id:seller.id,input:{version:4}},key:'k'.repeat(32),proof:'synthetic'});
    const post=http.expectOne(root+'/'+seller.id+'/restore'), receipt={resultId:seller.id,version:5,changed:true};
    expect(post.request.headers.get('Supplier-Duplicate-Confirmation')).toBe('synthetic');
    post.flush(receipt);
    expect(await write).toEqual(receipt);
    const read=api.receipt('k'.repeat(32)), get=http.expectOne(root+'/receipt');
    expect(get.request.headers.get('Supplier-Receipt-Key')).toBe('k'.repeat(32));
    get.flush(receipt);
    await read;
  });
});

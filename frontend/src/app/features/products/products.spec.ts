import { HttpErrorResponse, provideHttpClient, withXhr } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Product, ProductOptions, ProductsApi } from '../../core/products/products-api';
import { commandKey } from '../../core/records/records-api';
import { changes, populate, productForm, searchIssue, serialize, validate } from './profile';
import { defaults, inr, listMessage, message, taxText } from './shared';

const tax='b'.repeat(24);
const tea:Product={id:'a'.repeat(24),name:'Tea',sku:'TEA-250',type:'goods',unit:'pack',retailPrice:'180.5',effectiveWholesalePrice:'180.5',
  priceMode:'inclusive',hsnSac:'0902',lowStockThreshold:'5',taxCategory:{id:tax,name:'GST 5',status:'active',treatment:'taxable',rate:'5'},
  active:true,used:false,version:3,createdAt:'',updatedAt:''};
const options:ProductOptions={registrationType:'regular',defaultPriceMode:'exclusive',taxCategoryAssigned:false,units:['pack'],
  categories:[],moreCategories:false,taxCategories:[],moreTaxCategories:false};
describe('Product forms',()=>{
  const filled=()=>{ const form=productForm(); populate(form,tea); return form; };
  it('keeps exact decimals and omits absent and seller-hidden fields',()=>{
    const form=productForm();
    form.patchValue({name:'  Cafe\u0301 ',sku:' tea   1 ',unit:'pack',retailPrice:'9999999999.999900',wholesalePrice:'0.10',priceMode:'inclusive',hsnSac:'0902'});
    expect(serialize(form,false)).toEqual({name:'Café',sku:'tea 1',type:'goods',unit:'pack',retailPrice:'9999999999.9999',wholesalePrice:'0.1'});
    expect(serialize(form,true).priceMode).toBe('inclusive');
  });
  it('patches only real changes and clears with null',()=>{
    const form=filled();
    form.patchValue({retailPrice:'180.500'});
    expect(changes(tea,serialize(form,true),true)).toEqual({version:3});
    form.patchValue({taxCategoryId:'',lowStockThreshold:'',wholesalePrice:'170'});
    expect(changes(tea,serialize(form,true),true)).toEqual({version:3,wholesalePrice:'170',taxCategoryId:null,lowStockThreshold:null});
  });
  it('never touches hidden GST values except a code invalidated by a type change',()=>{
    const form=filled();
    expect(changes(tea,serialize(form,false),false)).toEqual({version:3});
    form.patchValue({type:'service',unit:'hour'});
    expect(changes(tea,serialize(form,false),false)).toEqual({version:3,type:'service',unit:'hour',lowStockThreshold:null,hsnSac:null});
  });
  it('starts a new product from the Settings basis and never invents one',()=>{
    const form=productForm();
    populate(form,undefined,options);
    expect(form.getRawValue().priceMode).toBe('exclusive');
    populate(form,undefined,{...options,defaultPriceMode:undefined});
    form.patchValue({name:'A',sku:'A',unit:'pack',retailPrice:'0'});
    expect(Object.keys(validate(form,true))).toEqual(['priceMode']);
    expect(validate(form,false)).toEqual({});
  });
  it('locks type and unit after use and unlocks them for another product',()=>{
    const form=productForm();
    populate(form,{...tea,used:true});
    expect(form.controls.type.disabled && form.controls.unit.disabled).toBeTrue();
    expect(serialize(form,true).unit).toBe('pack');
    populate(form,tea);
    expect(form.controls.type.enabled).toBeTrue();
  });
  it('rejects malformed codes, amounts and units for the chosen type',()=>{
    const form=filled();
    const invalid=(patch:Record<string,string>)=>{ populate(form,tea); form.patchValue(patch); return Object.keys(validate(form,true)); };
    for (const v of ['1,000','₹5','1e3','-1','01','1.1234567','10000000000','.5']) expect(invalid({retailPrice:v})).withContext(v).toEqual(['retailPrice']);
    for (const v of ['-A','A-','A*B','','A'.repeat(65)]) expect(invalid({sku:v})).withContext(v).toEqual(['sku']);
    expect(invalid({barcode:'89 01'})).toEqual(['barcode']);
    expect(invalid({unit:'hour'})).toEqual(['unit']);
    expect(invalid({hsnSac:'9983'})).toEqual(['hsnSac']);
    expect(invalid({type:'service',hsnSac:'998311'})).toEqual([]);
    expect(invalid({lowStockThreshold:'1.2345'})).toEqual(['lowStockThreshold']);
  });
  it('requires a full barcode and accepts literal SKU prefixes',()=>{
    expect(searchIssue({mode:'barcode',term:' ',category:''})).toBeTruthy();
    expect(searchIssue({mode:'sku',term:'tea-',category:''})).toBe('');
    expect(searchIssue({mode:'sku',term:'(.*)',category:''})).toBeTruthy();
  });
  it('shows Indian digit groups without rounding, and plain tax states',()=>{
    expect(['0','180.5','1234567','9999999999.999999','1000'].map(inr)).toEqual(['₹0.00','₹180.50','₹12,34,567.00','₹9,99,99,99,999.999999','₹1,000.00']);
    expect(taxText()).toBe('Tax not set');
    expect(taxText({id:tax,name:'Old',status:'retired'})).toContain('retired');
    expect(taxText(tea.taxCategory)).toBe('GST 5 · 5%');
  });
  it('never shows server echoes in error messages',()=>{
    expect(message(new HttpErrorResponse({status:409,error:{code:'PRODUCT_SKU_EXISTS',message:'private'}}))).toContain('archived');
    expect(message(new HttpErrorResponse({status:404}))).toBe('This product is unavailable.');
    expect(listMessage(new HttpErrorResponse({status:404}))).toBe('Products are not available on this server yet.');
    expect(message(new HttpErrorResponse({status:400,error:{message:'private'}}))).not.toContain('private');
  });
});
describe('Product requests',()=>{
  const root='/api/v1/products';
  let http:HttpTestingController, api:ProductsApi;
  beforeEach(()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(withXhr()),provideHttpClientTesting()]});
    http=TestBed.inject(HttpTestingController); api=TestBed.inject(ProductsApi);
  });
  afterEach(()=>http.verify());
  it('sends mode with a term only and sort for browsing and name search only',()=>{
    const sent=(patch:object)=>{
      api.list({...defaults(),...patch}).subscribe();
      const call=http.expectOne(r=>r.url===root);
      call.flush({items:[]});
      return Object.fromEntries(call.request.params.keys().map(k=>[k,call.request.params.get(k)]));
    };
    expect(sent({mode:'sku'})).toEqual({status:'active',sort:'nameAsc'});
    expect(sent({mode:'sku',term:' tea '})).toEqual({status:'active',mode:'sku',term:'tea'});
    expect(sent({term:'tea',type:'goods',category:'Tea',taxStatus:'notSet'}))
      .toEqual({status:'active',sort:'nameAsc',mode:'name',term:'tea',type:'goods',category:'Tea',taxStatus:'notSet'});
  });
  it('uses product headers for the key, confirmation and receipt',async()=>{
    const key=commandKey(), intent={operation:'update' as const,id:tea.id,input:{version:3,name:'New'}};
    const write=api.save({intent,key,proof:'synthetic'});
    const patch=http.expectOne(root+'/'+tea.id);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.headers.get('Product-Duplicate-Confirmation')).toBe('synthetic');
    expect(patch.request.headers.get('Idempotency-Key')).toBe(key);
    const receipt={resultId:tea.id,version:4,changed:true};
    patch.flush(receipt);
    expect(await write).toEqual(receipt);
    const read=api.receipt(key), get=http.expectOne(root+'/receipt');
    expect(get.request.headers.get('Product-Receipt-Key')).toBe(key);
    get.flush(receipt);
    await read;
  });
});

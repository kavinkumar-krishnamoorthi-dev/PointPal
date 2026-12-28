import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Location } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { map } from 'rxjs/operators';
import { ProductsApi, ProductSummary } from '../../core/products/products-api';
import { Bill, billProblem, BillTreatment } from '../../core/purchases/purchases-api';
import { SettingsApi } from '../../core/settings/settings-api';
import { SuppliersApi, SupplierSummary } from '../../core/suppliers/suppliers-api';
import { defaults as productQuery, unitNames } from '../products/shared';
import type { Errors } from '../records/editor';
import { Field } from '../records/field';
import { types } from '../records/party';
import { defaults as supplierQuery } from '../suppliers/shared';
import { billForm, chargesGst, comparePaper, dropBlankLines, formField, gstField, lineForm, maxLines, PickedProduct, PickedSupplier, populate,
  problemField, problemText, roundText, runningTotal, Running, serialize, Shop, validate } from './bill';
import { CommandNotice, CommandPage } from './command-page';
import { Picker } from './picker';
import { addDays, indiaToday, message, signedRupees, treatmentNames, validDate } from './shared';

@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule,Field,Picker,CommandNotice],
  changeDetection:ChangeDetectionStrategy.Eager,templateUrl:'./edit-page.html'
})
export class EditPage extends CommandPage {
  private readonly products=inject(ProductsApi);
  private readonly suppliers=inject(SuppliersApi);
  private readonly settings=inject(SettingsApi);
  private readonly location=inject(Location);
  readonly form=billForm();
  readonly maxLines=maxLines;
  readonly signedRupees=signedRupees;
  readonly roundText=roundText;
  readonly bases={exclusive:'Without GST',inclusive:'With GST included'};
  readonly claims={'':'Choose',yes:'Yes, all of it',no:'No',mixed:'Different for some lines'};
  readonly lineClaims={'':'Choose',yes:'Can claim',no:'Can’t claim'};
  treatments:Record<string,string>={};
  shop?:Shop;
  version=0;
  ready=false;
  errors:Errors={};
  running?:Running;
  latest?:Bill;
  private autoDue='';

  readonly findProduct=(term:string)=>{
    const query={...productQuery(),term}, pick=(p:ProductSummary):PickedProduct=>({id:p.id,name:p.name,sku:p.sku,unit:p.unit});
    const modes=['name',...(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,63}$/.test(term)?['sku']:[]),...(/^\d{8,14}$/.test(term)?['barcode']:[])] as (typeof query.mode)[];
    return forkJoin(modes.map(mode=>this.products.list({...query,mode}))).pipe(map(pages=>{
      // An exact code comes before products whose name starts the same way.
      const found=new Map([...pages].reverse().flatMap(p=>p.items).map(p=>[p.id,pick(p)]));
      return [...found.values()];
    }));
  };
  readonly productDetail=(p:PickedProduct)=>'SKU '+p.sku+' · '+unitNames[p.unit];
  readonly findSupplier=(term:string)=>this.suppliers.list({...supplierQuery(),term}).pipe(map(page=>page.items.map(this.pickSupplier)));
  private readonly pickSupplier=(s:SupplierSummary):PickedSupplier=>({id:s.id,name:s.name,registrationType:s.registrationType});
  readonly supplierDetail=(s:PickedSupplier)=>types[s.registrationType];

  constructor() {
    super();
    const {supplier,billDate}=this.form.controls;
    supplier.valueChanges.pipe(takeUntilDestroyed()).subscribe(s=>{ if (s && !this.busy) void this.complete(s); });
    billDate.valueChanges.pipe(takeUntilDestroyed()).subscribe(()=>this.fillDue());
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(()=>{
      this.recalculate();
      if (this.busy) return;
      if (this.count) this.errors=validate(this.form);
      if (!this.latest) this.error='';
      this.success='';
    });
    this.start();
  }
  get lines() { return this.form.controls.lines.controls; }
  get gst() { return chargesGst(this.form); }
  get hasTaxable() { return this.gst && this.lines.some(l=>l.controls.treatment.value==='taxable'); }
  get asksClaim() { return !!this.shop?.registered && this.hasTaxable; }
  get count() { return Object.keys(this.errors).length; }
  get paper() { return comparePaper(this.form.controls.paperTotal.value,this.running); }
  protected get draft() { return this.ready && (this.form.dirty || !!this.latest); }

  protected reset() {
    this.form.controls.lines.clear({emitEvent:false});
    this.form.reset({receivedDate:indiaToday()});
    this.errors={}; this.latest=this.running=undefined; this.version=0; this.ready=false; this.autoDue='';
  }
  async load() {
    const loaded=await this.fetch('Loading bill…',async live=>{
      const [settings,bill]=await Promise.all([this.settings.read(),this.id?this.api.detail(this.id):undefined]);
      if (!live()) return;
      if (bill && bill.status!=='draft') { void this.router.navigate(['/purchases',this.id],{replaceUrl:true}); return; }
      const supplier=bill && await this.suppliers.detail(bill.supplierId);
      if (!live()) return;
      this.shop={registered:settings.registrationType==='regular',stateCode:settings.outlet.address.stateCode};
      const {notCharged,...rest}=treatmentNames;
      this.treatments={'':'Choose',...rest,...(this.shop.registered?{}:{notCharged:'Not shown on the bill'})};
      if (bill && supplier) this.show(bill,{id:supplier.id,name:supplier.name,registrationType:supplier.registrationType,
        stateCode:supplier.stateCode,paymentDays:supplier.paymentDays});
      else this.addLine(false);
      this.ready=true;
    });
    if (loaded && this.ready) { this.recalculate(); this.showProblem(); }
  }
  private show(bill:Bill,supplier:PickedSupplier) {
    this.version=bill.version;
    // Keep a saved due date. Only a date that PointPal filled in follows later changes.
    this.autoDue=bill.dueDate && supplier.paymentDays!==undefined && bill.dueDate===addDays(bill.billDate,supplier.paymentDays)?bill.dueDate:'-';
    populate(this.form,bill,supplier);
    if (!this.lines.length) this.addLine(false);
    this.form.markAsPristine();
  }
  private showProblem() {
    const found=this.memory.problem;
    this.memory.problem=undefined;
    if (!found || found.id!==this.id) return;
    let field=problemField(found.problem);
    if (found.problem.code==='GST') field=gstField(this.form,Number(found.problem.lineId)-1);
    this.errors={[field]:problemText(found.problem)};
    this.focusField(field==='lines'?'add-line':field);
  }
  // The list shows less than the supplier record. State and payment days affect this bill.
  private async complete(s:PickedSupplier) {
    if (s.stateCode===undefined && s.paymentDays===undefined) {
      const n=this.generation, control=this.form.controls.supplier;
      try {
        const {id,name,registrationType,stateCode,paymentDays}=await this.suppliers.detail(s.id);
        if (!this.live(n) || control.value?.id!==id) return;
        control.setValue({id,name,registrationType,stateCode,paymentDays},{emitEvent:false});
      } catch(e) { if (this.live(n)) { this.memory.check(e); control.setValue(null); this.errors={supplier:'Supplier details could not be loaded. Choose the supplier again.'}; } return; }
    }
    this.fillDue(); this.recalculate();
  }
  private fillDue() {
    const {supplier,billDate,dueDate}=this.form.controls, days=supplier.value?.paymentDays;
    if (this.busy || dueDate.value!==this.autoDue) return;
    this.autoDue=days!==undefined && validDate(billDate.value)?addDays(billDate.value,days):'';
    if (dueDate.value!==this.autoDue) dueDate.setValue(this.autoDue);
  }
  override async canLeave() {
    const leave=await super.canLeave();
    // The router puts back the address it started from, which is the empty form for a new draft.
    if (!leave && this.id) setTimeout(()=>{ if (this.live()) this.location.replaceState('/purchases/'+this.id+'/edit'); });
    return leave;
  }
  private recalculate() { this.running=this.shop && runningTotal(this.form,this.shop); }
  addLine(focus=true) {
    const {lines}=this.form.controls;
    if (lines.length>=maxLines) return;
    // Most lines on a taxed bill are taxed. The rate is still typed each time.
    const last=lines.length?lines.at(-1).controls.treatment.value:'';
    lines.push(lineForm(last==='taxable'?last:''),{emitEvent:focus});
    if (focus) { lines.markAsDirty(); this.focusField('lines.'+(lines.length-1)+'.product'); }
  }
  removeLine(index:number) {
    const {lines}=this.form.controls;
    this.errors={};
    lines.removeAt(index); lines.markAsDirty();
    if (!lines.length) this.addLine(false);
    this.focusField('lines.'+Math.min(index,lines.length-1)+'.product');
  }
  // Enter moves through the bill instead of saving it.
  next(e:Event,index:number) {
    if (!(e.target instanceof HTMLInputElement) || e.defaultPrevented) return;
    e.preventDefault();
    if (e.target.id.endsWith('.product')) this.focusField('lines.'+index+'.quantity');
    else if (index<this.lines.length-1) this.focusField('lines.'+(index+1)+'.product');
    else if (this.lines[index].controls.product.value) this.addLine();
  }
  useRound(minor:number) {
    const c=this.form.controls.roundOff;
    c.setValue(minor?roundText(minor):''); c.markAsDirty();
    this.focusField('roundOff');
  }
  async save(review=false) {
    if (this.locked || this.latest || !this.shop) return;
    dropBlankLines(this.form);
    this.errors=validate(this.form);
    if (this.count) {
      if (!this.lines.length) this.addLine(false);
      this.recalculate(); this.alert('Correct the highlighted fields.');
      return;
    }
    const input=serialize(this.form,this.shop), {id,version}=this;
    await this.command('Saving draft…',key=>id?this.api.update(id,version,input,key):this.api.create(input,key),receipt=>{
      this.version=receipt.version; this.form.markAsPristine();
      if (!this.id) {
        // Stay on the same form, so that a long entry keeps its place.
        this.id=receipt.purchaseId;
        this.location.replaceState('/purchases/'+this.id+'/edit');
      }
      if (review) { void this.router.navigate(['/purchases',this.id,'review']); return; }
      if (!this.lines.length) this.addLine(false);
      this.form.markAsPristine();
      this.success='Draft saved. No stock or amount owed has changed.';
    });
    if (!this.lines.length) this.addLine(false);
  }
  protected async refuse(e:unknown) {
    const {code,fields}=billProblem(e), text=message(e);
    if (code==='STALE_VERSION' || code==='PURCHASE_STATE_CONFLICT') {
      const bill=await this.compare();
      if (!bill) return;
      if (bill.status!=='draft') { this.form.markAsPristine(); this.memory.notice='This draft was already posted.'; void this.router.navigate(['/purchases',this.id]); return; }
      this.latest=bill;
      this.alert('This draft was saved somewhere else after you opened it. Choose which version to keep.');
      return;
    }
    for (const field of fields.map(formField)) this.errors[field]??='Check this value.';
    if (code==='SUPPLIER_STATE_CONFLICT') this.errors['supplier']='This supplier is archived. Choose another supplier.';
    this.alert(text);
  }
  private async compare() {
    let bill:Bill|undefined;
    await this.fetch('Loading the latest draft…',async()=>{ bill=await this.api.detail(this.id); });
    return bill;
  }
  async resolve(mine:boolean) {
    const bill=this.latest;
    if (!bill) return;
    this.latest=undefined; this.error='';
    if (mine) { this.version=bill.version; this.form.markAsDirty(); this.success='Your entries are kept. Save to replace the other version.'; return; }
    this.reset(); await this.load();
  }
}

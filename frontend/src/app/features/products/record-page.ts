import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';
import type { ApiProblem } from '../../core/auth/auth-api';
import { Product, ProductInput, ProductOptions, ProductPatch, ProductsApi, ProductWarning } from '../../core/products/products-api';
import { RecordEditor } from '../records/editor';
import { Field } from '../records/field';
import { changes, populate, productForm, serialize, unitFits, validate, visibleFields } from './profile';
import { describe, labels, message, ProductMemory, stockText, taxText, typeNames, unitNames } from './shared';

@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule,Field],
  templateUrl:'./record-page.html',changeDetection:ChangeDetectionStrategy.Eager
})
export class RecordPage extends RecordEditor<Product,ProductInput,ProductPatch,ProductWarning> {
  readonly memory=inject(ProductMemory);
  protected readonly api=inject(ProductsApi);
  protected readonly noun='product';
  protected readonly restoreNote='Make this product active again. You will review any repeated barcode before restoring.';
  readonly form=productForm();
  readonly labels=labels;
  readonly describe=describe;
  readonly stockText=stockText;
  readonly types=typeNames;
  readonly bases={'':'Choose',inclusive:'Prices include GST',exclusive:'Prices exclude GST'};
  // Current Settings and suggestions. The form waits for these because they decide which fields apply.
  options?:ProductOptions;

  constructor() {
    super();
    const {type,unit}=this.form.controls;
    type.valueChanges.pipe(takeUntilDestroyed()).subscribe(value=>{
      if (unit.value && !unitFits(value,unit.value)) unit.setValue('');
    });
    this.start();
  }
  override get editing() { return super.editing && !!this.options; }
  get gst() { return this.options?.registrationType==='regular'; }
  get fields() { return visibleFields(this.gst); }
  get groups() {
    const goods=this.row?.type==='goods';
    return [
      {title:'Item',fields:['sku','type','unit','category','barcode']},
      {title:'Prices',fields:['retailPrice','wholesalePrice',...(this.gst?['priceMode']:[]),'indicativePurchaseCost']},
      ...(this.gst?[{title:'Tax',fields:['taxCategoryId','hsnSac']}]:[]),
      ...(goods?[{title:'Stock',fields:['lowStockThreshold']}]:[]),
    ] as {title:string; fields:(keyof ProductInput)[]}[];
  }
  get units() {
    const type=this.form.controls.type.value;
    return {'':'Choose unit',...Object.fromEntries(this.options!.units.filter(u=>unitFits(type,u)).map(u=>[u,unitNames[u]]))};
  }
  get taxes() {
    const linked=this.row?.taxCategory, list=this.options!.taxCategories;
    const all=linked && !list.some(t=>t.id===linked.id)?[linked,...list]:list;
    return {'':'Tax not set',...Object.fromEntries(all.map(t=>[t.id,taxText(t)]))};
  }
  // Clearing every product is only one of the conditions, so the text makes no promise.
  get locksRegistration() {
    const id=this.form.controls.taxCategoryId.value;
    return this.gst && !!id && id!==this.row?.taxCategory?.id && !this.options!.taxCategoryAssigned;
  }

  protected override begin() { if (this.mode==='create') void this.prepareNew(); else super.begin(); }
  retry() { return this.mode==='create'?this.prepareNew():this.load(this.conflict); }
  private async prepareNew() {
    this.busy=this.loading; this.error=''; this.failedRead=false;
    try {
      const options=await this.api.options();
      if (!this.live()) return;
      this.options=options;
      this.fill();
    } catch(e) { if (this.live()) this.failRead(e); }
    finally { if (this.live()) this.busy=''; }
  }
  protected override async read(live:()=>boolean) {
    const [row,options]=await Promise.all([this.api.detail(this.id),this.api.options()]);
    if (live()) this.options=options;
    return row;
  }
  protected fill(row?:Product) { populate(this.form,row,this.options); }
  protected check() { return validate(this.form,this.gst); }
  protected serialize() { return serialize(this.form,this.gst); }
  protected changes(row:Product) { return changes(row,this.serialize(),this.gst); }
  protected message(error:unknown) { return message(error); }
  protected override overlay(row:Product,delta:ProductPatch) {
    const {taxCategoryId,...rest}=delta, draft=super.overlay(row,rest);
    if (taxCategoryId===null) delete draft.taxCategory;
    else if (taxCategoryId) draft.taxCategory={id:taxCategoryId,name:'',status:'active'};
    return draft;
  }
  protected matches({expiresAt,more,matches}:ProductWarning) {
    return {title:'Barcode already used',review:{expiresAt,more,
      items:matches.map(({id,name,active,sku})=>({id,name,active,detail:'SKU '+sku}))}};
  }
  protected async confirmDraft() {
    if (!this.locksRegistration) return true;
    return await this.ask({title:'Use a tax category?',action:'Continue',
      message:'After you save this, you can’t change your GST registration in Settings while any product has a tax category. To change it later, clear the tax category from every product. Restore archived products first.'})===true;
  }
  protected override async refused({status,code}:ApiProblem) {
    if (code==='PRODUCT_SKU_EXISTS') this.errors['sku']='Use a different SKU.';
    if (code==='PRODUCT_IN_USE' && this.row) {
      const {type,unit}=this.row, c=this.form.controls;
      this.row={...this.row,used:true};
      this.form.patchValue({type,unit});
      c.type.disable({emitEvent:false}); c.unit.disable({emitEvent:false});
    }
    // Registration or tax settings may have changed since this form opened.
    if (status===422) {
      try {
        const options=await this.api.options();
        if (this.live()) this.options=options;
      } catch { /* Keep the current choices. The refusal is still shown. */ }
    }
  }
}

import { Component, ChangeDetectionStrategy, DestroyRef, inject, OnDestroy } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { ProductsApi, ProductSummary } from '../../core/products/products-api';
import { focusNotice } from '../records/list';
import { searchIssue } from './profile';
import { basisText, defaults, inr, listMessage, Pager, ProductMemory, stockText, taxText, typeNames, unitNames } from './shared';

@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule],
  changeDetection:ChangeDetectionStrategy.Eager,templateUrl:'./directory.html'
})
export class Directory implements OnDestroy {
  readonly memory=inject(ProductMemory);
  private readonly api=inject(ProductsApi);
  private readonly destroy=inject(DestroyRef);
  readonly form=inject(FormBuilder).nonNullable.group(this.memory.query);
  readonly pager=new Pager<ProductSummary>(this.memory.pages,cursor=>this.api.list(this.memory.query,cursor),listMessage);
  readonly placeholders={name:'Starts with…',sku:'SKU starts with…',barcode:'Full barcode'};
  readonly inr=inr;
  readonly units=unitNames;
  readonly types=typeNames;
  readonly basisText=basisText;
  readonly taxText=taxText;
  readonly stockText=stockText;
  // Hide the column when this server has no Inventory.
  get stocked() { return this.pager.items.some(i=>i.stock); }
  issue='';
  optionsFailed=false;
  get gst() { return this.memory.options?.registrationType==='regular'; }
  get filtered() {
    const {term,type,category,taxStatus}=this.memory.query;
    return !!(term||type||category||taxStatus);
  }
  constructor() { this.pager.load(); void this.loadOptions(); }
  async loadOptions() {
    this.optionsFailed=false;
    try {
      const options=await this.api.options();
      if (!this.destroy.destroyed && this.memory.live()) this.memory.options=options;
    } catch(e) {
      if (this.destroy.destroyed) return;
      this.memory.check(e);
      this.optionsFailed=true;
    }
  }
  ngAfterViewChecked() {
    if (!this.pager.busy && this.memory.scroll) {
      const y=this.memory.scroll;
      this.memory.scroll=0;
      requestAnimationFrame(()=>window.scrollTo(0,y));
    }
  }
  ngOnDestroy() { if (this.memory.live()) this.memory.scroll=window.scrollY; }
  apply() {
    const q=this.form.getRawValue();
    q.term=q.term.trim(); q.category=q.category.trim();
    this.issue=searchIssue(q);
    if (this.issue) { focusNotice(); return; }
    if (q.mode!=='name') q.sort='nameAsc';
    this.memory.reset();
    this.memory.query=q;
    this.pager.load();
  }
  reset(archived=false) {
    this.form.reset({...defaults(),status:archived?'archived':'active'});
    this.apply();
  }
}

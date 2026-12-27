import { ChangeDetectionStrategy, Component, DestroyRef, inject, Input, OnDestroy } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { InventoryApi, StockItem } from '../../core/inventory/inventory-api';
import { ProductsApi } from '../../core/products/products-api';
import { searchIssue } from '../products/profile';
import { inr } from '../products/shared';
import { focusNotice } from '../records/list';
import { defaults, InventoryMemory, listMessage, Pager, Pages, quantityText, StockNav } from './shared';

@Component({
  selector:'stock-table',standalone:true,imports:[RouterLink],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <table aria-label="Stock results">
      <thead><tr><th scope="col">Product</th><th scope="col">SKU</th><th scope="col">Category</th><th scope="col">Quantity</th>
        <th scope="col">Average cost</th><th scope="col">Value</th><th scope="col">Alert level</th></tr></thead>
      <tbody>
      @for (item of items;track item.productId) {
        <tr>
          <td><a class="buyer" [routerLink]="['/inventory/products',item.productId]">{{item.name}}</a></td>
          <td data-label="SKU">{{item.sku}}</td>
          <td data-label="Category">{{item.category||'Not set'}}</td>
          <td data-label="Quantity">@if(item.recorded){{{quantityText(item.quantity!,item.unit)}}}@else{<span class="unset">Not recorded</span>}
            @if(item.low){ <span class="badge low">Low</span> }</td>
          <td data-label="Average cost">{{item.recorded?inr(item.averageCost!):'–'}}</td>
          <td data-label="Value">{{item.recorded?inr(item.value!):'–'}}</td>
          <td data-label="Alert level">{{item.lowStockThreshold===undefined?'Not set':quantityText(item.lowStockThreshold,item.unit)}}</td>
        </tr>
      }
      </tbody>
    </table>`
})
export class StockTable {
  @Input({required:true}) items!:StockItem[];
  readonly inr=inr;
  readonly quantityText=quantityText;
}

@Component({
  standalone:true,imports:[ReactiveFormsModule,RouterLink,MatButtonModule,StockNav,StockTable,Pages],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <header class="cm-title"><div><h1 tabindex="-1" data-route-heading>Inventory</h1>
      <p>Stock and value of the goods you sell.</p></div></header>
    <stock-nav/>
    <form class="cm-panel filters" [formGroup]="form" (ngSubmit)="apply()" autocomplete="off">
      <label>Search by<select formControlName="mode" (change)="issue=''">
        <option value="name">Name</option><option value="sku">SKU</option><option value="barcode">Barcode</option></select></label>
      <label class="term">Search stock<input type="search" formControlName="term" (input)="issue=''" [attr.aria-invalid]="!!issue"
        [attr.aria-describedby]="issue?'search-error':null" [placeholder]="placeholders[form.controls.mode.value]"></label>
      <label>Category<input formControlName="category" list="stock-categories" (input)="issue=''" placeholder="Any category"></label>
      <datalist id="stock-categories">@for (c of categories;track c){ <option [value]="c"></option> }</datalist>
      <label>Stock<select formControlName="stock"><option value="all">All</option><option value="inStock">In stock</option>
        <option value="zero">Zero</option><option value="notRecorded">Not recorded</option></select></label>
      <div class="actions"><button mat-flat-button type="submit">Apply</button>
        <button mat-button type="button" (click)="clear()">Clear filters</button></div>
      @if (issue) { <div class="notice error wide" role="alert" tabindex="-1" id="search-error">{{issue}}</div> }
    </form>
    <section class="cm-panel results" [attr.aria-busy]="pager.busy">
      <div class="cm-title"><h2>Goods</h2>
        <span role="status">{{pager.busy?'Loading stock…':pager.error?'':pager.items.length+' on this page'}}</span></div>
      @if (pager.items.length) { <stock-table [items]="pager.items"/> }
      @else if (!pager.busy && !pager.error) {
        <div class="empty"><h3>{{filtered?'No matching goods':'No active goods yet'}}</h3>
          @if (filtered) { <p>Try another search or clear the filters above.</p> }
          @else { <p>Add goods in Products, then record their opening stock here.</p><a mat-stroked-button routerLink="/products">Go to Products</a> }</div>
      }
      <stock-pages [pager]="pager"/>
    </section>`
})
export class Directory implements OnDestroy {
  readonly memory=inject(InventoryMemory);
  private readonly api=inject(InventoryApi);
  private readonly products=inject(ProductsApi);
  private readonly destroy=inject(DestroyRef);
  readonly form=inject(FormBuilder).nonNullable.group(this.memory.query);
  readonly pager=new Pager<StockItem>(this.memory.pages,cursor=>this.api.list(this.memory.query,cursor),listMessage);
  readonly placeholders={name:'Starts with…',sku:'SKU starts with…',barcode:'Full barcode'};
  issue='';
  categories:string[]=[];
  get filtered() { const q=this.memory.query; return !!(q.term||q.category||q.stock!=='all'); }
  constructor() { this.pager.load(); void this.suggest(); }
  // Suggestions are optional. The filter accepts any category without them.
  private async suggest() {
    try {
      const {categories}=await this.products.options();
      if (!this.destroy.destroyed && this.memory.live()) this.categories=categories;
    } catch(e) { if (!this.destroy.destroyed) this.memory.check(e); }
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
    this.memory.reset();
    this.memory.query=q;
    this.pager.load();
  }
  clear() { this.form.reset(defaults()); this.apply(); }
}

@Component({
  standalone:true,imports:[StockNav,StockTable,Pages],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <header class="cm-title"><div><h1 tabindex="-1" data-route-heading>Low stock</h1>
      <p>Active goods at or below their alert level.</p></div></header>
    <stock-nav/>
    <p class="notice info">Goods without an alert level or without opening stock do not appear here. Set the level on the product.</p>
    <section class="cm-panel results" [attr.aria-busy]="pager.busy">
      <div class="cm-title"><h2>Alerts</h2>
        <span role="status">{{pager.busy?'Loading alerts…':pager.error?'':pager.items.length+' on this page'}}</span></div>
      @if (pager.items.length) { <stock-table [items]="pager.items"/> }
      @else if (!pager.busy && !pager.error) { <div class="empty"><h3>No low-stock alerts</h3></div> }
      <stock-pages [pager]="pager"/>
    </section>`
})
export class Alerts {
  private readonly api=inject(InventoryApi);
  readonly pager=new Pager<StockItem>(inject(InventoryMemory).alertPages,cursor=>this.api.alerts(cursor),listMessage);
  constructor() { this.pager.load(); }
}

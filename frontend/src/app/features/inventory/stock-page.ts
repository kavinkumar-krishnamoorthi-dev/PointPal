import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { InventoryApi, Movement, Stock } from '../../core/inventory/inventory-api';
import { inr } from '../products/shared';
import { focusNotice } from '../records/list';
import { HistoryTable } from './history';
import { dateText, historyDefaults, InventoryMemory, message, Pager, Pages, quantityText } from './shared';

@Component({
  standalone:true,imports:[RouterLink,MatButtonModule,HistoryTable,Pages],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <a class="back" routerLink="/inventory">‹ Inventory</a>
    <header class="cm-title"><div><h1 tabindex="-1" data-route-heading>{{stock?.name||'Product stock'}}</h1>
      @if (stock; as s) { <p>SKU {{s.sku}} @if(!s.active){<span class="badge archived">Archived</span>} @if(s.low){<span class="badge low">Low</span>}</p> }</div>
      @if (stock; as s) {
        <div class="actions"><a mat-button [routerLink]="['/products',id]">View product</a>
          @if (s.active && !s.recorded) { <a mat-flat-button routerLink="entry">Record opening stock</a> }
          @if (s.active && s.recorded) {
            <a mat-stroked-button routerLink="entry" [queryParams]="{type:'remove'}">Remove stock</a>
            <a mat-flat-button routerLink="entry" [queryParams]="{type:'add'}">Add stock</a>
          }</div>
      }
    </header>
    @if (success) { <div class="notice success" role="status">{{success}}</div> }
    @if (busy) { <div class="notice" role="status">Loading stock…</div> }
    @if (error) { <div class="notice error" role="alert" tabindex="-1">{{error}}
      @if (valid) { <button mat-button (click)="load()">Retry</button> }</div> }
    @if (stock; as s) {
      @if (!s.active) { <p class="notice warning">This product is archived. Restore it before recording stock.</p> }
      <section class="cm-panel"><h2>Current stock</h2>
        @if (s.recorded) {
          <dl class="grid">
            <div><dt>Quantity</dt><dd>{{quantityText(s.quantity!,s.unit)}}</dd></div>
            <div><dt>Average cost for one</dt><dd>{{inr(s.averageCost!)}}</dd></div>
            <div><dt>Stock value</dt><dd>{{inr(s.value!)}}</dd></div>
            <div><dt>Latest entry</dt><dd>{{dateText(s.lastEntryDate!)}}</dd></div>
            <div><dt>Low-stock alert level</dt><dd>{{s.lowStockThreshold===undefined?'Not set':quantityText(s.lowStockThreshold,s.unit)}}</dd></div>
          </dl>
        } @else { <p>Not recorded. Record opening stock to start. If you have none, record zero.</p> }
      </section>
      @if (s.recorded) {
        <section class="cm-panel results" [attr.aria-busy]="pager.busy"><div class="cm-title"><h2>History</h2>
          <span role="status">{{pager.busy?'Loading history…':''}}</span></div>
          @if (pager.items.length) { <stock-history [items]="pager.items"/> }
          <stock-pages [pager]="pager"/></section>
      }
    }`
})
export class StockPage {
  private readonly memory=inject(InventoryMemory);
  private readonly api=inject(InventoryApi);
  private readonly destroy=inject(DestroyRef);
  readonly pager=new Pager<Movement>([],cursor=>this.api.history(historyDefaults(),this.id,cursor));
  readonly inr=inr;
  readonly dateText=dateText;
  readonly quantityText=quantityText;
  id='';
  stock?:Stock;
  busy=false;
  error='';
  success=this.memory.notice;
  private generation=0;
  get valid() { return /^[a-f0-9]{24}$/i.test(this.id); }
  constructor() {
    this.memory.notice='';
    inject(ActivatedRoute).paramMap.pipe(takeUntilDestroyed()).subscribe(p=>{ this.id=p.get('id')??''; void this.load(); });
  }
  async load() {
    const n=++this.generation, live=()=>!this.destroy.destroyed && n===this.generation && this.memory.live();
    this.stock=undefined; this.error=''; this.pager.pages.length=0;
    if (!this.valid) { this.busy=false; this.error='Stock for this product is unavailable.'; focusNotice(); return; }
    this.busy=true;
    try {
      const stock=await this.api.detail(this.id);
      if (!live()) return;
      this.stock=stock;
      if (stock.recorded) this.pager.load();
    } catch(e) {
      if (!live()) return;
      this.memory.check(e);
      this.error=message(e); focusNotice();
    } finally { if (live()) this.busy=false; }
  }
}

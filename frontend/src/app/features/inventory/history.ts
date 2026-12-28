import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { AuthSession } from '../../core/auth/auth-session';
import { InventoryApi, Movement } from '../../core/inventory/inventory-api';
import { inr } from '../products/shared';
import { focusNotice } from '../records/list';
import { dateText, historyDefaults, InventoryMemory, listMessage, moneyChange, Pager, Pages, quantityChange, quantityText, reasonNames, StockNav } from './shared';

@Component({
  selector:'stock-history',standalone:true,imports:[RouterLink],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <table class="history" aria-label="Stock history">
      <thead><tr><th scope="col">Date</th>@if(showProduct){<th scope="col">Product</th>}<th scope="col">Entry</th><th scope="col">Change</th>
        <th scope="col">Cost for one</th><th scope="col">Stock after</th><th scope="col">Recorded</th></tr></thead>
      <tbody>
      @for (m of items;track m.id) {
        <tr>
          <td data-label="Date">{{dateText(m.businessDate)}}</td>
          @if (showProduct) { <td data-label="Product"><a [routerLink]="['/inventory/products',m.productId]">{{m.name}}</a> <small>{{m.sku}}</small></td> }
          <td data-label="Entry">@if(m.purchaseId){<a [routerLink]="['/purchases',m.purchaseId]">{{entry(m)}}</a>}@else{ {{entry(m)}} } @if(m.reason){<small>{{reasons[m.reason]}}</small>} @if(m.note){<small class="note">{{m.note}}</small>}</td>
          <td data-label="Change">{{quantityChange(m.deltaQuantity,m.unit)}} <small>{{moneyChange(m.deltaValue)}}</small></td>
          <td data-label="Cost for one">{{inr(m.unitCost)}}</td>
          <td data-label="Stock after">{{quantityText(m.quantityAfter,m.unit)}} <small>{{inr(m.valueAfter)}}</small></td>
          <td data-label="Recorded">{{m.actorId===user?'You':'User '+m.actorId}} <small>{{time.format(parse(m.createdAt))}} IST</small></td>
        </tr>
      }
      </tbody>
    </table>`
})
export class HistoryTable {
  @Input({required:true}) items!:Movement[];
  @Input() showProduct=false;
  private readonly session=inject(AuthSession);
  readonly inr=inr;
  readonly dateText=dateText;
  readonly quantityText=quantityText;
  readonly quantityChange=quantityChange;
  readonly moneyChange=moneyChange;
  readonly reasons=reasonNames;
  readonly parse=Date.parse;
  readonly time=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
  get user() { const s=this.session.state(); return s.phase==='authenticated'?s.session.userId:''; }
  entry(m:Movement) { return m.kind==='opening'?'Opening stock':m.kind==='purchase'?'Purchase bill':m.kind==='purchaseCancellation'?'Cancelled bill':m.deltaQuantity.startsWith('-')?'Stock removed':'Stock added'; }
}

@Component({
  standalone:true,imports:[ReactiveFormsModule,MatButtonModule,StockNav,HistoryTable,Pages],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <header class="cm-title"><div><h1 tabindex="-1" data-route-heading>Stock history</h1>
      <p>Every stock entry, newest first. Entries are permanent.</p></div></header>
    <stock-nav/>
    <form class="cm-panel filters" [formGroup]="form" (ngSubmit)="apply()" autocomplete="off">
      <label>Type<select formControlName="kind"><option value="">All entries</option><option value="opening">Opening stock</option>
        <option value="adjustment">Added or removed</option>
        <option value="purchase">Purchase bills</option><option value="purchaseCancellation">Cancelled bills</option></select></label>
      <label>From<input type="date" min="2000-01-01" formControlName="from" (input)="issue=''" [attr.aria-invalid]="!!issue" [attr.aria-describedby]="issue?'date-error':null"></label>
      <label>To<input type="date" min="2000-01-01" formControlName="to" (input)="issue=''" [attr.aria-invalid]="!!issue" [attr.aria-describedby]="issue?'date-error':null"></label>
      <div class="actions"><button mat-flat-button type="submit">Apply</button>
        <button mat-button type="button" (click)="clear()">Clear filters</button></div>
      @if (issue) { <div class="notice error wide" role="alert" tabindex="-1" id="date-error">{{issue}}</div> }
    </form>
    <section class="cm-panel results" [attr.aria-busy]="pager.busy">
      <div class="cm-title"><h2>Entries</h2>
        <span role="status">{{pager.busy?'Loading history…':pager.error?'':pager.items.length+' on this page'}}</span></div>
      @if (pager.items.length) { <stock-history [items]="pager.items" [showProduct]="true"/> }
      @else if (!pager.busy && !pager.error) { <div class="empty"><h3>{{filtered?'No matching entries':'No stock entries yet'}}</h3></div> }
      <stock-pages [pager]="pager"/>
    </section>`
})
export class History {
  private readonly memory=inject(InventoryMemory);
  private readonly api=inject(InventoryApi);
  readonly form=inject(FormBuilder).nonNullable.group(this.memory.history);
  readonly pager=new Pager<Movement>(this.memory.historyPages,cursor=>this.api.history(this.memory.history,undefined,cursor),listMessage);
  issue='';
  get filtered() { const q=this.memory.history; return !!(q.kind||q.from||q.to); }
  constructor() { this.pager.load(); }
  apply() {
    const q=this.form.getRawValue();
    this.issue=[q.from,q.to].some(d=>d && (d<'2000-01-01' || d>'9999-12-31'))?'Enter dates from the year 2000 onwards.':
      q.from && q.to && q.from>q.to?'The From date must not be after the To date.':'';
    if (this.issue) { focusNotice(); return; }
    this.memory.historyPages.length=0;
    this.memory.history=q;
    this.pager.load();
  }
  clear() { this.form.reset(historyDefaults()); this.apply(); }
}

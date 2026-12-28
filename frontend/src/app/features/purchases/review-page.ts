import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { Bill, BillAcknowledgement, BillLine, BillProblem, billProblem, BillReview } from '../../core/purchases/purchases-api';
import { quantityText } from '../inventory/shared';
import { inr } from '../products/shared';
import { Decision } from '../records/dialog';
import { problemText } from './bill';
import { CommandNotice, CommandPage } from './command-page';
import { BillLines, BillTotalsList } from './parts';
import { dateText, message } from './shared';

@Component({
  standalone:true,imports:[RouterLink,MatButtonModule,CommandNotice,BillLines,BillTotalsList],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <a class="back" [routerLink]="['/purchases',id]">‹ Bill</a>
    <header class="cm-title"><div><h1 tabindex="-1" data-route-heading>Review purchase bill</h1>
      @if (bill; as b) { <p>Bill {{b.billNumber}} from {{b.supplierName}}</p> }</div></header>
    <command-notice [page]="this"/>
    @if (bill && review; as r) {
      @if (r.problems.length) {
        <section class="cm-panel problems" aria-labelledby="problems-title"><h2 id="problems-title">Fix these before posting</h2>
          <ul>
            @for (p of r.problems;track $index) {
              <li><div>@if (p.lineId) { <strong>Line {{p.lineId}} · {{lineName(p)}}</strong> } <span>{{problemText(p)}}</span></div>
                <button mat-stroked-button type="button" (click)="fix(p)" [disabled]="locked" [attr.aria-label]="'Fix: '+(p.lineId?'line '+p.lineId+', ':'')+problemText(p)">Fix</button></li>
            }
          </ul></section>
      }
      <section class="cm-panel"><h2>Bill details</h2>
        <dl class="grid"><div><dt>Bill date</dt><dd>{{dateText(bill.billDate)}}</dd></div>
          <div><dt>Goods received date</dt><dd>{{dateText(bill.receivedDate)}}</dd></div>
          <div><dt>Payment due date</dt><dd>{{bill.dueDate?dateText(bill.dueDate):'Not set'}}</dd></div>
          <div><dt>Prices on this bill</dt><dd>{{bill.priceMode==='inclusive'?'With GST included':'Without GST'}}</dd></div></dl></section>
      <section class="cm-panel"><h2>Products and services</h2><bill-lines [lines]="bill.lines"/></section>
      @if (r.totals; as t) {
        <section class="cm-panel"><h2>Bill total</h2><bill-totals [totals]="t"/></section>
        @if (r.stock.length) {
          <section class="cm-panel"><h2>Effect on stock</h2>
            <table aria-label="Effect on stock"><thead><tr><th scope="col">Product</th><th scope="col">Before</th><th scope="col">This bill adds</th><th scope="col">After</th></tr></thead>
              <tbody>@for (s of r.stock;track s.productId) {
                <tr><td>{{product(s.productId).name}}</td>
                  <td data-label="Before">@if (s.before; as b) { {{quantityText(b.quantity,product(s.productId).unit)}} <small>{{inr(b.averageCost)}} average</small> } @else { Not recorded }</td>
                  <td data-label="This bill adds">{{quantityText(s.received.quantity,product(s.productId).unit)}} <small>{{inr(s.received.value)}} value</small></td>
                  <td data-label="After">{{quantityText(s.after.quantity,product(s.productId).unit)}} <small>{{inr(s.after.averageCost)}} average</small></td></tr>
              }</tbody></table></section>
        }
        @if (r.required.includes('registrationLock')) { <p class="notice warning">Your first purchase bill permanently locks your GST registration details. You’ll be asked to confirm.</p> }
        <p>A posted bill can’t be edited. To correct it, cancel the whole bill and enter it again.</p>
      }
      <div class="actions save"><button mat-flat-button type="button" data-command (click)="post()" [disabled]="locked || !r.totals || !!r.problems.length">Post bill</button>
        <a mat-stroked-button [routerLink]="['/purchases',id,'edit']">Back to edit</a></div>
    }`
})
export class ReviewPage extends CommandPage {
  readonly dateText=dateText;
  readonly inr=inr;
  readonly quantityText=quantityText;
  readonly problemText=problemText;
  bill?:Bill;
  review?:BillReview;
  private rows=new Map<string,BillLine>();
  constructor() { super(); this.start(); }
  protected get draft() { return false; }
  protected reset() { this.bill=this.review=undefined; }
  product(id:string) { return this.rows.get(id)!; }
  lineName(p:BillProblem) { return this.bill?.lines[Number(p.lineId)-1]?.name ?? ''; }
  async load() {
    await this.fetch('Checking the bill…',async live=>{
      const bill=await this.api.detail(this.id);
      if (!live()) return;
      if (bill.status!=='draft') { void this.router.navigate(['/purchases',this.id],{replaceUrl:true}); return; }
      const review=await this.api.review(this.id);
      if (!live()) return;
      // Both reads must describe the same saved draft.
      if (review.version!==bill.version) { this.reset(); this.failedRead=true; this.alert('This draft changed while it was loading. Try again.'); return; }
      this.rows=new Map(bill.lines.map(l=>[l.productId,l]));
      this.bill=bill; this.review=review;
    });
  }
  fix(problem:BillProblem) {
    this.memory.problem={id:this.id,problem};
    void this.router.navigate(['/purchases',this.id,'edit']);
  }
  private confirmation(kind:BillAcknowledgement):Decision {
    const review=this.review!;
    if (kind==='registrationLock') return {title:'Post your first purchase bill?',action:'Continue',
      message:'After you post your first purchase bill, you can’t change your GST registration, GSTIN, business state or shop state in PointPal. This can’t be undone. If you plan to register for GST soon, do that first.'};
    if (kind==='startsStock') return {title:'Start stock from this bill?',action:'Post anyway',cancel:'Go back',
      message:'These products have no stock recorded: '+review.stock.filter(s=>!s.recorded).map(s=>this.product(s.productId).name).join(', ')
        +'. Posting starts them from zero and adds this bill. If you already have some on the shelf, record opening stock first. You can’t record it afterwards.'};
    return {title:'Add stock at a cost of zero?',action:'Post at zero cost',cancel:'Go back',
      message:'Some goods on this bill cost nothing. They will lower the average cost of those products. Continue only if they were free.'};
  }
  async post() {
    const review=this.review, n=this.generation;
    if (!review?.totals || review.problems.length || this.locked) return;
    for (const kind of review.required) {
      const agreed=await this.ask(this.confirmation(kind))===true;
      // WebKit does not focus a clicked button, so the dialog cannot return focus to it.
      if (!agreed) { if (this.live(n)) this.focus('[data-command]'); return; }
      if (!this.live(n) || this.review!==review || this.locked) return;
    }
    const {version,supplierVersion,required}=review, {totalMinor}=review.totals;
    await this.command('Posting bill…',key=>this.api.act(this.id,{action:'post',body:{version,supplierVersion,totalMinor,acknowledge:required}},key),()=>{
      this.memory.notice='Bill posted. Stock and the amount you owe are updated.';
      void this.router.navigate(['/purchases',this.id]);
    });
  }
  protected async refuse(e:unknown) {
    const text=message(e);
    if (billProblem(e).status===429) { this.alert(text); return; }
    this.reset();
    await this.load();
    if (this.live() && !this.failedRead) this.alert(text);
  }
}

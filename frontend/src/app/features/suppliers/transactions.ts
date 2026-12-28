import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DateRange, PurchasesApi, SupplierEntry } from '../../core/purchases/purchases-api';
import { dateText, methodNames, signedRupees, validDate } from '../purchases/shared';
import { focusNotice } from '../records/list';
import { Pager } from './shared';

@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <a class="back" [routerLink]="['/suppliers',id]">‹ Supplier details</a>
    <header class="cm-title"><div><h1 tabindex="-1" data-route-heading>Supplier transactions</h1>
      <p>Bills, payments, reversals and cancellations, newest first. Drafts are not included.</p></div></header>
    <form class="cm-panel filters" [formGroup]="form" (ngSubmit)="apply()" autocomplete="off">
      <label>From<input type="date" min="2000-01-01" formControlName="from" (input)="issue=''" [attr.aria-invalid]="!!issue" [attr.aria-describedby]="issue?'date-error':null"></label>
      <label>To<input type="date" min="2000-01-01" formControlName="to" (input)="issue=''" [attr.aria-invalid]="!!issue" [attr.aria-describedby]="issue?'date-error':null"></label>
      <div class="actions"><button mat-flat-button type="submit">Apply</button><button mat-button type="button" (click)="clear()">Clear dates</button></div>
      @if (issue) { <div class="notice error wide" role="alert" tabindex="-1" id="date-error">{{issue}}</div> }
    </form>
    <section class="cm-panel results" [attr.aria-busy]="pager.busy">
      <div class="cm-title"><h2>Transactions</h2><span role="status">{{pager.busy?'Loading transactions…':pager.error?'':pager.items.length+' on this page'}}</span></div>
      @if (invalid) { <p role="alert">This supplier is unavailable.</p> }
      @else if (pager.error) {
        <div class="notice error" role="alert" tabindex="-1">{{pager.error}} <button mat-button (click)="pager.expired?pager.move(0):pager.load()">{{pager.expired?'First page':'Retry'}}</button></div>
      } @else if (pager.items.length) {
        <table aria-label="Supplier transactions"><thead><tr><th scope="col">Bill</th><th scope="col">Date</th><th scope="col">Entry</th><th scope="col">Change in what you owe</th></tr></thead>
          <tbody>@for (t of pager.items;track t.kind+t.id) {
            <tr><td><a class="buyer" [routerLink]="['/purchases',t.purchaseId]">{{t.billNumber}}</a></td><td data-label="Date">{{dateText(t.businessDate)}}</td>
              <td data-label="Entry">{{names[t.kind]}} @if(t.method){<small>{{methodNames[t.method]}} @if(t.reference){· {{t.reference}}}</small>}</td>
              <td data-label="Change in what you owe">{{change(t.effectMinor)}}</td></tr>
          }</tbody></table>
      } @else if (!pager.busy) { <div class="empty"><h3>{{range.from || range.to?'No transactions in these dates':'No transactions yet'}}</h3></div> }
      @if (!pager.busy && !pager.error && (pager.next || pager.pages.length)) {
        <div class="actions pager"><button mat-stroked-button [disabled]="!pager.pages.length" (click)="pager.move(-1)">Previous</button>
          <span role="status">Page {{pager.pages.length+1}}</span><button mat-stroked-button [disabled]="!pager.next" (click)="pager.move(1)">Next</button></div>
      }
    </section>`
})
export class Transactions {
  private readonly api=inject(PurchasesApi);
  readonly names:Record<SupplierEntry['kind'],string>={bill:'Bill',cancellation:'Bill cancelled',payment:'Payment',reversal:'Payment reversed'};
  readonly methodNames=methodNames;
  readonly dateText=dateText;
  readonly form=new FormGroup({from:new FormControl('',{nonNullable:true}),to:new FormControl('',{nonNullable:true})});
  range:DateRange={from:'',to:''};
  id='';
  invalid=false;
  issue='';
  readonly pager=new Pager<SupplierEntry>([],cursor=>this.api.transactions(this.id,this.range,cursor));
  constructor() {
    inject(ActivatedRoute).paramMap.pipe(takeUntilDestroyed()).subscribe(p=>{
      this.id=p.get('id') ?? '';
      this.invalid=!/^[a-f0-9]{24}$/i.test(this.id);
      this.pager.pages.length=0;
      if (!this.invalid) this.pager.load();
    });
  }
  change(minor:string) { return minor.startsWith('-') || minor==='0'?signedRupees(minor):'+'+signedRupees(minor); }
  apply() {
    const range=this.form.getRawValue();
    this.issue=[range.from,range.to].some(d=>d && !validDate(d))?'Enter dates from the year 2000 onwards.':
      range.from && range.to && range.from>range.to?'The From date must not be after the To date.':'';
    if (this.issue) { focusNotice(); return; }
    if (this.invalid) return;
    this.range=range; this.pager.pages.length=0;
    this.pager.load();
  }
  clear() { this.form.reset(); this.apply(); }
}

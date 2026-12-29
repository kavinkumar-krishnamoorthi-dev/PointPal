import { ChangeDetectionStrategy, Component, inject, OnDestroy } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs/operators';
import { BillSummary, BillView, PurchasesApi } from '../../core/purchases/purchases-api';
import { SuppliersApi } from '../../core/suppliers/suppliers-api';
import { textIssue } from '../records/input';
import { focusNotice } from '../records/list';
import { defaults as supplierQuery } from '../suppliers/shared';
import { Choice, Picker } from './picker';
import { dateText, defaults, Pager, PurchaseMemory, signedRupees, statusOf, validDate } from './shared';

const views:[BillView,string][]=[['all','All bills'],['draft','Drafts'],['owed','Owed'],['overdue','Overdue'],['cancelled','Cancelled']];
const empty:Record<BillView,string>={all:'No purchase bills yet',draft:'No drafts',owed:'Nothing owed',overdue:'Nothing overdue',cancelled:'No cancelled bills'};
@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule,Picker],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <header class="cm-title"><div><h1 tabindex="-1" data-route-heading>Purchases</h1>
      <p>Record supplier bills, add their goods to stock and track what you owe.</p></div>
      <a mat-flat-button routerLink="new">Add purchase bill</a></header>
    @if (success) { <div class="notice success" role="status">{{success}}</div> }
    <nav class="sections" aria-label="Purchase bills">
      @for (v of views;track v[0]) { <button type="button" [class.current]="memory.query.view===v[0]" [attr.aria-current]="memory.query.view===v[0]?'true':null" (click)="view(v[0])">{{v[1]}}</button> }
    </nav>
    <form class="cm-panel filters" [formGroup]="form" (ngSubmit)="apply()" autocomplete="off">
      <record-picker [control]="form.controls.supplier" field="filter-supplier" label="Supplier" [search]="findSupplier" placeholder="All suppliers"/>
      <label>Bill number starts with<input type="search" formControlName="billNumber" (input)="issue=''"></label>
      <label>Bill date from<input type="date" min="2000-01-01" formControlName="from" (input)="issue=''" [attr.aria-invalid]="!!issue" [attr.aria-describedby]="issue?'filter-error':null"></label>
      <label>Bill date to<input type="date" min="2000-01-01" formControlName="to" (input)="issue=''" [attr.aria-invalid]="!!issue" [attr.aria-describedby]="issue?'filter-error':null"></label>
      <div class="actions"><button mat-flat-button type="submit">Apply</button><button mat-button type="button" (click)="clear()">Clear filters</button></div>
      @if (issue) { <div class="notice error wide" role="alert" tabindex="-1" id="filter-error">{{issue}}</div> }
    </form>
    <section class="cm-panel results" [attr.aria-busy]="pager.busy">
      <div class="cm-title"><h2>{{title}}</h2><span role="status">{{pager.busy?'Loading bills…':pager.error?'':pager.items.length+' on this page'}}</span></div>
      @if (pager.error) {
        <div class="notice error" role="alert" tabindex="-1">{{pager.error}} <button mat-button (click)="pager.expired?pager.move(0):pager.load()">{{pager.expired?'First page':'Retry'}}</button></div>
      } @else if (pager.items.length) {
        <table aria-label="Purchase bills"><thead><tr><th scope="col">Bill</th><th scope="col">Supplier</th><th scope="col">Bill date</th><th scope="col">Due</th>
          <th scope="col">Total</th><th scope="col">Still owed</th><th scope="col">Status</th></tr></thead>
          <tbody>@for (b of pager.items;track b.id) {
            <tr><td><a class="buyer" [routerLink]="[b.id]">{{b.billNumber}}</a></td><td data-label="Supplier">{{b.supplierName}}</td>
              <td data-label="Bill date">{{dateText(b.billDate)}}</td><td data-label="Due">{{b.dueDate?dateText(b.dueDate):'–'}}</td>
              <td data-label="Total">{{b.totalMinor===undefined?'–':rupees(b.totalMinor)}}</td>
              <td data-label="Still owed">{{b.outstandingMinor===undefined?'–':rupees(b.outstandingMinor)}}</td>
              <td data-label="Status"><span class="badge" [class.archived]="b.status!=='posted'" [class.late]="b.overdue">{{status(b)}}</span></td></tr>
          }</tbody></table>
      } @else if (!pager.busy) {
        <div class="empty"><h3>{{filtered?'No matching bills':empty[memory.query.view]}}</h3>@if(filtered){<p>Change or clear the filters above.</p>}</div>
      }
      @if (!pager.busy && !pager.error && (pager.next || pager.pages.length)) {
        <div class="actions pager"><button mat-stroked-button [disabled]="!pager.pages.length" (click)="pager.move(-1)">Previous</button>
          <span role="status">Page {{pager.pages.length+1}}</span><button mat-stroked-button [disabled]="!pager.next" (click)="pager.move(1)">Next</button></div>
      }
    </section>`
})
export class Directory implements OnDestroy {
  readonly memory=inject(PurchaseMemory);
  private readonly api=inject(PurchasesApi);
  private readonly suppliers=inject(SuppliersApi);
  readonly views=views;
  readonly empty=empty;
  readonly dateText=dateText;
  readonly rupees=signedRupees;
  readonly status=statusOf;
  readonly success=this.memory.notice;
  readonly form=new FormGroup({supplier:new FormControl<Choice|null>(this.memory.supplier),
    billNumber:new FormControl(this.memory.query.billNumber,{nonNullable:true}),from:new FormControl(this.memory.query.from,{nonNullable:true}),
    to:new FormControl(this.memory.query.to,{nonNullable:true})});
  readonly pager=new Pager<BillSummary>(this.memory.pages,cursor=>this.api.list(this.memory.query,cursor));
  readonly findSupplier=(term:string)=>this.suppliers.list({...supplierQuery(),term}).pipe(map(p=>p.items.map(({id,name})=>({id,name}))));
  issue='';
  get title() { return views.find(([v])=>v===this.memory.query.view)![1]; }
  get filtered() { const q=this.memory.query; return !!(q.supplierId || q.billNumber || q.from || q.to); }
  constructor() { this.memory.notice=''; this.pager.load(); }
  ngAfterViewChecked() {
    if (this.pager.busy || !this.memory.scroll) return;
    const y=this.memory.scroll;
    this.memory.scroll=0;
    requestAnimationFrame(()=>window.scrollTo(0,y));
  }
  ngOnDestroy() { if (this.memory.live()) this.memory.scroll=window.scrollY; }
  view(view:BillView) { this.memory.reset(); this.memory.query={...this.memory.query,view}; this.pager.load(); }
  apply() {
    const {supplier,billNumber,from,to}=this.form.getRawValue();
    this.issue=textIssue(billNumber,50) || ([from,to].some(d=>d && !validDate(d))?'Enter dates from the year 2000 onwards.':
      from && to && from>to?'The From date must not be after the To date.':'');
    if (this.issue) { focusNotice(); return; }
    this.memory.reset();
    this.memory.supplier=supplier;
    this.memory.query={view:this.memory.query.view,billNumber:billNumber.trim(),from,to,supplierId:supplier?.id ?? ''};
    this.pager.load();
  }
  clear() { const {billNumber,from,to}=defaults(); this.form.reset({supplier:null,billNumber,from,to}); this.apply(); }
}

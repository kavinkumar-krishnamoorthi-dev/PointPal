import { ChangeDetectionStrategy, Component, inject, Injectable, Input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Observable } from 'rxjs';
import { apiProblem } from '../../core/auth/auth-api';
import { HistoryQuery, Reason, StockQuery } from '../../core/inventory/inventory-api';
import type { Unit } from '../../core/products/products-api';
import { Page } from '../../core/records/records-api';
import { inr, unitNames } from '../products/shared';
import { RecordMemory, RecordPager } from '../records/list';

export const reasonNames:Record<Reason,string> = {
  found:'Found', damaged:'Damaged', expired:'Expired', lostOrStolen:'Lost or stolen', ownUse:'Own use', freeSample:'Free sample',
  countCorrection:'Count correction', other:'Other'
};
export const defaults=():StockQuery=>({mode:'name',term:'',category:'',stock:'all'});
export const historyDefaults=():HistoryQuery=>({kind:'',from:'',to:''});

// Format exact decimal strings. Never convert them to JavaScript numbers.
const signed=(value:string,format:(v:string)=>string)=>value.startsWith('-')?'−'+format(value.slice(1)):value==='0'?format(value):'+'+format(value);
export const quantityText=(value:string,unit:Unit)=>inr(value).slice(1).replace(/\.00$/,'').replace(/(\.\d)0$/,'$1')+' '+unitNames[unit].toLowerCase();
export const quantityChange=(value:string,unit:Unit)=>signed(value,v=>quantityText(v,unit));
export const moneyChange=(value:string)=>signed(value,inr);
const day=new Intl.DateTimeFormat('en-IN',{timeZone:'UTC',dateStyle:'medium'});
export const dateText=(value:string)=>day.format(Date.parse(value));
export const indiaToday=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);

export function message(error:unknown) {
  const {status,code,reference}=apiProblem(error);
  const text = status===404 ? 'Stock for this product is unavailable.' :
    status===403 ? 'You no longer have access to inventory.' :
    status===429 ? 'Too many requests. Wait a minute before trying again.' :
    code==='STOCK_INSUFFICIENT' ? 'There is not enough stock to remove that quantity.' :
    code==='STOCK_ALREADY_OPENED' ? 'Opening stock is already recorded. Choose Add stock or Remove stock if you still need a change.' :
    code==='STOCK_NOT_RECORDED' ? 'Record opening stock first.' :
    code==='STOCK_DATE_CONFLICT' ? 'A later entry exists for this product. Use the date of the latest entry or a later date.' :
    code==='STOCK_CONFIRMATION_REQUIRED' ? 'This entry needs a confirmation that was not shown. Review it again.' :
    code==='STALE_VERSION' ? 'Stock changed after your review. The current stock is shown. Review your entry again.' :
    code==='PRODUCT_STATE_CONFLICT' ? 'This product changed or was archived. Check it before continuing.' :
    code==='IDEMPOTENCY_CONFLICT' ? 'This request conflicts with an earlier submission. Check the history before continuing.' :
    status===400 || status===422 ? 'Check the highlighted information before continuing.' :
    'Could not complete this request. Check your connection and try again.';
  return text+(reference?' Support reference '+reference:'');
}
// A missing list means that this server has no inventory service.
export function listMessage(error:unknown) {
  const {status,reference}=apiProblem(error);
  return status===404?'Inventory is not available on this server yet.'+(reference?' Support reference '+reference:''):message(error);
}

@Injectable()
export class InventoryMemory extends RecordMemory<StockQuery> {
  query=defaults();
  history=historyDefaults();
  alertPages:string[]=[];
  historyPages:string[]=[];
  protected initial() { return defaults(); }
  override reset() { super.reset(); this.alertPages.length=0; this.historyPages.length=0; }
  override clear() { super.clear(); this.history=historyDefaults(); }
}
export class Pager<T> extends RecordPager<T> {
  constructor(pages:string[],read:(cursor?:string)=>Observable<Page<T>>,describeError=message) {
    super(inject(InventoryMemory),pages,read,describeError);
  }
}

@Component({
  selector:'stock-nav',standalone:true,imports:[RouterLink,RouterLinkActive],changeDetection:ChangeDetectionStrategy.Eager,
  template:`<nav aria-label="Inventory sections" class="sections">
    <a routerLink="/inventory" routerLinkActive="current" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{exact:true}">Stock</a>
    <a routerLink="/inventory/alerts" routerLinkActive="current" ariaCurrentWhenActive="page">Low stock</a>
    <a routerLink="/inventory/history" routerLinkActive="current" ariaCurrentWhenActive="page">History</a></nav>`
})
export class StockNav {}

@Component({
  selector:'stock-pages',standalone:true,imports:[MatButtonModule],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    @if (pager.error) {
      <div class="notice error" role="alert" tabindex="-1">{{pager.error}}
        <button mat-button (click)="pager.expired?pager.move(0):pager.load()">{{pager.expired?'First page':'Retry'}}</button></div>
    } @else if (!pager.busy && (pager.next || pager.pages.length)) {
      <div class="actions pager"><button mat-stroked-button [disabled]="!pager.pages.length" (click)="pager.move(-1)">Previous</button>
        <span role="status">Page {{pager.pages.length+1}}</span><button mat-stroked-button [disabled]="!pager.next" (click)="pager.move(1)">Next</button></div>
    }`
})
export class Pages { @Input({required:true}) pager!:RecordPager<unknown>; }

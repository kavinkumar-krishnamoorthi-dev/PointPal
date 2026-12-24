import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subscription } from 'rxjs';
import { Customer, CustomerAddress, CustomerEvent, Page, Query } from '../../core/customers/customers-api';
import { AuthSession } from '../../core/auth/auth-session';
import { apiProblem } from '../../core/auth/auth-api';
import { INDIAN_STATES } from '../../core/settings/states';

export const labels:Record<CustomerEvent['changedFields'][number],string> = {
  name:'Name', customerKind:'Customer type', registrationType:'GST registration', gstin:'GSTIN',
  phone:'Phone', email:'Email', stateCode:'State', billingAddress:'Billing address',
  shippingAddress:'Shipping address', preferredPriceTier:'Price tier', creditDays:'Credit days',
  notes:'Notes', active:'Status', duplicateOverride:'Duplicate override'
};
export const types = {regular:'Regular GST',unregistered:'Unregistered',composition:'Composition'};
export const tier = {retail:'Retail',wholesale:'Wholesale'};
export const defaults = ():Query => ({status:'active',registrationType:'',sort:'nameAsc',mode:'name',term:''});
export const addressText = (a?:CustomerAddress) => a
  ? [a.line1,a.line2,a.city,INDIAN_STATES[a.stateCode],a.postalCode,'India'].filter(Boolean).join(', ') : '';
export function describe(row:Customer) {
  return {
    name:row.name, customerKind:row.customerKind==='business'?'Business':row.customerKind?'Individual':'',
    phone:row.phone, email:row.email, registrationType:types[row.registrationType], gstin:row.gstin,
    stateCode:row.stateCode && INDIAN_STATES[row.stateCode], billingAddress:addressText(row.billingAddress),
    shippingAddress:addressText(row.shippingAddress),
    preferredPriceTier:tier[row.effectivePriceTier]+(row.preferredPriceTier?'':' · Business default'),
    creditDays:row.creditDays?.toString(), notes:row.notes
  };
}
export function message(error:unknown) {
  const {status,code,reference} = apiProblem(error);
  const text = status===404 ? 'This customer is unavailable.' :
    status===403 ? 'You no longer have access to customers.' :
    status===429 ? 'Too many requests. Wait a minute before trying again.' :
    code==='DUPLICATE_REVIEW_REQUIRED' ? 'The duplicate review changed or expired. Review the matches again before saving.' :
    code==='IDEMPOTENCY_CONFLICT' ? 'This request conflicts with an earlier submission. Check the customer before continuing.' :
    status===400 || status===422 ? 'Check the highlighted information and GST registration before continuing.' :
    status===413 ? 'The entry is too large. Shorten the information and try again.' :
    'Could not complete this request. Check your connection and try again.';
  return text + (reference ? ' Support reference '+reference : '');
}
export function focusNotice() {
  requestAnimationFrame(()=>document.querySelector<HTMLElement>('pp-customers [role="alert"]')?.focus());
}

@Injectable()
export class DirectoryMemory {
  query = defaults();
  pages:string[]=[];
  scroll=0;
  notice='';
  private readonly session=inject(AuthSession);
  identity() {
    const state=this.session.state();
    return state.phase==='authenticated' && state.session.onboardingStatus==='complete'
      ? [state.session.tenantId,state.session.userId,state.session.familyId].join('/') : '';
  }
  readonly original=this.identity();
  denied=signal(false);
  live() { return !!this.original && this.original===this.identity() && !this.denied(); }
  check(error:unknown) {
    if (error instanceof HttpErrorResponse && [401,403].includes(error.status)) this.denied.set(true);
  }
  reset() { this.pages.length=0; this.scroll=0; }
  clear() { this.reset(); this.query=defaults(); this.notice=''; }
}

export class Pager<T> {
  readonly memory=inject(DirectoryMemory);
  private sub?:Subscription;
  items:T[]=[];
  next?:string;
  busy=false;
  error='';
  expired=false;
  constructor(readonly pages:string[], private readonly read:(cursor?:string)=>Observable<Page<T>>) {
    inject(DestroyRef).onDestroy(()=>this.sub?.unsubscribe());
  }
  load() {
    this.sub?.unsubscribe();
    this.error=''; this.expired=false; this.busy=true; this.items=[]; this.next=undefined;
    const cursor=this.pages.at(-1);
    this.sub=this.read(cursor).subscribe({
      next:page=>{
        if (!this.memory.live()) return;
        this.items=page.items; this.next=page.nextCursor; this.busy=false;
      },
      error:e=>{
        this.memory.check(e);
        this.busy=false;
        this.expired=!!cursor && apiProblem(e).status===400;
        this.error=this.expired?'This page link expired. Start again from the first page.':message(e);
        focusNotice();
      }
    });
  }
  move(direction:number) {
    if (this.busy) return;
    if (direction===0) this.pages.length=0;
    else if (direction<0) this.pages.pop();
    else if (this.next) this.pages.push(this.next);
    this.load();
  }
}

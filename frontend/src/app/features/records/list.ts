import { DestroyRef, Directive, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subscription } from 'rxjs';
import { apiProblem } from '../../core/auth/auth-api';
import { AuthSession } from '../../core/auth/auth-session';
import { Page } from '../../core/records/records-api';

export function focusNotice() {
  requestAnimationFrame(()=>document.querySelector<HTMLElement>(':is(pp-customers,pp-suppliers,pp-products,pp-inventory,pp-purchases) [role="alert"]')?.focus());
}

// Directory state for one signed-in identity. Held in memory only.
@Directive()
export abstract class RecordMemory<Q> {
  abstract query:Q;
  pages:string[]=[];
  scroll=0;
  notice='';
  private readonly session=inject(AuthSession);
  protected abstract initial():Q;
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
  clear() { this.reset(); this.query=this.initial(); this.notice=''; }
}

export class RecordPager<T> {
  private sub?:Subscription;
  items:T[]=[];
  next?:string;
  busy=false;
  error='';
  expired=false;
  constructor(readonly memory:RecordMemory<unknown>,readonly pages:string[],
    private readonly read:(cursor?:string)=>Observable<Page<T>>,private readonly message:(error:unknown)=>string) {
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
        this.error=this.expired?'This page link expired. Start again from the first page.':this.message(e);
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

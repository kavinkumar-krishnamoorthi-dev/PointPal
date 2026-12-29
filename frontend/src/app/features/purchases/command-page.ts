import { ChangeDetectionStrategy, Component, DestroyRef, Directive, HostListener, inject, Input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { billProblem, PurchaseReceipt, PurchasesApi } from '../../core/purchases/purchases-api';
import { commandKey } from '../../core/records/records-api';
import { Decision, RecordDialog } from '../records/dialog';
import { focusNotice } from '../records/list';
import { message, PurchaseMemory } from './shared';

type Attempt={key:string;send:(key:string)=>Promise<PurchaseReceipt>;done:(receipt:PurchaseReceipt)=>void};

// One bill on screen. Every command keeps its key until the result is certain, and nothing is sent again by itself.
@Directive()
export abstract class CommandPage {
  protected readonly memory=inject(PurchaseMemory);
  protected readonly api=inject(PurchasesApi);
  protected readonly router=inject(Router);
  protected readonly route=inject(ActivatedRoute);
  private readonly dialogs=inject(MatDialog);
  private readonly destroy=inject(DestroyRef);
  id='';
  busy='';
  error='';
  success='';
  failedRead=false;
  canRetry=false;
  pending?:Attempt;
  private saving=false;
  protected generation=0;
  // Whether the person has typed something that is not saved.
  protected abstract get draft():boolean;
  protected abstract reset():void;
  abstract load():Promise<void>;
  // Show a definite refusal and refresh what it made outdated.
  protected abstract refuse(error:unknown):Promise<void>;
  get locked() { return !!(this.busy || this.pending); }
  get unsaved() { return this.saving || !!this.pending || this.draft; }

  // Subclasses call this once their own fields exist.
  protected start() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params=>{
      this.generation++;
      this.id=params.get('id') ?? '';
      this.pending=undefined; this.saving=this.canRetry=this.failedRead=false;
      this.error=this.busy='';
      this.success=this.memory.notice; this.memory.notice='';
      this.reset();
      void this.load();
    });
  }
  protected live(n=this.generation) { return !this.destroy.destroyed && n===this.generation && this.memory.live(); }
  protected alert(text:string) { this.error=text; this.success=''; focusNotice(); }
  protected focus(selector:string) { requestAnimationFrame(()=>document.querySelector<HTMLElement>('pp-purchases '+selector)?.focus()); }
  protected focusField(field:string) { requestAnimationFrame(()=>document.getElementById(field)?.focus()); }
  protected ask(data:Decision) {
    return firstValueFrom(this.dialogs.open<RecordDialog,Decision,boolean|string>(RecordDialog,{
      id:'purchase-'+crypto.randomUUID(),data,width:'480px',maxWidth:'94vw',maxHeight:'92dvh',
      autoFocus:'[data-review]',restoreFocus:true,closeOnNavigation:false
    }).afterClosed());
  }
  @HostListener('window:beforeunload',['$event'])
  beforeUnload(e:BeforeUnloadEvent) {
    if (this.memory.live() && this.unsaved) { e.preventDefault(); e.returnValue=true; }
  }
  async canLeave() {
    if (!this.live()) return true;
    if (this.saving) return false;
    if (!this.unsaved) return true;
    const answer=await this.ask({title:this.pending?'Leave an unconfirmed save?':'Discard changes?',
      message:this.pending?'The change may have been saved. Leaving removes the recovery key. Check the bill before entering it again.':'Your unsaved changes will be lost.',
      action:'Leave',cancel:'Stay'});
    return !this.live() || (answer===true && !this.saving);
  }
  // Run a read. A failure offers Retry.
  protected async fetch(text:string,work:(live:()=>boolean)=>Promise<void>) {
    const n=this.generation, live=()=>this.live(n);
    if (this.id && !/^[a-f0-9]{24}$/i.test(this.id)) { this.alert('This bill is unavailable.'); return false; }
    this.busy=text; this.error=''; this.failedRead=false;
    try { await work(live); return live(); }
    catch(e) {
      if (live()) { this.memory.check(e); this.failedRead=true; this.alert(message(e)); }
      return false;
    } finally { if (live()) this.busy=''; }
  }
  protected command(text:string,send:Attempt['send'],done:Attempt['done']) {
    if (this.locked || !this.live()) return Promise.resolve();
    return this.commit(text,{key:commandKey(),send,done});
  }
  private async commit(text:string,attempt:Attempt) {
    const n=this.generation;
    this.busy=text; this.saving=true; this.canRetry=false; this.error=this.success='';
    try {
      const receipt=await attempt.send(attempt.key);
      if (this.live(n)) this.finish(attempt,receipt);
    } catch(e) {
      if (!this.live(n)) return;
      this.saving=false; this.busy='';
      const {status,reference}=billProblem(e);
      if (!status || status===408 || status>=500 || status<400) {
        this.pending=attempt;
        this.alert('Save result unknown. Check the result before trying again.'+(reference?' Support reference '+reference:''));
      } else {
        this.pending=undefined;
        this.memory.check(e);
        if (this.live(n)) await this.refuse(e);
      }
    }
  }
  async reconcile(retry=false) {
    const attempt=this.pending, n=this.generation;
    if (!attempt || this.busy) return;
    if (retry && this.canRetry) return this.commit('Saving…',attempt);
    this.busy='Checking save result…'; this.canRetry=false;
    try {
      const receipt=await this.api.receipt(attempt.key);
      if (this.live(n)) this.finish(attempt,receipt);
    } catch(e) {
      if (!this.live(n)) return;
      this.memory.check(e);
      this.busy=''; this.canRetry=billProblem(e).status===404;
      this.alert(this.canRetry?'Save still unconfirmed. Check again or retry the exact original request.':message(e));
    }
  }
  private finish(attempt:Attempt,receipt:PurchaseReceipt) {
    this.memory.reset();
    this.pending=undefined; this.saving=this.canRetry=false; this.busy=this.error='';
    attempt.done(receipt);
  }
}

@Component({
  selector:'command-notice',standalone:true,imports:[MatButtonModule],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    @if (page.success) { <div class="notice success" role="status">{{page.success}}</div> }
    @if (page.busy) { <div class="notice" role="status">{{page.busy}}</div> }
    @if (page.error) {
      <div class="notice error" role="alert" tabindex="-1">{{page.error}} @if(count){<span>{{count}} {{count===1?'field needs':'fields need'}} attention.</span>}
        @if (page.failedRead) { <button mat-button type="button" (click)="page.load()">Retry</button> }
        @if (page.pending) {
          <div class="actions"><button mat-stroked-button type="button" (click)="page.reconcile()" [disabled]="!!page.busy">Check save result</button>
            @if (page.canRetry) { <button mat-stroked-button type="button" (click)="page.reconcile(true)" [disabled]="!!page.busy">Retry original request</button> }</div>
        }
      </div>
    }`
})
export class CommandNotice {
  @Input({required:true}) page!:CommandPage;
  @Input() count=0;
}

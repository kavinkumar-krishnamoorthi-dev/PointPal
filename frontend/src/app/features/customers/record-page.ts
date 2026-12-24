import { Component, ChangeDetectionStrategy, DestroyRef, HostListener, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { apiProblem } from '../../core/auth/auth-api';
import { Attempt, Customer, CustomersApi, Intent, Receipt, commandKey } from '../../core/customers/customers-api';
import { INDIAN_STATES } from '../../core/settings/states';
import { DirectoryMemory, describe, focusNotice, labels, message } from './shared';
import { Block, blocks, changes, customerForm, Errors, fields, populate, serialize, validate } from './profile';
import { CustomerDialog, Decision } from './dialog';
import { Field } from './field';

@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule,Field],
  templateUrl:'./record-page.html',changeDetection:ChangeDetectionStrategy.Eager
})
export class RecordPage {
  readonly memory=inject(DirectoryMemory);
  private readonly route=inject(ActivatedRoute);
  private readonly router=inject(Router);
  private readonly api=inject(CustomersApi);
  private readonly dialogs=inject(MatDialog);
  private readonly destroy=inject(DestroyRef);
  readonly mode:'create'|'edit'|'detail'=this.route.snapshot.data['mode'];
  readonly form=customerForm();
  readonly labels=labels;
  readonly fields=fields;
  readonly groups=[['customerKind','phone','email','registrationType','gstin','stateCode'],blocks,['preferredPriceTier','creditDays','notes']] as const;
  readonly blocks=blocks;
  readonly enabled=new Set<Block>();
  readonly describe=describe;
  readonly states={'':'Choose state',...Object.fromEntries(Object.entries(INDIAN_STATES)
    .sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,k+' · '+v]))};
  readonly addressFields={line1:'Address line 1',line2:'Address line 2',city:'City',stateCode:'State',postalCode:'PIN code'};
  readonly parts=Object.keys(this.addressFields) as (keyof typeof this.addressFields)[];
  readonly kinds={'':'Not specified',individual:'Individual',business:'Business'};
  readonly tiers={'':'Use business default',retail:'Retail',wholesale:'Wholesale'};
  readonly registrations={unregistered:'Unregistered',regular:'Regular GST'};
  id='';
  row?:Customer;
  latest?:Customer;
  error='';
  errors:Errors={};
  busy='';
  success='';
  failedRead=false;
  conflict=false;
  pending?:Attempt;
  canRetry=false;
  private generation=0;
  private dirty=false;
  get editing() { return this.mode==='create' || (this.mode==='edit' && this.row?.active && this.row.registrationType!=='composition'); }
  get unsaved() { return !!this.pending || !!(this.editing && (this.form.dirty || this.dirty)); }
  get locked() { return !!(this.pending || this.busy || this.conflict); }
  get count() { return Object.keys(this.errors).length; }

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(()=>{
      if (!this.locked) {
        this.errors=this.count?validate(this.form,this.enabled):{};
        this.error='';
      }
    });
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(params=>{
      this.generation++;
      this.id=params.get('id')??'';
      this.pending=this.latest=this.row=undefined;
      this.failedRead=this.conflict=this.dirty=this.canRetry=false;
      this.error=this.busy='';
      this.success=this.memory.notice;
      this.memory.notice='';
      this.fill();
      if (this.mode!=='create') void this.load();
    });
  }
  private live(n=this.generation) { return !this.destroy.destroyed && n===this.generation && this.memory.live(); }
  private fill(row?:Customer) {
    populate(this.form,row);
    this.errors={};
    this.enabled.clear();
    for (const k of blocks) if (row?.[k]) this.enabled.add(k);
  }
  private alert(text:string) { this.error=text; focusNotice(); }
  private ask(data:Decision) {
    return firstValueFrom(this.dialogs.open<CustomerDialog,Decision,boolean|string>(CustomerDialog,{
      id:'customer-'+crypto.randomUUID(),data,width:'480px',maxWidth:'94vw',maxHeight:'92dvh',
      autoFocus:'[data-review]',restoreFocus:true,closeOnNavigation:false
    }).afterClosed());
  }
  @HostListener('window:beforeunload',['$event'])
  beforeUnload(e:BeforeUnloadEvent) {
    if (this.memory.live() && this.unsaved) { e.preventDefault(); e.returnValue=true; }
  }
  async canLeave() {
    if (!this.live()) return true;
    if (this.busy && !this.failedRead && this.busy!=='Loading customer…') return false;
    if (!this.unsaved) return true;
    const answer=await this.ask({title:this.pending?'Leave an unconfirmed save?':'Discard changes?',
      message:this.pending?'The change may have succeeded. Leaving removes the recovery key. Check the result before starting another save.':'Your unsaved changes will be lost.',
      action:'Leave',cancel:'Stay'});
    return !this.live() || answer===true;
  }
  async load(compare=false) {
    const n=this.generation;
    this.busy='Loading customer…'; this.error=''; this.failedRead=false;
    try {
      if (!/^[a-f0-9]{24}$/i.test(this.id)) { this.alert('This customer is unavailable.'); return; }
      const row=await this.api.detail(this.id);
      if (!this.live(n)) return;
      if (compare && this.editing && row.active && row.registrationType!=='composition') {
        this.latest=row;
        this.alert('Another change was saved. Compare the latest details with your draft below.');
      } else {
        this.row=row; this.fill(row); this.dirty=this.conflict=false;
        if (compare) this.alert('This customer changed. The latest details are shown. Review them before continuing.');
      }
    } catch(e) {
      if (!this.live(n)) return;
      this.memory.check(e);
      this.failedRead=true;
      this.alert(message(e));
    } finally { if (this.live(n)) this.busy=''; }
  }
  resolve(reapply:boolean) {
    if (!this.latest || !this.row) return;
    const delta=changes(this.row,serialize(this.form,this.enabled));
    const draft={...this.latest};
    if (reapply) for (const key of fields) {
      if (Object.hasOwn(delta,key)) Object.assign(draft,{[key]:delta[key]??undefined});
    }
    this.row=this.latest; this.latest=undefined; this.conflict=false;
    this.fill(draft); this.dirty=reapply;
    this.error='';
    this.success=reapply?'Draft changes reapplied. Review and save when ready.':'Latest details loaded.';
  }
  async toggle(block:Block) {
    if (this.enabled.has(block)) {
      if (await this.ask({title:'Remove '+labels[block].toLowerCase()+'?',message:'Saving will remove this address.',action:'Remove address'})!==true) return;
      this.enabled.delete(block);
      this.form.controls[block].reset();
    } else this.enabled.add(block);
    this.dirty=true;
  }
  async copy() {
    if (this.enabled.has('shippingAddress') && await this.ask({title:'Replace shipping address?',
      message:'Copy the current billing address once. Later edits stay independent.',action:'Replace shipping'})!==true) return;
    this.enabled.add('shippingAddress');
    this.form.controls.shippingAddress.setValue(this.form.controls.billingAddress.getRawValue());
    this.dirty=true;
  }
  async submit() {
    if (this.locked || !this.editing) return;
    this.success=''; this.error='';
    this.errors=validate(this.form,this.enabled);
    if (this.count) { this.alert('Correct the highlighted fields.'); return; }
    const input=serialize(this.form,this.enabled);
    const row=this.row;
    if (input.registrationType==='unregistered' && (this.form.controls.gstin.value || row?.gstin)) {
      if (await this.ask({title:'Remove GSTIN?',message:'Unregistered customers cannot have a GSTIN. Saving will remove it.',action:'Remove and continue'})!==true) return;
    }
    if (row) {
      const patch=changes(row,input);
      if (Object.keys(patch).length===1) { this.alert('There are no changes to save.'); return; }
      await this.prepare({operation:'update',id:row.id,input:patch});
    } else await this.prepare({operation:'create',input});
  }
  async transition() {
    if (this.locked || !this.row) return;
    const {id,active,version}=this.row;
    const action=active?'Archive':'Restore';
    if (await this.ask({title:action+' customer?',action:action+' customer',
      message:active?'This customer will be unavailable for new selection. Details and activity will remain accessible.':
        'Make this customer active again. You will review any duplicate matches before restoring.'})!==true) return;
    await this.prepare({operation:active?'archive':'restore',id,input:{version}});
  }
  private async prepare(intent:Intent) {
    if (!this.live() || this.locked) return;
    this.busy='Checking for duplicates…'; this.error=this.success='';
    const attempt:Attempt={intent,key:commandKey()};
    if (intent.operation!=='archive') {
      try {
        const review=await this.api.review(intent,attempt.key);
        if (!this.live()) return;
        if (review.level!=='none') {
          this.busy='Review possible duplicates';
          const answer=await this.ask({title:review.level==='strong'?'Matching GSTIN':'Possible duplicates',
            message:'Check these customers before keeping a separate record.',cancel:'Review entry',review,
            action:intent.operation==='restore'?'Restore separately':'Save separately'});
          this.busy='';
          if (!this.live()) return;
          if (typeof answer==='string') { await this.router.navigate(['/customers',answer]); return; }
          if (answer!==true) { this.restoreFocus(); return; }
          if (!(Date.parse(review.expiresAt)>Date.now())) { this.alert('Review expired. Check for matches again.'); return; }
          attempt.proof=review.confirmation;
        }
      } catch(e) { await this.reject(e); return; }
    }
    await this.commit(attempt);
  }
  private restoreFocus() {
    requestAnimationFrame(()=>document.querySelector<HTMLElement>('pp-customers [data-command]')?.focus());
  }
  private async reject(e:unknown) {
    if (!this.live()) return;
    this.memory.check(e);
    this.busy=''; this.pending=undefined;
    const problem=apiProblem(e);
    if (['STALE_VERSION','CUSTOMER_STATE_CONFLICT'].includes(problem.code??'') && this.row) {
      this.conflict=true; await this.load(true); return;
    }
    for (const key of problem.fields) if (Object.hasOwn(labels,key)) this.errors[key]='Check this value.';
    this.alert(message(e));
  }
  private async commit(attempt:Attempt) {
    this.busy='Saving customer…'; this.canRetry=false; this.error='';
    try {
      const receipt=await this.api.save(attempt);
      if (this.live()) this.complete(receipt,attempt.intent);
    } catch(e) {
      if (!this.live()) return;
      const {status,reference}=apiProblem(e);
      if (!status || status===408 || status>=500 || status<400) {
        this.pending=attempt; this.busy='';
        this.alert('Save result unknown. Check the result before trying again.'+(reference?' Support reference '+reference:''));
      } else await this.reject(e);
    }
  }
  async reconcile(retry=false) {
    const attempt=this.pending;
    if (!attempt || this.busy) return;
    if (retry && this.canRetry) return this.commit(attempt);
    this.busy='Checking save result…'; this.canRetry=false;
    try {
      const receipt=await this.api.receipt(attempt.key);
      if (this.live()) this.complete(receipt,attempt.intent);
    } catch(e) {
      if (!this.live()) return;
      this.memory.check(e);
      this.busy=''; this.canRetry=apiProblem(e).status===404;
      this.alert(this.canRetry?'Save still unconfirmed. Check again or retry the exact original request.':message(e));
    }
  }
  private complete(receipt:Receipt,intent:Intent) {
    this.memory.reset();
    this.pending=undefined; this.canRetry=false; this.dirty=false;
    this.form.markAsPristine(); this.busy=this.error='';
    this.success=intent.operation==='archive'?'Customer archived.':intent.operation==='restore'?'Customer restored.':'Customer saved.';
    if (this.mode==='detail') { this.row=undefined; void this.load(); }
    else {
      this.memory.notice=this.success;
      void this.router.navigate(['/customers',receipt.resultId]);
    }
  }
}

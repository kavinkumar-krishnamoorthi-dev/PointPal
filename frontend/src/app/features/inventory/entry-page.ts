import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiProblem } from '../../core/auth/auth-api';
import { Acknowledgement, InventoryApi, Reason, Stock, StockEntry, StockReview } from '../../core/inventory/inventory-api';
import { commandKey } from '../../core/records/records-api';
import { inr, unitNames } from '../products/shared';
import { Decision, RecordDialog } from '../records/dialog';
import type { Errors } from '../records/editor';
import { Field } from '../records/field';
import { focusNotice } from '../records/list';
import { countsWhole, entryForm, entryKind, lossReasons, needsCost, reasonsFor, serialize, validate } from './entry';
import { dateText, indiaToday, InventoryMemory, message, moneyChange, quantityChange, quantityText, reasonNames } from './shared';

const confirmations:Record<Acknowledgement,Decision>={
  registrationLock:{title:'Save your first stock entry?',action:'Continue',
    message:'After you save your first stock entry, you can’t change your GST registration, GSTIN, business state or shop state in PointPal. This can’t be undone. If you plan to register for GST soon, do that first.'},
  zeroCost:{title:'Save with a cost of zero?',action:'Save at zero cost',
    message:'This stock will have no value and will lower the average cost of this product. Continue only if you paid nothing for it.'}
};
const titles={opening:'Record opening stock',increase:'Add stock',decrease:'Remove stock','':'Change stock'};

@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule,Field],
  changeDetection:ChangeDetectionStrategy.Eager,templateUrl:'./entry-page.html'
})
export class EntryPage {
  private readonly memory=inject(InventoryMemory);
  private readonly api=inject(InventoryApi);
  private readonly router=inject(Router);
  private readonly route=inject(ActivatedRoute);
  private readonly dialogs=inject(MatDialog);
  private readonly destroy=inject(DestroyRef);
  readonly form=entryForm();
  readonly directions={'':'Choose',increase:'Add stock',decrease:'Remove stock'};
  readonly inr=inr;
  readonly units=unitNames;
  readonly dateText=dateText;
  readonly quantityText=quantityText;
  readonly quantityChange=quantityChange;
  readonly moneyChange=moneyChange;
  readonly reasonNames=reasonNames;
  id='';
  stock?:Stock;
  review?:{entry:StockEntry; result:StockReview};
  pending?:{entry:StockEntry; key:string};
  errors:Errors={};
  error='';
  busy='';
  failedRead=false;
  canRetry=false;
  private saving=false;
  private generation=0;

  get kind() { return this.stock?entryKind(this.form,this.stock):''; }
  get title() { return titles[this.kind]; }
  get costed() { return !!this.stock && needsCost(this.form,this.stock); }
  get gst() { return this.stock?.registrationType==='regular'; }
  get whole() { return !!this.stock && countsWhole(this.stock.unit); }
  get lossWarning() { return this.gst && this.kind==='decrease' && lossReasons.includes(this.form.controls.reason.value); }
  get count() { return Object.keys(this.errors).length; }
  get unsaved() { return this.saving || !!(this.pending || this.review || this.form.dirty); }
  readonly today=indiaToday;
  // Rebuild only when the direction changes, so the select keeps its options stable.
  reasons:Record<string,string>={'':'Choose'};

  constructor() {
    const {direction,reason}=this.form.controls;
    direction.valueChanges.pipe(takeUntilDestroyed()).subscribe(value=>{
      const allowed=reasonsFor[value];
      this.reasons={'':'Choose',...Object.fromEntries(allowed.map(r=>[r,reasonNames[r]]))};
      if (reason.value && !allowed.includes(reason.value as Reason)) reason.setValue('');
    });
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(()=>{
      if (this.busy || !this.stock) return;
      this.errors=this.count?this.check():{};
      this.error='';
    });
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(params=>{
      this.generation++;
      this.id=params.get('id')??'';
      this.stock=this.review=this.pending=undefined;
      this.errors={}; this.error=this.busy=''; this.saving=this.canRetry=false;
      const type=this.route.snapshot.queryParamMap.get('type');
      this.form.reset({direction:type==='add'?'increase':type==='remove'?'decrease':'',businessDate:indiaToday()});
      void this.load();
    });
  }
  private live(n=this.generation) { return !this.destroy.destroyed && n===this.generation && this.memory.live(); }
  private check() { return validate(this.form,this.stock!,indiaToday()); }
  private alert(text:string) { this.error=text; focusNotice(); }
  private focus(selector:string) { requestAnimationFrame(()=>document.querySelector<HTMLElement>('pp-inventory '+selector)?.focus()); }
  private ask(data:Decision) {
    return firstValueFrom(this.dialogs.open<RecordDialog,Decision,boolean|string>(RecordDialog,{
      id:'inventory-'+crypto.randomUUID(),data,width:'480px',maxWidth:'94vw',maxHeight:'92dvh',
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
    const answer=await this.ask({title:this.pending?'Leave an unconfirmed save?':'Discard this entry?',
      message:this.pending?'The entry may have been saved. Leaving removes the recovery key. Check the stock history before entering it again.':'This entry has not been saved.',
      action:'Leave',cancel:'Stay'});
    return !this.live() || (answer===true && !this.saving);
  }
  async load() {
    const n=this.generation;
    if (!/^[a-f0-9]{24}$/i.test(this.id)) { this.alert('Stock for this product is unavailable.'); return; }
    this.busy='Loading stock…'; this.error=''; this.failedRead=false;
    try {
      const stock=await this.api.detail(this.id);
      if (this.live(n)) this.stock=stock;
    } catch(e) {
      if (!this.live(n)) return;
      this.memory.check(e);
      this.stock=undefined; this.failedRead=true;
      this.alert(message(e));
    } finally { if (this.live(n)) this.busy=''; }
  }
  useReference() {
    const c=this.form.controls.unitCost;
    c.setValue(this.stock!.referenceCost!); c.markAsDirty();
  }
  async preview() {
    if (this.busy || this.pending || this.review || !this.stock?.active) return;
    this.error='';
    this.errors=this.check();
    if (this.count) { this.alert('Correct the highlighted fields.'); return; }
    const n=this.generation, entry=serialize(this.form,this.stock);
    this.busy='Calculating the result…';
    try {
      const result=await this.api.preview(entry);
      if (!this.live(n)) return;
      this.review={entry,result}; this.busy='';
      this.focus('[data-review-heading]');
    } catch(e) { if (this.live(n)) await this.refuse(e); }
  }
  edit() {
    if (this.busy || this.pending) return;
    this.review=undefined; this.error='';
    this.focus('#quantity');
  }
  async save() {
    const review=this.review, n=this.generation;
    if (!review || this.busy || this.pending) return;
    for (const required of review.result.required) {
      const agreed=await this.ask(confirmations[required])===true;
      // WebKit does not focus a clicked button, so the dialog cannot return focus to it.
      if (!agreed) { if (this.live(n)) this.focus('[data-command]'); return; }
      if (!this.live(n) || this.review!==review || this.busy) return;
    }
    await this.commit({entry:{...review.entry,acknowledge:review.result.required},key:commandKey()});
  }
  private async commit(attempt:{entry:StockEntry; key:string}) {
    const n=this.generation;
    this.busy='Saving entry…'; this.saving=true; this.canRetry=false; this.error='';
    try {
      await this.api.save(attempt.entry,attempt.key);
      if (this.live(n)) this.complete();
    } catch(e) {
      if (!this.live(n)) return;
      this.saving=false;
      const {status,reference}=apiProblem(e);
      if (!status || status===408 || status>=500 || status<400) {
        this.pending=attempt; this.busy='';
        this.alert('Save result unknown. Check the result before trying again.'+(reference?' Support reference '+reference:''));
      } else {
        this.pending=undefined;
        await this.refuse(e);
      }
    }
  }
  async reconcile(retry=false) {
    const attempt=this.pending, n=this.generation;
    if (!attempt || this.busy) return;
    if (retry && this.canRetry) return this.commit(attempt);
    this.busy='Checking save result…'; this.canRetry=false;
    try {
      await this.api.receipt(attempt.key);
      if (this.live(n)) this.complete();
    } catch(e) {
      if (!this.live(n)) return;
      this.memory.check(e);
      this.busy=''; this.canRetry=apiProblem(e).status===404;
      this.alert(this.canRetry?'Save still unconfirmed. Check again or retry the exact original request.':message(e));
    }
  }
  // A definite refusal keeps the draft, shows current stock and needs a new review.
  private async refuse(e:unknown) {
    const n=this.generation;
    this.memory.check(e);
    this.busy='';
    if (!this.live(n)) return;
    const {status,code,fields}=apiProblem(e);
    if (status===409 || status===422 || status===404) {
      this.review=undefined;
      const recorded=this.stock?.recorded;
      await this.load();
      if (!this.live(n) || this.failedRead) return;
      if (this.stock?.recorded!==recorded) this.form.controls.direction.setValue('');
      this.errors={};
      for (const key of fields) if (Object.hasOwn(this.form.controls,key)) this.errors[key]='Check this value.';
      if (code==='STOCK_INSUFFICIENT') this.errors['quantity']='Enter no more than the current stock.';
      if (code==='STOCK_DATE_CONFLICT') this.errors['businessDate']='Use the date of the latest entry or a later date.';
    }
    this.alert(message(e));
  }
  private complete() {
    this.memory.reset();
    this.review=this.pending=undefined; this.busy=''; this.saving=this.canRetry=false;
    this.form.markAsPristine();
    this.memory.notice='Stock entry saved.';
    void this.router.navigate(['/inventory/products',this.id]);
  }
}

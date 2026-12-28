import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { AuthSession } from '../../core/auth/auth-session';
import { Bill, billProblem, CancelReview, PaymentEvent, PayMethod } from '../../core/purchases/purchases-api';
import { INDIAN_STATES } from '../../core/settings/states';
import { inr } from '../products/shared';
import type { Errors } from '../records/editor';
import { Field } from '../records/field';
import { clean, textIssue } from '../records/input';
import { addressText, types } from '../records/party';
import { CommandNotice, CommandPage } from './command-page';
import { BillLines, BillTotalsList } from './parts';
import { dateText, fromMinor, indiaToday, message, methodNames, moneyPattern, Pager, signedRupees, signedValue, statusText, toMinor, validDate } from './shared';

const text=(value='')=>new FormControl(value,{nonNullable:true});
@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule,Field,CommandNotice,BillLines,BillTotalsList],
  changeDetection:ChangeDetectionStrategy.Eager,templateUrl:'./bill-page.html'
})
export class BillPage extends CommandPage {
  private readonly session=inject(AuthSession);
  readonly dateText=dateText;
  readonly rupees=signedRupees;
  readonly signedValue=signedValue;
  readonly statusText=statusText;
  readonly methodNames=methodNames;
  readonly methods={'':'Choose',...methodNames};
  readonly registrations=types;
  readonly states:Record<string,string>=INDIAN_STATES;
  readonly addressText=addressText;
  readonly parse=Date.parse;
  readonly time=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
  readonly form=new FormGroup({amount:text(),date:text(),method:text(),reference:text(),reason:text()});
  readonly pager=new Pager<PaymentEvent>([],cursor=>this.api.payments(this.id,cursor));
  bill?:Bill;
  panel:''|'pay'|'reverse'|'cancel'='';
  payment?:PaymentEvent;
  cancelling?:CancelReview;
  errors:Errors={};
  constructor() {
    super();
    this.form.valueChanges.subscribe(()=>{ if (this.busy || this.pending) return; if (this.count) this.errors=this.check(); });
    this.start();
  }
  get count() { return Object.keys(this.errors).length; }
  protected get draft() { return !!this.panel && this.form.dirty; }
  get user() { const s=this.session.state(); return s.phase==='authenticated'?s.session.userId:''; }
  get claimed() { return !!this.bill?.lines.some(l=>l.gst?.claimable); }
  get canPay() { return this.bill?.status==='posted' && this.bill.balance!.outstandingMinor!=='0'; }
  // A payment cannot come before the last recorded event. A cancellation also follows later stock entries.
  get earliest() { return this.panel==='cancel'?this.cancelling!.earliestDate:this.bill?.balance?.lastEventDate ?? ''; }

  protected reset() { this.bill=undefined; this.dismiss(false); this.pager.items=[]; this.pager.pages.length=0; }
  async load() {
    const loaded=await this.fetch('Loading bill…',async live=>{ const bill=await this.api.detail(this.id); if (live()) this.bill=bill; });
    if (loaded && this.bill && this.bill.status!=='draft') { this.pager.pages.length=0; this.pager.load(); }
  }
  private show(panel:'pay'|'reverse'|'cancel') {
    this.panel=panel; this.errors={}; this.error=this.success='';
    this.form.reset({date:indiaToday()});
    this.focus('[data-panel-heading]');
  }
  startPayment() { if (!this.locked) this.show('pay'); }
  startReversal(payment:PaymentEvent) { if (!this.locked) { this.payment=payment; this.show('reverse'); } }
  async startCancel() {
    if (this.locked) return;
    this.dismiss(false);
    let review:CancelReview|undefined;
    const n=this.generation;
    this.busy='Checking stock and payments…'; this.error=this.success='';
    try { review=await this.api.cancellation(this.id); }
    catch(e) {
      if (!this.live(n)) return;
      this.busy='';
      await this.refuse(e);
      return;
    }
    if (!this.live(n)) return;
    this.busy='';
    if (review.blocked) {
      this.alert(review.blocked==='PURCHASE_HAS_PAYMENTS'?'Reverse the payments on this bill first.'
        :'Some of these goods have already left your stock, so this bill can’t be cancelled.');
      return;
    }
    this.cancelling=review;
    this.show('cancel');
  }
  dismiss(focus=true) {
    this.panel=''; this.payment=this.cancelling=undefined; this.errors={};
    this.form.reset();
    if (focus) this.focus('h1');
  }
  payAll() {
    const c=this.form.controls.amount;
    c.setValue(fromMinor(this.bill!.balance!.outstandingMinor)); c.markAsDirty();
    this.focusField('amount');
  }
  private sum(pick:'billValue'|'removedValue') {
    // Six exact places, summed as whole units.
    const total=this.cancelling!.stock.reduce((n,s)=>{ const [w,p='']=s[pick].split('.'); return n+BigInt(w+p.padEnd(6,'0')); },0n).toString().padStart(7,'0');
    const part=total.slice(-6).replace(/0+$/,'');
    return inr(total.slice(0,-6)+(part?'.'+part:''));
  }
  get difference() {
    return this.cancelling && this.cancelling.valuationDifference!=='0'
      ? 'Your average cost has changed since this bill. The stock leaving is worth '+this.sum('removedValue')+', and the bill added '+this.sum('billValue')+'.':'';
  }
  private check():Errors {
    const p=this.form.getRawValue(), errors:Errors={}, today=indiaToday();
    if (!validDate(p.date)) errors['date']='Enter a valid date.';
    else if (p.date>today) errors['date']='The date can’t be in the future.';
    else if (p.date<this.earliest) errors['date']='Use '+dateText(this.earliest)+' or a later date.';
    if (this.panel==='pay') {
      const amount=p.amount.trim();
      if (!moneyPattern.test(amount) || toMinor(amount)==='0') errors['amount']='Enter an amount above zero, such as 400 or 400.50.';
      else if (BigInt(toMinor(amount))>BigInt(this.bill!.balance!.outstandingMinor)) errors['amount']='Enter no more than '+signedRupees(this.bill!.balance!.outstandingMinor)+'.';
      if (!p.method) errors['method']='Choose how you paid.';
      const issue=textIssue(p.reference,100);
      if (issue) errors['reference']=issue;
    } else {
      const issue=textIssue(p.reason,200,true);
      if (issue) errors['reason']=clean(p.reason)?issue:'Enter a reason.';
    }
    return errors;
  }
  async submit() {
    if (this.locked || !this.panel || !this.bill?.balance) return;
    this.error=this.success='';
    this.errors=this.check();
    if (this.count) { this.alert('Correct the highlighted fields.'); return; }
    const p=this.form.getRawValue(), {id}=this, {version}=this.bill.balance, date=p.date, reason=clean(p.reason);
    if (this.panel==='pay') {
      const reference=clean(p.reference), method=p.method as PayMethod, amountMinor=toMinor(p.amount);
      await this.command('Saving payment…',key=>this.api.act(id,{action:'payments',body:{version,amountMinor,date,method,...(reference?{reference}:{})}},key),
        ()=>this.saved('Payment recorded.'));
    } else if (this.panel==='reverse') {
      const payment=this.payment!.id;
      await this.command('Reversing payment…',key=>this.api.reverse(payment,{version,date,reason},key),()=>this.saved('Payment reversed. The amount is owed again.'));
    } else {
      const review=this.cancelling!, n=this.generation;
      const agreed=await this.ask({title:'Cancel this bill?',action:'Cancel bill',cancel:'Keep bill',
        message:['This removes the stock and the amount owed. The bill stays in your history as cancelled. This can’t be undone.',this.difference,
          this.claimed?'Ask your tax adviser if you already claimed GST on this bill.':''].filter(Boolean).join(' ')})===true;
      if (!this.live(n)) return;
      if (!agreed) { this.focus('[data-command]'); return; }
      if (this.cancelling!==review || this.locked) return;
      await this.command('Cancelling bill…',key=>this.api.act(id,{action:'cancel',body:{version:review.version,date,reason,valuationDifference:review.valuationDifference!}},key),
        ()=>this.saved('Bill cancelled. The stock and the amount owed are removed.'));
    }
  }
  private saved(text:string) {
    this.dismiss();
    void this.load().then(()=>{ if (this.live() && !this.failedRead) this.success=text; });
  }
  async discard() {
    if (this.locked || !this.bill) return;
    const {id,version}=this.bill, n=this.generation;
    if (await this.ask({title:'Discard this draft?',message:'The draft will be deleted. No stock or amount owed changes. This can’t be undone.',action:'Discard draft',cancel:'Keep draft'})!==true) {
      if (this.live(n)) this.focus('[data-command]');
      return;
    }
    if (!this.live(n)) return;
    await this.command('Discarding draft…',key=>this.api.act(id,{action:'discard',body:{version}},key),()=>{
      this.memory.notice='Draft discarded.';
      void this.router.navigate(['/purchases']);
    });
  }
  // The bill is read again, but a payment that was typed stays for another try.
  protected async refuse(e:unknown) {
    const {status,code,fields}=billProblem(e), reason=message(e);
    this.memory.check(e);
    if (!this.live()) return;
    if (status===409 || status===404) {
      const {panel}=this;
      if (panel!=='pay' || code!=='PAYMENT_EXCEEDS_BALANCE' && code!=='STALE_VERSION') this.dismiss(false);
      await this.load();
      if (!this.live() || this.failedRead) return;
      if (!this.canPay && this.panel==='pay') this.dismiss(false);
    }
    this.errors={};
    if (this.panel) for (const field of fields) {
      const name=field==='amountMinor'?'amount':field;
      if (Object.hasOwn(this.form.controls,name)) this.errors[name]='Check this value.';
    }
    this.alert(reason);
  }
}

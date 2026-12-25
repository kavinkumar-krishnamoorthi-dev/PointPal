import { DestroyRef, Directive, HostListener, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { AbstractControl } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiProblem, apiProblem } from '../../core/auth/auth-api';
import { Attempt, commandKey, Intent, Receipt, RecordRow, RecordsApi, Reviewed, Versioned } from '../../core/records/records-api';
import { Decision, Matches, RecordDialog } from './dialog';
import { focusNotice, RecordMemory } from './list';

export type Errors = Record<string,string>;

// Shared draft, conflict, duplicate-review and save-recovery flow.
// Subclasses call start() after their own fields exist.
@Directive()
export abstract class RecordEditor<Row extends RecordRow,Input extends object,Patch extends Versioned,Review extends Reviewed> {
  abstract readonly memory:RecordMemory<unknown>;
  abstract readonly form:AbstractControl;
  abstract readonly labels:Record<string,string>;
  protected abstract readonly api:RecordsApi<Row,Input,Patch,Review,unknown>;
  protected abstract readonly noun:string;
  protected abstract readonly restoreNote:string;
  protected abstract fill(row?:Row):void;
  protected abstract check():Errors;
  protected abstract serialize():Input;
  protected abstract changes(row:Row):Patch;
  protected abstract message(error:unknown):string;
  // Ask about consequences of this draft before saving. Return false to keep editing.
  protected abstract confirmDraft(input:Input):Promise<boolean>;
  protected abstract matches(review:Review):{title:string; review:Matches};

  private readonly route=inject(ActivatedRoute);
  protected readonly router=inject(Router);
  private readonly dialogs=inject(MatDialog);
  private readonly destroy=inject(DestroyRef);
  readonly mode:'create'|'edit'|'detail'=this.route.snapshot.data['mode'];
  id='';
  row?:Row;
  latest?:Row;
  error='';
  errors:Errors={};
  busy='';
  success='';
  failedRead=false;
  conflict=false;
  pending?:Attempt<Input,Patch>;
  canRetry=false;
  private generation=0;
  protected dirty=false;
  protected editable(row:Row) { return row.active; }
  get editing() { return this.mode==='create' || (this.mode==='edit' && !!this.row && this.editable(this.row)); }
  get unsaved() { return !!this.pending || !!(this.editing && (this.form.dirty || this.dirty)); }
  get locked() { return !!(this.pending || this.busy || this.conflict); }
  get count() { return Object.keys(this.errors).length; }

  protected start() {
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe(()=>{
      if (!this.locked) {
        this.errors=this.count?this.check():{};
        this.error='';
      }
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroy)).subscribe(params=>{
      this.generation++;
      this.id=params.get('id')??'';
      this.pending=this.latest=this.row=undefined;
      this.failedRead=this.conflict=this.dirty=this.canRetry=false;
      this.error=this.busy='';
      this.success=this.memory.notice;
      this.memory.notice='';
      this.reset();
      this.begin();
    });
  }
  protected begin() { if (this.mode!=='create') void this.load(); }
  // Read everything this page needs. Supporting data must be assigned only while live.
  protected read(_live:()=>boolean):Promise<Row> { return this.api.detail(this.id); }
  protected live(n=this.generation) { return !this.destroy.destroyed && n===this.generation && this.memory.live(); }
  private reset(row?:Row) { this.fill(row); this.errors={}; }
  protected alert(text:string) { this.error=text; focusNotice(); }
  protected ask(data:Decision) {
    return firstValueFrom(this.dialogs.open<RecordDialog,Decision,boolean|string>(RecordDialog,{
      id:this.noun+'-'+crypto.randomUUID(),data,width:'480px',maxWidth:'94vw',maxHeight:'92dvh',
      autoFocus:'[data-review]',restoreFocus:true,closeOnNavigation:false
    }).afterClosed());
  }
  @HostListener('window:beforeunload',['$event'])
  beforeUnload(e:BeforeUnloadEvent) {
    if (this.memory.live() && this.unsaved) { e.preventDefault(); e.returnValue=true; }
  }
  protected get loading() { return 'Loading '+this.noun+'…'; }
  async canLeave() {
    if (!this.live()) return true;
    if (this.busy && !this.failedRead && this.busy!==this.loading) return false;
    if (!this.unsaved) return true;
    const answer=await this.ask({title:this.pending?'Leave an unconfirmed save?':'Discard changes?',
      message:this.pending?'The change may have succeeded. Leaving removes the recovery key. Check the result before starting another save.':'Your unsaved changes will be lost.',
      action:'Leave',cancel:'Stay'});
    return !this.live() || answer===true;
  }
  async load(compare=false) {
    const n=this.generation;
    this.busy=this.loading; this.error=''; this.failedRead=false;
    try {
      if (!/^[a-f0-9]{24}$/i.test(this.id)) { this.alert('This '+this.noun+' is unavailable.'); return; }
      const row=await this.read(()=>this.live(n));
      if (!this.live(n)) return;
      if (compare && this.editing && this.editable(row)) {
        this.latest=row;
        this.alert('Another change was saved. Compare the latest details with your draft below.');
      } else {
        this.row=row; this.reset(row); this.dirty=this.conflict=false;
        if (compare) this.alert('This '+this.noun+' changed. The latest details are shown. Review them before continuing.');
      }
    } catch(e) {
      if (this.live(n)) this.failRead(e);
    } finally { if (this.live(n)) this.busy=''; }
  }
  protected failRead(e:unknown) {
    this.memory.check(e);
    this.failedRead=true;
    this.alert(this.message(e));
  }
  // Apply a patch to a row for display in the form. Null clears a field.
  protected overlay(row:Row,delta:Patch):Row {
    const draft={...row};
    for (const [key,value] of Object.entries(delta)) if (key!=='version') Object.assign(draft,{[key]:value??undefined});
    return draft;
  }
  resolve(reapply:boolean) {
    if (!this.latest || !this.row) return;
    const delta=this.changes(this.row);
    const draft=reapply?this.overlay(this.latest,delta):this.latest;
    this.row=this.latest; this.latest=undefined; this.conflict=false;
    this.reset(draft); this.dirty=reapply;
    this.error='';
    this.success=reapply?'Draft changes reapplied. Review and save when ready.':'Latest details loaded.';
  }
  async submit() {
    if (this.locked || !this.editing) return;
    this.success=''; this.error='';
    this.errors=this.check();
    if (this.count) { this.alert('Correct the highlighted fields.'); return; }
    const input=this.serialize(), row=this.row;
    if (!await this.confirmDraft(input)) return;
    if (row) {
      const patch=this.changes(row);
      if (Object.keys(patch).length===1) { this.alert('There are no changes to save.'); return; }
      await this.prepare({operation:'update',id:row.id,input:patch});
    } else await this.prepare({operation:'create',input});
  }
  async transition() {
    if (this.locked || !this.row) return;
    const {id,active,version}=this.row, noun=this.noun;
    const action=active?'Archive':'Restore';
    if (await this.ask({title:action+' '+noun+'?',action:action+' '+noun,
      message:active?'This '+noun+' will be unavailable for new selection. Details and activity will remain accessible.':this.restoreNote})!==true) return;
    await this.prepare({operation:active?'archive':'restore',id,input:{version}});
  }
  private async prepare(intent:Intent<Input,Patch>) {
    if (!this.live() || this.locked) return;
    this.busy='Checking for duplicates…'; this.error=this.success='';
    const attempt:Attempt<Input,Patch>={intent,key:commandKey()};
    if (intent.operation!=='archive') {
      try {
        const found=await this.api.review(intent,attempt.key);
        if (!this.live()) return;
        if (found.level!=='none') {
          const review=found as Review;
          this.busy='Review possible duplicates';
          const answer=await this.ask({...this.matches(review),
            message:'Check these '+this.noun+'s before keeping a separate record.',cancel:'Review entry',
            action:intent.operation==='restore'?'Restore separately':'Save separately'});
          this.busy='';
          if (!this.live()) return;
          if (typeof answer==='string') { await this.router.navigate(['/'+this.noun+'s',answer]); return; }
          if (answer!==true) { this.restoreFocus(); return; }
          if (!(Date.parse(review.expiresAt)>Date.now())) { this.alert('Review expired. Check for matches again.'); return; }
          attempt.proof=review.confirmation;
        }
      } catch(e) { await this.reject(e); return; }
    }
    await this.commit(attempt);
  }
  private restoreFocus() {
    requestAnimationFrame(()=>document.querySelector<HTMLElement>('pp-'+this.noun+'s [data-command]')?.focus());
  }
  // Adjust the form to a definite refusal. Runs before field errors are shown.
  protected async refused(_problem:ApiProblem) {}
  private async reject(e:unknown) {
    if (!this.live()) return;
    this.memory.check(e);
    this.busy=''; this.pending=undefined;
    const problem=apiProblem(e);
    if (['STALE_VERSION',this.noun.toUpperCase()+'_STATE_CONFLICT'].includes(problem.code??'') && this.row) {
      this.conflict=true; await this.load(true); return;
    }
    await this.refused(problem);
    if (!this.live()) return;
    for (const key of problem.fields) if (Object.hasOwn(this.labels,key)) this.errors[key]??='Check this value.';
    this.alert(this.message(e));
  }
  private async commit(attempt:Attempt<Input,Patch>) {
    this.busy='Saving '+this.noun+'…'; this.canRetry=false; this.error='';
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
      this.alert(this.canRetry?'Save still unconfirmed. Check again or retry the exact original request.':this.message(e));
    }
  }
  private complete(receipt:Receipt,intent:Intent<Input,Patch>) {
    this.memory.reset();
    this.pending=undefined; this.canRetry=false; this.dirty=false;
    this.form.markAsPristine(); this.busy=this.error='';
    const name=this.noun[0].toUpperCase()+this.noun.slice(1);
    this.success=name+(intent.operation==='archive'?' archived.':intent.operation==='restore'?' restored.':' saved.');
    if (this.mode==='detail') { this.row=undefined; void this.load(); }
    else {
      this.memory.notice=this.success;
      void this.router.navigate(['/'+this.noun+'s',receipt.resultId]);
    }
  }
}

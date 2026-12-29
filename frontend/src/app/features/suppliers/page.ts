import { Component, ChangeDetectionStrategy, inject, OnDestroy } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { SuppliersApi, SupplierSummary } from '../../core/suppliers/suppliers-api';
import { defaults, DirectoryMemory, Pager, rupees } from './shared';
import { focusNotice } from '../records/list';
import { contactIssue, types } from '../records/party';

@Component({
  standalone:true, imports:[RouterLink,ReactiveFormsModule,MatButtonModule],
  changeDetection:ChangeDetectionStrategy.Eager, templateUrl:'./directory.html'
})
export class Directory implements OnDestroy {
  readonly memory=inject(DirectoryMemory);
  private readonly api=inject(SuppliersApi);
  readonly form=inject(FormBuilder).nonNullable.group(this.memory.query);
  readonly pager=new Pager<SupplierSummary>(this.memory.pages,cursor=>this.api.list(this.memory.query,cursor));
  readonly types=types;
  readonly rupees=rupees;
  issue='';
  initial(name:string) { return Array.from(name)[0].toUpperCase(); }
  get filtered() {
    const q=this.memory.query;
    return !!(q.term||q.registrationType);
  }
  constructor() { this.pager.load(); }
  ngAfterViewChecked() {
    if (!this.pager.busy && this.memory.scroll) {
      const y=this.memory.scroll;
      this.memory.scroll=0;
      requestAnimationFrame(()=>window.scrollTo(0,y));
    }
  }
  ngOnDestroy() { if (this.memory.live()) this.memory.scroll=window.scrollY; }
  apply() {
    const q=this.form.getRawValue();
    q.term=q.term.trim();
    this.issue=q.mode!=='name' && !q.term?'Enter a phone number or GSTIN for an exact search.':contactIssue(q.mode,q.term);
    if (this.issue) { focusNotice(); return; }
    if (q.mode!=='name') q.sort='nameAsc';
    this.memory.reset();
    this.memory.query=q;
    this.pager.load();
  }
  reset(archived=false) {
    this.form.reset({...defaults(),status:archived?'archived':'active'});
    this.apply();
  }
}

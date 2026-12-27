import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SuppliersApi } from '../../core/suppliers/suppliers-api';
import { followRecord, Timeline, TimelineEvent } from '../records/timeline';
import { labels, Pager } from './shared';

@Component({
  standalone:true,imports:[Timeline],changeDetection:ChangeDetectionStrategy.Eager,
  template:`<record-timeline noun="supplier" [id]="target.id" [invalid]="target.invalid" [pager]="pager" [labels]="labels" [actions]="actions"/>`
})
export class Activity {
  private readonly api=inject(SuppliersApi);
  readonly labels=labels;
  readonly actions={'supplier.create':'Supplier created','supplier.update':'Supplier updated','supplier.archive':'Supplier archived',
    'supplier.restore':'Supplier restored','supplier.duplicateOverride':'Duplicate override confirmed'};
  readonly target={id:'',invalid:false};
  readonly pager=new Pager<TimelineEvent>([],cursor=>this.api.activity(this.target.id,cursor));
  constructor() { followRecord(this.target,this.pager); }
}

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CustomersApi } from '../../core/customers/customers-api';
import { followRecord, Timeline, TimelineEvent } from '../records/timeline';
import { labels, Pager } from './shared';

@Component({
  standalone:true,imports:[Timeline],changeDetection:ChangeDetectionStrategy.Eager,
  template:`<record-timeline noun="customer" [id]="target.id" [invalid]="target.invalid" [pager]="pager" [labels]="labels" [actions]="actions"/>`
})
export class Activity {
  private readonly api=inject(CustomersApi);
  readonly labels=labels;
  readonly actions={'customer.create':'Customer created','customer.update':'Customer updated','customer.archive':'Customer archived',
    'customer.restore':'Customer restored','customer.duplicateOverride':'Duplicate override confirmed'};
  readonly target={id:'',invalid:false};
  readonly pager=new Pager<TimelineEvent>([],cursor=>this.api.activity(this.target.id,cursor));
  constructor() { followRecord(this.target,this.pager); }
}

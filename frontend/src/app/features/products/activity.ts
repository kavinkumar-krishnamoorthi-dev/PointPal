import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ProductsApi } from '../../core/products/products-api';
import { followRecord, Timeline, TimelineEvent } from '../records/timeline';
import { labels, Pager } from './shared';

@Component({
  standalone:true,imports:[Timeline],changeDetection:ChangeDetectionStrategy.Eager,
  template:`<record-timeline noun="product" [id]="target.id" [invalid]="target.invalid" [pager]="pager" [labels]="labels" [actions]="actions"/>`
})
export class Activity {
  private readonly api=inject(ProductsApi);
  readonly labels=labels;
  readonly actions={'product.create':'Product created','product.update':'Product updated','product.archive':'Product archived',
    'product.restore':'Product restored','product.duplicateOverride':'Repeated barcode confirmed'};
  readonly target={id:'',invalid:false};
  readonly pager=new Pager<TimelineEvent>([],cursor=>this.api.activity(this.target.id,cursor));
  constructor() { followRecord(this.target,this.pager); }
}

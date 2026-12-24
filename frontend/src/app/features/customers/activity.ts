import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CustomersApi, CustomerEvent } from '../../core/customers/customers-api';
import { labels, Pager } from './shared';

@Component({
  standalone:true,imports:[RouterLink,MatButtonModule],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <a class="back" [routerLink]="['/customers',id]">‹ Customer details</a>
    <header class="cm-title"><div><h1 tabindex="-1" data-route-heading>Customer activity</h1>
      <p>Newest changes first · India Standard Time</p></div></header>
    <section class="cm-panel" [attr.aria-busy]="pager.busy">
      @if(pager.busy){<p role="status">Loading activity…</p>}
      @else if(invalid){<p role="alert">This customer is unavailable.</p>}
      @else if(pager.error){
        <div role="alert" tabindex="-1" class="notice error">{{pager.error}}
          <button mat-button (click)="pager.expired?pager.move(0):pager.load()">{{pager.expired?'First page':'Retry'}}</button>
        </div>
      } @else {
        <ol class="timeline">
          @for(event of pager.items; track $index){
            <li><div class="cm-title">
              <h2>{{actions[event.action]}}</h2>
              <time [attr.datetime]="event.occurredAt">{{date.format(timestamp(event.occurredAt))}} IST</time></div>
              <p>{{changed(event)}}</p><small>Revision {{event.version}} · Actor {{event.actorId}}</small>
            </li>
          } @empty {<p role="status">No activity recorded yet.</p>}
        </ol>
        @if (pager.next || pager.pages.length){
          <div class="actions pager"><button mat-stroked-button [disabled]="!pager.pages.length" (click)="pager.move(-1)">Previous</button>
            <span role="status">Page {{pager.pages.length+1}}</span><button mat-stroked-button [disabled]="!pager.next" (click)="pager.move(1)">Next</button></div>
        }
      }
    </section>`
})
export class Activity {
  private readonly api=inject(CustomersApi);
  readonly date=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
  readonly timestamp=Date.parse;
  readonly actions={'customer.create':'Customer created','customer.update':'Customer updated','customer.archive':'Customer archived',
    'customer.restore':'Customer restored','customer.duplicateOverride':'Duplicate override confirmed'};
  id='';
  invalid=false;
  readonly pager=new Pager<CustomerEvent>([],cursor=>this.api.activity(this.id,cursor));
  constructor() {
    inject(ActivatedRoute).paramMap.pipe(takeUntilDestroyed()).subscribe(p=>{
      this.id=p.get('id')??'';
      this.invalid=!/^[a-f0-9]{24}$/i.test(this.id);
      this.pager.pages.length=0;
      if (!this.invalid) this.pager.load();
    });
  }
  changed(event:CustomerEvent){return event.changedFields.map(k=>labels[k]).join(', ');}
}

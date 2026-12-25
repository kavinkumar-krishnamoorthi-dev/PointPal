import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RecordPager } from './list';

export type TimelineEvent = { actorId:string; occurredAt:string; version:number; action:string; changedFields:string[]; importId?:string };
@Component({
  selector:'record-timeline',standalone:true,imports:[RouterLink,MatButtonModule],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <a class="back" [routerLink]="['/'+noun+'s',id]">‹ {{title}} details</a>
    <header class="cm-title"><div><h1 tabindex="-1" data-route-heading>{{title}} activity</h1>
      <p>Newest changes first · India Standard Time</p></div></header>
    <section class="cm-panel" [attr.aria-busy]="pager.busy">
      @if(pager.busy){<p role="status">Loading activity…</p>}
      @else if(invalid){<p role="alert">This {{noun}} is unavailable.</p>}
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
              <p>{{changed(event)}}</p>
              @if(event.importId){<p>Imported from CSV</p>}
              <small>Revision {{event.version}} · Actor {{event.actorId}}</small>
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
export class Timeline {
  @Input({required:true}) noun!:string;
  @Input({required:true}) id!:string;
  @Input({required:true}) invalid!:boolean;
  @Input({required:true}) pager!:RecordPager<TimelineEvent>;
  @Input({required:true}) labels!:Record<string,string>;
  @Input({required:true}) actions!:Record<string,string>;
  readonly date=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
  readonly timestamp=Date.parse;
  get title() { return this.noun[0].toUpperCase()+this.noun.slice(1); }
  changed(event:TimelineEvent) { return event.changedFields.map(k=>this.labels[k]).join(', '); }
}
// Follow the route's record. Never request a malformed identifier.
export function followRecord(target:{id:string; invalid:boolean},pager:RecordPager<TimelineEvent>) {
  inject(ActivatedRoute).paramMap.pipe(takeUntilDestroyed()).subscribe(p=>{
    target.id=p.get('id')??'';
    target.invalid=!/^[a-f0-9]{24}$/i.test(target.id);
    pager.pages.length=0;
    if (!target.invalid) pager.load();
  });
}

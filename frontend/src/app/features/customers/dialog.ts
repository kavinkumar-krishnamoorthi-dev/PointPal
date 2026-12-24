import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { Warning } from '../../core/customers/customers-api';
import { labels } from './shared';

export interface Decision { title:string; message:string; action:string; review?:Warning; cancel?:string }
@Component({
  standalone:true,imports:[MatDialogModule,MatButtonModule],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <h2 mat-dialog-title>{{data.title}}</h2>
    <mat-dialog-content>
      <p>{{data.message}}</p>
      @if (data.review; as review) {
        <ul>
          @for (item of review.matches;track item.id) {
            <li><strong>{{item.name}}</strong> · {{item.active?'Active':'Archived'}}
              <div>{{reasons(item.fields)}} {{item.phoneHint}} {{item.gstinHint}}</div>
              <button mat-button [mat-dialog-close]="item.id" [attr.aria-label]="'Open existing '+item.name">Open existing</button>
            </li>
          }
        </ul>
        @if (review.more){ <p>Only the first ten matches are shown.</p> }
        @if (review.level==='strong'){
          <label><input type="checkbox" (change)="ack.set(!ack())"> I checked the matching GSTIN and confirm these are separate customers.</label>
        }
        @if (expired()){ <p role="alert">Review expired. Return and check for matches again.</p> }
      }
    </mat-dialog-content>
    <mat-dialog-actions>
      <button mat-stroked-button data-review [mat-dialog-close]="false">{{data.cancel || 'Cancel'}}</button>
      <button mat-flat-button [mat-dialog-close]="true" [disabled]="expired() || (data.review?.level==='strong' && !ack())">{{data.action}}</button>
    </mat-dialog-actions>`,
  styles:[`
    :host {display:block; overflow-wrap:anywhere}
    ul {padding:0;list-style:none}
    li {border-top:1px solid var(--pp-border);padding:10px 0}
    p {margin-top:0}
    label {display:flex;gap:10px;align-items:start;cursor:pointer;color:var(--pp-primary)}
    input {flex:none;width:20px;height:20px}
    button {height:auto;min-height:44px;white-space:normal;max-width:100%}
    mat-dialog-actions {gap:8px}
    [role=alert] {color:var(--pp-danger)}
  `]
})
export class CustomerDialog {
  readonly data=inject<Decision>(MAT_DIALOG_DATA);
  readonly expired=signal(false);
  readonly ack=signal(false);
  reasons(fields:Warning['matches'][number]['fields']) { return fields.map(k=>labels[k]).join(', '); }
  constructor() {
    if (this.data.review) {
      const timer=setTimeout(()=>this.expired.set(true),Math.max(0,Date.parse(this.data.review.expiresAt)-Date.now()));
      inject(DestroyRef).onDestroy(()=>clearTimeout(timer));
    }
  }
}

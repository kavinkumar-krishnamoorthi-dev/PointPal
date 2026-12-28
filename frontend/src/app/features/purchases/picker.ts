import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, inject, Input, OnDestroy, OnInit } from '@angular/core';
import { FormControl } from '@angular/forms';
import { Observable, Subscription } from 'rxjs';
import { distinctUntilChanged } from 'rxjs/operators';

export type Choice={id:string;name:string};

// A text box that finds one saved record. Nothing counts as chosen until it is picked from the list.
@Component({
  selector:'record-picker',standalone:true,changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <label [for]="field">{{label}} @if(required){<span aria-hidden="true">*</span>}</label>
    <input type="text" role="combobox" autocomplete="off" [id]="field" [value]="text" [disabled]="control.disabled"
      (input)="type($any($event.target).value)" (keydown)="key($event)" (blur)="leave()"
      aria-autocomplete="list" [attr.aria-expanded]="open" [attr.aria-controls]="open?field+'-options':null"
      [attr.aria-activedescendant]="open && active>=0?field+'-option-'+active:null" [attr.aria-required]="required"
      [attr.aria-invalid]="!!error" [attr.aria-describedby]="described" [placeholder]="placeholder">
    @if (open) {
      <ul role="listbox" [id]="field+'-options'" [attr.aria-label]="label+' matches'">
        @for (item of items;track item.id;let i=$index) {
          <li role="option" [id]="field+'-option-'+i" [attr.aria-selected]="i===active" [class.active]="i===active"
            (mousedown)="$event.preventDefault()" (click)="pick(item)">{{item.name}} <small>{{detail(item)}}</small></li>
        }
      </ul>
    }
    <small [id]="field+'-status'" aria-live="polite">{{status || (control.value?detail(control.value):'')}}</small>
    @if (error) { <span class="field-error" [id]="field+'-error'">{{error}}</span> }`
})
export class Picker<T extends Choice> implements OnInit, OnDestroy {
  @Input({required:true}) control!:FormControl<T|null>;
  @Input({required:true}) field!:string;
  @Input({required:true}) label!:string;
  @Input({required:true}) search!:(term:string)=>Observable<T[]>;
  @Input() detail:(item:T)=>string=()=>'';
  @Input() error?:string;
  @Input() required=false;
  @Input() placeholder='Type to search';
  text='';
  items:T[]=[];
  open=false;
  active=-1;
  status='';
  private timer?:ReturnType<typeof setTimeout>;
  private request?:Subscription;
  private value?:Subscription;
  // A scanner types and presses Enter before any result can arrive.
  private accept=false;
  private readonly changes=inject(ChangeDetectorRef);
  private readonly host=inject<ElementRef<HTMLElement>>(ElementRef);
  get described() { return [this.error && this.field+'-error',this.field+'-status'].filter(Boolean).join(' '); }

  ngOnInit() {
    this.text=this.control.value?.name??'';
    this.value=this.control.valueChanges.pipe(distinctUntilChanged()).subscribe(v=>{
      if (v) this.text=v.name;
      else if (!this.focused) this.text='';
    });
  }
  ngOnDestroy() { this.stop(); this.value?.unsubscribe(); }
  private get focused() { return this.host.nativeElement.contains(document.activeElement); }
  private stop() { clearTimeout(this.timer); this.request?.unsubscribe(); this.timer=this.request=undefined; this.accept=false; }
  private close() { this.open=false; this.items=[]; this.active=-1; }
  type(text:string) {
    this.stop(); this.close();
    if (this.control.value) { this.control.setValue(null); this.control.markAsDirty(); }
    this.text=text; this.status='';
    if (text.trim()) this.timer=setTimeout(()=>this.find(),250);
  }
  private find() {
    const term=this.text.trim();
    clearTimeout(this.timer); this.timer=undefined;
    this.request?.unsubscribe();
    this.status='Searching…';
    this.request=this.search(term).subscribe({
      next:items=>{
        const accept=this.accept;
        this.request=undefined; this.accept=false;
        this.items=items.slice(0,10); this.open=!!items.length && this.focused; this.active=items.length?0:-1;
        this.status=items.length?items.length>10?'First 10 matches. Type more to narrow them.':items.length+(items.length===1?' match.':' matches.'):'No match. Check the spelling.';
        if (accept && items.length===1) this.pick(items[0]);
        this.changes.markForCheck();
      },
      error:()=>{ this.request=undefined; this.accept=false; this.status='Search failed. Type again to retry.'; this.changes.markForCheck(); }
    });
  }
  pick(item:T) {
    this.stop(); this.close();
    this.text=item.name; this.status='';
    this.control.setValue(item); this.control.markAsDirty();
  }
  key(e:KeyboardEvent) {
    if (e.key==='Escape' && this.open) { e.preventDefault(); this.close(); return; }
    if (e.key==='ArrowDown' || e.key==='ArrowUp') {
      e.preventDefault();
      if (this.open) this.active=(this.active+(e.key==='ArrowDown'?1:-1)+this.items.length)%this.items.length;
      else if (this.text.trim() && !this.control.value) this.find();
      return;
    }
    if (e.key!=='Enter' || this.control.value || !this.text.trim()) return;
    // Enter chooses here. It must not submit the form or move to another line.
    e.preventDefault(); e.stopPropagation();
    if (this.open && this.active>=0) this.pick(this.items[this.active]);
    else if (this.timer || this.request) { if (this.timer) this.find(); this.accept=true; }
    else this.find();
  }
  leave() { this.close(); if (!this.control.value && this.text.trim()) this.status='Nothing chosen yet. Pick one from the list.'; }
}

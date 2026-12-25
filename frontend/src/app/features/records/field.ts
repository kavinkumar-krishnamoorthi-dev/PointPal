import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { AbstractControl, FormControl, ReactiveFormsModule } from '@angular/forms';

@Component({
  selector:'cm-field',standalone:true,imports:[ReactiveFormsModule],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <label [for]="field">{{label}} @if(required){<span aria-hidden="true">*</span>}</label>
    @if (choices) {
      <select [id]="field" [formControl]="control" [attr.aria-required]="required" [attr.aria-invalid]="!!error"
        [attr.aria-describedby]="described">
        @for (option of keys;track option){ <option [value]="option">{{choices[option]}}</option> }
      </select>
    } @else {
      <input [id]="field" [type]="type" [formControl]="control" [attr.inputmode]="numeric?'numeric':inputmode" [attr.list]="suggestions?field+'-list':null"
        [attr.aria-required]="required" [attr.aria-invalid]="!!error" [attr.aria-describedby]="described">
      @if (suggestions) { <datalist [id]="field+'-list'">@for (s of suggestions;track s){ <option [value]="s"></option> }</datalist> }
    }
    @if(hint){ <small [id]="field+'-hint'">{{hint}}</small> }
    @if(error){ <span class="field-error" [id]="field+'-error'">{{error}}</span> }
  `
})
export class Field {
  @Input({required:true}) field!:string;
  @Input({required:true}) label!:string;
  @Input({required:true}) group!:AbstractControl;
  @Input() choices?:Record<string,string>;
  @Input() error?:string;
  @Input() required=false;
  @Input() numeric=false;
  @Input() type='text';
  @Input() inputmode:string|null=null;
  @Input() hint='';
  @Input() suggestions?:string[];
  get described() { return [this.error && this.field+'-error',this.hint && this.field+'-hint'].filter(Boolean).join(' ')||null; }
  get keys() { return Object.keys(this.choices!); }
  get control() { return this.group.get(this.field)! as FormControl; }
}

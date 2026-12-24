import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { AbstractControl, FormControl, ReactiveFormsModule } from '@angular/forms';

@Component({
  selector:'cm-field',standalone:true,imports:[ReactiveFormsModule],changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    <label [for]="field">{{label}} @if(required){<span aria-hidden="true">*</span>}</label>
    @if (choices) {
      <select [id]="field" [formControl]="control" [attr.aria-required]="required" [attr.aria-invalid]="!!error"
        [attr.aria-describedby]="error?field+'-error':null">
        @for (option of keys;track option){ <option [value]="option">{{choices[option]}}</option> }
      </select>
    } @else {
      <input [id]="field" [type]="type" [formControl]="control" [attr.inputmode]="numeric?'numeric':null"
        [attr.aria-required]="required" [attr.aria-invalid]="!!error" [attr.aria-describedby]="error?field+'-error':null">
    }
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
  get keys() { return Object.keys(this.choices!); }
  get control() { return this.group.get(this.field)! as FormControl; }
}

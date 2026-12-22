import { Component, input } from '@angular/core';
import { AbstractControl, FormControl, ReactiveFormsModule, ValidatorFn } from '@angular/forms';

export const normalize = (s: string) => s.normalize('NFC').replace(/\r\n?/g, '\n').trim();

export function plain(max: number, lines: number, publicText = false, optional = false): ValidatorFn {
  return ({ value: raw }: AbstractControl<string>) => {
    const value = normalize(raw);
    if (/[\p{Cc}\p{Cs}]/u.test(raw.replace(/[\r\n]/g, '')) ||
        /[<>]|\{\{|\}\}|\$\{|(?:javascript|vbscript|data)\s*:|https?:\/\//i.test(value)) {
      return { hint: 'Use plain text without links, markup or control characters.' };
    }
    if (!value && !optional) return { required: true };
    if (Array.from(value).length > max || value.split('\n').length > lines)
      return { hint: 'Use at most ' + max + ' characters and ' + lines + (lines === 1 ? ' line.' : ' lines.') };
    if (publicText && /(?:\b(?:ifsc|upi|bank account|paymentDetails)\s*[:=]|[\w.-]+@[\w.-]+|\b[A-Z]{4}0[A-Z0-9]{6}\b|(?:\d[ -]?){6})/i.test(value))
      return { hint: 'Remove payment details, email addresses or long digit sequences. Use Payment Settings for payment information.' };
    return null;
  };
}

@Component({
  selector: 'pp-notes', imports: [ReactiveFormsModule],
  template: `
    <label [for]="field()">{{ label() }}</label>
    <textarea [id]="field()" rows="4" [formControl]="control()" autocomplete="off" spellcheck="false"
      [attr.aria-invalid]="invalid" [attr.aria-describedby]="field() + '-help'"></textarea>
    <span [id]="field() + '-help'">
      @if (invalid) {
        <span class="field-error" role="alert">{{ control().getError('hint') || 'Check this text and try again.' }}</span>
      } @else { {{ help() }} }
    </span>
  `,
  styles: `
    :host { display: grid; gap: 6px; margin-top: 18px; }
    label { font-weight: 600; font-size: .91rem; }
    textarea { font: inherit; min-width: 0; resize: vertical; border: 1px solid #75859c; padding: 10px; border-radius: 7px; }
    textarea:focus-visible { outline: 3px solid var(--pp-accent); outline-offset: 3px; }
    span { font-size: .88rem; color: var(--pp-muted); }
    .field-error { color: var(--pp-danger); }
  `,
})
export class Notes {
  readonly control = input.required<FormControl<string>>();
  readonly field = input.required<string>();
  readonly label = input.required<string>();
  readonly help = input.required<string>();
  get invalid() { return this.control().invalid && (this.control().dirty || this.control().touched); }
}

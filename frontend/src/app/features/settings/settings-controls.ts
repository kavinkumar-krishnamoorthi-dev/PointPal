import { SettingsStore } from '../../core/settings/settings-store';
import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { INDIAN_STATES } from '../../core/settings/states';
import { EditorForm } from './settings-form';

@Component({
  selector: 'pp-field',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <label [for]="fieldId()">{{ label() }} @if (required()) { <span aria-hidden="true">*</span> }</label>
    <input [id]="fieldId()" [formControl]="control()" [attr.autocomplete]="autocomplete()" spellcheck="false"
      [attr.inputmode]="mode()" [attr.aria-required]="required()"
      [attr.aria-invalid]="invalid" [attr.aria-describedby]="invalid ? fieldId() + '-error' : null" />
    @if (invalid) {
      <span class="field-error" [id]="fieldId() + '-error'" role="alert">{{ message }}</span>
    }
  `,
  styles: `
    :host { display: grid; align-content: start; gap: 6px; min-width: 0; }
    label { font-size: .91rem; font-weight: 600; }
    input {
      min-width: 0; width: 100%; font-size: 1rem; color: var(--pp-text); border-radius: 7px; padding: 9px 11px;
      border: 1px solid #75859c; min-height: 44px; background: var(--pp-surface);
    }
    input[aria-invalid=true] { border-color: var(--pp-danger); }
    label span { color: var(--pp-danger); }
  `,
})
export class SettingsField {
  readonly control = input.required<FormControl<string>>();
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  readonly required = input(false);
  readonly autocomplete = input('off');
  readonly mode = input('text');
  readonly format = input('Check this value.');
  get invalid() {
    const c = this.control();
    return c.invalid && (c.touched || c.dirty);
  }
  get message() {
    const c = this.control();
    if (c.hasError('required')) return 'Enter ' + this.label().toLowerCase() + '.';
    if (c.hasError('limit')) return 'Use at most ' + c.getError('limit') + ' characters.';
    if (c.hasError('controlCharacter')) return 'Remove control characters.';
    if (c.hasError('server')) return 'Check this value and try again.';
    return c.getError('hint') ?? this.format();
  }
}

@Component({
  selector: 'pp-address',
  imports: [SettingsField],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <pp-field [fieldId]="prefix() + 'line1'" [control]="fields().line1" label="Address line 1" [required]="true" autocomplete="address-line1" />
    <pp-field [fieldId]="prefix() + 'line2'" [control]="fields().line2" label="Address line 2" autocomplete="address-line2" />
    <pp-field [fieldId]="prefix() + 'city'" [control]="fields().city" label="City" [required]="true" autocomplete="address-level2" />
    <pp-field [fieldId]="prefix() + 'postalCode'" [control]="fields().postalCode" label="PIN code" [required]="true"
      mode="numeric" autocomplete="postal-code" format="Enter six digits starting with 1–9." />
    @if (!prefix()) {
    <dl><div><dt>State or Union Territory</dt><dd>{{ states[stateCode()] }} ({{ stateCode() }})</dd></div>
      <div><dt>Country</dt><dd>India</dd></div></dl>
    <p>State changes require registration review in GST and Tax, planned for a later update.</p>
    }
  `,
  styles: `
    :host { display: contents; }
    dl, p { grid-column: 1 / -1; margin: 0; font-size: .9rem; color: var(--pp-muted); }
    dl { display: flex; gap: 12px 36px; flex-wrap: wrap; padding-top: 2px; }
    dd { margin: 2px 0 0; font-weight: 600; color: var(--pp-text); }
    p { margin-top: -6px; }
  `,
})
export class AddressFields {
  readonly prefix = input('');
  readonly states = INDIAN_STATES;
  readonly fields = input.required<EditorForm['controls']['address']['controls']>();
  readonly stateCode = input.required<string>();
}

@Component({
  selector: 'pp-heading',
  template: `<h1 tabindex="-1" data-route-heading>{{ title() }}</h1><p><ng-content /></p>`,
  styles: `
    h1 { margin: 0; width: fit-content; font-size: clamp(1.35rem, 3vw, 1.7rem); color: var(--pp-primary); letter-spacing: -.035em; }
    h1:focus-visible { border-radius: 4px; outline-width: 2px; }
    p { color: var(--pp-muted); margin: 4px 0 20px; font-size: .95rem; }
  `,
})
export class SectionHeading { readonly title = input.required<string>(); }

@Component({
  selector: 'pp-actions',
  imports: [MatButtonModule],
  template: `
    <button mat-button type="button" [disabled]="locked() || (!allowClose() && !dirty())" (click)="cancel.emit()">Cancel</button>
    <button mat-flat-button type="submit" [disabled]="locked() || !dirty() || invalid()">{{ action() }}</button>
  `,
  styles: `
    :host { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
    button { min-height: 44px; }
  `,
})
export class SaveActions {
  readonly locked = input.required<boolean>();
  readonly dirty = input.required<boolean>();
  readonly invalid = input.required<boolean>();
  readonly action = input('Save changes');
  readonly allowClose = input(false);
  readonly cancel = output<void>();
}

export type Question = { title: string; description: string; action: string };
@Component({
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ question.title }}</h2>
    <mat-dialog-content>{{ question.description }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button [mat-dialog-close]="false">Go back</button>
      <button mat-flat-button [mat-dialog-close]="true">{{ question.action }}</button>
    </mat-dialog-actions>
  `,
  styles: 'button { min-height: 44px; }',
})
export class SettingsConfirmation {
  readonly question = inject<Question>(MAT_DIALOG_DATA);
}

@Component({
  selector: 'pp-feedback',
  imports: [MatButtonModule],
  template: `
    @if (store.phase() === 'loading') { <p role="status">Loading settings…</p> }
    @if (store.message()) {
      <div class="notice" [class.warning]="store.phase() === 'conflict'" [class.error]="store.phase() !== 'conflict'"
        tabindex="-1" role="alert">
        {{ store.message() }}
        @if (store.problem()?.reference; as reference) { <small>Support reference {{ reference }}</small> }
        @if (store.phase() === 'conflict') {
          <button mat-button type="button" (click)="reload.emit()">Reload settings</button>
        } @else if (store.phase() === 'unresolved') {
          <button mat-button type="button" (click)="store.check()">Check again</button>
          @if (store.canRetry()) { <button mat-button type="button" (click)="retry.emit()">Review retry</button> }
        } @else if (!store.snapshot()) {
          <button mat-button type="button" (click)="reload.emit()">Try again</button>
        }
      </div>
    }
    @if (store.success()) { <p tabindex="-1" role="status" class="notice success">{{ store.success() }}</p> }
    @if (store.phase() === 'checking') { <p role="status">Checking save…</p> }
    @if (store.phase() === 'saving') { <p role="status">Saving changes…</p> }
  `,
  styles: ':host { display: contents; } .notice button { display: block; min-height: 44px; }',
})
export class SettingsFeedback {
  readonly store = inject(SettingsStore);
  readonly reload = output<void>();
  readonly retry = output<void>();
}

@Component({
  selector: 'pp-choice',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <label [for]="fieldId()">{{ label() }}</label>
    <select [id]="fieldId()" [formControl]="control()" [attr.aria-invalid]="invalid"
      [attr.aria-describedby]="invalid ? fieldId() + '-error' : null">
      <ng-content />
    </select>
    @if (invalid) {
      <span role="alert" class="field-error" [id]="fieldId() + '-error'">Check this selection.</span>
    }
  `,
  styles: `
    :host { display: grid; align-content: start; min-width: 0; gap: 6px; }
    label { font-size: .91rem; font-weight: 600; }
    select { font: inherit; font-size: 1rem; width: 100%; min-width: 0; min-height: 44px; padding: 8px;
      border: 1px solid #75859c; color: var(--pp-text); background: var(--pp-surface); border-radius: 7px; }
    select:focus-visible { outline: 3px solid var(--pp-accent); outline-offset: 3px; }
  `,
})
export class Choice<T extends string> {
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  readonly control = input.required<FormControl<T>>();
  get invalid() { return this.control().invalid && (this.control().touched || this.control().dirty); }
}

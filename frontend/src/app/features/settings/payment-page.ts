import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { PaymentEdit, Settings, SettingsChange } from '../../core/settings/settings-api';
import { EditorPage } from './editor-page';
import { Notes, normalize, plain } from './preferences';
import { SaveActions, SectionHeading, SettingsFeedback, SettingsField } from './settings-controls';

type Action = PaymentEdit['action'];
type Summary = Settings['payment'];
const fields: Record<Action, string[]> = {
  replaceBank: ['holder', 'bankName', 'branch', 'accountNumber', 'confirm', 'ifsc'],
  replaceUpi: ['upiId'], replaceInstructions: ['instructions'], visibility: ['showBank', 'showUpi'],
  removeBank: [], removeUpi: [], removeInstructions: [],
};

@Component({
  imports: [ReactiveFormsModule, MatButtonModule, SettingsField, Notes, SectionHeading, SettingsFeedback, SaveActions],
  templateUrl: './payment-page.html', styleUrl: './settings-editor.scss', changeDetection: ChangeDetectionStrategy.Eager,
})
export class PaymentPage extends EditorPage {
  readonly groups = [
    { label: 'Bank account', present: 'bankPresent', replace: 'replaceBank', remove: 'removeBank' },
    { label: 'UPI', present: 'upiPresent', replace: 'replaceUpi', remove: 'removeUpi' },
    { label: 'Payment instructions', present: 'instructionsPresent', replace: 'replaceInstructions', remove: 'removeInstructions' },
  ] as const;
  readonly titles: Record<Action, string> = {
    replaceBank: 'Enter bank account', replaceUpi: 'Enter UPI ID', replaceInstructions: 'Enter payment instructions',
    removeBank: 'Remove bank account', removeUpi: 'Remove UPI', removeInstructions: 'Remove payment instructions',
    visibility: 'Invoice payment visibility',
  };
  private readonly operation = new FormControl<Action | null>(null, Validators.required);
  get mode() { return this.operation.value; }
  readonly form = inject(FormBuilder).nonNullable.group({
    holder: ['', plain(120, 1)], bankName: ['', plain(120, 1)], branch: ['', plain(120, 1, false, true)],
    accountNumber: ['', [Validators.required, Validators.pattern(/^[0-9]{6,34}$/)]],
    confirm: ['', Validators.required],
    ifsc: ['', [Validators.required, Validators.pattern(/^[A-Z]{4}0[A-Z0-9]{6}$/)]],
    upiId: ['', [Validators.required, Validators.maxLength(128), Validators.pattern(/^(?=[^@]*[a-zA-Z0-9])[a-zA-Z0-9._-]+@(?=.*[a-zA-Z0-9])[a-zA-Z0-9.-]+$/)]],
    instructions: ['', plain(500, 8)], showBank: false, showUpi: false,
  });
  readonly f = this.form.controls;

  constructor() {
    super();
    this.f.confirm.addValidators(c => c.value === this.f.accountNumber.value ? null : { hint: 'Account numbers must match.' });
    this.f.accountNumber.valueChanges.pipe(takeUntilDestroyed()).subscribe(() =>
      this.f.confirm.updateValueAndValidity({ emitEvent: false }));
    this.watch(this.form);
    effect(() => {
      // A confirmed payment awaiting a fresh projection needs only a receipt check.
      if (this.store.phase() === 'unresolved' && !this.store.canRetry()) this.reset();
    });
  }

  edit(mode: Action, summary: Summary) {
    if (this.mode || this.locked) return;
    this.operation.setValue(mode);
    this.store.resetFeedback();
    this.form.reset({ showBank: summary.showBank, showUpi: summary.showUpi }, { emitEvent: false });
    for (const [name, control] of Object.entries(this.f)) {
      if (fields[mode].includes(name) && !(name === 'showBank' && !summary.bankPresent) &&
          !(name === 'showUpi' && !summary.upiPresent)) control.enable({ emitEvent: false });
      else control.disable({ emitEvent: false });
    }
    this.store.dirty.set(mode.startsWith('remove'));
    this.focus('#payment-edit');
  }

  protected reset() {
    this.operation.reset();
    this.form.reset(undefined, { emitEvent: false });
  }
  // Removal has no editable fields. Its intent is the explicit group selection.
  protected activeForm() { return this.mode?.startsWith('remove') ? this.operation : this.form; }
  protected changed(data: Settings) {
    if (this.mode === 'visibility') return this.f.showBank.value !== data.payment.showBank || this.f.showUpi.value !== data.payment.showUpi;
    return !!this.mode && (this.mode.startsWith('remove') || Object.values(this.form.value).some(Boolean));
  }
  protected command(data: Settings): SettingsChange | undefined {
    const action = this.mode;
    if (!action || this.form.invalid || !this.changed(data)) return;
    const v = this.form.getRawValue();
    let changes: PaymentEdit;
    switch (action) {
      case 'replaceBank':
        changes = { action, bank: { holder: normalize(v.holder), bankName: normalize(v.bankName),
          ...(normalize(v.branch) && { branch: normalize(v.branch) }), accountNumber: v.accountNumber, ifsc: v.ifsc } };
        break;
      case 'replaceUpi': changes = { action, upiId: v.upiId }; break;
      case 'replaceInstructions': changes = { action, instructions: normalize(v.instructions) }; break;
      case 'visibility':
        if ((v.showBank && !data.payment.bankPresent) || (v.showUpi && !data.payment.upiPresent)) return;
        changes = { action, showBank: v.showBank, showUpi: v.showUpi };
        break;
      default: changes = { action };
    }
    return { section: 'payment', version: data.version, changes };
  }
}

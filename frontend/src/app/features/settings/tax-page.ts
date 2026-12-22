import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { Settings, TaxRate } from '../../core/settings/settings-api';
import { INDIAN_STATES } from '../../core/settings/states';
import { EditorPage } from './editor-page';
import { RateList } from './rate-list';
import { AddressFields, Choice, SaveActions, SectionHeading, SettingsFeedback, SettingsField } from './settings-controls';
import { prepareRate, rateChange, rateForm, RateMode, registrationChange, registrationDraft, registrationForm, treatments } from './tax-form';

@Component({
  imports: [ReactiveFormsModule, MatButtonModule, SettingsFeedback, SectionHeading, Choice, SettingsField, SaveActions, AddressFields, RateList],
  templateUrl: './tax-page.html',
  styleUrl: './settings-editor.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class TaxPage extends EditorPage {
  private readonly fb = inject(FormBuilder);
  readonly registration = registrationForm(this.fb);
  readonly fields = this.registration.controls;
  readonly rate = rateForm(this.fb);
  readonly rates = this.rate.controls;
  readonly states = INDIAN_STATES;
  readonly options = Object.entries(INDIAN_STATES).sort((a, b) => a[1].localeCompare(b[1]));
  readonly treatments = treatments;
  readonly titles = { registration: 'Edit registration', newRate: 'Add tax rate', successor: 'Add successor', retire: 'Retire rate' };
  mode?: 'registration' | RateMode;
  row?: TaxRate;

  constructor() {
    super();
    this.fields.registrationType.valueChanges.pipe(takeUntilDestroyed()).subscribe(value => {
      if (value === 'unregistered') this.fields.gstin.reset('', { emitEvent: false });
      this.fields.gstin.updateValueAndValidity({ emitEvent: false });
    });
    this.fields.stateCode.valueChanges.pipe(takeUntilDestroyed()).subscribe(() =>
      this.fields.gstin.updateValueAndValidity({ emitEvent: false }));
    this.rates.treatment.valueChanges.pipe(takeUntilDestroyed()).subscribe(() =>
      this.rates.rate.updateValueAndValidity({ emitEvent: false }));
    this.watch(this.registration, this.rate);
  }

  protected reset(data?: Settings) {
    this.row = this.mode = undefined;
    this.registration.reset(data && registrationDraft(data), { emitEvent: false });
    this.rate.reset(undefined, { emitEvent: false });
  }

  edit(mode: 'registration' | RateMode, row?: TaxRate) {
    const data = this.store.snapshot();
    if (!data || this.locked || this.mode) return;
    if (mode === 'registration') {
      if (data.registrationLocked) return;
      this.fields.gstin.updateValueAndValidity({ emitEvent: false });
    } else {
      if (data.registrationType !== 'regular' || row?.effectiveTo) return;
      prepareRate(this.rate, mode, row);
    }
    this.mode = mode;
    this.row = row;
    this.store.resetFeedback();
    this.focus('#tax-edit');
  }

  activeForm() { return this.mode === 'registration' ? this.registration : this.rate; }

  protected changed(data: Settings) {
    if (this.mode === 'registration') {
      return JSON.stringify(this.registration.getRawValue()) !== JSON.stringify(registrationDraft(data));
    }
    return Object.values(this.rate.getRawValue()).some(v => v.trim() !== '');
  }

  protected command(data: Settings) {
    if (!this.mode) return;
    return this.mode === 'registration' ? registrationChange(this.registration, data)
      : rateChange(this.rate, this.mode, data, this.row);
  }

  override async save() {
    if (this.locked || !this.mode || this.activeForm().invalid) return;
    if (this.mode === 'retire' || this.mode === 'successor') {
      const retire = this.mode === 'retire';
      const date = retire ? this.rates.effectiveTo.value : this.rates.effectiveFrom.value;
      if (!await this.confirm({
        title: retire ? 'Confirm retirement' : 'Confirm successor',
        description: 'The existing rate will no longer apply from ' + date + '. ' +
          (retire ? '' : 'The successor takes effect that day. ') +
          'Rate history and issued transactions will be preserved.',
        action: retire ? 'Confirm retirement' : 'Confirm successor',
      })) return;
    }
    await super.save();
  }
}

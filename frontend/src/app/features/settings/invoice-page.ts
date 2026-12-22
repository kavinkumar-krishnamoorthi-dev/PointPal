import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { InvoiceEdit, Settings, SettingsChange } from '../../core/settings/settings-api';
import { AssetEditor, AssetPage } from './asset-editor';
import { InvoicePreview } from './invoice-preview';
import { Notes, normalize, plain } from './preferences';
import { Choice, SaveActions, SectionHeading, SettingsFeedback } from './settings-controls';

@Component({
  imports: [ReactiveFormsModule, RouterLink, MatButtonModule, AssetEditor, InvoicePreview, Notes,
    Choice, SaveActions, SectionHeading, SettingsFeedback],
  templateUrl: './invoice-page.html', styleUrl: './settings-editor.scss', changeDetection: ChangeDetectionStrategy.Eager,
})
export class InvoicePage extends AssetPage {
  readonly form = inject(FormBuilder).nonNullable.group({
    template: ['standard-a4' as Settings['invoice']['template'], [Validators.required, Validators.pattern(/^(standard-a4|thermal-80)$/)]],
    showLogo: false, showContact: false, showSignature: false, amountInWords: false, terms: '', footer: '',
  });
  readonly f = this.form.controls;
  preview = false;

  constructor() {
    super();
    this.watch(this.form);
  }

  protected resetEditor(data?: Settings) {
    const prior = data?.invoice;
    if (!data) this.preview = false;
    for (const field of ['terms', 'footer'] as const) {
      const check = field === 'terms' ? plain(1500, 20, true, true) : plain(240, 3, true, true);
      this.f[field].setValidators(c => c.value === prior?.[field] ? null : check(c));
    }
    this.form.reset({ ...prior, terms: prior?.terms ?? '', footer: prior?.footer ?? '' }, { emitEvent: false });
    if (data?.hasSignature || prior?.showSignature) this.f.showSignature.enable({ emitEvent: false });
    else this.f.showSignature.disable({ emitEvent: false });
    if (data?.hasLogo || prior?.showLogo) this.f.showLogo.enable({ emitEvent: false });
    else this.f.showLogo.disable({ emitEvent: false });
  }
  protected activeForm() { return this.form; }
  get sample() {
    const v = this.form.getRawValue();
    return { ...v, terms: this.f.terms.valid ? v.terms : '', footer: this.f.footer.valid ? v.footer : '' };
  }
  protected changed(data: Settings) { return !!this.editorCommand(data); }
  protected editorCommand(data: Settings): SettingsChange | undefined {
    const v = this.form.getRawValue();
    const before = data.invoice;
    const changes: InvoiceEdit = {};
    if (before.template !== v.template) changes.template = v.template;
    for (const field of ['showLogo', 'showContact', 'showSignature', 'amountInWords'] as const)
      if (v[field] !== before[field]) changes[field] = v[field];
    for (const field of ['terms', 'footer'] as const) {
      if (v[field] === (before[field] ?? '')) continue;
      const value = normalize(v[field]) || null;
      if (value !== (before[field] ?? null)) changes[field] = value;
    }
    if (!Object.keys(changes).length) return;
    return { section: 'invoice', version: data.version, changes };
  }
}

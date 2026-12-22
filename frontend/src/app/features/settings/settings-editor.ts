import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { Settings } from '../../core/settings/settings-api';
import { AssetEditor, AssetPage } from './asset-editor';
import { addressFields, commandFor, populate, settingsForm } from './settings-form';
import { AddressFields, SaveActions, SectionHeading, SettingsField, SettingsFeedback } from './settings-controls';

@Component({
  imports: [AssetEditor, ReactiveFormsModule, MatButtonModule, SettingsField, AddressFields, SaveActions, SectionHeading, SettingsFeedback],
  templateUrl: './settings-editor.html',
  styleUrl: './settings-editor.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SettingsEditor extends AssetPage {
  readonly outlet = inject(ActivatedRoute).snapshot.routeConfig?.path === 'outlet';
  readonly form = settingsForm(inject(FormBuilder), this.outlet);
  readonly fields = this.form.controls;

  constructor() {
    super();
    this.watch(this.form);
  }

  protected activeForm() { return this.form; }
  protected editorCommand(data: Settings) { return commandFor(this.form, data, this.outlet); }
  protected changed(data: Settings) { return Object.keys(this.editorCommand(data).changes).length > 0; }
  protected resetEditor(data?: Settings) {
    if (data) populate(this.form, data, this.outlet);
    else this.form.reset(undefined, { emitEvent: false });
  }

  async copy() {
    const data = this.store.snapshot();
    if (!this.outlet || !data || this.locked || !await this.confirm({
      title: 'Replace outlet address?',
      description: 'Copy the registered address once. You can edit it before saving. Outlet contacts stay unchanged.',
      action: 'Replace address',
    }, '#copy-address')) return;
    if (this.locked || data !== this.store.snapshot()) return;
    this.fields.address.setValue(addressFields(data.profile.address));
    this.fields.address.markAsTouched();
    if (this.store.dirty()) this.fields.address.markAsDirty();
    this.focus('#line1');
  }

}

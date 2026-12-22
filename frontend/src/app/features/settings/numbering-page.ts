import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Settings, SettingsChange } from '../../core/settings/settings-api';
import { EditorPage } from './editor-page';
import { Choice, SaveActions, SectionHeading, SettingsFeedback, SettingsField } from './settings-controls';
import { configured, sampleNumber, seriesDraft, seriesForm } from './numbering';

@Component({
  imports: [ReactiveFormsModule, SettingsFeedback, SectionHeading, Choice, SettingsField, SaveActions],
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './settings-editor.scss',
  template: `
    <pp-heading title="Document Numbering">Configure both series together. PR is reserved for purchase returns.</pp-heading>
    <pp-feedback (reload)="reload()" (retry)="retry()" />
    @if (store.snapshot(); as data) {
      <form [formGroup]="form" (ngSubmit)="save()">
        <fieldset [disabled]="store.busy() || store.phase() === 'unresolved'">
          @for (kind of kinds; track kind.key) {
            @let current = data[kind.view];
            @let group = form.controls[kind.key];
            @let series = configured(group);
            <section role="group" [attr.aria-labelledby]="kind.key">
              <div class="row">
                <h2 [id]="kind.key">{{ kind.label }}</h2>
                <span class="note">{{ current.locked ? 'Locked' : current.padding ? 'Configured' : 'No saved format' }}</span>
              </div>
              @if (current.locked) {
                <p class="note">Document history or a consumed counter locks this series.</p>
              }
              <fieldset class="grid" [disabled]="current.locked || blocked(data)">
                <pp-field [fieldId]="kind.key + '-prefix'" label="Prefix" [control]="group.controls.prefix" [required]="true" />
                <pp-choice [fieldId]="kind.key + '-separator'" label="Separator" [control]="group.controls.separator">
                  <option disabled value="choose">Select separator</option>
                  <option value="">None</option><option value="-">Hyphen (-)</option><option value="/">Slash (/)</option>
                </pp-choice>
                <pp-choice [fieldId]="kind.key + '-year'" label="Financial year" [control]="group.controls.year">
                  <option disabled value="">Select format</option><option value="none">Omit year</option>
                  <option value="YYZZ">Compact (YYZZ)</option>
                </pp-choice>
                <pp-choice [fieldId]="kind.key + '-padding'" label="Sequence digits" [control]="group.controls.padding">
                  <option disabled value="">Select width</option>
                  @for (n of digits; track n) { <option [value]="n">{{ n }}</option> }
                </pp-choice>
              </fieldset>
              @if (series) {
                @if (sample(series); as preview) {
                  <div class="sample" role="status">
                    <span class="note">Synthetic example</span><strong>{{ preview.sample }}</strong>
                    <span class="note">{{ preview.maximumLength }}/16 characters · Capacity {{ preview.capacity }}</span>
                  </div>
                } @else {
                  <p role="alert" class="notice error">This format exceeds 16 characters at full capacity. Shorten the prefix or sequence, or remove separators or year.</p>
                }
              }
            </section>
          }
        </fieldset>
        <footer>
          @if (blocked(data)) {
            <p class="notice warning">An existing series is locked without a compatible full format. Both formats are required. Contact support for review.</p>
          } @else if (duplicate()) {
            <p class="notice error" role="alert">Use different invoice and credit note prefixes.</p>
          }
          <span class="note">All fields are required. Samples use sequence 1 and never allocate document numbers.</span>
          <pp-actions [dirty]="store.dirty()" [locked]="locked || blocked(data)" [invalid]="!command(data)"
            (cancel)="cancel()" />
        </footer>
      </form>
    }
  `,
})
export class NumberingPage extends EditorPage {
  private readonly fb = inject(FormBuilder);
  readonly kinds = [
    { key: 'invoice', view: 'invoiceSeries', label: 'Sales invoices' },
    { key: 'credit', view: 'creditSeries', label: 'Credit notes' },
  ] as const;
  readonly digits = Array.from({ length: 10 }, (_, i) => String(i + 1));
  readonly configured = configured;
  readonly sample = sampleNumber;
  readonly form = this.fb.group({ invoice: seriesForm(this.fb), credit: seriesForm(this.fb) });
  constructor() {
    super();
    this.watch(this.form);
  }

  protected activeForm() { return this.form; }
  protected reset(data?: Settings) {
    this.form.reset(data && { invoice: seriesDraft(data.invoiceSeries), credit: seriesDraft(data.creditSeries) },
      { emitEvent: false });
  }

  duplicate() {
    const { invoice, credit } = this.form.getRawValue();
    return !!invoice.prefix.trim() && invoice.prefix.trim().toUpperCase() === credit.prefix.trim().toUpperCase();
  }

  blocked(data: Settings) {
    return this.kinds.some(({ key, view }) => data[view].locked &&
      (!configured(this.form.controls[key]) || this.differs(data, key, view)));
  }

  private differs(data: Settings, key: 'invoice' | 'credit', view: 'invoiceSeries' | 'creditSeries') {
    const value = this.form.controls[key].getRawValue();
    const prior = seriesDraft(data[view]);
    return value.prefix.trim().toUpperCase() !== prior.prefix || prior.separator !== value.separator ||
      prior.year !== value.year || prior.padding !== value.padding;
  }

  protected changed(data: Settings) { return this.kinds.some(k => this.differs(data, k.key, k.view)); }
  protected command(data: Settings): SettingsChange | undefined {
    const invoice = configured(this.form.controls.invoice);
    const credit = configured(this.form.controls.credit);
    if (!invoice || !credit || this.blocked(data) || this.duplicate() || !sampleNumber(invoice) || !sampleNumber(credit)) return;
    return { section: 'numbering', version: data.version, invoice, credit };
  }
}

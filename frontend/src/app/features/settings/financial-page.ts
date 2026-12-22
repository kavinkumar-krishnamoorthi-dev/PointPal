import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { FinancialPreferences, Settings, SettingsChange } from '../../core/settings/settings-api';
import { EditorPage } from './editor-page';
import { Choice, SaveActions, SectionHeading, SettingsFeedback } from './settings-controls';

@Component({
  imports: [ReactiveFormsModule, Choice, SaveActions, SectionHeading, SettingsFeedback],
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './settings-editor.scss',
  template: `
    <pp-heading title="Financial Settings">Choose defaults for new drafts and how amounts and dates appear. Existing transactions stay unchanged.</pp-heading>
    <pp-feedback (reload)="reload()" (retry)="retry()" />
    @if (store.snapshot(); as data) {
      <form [formGroup]="form" (ngSubmit)="save()">
        <fieldset [disabled]="store.busy() || store.phase() === 'unresolved'">
          <section>
            <h2>Pricing and display</h2>
            <div class="grid">
              <pp-choice fieldId="tier" label="Default price tier" [control]="fields.defaultPriceTier">
                <option value="retail">Retail</option><option value="wholesale">Wholesale</option>
              </pp-choice>
              <pp-choice fieldId="date-format" label="Date format" [control]="fields.dateFormat">
                <option value="DD/MM/YYYY">DD/MM/YYYY</option><option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </pp-choice>
              <pp-choice fieldId="grouping" label="Digit grouping" [control]="fields.grouping">
                <option value="indian">Indian · 12,34,567</option><option value="western">International · 1,234,567</option>
              </pp-choice>
              @if (data.registrationType === 'regular') {
                <pp-choice fieldId="price-mode" label="Default GST pricing" [control]="fields.priceMode">
                  @if (!data.financial.priceMode) { <option value="">Choose on each draft</option> }
                  <option value="inclusive">Tax inclusive</option><option value="exclusive">Tax exclusive</option>
                </pp-choice>
              }
            </div>
            <p class="note">{{ data.registrationType === 'regular'
              ? 'Inclusive prices already include GST. Exclusive prices have GST added separately. Without a default, choose the basis for each taxable draft.'
              : 'GST pricing is available only for businesses with regular GST registration.' }}</p>
          </section>
          <section>
            <h2>Fixed accounting rules</h2>
            <dl class="facts">
              <div><dt>Currency</dt><dd>{{ data.currency }}</dd></div>
              <div><dt>Time zone</dt><dd>{{ data.timezone }}</dd></div>
              <div><dt>Financial year</dt><dd>April–March</dd></div>
              <div><dt>Monetary totals</dt><dd>Integer paise</dd></div>
              <div><dt>Quantities</dt><dd>3 decimal places</dd></div>
              <div><dt>Costs</dt><dd>6 decimal places</dd></div>
              <div><dt>Inventory valuation</dt><dd>Moving weighted average</dd></div>
              <div><dt>Negative stock</dt><dd>Blocked</dd></div>
            </dl>
          </section>
        </fieldset>
        <footer><span class="note">{{ store.dirty() ? 'Unsaved changes' : '' }}</span>
          <pp-actions [locked]="locked" [dirty]="store.dirty()" [invalid]="form.invalid" (cancel)="cancel()" />
        </footer>
      </form>
    }
  `,
})
export class FinancialPage extends EditorPage {
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    defaultPriceTier: this.fb.control<FinancialPreferences['defaultPriceTier']>('retail', Validators.required),
    dateFormat: this.fb.control<FinancialPreferences['dateFormat']>('DD/MM/YYYY', Validators.required),
    grouping: this.fb.control<'indian' | 'western'>('indian', Validators.required),
    priceMode: this.fb.control<'inclusive' | 'exclusive' | ''>(''),
  });
  readonly fields = this.form.controls;

  constructor() {
    super();
    this.watch(this.form);
  }

  protected activeForm() { return this.form; }
  protected reset(data?: Settings) {
    const f = data?.financial;
    this.form.reset(f && {
      defaultPriceTier: f.defaultPriceTier, dateFormat: f.dateFormat,
      grouping: f.indianGrouping ? 'indian' : 'western', priceMode: f.priceMode ?? '',
    }, { emitEvent: false });
  }

  protected changed(data: Settings) { return !!this.command(data); }
  protected command(data: Settings): SettingsChange | undefined {
    const prior = data.financial;
    const v = this.form.getRawValue();
    const changes: Partial<FinancialPreferences> = {};
    if (prior.defaultPriceTier !== v.defaultPriceTier) changes.defaultPriceTier = v.defaultPriceTier;
    if (prior.dateFormat !== v.dateFormat) changes.dateFormat = v.dateFormat;
    if (prior.indianGrouping !== (v.grouping === 'indian')) changes.indianGrouping = v.grouping === 'indian';
    if (data.registrationType === 'regular' && v.priceMode && v.priceMode !== prior.priceMode) changes.priceMode = v.priceMode;
    return Object.keys(changes).length ? { section: 'financial', version: data.version, changes } : undefined;
  }
}

import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { apiProblem } from '../../core/auth/auth-api';
import { RateFilter, RateStatus, Settings, SettingsApi, TaxRate } from '../../core/settings/settings-api';
import { SettingsStore } from '../../core/settings/settings-store';
import { Choice, SettingsField } from './settings-controls';
import { RateMode, treatments, validDate } from './tax-form';

@Component({
  selector: 'pp-rates',
  imports: [Choice, SettingsField, ReactiveFormsModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./settings-editor.scss', './rate-list.scss'],
  template: `
    <div class="row">
      <h2>Tax rates</h2>
      @if (data().registrationType === 'regular') {
        <button mat-flat-button type="button" (click)="edit.emit({ mode: 'newRate' })">Add rate</button>
      }
    </div>
    <p class="note">Status follows the selected date in India. Leave the date empty for today. End dates are exclusive.</p>
    @if (data().registrationType !== 'regular') {
      <p class="notice warning">Only businesses with regular GST registration can manage rates.</p>
    }
    <div class="filters">
      <pp-choice label="Status" fieldId="rate-status" [control]="status">
        <option value="">All statuses</option><option value="active">Active</option>
        <option value="scheduled">Scheduled</option><option value="inactive">Retired</option>
      </pp-choice>
      <pp-field label="As of (YYYY-MM-DD)" fieldId="as-of" [control]="asOf" format="Enter a valid date in YYYY-MM-DD format." />
      <button type="button" mat-stroked-button (click)="apply()" [disabled]="asOf.invalid">Apply filters</button>
    </div>
    @if (category; as selected) {
      <p class="note">Showing {{ selected.categoryName }} <button type="button" mat-button (click)="history()">All categories</button></p>
    }
    @if (pendingFilters) {
      <p role="status">Apply the filters to see matching rates.</p>
    } @else {
      @if (failure()) {
        <div class="notice error" role="alert">{{ failure() }}
          <button mat-button type="button" (click)="apply()">Retry list</button>
        </div>
      }
      @if (loading()) { <p role="status">Loading tax rates…</p> }
      @if (!loading() && !failure() && !rows().length) {
        <p class="sample" role="status">{{ filtered ? 'No rates match these filters.' : 'No tax rates yet.' }}</p>
      }
      <ul aria-label="Tax rates">
        @for (row of rows(); track row.id) {
          <li>
            <div class="row"><h3>{{ row.categoryName }}</h3>
              <span class="badge" [class.active]="row.status === 'active'">{{ statuses[row.status] }}</span>
            </div>
            <div class="details">
              <strong>{{ treatments[row.treatment] }} · {{ row.rate }}%</strong>
              <span>From {{ row.effectiveFrom }}{{ row.effectiveTo ? ' until ' + row.effectiveTo : ' onwards' }}</span>
            </div>
            <div class="note">Source · {{ row.sourceRef }}</div>
            <div class="actions">
              @if (!category) { <button type="button" mat-button (click)="history(row)">Category history</button> }
              @if (!row.effectiveTo && data().registrationType === 'regular') {
                <button type="button" mat-button (click)="edit.emit({ mode: 'successor', row })">Add successor</button>
                <button type="button" mat-button (click)="edit.emit({ mode: 'retire', row })">Retire rate</button>
              }
            </div>
          </li>
        }
      </ul>
      @if (cursor && !failure()) {
        <button mat-stroked-button [disabled]="loading()" type="button" (click)="load(cursor)">Load more</button>
      }
    }
  `,
})
export class RateList {
  readonly data = input.required<Settings>();
  readonly edit = output<{ mode: RateMode; row?: TaxRate }>();
  readonly treatments = treatments;
  readonly statuses = { active: 'Active', scheduled: 'Scheduled', inactive: 'Retired' };
  private readonly api = inject(SettingsApi);
  private readonly store = inject(SettingsStore);
  private readonly destroy = inject(DestroyRef);
  private readonly fb = inject(FormBuilder).nonNullable;
  readonly status = this.fb.control<RateStatus | ''>('');
  readonly asOf = this.fb.control('', c => !c.value || validDate(c.value) ? null : { date: true });
  readonly rows = signal<TaxRate[]>([]);
  readonly loading = signal(false);
  readonly failure = signal('');
  category?: TaxRate;
  cursor?: string;
  private filter: RateFilter = { limit: 25 };
  private sequence = 0;

  constructor() {
    effect(() => {
      this.data();
      untracked(() => this.apply());
    });
  }

  get pendingFilters() {
    return this.status.value !== (this.filter.status ?? '') || this.asOf.value !== (this.filter.asOf ?? '');
  }

  get filtered() { return !!(this.category || this.filter.status || this.filter.asOf); }

  history(row?: TaxRate) {
    this.category = row;
    this.status.reset();
    this.asOf.reset();
    this.apply();
  }

  apply() {
    if (this.asOf.invalid) return;
    this.filter = { limit: 25, ...(this.status.value && { status: this.status.value }),
      ...(this.asOf.value && { asOf: this.asOf.value }), ...(this.category && { categoryId: this.category.categoryId }) };
    this.rows.set([]);
    this.cursor = undefined;
    void this.load();
  }

  async load(cursor?: string) {
    if (cursor && (this.loading() || this.pendingFilters)) return;
    const sequence = ++this.sequence;
    const data = this.data();
    const scope = this.store.scope();
    const current = () => !this.destroy.destroyed && this.store.scope() === scope && sequence === this.sequence
      && data === this.store.snapshot();
    this.loading.set(true);
    this.failure.set('');
    try {
      const page = await this.api.rates(cursor ? { ...this.filter, cursor } : this.filter);
      if (!current()) return;
      if (page.version !== data.version) {
        this.store.conflict();
        return;
      }
      this.rows.update(items => cursor ? [...items, ...page.items] : page.items);
      this.cursor = page.nextCursor;
    } catch (error) {
      if (!current()) return;
      const status = apiProblem(error).status;
      if (status === 401 || status === 403) this.store.accessDenied();
      else this.failure.set(status === 429 ? 'Too many requests. Please wait before retrying.' :
        'Could not load rates. Retry to start from the first page.');
    } finally {
      if (current()) this.loading.set(false);
    }
  }
}

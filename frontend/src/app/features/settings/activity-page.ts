import { Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Activity, SettingsApi } from '../../core/settings/settings-api';
import { SettingsStore } from '../../core/settings/settings-store';
import { apiProblem } from '../../core/auth/auth-api';
import { SectionHeading } from './settings-controls';

export const activityLabels: Record<string, string> = {
  'settings.profile.update': 'Business profile updated', 'settings.outlet.update': 'Outlet updated',
  'settings.registration.change': 'Registration changed', 'settings.tax.update': 'Tax rate updated',
  'settings.tax.create': 'Tax rate created', 'settings.tax.supersede': 'Tax successor created',
  'settings.tax.retire': 'Tax rate retired', 'settings.financial.update': 'Financial preferences updated',
  'settings.numbering.update': 'Document numbering updated', 'settings.invoice.update': 'Invoice preferences updated',
  'settings.template.change': 'Invoice template changed', 'settings.payment.visibility': 'Payment visibility changed',
  'settings.payment.bank.replace': 'Bank account saved', 'settings.payment.bank.remove': 'Bank account removed',
  'settings.payment.upi.replace': 'UPI saved', 'settings.payment.upi.remove': 'UPI removed',
  'settings.payment.instructions.replace': 'Payment instructions saved', 'settings.payment.instructions.remove': 'Payment instructions removed',
  'settings.logo.upload': 'Logo uploaded', 'settings.logo.replace': 'Logo replaced', 'settings.logo.remove': 'Logo removed',
  'settings.signature.upload': 'Signature uploaded', 'settings.signature.replace': 'Signature replaced',
  'settings.signature.remove': 'Signature removed',
};

export function activityLabel(action: string) {
  return Object.hasOwn(activityLabels, action) ? activityLabels[action] : 'Business settings changed';
}

const india = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
export function localInstant(value: string, iso: boolean) {
  const parts = india.formatToParts(new Date(value));
  const part = (name: string) => parts.find(p => p.type === name)?.value;
  const date = ['day', 'month', 'year'].map(part);
  return (iso ? date.reverse().join('-') : date.join('/')) + ' · ' + ['hour', 'minute', 'second'].map(part).join(':') + ' IST';
}

@Component({
  imports: [SectionHeading, MatButtonModule], styleUrl: './settings-editor.scss',
  styles: `
    select { display: block; max-width: 100%; font: inherit; min-height: 44px; padding: 8px; border-radius: 7px;
      color: inherit; border: 1px solid #75859c; background: white; margin-top: 6px; }
    ol { padding: 0; margin: 0; list-style: none; }
    li { padding: 16px 0; border-top: 1px solid var(--pp-border); }
    li p { margin: 5px 0; }
    time { color: var(--pp-muted); font-size: .9rem; }
    label { font-weight: 600; }
    select:focus-visible { outline: 3px solid var(--pp-accent); outline-offset: 2px; }
  `,
  template: `
    <pp-heading title="Business Activity">Changes to business settings, newest first. Times are shown in India.</pp-heading>
    <div class="panel">
      <section>
        <label>Filter by action
          <select #filter (change)="change(filter.value)">
            <option value="">All actions</option>
            @for (action of actions; track action) { <option [value]="action">{{ label(action) }}</option> }
          </select>
        </label>
      </section>
      <section [attr.aria-busy]="loading()">
        <ol>
          @for (event of rows(); track $index) {
            <li>
              <div class="row"><strong>{{ label(event.action) }}</strong>
                <time [attr.datetime]="event.occurredAt">{{ instant(event.occurredAt, store.snapshot()?.financial?.dateFormat === 'YYYY-MM-DD') }}</time>
              </div>
              <p>Changed fields · {{ event.changedFields.join(', ') }}</p>
              <p class="note">Actor ID · <span class="activity-id">{{ event.actorId }}</span></p>
              <p class="note">@if (event.outletId) { Outlet ID · <span class="activity-id">{{ event.outletId }}</span> } @else { Business } · Revision {{ event.version }}</p>
            </li>
          }
        </ol>
        @if (failure()) {
          <p role="alert">{{ failure() }}</p><button mat-stroked-button (click)="load()">Retry</button>
        } @else if (loading()) { <p role="status">Loading activity…</p> }
        @else if (!rows().length) { <p role="status">No business changes to show.</p> }
        @else if (cursor) { <button mat-stroked-button (click)="load(cursor)">Load more</button> }
      </section>
    </div>
  `,
})
export class ActivityPage {
  readonly store = inject(SettingsStore);
  readonly actions = Object.keys(activityLabels);
  readonly label = activityLabel;
  readonly instant = localInstant;
  readonly rows = signal<Activity[]>([]);
  readonly failure = signal('');
  readonly loading = signal(false);
  private readonly api = inject(SettingsApi);
  private readonly destroy = inject(DestroyRef);
  private generation = 0;
  private action = '';
  cursor?: string;

  constructor() {
    // An independent audit read can still succeed when the payment projection is unavailable.
    let revision: number | undefined;
    effect(() => {
      const scope = this.store.scope();
      untracked(() => {
        revision = undefined;
        ++this.generation;
        this.rows.set([]);
        if (scope) {
          if (!this.store.snapshot()) void this.store.reload();
          void this.load();
        }
      });
    });
    effect(() => {
      const current = this.store.snapshot()?.version;
      if (current === undefined) return;
      const previous = revision;
      revision = current;
      if (previous !== undefined && current !== previous) untracked(() => void this.load());
    });
  }
  change(value: string) {
    this.action = Object.hasOwn(activityLabels, value) ? value : '';
    void this.load();
  }
  async load(cursor?: string) {
    if (!cursor) { this.rows.set([]); this.cursor = undefined; }
    const id = ++this.generation;
    const scope = this.store.scope();
    if (!scope) return;
    const current = () => !this.destroy.destroyed && scope === this.store.scope() && id === this.generation;
    this.failure.set('');
    this.loading.set(true);
    try {
      const result = await this.api.activity({ limit: 25, ...(this.action && { action: this.action }), ...(cursor && { cursor }) });
      if (!current()) return;
      this.rows.update(rows => [...rows, ...result.items]);
      this.cursor = result.nextCursor;
    } catch (err) {
      if (!current()) return;
      const { status } = apiProblem(err);
      if (status === 401 || status === 403) this.rows.set([]);
      this.failure.set(status === 403 ? 'Business activity access denied.' : 'Activity unavailable. Retry from the first page.');
    } finally {
      if (current()) this.loading.set(false);
    }
  }
}

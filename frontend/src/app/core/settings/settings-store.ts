import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ApiProblem, apiProblem } from '../auth/auth-api';
import { AuthSession } from '../auth/auth-session';
import { mutationProblem, Settings, SettingsApi, SettingsChange, SettingsReceipt, writePurpose } from './settings-api';

type Phase = 'idle' | 'loading' | 'ready' | 'saving' | 'checking' | 'unresolved' | 'conflict' | 'error';
type Intent = { key: string; section: SettingsChange['section']; command?: Exclude<SettingsChange, { section: 'asset' | 'payment' }>; receipt?: SettingsReceipt };

function describe(status: number) {
  switch (status) {
    case 0: return 'Connection lost. Check your network and try again.';
    case 413: return 'The selected file exceeds the size limit.';
    case 415: return 'Select a valid PNG or JPEG image.';
    case 400: case 422: return 'Check the details you entered and correct any highlighted fields.';
    case 401: return 'Your session expired. Sign in again.';
    case 403: return 'You no longer have permission to manage these settings.';
    case 404: return 'This business or outlet is no longer available. Reload Settings.';
    case 429: return 'Too many requests. Wait a moment before trying again.';
    default: return 'Settings are temporarily unavailable. Try again shortly.';
  }
}

// Provided by the shell. Only one section edits the shared revision at a time.
@Injectable()
export class SettingsStore {
  private readonly api = inject(SettingsApi);
  private readonly auth = inject(AuthSession);
  private readonly channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('pointpal-settings') : undefined;
  private generation = 0;
  private intent?: Intent;
  private invalidated = false;
  readonly scope = computed(() => {
    const state = this.auth.state();
    if (state.phase !== 'authenticated' || state.session.onboardingStatus !== 'complete') return undefined;
    const { userId, tenantId, familyId } = state.session;
    return [this.auth.onboardingScope(), userId, tenantId, familyId].join('/');
  });
  readonly snapshot = signal<Settings | undefined>(undefined);
  readonly phase = signal<Phase>('idle');
  readonly dirty = signal(false);
  readonly success = signal('');
  readonly problem = signal<ApiProblem | undefined>(undefined);
  private readonly conflictReason = signal('');
  readonly busy = computed(() => ['saving', 'checking', 'loading'].includes(this.phase()));
  readonly message = computed(() => {
    if (this.phase() === 'checking') return '';
    if (this.phase() === 'conflict') return this.conflictReason() ||
      'Settings changed elsewhere. Your edits are still here. Reload before reapplying them.';
    if (this.problem()?.code === 'RECENT_PASSWORD_REQUIRED') return 'Verification expired or was replaced. Review the changes and verify again.';
    if (this.phase() === 'unresolved') return this.intent?.receipt
      ? 'Save confirmed. Check again to load the latest settings.'
      : 'Save outcome unknown. Check again before editing. If you leave, review activity with support before resubmitting.';
    const problem = this.problem();
    if (problem?.code === 'STORAGE_UNAVAILABLE') return 'Private image storage is unavailable. Try again later.';
    if (problem?.code === 'PAYMENT_UNAVAILABLE') return 'Payment settings are temporarily unavailable. Try again later.';
    return problem ? describe(problem.status) : '';
  });

  constructor() {
    let scope = this.scope();
    effect(() => {
      const current = this.scope();
      if (current !== scope) {
        scope = current;
        untracked(() => this.clear());
      }
    });
    if (this.channel) this.channel.onmessage = event => {
      if (event.data !== 'changed' || !this.scope()) return;
      if (this.busy()) this.invalidated = true;
      else if (this.dirty()) {
        if (!this.intent) this.phase.set('conflict');
      } else if (this.snapshot()) void this.reload();
    };
    inject(DestroyRef).onDestroy(() => {
      this.channel?.close();
      this.clear();
    });
  }

  private clear() {
    ++this.generation;
    this.intent = undefined;
    this.invalidated = false;
    this.snapshot.set(undefined);
    this.dirty.set(false);
    this.resetFeedback();
    this.phase.set('idle');
  }

  resetFeedback() {
    this.success.set('');
    this.conflictReason.set('');
    this.problem.set(undefined);
  }

  leaveEditor() {
    if (this.dirty() || this.phase() === 'conflict' || this.intent) this.clear();
    else this.resetFeedback();
  }

  private current() {
    const generation = ++this.generation;
    const scope = this.scope();
    return () => !!scope && scope === this.scope() && generation === this.generation;
  }

  async reload() {
    if (!this.scope() || this.busy() || this.intent) return;
    const current = this.current();
    this.clearDraft();
    this.snapshot.set(undefined);
    this.phase.set('loading');
    try {
      const data = await this.api.read();
      if (current()) this.accept(data);
    } catch (error) {
      if (current()) this.fail(apiProblem(error));
    }
  }

  private clearDraft() {
    this.resetFeedback();
    this.dirty.set(false);
    this.intent = undefined;
    this.invalidated = false;
  }

  private accept(data: Settings, receipt?: SettingsReceipt) {
    const stale = this.invalidated;
    this.clearDraft();
    // A confirmed no-op must also reset editors if a read reuses the same object.
    this.snapshot.set(receipt && data === this.snapshot() ? { ...data } : data);
    this.phase.set('ready');
    if (receipt) {
      this.success.set(receipt.changed ? 'Changes saved.' : 'No changes were needed.');
      if (receipt.changed) this.channel?.postMessage('changed');
    }
    if (stale) void this.reload();
  }

  private fail(problem: ApiProblem) {
    const section = this.intent?.section;
    this.intent = undefined;
    this.problem.set(problem);
    if (problem.status === 409) {
      if (problem.code === 'IDEMPOTENCY_CONFLICT') this.conflictReason.set('This save reference conflicts with another request. Reload and review before saving again.');
      else if (section === 'asset' || section === 'invoice' || section === 'payment') this.conflictReason.set('Settings or a linked item changed. Your draft is still here. Reload to review the latest settings.');
      else if (section === 'registration') this.conflictReason.set('Registration could not change. Settings may be stale, the entity may differ, or fiscal history, drafts, counters or product links may prevent the change. Reload and review. Effective-dated changes are unavailable.');
      else if (section === 'numbering') this.conflictReason.set('Numbering could not change. A document or consumed counter may lock the series, or settings changed elsewhere. Reload and review.');
      else if (section === 'newRate' || section === 'successor' || section === 'retire') this.conflictReason.set('Settings changed or this rate conflicts with an existing interval. Check for duplicates, overlapping dates or a closed rate. Reload to review.');
    }
    if ([401, 403, 404].includes(problem.status) && problem.code !== 'RECENT_PASSWORD_REQUIRED') {
      this.snapshot.set(undefined);
      this.dirty.set(false);
    }
    this.phase.set(problem.status === 409 || (this.invalidated && this.dirty()) ? 'conflict' : 'error');
  }

  accessDenied() { this.fail({ status: 403, fields: [] }); }

  conflict() {
    if (!this.busy() && !this.intent) this.phase.set('conflict');
  }

  async save(command: SettingsChange, grant?: string) {
    if (!this.scope() || this.busy() || this.intent || this.phase() === 'conflict' || !this.dirty()) return;
    if (!!writePurpose(command) !== !!grant) return;
    const key = crypto.randomUUID();
    // Keep private payment drafts and files solely in the active editor.
    this.intent = { key, section: command.section,
      command: command.section === 'asset' || command.section === 'payment' ? undefined : command };
    await this.submit(this.intent, command, grant);
  }

  retryCommand() { return this.canRetry() ? this.intent?.command : undefined; }

  async retryIdentical(grant?: string, local?: SettingsChange) {
    if (!this.canRetry() || this.intent?.section !== (this.intent?.command ?? local)?.section) return;
    const command = this.retryCommand() ?? local;
    if (!command || !this.intent || !this.scope()) return;
    if (!!writePurpose(command) !== !!grant) return;
    await this.submit(this.intent, command, grant);
  }

  canRetry() { return this.phase() === 'unresolved' && !this.intent?.receipt; }

  private async submit(intent: Intent, command: SettingsChange, grant?: string) {
    const current = this.current();
    this.resetFeedback();
    this.phase.set('saving');
    try {
      const pending = grant ? this.api.save(command, intent.key, grant) : this.api.save(command, intent.key);
      grant = undefined;
      const receipt = await pending;
      if (!current()) return;
      intent.receipt = receipt;
    } catch (error) {
      if (!current()) return;
      const problem = mutationProblem(error, intent.section);
      if (problem.status >= 400 && problem.status < 500 && problem.status !== 408) {
        this.fail(problem);
        return;
      }
      this.problem.set(problem);
    }
    await this.check();
  }

  async check() {
    const intent = this.intent;
    if (!intent || !this.scope() || this.phase() === 'checking') return;
    const current = this.current();
    this.phase.set('checking');
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 650));
      if (!current()) return;
      try {
        const data = await this.api.read(intent.receipt ? undefined : intent.key);
        if (!current()) return;
        const receipt = intent.receipt ?? data.receipt;
        if (receipt && data.version >= receipt.version &&
          (receipt.outletVersion === undefined || data.outlet.version >= receipt.outletVersion)) {
          this.accept(data, receipt);
          return;
        }
      } catch (error) {
        if (!current()) return;
        const problem = apiProblem(error);
        if ([401, 403, 404, 409].includes(problem.status)) {
          this.fail(problem);
          return;
        }
        if (problem.reference && !this.problem()?.reference) this.problem.set(problem);
        if (problem.status === 429) break;
      }
    }
    this.phase.set('unresolved');
  }
}

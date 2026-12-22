import { Directive, DestroyRef, ElementRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl } from '@angular/forms';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { Settings, SettingsChange, writePurpose } from '../../core/settings/settings-api';
import { SettingsStore } from '../../core/settings/settings-store';
import { Question, SettingsConfirmation } from './settings-controls';
import { PasswordDialog, validProof, Verification, VerificationResult } from './password-dialog';

@Directive()
export abstract class EditorPage {
  readonly store = inject(SettingsStore);
  private readonly dialogs = inject(MatDialog);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly destroy = inject(DestroyRef);
  private dialog?: MatDialogRef<SettingsConfirmation, boolean>;
  private verification?: MatDialogRef<PasswordDialog, VerificationResult>;
  private scope = this.store.scope();
  private privateRetry?: SettingsChange;
  private revision = 0;
  readonly verifying = signal(false);

  protected abstract reset(data?: Settings): void;
  protected abstract changed(data: Settings): boolean;
  protected abstract command(data: Settings): SettingsChange | undefined;
  protected abstract activeForm(): AbstractControl;

  constructor() {
    effect(() => {
      const scope = this.store.scope();
      if (scope && this.store.phase() === 'idle') {
        this.scope = scope;
        untracked(() => void this.store.reload());
      }
    });
    effect(() => {
      const data = this.store.snapshot();
      const scope = this.store.scope();
      untracked(() => {
        this.closeDialogs();
        this.privateRetry = undefined;
        this.reset(scope && scope === this.scope ? data : undefined);
      });
    });
    effect(() => {
      if (this.store.phase() === 'conflict') this.closeDialogs();
    });
    effect(cleanup => {
      if (!this.store.dirty() || !this.store.scope()) return;
      const warn = (event: BeforeUnloadEvent) => {
        if (this.store.scope() !== this.scope || !this.store.dirty()) return;
        event.preventDefault();
        event.returnValue = true;
      };
      window.addEventListener('beforeunload', warn);
      cleanup(() => window.removeEventListener('beforeunload', warn));
    });
    this.destroy.onDestroy(() => {
      this.closeDialogs();
      this.privateRetry = undefined;
      this.reset();
      this.store.leaveEditor();
    });
  }

  protected watch(...forms: AbstractControl[]) {
    for (const form of forms) form.valueChanges.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      this.revision++;
      this.verification?.close();
      const data = this.store.snapshot();
      if (!data) return;
      const changed = this.changed(data);
      this.store.dirty.set(changed);
      if (!changed) form.markAsPristine();
      if (this.store.phase() !== 'conflict') this.store.resetFeedback();
    });
  }

  private closeDialogs() {
    this.dialog?.close(false);
    this.verification?.close();
  }

  get locked() {
    return this.verifying() || this.store.busy() || ['conflict', 'unresolved'].includes(this.store.phase());
  }

  protected async confirm(data: Question, restoreFocus: boolean | string = true) {
    if (this.dialog || this.verification) return false;
    this.dialog = this.dialogs.open<SettingsConfirmation, Question, boolean>(SettingsConfirmation, {
      data, width: '420px', maxWidth: '94vw', autoFocus: 'first-tabbable', restoreFocus, closeOnNavigation: false,
    });
    const answer = await firstValueFrom(this.dialog.afterClosed());
    this.dialog = undefined;
    return !!answer && !this.destroy.destroyed && this.scope === this.store.scope();
  }

  private discard() {
    const uncertain = this.store.phase() === 'unresolved';
    return this.confirm({
      title: uncertain ? 'Leave an unchecked save?' : 'Discard unsaved changes?',
      description: uncertain ? 'You will lose the save reference. Review business activity with support before trying again.'
        : 'Your edits on this page will be lost.',
      action: 'Discard changes',
    });
  }

  canLeave() {
    if (!this.scope || this.store.scope() !== this.scope || !this.store.dirty()) return true;
    if (this.verification) this.verification.close();
    if (this.store.busy()) return false;
    return this.discard();
  }

  async cancel() {
    const data = this.store.snapshot();
    if (!data || this.locked || (this.store.dirty() && !await this.discard()) || this.locked) return;
    this.reset(data);
    this.store.dirty.set(false);
    this.store.resetFeedback();
    this.focus('h1');
  }

  async reload() {
    if (!this.store.dirty() || await this.discard()) await this.store.reload();
  }

  async retry() {
    const command = this.store.retryCommand() ?? (this.store.canRetry() && this.privateRetry);
    if (command && await this.confirm({
      title: 'Retry the same save?',
      description: 'Review your edits first. This uses the original request and save reference. Protected saves need fresh verification.',
      action: 'Retry save',
    })) await this.send(command, true);
  }

  async save() {
    const data = this.store.snapshot();
    if (!data || this.locked || !this.store.dirty() || this.scope !== this.store.scope()) return;
    const form = this.activeForm();
    form.markAllAsTouched();
    const command = form.valid ? this.command(data) : undefined;
    if (command) await this.send(command, false);
    else this.focus('[aria-invalid="true"]');
  }

  protected async send(command: SettingsChange, retry: boolean) {
    const snapshot = this.store.snapshot();
    if (!snapshot || this.verification || this.destroy.destroyed || this.scope !== this.store.scope()) return;
    const apply = (grant?: string) => {
      if (command.section === 'asset' || command.section === 'payment') this.privateRetry = command;
      return retry ? this.store.retryIdentical(grant, command) : this.store.save(command, grant);
    };
    const purpose = writePurpose(command);
    if (purpose) {
      const revision = this.revision;
      this.verifying.set(true);
      this.verification = this.dialogs.open<PasswordDialog, Verification, VerificationResult>(PasswordDialog, {
        width: '460px', maxWidth: '94vw', autoFocus: '#verify-current', closeOnNavigation: false,
        data: { purpose, version: command.version, explanation: command.section === 'payment'
          ? 'Confirm the selected payment change. Changed destinations stay hidden until you enable them separately.'
          : purpose === 'signatureWrite' ? 'Verify your identity to change the signature image or its visibility on invoices.'
          : command.section === 'registration'
          ? 'Verify your identity to replace both addresses and apply this registration today.' +
            (command.changes.registrationType === 'unregistered' ? ' This removes the GSTIN and GST price default.' : '')
          : 'Verify your identity to save both document formats. No document numbers will be allocated.' },
      });
      const proof = await firstValueFrom(this.verification.afterClosed());
      this.verification = undefined;
      this.verifying.set(false);
      if (this.destroy.destroyed || this.scope !== this.store.scope() || revision !== this.revision ||
          this.store.snapshot() !== snapshot || this.store.phase() === 'conflict' ||
          (command.section === 'asset' ? command !== this.command(snapshot)
            : JSON.stringify(command) !== JSON.stringify(this.command(snapshot)))) {
        if (proof && typeof proof === 'object') proof.grant = '';
        return;
      }
      if (!proof) { this.focus(command.section === 'asset' ? '.asset-save' : 'button[type=submit]'); return; }
      if (proof === 'stale') { this.store.conflict(); return; }
      if (proof === 'denied') { this.store.accessDenied(); return; }
      if (!validProof(proof)) {
        proof.grant = '';
        this.store.problem.set({ status: 403, code: 'RECENT_PASSWORD_REQUIRED', fields: [] });
        return;
      }
      const pending = apply(proof.grant);
      proof.grant = '';
      await pending;
    } else await apply();
    if (!this.store.canRetry()) this.privateRetry = undefined;
    if (this.destroy.destroyed || this.scope !== this.store.scope()) return;
    const form = this.activeForm();
    for (const name of this.store.problem()?.fields ?? []) {
      const path = name === 'indianGrouping' ? 'grouping' : name === 'address.stateCode' || name === 'outletAddress.stateCode' ? 'stateCode' : name;
      const control = form.get(path) ?? form.get(['address', path]);
      if (control && !control.get('line1')) {
        control.setErrors({ server: true });
        control.markAsTouched();
      }
    }
    this.focus(form.invalid ? '[aria-invalid="true"]' : '.notice');
  }

  protected focus(selector: string) {
    requestAnimationFrame(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus());
  }
}

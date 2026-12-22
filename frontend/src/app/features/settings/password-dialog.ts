import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { apiProblem } from '../../core/auth/auth-api';
import { Purpose, SettingsApi, Proof } from '../../core/settings/settings-api';

export type Verification = { purpose: Purpose; version: number; explanation: string };
export type VerificationResult = Proof | 'stale' | 'denied';
const titles: Record<Purpose, string> = {
  registration: 'Confirm registration change', numbering: 'Confirm document numbering',
  payment: 'Confirm payment settings', signatureRead: 'View signature', signatureWrite: 'Change signature',
};

export function validProof(proof: Proof) {
  return typeof proof?.grant === 'string' && /^[A-Za-z0-9_-]{43}$/.test(proof.grant)
    && Date.parse(proof.expiresAt) > Date.now();
}

@Component({
  imports: [MatDialogModule, MatButtonModule, ReactiveFormsModule],
  template: `
    <h2 mat-dialog-title>{{ title }}</h2>
    <form [formGroup]="form" (ngSubmit)="verify()">
      <mat-dialog-content>
        <p>{{ data.explanation }}</p>
        <label for="verify-current">Current password</label>
        <div class="password-control">
          <input id="verify-current" [formControl]="password" [type]="visible() ? 'text' : 'password'"
            autocomplete="current-password" required [readOnly]="pending()" aria-describedby="verification-message" />
          <button mat-button type="button" [attr.aria-pressed]="visible()" aria-label="Show password"
            (click)="visible.set(!visible())">{{ visible() ? 'Hide' : 'Show' }}</button>
        </div>
        <div id="verification-message">
          @if (error()) { <p class="field-error" role="alert">{{ error() }}</p> }
          @if (pending()) { <p role="status">Verifying password…</p> }
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="pending() || limited()">{{ data.purpose === 'signatureRead' ? 'Verify and view' : 'Verify and save' }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    p { margin: 0 0 14px; }
    label { font-weight: 600; color: var(--pp-primary); }
    input { padding: 10px; width: 100%; min-width: 0; border: 1px solid #75859c; border-radius: 7px; }
    .password-control { margin: 8px 4px; }
    button, input { min-height: 44px; height: auto; }
    .field-error { color: var(--pp-danger); }
  `,
})
export class PasswordDialog {
  readonly data = inject<Verification>(MAT_DIALOG_DATA);
  readonly title = titles[this.data.purpose];
  readonly password = new FormControl('', { nonNullable: true, validators: Validators.required });
  readonly form = new FormGroup({ currentPassword: this.password });
  readonly pending = signal(false);
  readonly limited = signal(false);
  readonly visible = signal(false);
  readonly error = signal('');
  private readonly api = inject(SettingsApi);
  private readonly ref = inject(MatDialogRef<PasswordDialog, VerificationResult>);
  private closed = false;

  constructor() {
    const clear = () => {
      this.closed = true;
      this.password.reset();
      this.visible.set(false);
    };
    this.ref.beforeClosed().subscribe(clear);
    inject(DestroyRef).onDestroy(clear);
  }

  async verify() {
    if (this.pending() || this.closed || this.limited()) return;
    if (!this.password.value || Array.from(this.password.value).length > 128) {
      this.error.set('Enter your current password (1–128 characters).');
      return;
    }
    this.pending.set(true);
    this.error.set('');
    try {
      const result = this.api.verify(this.data.purpose, this.data.version, this.password.value);
      this.password.reset();
      this.visible.set(false);
      const proof = await result;
      if (this.closed) { proof.grant = ''; return; }
      if (validProof(proof)) this.ref.close(proof);
      else {
        proof.grant = '';
        this.error.set('Verification expired. Enter your password again.');
      }
    } catch (error) {
      if (this.closed) return;
      const problem = apiProblem(error);
      if (problem.status === 409) this.ref.close('stale');
      else if (problem.code === 'PASSWORD_VERIFICATION_FAILED') this.error.set('Incorrect current password. Try again.');
      else if (problem.status === 429) {
        this.limited.set(true);
        this.error.set('Too many attempts. Cancel and try again later.');
      } else if ([401, 403, 404].includes(problem.status)) this.ref.close('denied');
      else this.error.set('Verification unavailable. No changes were submitted. Try again later.');
    } finally {
      this.pending.set(false);
      this.password.reset();
    }
  }
}

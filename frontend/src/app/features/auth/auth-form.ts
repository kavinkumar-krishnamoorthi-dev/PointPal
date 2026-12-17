import { Component, DestroyRef, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { AuthApi, apiProblem } from '../../core/auth/auth-api';
import { captureAuthLink, passwordLength, safeReturn } from '../../core/auth/auth-contract';
import { AuthSession } from '../../core/auth/auth-session';

import { INITIAL_AUTH_LINK } from '../../core/auth/auth-link';

type Mode = 'login' | 'signup' | 'check' | 'verify' | 'resend' | 'forgot' | 'reset';
const copy: Record<Mode, { title: string; description: string; action?: string }> = {
  login: { title: 'Welcome back', description: 'Sign in to your PointPal workspace.', action: 'Sign in' },
  signup: { title: 'Create your account', description: 'Register your business to get started.', action: 'Create account' },
  check: { title: 'Check your email', description: 'If registration can proceed, you’ll receive a verification link. Check your spam folder if it doesn’t appear.' },
  verify: { title: 'Verify your email', description: 'Confirm your email address to enable sign-in.', action: 'Verify email' },
  resend: { title: 'Resend verification', description: 'Enter the email address you used to register.', action: 'Request verification link' },
  forgot: { title: 'Forgot your password?', description: 'Enter your email address to request a reset link.', action: 'Request reset link' },
  reset: { title: 'Set a new password', description: 'Choose a password between 12 and 128 characters.', action: 'Reset password' },
};

const trimRequired: ValidatorFn = control => typeof control.value === 'string' && control.value.trim() ? null : { required: true };
const emailFormat: ValidatorFn = control => Validators.email({ value: String(control.value).trim() } as ReturnType<FormBuilder['control']>);
const nameLength: ValidatorFn = control => Array.from(String(control.value).trim()).length <= 200 ? null : { maxlength: true };
const newPasswordLength: ValidatorFn = control => passwordLength(String(control.value)) ? null : { passwordLength: true };
const maxPasswordLength: ValidatorFn = control => Array.from(String(control.value)).length <= 128 ? null : { maxlength: true };

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, MatButtonModule, MatCheckboxModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './auth-form.html',
})
export class AuthFormPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(AuthApi);
  readonly session = inject(AuthSession);
  readonly authState = this.session.state;
  readonly passwordChangeNotice = this.session.passwordChangeNotice;
  readonly mode = this.route.snapshot.data['mode'] as Mode;
  readonly copy = copy[this.mode];
  readonly busy = signal(false);
  readonly feedback = signal('');
  readonly reference = signal<string | undefined>(undefined);
  readonly complete = signal(false);
  readonly showPassword = signal(false);
  readonly showConfirmation = signal(false);
  readonly fields = signal<readonly string[]>([]);
  private token?: string;
  private alive = true;

  private readonly forms = inject(FormBuilder).nonNullable;
  readonly emailMode = ['login', 'signup', 'resend', 'forgot'].includes(this.mode);
  readonly passwordMode = ['login', 'signup', 'reset'].includes(this.mode);
  readonly confirmationMode = this.mode === 'signup' || this.mode === 'reset';
  readonly form = this.forms.group({
    businessName: ['', this.mode === 'signup' ? [trimRequired, nameLength] : []],
    ownerName: ['', this.mode === 'signup' ? [trimRequired, nameLength] : []],
    email: ['', this.emailMode ? [trimRequired, emailFormat] : []],
    password: ['', this.passwordMode ? [Validators.required, this.mode === 'login' ? maxPasswordLength : newPasswordLength] : []],
    confirmation: ['', this.confirmationMode ? [Validators.required] : []],
    termsAccepted: [false, this.mode === 'signup' ? [Validators.requiredTrue] : []],
  }, {
    validators: group => this.confirmationMode && group.get('password')?.value !== group.get('confirmation')?.value
      ? { mismatch: true } : null,
  });

  constructor() {
    const initial = inject(INITIAL_AUTH_LINK);
    if (this.mode === 'verify' || this.mode === 'reset') {
      const link = captureAuthLink(window.location, window.history) ?? initial.value;
      initial.value = undefined;
      this.token = link?.kind === this.mode ? link.token : undefined;
    }
    inject(DestroyRef).onDestroy(() => { this.token = undefined; this.alive = false; });
  }

  invalidLink() { return (this.mode === 'verify' || this.mode === 'reset') && !this.token && !this.complete(); }
  invalid(name: keyof typeof this.form.controls) {
    const field = this.form.controls[name];
    return (field.touched && field.invalid) || this.fields().includes(name);
  }

  async submit() {
    if (this.busy() || this.complete() || this.invalidLink()) return;
    this.feedback.set('');
    this.reference.set(undefined);
    this.fields.set([]);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('input[aria-invalid="true"]')?.focus());
      return;
    }
    this.busy.set(true);
    const input = this.form.getRawValue();
    try {
      switch (this.mode) {
        case 'login': {
          const established = await this.session.login(input.email.trim(), input.password);
          if (!this.alive) break;
          if (!established) { this.feedback.set('Sign-in was interrupted. Please try again.'); break; }
          const state = this.session.state();
          await this.router.navigateByUrl(state.phase === 'authenticated' && state.session.onboardingStatus === 'incomplete'
            ? '/onboarding' : safeReturn(this.route.snapshot.queryParamMap.get('return')));
          break;
        }
        case 'signup':
          await this.api.signup({
            businessName: input.businessName.trim(), ownerName: input.ownerName.trim(),
            email: input.email.trim(), password: input.password, termsAccepted: true,
          });
          if (this.alive) await this.router.navigateByUrl('/auth/check-email');
          break;
        case 'verify':
          await this.api.verify(this.token!);
          this.token = undefined;
          this.advance();
          break;
        case 'resend':
          await this.api.resend(input.email.trim());
          this.advance();
          break;
        case 'forgot':
          await this.api.forgot(input.email.trim());
          this.advance();
          break;
        case 'reset':
          await this.api.reset(this.token!, input.password);
          this.token = undefined;
          this.form.reset();
          await this.session.passwordWasReset();
          this.advance();
          break;
      }
    } catch (error) {
      if (!this.alive) return;
      const problem = apiProblem(error);
      if (problem.status === 400) this.fields.set(problem.fields);
      if ((this.mode === 'reset' || this.mode === 'verify') && problem.status === 400 && !problem.fields.length) this.token = undefined;
      this.feedback.set(problem.status === 429 ? 'Too many attempts. Please wait before trying again.'
        : this.mode === 'login' && problem.status === 401 ? 'We couldn’t sign you in with those details.'
        : this.invalidLink() ? 'This link is unavailable. Request a new one to continue.'
        : problem.status === 400 && problem.fields.length ? 'Check the highlighted fields and try again.'
        : problem.status === 0 || problem.status >= 500 ? 'PointPal is temporarily unavailable. Please try again.'
        : 'We couldn’t complete that request. Please try again.');
      this.reference.set(problem.reference);
    } finally {
      if (this.mode === 'login') this.form.controls.password.reset();
      this.busy.set(false);
    }
  }

  async retryLogout() {
    this.busy.set(true);
    try {
      await this.session.logout();
    } finally { this.busy.set(false); }
  }

  private advance() {
    if (!this.alive) return;
    this.complete.set(true);
    this.form.reset();
    requestAnimationFrame(() => document.getElementById('auth-success')?.focus());
  }
}

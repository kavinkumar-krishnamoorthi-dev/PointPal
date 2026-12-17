import { Component, DestroyRef, effect, ElementRef, HostListener, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthApi, apiProblem } from '../../core/auth/auth-api';
import { AuthSession } from '../../core/auth/auth-session';
import { CookieCoordinator } from '../../core/auth/cookie-coordinator';
import { Address, Setup } from '../../core/auth/onboarding-contract';
import { completionPayload, setupForm } from './onboarding-form';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, NgTemplateOutlet, MatButtonModule, MatCheckboxModule],
  templateUrl: './onboarding-wizard.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './onboarding-wizard.scss',
})
export class OnboardingLanding {
  private readonly api = inject(AuthApi);
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly cookies = inject(CookieCoordinator);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private destroyed = false;
  private pendingHint = false;
  private version = 0;
  private scope?: number;
  readonly setup = signal<Setup | undefined>(undefined);
  readonly step = signal(0);
  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly needsCheck = signal(false);
  readonly problem = signal('');
  readonly form = setupForm(inject(FormBuilder), () => this.setup()?.states ?? []);
  readonly steps = ['Business details', 'GST configuration', 'Outlet and invoice settings', 'Review and complete'];

  constructor() {
    const destroyRef = inject(DestroyRef);
    const unsubscribe = this.cookies.observe(event => {
      if (event !== 'onboarding') return;
      this.pendingHint = true;
      this.checkHint();
    });
    destroyRef.onDestroy(() => { this.destroyed = true; unsubscribe(); this.clear(); });
    this.form.controls.business.controls.address.controls.stateCode.valueChanges.pipe(takeUntilDestroyed())
      .subscribe(() => this.form.controls.gst.updateValueAndValidity());
    this.form.controls.outlet.controls.sameAddress.valueChanges.pipe(takeUntilDestroyed()).subscribe(same => {
      const address = this.form.controls.outlet.controls.address;
      if (same) address.disable(); else address.enable();
    });
    effect(() => {
      const scope = this.session.onboardingScope();
      if (scope !== this.scope) {
        this.clear();
        void this.router.navigateByUrl(scope === undefined ? '/auth/login' : '/dashboard');
      }
    });
    this.scope = this.session.onboardingScope();
    void this.load();
  }

  @HostListener('window:beforeunload', ['$event'])
  warnLeaving(event: BeforeUnloadEvent) {
    if (this.form.dirty && !this.destroyed) { event.preventDefault(); event.returnValue = true; }
  }

  async load(mode: 'initial' | 'hint' | 'reconcile' = 'initial') {
    if (this.loading()) return;
    this.loading.set(true);
    if (mode !== 'hint') this.problem.set('');
    try {
      const status = await this.api.onboarding();
      if (!this.current() || !this.session.confirmsOnboarding(this.scope, status.onboardingStatus)) return;
      if (status.onboardingStatus === 'complete') {
        await this.finish(mode !== 'initial', mode === 'reconcile');
        return;
      }
      if (mode === 'hint' && !this.needsCheck()) return;
      if (!status.setup) throw new Error('Setup response missing');
      const recheck = this.needsCheck();
      const changed = this.setup() && JSON.stringify(this.setup()) !== JSON.stringify(status.setup);
      if (!this.setup() || changed) {
        this.prefill(status.setup);
        if (recheck && changed) {
          this.go(0);
          this.problem.set('Setup changed elsewhere. The latest saved details are loaded. Review each step before submitting.');
        }
      }
      this.version = status.version;
      this.needsCheck.set(false);
      if (recheck && !changed) this.problem.set('Setup is still incomplete. Review the details before selecting Complete setup again.');
    } catch (error) {
      if (this.current() && mode !== 'hint') this.showProblem(error, 'PointPal could not check your setup. Try again.');
    } finally {
      this.loading.set(false);
      this.checkHint();
    }
  }

  go(index: number) {
    this.step.set(index);
    requestAnimationFrame(() => this.host.nativeElement.querySelector<HTMLElement>('#setup-step-title')?.focus());
  }

  advance() {
    const group = [this.form.controls.business, this.form.controls.gst, this.form.controls.outlet][this.step()];
    if (!group || this.submitting()) return;
    group.markAllAsTouched();
    if (group.valid) this.go(this.step() + 1);
    else this.focusErrors();
  }

  review() { return completionPayload(this.form, this.version); }

  stateName(code: string) { return this.setup()?.states.find(state => state.code === code)?.name ?? code; }

  addressText(address: Address) {
    return [address.line1, address.line2, address.city, this.stateName(address.stateCode), address.postalCode, 'India']
      .filter(Boolean).join(', ');
  }

  async submit() {
    if (!this.current() || !this.setup() || this.submitting() || this.loading() || this.needsCheck()) return;
    this.form.markAllAsTouched();
    const invalid = Object.values(this.form.controls).findIndex(group => group.invalid);
    if (invalid >= 0) { this.go(invalid); this.focusErrors(); return; }
    this.problem.set('');
    this.submitting.set(true);
    try {
      const response = await this.api.completeOnboarding(this.review());
      if (!this.current()) return;
      if (response.onboardingStatus !== 'complete' || !Number.isSafeInteger(response.version) || response.version <= this.version) {
        throw new Error('Unexpected completion response');
      }
      if (this.session.confirmsOnboarding(this.scope, 'complete')) await this.finish(true, true);
    } catch (error) {
      if (!this.current()) return;
      const { status } = apiProblem(error);
      if (status === 409 || status === 0 || status >= 500 || status === 408) {
        this.needsCheck.set(true);
        await this.load('reconcile');
      } else {
        this.showProblem(error, 'PointPal could not complete setup. Try again.');
      }
    } finally {
      this.submitting.set(false);
      this.checkHint();
    }
  }

  canLeave() {
    return !this.form.dirty || !this.current() || window.confirm('Leave setup and discard unsaved changes?');
  }

  signOut() { this.clear(); void this.session.logout(); }

  private current() { return !this.destroyed && this.scope !== undefined && this.scope === this.session.onboardingScope(); }

  private checkHint() {
    if (!this.pendingHint || this.loading() || this.submitting() || !this.current()) return;
    this.pendingHint = false;
    void this.load('hint');
  }

  private async finish(showSuccess: boolean, notify: boolean) {
    if (notify) {
      try { this.cookies.onboardingNotice(); } catch { /* Other tabs can confirm by checking setup status. */ }
    }
    this.clear();
    await this.router.navigateByUrl('/dashboard', { replaceUrl: true, info: showSuccess ? 'setup-completed' : undefined });
  }

  private clear() {
    this.setup.set(undefined);
    this.form.reset();
  }

  private prefill(setup: Setup) {
    const { legalName, phone, registrationType, gstin, invoiceSeries, creditSeries, defaultPriceTier } = setup;
    this.setup.set(setup);
    this.form.reset({
      business: { legalName: legalName ?? '', phone: phone ?? '', address: setup.address ?? {} },
      gst: { registrationType: registrationType ?? '', gstin: gstin ?? '' },
      outlet: { address: setup.outletAddress ?? {}, invoiceSeries: invoiceSeries ?? '',
        creditSeries: creditSeries ?? '', defaultPriceTier: defaultPriceTier ?? '', sameAddress: false },
    });
    this.form.controls.gst.updateValueAndValidity();
  }

  private focusErrors() {
    requestAnimationFrame(() => this.host.nativeElement.querySelector<HTMLElement>('#setup-step [aria-invalid="true"]')?.focus());
  }

  private showProblem(error: unknown, fallback: string) {
    const { status, reference } = apiProblem(error);
    const message = status === 400 || status === 422 ? 'Check the entered business details and try again.'
      : status === 401 ? 'Sign in again to continue.' : status === 403 ? 'This session cannot access business setup.'
      : status === 429 ? 'Too many requests. Wait a moment and try again.' : fallback;
    this.problem.set(reference ? message + ' Reference ' + reference : message);
  }
}

import { Component, DestroyRef, effect, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { AccountProfile } from '../../core/auth/account-profile';
import { ActivityPage, AuthApi, apiProblem, Profile } from '../../core/auth/auth-api';
import { AuthSession } from '../../core/auth/auth-session';
import { passwordLength } from '../../core/auth/auth-contract';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, MatButtonModule, DatePipe],
  templateUrl: './account-settings.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './account-settings.scss',
})
export class AccountSettings {
  readonly profileStore = inject(AccountProfile);
  private readonly api = inject(AuthApi);
  private readonly session = inject(AuthSession);
  private readonly forms = inject(FormBuilder).nonNullable;
  readonly section = inject(ActivatedRoute).snapshot.data['section'] as 'profile' | 'security' | 'activity';
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  readonly profile = signal<Profile | undefined>(undefined);
  readonly profileForm = this.forms.group({ name: '' });
  readonly name = this.profileForm.controls.name;
  readonly passwords = this.forms.group({ current: '', next: '', confirmation: '' });
  readonly visible = signal(false);
  readonly activity = signal<ActivityPage['items']>([]);
  readonly cursor = signal<string | undefined>(undefined);
  readonly activityLoaded = signal(false);
  private alive = true;
  private readonly scope = this.session.onboardingScope();

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.alive = false; this.passwords.reset(); this.name.reset(); });
    effect(() => {
      if (this.session.onboardingScope() !== this.scope) {
        this.passwords.reset();
        this.profile.set(undefined);
        this.name.reset();
        this.activity.set([]);
      }
    });
    if (this.section === 'profile') void this.loadProfile();
    if (this.section === 'activity') void this.loadActivity();
  }

  private current() { return this.alive && this.session.isCurrentScope(this.scope); }

  async loadProfile(review = false) {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const profile = await this.profileStore.load();
      if (profile && this.current()) {
        this.setProfile(profile);
        if (review) this.error.set('Your profile changed in another session. Review the latest values before saving again.');
      }
    } catch { if (this.current()) this.error.set('Could not load your profile. Try again.'); }
    finally { this.loading.set(false); }
  }

  resetName() { this.name.reset(this.profile()?.name ?? ''); this.error.set(''); this.success.set(''); }

  async save() {
    const name = this.name.value.trim();
    const profile = this.profile();
    if (!profile || this.busy() || name === profile.name) return;
    this.error.set('');
    this.success.set('');
    if (!name || Array.from(name).length > 200) { this.error.set('Enter a name of up to 200 characters.'); return; }
    this.busy.set(true);
    try {
      const saved = await this.profileStore.save(name, profile.version);
      if (saved && this.current()) { this.setProfile(saved); this.success.set('Profile saved.'); }
    } catch (error) {
      if (!this.current()) return;
      if (apiProblem(error).status === 409) await this.loadProfile(true);
      else this.error.set('The save could not be confirmed. Reload the profile before trying again.');
    } finally { this.busy.set(false); }
  }

  async changePassword() {
    if (this.busy()) return;
    this.error.set('');
    const { current, next, confirmation } = this.passwords.getRawValue();
    if (!current || Array.from(current).length > 128 || !passwordLength(next)) {
      this.error.set('Enter your current password and choose a new password of 12 to 128 characters.');
      return;
    }
    if (next !== confirmation) { this.error.set('New password and confirmation must match.'); return; }
    if (current === next) { this.error.set('Choose a different new password.'); return; }
    this.busy.set(true);
    try { await this.session.changePassword(current, next); }
    catch (error) {
      if (!this.current()) return;
      const problem = apiProblem(error);
      this.error.set(problem.status === 429 ? 'Too many attempts. Wait before trying again.'
        : problem.fields.includes('currentPassword') ? 'Current password is incorrect.'
        : problem.fields.includes('newPassword') ? 'Choose a different new password.'
        : 'Password change was rejected. Review your details and try again.');
    } finally {
      this.passwords.reset();
      this.visible.set(false);
      this.busy.set(false);
    }
  }

  async loadActivity() {
    if (this.loading() || (this.activityLoaded() && !this.cursor())) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const page = await this.api.activity(this.cursor());
      if (!this.current()) return;
      this.activity.update(items => [...items, ...page.items]);
      this.cursor.set(page.nextCursor);
      this.activityLoaded.set(true);
    } catch { if (this.current()) this.error.set('Could not load activity. Try again.'); }
    finally { this.loading.set(false); }
  }

  private setProfile(profile: Profile) {
    this.profile.set(profile);
    this.name.reset(profile.name);
  }
}

import { AccountProfile } from '../core/auth/account-profile';
import { Component, effect, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { AuthSession } from '../core/auth/auth-session';
import { businessPaths } from '../core/auth/auth-contract';

@Component({
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="business-shell">
      <header class="shell-header"><div>PointPal <small>Development foundation</small></div>
        <div class="shell-account"><a mat-button routerLink="/settings/account">{{ account.profile()?.name ? account.profile()?.name + ' - Account settings' : 'Account settings' }}</a>
        <button mat-button type="button" (click)="signOut()">Sign out</button></div></header>
      <div class="layout">
        <button class="module-toggle" type="button" [attr.aria-expanded]="expanded()" aria-controls="modules"
          (click)="expanded.set(!expanded())">{{ expanded() ? 'Close modules' : 'All modules' }}</button>
        <nav id="modules" aria-label="Modules" [class.expanded]="expanded()">
          @for (item of modules; track item) { <a [routerLink]="'/' + item" routerLinkActive="active" (click)="expanded.set(false)">{{item}}</a> }
        </nav>
        <main>
          @if (setupCompleted) { <p class="notice success" role="status">Business setup complete.</p> }
          <router-outlet />
        </main>
      </div>
    </div>
  `,
})
export class BusinessShell {
  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  readonly setupCompleted = this.router.currentNavigation()?.extras.info === 'setup-completed';
  readonly account = inject(AccountProfile);
  readonly modules = businessPaths;
  readonly expanded = signal(false);

  constructor() {
    effect(() => {
      const state = this.session.state();
      if (state.phase === 'unauthenticated' || state.phase === 'unavailable') void this.router.navigateByUrl('/auth/login');
      else if (state.phase === 'authenticated' && state.session.onboardingStatus === 'incomplete') void this.router.navigateByUrl('/onboarding');
    });
  }

  signOut() { void this.session.logout(); }
}

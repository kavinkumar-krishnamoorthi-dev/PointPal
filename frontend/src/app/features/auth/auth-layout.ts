import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  standalone: true,
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="auth-layout">
      <aside class="auth-brand" aria-label="PointPal">
        <div class="auth-brand-name">PointPal<span>.</span></div>
        <div class="auth-brand-copy">
          <p class="brand-headline">Billing and<br>inventory</p>
          <p>A workspace for retail and wholesale businesses in India.</p>
        </div>
      </aside>
      <main class="auth-stage"><router-outlet /></main>
    </div>
  `,
})
export class AuthLayout {}

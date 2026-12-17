import { Component, DestroyRef, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `@if (pending()) { <div class="route-progress" role="status">Loading PointPal…</div> }<router-outlet />`,
})
export class AppComponent {
  readonly pending = signal(true);
  constructor() {
    inject(Router).events.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe(event => {
      if (event instanceof NavigationStart) this.pending.set(true);
      if (event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError) this.pending.set(false);
      if (event instanceof NavigationEnd) requestAnimationFrame(() => {
        const active = document.activeElement;
        if (active?.matches('input, textarea, select, [contenteditable="true"]')) return;
        document.querySelector<HTMLElement>('[data-route-heading]')?.focus();
      });
    });
  }
}

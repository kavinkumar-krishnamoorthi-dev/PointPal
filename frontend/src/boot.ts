import { provideZoneChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { captureAuthLink } from './app/core/auth/auth-contract';
import { INITIAL_AUTH_LINK } from './app/core/auth/auth-link';
import { authInterceptor } from './app/core/auth/auth-interceptor';

export function startPointPal() {
  const initialLink = { value: captureAuthLink(window.location, window.history) };
  return bootstrapApplication(AppComponent, {
    providers: [provideZoneChangeDetection(), provideRouter(routes), provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
      { provide: INITIAL_AUTH_LINK, useValue: initialLink }],
  }).catch(() => {
    initialLink.value = undefined;
    const root = document.querySelector('app-root');
    if (root) root.textContent = 'PointPal couldn’t start. Reload the page to try again.';
    return undefined;
  });
}

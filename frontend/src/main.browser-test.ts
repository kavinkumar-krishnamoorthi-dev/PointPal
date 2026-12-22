import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { startPointPal } from './boot';
import { ONBOARDING_API } from './app/core/auth/auth-contract';

// Included only in the isolated browser-test build. It exposes outcomes, never credentials.
void startPointPal().then(app => {
  if (!app) return;
  Object.defineProperty(window, 'pointpalPreviewTiming', {
    value: async (count: 20 | 200) => (await import('./preview-timing.browser-test')).measure(app, count),
  });
  Object.defineProperty(window, 'pointpalTestConcurrentReads', {
    value: async () => {
      const http = app.injector.get(HttpClient);
      const results = await Promise.allSettled([firstValueFrom(http.get(ONBOARDING_API)), firstValueFrom(http.get(ONBOARDING_API))]);
      return results.every(result => result.status === 'fulfilled');
    },
  });
});

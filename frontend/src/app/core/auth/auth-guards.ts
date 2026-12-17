import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { safeReturn } from './auth-contract';
import { AuthSession } from './auth-session';

export const guestRoute: CanActivateFn = async (route) => {
  const session = inject(AuthSession);
  const router = inject(Router);
  const state = await session.ensure();
  if (state.phase !== 'authenticated') return true;
  return router.parseUrl(state.session.onboardingStatus === 'incomplete' ? '/onboarding' : safeReturn(route.queryParamMap.get('return')));
};

export const authenticatedRoute: CanActivateFn = async (_route, navigation) => {
  const service = inject(AuthSession);
  const router = inject(Router);
  const state = await service.ensure();
  if (state.phase === 'authenticated') return true;
  const returnPath = safeReturn(navigation.url);
  return router.createUrlTree(['/auth/login'], { queryParams: returnPath === '/dashboard' ? {} : { return: returnPath } });
};

export const completedOnboarding: CanActivateFn = async () => {
  const service = inject(AuthSession);
  const router = inject(Router);
  const state = await service.ensure();
  if (state.phase !== 'authenticated') return router.parseUrl('/auth/login');
  return state.session.onboardingStatus === 'complete' ? true : router.parseUrl('/onboarding');
};

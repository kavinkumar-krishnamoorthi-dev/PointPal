import { inject } from '@angular/core';
import { HttpInterceptorFn } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { apiProblem, CHANGE_PASSWORD_API, SKIP_SESSION_RETRY } from './auth-api';
import { COOKIE_POSTS, isLocalApi, PUBLIC_POSTS } from './auth-contract';
import { AuthSession } from './auth-session';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (!isLocalApi(request.url)) return next(request);
  if (COOKIE_POSTS.has(request.url) && request.method === 'POST') {
    return next(request.clone({ credentials: 'same-origin', redirect: 'error', setHeaders: { 'X-PointPal-CSRF': '1' } }));
  }
  if (PUBLIC_POSTS.has(request.url) || request.context.get(SKIP_SESSION_RETRY)) return next(request.clone({ redirect: 'error' }));
  const session = inject(AuthSession);
  const router = inject(Router);
  const access = session.token();
  const scope = session.state();
  const changesPassword = request.url === CHANGE_PASSWORD_API && request.method === 'POST';
  const secured = request.clone({ credentials: changesPassword ? 'same-origin' : 'omit', redirect: 'error',
    setHeaders: { ...(access ? { Authorization: 'Bearer ' + access } : {}), ...(changesPassword ? { 'X-PointPal-CSRF': '1' } : {}) },
  });
  return next(secured).pipe(catchError(error => {
    const problem = apiProblem(error);
    if (problem.status === 403 && problem.code === 'ONBOARDING_REQUIRED') {
      session.setOnboarding('incomplete', access);
      if (access && session.token() === access) void router.navigateByUrl('/onboarding');
    }
    if (problem.status !== 401 || !access) return throwError(() => error);
    if (!['GET', 'HEAD'].includes(request.method)) {
      session.invalidate(access);
      return throwError(() => error);
    }
    const sameFamily = () => {
      const current = session.state();
      return scope.phase === 'authenticated' && current.phase === 'authenticated'
        && scope.session.familyId === current.session.familyId;
    };
    if (!sameFamily()) return throwError(() => error);

    return from(session.refresh(access)).pipe(switchMap(refreshed => {
      const replacement = session.token();
      if (!refreshed || !replacement || !sameFamily()) return throwError(() => error);
      return next(secured.clone({ setHeaders: { Authorization: 'Bearer ' + replacement } })).pipe(catchError(retryError => {
        if (apiProblem(retryError).status === 401) session.invalidate(replacement);
        return throwError(() => retryError);
      }));
    }));
  }));
};

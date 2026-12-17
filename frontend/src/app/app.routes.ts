import { Routes } from '@angular/router';
import { authenticatedRoute, completedOnboarding, guestRoute } from './core/auth/auth-guards';

const authForm = () => import('./features/auth/auth-form').then(module => module.AuthFormPage);

export const routes: Routes = [
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  { path: 'verify-email', redirectTo: 'auth/verify-email', pathMatch: 'full' },
  { path: 'reset-password', redirectTo: 'auth/reset-password', pathMatch: 'full' },
  { path: 'auth', loadComponent: () => import('./features/auth/auth-layout').then(module => module.AuthLayout), children: [
    { path: '', redirectTo: 'login', pathMatch: 'full' },
    { path: 'login', canActivate: [guestRoute], loadComponent: authForm, data: { mode: 'login' } },
    { path: 'signup', canActivate: [guestRoute], loadComponent: authForm, data: { mode: 'signup' } },
    { path: 'check-email', loadComponent: authForm, data: { mode: 'check' } },
    { path: 'verify-email', loadComponent: authForm, data: { mode: 'verify' } },
    { path: 'resend-verification', loadComponent: authForm, data: { mode: 'resend' } },
    { path: 'forgot-password', loadComponent: authForm, data: { mode: 'forgot' } },
    { path: 'reset-password', loadComponent: authForm, data: { mode: 'reset' } },
  ] },
  { path: 'onboarding', canActivate: [authenticatedRoute],
    canDeactivate: [(wizard: { canLeave(): boolean }) => wizard.canLeave()], loadComponent: () => import('./features/auth/onboarding-landing').then(module => module.OnboardingLanding) },
  { path: '', canActivate: [authenticatedRoute, completedOnboarding], canActivateChild: [completedOnboarding],
    loadComponent: () => import('./layouts/business-shell').then(module => module.BusinessShell), children: [
      { path: 'dashboard', loadComponent: () => import('./features/dashboard/page').then(x => x.Page) },
      { path: 'customers', loadComponent: () => import('./features/customers/page').then(x => x.Page) },
      { path: 'suppliers', loadComponent: () => import('./features/suppliers/page').then(x => x.Page) },
      { path: 'products', loadComponent: () => import('./features/products/page').then(x => x.Page) },
      { path: 'sales', loadComponent: () => import('./features/sales/page').then(x => x.Page) },
      { path: 'purchases', loadComponent: () => import('./features/purchases/page').then(x => x.Page) },
      { path: 'inventory', loadComponent: () => import('./features/inventory/page').then(x => x.Page) },
      { path: 'expenses', loadComponent: () => import('./features/expenses/page').then(x => x.Page) },
      { path: 'reports', loadComponent: () => import('./features/reports/page').then(x => x.Page) },
      ...(['profile', 'security', 'activity'] as const).map(section => ({
        path: section === 'profile' ? 'settings/account' : 'settings/account/' + section,
        data: { section }, loadComponent: () => import('./features/settings/account-settings').then(x => x.AccountSettings),
      })),
      { path: 'settings', loadComponent: () => import('./features/settings/page').then(x => x.Page) },
    ] },
  { path: '**', redirectTo: 'dashboard' },
];

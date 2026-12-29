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
      { path: 'customers', loadChildren: () => import('./features/customers/customer.routes').then(x => x.customerRoutes) },
      { path: 'suppliers', loadChildren: () => import('./features/suppliers/supplier.routes').then(x => x.supplierRoutes) },
      { path: 'products', loadChildren: () => import('./features/products/product.routes').then(x => x.productRoutes) },
      { path: 'sales', loadComponent: () => import('./features/sales/page').then(x => x.Page) },
      { path: 'purchases', loadChildren: () => import('./features/purchases/purchase.routes').then(x => x.purchaseRoutes) },
      { path: 'inventory', loadChildren: () => import('./features/inventory/inventory.routes').then(x => x.inventoryRoutes) },
      { path: 'expenses', loadComponent: () => import('./features/expenses/page').then(x => x.Page) },
      { path: 'reports', loadComponent: () => import('./features/reports/page').then(x => x.Page) },
      { path: 'settings', loadChildren: () => import('./features/settings/settings.routes').then(x => x.settingsRoutes) },
    ] },
  { path: '**', redirectTo: 'dashboard' },
];

import { CanDeactivateFn, Routes } from '@angular/router';
import type { EditorPage } from './editor-page';
import { SettingsShell } from './settings-shell';

const leave: CanDeactivateFn<EditorPage> = editor => editor.canLeave();
const editor = () => import('./settings-editor').then(m => m.SettingsEditor);

export const settingsRoutes: Routes = [{
  path: '', component: SettingsShell, children: [
    { path: '', pathMatch: 'full', redirectTo: 'business' },
    { path: 'profile', pathMatch: 'full', redirectTo: 'business' },
    { path: 'business', loadComponent: editor, canDeactivate: [leave] },
    { path: 'outlet', loadComponent: editor, canDeactivate: [leave] },
    { path: 'tax', loadComponent: () => import('./tax-page').then(m => m.TaxPage), canDeactivate: [leave] },
    { path: 'financial', loadComponent: () => import('./financial-page').then(m => m.FinancialPage), canDeactivate: [leave] },
    { path: 'numbering', loadComponent: () => import('./numbering-page').then(m => m.NumberingPage), canDeactivate: [leave] },
    { path: 'templates', loadComponent: () => import('./invoice-page').then(m => m.InvoicePage), canDeactivate: [leave] },
    { path: 'payment', loadComponent: () => import('./payment-page').then(m => m.PaymentPage), canDeactivate: [leave] },
    { path: 'history', loadComponent: () => import('./activity-page').then(m => m.ActivityPage) },
    ...(['profile', 'security', 'activity'] as const).map(section => ({
      path: section === 'profile' ? 'account' : 'account/' + section,
      data: { section }, loadComponent: () => import('./account-settings').then(x => x.AccountSettings),
    })),
  ],
}];

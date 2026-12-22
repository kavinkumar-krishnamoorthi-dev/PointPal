import { Component, signal, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet, Router, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SettingsStore } from '../../core/settings/settings-store';

@Component({
  selector: 'pp-settings',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  providers: [SettingsStore],
  styleUrl: './settings-shell.scss',
  template: `
    <div class="layout-settings">
      <nav aria-label="Settings">
        <button class="toggle" type="button" [attr.aria-expanded]="open()" aria-controls="sections"
          (click)="open.set(!open())">Settings <span>{{ open() ? 'Close menu' : 'Sections' }}</span></button>
        <div id="sections" [class.open]="open()">
          <div class="title">Settings</div>
          @for (group of groups; track group.name) {
            <div class="group" role="group" [attr.aria-label]="group.name">
              <div class="label">{{ group.name }}</div>
              @for (item of group.items; track item.label) {
                @if (item.path) {
                  <a [routerLink]="item.path" routerLinkActive="selected" ariaCurrentWhenActive="page">{{ item.label }}</a>
                } @else {
                  <span class="later" aria-disabled="true">{{ item.label }} <small>Planned</small></span>
                }
              }
            </div>
          }
        </div>
      </nav>
      <div class="content"><router-outlet /></div>
    </div>
  `,
})
export class SettingsShell {
  readonly open = signal(false);
  readonly groups: { name: string; items: { label: string; path?: string }[] }[] = [
    { name: 'Business Settings', items: [
      { path: '/settings/business', label: 'Business Profile' }, { path: '/settings/tax', label: 'GST and Tax' },
      { path: '/settings/outlet', label: 'Outlet' }, { path: '/settings/financial', label: 'Financial Settings' },
      { path: '/settings/numbering', label: 'Document Numbering' },
      { path: '/settings/templates', label: 'Invoice Preferences' },
      { path: '/settings/payment', label: 'Payment Settings' }, { path: '/settings/history', label: 'Business Activity' },
    ] },
    { name: 'Personal Settings', items: [{ path: '/settings/account', label: 'Personal Account' }] },
  ];

  constructor() {
    inject(Router).events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (event instanceof NavigationEnd) this.open.set(false);
    });
  }
}

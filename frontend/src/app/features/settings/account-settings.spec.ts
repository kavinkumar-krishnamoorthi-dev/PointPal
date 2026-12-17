import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { AccountProfile } from '../../core/auth/account-profile';
import { AuthApi, Profile } from '../../core/auth/auth-api';
import { AuthSession } from '../../core/auth/auth-session';
import { AccountSettings } from './account-settings';

describe('Account settings', () => {
  const profile: Profile = { id: 'synthetic', version: 1, name: 'Synthetic owner', email: 'owner@example.test',
    businessName: 'Synthetic business', status: 'active', emailVerified: true, role: 'owner' };
  let store: jasmine.SpyObj<AccountProfile>;
  let api: jasmine.SpyObj<AuthApi>;
  let session: jasmine.SpyObj<AuthSession>;
  let section: string;
  beforeEach(() => {
    store = jasmine.createSpyObj<AccountProfile>('AccountProfile', ['load', 'save']);
    api = jasmine.createSpyObj<AuthApi>('AuthApi', ['activity']);
    session = jasmine.createSpyObj<AuthSession>('AuthSession', ['onboardingScope', 'isCurrentScope', 'changePassword']);
    session.onboardingScope.and.returnValue(1);
    session.isCurrentScope.and.returnValue(true);
    store.load.and.resolveTo(profile);
    TestBed.configureTestingModule({ imports: [AccountSettings], providers: [
      provideRouter([]), { provide: AccountProfile, useValue: store }, { provide: AuthApi, useValue: api },
      { provide: AuthSession, useValue: session },
      { provide: ActivatedRoute, useFactory: () => ({ snapshot: { data: { section } } }) },
    ] });
  });

  async function render(view: string) {
    section = view;
    const fixture = TestBed.createComponent(AccountSettings);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('loads a read-only identity and sends one trimmed versioned edit', async () => {
    const fixture = await render('profile');
    const page = fixture.componentInstance;
    expect(fixture.nativeElement.textContent).toContain('owner@example.test');
    expect(fixture.nativeElement.querySelectorAll('input').length).toBe(1);
    await page.save();
    expect(store.save).not.toHaveBeenCalled();
    page.name.setValue(' Updated owner ');
    store.save.and.resolveTo({ ...profile, name: 'Updated owner', version: 2 });
    const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(store.save).toHaveBeenCalledOnceWith('Updated owner', 1);
    expect(page.profile()?.version).toBe(2);
  });

  it('reloads the newest profile after a version conflict', async () => {
    const page = (await render('profile')).componentInstance;
    page.name.setValue('Stale name');
    store.save.and.rejectWith(new HttpErrorResponse({ status: 409 }));
    store.load.and.resolveTo({ ...profile, name: 'Newest name', version: 2 });
    await page.save();
    expect(page.name.value).toBe('Newest name');
    expect(page.error()).toContain('Review');
  });

  it('validates confirmation and clears passwords after the authorized call', async () => {
    const page = (await render('security')).componentInstance;
    page.passwords.setValue({ current: 'Synthetic current', next: ' Synthetic replacement ', confirmation: 'Wrong' });
    await page.changePassword();
    expect(session.changePassword).not.toHaveBeenCalled();
    page.passwords.controls.confirmation.setValue(' Synthetic replacement ');
    await page.changePassword();
    expect(session.changePassword).toHaveBeenCalledOnceWith('Synthetic current', ' Synthetic replacement ');
    expect(page.passwords.getRawValue()).toEqual({ current: '', next: '', confirmation: '' });
  });

  it('loads activity with a cursor and renders server text without HTML interpretation', async () => {
    api.activity.and.resolveTo({ items: [{ id: 'event', occurredAt: '2026-01-01T00:00:00Z',
      action: 'auth.profile.update', description: '<img src=x> Profile updated' }], nextCursor: 'cursor' });
    const fixture = await render('activity');
    expect(fixture.nativeElement.querySelector('.activity img')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('<img src=x>');
    api.activity.and.resolveTo({ items: [] });
    await fixture.componentInstance.loadActivity();
    expect(api.activity).toHaveBeenCalledWith('cursor');
  });
});

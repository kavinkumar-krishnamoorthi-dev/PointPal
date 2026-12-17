import { Injectable } from '@angular/core';

export type CookieMarker = { epoch: string; phase: 'pending' | 'active' | 'signed-out' | 'logout-unconfirmed' | 'uncertain' };
type CookieEvent = 'marker' | 'logout' | 'reset' | 'onboarding' | 'profile';
const markerKey = 'pointpal.session.marker';
const logoutKey = 'pointpal.session.logout';
const noticeKey = 'pointpal.session.notice';
const onboardingKey = 'pointpal.onboarding.notice';
const profileKey = 'pointpal.profile.notice';
const lockName = 'pointpal.refresh-cookie';

@Injectable({ providedIn: 'root' })
export class CookieCoordinator {
  async run<T>(action: () => Promise<T>): Promise<T> {
    // Storage is required to detect a lost rotation after a lock holder exits.
    if (!navigator.locks) throw new Error('Session coordination unavailable');
    return await navigator.locks.request(lockName, () => {
      this.read();
      return action();
    });
  }

  read(): CookieMarker | null {
    const value = localStorage.getItem(markerKey);
    if (value === null) return null;
    const marker = JSON.parse(value) as CookieMarker;
    if (!marker || typeof marker.epoch !== 'string' || !['pending', 'active', 'signed-out', 'logout-unconfirmed', 'uncertain'].includes(marker.phase)) {
      throw new Error('Session coordination unavailable');
    }
    return marker;
  }

  write(marker: CookieMarker) {
    localStorage.setItem(markerKey, JSON.stringify(marker));
  }

  logoutIntent() {
    const id = crypto.randomUUID();
    localStorage.setItem(logoutKey, id);
    return id;
  }

  logoutFence() { return localStorage.getItem(logoutKey); }

  finishLogin(fence: string | null) {
    if (this.logoutFence() !== fence) return false;
    if (fence) localStorage.removeItem(logoutKey);
    return true;
  }

  resetNotice() {
    localStorage.setItem(noticeKey, crypto.randomUUID());
  }

  profileNotice() { localStorage.setItem(profileKey, crypto.randomUUID()); }

  onboardingNotice() { localStorage.setItem(onboardingKey, crypto.randomUUID()); }

  observe(listener: (event: CookieEvent) => void) {
    const handler = (event: StorageEvent) => {
      if (event.key === markerKey) listener('marker');
      if (event.key === logoutKey && event.newValue !== null) listener('logout');
      if (event.key === profileKey && event.newValue !== null) listener('profile');
      if (event.key === onboardingKey && event.newValue !== null) listener('onboarding');
      if (event.key === noticeKey && event.newValue !== null) listener('reset');
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }
}

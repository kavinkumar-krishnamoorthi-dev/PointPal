import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../auth/auth-contract';

export type Page<T> = { items: T[]; nextCursor?: string };
export type Versioned = { version: number };
export type RecordRow = Versioned & { id: string; active: boolean };
export type ReviewIntent<I, P> = { operation: 'create'; input: I }
  | { operation: 'update'; id: string; input: P }
  | { operation: 'restore'; id: string; input: Versioned };
export type Intent<I, P> = ReviewIntent<I, P> | { operation: 'archive'; id: string; input: Versioned };
export type Attempt<I, P> = { intent: Intent<I, P>; key: string; proof?: string };
export type Reviewed = { level: string; expiresAt: string; confirmation: string; more: boolean };
export type Receipt = { resultId: string; version: number; changed: boolean };

export function commandKey() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))
    .replaceAll('+', '-').replaceAll('/', '_');
}
export const timeout = 15000;

// Shared command protocol. The key and confirmation travel in headers and are never stored.
export abstract class RecordsApi<Row, Input, Patch, Review extends Reviewed, Event> {
  protected readonly http = inject(HttpClient);
  protected readonly root: string;
  constructor(collection: string, private readonly header: string) { this.root = API_BASE + '/' + collection; }

  private path(id: string) {
    if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error('Invalid record identifier');
    return this.root + '/' + id;
  }
  detail(id: string) { return firstValueFrom(this.http.get<Row>(this.path(id), { timeout })); }
  activity(id: string, cursor?: string) {
    return this.http.get<Page<Event>>(this.path(id) + '/activity', { params: cursor ? { cursor } : {}, timeout });
  }
  review(intent: ReviewIntent<Input, Patch>, key: string) {
    return firstValueFrom(this.http.post<Review | { level: 'none' }>(this.root + '/duplicate-check', intent,
      { headers: { 'Idempotency-Key': key }, timeout }));
  }
  receipt(key: string) {
    return firstValueFrom(this.http.get<Receipt>(this.root + '/receipt', { headers: { [this.header + '-Receipt-Key']: key }, timeout }));
  }
  save({ intent, key, proof }: Attempt<Input, Patch>) {
    const headers: Record<string, string> = { 'Idempotency-Key': key };
    if (proof) headers[this.header + '-Duplicate-Confirmation'] = proof;
    const options = { headers, timeout };
    if (intent.operation === 'update') return firstValueFrom(this.http.patch<Receipt>(this.path(intent.id), intent.input, options));
    const url = intent.operation === 'create' ? this.root : this.path(intent.id) + '/' + intent.operation;
    return firstValueFrom(this.http.post<Receipt>(url, intent.input, options));
  }
}

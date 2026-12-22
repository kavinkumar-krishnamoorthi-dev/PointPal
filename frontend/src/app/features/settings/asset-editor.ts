import { Component, DestroyRef, Directive, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { AssetChange, AssetKind, Settings, SettingsApi, SettingsChange } from '../../core/settings/settings-api';
import { EditorPage } from './editor-page';
import { PasswordDialog, validProof, Verification, VerificationResult } from './password-dialog';

export const limits = {
  logo: { width: 2048, height: 2048, mib: 2 },
  signature: { width: 1600, height: 800, mib: 1 },
};

// Check encoded dimensions before asking the browser to decode untrusted input.
function dimensions(data: DataView, mime: string) {
  if (data.byteLength < 24) return;
  if (mime === 'image/png' && data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a &&
      data.getUint32(12) === 0x49484452) return [data.getUint32(16), data.getUint32(20)];
  if (mime !== 'image/jpeg' || data.getUint16(0) !== 0xffd8) return;
  let i = 2;
  while (i + 9 <= data.byteLength && data.getUint8(i++) === 255) {
    while (i + 8 < data.byteLength && data.getUint8(i) === 255) i++;
    const marker = data.getUint8(i++);
    const length = data.getUint16(i);
    if (length < 2 || i + length > data.byteLength || marker === 0xda) return;
    if (marker >= 0xc0 && marker <= 0xc3 && length >= 8) return [data.getUint16(i + 5), data.getUint16(i + 3)];
    i += length;
  }
  return;
}

export async function imageProblem(file: Blob, kind: AssetKind) {
  const limit = limits[kind];
  if (!file.size || file.size > limit.mib * 1048576) return 'Choose a nonempty image up to ' + limit.mib + ' MiB.';
  const size = dimensions(new DataView(await file.arrayBuffer()), file.type);
  if (!size || !size[0] || !size[1]) return 'Choose a valid PNG or JPEG file.';
  if (size[0] > limit.width || size[1] > limit.height || size[0] * size[1] > limit.width * limit.height)
    return 'The image exceeds the permitted dimensions.';
  return '';
}

@Directive()
export abstract class AssetPage extends EditorPage {
  readonly asset = signal<AssetChange | undefined>(undefined);
  protected abstract editorCommand(data: Settings): SettingsChange | undefined;
  protected abstract resetEditor(data?: Settings): void;
  protected command(data: Settings) { return this.asset() ?? this.editorCommand(data); }
  protected reset(data?: Settings) {
    this.asset.set(undefined);
    this.resetEditor(data);
  }

  stage(change?: AssetChange) {
    if (this.locked || (this.store.dirty() && !this.asset()) ||
        (change && change.version !== this.store.snapshot()?.version)) return;
    this.asset.set(change);
    this.store.dirty.set(!!change);
    this.store.resetFeedback();
  }

  async saveAsset() {
    const change = this.asset();
    if (!change || this.locked || !this.store.dirty()) return;
    if (!change.file && !await this.confirm({
      title: 'Remove ' + change.purpose + '?',
      description: 'This hides the image on future invoices. Historical versions are retained.',
      action: 'Confirm removal',
    })) return;
    if (this.asset() === change && !this.locked) await this.send(change, false);
  }
}

@Component({
  selector: 'pp-asset', imports: [MatButtonModule], templateUrl: './asset-editor.html',
  styleUrls: ['./settings-editor.scss', './asset-editor.scss'],
})
export class AssetEditor {
  readonly page = input.required<AssetPage>();
  readonly kind = input.required<AssetKind>();
  readonly data = input.required<Settings>();
  readonly limits = limits;
  readonly image = signal('');
  readonly error = signal('');
  readonly loading = signal(false);
  private generation = 0;
  private expiry?: ReturnType<typeof setTimeout>;
  private dialog?: MatDialogRef<PasswordDialog, VerificationResult>;
  private readonly api = inject(SettingsApi);
  private readonly dialogs = inject(MatDialog);

  get present() { return this.kind() === 'logo' ? this.data().hasLogo : this.data().hasSignature; }
  get disabled() { return this.page().locked || this.loading() || (this.page().store.dirty() && !this.page().asset()); }

  constructor() {
    effect(() => {
      if (this.kind() !== 'signature') return;
      const verifying = this.page().verifying();
      this.api.viewRevision();
      untracked(() => {
        if (!this.page().asset() && (this.image() || verifying || (this.loading() && !this.dialog))) this.clear();
      });
    });
    effect(() => {
      const page = this.page();
      const data = this.data();
      const draft = page.asset();
      const conflict = page.store.phase() === 'conflict';
      const active = page.store.scope() && data === page.store.snapshot();
      untracked(() => {
        if (draft?.file && active) return;
        this.clear();
        if (active && !conflict && !draft && data.hasLogo && this.kind() === 'logo') void this.load();
      });
    });
    const hide = () => {
      if (document.hidden && this.kind() === 'signature' && !this.page().asset() && !this.dialog) this.clear();
    };
    document.addEventListener('visibilitychange', hide);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', hide);
      this.clear();
    });
  }

  clear() {
    ++this.generation;
    this.dialog?.close();
    clearTimeout(this.expiry);
    const current = this.image();
    if (current) URL.revokeObjectURL(current);
    this.image.set('');
    this.error.set('');
    this.loading.set(false);
  }

  private current(id: number) {
    return id === this.generation && !!this.page().store.scope() && this.page().store.snapshot() === this.data();
  }

  async select(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.disabled || this.page().asset()) return;
    this.clear();
    const id = this.generation;
    this.loading.set(true);
    let url = '';
    try {
      const error = await imageProblem(file, this.kind());
      if (!this.current(id)) return;
      if (error) { this.error.set(error); return; }
      url = URL.createObjectURL(file);
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!this.current(id)) return;
      const max = limits[this.kind()];
      if (image.naturalWidth > max.width || image.naturalHeight > max.height) throw new Error();
      const draft: AssetChange = { section: 'asset', purpose: this.kind(), version: this.data().version, file };
      this.page().stage(draft);
      if (this.page().asset() !== draft) return;
      this.image.set(url);
      url = '';
    } catch {
      if (this.current(id)) this.error.set('Cannot open this image. Select a different PNG or JPEG.');
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (this.current(id)) this.loading.set(false);
    }
  }

  async load() {
    if (!this.present || this.disabled || this.page().asset()) return;
    this.clear();
    const id = this.generation;
    this.loading.set(true);
    try {
      let request: Promise<Blob>;
      let until = Infinity;
      if (this.kind() === 'signature') {
        this.dialog = this.dialogs.open<PasswordDialog, Verification, VerificationResult>(PasswordDialog, {
          width: '460px', maxWidth: '94vw', autoFocus: '#verify-current',
          data: { purpose: 'signatureRead', version: this.data().version,
            explanation: 'View the protected image here for up to five minutes. Changes require separate verification.' },
        });
        const proof = await firstValueFrom(this.dialog.afterClosed());
        this.dialog = undefined;
        if (!this.current(id) || !proof) return;
        if (proof === 'stale') { this.page().store.conflict(); return; }
        if (proof === 'denied') { this.page().store.accessDenied(); return; }
        if (!validProof(proof)) { this.error.set('Verification expired. Verify again.'); return; }
        until = Date.parse(proof.expiresAt);
        request = this.api.image('signature', proof.grant);
        proof.grant = '';
      } else request = this.api.image('logo');
      const blob = await request;
      if (!this.current(id)) return;
      if (Date.now() >= until || !['image/png', 'image/jpeg'].includes(blob.type)) throw new Error();
      this.image.set(URL.createObjectURL(blob));
      if (Number.isFinite(until)) this.expiry = setTimeout(() => this.clear(), until - Date.now());
    } catch {
      if (this.current(id)) this.error.set('Image unavailable. Check access and try again.');
    } finally {
      if (this.current(id)) this.loading.set(false);
    }
  }
}

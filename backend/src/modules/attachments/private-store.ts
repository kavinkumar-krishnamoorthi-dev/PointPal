import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { access, lstat, open, realpath, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { pointpalConfig } from '../../config/provider';
import { mediaLimits } from '../../database/business-settings';
import type { Purpose } from './upload';
import { unavailable, windowsCheck } from './decoder';

export type Reference = {
  objectKey:string; purpose:Purpose; checksum:string; sizeBytes:number;
};
export const sha256 = (bytes:Buffer) => createHash('sha256').update(bytes).digest('hex');
export const newObjectKey = (tenant:string, purpose:Purpose) =>
  tenant + '_' + purpose + '_' + randomBytes(32).toString('hex');

// Originals and canonical staging are bounded in memory. Only verified canonical
// candidates reach this port. A failed put must never replace an earlier version.
export abstract class PrivateStore {
  abstract ready():Promise<void>;
  abstract put(tenant:string, ref:Reference, bytes:Buffer):Promise<void>;
  abstract read(tenant:string, ref:Reference):Promise<Buffer>;
}

const acl = String.raw`
$ErrorActionPreference='Stop'
$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
foreach ($path in @($env:POINTPAL_PRIVATE,$env:POINTPAL_OBJECT)) {
  if (!$path) {continue}
  $entry=Get-Item -LiteralPath $path -Force
  $part=$entry
  while ($part) {
    if ($part.Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'link'}
    if ($part -is [IO.DirectoryInfo]) {$part=$part.Parent} else {$part=$part.Directory}
  }
  $a=Get-Acl -LiteralPath $path
  if ($entry.PSIsContainer -and !$a.AreAccessRulesProtected) {throw 'inheritance'}
  if ($a.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid) {throw 'owner'}
  foreach ($rule in $a.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
    if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -ne $sid) {throw 'access'}
    if ($rule.AccessControlType -eq 'Allow' -and (!$entry.PSIsContainer -or ($rule.InheritanceFlags -band 1)) -and
        ($rule.FileSystemRights -band [Security.AccessControl.FileSystemRights]::ExecuteFile)) {throw 'execute'}
  }
}
`;

function inside(base:string, path:string) {
  const rel = relative(base,path);
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..'+sep));
}

@Injectable()
export class LocalPrivateStore extends PrivateStore implements OnModuleInit {
  private identity?:bigint;
  private readonly root?:string;
  constructor(@Inject(pointpalConfig.KEY) config:ConfigType<typeof pointpalConfig>) {
    super();
    this.root = config.mediaRoot;
  }

  async onModuleInit() {
    // Unconfigured or unsafe storage disables media only. Never create a fallback directory.
    try { this.identity = (await this.directory()).ino; }
    catch { this.identity = undefined; }
  }

  private async directory(file?:string) {
    const root = this.root;
    if (!root || !isAbsolute(root) || root !== resolve(root) || root === parse(root).root ||
        root.startsWith('\\\\') || inside(resolve(__dirname,'../../../..'),root) ||
        inside(tmpdir(),root) || inside(root,process.cwd()) || await realpath(root) !== root) throw unavailable();
    const base = await lstat(root,{bigint:true});
    if (!base.isDirectory() || !base.ino || (this.identity && base.ino !== this.identity)) throw unavailable();
    for (let path=root; path !== parse(path).root; path=dirname(path)) {
      const item = await lstat(path,{bigint:true});
      if (!item.isDirectory() || item.isSymbolicLink() || item.dev !== base.dev) throw unavailable();
      if (process.platform === 'linux' && (item.mode & 0o022n || (item.uid !== 0n && Number(item.uid) !== process.getuid!()))) {
        throw unavailable();
      }
    }
    if (process.platform === 'win32') {
      await windowsCheck(acl,{ POINTPAL_PRIVATE:root, POINTPAL_OBJECT:file ?? '' });
    } else if (process.platform !== 'linux' || Number(base.uid) !== process.getuid!() || base.mode & 0o077n) {
      throw unavailable();
    }
    await access(root,constants.R_OK|constants.W_OK);
    return base;
  }

  async ready() {
    try {
      if (!this.identity) throw unavailable();
      await this.directory();
      const disk = await statfs(this.root!);
      if (disk.bavail * disk.bsize < 64 * 1024 * 1024 + mediaLimits.logo.sizeBytes) throw unavailable();
    } catch { throw unavailable(); }
  }

  private path(tenant:string, ref:Reference) {
    if (!this.identity || !/^[a-f0-9]{24}$/.test(tenant) || !Object.hasOwn(mediaLimits,ref.purpose) ||
        ref.sizeBytes < 1 || ref.sizeBytes > mediaLimits[ref.purpose].sizeBytes ||
        !ref.objectKey.startsWith(tenant+'_'+ref.purpose+'_') ||
        !/^[a-f0-9]{24}_(logo|signature)_[a-f0-9]{64}$/.test(ref.objectKey)) throw unavailable();
    return join(this.root!,ref.objectKey);
  }

  async put(tenant:string, ref:Reference, bytes:Buffer) {
    try {
      const file = this.path(tenant,ref);
      if (bytes.length !== ref.sizeBytes || sha256(bytes) !== ref.checksum) throw unavailable();
      await this.ready();
      const handle = await open(file,'wx',0o600);
      try {
        await this.verify(file,handle);
        await handle.writeFile(bytes);
        await handle.sync();
      } finally { await handle.close(); }
      await this.read(tenant,ref);
    } catch { throw unavailable(); }
  }

  private async verify(file:string, handle:Awaited<ReturnType<typeof open>>) {
    const root = await this.directory(file);
    const entry = await lstat(file,{bigint:true});
    const stat = await handle.stat({bigint:true});
    if (!entry.isFile() || !stat.isFile() || stat.nlink !== 1n || !stat.ino || entry.ino !== stat.ino ||
        stat.dev !== root.dev || entry.dev !== stat.dev || await realpath(file) !== file ||
        (process.platform === 'linux' && (stat.uid !== root.uid || stat.mode & 0o177n))) throw unavailable();
    return Number(stat.size);
  }

  async read(tenant:string, ref:Reference) {
    try {
      const file = this.path(tenant,ref);
      if (!(await lstat(file)).isFile()) throw unavailable();
      const handle = await open(file,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
      try {
        if (await this.verify(file,handle) !== ref.sizeBytes) throw unavailable();
        const data = Buffer.alloc(ref.sizeBytes+1);
        const {bytesRead} = await handle.read(data,0,data.length,0);
        const bytes = data.subarray(0,bytesRead);
        if (bytesRead !== ref.sizeBytes || sha256(bytes) !== ref.checksum) throw unavailable();
        return bytes;
      } finally { await handle.close(); }
    } catch { throw unavailable(); }
  }
}

import { Injectable, PayloadTooLargeException, UnprocessableEntityException } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { execFile, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { SettingsError } from '../../common/http';
import { mediaLimits } from '../../database/business-settings';
import type { Purpose, Raster } from './upload';

export const unavailable = () => new SettingsError('STORAGE_UNAVAILABLE');
export type Processed = Raster & { width:number; height:number };
const run = promisify(execFile);

// A V8 heap cap alone would leave native libvips allocations unbounded.
// Assign only our waiting x64 child. No image bytes cross stdin before success.
const job = String.raw`
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class DecoderJob {
  [DllImport("kernel32.dll")] public static extern IntPtr CreateJobObject(IntPtr a, string n);
  [DllImport("kernel32.dll")] public static extern bool SetInformationJobObject(IntPtr h, int c, byte[] p, int l);
  [DllImport("kernel32.dll")] public static extern bool AssignProcessToJobObject(IntPtr h, IntPtr p);
}
'@
$child = [Diagnostics.Process]::GetProcessById([int]$env:POINTPAL_CHILD)
$handle = [DecoderJob]::CreateJobObject([IntPtr]::Zero,$null)
if ($handle -eq [IntPtr]::Zero -or [IntPtr]::Size -ne 8) { throw 'job' }
# x64 JOBOBJECT_EXTENDED_LIMIT_INFORMATION, process memory flag and 128 MiB.
$info = New-Object byte[] 144
[BitConverter]::GetBytes([int]256).CopyTo($info,16)
[BitConverter]::GetBytes([long]134217728).CopyTo($info,112)
if (![DecoderJob]::SetInformationJobObject($handle,9,$info,144)) { throw 'limit' }
if (![DecoderJob]::AssignProcessToJobObject($handle,$child.Handle)) { throw 'assign' }
`;

export async function windowsCheck(script:string, vars:Record<string,string>) {
  const { SystemRoot, TEMP, TMP } = process.env;
  if (!SystemRoot) throw unavailable();
  const shell = join(SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  await run(shell,['-NoProfile','-NonInteractive','-Command',script],{
    windowsHide:true, timeout:4500, maxBuffer:4096,
    env:{ SystemRoot,TEMP,TMP, PATH:join(SystemRoot,'System32'),...vars },
  });
}

@Injectable()
export class Decoder {
  // The exclusive loopback lease coordinates local backend processes too.
  async decode(kind:Purpose, raw:Raster):Promise<Processed> {
    const lease = createServer(socket => socket.destroy());
    await new Promise<void>((resolve,reject) => {
      lease.once('error',() => reject(new ThrottlerException()));
      lease.listen({ host:'127.0.0.1', port:46721, exclusive:true },resolve);
    });
    try { return await this.isolate(kind,raw); }
    finally { lease.close(); }
  }

  private async isolate(kind:Purpose, raw:Raster):Promise<Processed> {
    const {sizeBytes,width,height} = mediaLimits[kind];
    if (raw.bytes.length > sizeBytes) throw new PayloadTooLargeException();
    const args = ['--max-old-space-size=48',join(__dirname,'codec-worker.js'),
      raw.mime.slice(6),String(width),String(height),String(sizeBytes)];
    const windows = process.platform === 'win32' && process.arch === 'x64';
    if (!windows && process.platform !== 'linux') throw unavailable();
    const { SystemRoot, XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS } = process.env;
    const child = spawn(windows ? process.execPath : '/usr/bin/systemd-run',windows ? args :
      ['--user','--pipe','--wait','--quiet','-p','MemoryMax=128M','-p','MemorySwapMax=0',
       '-p','RuntimeMaxSec=5','-p','NoNewPrivileges=yes',process.execPath,...args],{
      stdio:['pipe','pipe','ignore'],windowsHide:true,
      env:{ SystemRoot,XDG_RUNTIME_DIR,DBUS_SESSION_BUS_ADDRESS,VIPS_CONCURRENCY:'1',UV_THREADPOOL_SIZE:'1' },
    });
    const pieces:Buffer[] = [];
    let length = 0, failed = false;
    const stop = () => { failed = true; child.kill('SIGKILL'); };
    const timer = setTimeout(stop,5000);
    child.stdin.on('error',() => { failed = true; });
    child.on('error',() => { failed = true; });
    child.stdout.on('data',(part:Buffer) => {
      length += part.length;
      if (length > sizeBytes+4) stop();
      else pieces.push(part);
    });
    const exit = new Promise<number|null>(resolve => child.once('close',resolve));
    try {
      if (windows && child.pid) {
        try { await windowsCheck(job,{ POINTPAL_CHILD:String(child.pid) }); }
        catch { stop(); }
      }
      if (!failed) child.stdin.end(raw.bytes);
      const code = await exit;
      if (failed) throw unavailable();
      if (code === 2) throw new UnprocessableEntityException();
      if (code === 3) throw new PayloadTooLargeException();
      if (code !== 0 || length <= 4) throw unavailable();
      const data = Buffer.concat(pieces);
      const w = data.readUInt16BE(), h = data.readUInt16BE(2);
      if (!w || w > width || !h || h > height) throw unavailable();
      return { mime:raw.mime, bytes:data.subarray(4), width:w, height:h };
    } finally { clearTimeout(timer); }
  }
}

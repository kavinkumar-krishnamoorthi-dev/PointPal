import { BadRequestException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import type { Request } from 'express';
import { mediaLimits } from '../../database/business-settings';

export type Purpose = keyof typeof mediaLimits;
export type Raster = { bytes: Buffer; mime: 'image/png' | 'image/jpeg' };
const overhead = 16 * 1024;
function requirePart(ok: unknown): asserts ok {
  if (!ok) throw new BadRequestException();
}

// Deliberately accept only the single binary form-data part in SettingsImage.
// Preserve the raw filename for rejection before any basename normalization.
export async function readImage(req: Request, kind: Purpose): Promise<Raster> {
  const max = mediaLimits[kind].sizeBytes;
  const type = req.headers['content-type'] ?? '';
  const match = /^multipart\/form-data;\s*boundary=(?:"([a-z0-9'()+_,./:=?-]{1,70})"|([a-z0-9'+_.-]{1,70}))$/i.exec(type);
  if (!match || req.headers['content-encoding']) throw new UnsupportedMediaTypeException();
  const boundary = '--' + (match[1] ?? match[2]);
  if (Number(req.headers['content-length']) > max + overhead) throw new PayloadTooLargeException();
  const buffer = Buffer.allocUnsafe(max + overhead);
  let n = 0;
  const timer = setTimeout(() => req.destroy(),15000);
  try {
    for await (const chunk of req.iterator({ destroyOnReturn:false })) {
      if (n + chunk.length > buffer.length) throw new PayloadTooLargeException();
      n += chunk.copy(buffer,n);
    }
  } finally {
    clearTimeout(timer);
  }
  const data = buffer.subarray(0,n);
  const split = data.indexOf('\r\n\r\n');
  requirePart(split > 0 && split < overhead);
  const [start,...headers] = data.toString('latin1',0,split).split('\r\n');
  requirePart(start === boundary && headers.length === 2);
  const disposition = headers.find(h => /^content-disposition:/i.test(h)) ?? '';
  const part = /^content-disposition:\s*form-data;\s*name="([^"]+)";\s*filename="([^"]+)"$/i.exec(disposition);
  requirePart(part && part[1] === 'file');
  const filename = part[2];
  requirePart(filename && !/[\x00-\x1f\x7f/\\:%]/.test(filename));
  const suffix = /^[^.]{1,240}\.(png|jpe?g)$/i.exec(filename)?.[1].toLowerCase();
  const mime = headers.find(h => /^content-type:/i.test(h))?.slice(13).trim().toLowerCase();
  const offset = split + 4;
  const end = data.indexOf('\r\n' + boundary,offset);
  requirePart(end > offset && data.length - end <= boundary.length + 6);
  const tail = data.toString('latin1',end);
  requirePart(tail === '\r\n'+boundary+'--\r\n' || tail === '\r\n'+boundary+'--');
  const bytes = data.subarray(offset,end);
  if (bytes.length > max || n - bytes.length > overhead) throw new PayloadTooLargeException();
  const png = bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (png && suffix === 'png' && mime === 'image/png') return { bytes,mime };
  if (jpeg && (suffix === 'jpeg' || suffix === 'jpg') && mime === 'image/jpeg') return { bytes,mime };
  throw new UnsupportedMediaTypeException();
}

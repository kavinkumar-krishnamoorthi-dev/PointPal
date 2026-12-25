import { BadRequestException } from '@nestjs/common';
import { createCipheriv,createDecipheriv,createHmac,createHash,randomBytes,timingSafeEqual } from 'node:crypto';
import { valid } from './record-input';

export function canonical(value:unknown) {
  return JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
}
export function digest(key:Buffer,value:unknown) {
  return createHmac('sha256',key).update(canonical(value)).digest('hex');
}
export function same(a:string,b:string) {
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length && timingSafeEqual(x,y);
}
export function confirmation(key:Buffer,binding:unknown,expires:number) {
  const time=Buffer.alloc(8);
  time.writeDoubleBE(expires);
  return Buffer.concat([time,Buffer.from(digest(key,['review.v1',expires,binding]),'hex')]).toString('base64url');
}
export function confirmed(key:Buffer,binding:unknown,proof:string) {
  const bytes=Buffer.from(proof,'base64url');
  if(bytes.length!==40) return false;
  const expires=bytes.readDoubleBE();
  return Number.isSafeInteger(expires) && expires>Date.now() && same(confirmation(key,binding,expires),proof);
}

function associatedData(purpose:string,key:Buffer,scope:unknown) {
  const kid=createHash('sha256').update(key).digest('hex');
  const query=createHash('sha256').update(canonical(scope)).digest('hex');
  return Buffer.from(canonical([purpose,kid,query]));
}
export function encodeCursor(purpose:string,key:Buffer,scope:unknown,anchor:string[]) {
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(associatedData(purpose,key,scope));
  const payload=JSON.stringify([Date.now()+900000,anchor]);
  return Buffer.concat([iv,cipher.update(payload),cipher.final(),cipher.getAuthTag()]).toString('base64url');
}
export function decodeCursor(purpose:string,key:Buffer,scope:unknown,token:unknown):string[]|undefined {
  if(token===undefined) return;
  try {
    valid(typeof token==='string' && token.length<=2048 && /^[A-Za-z0-9_-]+$/.test(token));
    const bytes=Buffer.from(token,'base64url');
    valid(bytes.toString('base64url')===token && bytes.length>28);
    const decoder=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    decoder.setAAD(associatedData(purpose,key,scope));
    decoder.setAuthTag(bytes.subarray(-16));
    const [expiry,anchor]=JSON.parse(Buffer.concat([decoder.update(bytes.subarray(12,-16)),decoder.final()]).toString());
    valid(expiry>Date.now() && Array.isArray(anchor) && anchor.every(s=>typeof s==='string'));
    return anchor;
  } catch { throw new BadRequestException(); }
}

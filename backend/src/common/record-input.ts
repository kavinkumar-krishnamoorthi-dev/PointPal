import { BadRequestException, ForbiddenException, UnsupportedMediaTypeException } from '@nestjs/common';
import { ContextRequest, DtoValidationError } from './http';

// Shared by tenant-wide master records. Keep these rules free of module knowledge.
export function valid(ok:unknown):asserts ok {
  if (!ok) throw new BadRequestException();
}
export function check(ok:unknown, field:string, status=400):asserts ok {
  if (!ok) throw new DtoValidationError([{field,message:'Invalid or missing value'}],status);
}
export function closed(raw:unknown, keys:readonly string[]):asserts raw is Record<string,unknown> {
  valid(raw && typeof raw==='object' && [Object.prototype,null].includes(Object.getPrototypeOf(raw))
    && Object.keys(raw).every(k=>keys.includes(k)));
}
export function oid(id:unknown) {
  valid(typeof id==='string' && /^[a-f0-9]{24}$/i.test(id));
  return id.toLowerCase();
}
export function text(value:unknown,max:number,field:string) {
  check(typeof value==='string' && !/[\p{Cc}\p{Cs}]/u.test(value),field);
  const result=value.normalize('NFC').trim();
  check(result && Array.from(result).length<=max,field);
  return result;
}
export const nameKey=(s:string)=>s.replace(/\s+/gu,' ').toLowerCase().normalize('NFC');

export function pageSize(value:unknown,query:boolean) {
  if(value===undefined) return 25;
  if(query) valid(typeof value==='string' && /^[1-9]\d{0,2}$/.test(value));
  else valid(typeof value==='number');
  const n=Number(value);
  valid(Number.isInteger(n)&&n>=1&&n<=100);
  return n;
}
export function prefixEnd(prefix:string) {
  const chars=Array.from(prefix);
  while(chars.length) {
    const cp=chars.pop()!.codePointAt(0)!;
    if(cp<0x10ffff) return chars.join('')+String.fromCodePoint(cp===0xd7ff?0xe000:cp+1);
  }
  return undefined;
}

// Reject foreign origins, client scope, undeclared queries and bodies on reads.
export function ingress(r:ContextRequest,trustedOrigin:string,query:boolean) {
  if(r.headers.origin!==undefined && r.headers.origin!==trustedOrigin) throw new ForbiddenException();
  valid(!Object.keys(r.headers).some(k=>/^(?:x-)?(?:pointpal-)?(?:tenant|outlet|actor|user|membership|role)(?:-?id)?$/i.test(k)));
  if(!query) valid(!Object.keys(r.query).length);
  if(r.method==='POST'||r.method==='PATCH') {
    if(!r.is('application/json')) throw new UnsupportedMediaTypeException();
  } else valid(!r.headers['transfer-encoding'] && !Number(r.headers['content-length']) &&
    (r.body===undefined || (r.body && !Object.keys(r.body).length)));
}

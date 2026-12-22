import { UnprocessableEntityException } from '@nestjs/common';

function requireText(condition:unknown):asserts condition {
  if (!condition) throw new UnprocessableEntityException();
}

export function plainText(raw:unknown, length:number, lines:number, publicField:boolean) {
  requireText(typeof raw === 'string');
  const normalized = raw.normalize('NFC').replace(/\r\n?/g,'\n');
  requireText(!/[\p{Cc}\p{Cs}]/u.test(normalized.replaceAll('\n','')));
  const value = normalized.trim();
  requireText(value && Array.from(value).length <= length && value.split('\n').length <= lines);
  requireText(!/[<>]|\{\{|\}\}|\$\{|(?:javascript|vbscript|data)\s*:|https?:\/\//i.test(value));
  if (publicField) {
    requireText(!/(?:\b(?:ifsc|upi|bank account|paymentDetails)\s*[:=]|[\w.-]+@[\w.-]+|\b[A-Z]{4}0[A-Z0-9]{6}\b|(?:\d[ -]?){6})/i.test(value));
  }
  return value;
}

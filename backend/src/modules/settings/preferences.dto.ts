import { BadRequestException } from '@nestjs/common';
import { plainText } from '../../common/invoice-text';
import { events } from '../../database/business-settings';
import { businessRule, closed, text, valid } from './settings.validation';

type InvoiceFields = {
  template?:'standard-a4'|'thermal-80'; showLogo?:boolean; showContact?:boolean;
  showSignature?:boolean; amountInWords?:boolean; terms?:string|null; footer?:string|null;
};
export type InvoiceChange = { section:'invoice'; version:number; changes:InvoiceFields };
export type Bank = { holder:string; bankName:string; branch?:string; accountNumber:string; ifsc:string };
export type PaymentValues = { bank:Bank; upi:string; instructions:string };
export type Group = keyof PaymentValues;
export type PaymentEdit =
  | { action:'replaceBank'; bank:Bank } | { action:'replaceUpi'; upiId:string }
  | { action:'replaceInstructions'; instructions:string }
  | { action:'removeBank'|'removeUpi'|'removeInstructions' }
  | { action:'visibility'; showBank:boolean; showUpi:boolean };
export type PaymentChange = { section:'payment'; version:number; changes:PaymentEdit };

export function invoiceFields(raw:unknown):InvoiceFields {
  closed(raw,events['settings.invoice.update']);
  businessRule(Object.keys(raw).length);
  const fields:InvoiceFields = {};
  if (Object.hasOwn(raw,'template')) {
    valid(typeof raw.template === 'string');
    businessRule(raw.template === 'standard-a4' || raw.template === 'thermal-80');
    fields.template = raw.template;
  }
  for (const key of ['showLogo','showContact','showSignature','amountInWords'] as const) {
    if (!Object.hasOwn(raw,key)) continue;
    const flag = raw[key];
    valid(typeof flag === 'boolean');
    fields[key] = flag;
  }
  for (const key of ['terms','footer'] as const) {
    if (!Object.hasOwn(raw,key)) continue;
    valid(raw[key] === null || typeof raw[key] === 'string');
    const isTerms = key === 'terms';
    fields[key] = raw[key] === null ? null : plainText(raw[key],isTerms ? 1500 : 240,isTerms ? 20 : 3,true);
  }
  return fields;
}

function bank(raw:unknown):Bank {
  closed(raw,['holder','bankName','branch','accountNumber','ifsc']);
  valid(typeof raw.holder === 'string' && typeof raw.bankName === 'string' &&
    (!Object.hasOwn(raw,'branch') || typeof raw.branch === 'string'));
  const accountNumber = text(raw.accountNumber,34,6);
  const ifsc = text(raw.ifsc,11,11);
  valid(/^[0-9]{6,34}$/.test(accountNumber) && /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc));
  return { holder:plainText(raw.holder,120,1,false), bankName:plainText(raw.bankName,120,1,false),
    ...(Object.hasOwn(raw,'branch') ? {branch:plainText(raw.branch,120,1,false)} : {}), accountNumber,ifsc };
}

function upi(raw:unknown) {
  const value = text(raw,128);
  valid(/^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+$/.test(value)
    && value.split('@').every(part=>/[a-z0-9]/i.test(part)));
  return value;
}

export function paymentFields(raw:unknown):PaymentEdit {
  closed(raw,['action','bank','upiId','instructions','showBank','showUpi']);
  businessRule(Object.keys(raw).length);
  const {action} = raw;
  switch (action) {
    case 'replaceBank':
      closed(raw,['action','bank']);
      return {action,bank:bank(raw.bank)};
    case 'replaceUpi':
      closed(raw,['action','upiId']);
      return {action,upiId:upi(raw.upiId)};
    case 'replaceInstructions':
      closed(raw,['action','instructions']);
      valid(typeof raw.instructions === 'string');
      return {action,instructions:plainText(raw.instructions,500,8,false)};
    case 'removeBank': case 'removeUpi': case 'removeInstructions':
      closed(raw,['action']);
      return {action};
    case 'visibility':
      closed(raw,['action','showBank','showUpi']);
      valid(typeof raw.showBank === 'boolean' && typeof raw.showUpi === 'boolean');
      return {action,showBank:raw.showBank,showUpi:raw.showUpi};
    default: throw new BadRequestException();
  }
}

export function validateGroup(group:Group, raw:unknown) {
  if (group === 'bank') return bank(raw);
  if (group === 'upi') return upi(raw);
  return plainText(raw,500,8,false);
}

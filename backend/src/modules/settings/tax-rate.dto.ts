import { day, percent, treatments } from '../../database/business-settings';
import { businessRule, closed, text, valid, version } from './settings.dto';

type RateFields = {
  version: number; treatment: 'taxable' | 'exempt' | 'nil' | 'nonGST';
  rate: string; effectiveFrom: string; sourceRef: string;
};
export type CreateRate = RateFields & (
  { section: 'newRate'; categoryName: string } |
  { section: 'successor'; categoryId: string; rateVersion: number }
);
export type RetireRate = {
  section: 'retire'; id: string; version: number; rateVersion: number; effectiveTo: string;
};
export type RateFilter = {
  limit: number; cursor?: string; asOf?: string; categoryId?: string; status?: 'scheduled' | 'active' | 'inactive';
};

export function percentage(input: unknown) {
  valid(typeof input === 'string' && percent.test(input));
  return input.includes('.') ? input.replace(/0+$/, '').replace(/\.$/, '') : input;
}

function id(value: unknown) {
  valid(typeof value === 'string' && /^[a-fA-F0-9]{24}$/.test(value));
  return value.toLowerCase();
}

function date(value: unknown) {
  valid(typeof value === 'string' && day.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0,10) === value);
  return value;
}

export function parseRate(input: unknown): CreateRate {
  const common = ['version','treatment','rate','effectiveFrom','sourceRef'];
  closed(input, [...common,'categoryName','categoryId','rateVersion']);
  const treatment = input.treatment;
  valid(typeof treatment === 'string' && treatments.includes(treatment));
  const rate = percentage(input.rate);
  businessRule((treatment === 'taxable') === (rate !== '0'));
  const values: RateFields = {
    version:version(input.version), treatment:treatment as RateFields['treatment'], rate,
    effectiveFrom:date(input.effectiveFrom), sourceRef:text(input.sourceRef,120),
  };
  if (Object.hasOwn(input,'categoryName')) {
    valid(!Object.hasOwn(input,'categoryId') && !Object.hasOwn(input,'rateVersion'));
    return { ...values, section:'newRate', categoryName:text(input.categoryName,100) };
  }
  return { ...values, section:'successor', categoryId:id(input.categoryId), rateVersion:version(input.rateVersion) };
}

export function parseRetirement(target: unknown, input: unknown): RetireRate {
  closed(input, ['version','rateVersion','effectiveTo']);
  return { section:'retire', id:id(target), version:version(input.version),
    rateVersion:version(input.rateVersion), effectiveTo:date(input.effectiveTo) };
}

export function parseRateFilter(input: unknown): RateFilter {
  closed(input, ['limit','cursor','categoryId','asOf','status']);
  const { limit = '25', cursor, status, categoryId, asOf } = input;
  valid(typeof limit === 'string' && /^(?:[1-9][0-9]?|100)$/.test(limit));
  valid(cursor === undefined || (typeof cursor === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(cursor)));
  valid(status === undefined || status === 'scheduled' || status === 'active' || status === 'inactive');
  return { limit:Number(limit), status, cursor, asOf:asOf === undefined ? undefined : date(asOf),
    categoryId:categoryId === undefined ? undefined : id(categoryId) };
}

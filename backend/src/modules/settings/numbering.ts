import { businessRule, closed, valid, version } from './settings.dto';

export type Format = { separator: '' | '-' | '/'; year: 'none' | 'YYZZ'; padding: number };
export type Series = Format & { prefix: string };
export type Numbering = { section: 'numbering'; version: number; invoice: Series; credit: Series };

export function maximumLength({ prefix, separator, year, padding }: Series) {
  return prefix.length + padding + separator.length + (year === 'YYZZ' ? 4 + separator.length : 0);
}

function series(input: unknown): Series {
  closed(input, ['prefix','separator','year','padding']);
  const { prefix, separator, year, padding } = input;
  // Reject non-ASCII letters before case conversion can expand them into an allowed prefix.
  valid(typeof prefix === 'string' && !/\p{Cc}/u.test(prefix) && /^[A-Za-z]{1,6}$/.test(prefix.trim()));
  valid(separator === '' || separator === '-' || separator === '/');
  valid(year === 'none' || year === 'YYZZ');
  valid(typeof padding === 'number' && Number.isInteger(padding) && padding >= 1 && padding <= 10);
  const format = { prefix:prefix.trim().toUpperCase(), separator, year, padding } satisfies Series;
  businessRule(format.prefix !== 'PR' && maximumLength(format) <= 16);
  return format;
}

export function parseNumbering(input: unknown): Numbering {
  closed(input, ['version','invoice','credit']);
  const expected = version(input.version);
  const invoice = series(input.invoice);
  const credit = series(input.credit);
  businessRule(invoice.prefix !== credit.prefix);
  return { section:'numbering', version:expected, invoice, credit };
}

const india = new Intl.DateTimeFormat('en-GB', {
  timeZone:'Asia/Kolkata', year:'numeric', month:'2-digit',
});

function compactYear(instant: Date) {
  const parts = india.formatToParts(instant);
  const year = Number(parts.find(p => p.type === 'year')!.value);
  const month = Number(parts.find(p => p.type === 'month')!.value);
  const start = month < 4 ? year - 1 : year;
  const pair = (year: number) => String(year % 100).padStart(2,'0');
  return pair(start) + pair(start+1);
}

// Pure sample only. The caller supplies a synthetic ordinal, never a database counter.
export function sampleNumber(input: Series, instant: Date, ordinal: number) {
  const format = series(input);
  const capacity = 10 ** format.padding - 1;
  businessRule(Number.isSafeInteger(ordinal) && ordinal > 0 && ordinal <= capacity);
  const parts = [format.prefix];
  if (format.year === 'YYZZ') parts.push(compactYear(instant));
  parts.push(String(ordinal).padStart(format.padding,'0'));
  return { sample:parts.join(format.separator), capacity, maximumLength:maximumLength(format) };
}

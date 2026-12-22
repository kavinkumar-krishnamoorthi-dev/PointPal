import { BadRequestException, UnprocessableEntityException } from '@nestjs/common';

export function valid(condition: unknown): asserts condition {
  if (!condition) throw new BadRequestException();
}

export function closed(input: unknown, keys: string[]): asserts input is Record<string, unknown> {
  valid(input && typeof input === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(input)));
  valid(Object.keys(input).every(k => keys.includes(k)));
}

export function text(value: unknown, max: number, min = 1) {
  valid(typeof value === 'string' && !/\p{Cc}/u.test(value));
  const t = value.normalize('NFC').trim();
  valid(Array.from(t).length >= min && Array.from(t).length <= max);
  return t;
}

export function businessRule(condition: unknown): asserts condition {
  if (!condition) throw new UnprocessableEntityException();
}

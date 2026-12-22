import { ConflictException, Injectable } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { Address, ProfileChange } from './settings.dto';
import { Scope } from './settings.repository';

export function safeAddress({ line1, line2, city, country, stateCode, postalCode }: Address): Address {
  return { line1, ...(line2 !== undefined ? { line2 } : {}), city, country, stateCode, postalCode };
}

export function changesTo(current: { address: Address }, changes: Record<string, unknown>) {
  const address = changes.address as Address | undefined;
  if (address && address.stateCode !== current.address.stateCode) throw new ConflictException();
  return Object.fromEntries(Object.entries(changes).filter(([field,value]) => {
    const prior = field === 'address' ? safeAddress(current.address) : Reflect.get(current,field);
    return !isDeepStrictEqual(prior, value === null ? undefined : value);
  }));
}

@Injectable()
export class ProfileService {
  changes({seller}: Scope, command: ProfileChange) {
    return changesTo(seller, command.changes);
  }
}

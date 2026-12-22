import { Injectable } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { OutletChange } from './settings.dto';
import { Scope } from './settings.repository';
import { changesTo, safeAddress } from './profile.service';

@Injectable()
export class OutletService {
  changes({outlet,seller}: Scope, command: OutletChange) {
    // The wire contract sends a complete confirmed address. V and O guard both snapshots.
    const changes = { ...command.changes };
    const business = safeAddress(seller.address);
    if (isDeepStrictEqual(changes.address, business)) changes.address = business;
    return changesTo(outlet, changes);
  }
}

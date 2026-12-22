import { ConflictException, Injectable } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { SettingsAuditService } from './audit.service';
import { seriesLocks } from './fiscal-use';
import type { Numbering } from './numbering';
import { Scope, SettingsRepository } from './settings.repository';

@Injectable()
export class NumberingService {
  constructor(private readonly repo: SettingsRepository, private readonly audit: SettingsAuditService) {}

  async apply(scope: Scope, command: Numbering) {
    const locked = await seriesLocks(scope);
    const delta: Record<string, unknown> = {};
    const fields: string[] = [];
    for (const kind of ['invoice','credit'] as const) {
      const { prefix, ...format } = command[kind];
      const seriesField = `${kind}Series` as const;
      const formatField = `${kind}Format` as const;
      if (scope.seller[seriesField] === prefix && isDeepStrictEqual(scope.seller[formatField],format)) continue;
      // A legacy prefix alone cannot establish which format was used.
      if (locked[kind]) throw new ConflictException();
      delta[seriesField] = prefix;
      delta[formatField] = format;
      fields.push(seriesField);
    }
    const changed = fields.length > 0;
    if (changed) {
      await this.repo.revise(scope,'settings',delta,'numbering');
      await this.audit.append(scope,'settings.numbering.update',fields);
    }
    return { version:scope.seller.version + Number(changed), changed };
  }
}

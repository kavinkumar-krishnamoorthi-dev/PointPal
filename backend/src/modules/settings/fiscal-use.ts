import { ConflictException } from '@nestjs/common';
import type { Scope, Seller } from './settings.repository';

export type FiscalScope = Pick<Scope, 'db' | 'tenantId' | 'session'> & {
  seller: Pick<Seller, '_id' | 'version' | 'registrationRevision' | 'fiscalFence' | 'firstFiscalUseAt'>;
};

function tenantExists({ db, tenantId, session }: FiscalScope) {
  return async (name: string, filter = {}) =>
    !!await db.collection(name).findOne({ tenantId, ...filter }, { session, projection:{ _id:1 } });
}

// Never restrict these checks to the current prefix, registration, year or outlet.
// Both the projection and the protected command use this same snapshot predicate.
export async function seriesLocks(scope: FiscalScope) {
  const exists = tenantExists(scope);
  // Only a numeric zero is unconsumed. An unknown consumed kind locks both.
  const consumed = { $ne:['$lastNumber',0] };
  const unknown = await exists('counters',{ $expr:{ $and:[
    consumed, { $not:[{ $in:['$documentType',['invoice','creditNote']] }] },
  ] } });
  const used = (documentType: string) => exists('counters',{ documentType, $expr:consumed });
  const invoice = unknown || await used('invoice') || await exists('invoices');
  const credit = unknown || await used('creditNote') || await exists('creditNotes');
  return { invoice, credit };
}

export async function fiscalLocks(scope: FiscalScope) {
  const exists = tenantExists(scope);
  const { invoice, credit } = await seriesLocks(scope);
  let registration = invoice || credit || scope.seller.firstFiscalUseAt !== undefined ||
    await exists('products',{ taxCategoryId:{ $exists:true } });
  // Match all outlets and years. Drafts, reversals and uncertain history also block.
  for (const name of ['purchases','purchaseReturns','expenses','payments','supplierPayments',
    'stockMovements','stockAdjustments','documentBalances']) {
    if (registration) break;
    registration = await exists(name);
  }
  if (!registration) registration = await exists('stockBalances',{
    $or:[{ sequence:{ $ne:0 } }, { quantity:{ $ne:0 } }, { value:{ $ne:0 } }, { lastMovementDate:{ $exists:true } }],
  });
  return { invoice, credit, registration };
}

export function fiscalMatch({ seller }: FiscalScope) {
  return {
    fiscalFence:seller.fiscalFence ?? { $exists:false },
    registrationRevision:seller.registrationRevision ?? { $exists:false },
  };
}

// Future writers must validate the selected rate/series and freeze their snapshot
// in this same transaction. Draft/product touches serialize without marking use.
export async function reserveFiscalUse(scope: FiscalScope, expected: {
  version: number; registrationRevision: number; consume: boolean;
}) {
  const { db, tenantId, seller, session } = scope;
  if (!session.inTransaction() || expected.version !== seller.version ||
      expected.registrationRevision !== (seller.registrationRevision ?? 1) ||
      (seller.fiscalFence ?? 0) >= Number.MAX_SAFE_INTEGER) throw new ConflictException();
  const result = await db.collection('settings').updateOne({
    tenantId, _id:seller._id, version:expected.version, ...fiscalMatch(scope),
  }, { $inc:{ fiscalFence:1 }, ...(expected.consume && !seller.firstFiscalUseAt
    ? { $set:{ firstFiscalUseAt:new Date() } } : {}) }, { session });
  if (result.matchedCount !== 1) throw new ConflictException();
}

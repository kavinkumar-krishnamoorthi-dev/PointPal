import { Injectable } from '@nestjs/common';
import { businessRule, FinancialChange, FinancialPreferences } from './settings.dto';
import { Seller } from './settings.repository';

export function financialView(seller: Seller): FinancialPreferences {
  return {
    defaultPriceTier:seller.defaultPriceTier, dateFormat:seller.dateFormat ?? 'DD/MM/YYYY',
    indianGrouping:seller.indianGrouping ?? true,
    ...(seller.registrationType === 'regular' && seller.priceMode ? { priceMode:seller.priceMode } : {}),
  };
}

@Injectable()
export class FinancialService {
  changes(seller: Seller, { changes }: FinancialChange) {
    businessRule(changes.priceMode === undefined || seller.registrationType === 'regular');
    const prior = financialView(seller);
    return Object.fromEntries(Object.entries(changes).filter(([k,v]) => prior[k as keyof FinancialPreferences] !== v));
  }
}

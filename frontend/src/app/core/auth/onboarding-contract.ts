export const PIN = /^[1-9][0-9]{5}$/;
export const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PHONE = /^\+?[0-9][0-9 ().-]{5,23}$/;
export type Address = {
  line1: string; line2?: string; city: string; stateCode: string; postalCode: string; country: 'IN';
};
export type Registration = 'regular' | 'unregistered';
export type PriceTier = 'retail' | 'wholesale';
export const STANDARD_A4 = { templateId: 'standard-a4', version: '1', paper: 'A4' } as const;
export type Setup = {
  legalName?: string; phone?: string; address?: Partial<Address>; outletAddress?: Partial<Address>;
  registrationType?: Registration; gstin?: string; invoiceSeries?: string; creditSeries?: string;
  defaultPriceTier?: PriceTier; outletName: string; owner: { name: string; email: string };
  states: readonly { code: string; name: string }[];
};
export type SetupStatus = { onboardingStatus: 'complete' | 'incomplete'; version: number; setup?: Setup };
export type Completion = {
  version: number; legalName: string; phone?: string; address: Address; outletAddress: Address;
  stateCode: string; registrationType: Registration; gstin?: string; invoiceSeries: string; creditSeries: string;
  defaultPriceTier: PriceTier; template: typeof STANDARD_A4;
};

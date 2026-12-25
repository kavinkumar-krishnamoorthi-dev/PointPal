import { customerEvents } from './customer-schema';
import { createdFields, importEvents, productEvents } from './product-schema';
import { Schema, Types } from 'mongoose';

export const percent = /^(?:100(?:\.0{1,6})?|(?:0|[1-9][0-9]?)(?:\.[0-9]{1,6})?)$/;
export const digest = /^[a-f0-9]{64}$/;
export const purposes = ['registration', 'numbering', 'payment', 'signatureWrite', 'signatureRead'];
export const states = ['pending', 'ready', 'superseded', 'rejected', 'cleanupEligible'];
export const treatments = ['taxable', 'exempt', 'nil', 'nonGST'];
export const keyPattern = /^[A-Za-z0-9_-]{22,64}$/;
export const objectKeyPattern = /^[A-Za-z0-9_-]{32,128}$/;
export const day = /^\d{4}-\d{2}-\d{2}$/;
export const mediaLimits = {
  logo: { sizeBytes: 2097152, width: 2048, height: 2048 },
  signature: { sizeBytes: 1048576, width: 1600, height: 800 },
} as const;

// Each action admits field names, never field values or arbitrary user text.
export const events: Record<string, string[]> = {};
function allow(actions: string[], fields: string[]) {
  for (const action of actions) events['settings.' + action] = fields;
}
allow(['profile.update'], ['legalName','tradeName','constitution','website','address','phone','email']);
allow(['outlet.update'], ['name','address','phone','email']);
allow(['registration.change'], ['registrationType','gstin','stateCode','address']);
allow(['tax.update','tax.create','tax.supersede','tax.retire'], ['categoryId','treatment','rate','effectiveFrom','effectiveTo','sourceRef']);
allow(['financial.update'], ['defaultPriceTier','dateFormat','indianGrouping','priceMode']);
allow(['numbering.update'], ['invoiceSeries','creditSeries']);
allow(['invoice.update'], ['template','showLogo','showContact','showSignature','amountInWords','terms','footer']);
allow(['template.change'], ['template']);
for (const method of ['bank','upi','instructions']) {
  allow(['payment.' + method + '.replace','payment.' + method + '.remove'], [method]);
}
allow(['payment.visibility'], ['showBank','showUpi']);
for (const purpose of ['logo','signature']) {
  allow(['upload','replace','remove'].map(action => purpose + '.' + action), [purpose + 'Id']);
}

// These indexes belong to 006 only. Never feed them to the foundation bootstrap.
export const expansionIndexes = [
  { collection: 'taxRates', name: 'bs006_tax_timeline', key: { tenantId: 1, effectiveFrom: -1, _id: -1 } },
  { collection: 'auditLogs', name: 'bs006_activity', key: { tenantId: 1, domain: 1, occurredAt: -1, _id: -1 } },
] as const;
const nested = { _id: false, versionKey: false, strict: 'throw' } as const;
const integer = (min = 1, max = Number.MAX_SAFE_INTEGER) => ({ type: Number, min, max, validate: Number.isSafeInteger });
const requiredId = { type: Schema.Types.ObjectId, required: true };
const sized = (min: number, max = min) => ({
  type: Buffer, required: true, validate: (v: Buffer) => v.length >= min && v.length <= max,
});
const envelope = new Schema({
  schema: { type: Number, enum: [1], required: true },
  kid: { type: String, maxlength: 64, required: true },
  nonce: sized(12), ciphertext: sized(1, 4096), tag: sized(16),
}, { ...nested, suppressReservedKeysWarning: true });
const payment = new Schema({
  bank: envelope, upi: envelope, instructions: envelope,
  showBank: { type: Boolean, required: true }, showUpi: { type: Boolean, required: true },
}, nested);
const series = new Schema({
  separator: { type: String, enum: ['', '-', '/'], validate: (v: string) => v != null },
  year: { type: String, enum: ['none','YYZZ'], required: true },
  padding: { ...integer(1,10), required: true },
}, nested);
series.pre('validate', function () {
  if (this.separator == null) this.invalidate('separator', 'Missing separator');
});
const grant = new Schema({
  digest: { type: String, required: true, match: digest },
  purpose: { type: String, required: true, enum: purposes },
  settingsVersion: { ...integer(), required: true }, membershipId: requiredId, outletId: requiredId,
  issuedAt: { type: Date, required: true }, expiresAt: { type: Date, required: true },
}, nested);

export function extendBusinessSchemas(s: Record<string, Schema>) {
  const template = s.settings.path('template').schema!.clone();
  template.add({ showLogo: Boolean, showContact: Boolean, showSignature: Boolean,
    amountInWords: Boolean, footer: { type: String, maxlength: 240 } });
  template.path<Schema.Types.String>('paper').validate((value: string) => ['A4','thermal'].includes(value));
  template.path<Schema.Types.String>('templateId').validate((value: string) => ['standard-a4','thermal-80'].includes(value));
  template.path('paymentDetails').select(false);
  s.settings.path('paymentDetails').select(false);
  s.settings.path<Schema.Types.String>('currency').enum('INR');
  s.settings.path<Schema.Types.String>('timezone').enum('Asia/Kolkata');
  s.settings.add({
    template, constitution: { type: String, maxlength: 80 }, website: { type: String, maxlength: 2048, match: /^https:\/\// },
    signatureId: Schema.Types.ObjectId, registrationRevision: integer(), fiscalFence: integer(0), firstFiscalUseAt: Date,
    dateFormat: { type: String, enum: ['DD/MM/YYYY','YYYY-MM-DD'] }, indianGrouping: Boolean,
    priceMode: { type: String, enum: ['inclusive','exclusive'] },
    invoiceFormat: series, creditFormat: series, payment: { type: payment, select: false },
  });
  s.outlets.add({ phone: { type: String, match: /^\+?[0-9][0-9 ().-]{5,23}$/ }, email: { type: String, maxlength: 254 } });
  s.refreshSessions.add({ settingsGrant: { type: grant, select: false } });
  s.taxRates.add({ sourceRef: { type: String, required: true, maxlength: 120 } });
  s.taxRates.path('rate').validate((value: Types.Decimal128) => percent.test(value.toString()), 'Invalid percentage');
  s.taxRates.pre('validate', function () {
    const rate = this.get('rate') as Types.Decimal128 | undefined;
    if (rate && (this.get('treatment') === 'taxable') === /^0(?:\.0+)?$/.test(rate.toString())) {
      this.invalidate('rate', 'Percentage does not match treatment');
    }
    if (this.get('effectiveTo') && String(this.get('effectiveTo')) <= String(this.get('effectiveFrom'))) {
      this.invalidate('effectiveTo', 'Invalid rate interval');
    }
  });
  s.taxRates.path('effectiveFrom').validate(day);
  s.taxRates.path('effectiveTo').validate(day);
  s.taxRates.path('categoryName').validate((s: string) => Array.from(s).length <= 100);
  s.attachments.add({
    width: { ...integer(1,2048), required: true }, height: { ...integer(1,2048), required: true },
    codecVersion: { type: String, required: true, maxlength: 32, immutable: true },
    storage: { type: String, required: true, enum: ['local'], immutable: true },
    hold: Boolean, transitionedAt: { type: Date, required: true },
    status: { type: String, required: true, enum: states, default: 'pending' },
  });
  s.attachments.path<Schema.Types.String>('purpose').validate((value: string) => ['logo','signature'].includes(value));
  s.attachments.path<Schema.Types.String>('mime').validate((value: string) => ['image/png','image/jpeg'].includes(value));
  s.attachments.path('checksum').validate(digest);
  s.attachments.path('objectKey').validate(objectKeyPattern);
  s.attachments.path('sizeBytes').validate((n: number) => Number.isSafeInteger(n) && n > 0 && n <= 2097152);
  s.attachments.pre('validate', function () {
    const purpose = this.get('purpose');
    if (purpose !== 'logo' && purpose !== 'signature') return;
    for (const [field, maximum] of Object.entries(mediaLimits[purpose as keyof typeof mediaLimits])) {
      if ((this.get(field) as number) > maximum) this.invalidate(field, 'Asset exceeds purpose limit');
    }
  });
  for (const field of ['tenantId','uploadedBy','objectKey','purpose','mime','checksum','sizeBytes','width','height']) {
    s.attachments.path(field).immutable(true);
  }
  s.auditLogs.add({
    customerVersion:integer(), productVersion:integer(), importId: Schema.Types.ObjectId, domain: { type: String, enum: ['settings','customers','products'] }, outletId: Schema.Types.ObjectId,
    changedFields: { type: [String], default: undefined }, settingsVersion: integer(),
  });
  s.auditLogs.pre('validate', function () {
    const action = this.get('action') as string;
    if (this.get('domain')==='products' || action?.startsWith('product.') || this.get('targetType')==='product'
      || this.get('productVersion')!==undefined || this.get('importId')!==undefined) {
      const names=this.get('changedFields') as string[]|undefined;
      if (this.get('domain')!=='products'||this.get('targetType')!=='product'||!this.get('productVersion')||!this.get('actorId')
        || ['before','after','reason','settingsVersion','customerVersion','outletId'].some(k=>this.get(k)!==undefined)
        || !names?.length || new Set(names).size!==names.length || !Object.hasOwn(productEvents,action)
        || names.some(k=>!productEvents[action].includes(k))
        || (this.get('importId')!==undefined && !importEvents.includes(action))
        || (action==='product.create' && createdFields.some(k=>!names.includes(k)))) this.invalidate('action','Invalid product event');
      return;
    }
    if (this.get('domain')==='customers' || action?.startsWith('customer.') || this.get('targetType')==='customer' || this.get('customerVersion')!==undefined) {
      const names=this.get('changedFields') as string[]|undefined;
      if (this.get('domain')!=='customers'||this.get('targetType')!=='customer'||!this.get('customerVersion')||!this.get('actorId')
        || ['before','after','reason','settingsVersion','outletId'].some(k=>this.get(k)!==undefined)
        || !names?.length || new Set(names).size!==names.length || !Object.hasOwn(customerEvents,action)
        || names.some(k=>!customerEvents[action].includes(k))
        || (action==='customer.create' && ['active','registrationType','name'].some(k=>!names.includes(k)))) this.invalidate('action','Invalid customer event');
      return;
    }
    if (!action?.startsWith('settings.') && this.get('domain') == null) return;
    const fields = this.get('changedFields') as string[] | undefined;
    if (this.get('domain') !== 'settings' || !this.get('actorId') || !this.get('settingsVersion')
      || ['before','after','reason'].some(k => this.get(k) !== undefined)
      || !fields?.length || new Set(fields).size !== fields.length
      || fields.some(field => !events[action]?.includes(field))) this.invalidate('action', 'Invalid business event');
  });
  s.idempotencyKeys.add({
    actorId: requiredId, digestKeyId: { type: String, required: true, maxlength: 64 },
    settingsVersion: integer(), customerVersion:integer(), productVersion:integer(),
    changed: { type: Boolean, required: function (this: { operation?: string }) { return this.operation!=='products.import.v1'; } },
    created: integer(0,500), updated: integer(0,500), unchanged: integer(0,500),
    rateVersion: integer(), outletVersion: integer(),
  });
  s.idempotencyKeys.path('operation').validate((v:string)=>['settings.v1','customers.v1','products.v1','products.import.v1'].includes(v));
  s.idempotencyKeys.pre('validate',function(){
    const operation=this.get('operation') as string, counts=['created','updated','unchanged'].map(k=>this.get(k) as number|undefined);
    const other=(...names:string[])=>names.some(k=>this.get(k)!==undefined);
    if(operation==='products.import.v1') {
      const total=counts.reduce((sum:number,n)=>sum+(n??NaN),0);
      if(!(total>=1 && total<=500) || this.get('responseCode')!==201
        || other('productVersion','changed','customerVersion','settingsVersion','rateVersion','outletVersion')) this.invalidate('operation','Invalid import receipt');
      return;
    }
    if(operation==='products.v1') {
      if(!this.get('productVersion') || other('customerVersion','settingsVersion','rateVersion','outletVersion','created','updated','unchanged')
        || (this.get('responseCode')===201 && (!this.get('changed')||this.get('productVersion')!==1))) this.invalidate('operation','Invalid product receipt');
      return;
    }
    if(other('productVersion','created','updated','unchanged')) this.invalidate('operation','Invalid receipt');
    if(this.get('operation')==='customers.v1') {
      if(!this.get('customerVersion') || ['settingsVersion','rateVersion','outletVersion'].some(k=>this.get(k)!==undefined)
        || (this.get('responseCode')===201 && (!this.get('changed')||this.get('customerVersion')!==1))) this.invalidate('operation','Invalid customer receipt');
    } else if(!this.get('settingsVersion')||this.get('customerVersion')!==undefined) this.invalidate('operation','Invalid settings receipt');
  });
  s.idempotencyKeys.path('requestHash').validate(digest);
  s.idempotencyKeys.path('key').validate(keyPattern);
  s.idempotencyKeys.path('responseCode').validate((n: number) => n === 200 || n === 201);
  for (const name of ['outlets','settings','attachments','refreshSessions','taxRates']) {
    s[name].path('version').validate(Number.isSafeInteger);
  }
}

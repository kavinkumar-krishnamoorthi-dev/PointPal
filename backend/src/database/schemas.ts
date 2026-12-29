import { Schema } from "mongoose";
import { extendCustomerSchema } from './customer-schema';
import { extendProductSchema } from './product-schema';
import { extendSupplierSchema } from './supplier-schema';
import { extendPurchaseSchemas } from './purchase-schema';
import { extendBusinessSchemas } from './business-settings';
// Structural models only. Service-level invariants and migration verification remain mandatory.
const AddressSchema = new Schema({line1: {type: String, required: true},line2: {type: String, required: false},city: {type: String, required: true},stateCode: {type: String, required: true},postalCode: {type: String, required: false},country: {type: String, required: true}},{_id:false,versionKey:false,strict:"throw"});
const PartySchema = new Schema({legalName: {type: String, required: true},tradeName: {type: String, required: false},registrationType: {type: String, required: true},gstin: {type: String, required: false},address: {type: AddressSchema, required: false},stateCode: {type: String, required: false},phone: {type: String, required: false}},{_id:false,strict:"throw"});
const TaxSchema = new Schema({categoryId: {type: Schema.Types.ObjectId, required: false},rateVersionId: {type: Schema.Types.ObjectId, required: false},treatment: {type: String, required: true},rate: {type: Schema.Types.Decimal128, required: true},cgstMinor: {type: Schema.Types.BigInt, required: true},sgstMinor: {type: Schema.Types.BigInt, required: true},utgstMinor: {type: Schema.Types.BigInt, required: true},igstMinor: {type: Schema.Types.BigInt, required: true},cessMinor: {type: Schema.Types.BigInt, required: true},recoverableMinor: {type: Schema.Types.BigInt, required: false}},{_id:false,strict:"throw"});
const LineSchema = new Schema({productId: {type: Schema.Types.ObjectId, required: true},quantity: {type: Schema.Types.Decimal128, required: true},unitPrice: {type: Schema.Types.Decimal128, required: true},priceMode: {type: String, required: false},discountMinor: {type: Schema.Types.BigInt, required: false},lineId: {type: String, required: true},sku: {type: String, required: false},name: {type: String, required: false},type: {type: String, required: false},unit: {type: String, required: false},hsnSac: {type: String, required: false},allocatedDiscountMinor: {type: Schema.Types.BigInt, required: false},taxableMinor: {type: Schema.Types.BigInt, required: false},tax: {type: TaxSchema, required: true},totalMinor: {type: Schema.Types.BigInt, required: true},issueCost: {type: Schema.Types.Decimal128, required: false},inventoryValue: {type: Schema.Types.Decimal128, required: false}},{_id:false,strict:"throw"});
const TotalsSchema = new Schema({grossMinor: {type: Schema.Types.BigInt, required: true},discountMinor: {type: Schema.Types.BigInt, required: true},taxableMinor: {type: Schema.Types.BigInt, required: true},cgstMinor: {type: Schema.Types.BigInt, required: true},sgstMinor: {type: Schema.Types.BigInt, required: true},utgstMinor: {type: Schema.Types.BigInt, required: true},igstMinor: {type: Schema.Types.BigInt, required: true},cessMinor: {type: Schema.Types.BigInt, required: true},roundingMinor: {type: Schema.Types.BigInt, required: true},totalMinor: {type: Schema.Types.BigInt, required: true}},{_id:false,strict:"throw"});
const ReturnLineSchema = new Schema({lineId: {type: String, required: true},originalLineId: {type: String, required: true},quantity: {type: Schema.Types.Decimal128, required: false},taxableMinor: {type: Schema.Types.BigInt, required: true},tax: {type: TaxSchema, required: true},discountMinor: {type: Schema.Types.BigInt, required: false},totalMinor: {type: Schema.Types.BigInt, required: true},restock: {type: Boolean, required: true},inventoryValue: {type: Schema.Types.Decimal128, required: false},valuationDifference: {type: Schema.Types.Decimal128, required: false}},{_id:false,strict:"throw"});
const ReturnAccumulatorSchema = new Schema({originalLineId: {type: String, required: true},returnedQty: {type: Schema.Types.Decimal128, required: true},creditedTaxableMinor: {type: Schema.Types.BigInt, required: false},creditedTaxComponents: {type: TaxSchema, required: false},creditedTotalMinor: {type: Schema.Types.BigInt, required: true}},{_id:false,strict:"throw"});
const TemplateSchema = new Schema({templateId: {type: String, required: true},version: {type: String, required: true},paper: {type: String, required: true},logoId: {type: Schema.Types.ObjectId, required: false},terms: {type: String, required: false},paymentDetails: {type: String, required: false}},{_id:false,versionKey:false,strict:"throw"});
const MethodSchema = String;
export const schemas: Record<string, Schema> = {};
schemas.tenants = new Schema({
  name: {type: String, required: true},
  status: {type:String,enum:["active", "suspended", "pending"], required: true},
  onboardingStatus: {type:String,enum:["incomplete", "complete"], required: true},
  ownerId: {type: Schema.Types.ObjectId, required: true},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"tenants",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.tenants.index({"ownerId": 1}, {});
schemas.users = new Schema({
  email: {type: String, required: true},
  emailNormalized: {type: String, required: true},
  name: {type: String, required: true},
  passwordHash: {type: String, required: true, select:false},
  status: {type:String,enum:["pending", "active", "disabled"], required: true},
  passwordRecoveryRequestedAt: {type: Date, required: false},
  passwordChangedAt: {type: Date, required: false},
  verificationResentAt: {type: Date, required: false},
  verifiedAt: {type: Date, required: false},
  authVersion: {type: Number, required: true},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"users",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.users.index({"emailNormalized": 1}, {"unique": true});
schemas.memberships = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  userId: {type: Schema.Types.ObjectId, required: true},
  role: {type:String,enum:["owner"], required: true},
  status: {type:String,enum:["active", "disabled"], required: true},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"memberships",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.memberships.index({"tenantId": 1, "userId": 1}, {"unique": true});
schemas.memberships.index({"userId": 1, "status": 1}, {});
schemas.outlets = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  name: {type: String, required: true},
  address: {type: AddressSchema, required: false},
  timezone: {type: String, required: true},
  active: {type: Boolean, required: true},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"outlets",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.outlets.index({"tenantId": 1, "active": 1}, {});
schemas.customers = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  name: {type: String, required: true},
  phone: {type: String, required: false},
  email: {type: String, required: false},
  registrationType: {type:String,enum:["regular", "composition", "unregistered"], required: true},
  gstin: {type: String, required: false},
  billingAddress: {type: AddressSchema, required: false},
  shippingAddress: {type: AddressSchema, required: false},
  stateCode: {type: String, required: false},
  creditDays: {type: Number, required: false},
  notes: {type: String, required: false},
  active: {type: Boolean, required: true},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"customers",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.customers.index({"tenantId": 1, "active": 1, "name": 1}, {});
schemas.customers.index({"tenantId": 1, "gstin": 1}, {});
schemas.customers.index({"tenantId": 1, "phone": 1}, {});
schemas.suppliers = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  name: {type: String, required: true},
  phone: {type: String, required: false},
  email: {type: String, required: false},
  registrationType: {type:String,enum:["regular", "composition", "unregistered"], required: true},
  gstin: {type: String, required: false},
  address: {type: AddressSchema, required: false},
  stateCode: {type: String, required: false},
  paymentDays: {type: Number, required: false},
  notes: {type: String, required: false},
  active: {type: Boolean, required: true},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"suppliers",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.suppliers.index({"tenantId": 1, "active": 1, "name": 1}, {});
schemas.suppliers.index({"tenantId": 1, "gstin": 1}, {});
schemas.suppliers.index({"tenantId": 1, "phone": 1}, {});
schemas.products = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  sku: {type: String, required: true},
  skuNormalized: {type: String, required: true},
  name: {type: String, required: true},
  type: {type:String,enum:["goods", "service"], required: true},
  unit: {type: String, required: true},
  category: {type: String, required: false},
  barcode: {type: String, required: false},
  retailPrice: {type: Schema.Types.Decimal128, required: true},
  wholesalePrice: {type: Schema.Types.Decimal128, required: false},
  indicativePurchaseCost: {type: Schema.Types.Decimal128, required: false},
  hsnSac: {type: String, required: false},
  taxCategoryId: {type: Schema.Types.ObjectId, required: false},
  lowStockThreshold: {type: Schema.Types.Decimal128, required: false},
  active: {type: Boolean, required: true},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"products",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.products.index({"tenantId": 1, "skuNormalized": 1}, {"unique": true});
schemas.products.index({"tenantId": 1, "active": 1, "name": 1}, {});
schemas.products.index({"tenantId": 1, "barcode": 1}, {});
schemas.invoices = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  outletId: {type: Schema.Types.ObjectId, required: true},
  customerId: {type: Schema.Types.ObjectId, required: false},
  businessDate: {type: String, required: true},
  dueDate: {type: String, required: false},
  priceTier: {type:String,enum:["retail", "wholesale"], required: true},
  status: {type:String,enum:["draft", "issued"], required: true},
  number: {type: String, required: false},
  series: {type: String, required: false},
  fiscalYear: {type: String, required: false},
  registrationKey: {type: String, required: false},
  seller: {type: PartySchema, required: false},
  buyer: {type: PartySchema, required: false},
  placeOfSupply: {type: String, required: false},
  lines: {type: [LineSchema], required: true},
  totals: {type: TotalsSchema, required: true},
  template: {type: TemplateSchema, required: false},
  notes: {type: String, required: false},
  issuedAt: {type: Date, required: false},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"invoices",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.invoices.index({"tenantId": 1, "registrationKey": 1, "fiscalYear": 1, "number": 1}, {"unique": true, "partialFilterExpression": {"status": "issued"}});
schemas.invoices.index({"tenantId": 1, "outletId": 1, "businessDate": 1}, {});
schemas.invoices.index({"tenantId": 1, "customerId": 1, "businessDate": 1}, {});
schemas.purchases = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  outletId: {type: Schema.Types.ObjectId, required: true},
  supplierId: {type: Schema.Types.ObjectId, required: true},
  supplierBillNumber: {type: String, required: true},
  billNumberNormalized: {type: String, required: true},
  fiscalYear: {type: String, required: true},
  businessDate: {type: String, required: true},
  dueDate: {type: String, required: false},
  status: {type:String,enum:["draft", "posted", "cancelled"], required: true},
  supplier: {type: PartySchema, required: false},
  buyer: {type: PartySchema, required: false},
  placeOfSupply: {type: String, required: false},
  lines: {type: [LineSchema], required: true},
  totals: {type: TotalsSchema, required: true},
  attachmentId: {type: Schema.Types.ObjectId, required: false},
  postedAt: {type: Date, required: false},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"purchases",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.purchases.index({"tenantId": 1, "supplierId": 1, "fiscalYear": 1, "billNumberNormalized": 1}, {"unique": true, "partialFilterExpression": {"status": "posted"}});
schemas.purchases.index({"tenantId": 1, "outletId": 1, "businessDate": 1}, {});
schemas.purchases.index({"tenantId": 1, "supplierId": 1, "businessDate": 1}, {});
schemas.payments = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  outletId: {type: Schema.Types.ObjectId, required: true},
  invoiceId: {type: Schema.Types.ObjectId, required: true},
  customerId: {type: Schema.Types.ObjectId, required: false},
  kind: {type:String,enum:["receipt", "reversal", "refund"], required: true},
  amountMinor: {type: Schema.Types.BigInt, required: true},
  businessDate: {type: String, required: true},
  method: {type: MethodSchema, required: true},
  reference: {type: String, required: false},
  reversesId: {type: Schema.Types.ObjectId, required: false},
  creditNoteId: {type: Schema.Types.ObjectId, required: false},
  reason: {type: String, required: false}
}, {collection:"payments",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:false},autoIndex:false});
schemas.payments.index({"tenantId": 1, "invoiceId": 1, "businessDate": 1}, {});
schemas.payments.index({"tenantId": 1, "reversesId": 1}, {"unique": true, "partialFilterExpression": {"reversesId": {"$exists": true}}});
schemas.supplierPayments = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  outletId: {type: Schema.Types.ObjectId, required: true},
  purchaseId: {type: Schema.Types.ObjectId, required: true},
  supplierId: {type: Schema.Types.ObjectId, required: true},
  kind: {type:String,enum:["payment", "reversal", "refund"], required: true},
  amountMinor: {type: Schema.Types.BigInt, required: true},
  businessDate: {type: String, required: true},
  method: {type: MethodSchema, required: true},
  reference: {type: String, required: false},
  reversesId: {type: Schema.Types.ObjectId, required: false},
  purchaseReturnId: {type: Schema.Types.ObjectId, required: false},
  reason: {type: String, required: false}
}, {collection:"supplierPayments",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:false},autoIndex:false});
schemas.supplierPayments.index({"tenantId": 1, "purchaseId": 1, "businessDate": 1}, {});
schemas.supplierPayments.index({"tenantId": 1, "reversesId": 1}, {"unique": true, "partialFilterExpression": {"reversesId": {"$exists": true}}});
schemas.creditNotes = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  outletId: {type: Schema.Types.ObjectId, required: true},
  invoiceId: {type: Schema.Types.ObjectId, required: true},
  customerId: {type: Schema.Types.ObjectId, required: false},
  number: {type: String, required: true},
  registrationKey: {type: String, required: true},
  fiscalYear: {type: String, required: true},
  businessDate: {type: String, required: true},
  reason: {type: String, required: true},
  lines: {type: [ReturnLineSchema], required: true},
  totals: {type: TotalsSchema, required: true},
  postedAt: {type: Date, required: true}
}, {collection:"creditNotes",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:false},autoIndex:false});
schemas.creditNotes.index({"tenantId": 1, "registrationKey": 1, "fiscalYear": 1, "number": 1}, {"unique": true});
schemas.creditNotes.index({"tenantId": 1, "invoiceId": 1, "businessDate": 1}, {});
schemas.purchaseReturns = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  outletId: {type: Schema.Types.ObjectId, required: true},
  purchaseId: {type: Schema.Types.ObjectId, required: true},
  supplierId: {type: Schema.Types.ObjectId, required: true},
  number: {type: String, required: true},
  businessDate: {type: String, required: true},
  reason: {type: String, required: true},
  lines: {type: [ReturnLineSchema], required: true},
  totals: {type: TotalsSchema, required: true},
  valuationDifference: {type: Schema.Types.Decimal128, required: true},
  postedAt: {type: Date, required: true}
}, {collection:"purchaseReturns",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:false},autoIndex:false});
schemas.purchaseReturns.index({"tenantId": 1, "number": 1}, {"unique": true});
schemas.purchaseReturns.index({"tenantId": 1, "purchaseId": 1, "businessDate": 1}, {});
schemas.documentBalances = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  outletId: {type: Schema.Types.ObjectId, required: true},
  sourceType: {type:String,enum:["invoice", "purchase"], required: true},
  sourceId: {type: Schema.Types.ObjectId, required: true},
  partyId: {type: Schema.Types.ObjectId, required: false},
  originalMinor: {type: Schema.Types.BigInt, required: true},
  adjustedMinor: {type: Schema.Types.BigInt, required: true},
  settledMinor: {type: Schema.Types.BigInt, required: true},
  refundedMinor: {type: Schema.Types.BigInt, required: true},
  outstandingMinor: {type: Schema.Types.BigInt, required: true},
  creditMinor: {type: Schema.Types.BigInt, required: true},
  returnedLines: {type: [ReturnAccumulatorSchema], required: true},
  lastEventDate: {type: String, required: true},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"documentBalances",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.documentBalances.index({"tenantId": 1, "sourceType": 1, "sourceId": 1}, {"unique": true});
schemas.documentBalances.index({"tenantId": 1, "partyId": 1, "sourceType": 1}, {});
schemas.stockBalances = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  outletId: {type: Schema.Types.ObjectId, required: true},
  productId: {type: Schema.Types.ObjectId, required: true},
  quantity: {type: Schema.Types.Decimal128, required: true},
  value: {type: Schema.Types.Decimal128, required: true},
  averageCost: {type: Schema.Types.Decimal128, required: true},
  lastMovementDate: {type: String, required: true},
  sequence: {type: Number, required: true, min: 1}
}, {collection:"stockBalances",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.stockBalances.index({"tenantId": 1, "outletId": 1, "productId": 1}, {"unique": true});
schemas.stockMovements = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  outletId: {type: Schema.Types.ObjectId, required: true},
  productId: {type: Schema.Types.ObjectId, required: true},
  sourceType: {type: String, required: true},
  sourceId: {type: Schema.Types.ObjectId, required: true},
  sourceLineId: {type: String, required: true},
  kind: {type:String,enum:["opening", "purchase", "sale", "salesReturn", "purchaseReturn", "purchaseCancellation", "adjustment"], required: true},
  businessDate: {type: String, required: true},
  sequence: {type: Number, required: true},
  deltaQty: {type: Schema.Types.Decimal128, required: true},
  deltaValue: {type: Schema.Types.Decimal128, required: true},
  unitCost: {type: Schema.Types.Decimal128, required: true},
  quantityAfter: {type: Schema.Types.Decimal128, required: true},
  valueAfter: {type: Schema.Types.Decimal128, required: true},
  reason: {type: String, required: false},
  actorId: {type: Schema.Types.ObjectId, required: true}
}, {collection:"stockMovements",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:false},autoIndex:false});
schemas.stockMovements.index({"tenantId": 1, "outletId": 1, "productId": 1, "sequence": 1}, {"unique": true});
schemas.stockMovements.index({"tenantId": 1, "sourceType": 1, "sourceId": 1, "sourceLineId": 1, "productId": 1}, {"unique": true});
schemas.stockMovements.index({"tenantId": 1, "outletId": 1, "businessDate": 1}, {});
schemas.stockAdjustments = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  outletId: {type: Schema.Types.ObjectId, required: true},
  productId: {type: Schema.Types.ObjectId, required: true},
  kind: {type:String,enum:["opening", "increase", "decrease"], required: true},
  quantity: {type: Schema.Types.Decimal128, required: true},
  unitCost: {type: Schema.Types.Decimal128, required: false},
  businessDate: {type: String, required: true},
  reason: {type: String, required: false},
  note: {type: String, required: false, maxlength: 200},
  actorId: {type: Schema.Types.ObjectId, required: true}
}, {collection:"stockAdjustments",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:false},autoIndex:false});
schemas.stockAdjustments.index({"tenantId": 1, "outletId": 1, "businessDate": 1}, {});
schemas.expenses = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  outletId: {type: Schema.Types.ObjectId, required: true},
  categoryId: {type: Schema.Types.ObjectId, required: true},
  categoryName: {type: String, required: true},
  businessDate: {type: String, required: true},
  amountMinor: {type: Schema.Types.BigInt, required: true},
  method: {type: MethodSchema, required: true},
  description: {type: String, required: false},
  payee: {type: String, required: false},
  tax: {type: TaxSchema, required: false},
  receiptId: {type: Schema.Types.ObjectId, required: false},
  status: {type:String,enum:["active", "void"], required: true},
  voidReason: {type: String, required: false},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"expenses",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.expenses.index({"tenantId": 1, "outletId": 1, "businessDate": 1, "status": 1}, {});
schemas.expenses.index({"tenantId": 1, "categoryId": 1, "businessDate": 1}, {});
schemas.expenseCategories = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  name: {type: String, required: true},
  normalizedName: {type: String, required: true},
  active: {type: Boolean, required: true},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"expenseCategories",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.expenseCategories.index({"tenantId": 1, "normalizedName": 1}, {"unique": true, "partialFilterExpression": {"active": true}});
schemas.settings = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  legalName: {type: String, required: true},
  tradeName: {type: String, required: false},
  address: {type: AddressSchema, required: false},
  stateCode: {type: String, required: false},
  registrationType: {type:String,enum:["regular", "composition", "unregistered"], required: false},
  gstin: {type: String, required: false},
  phone: {type: String, required: false},
  email: {type: String, required: false},
  logoId: {type: Schema.Types.ObjectId, required: false},
  currency: {type: String, required: true},
  timezone: {type: String, required: true},
  invoiceSeries: {type: String, required: false},
  creditSeries: {type: String, required: false},
  template: {type: TemplateSchema, required: false},
  defaultPriceTier: {type:String,enum:["retail", "wholesale"], required: false},
  terms: {type: String, required: false},
  paymentDetails: {type: String, required: false},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"settings",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.settings.index({"tenantId": 1}, {"unique": true});
schemas.taxRates = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  categoryId: {type: Schema.Types.ObjectId, required: true},
  categoryName: {type: String, required: true},
  treatment: {type:String,enum:["taxable", "exempt", "nil", "nonGST"], required: true},
  rate: {type: Schema.Types.Decimal128, required: true},
  effectiveFrom: {type: String, required: true},
  effectiveTo: {type: String, required: false},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"taxRates",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.taxRates.index({"tenantId": 1, "categoryId": 1, "effectiveFrom": 1}, {"unique": true});
schemas.counters = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  registrationKey: {type: String, required: true},
  fiscalYear: {type: String, required: true},
  documentType: {type: String, required: true},
  series: {type: String, required: true},
  lastNumber: {type: Number, required: true},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"counters",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.counters.index({"tenantId": 1, "registrationKey": 1, "fiscalYear": 1, "documentType": 1, "series": 1}, {"unique": true});
schemas.refreshSessions = new Schema({
  userId: {type: Schema.Types.ObjectId, required: true},
  tenantId: {type: Schema.Types.ObjectId, required: true},
  familyId: {type: Schema.Types.ObjectId, required: true},
  authVersion: {type: Number, required: true, min: 0},
  tokenHash: {type: String, required: true, select:false},
  expiresAt: {type: Date, required: true},
  revokedAt: {type: Date, required: false},
  replacedBy: {type: Schema.Types.ObjectId, required: false},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"refreshSessions",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.refreshSessions.index({"tokenHash": 1}, {"unique": true});
schemas.refreshSessions.index({"userId": 1, "familyId": 1}, {});
schemas.refreshSessions.index({"expiresAt": 1}, {"expireAfterSeconds": 0});
schemas.authTokens = new Schema({
  userId: {type: Schema.Types.ObjectId, required: true},
  purpose: {type:String,enum:["verify", "reset"], required: true},
  tokenHash: {type: String, required: true, select:false},
  expiresAt: {type: Date, required: true},
  authVersion: {type: Number, required: false, min: 0},
  invalidatedAt: {type: Date, required: false},
  consumedAt: {type: Date, required: false},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"authTokens",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.authTokens.index({"tokenHash": 1}, {"unique": true});
schemas.authTokens.index({"expiresAt": 1}, {"expireAfterSeconds": 0});
schemas.attachments = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  objectKey: {type: String, required: true},
  purpose: {type: String, required: true},
  mime: {type: String, required: true},
  sizeBytes: {type: Number, required: true},
  checksum: {type: String, required: true},
  status: {type:String,enum:["pending", "ready", "rejected"], required: true},
  uploadedBy: {type: Schema.Types.ObjectId, required: true},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"attachments",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.attachments.index({"objectKey": 1}, {"unique": true});
schemas.attachments.index({"tenantId": 1, "status": 1}, {});
schemas.idempotencyKeys = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  operation: {type: String, required: true},
  key: {type: String, required: true},
  requestHash: {type: String, required: true},
  resultId: {type: Schema.Types.ObjectId, required: true},
  responseCode: {type: Number, required: true}
}, {collection:"idempotencyKeys",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:false},autoIndex:false});
schemas.idempotencyKeys.index({"tenantId": 1, "operation": 1, "key": 1}, {"unique": true});
schemas.auditLogs = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  actorId: {type: Schema.Types.ObjectId, required: false},
  action: {type: String, required: true},
  targetType: {type: String, required: true},
  targetId: {type: Schema.Types.ObjectId, required: true},
  reason: {type: String, required: false},
  before: {type: Schema.Types.Mixed, required: false},
  after: {type: Schema.Types.Mixed, required: false},
  correlationId: {type: String, required: true},
  occurredAt: {type: Date, required: true}
}, {collection:"auditLogs",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:false},autoIndex:false});
schemas.auditLogs.index({"tenantId": 1, "occurredAt": 1}, {});
schemas.auditLogs.index({"tenantId": 1, "targetType": 1, "targetId": 1, "occurredAt": 1}, {});
schemas.outbox = new Schema({
  tenantId: {type: Schema.Types.ObjectId, required: true},
  eventType: {type: String, required: true},
  aggregateId: {type: Schema.Types.ObjectId, required: true},
  dedupeKey: {type: String, required: true},
  payload: {type: Schema.Types.Mixed, required: true},
  status: {type:String,enum:["pending", "processing", "done", "failed"], required: true},
  attempts: {type: Number, required: true},
  nextAttemptAt: {type: Date, required: true},
  deliverySecret: {type: new Schema({
    version: {type: Number, enum: [1], required: true},
    keyId: {type: String, required: true},
    nonce: {type: String, required: true},
    ciphertext: {type: String, required: true},
    tag: {type: String, required: true}
  }, {_id: false, versionKey: false, strict: "throw"}), select: false},
  deliverySecretExpiresAt: {type: Date, required: false},
  leaseId: {type: String, required: false},
  failureCode: {type: String, required: false},
  leaseUntil: {type: Date, required: false},
  version: {type:Number,required:true,default:1,min:1}
}, {collection:"outbox",strict:"throw",versionKey:false,timestamps:{createdAt:true,updatedAt:true},autoIndex:false});
schemas.outbox.index({"tenantId": 1, "dedupeKey": 1}, {"unique": true});
schemas.outbox.index({"status": 1, "nextAttemptAt": 1}, {});

schemas.authTokens.index({userId: 1, purpose: 1});
schemas.outbox.index({eventType: 1, status: 1, nextAttemptAt: 1});
schemas.outbox.index({eventType: 1, status: 1, leaseUntil: 1});
extendBusinessSchemas(schemas);
extendCustomerSchema(schemas.customers);
extendSupplierSchema(schemas.suppliers);
extendPurchaseSchemas(schemas);
extendProductSchema(schemas.products);
schemas.outbox.index({eventType: 1, deliverySecretExpiresAt: 1});

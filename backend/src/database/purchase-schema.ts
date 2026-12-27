import { Schema } from 'mongoose';

// Additions for migration 010. Posting rules live in the service and the database validators.
export function extendPurchaseSchemas(schemas:Record<string,Schema>) {
  const id=Schema.Types.ObjectId, money=Schema.Types.BigInt;
  const cancellation=new Schema({date:{type:String,required:true},reason:{type:String,required:true,maxlength:200},
    valuationDifference:{type:Schema.Types.Decimal128,required:true},actorId:{type:id,required:true},
    createdAt:{type:Date,required:true}},{_id:false,versionKey:false,strict:'throw'});
  const gst=new Schema({treatment:{type:String,enum:['taxable','exempt','nil','nonGST','notCharged'],required:true},
    rate:Schema.Types.Decimal128,claimable:Boolean},{_id:false,versionKey:false,strict:'throw'});
  const {purchases,supplierPayments,documentBalances}=schemas;
  purchases.add({receivedDate:{type:String,required:true},priceMode:{type:String,enum:['exclusive','inclusive'],required:true},
    billDiscountMinor:money,roundOffMinor:money,cancellation,postedBy:id,createdBy:{type:id,required:true}});
  // A draft stores only what was entered.
  purchases.path('totals').required(false);
  // Copy the shared line definition so that invoices stay unchanged.
  const line=(purchases.path('lines') as Schema.Types.DocumentArray).schema.clone();
  line.add({gst});
  purchases.add({lines:{type:[line],required:true}});
  supplierPayments.add({actorId:{type:id,required:true}});
  documentBalances.add({open:{type:Boolean,required:true},documentDate:{type:String,required:true},dueDate:String});
}

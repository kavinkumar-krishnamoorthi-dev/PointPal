import { FormArray, FormControl, FormGroup } from '@angular/forms';
import type { Bill, BillInput, BillLine, BillProblem, BillTreatment, LineInput } from '../../core/purchases/purchases-api';
import type { Unit } from '../../core/products/products-api';
import type { SupplierRegistration } from '../../core/suppliers/suppliers-api';
import type { Errors } from '../records/editor';
import { clean, decimal, pricePattern, quantityPattern, textIssue } from '../records/input';
import { estimate } from './calculation';
import { fromMinor, moneyPattern, toMinor, validDate } from './shared';

export type PickedProduct={id:string;name:string;sku:string;unit:Unit};
export type PickedSupplier={id:string;name:string;registrationType:SupplierRegistration;stateCode?:string;paymentDays?:number};
export type Shop={registered:boolean;stateCode:string};
type Claim=''|'yes'|'no';
const control=<T>(value:T)=>new FormControl<T>(value,{nonNullable:true});
export const maxLines=100;
export const lineForm=(treatment:BillTreatment|''='')=>new FormGroup({
  product:new FormControl<PickedProduct|null>(null),quantity:control(''),unitPrice:control(''),discount:control(''),
  treatment:control<BillTreatment|''>(treatment),rate:control(''),claimable:control<Claim>('')
});
export type LineForm=ReturnType<typeof lineForm>;
export const billForm=()=>new FormGroup({
  supplier:new FormControl<PickedSupplier|null>(null),billNumber:control(''),billDate:control(''),receivedDate:control(''),dueDate:control(''),
  priceMode:control<'exclusive'|'inclusive'>('exclusive'),claim:control<Claim|'mixed'>(''),lines:new FormArray<LineForm>([]),
  billDiscount:control(''),roundOff:control(''),paperTotal:control('')
});
export type BillForm=ReturnType<typeof billForm>;

export const chargesGst=(form:BillForm)=>(form.controls.supplier.value?.registrationType ?? 'regular')==='regular';
const used=(line:LineForm)=>{ const v=line.getRawValue(); return !!(v.product || v.quantity.trim() || v.unitPrice.trim() || v.discount.trim()); };
// Positions in the form must equal positions on the saved bill.
export function dropBlankLines(form:BillForm) {
  const {lines}=form.controls;
  for (let i=lines.length-1;i>=0;i--) if (!used(lines.at(i))) lines.removeAt(i,{emitEvent:false});
}
const roundPattern=/^[-−]?(?:0(?:\.\d{1,2})?|1(?:\.0{1,2})?)$/;
export const roundMinor=(text:string)=>{ const t=text.trim(), n=Number(toMinor(t.replace(/^[-−]/,'') || '0')); return n && /^[-−]/.test(t)?-n:n; };
export const roundText=(minor:number)=>(minor<0?'-':'')+fromMinor(String(Math.abs(minor)));
const ratePattern=/^(?:100|(?:0|[1-9]\d?)(?:\.\d{1,6})?)$/;

// Only what the server needs to keep a draft. The review reports everything else.
export function validate(form:BillForm):Errors {
  const p=form.getRawValue(), errors:Errors={}, gst=chargesGst(form);
  if (!p.supplier) errors['supplier']='Choose a supplier from the list.';
  const number=textIssue(p.billNumber,50,true);
  if (number) errors['billNumber']=number;
  if (!validDate(p.billDate)) errors['billDate']='Enter the date printed on the bill.';
  if (!validDate(p.receivedDate)) errors['receivedDate']='Enter the date the goods arrived.';
  if (p.dueDate && !validDate(p.dueDate)) errors['dueDate']='Enter a valid date.';
  else if (p.dueDate && p.dueDate<p.billDate) errors['dueDate']='Use the bill date or a later date.';
  p.lines.forEach((l,i)=>{
    const key='lines.'+i+'.';
    if (!l.product) errors[key+'product']='Choose a product from the list.';
    if (!quantityPattern.test(l.quantity.trim())) errors[key+'quantity']='Enter a quantity such as 5 or 2.5, without commas.';
    if (!pricePattern.test(l.unitPrice.trim())) errors[key+'unitPrice']='Enter an amount such as 180 or 180.50.';
    if (l.discount.trim() && !moneyPattern.test(l.discount.trim())) errors[key+'discount']='Enter rupees and paise, such as 10 or 10.50.';
    if (gst && l.treatment==='taxable' && l.rate.trim() && !ratePattern.test(l.rate.trim())) errors[key+'rate']='Enter a percentage such as 5 or 18.';
  });
  if (p.billDiscount.trim() && !moneyPattern.test(p.billDiscount.trim())) errors['billDiscount']='Enter rupees and paise, such as 10 or 10.50.';
  if (p.roundOff.trim() && !roundPattern.test(p.roundOff.trim())) errors['roundOff']='Enter an amount from -1 to 1.';
  return errors;
}
export function serialize(form:BillForm,shop:Shop):BillInput {
  const p=form.getRawValue(), gst=chargesGst(form);
  if (!p.supplier) throw new Error('Supplier required');
  const lines=p.lines.map((l):LineInput=>{
    const claim=p.claim==='mixed'?l.claimable:p.claim, taxable=l.treatment==='taxable';
    return {productId:l.product!.id,quantity:decimal(l.quantity),unitPrice:decimal(l.unitPrice),
      ...(l.discount.trim()?{discountMinor:toMinor(l.discount)}:{}),
      ...(gst && l.treatment?{gst:{treatment:l.treatment,...(taxable && l.rate.trim()?{rate:decimal(l.rate)}:{}),
        ...(taxable && shop.registered && claim?{claimable:claim==='yes'}:{})}}:{})};
  });
  return {supplierId:p.supplier.id,billNumber:clean(p.billNumber),billDate:p.billDate,receivedDate:p.receivedDate,
    ...(p.dueDate?{dueDate:p.dueDate}:{}),priceMode:p.priceMode,lines,
    ...(p.billDiscount.trim()?{billDiscountMinor:toMinor(p.billDiscount)}:{}),
    ...(roundMinor(p.roundOff)?{roundOffMinor:roundMinor(p.roundOff)}:{})};
}
function fillLine(row:BillLine,gst:boolean) {
  // The server fills in "not charged" for these suppliers. Nobody chose it, so another supplier must not inherit it.
  const line=lineForm(gst?row.gst?.treatment ?? '':''), claim=row.gst?.claimable;
  line.patchValue({product:{id:row.productId,name:row.name,sku:row.sku,unit:row.unit},quantity:row.quantity,unitPrice:row.unitPrice,
    discount:row.discountMinor?fromMinor(row.discountMinor):'',rate:row.gst?.rate ?? '',claimable:claim===undefined?'':claim?'yes':'no'});
  return line;
}
export function populate(form:BillForm,bill:Bill,supplier:PickedSupplier) {
  const {lines}=form.controls, answers=new Set(bill.lines.filter(l=>l.gst?.treatment==='taxable').map(l=>l.gst!.claimable));
  lines.clear({emitEvent:false});
  for (const row of bill.lines) lines.push(fillLine(row,supplier.registrationType==='regular'),{emitEvent:false});
  const [only]=answers;
  form.patchValue({supplier,billNumber:bill.billNumber,billDate:bill.billDate,receivedDate:bill.receivedDate,dueDate:bill.dueDate ?? '',
    priceMode:bill.priceMode,claim:answers.size>1?'mixed':only===undefined?'':only?'yes':'no',
    billDiscount:bill.billDiscountMinor?fromMinor(bill.billDiscountMinor):'',roundOff:bill.roundOffMinor?roundText(bill.roundOffMinor):'',paperTotal:''});
  form.markAsPristine();
}

export type Running={lines:bigint[];total:bigint;beforeRound:bigint};
// Undefined until every used line can be calculated, so a partial total is never shown as complete.
export function runningTotal(form:BillForm,shop:Shop):Running|undefined {
  const p=form.getRawValue(), gst=chargesGst(form), rows=p.lines.filter((_,i)=>used(form.controls.lines.at(i)));
  if (!rows.length || (p.billDiscount.trim() && !moneyPattern.test(p.billDiscount.trim())) || (p.roundOff.trim() && !roundPattern.test(p.roundOff.trim()))) return;
  if (!rows.every(l=>quantityPattern.test(l.quantity.trim()) && pricePattern.test(l.unitPrice.trim()) && (!l.discount.trim() || moneyPattern.test(l.discount.trim()))
    && (!gst || (l.treatment && (l.treatment!=='taxable' || ratePattern.test(l.rate.trim())))))) return;
  const result=estimate(rows.map(l=>({quantity:l.quantity.trim(),unitPrice:l.unitPrice.trim(),discount:BigInt(l.discount.trim()?toMinor(l.discount):'0'),
    rate:gst && l.treatment==='taxable'?l.rate.trim():'0'})),BigInt(p.billDiscount.trim()?toMinor(p.billDiscount):'0'),p.priceMode==='inclusive',
    p.supplier?.stateCode!==shop.stateCode);
  return result && {lines:result.lines,beforeRound:result.total,total:result.total+BigInt(roundMinor(p.roundOff))};
}
// How the calculated total compares with the paper bill, and the round-off that would close a small gap.
export function comparePaper(paper:string,running?:Running) {
  if (!running || !moneyPattern.test(paper.trim())) return;
  const minor=BigInt(toMinor(paper)), gap=minor-running.total, round=minor-running.beforeRound;
  return {matches:!gap,lower:gap<0n,difference:(gap<0n?-gap:gap).toString(),round:gap && round>=-100n && round<=100n?Number(round):undefined};
}

const problems:Record<BillProblem['code'],[field:string,text:string]>={
  NO_LINES:['lines','Add at least one product or service.'],
  BILL_DATE:['billDate','The bill date can’t be in the future.'],
  RECEIVED_DATE:['receivedDate','The goods received date can’t be in the future.'],
  DUE_DATE:['dueDate','The due date can’t be before the bill date.'],
  SUPPLIER_ARCHIVED:['supplier','This supplier is archived. Restore it or choose another supplier.'],
  DUPLICATE_BILL:['billNumber','A posted bill from this supplier already has this number in the same financial year.'],
  PRODUCT_ARCHIVED:['product','This product is archived. Restore it or remove the line.'],
  QUANTITY:['quantity','Enter more than zero, and a whole number for units you count.'],
  DISCOUNT:['discount','The discount is more than the amount it reduces.'],
  GST:['treatment','Complete the GST details for this line.'],
  STOCK_DATE:['receivedDate','A later stock entry exists for this product. Use that date or a later one as the goods received date.'],
  AMOUNT_LIMIT:['unitPrice','This amount is larger than PointPal can record.']
};
export const problemText=(p:BillProblem)=>problems[p.code][1];
export function problemField({code,lineId}:BillProblem) {
  const [name]=problems[code];
  if (!lineId || code==='STOCK_DATE') return code==='DISCOUNT'?'billDiscount':code==='AMOUNT_LIMIT' || code==='GST' || code==='QUANTITY' || code==='PRODUCT_ARCHIVED'?'lines':name;
  return 'lines.'+(Number(lineId)-1)+'.'+name;
}
// GST details can be missing in three places. Point to the one that needs an answer.
export function gstField(form:BillForm,index:number) {
  const line=form.controls.lines.at(index)?.getRawValue(), key='lines.'+index+'.';
  if (line?.treatment!=='taxable') return key+'treatment';
  return Number(line.rate)>0?form.controls.claim.value==='mixed'?key+'claimable':'claim':key+'rate';
}
// Names used by the API that differ from the form.
export function formField(field:string) {
  return field.replace(/^supplierId$/,'supplier').replace(/^billDiscountMinor$/,'billDiscount').replace(/^roundOffMinor$/,'roundOff')
    .replace(/\.productId$/,'.product').replace(/\.discountMinor$/,'.discount').replace(/\.gst$/,'.treatment').replace(/\.gst\./,'.');
}

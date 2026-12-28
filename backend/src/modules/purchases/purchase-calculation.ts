import { lineAmount, priceScale, quantityScale, shareDiscount, Supply, Taxes, taxOn, taxTotal } from '../../common/document-calculation';
import { Registration } from '../../common/party';
import { scaled } from '../inventory/costing';
import { wholeUnits } from '../inventory/inventory.dto';
import { DraftLine, Entered, EnteredGst, maxMinor, Treatment } from './purchase.dto';

export type ProblemCode='NO_LINES'|'BILL_DATE'|'RECEIVED_DATE'|'DUE_DATE'|'SUPPLIER_ARCHIVED'|'DUPLICATE_BILL'|'PRODUCT_ARCHIVED'
  |'QUANTITY'|'DISCOUNT'|'GST'|'STOCK_DATE'|'AMOUNT_LIMIT';
export type Problem={code:ProblemCode;lineId?:string};
export type LineTax=Taxes & {treatment:Treatment;rate:string;recoverable:bigint};
export type LineAmounts={gross:bigint;allocated:bigint;taxable:bigint;tax:LineTax;total:bigint;stockValue?:bigint};
export type Totals=Taxes & {gross:bigint;discount:bigint;taxable:bigint;roundOff:bigint;total:bigint};
export type Parties={supplier:{registrationType:Registration;stateCode?:string};shop:{registered:boolean;stateCode:string}};
export type Goods={type:string;unit:string};

// UTGST replaces SGST in the union territories without a legislature.
const unionTerritories=['04','26','31','35','38'];
export function supplyOf({supplier,shop}:Parties):Supply {
  if(supplier.stateCode!==shop.stateCode) return 'interState';
  return unionTerritories.includes(shop.stateCode)?'unionTerritory':'sameState';
}

// Returns undefined when the entered GST does not suit this supplier and shop.
export function resolveGst(gst:EnteredGst|undefined,{supplier,shop}:Parties):{treatment:Treatment;rate:string;claimable:boolean}|undefined {
  if(supplier.registrationType!=='regular') return gst?undefined:{treatment:'notCharged',rate:'0',claimable:false};
  if(!gst) return;
  const {treatment,rate,claimable}=gst;
  if(treatment!=='taxable') {
    if(rate!==undefined || claimable!==undefined || (treatment==='notCharged' && shop.registered)) return;
    return {treatment,rate:'0',claimable:false};
  }
  if(rate===undefined || rate==='0' || shop.registered!==(claimable!==undefined)) return;
  return {treatment,rate,claimable:claimable??false};
}

const sum=<T>(rows:T[],pick:(row:T)=>bigint)=>rows.reduce((n,row)=>n+pick(row),0n);

// The only place where bill amounts are calculated. Drafts, review and posting all use it.
export function calculateBill(bill:Pick<Entered,'priceMode'|'lines'|'billDiscountMinor'|'roundOffMinor'>,
  goods:(line:DraftLine)=>Goods,parties:Parties) {
  const problems:Problem[]=[], {lines,billDiscountMinor:billDiscount=0n}=bill, supply=supplyOf(parties);
  const report=(code:ProblemCode,lineId?:string)=>{ problems.push(lineId?{code,lineId}:{code}); };
  const entered=lines.map(line=>{
    const {lineId,quantity,unitPrice,discountMinor=0n}=line, gst=resolveGst(line.gst,parties);
    const gross=lineAmount(scaled(quantity,quantityScale),scaled(unitPrice,priceScale));
    let net:bigint|undefined;
    if(quantity==='0' || (wholeUnits.includes(goods(line).unit) && quantity.includes('.'))) report('QUANTITY',lineId);
    else if(gross>maxMinor) report('AMOUNT_LIMIT',lineId);
    else if(discountMinor>gross) report('DISCOUNT',lineId);
    else net=gross-discountMinor;
    if(!gst) report('GST',lineId);
    return {line,gross,net,gst};
  });
  const nets=entered.map(e=>e.net);
  let shares:bigint[]|undefined;
  if(!billDiscount) shares=lines.map(()=>0n);
  else if(nets.every(n=>n!==undefined)) {
    if(billDiscount>sum(nets as bigint[],n=>n)) report('DISCOUNT');
    else shares=shareDiscount(billDiscount,nets as bigint[]);
  }
  const amounts=entered.map(({line,gross,net,gst},i):LineAmounts|undefined=>{
    if(net===undefined || !gst || !shares) return;
    const allocated=shares[i], {taxable,...taxes}=taxOn(net-allocated,scaled(gst.rate,priceScale),supply,bill.priceMode==='inclusive');
    const all=taxTotal(taxes), recoverable=gst.claimable?all:0n, total=taxable+all;
    if(total>maxMinor) { report('AMOUNT_LIMIT',line.lineId); return; }
    return {gross,allocated,taxable,tax:{treatment:gst.treatment,rate:gst.rate,...taxes,recoverable},total,
      ...(goods(line).type==='goods'?{stockValue:total-recoverable}:{})};
  });
  let totals:Totals|undefined;
  if(amounts.length && amounts.every(a=>a!==undefined)) {
    const rows=amounts as LineAmounts[], roundOff=bill.roundOffMinor??0n;
    const tax=(key:keyof Taxes)=>sum(rows,r=>r.tax[key]);
    const all={gross:sum(rows,r=>r.gross),discount:sum(lines,l=>l.discountMinor??0n)+billDiscount,taxable:sum(rows,r=>r.taxable),
      cgst:tax('cgst'),sgst:tax('sgst'),utgst:tax('utgst'),igst:tax('igst'),roundOff,total:sum(rows,r=>r.total)+roundOff};
    if(all.total<0n || all.total>maxMinor || all.gross>maxMinor) report('AMOUNT_LIMIT');
    else totals=all;
  }
  return {problems,amounts,totals};
}

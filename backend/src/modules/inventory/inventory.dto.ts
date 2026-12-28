import { check, closed, oid, text, valid } from '../../common/record-input';

export const increaseReasons=['found','countCorrection','other'] as const;
export const decreaseReasons=['damaged','expired','lostOrStolen','ownUse','freeSample','countCorrection','other'] as const;
export const acknowledgements=['registrationLock','zeroCost'] as const;
export const wholeUnits:readonly string[]=['piece','pair','dozen','box','pack','bag','bottle'];
export type Kind='opening'|'increase'|'decrease';
export type Acknowledgement=typeof acknowledgements[number];
export type StockCommand={
  productId:string; kind:Kind; quantity:string; unitCost?:string; reason?:string; note?:string;
  businessDate:string; version:number; acknowledge:Acknowledgement[];
};
export const quantityPattern=/^(?:0|[1-9][0-9]{0,8})(?:\.[0-9]{1,3})?$/, costPattern=/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,6})?$/;
export const canonical=(value:string)=>value.includes('.')?value.replace(/\.?0+$/,''):value;

export function businessDate(value:unknown,field='businessDate') {
  check(typeof value==='string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) && value>='2000-01-01'
    && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value,field);
  return value;
}
export function stockCommand(raw:unknown):StockCommand {
  closed(raw,['productId','kind','quantity','unitCost','reason','note','businessDate','version','acknowledge']);
  const {kind,version,acknowledge=[]}=raw;
  check(kind==='opening'||kind==='increase'||kind==='decrease','kind');
  check(typeof raw.quantity==='string' && quantityPattern.test(raw.quantity),'quantity');
  check(raw.unitCost===undefined || (typeof raw.unitCost==='string' && costPattern.test(raw.unitCost)),'unitCost');
  check(typeof version==='number' && Number.isSafeInteger(version) && (kind==='opening'?version===0:version>=1),'version');
  check(Array.isArray(acknowledge) && acknowledge.every(a=>acknowledgements.includes(a))
    && new Set(acknowledge).size===acknowledge.length,'acknowledge');
  const amount=canonical(raw.quantity), {reason}=raw;
  const note=raw.note===undefined?undefined:text(raw.note,200,'note');
  if(kind==='opening') check(reason===undefined,'reason');
  else {
    const allowed:readonly unknown[]=kind==='increase'?increaseReasons:decreaseReasons;
    check(allowed.includes(reason),'reason');
    check(amount!=='0','quantity',422);
    check(reason!=='other' || note,'note',422);
  }
  const costed=kind==='increase' || (kind==='opening' && amount!=='0');
  check(costed===(raw.unitCost!==undefined),'unitCost',422);
  valid(typeof raw.productId==='string');
  return {productId:oid(raw.productId),kind,quantity:amount,businessDate:businessDate(raw.businessDate),version,
    acknowledge:[...acknowledge].sort(),...(raw.unitCost===undefined?{}:{unitCost:canonical(raw.unitCost)}),
    ...(reason===undefined?{}:{reason:reason as string}),...(note===undefined?{}:{note})};
}

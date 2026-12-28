import { Injectable } from '@nestjs/common';
import { Registration } from '../../common/party';
import { DocumentStock, planReceipt, StockLine } from '../inventory/document-stock.service';
import { quantityPlaces, scaled } from '../inventory/costing';
import { ProductStock } from '../products/product-stock.service';
import { ProductTax } from '../settings/product-tax.service';
import { ShopDetails } from '../settings/shop-details.service';
import { indiaDay } from '../settings/tax-rate.service';
import { SupplierAccounts } from '../suppliers/supplier-accounts.service';
import { calculateBill, Parties, Problem } from './purchase-calculation';
import { Acknowledgement } from './purchase.dto';
import { enteredOf, Row, Scope } from './purchase.repository';

type Loaded=Awaited<ReturnType<PurchaseEvaluation['load']>>;
export const stockUnits=(paise:bigint)=>paise*10_000n;

// Review and posting call the same function, so a review can never promise something else.
@Injectable()
export class PurchaseEvaluation {
  constructor(private readonly suppliers:SupplierAccounts,private readonly products:ProductStock,private readonly tax:ProductTax,
    private readonly shops:ShopDetails,private readonly stock:DocumentStock) {}

  async load(s:Scope,row:Row) {
    const entered=enteredOf(row);
    const supplier=await this.suppliers.require(s,row.supplierId);
    const products=await this.products.many(s,[...new Set(entered.lines.map(l=>l.productId))]);
    const seller=await this.tax.seller(s), shop=await this.shops.read(s);
    return {entered,supplier,products,seller,shop};
  }

  calculate({entered,supplier,products,seller,shop}:Loaded) {
    const parties:Parties={supplier:{registrationType:supplier.registrationType as Registration,stateCode:supplier.stateCode},
      shop:{registered:seller.registrationType==='regular',stateCode:shop.placeOfSupply}};
    return {parties,...calculateBill(entered,line=>products.get(line.productId)!,parties)};
  }

  private async duplicate({db,session,tenantId}:Scope,row:Row) {
    return !!await db.collection('purchases').findOne({tenantId,supplierId:row.supplierId,fiscalYear:row.fiscalYear,
      billNumberNormalized:row.billNumberNormalized,status:'posted'},{session,projection:{_id:1}});
  }

  async evaluate(s:Scope,row:Row,loaded:Loaded) {
    const {entered,supplier,products,seller}=loaded, {amounts,totals,problems:found}=this.calculate(loaded);
    const today=indiaDay(), problems:Problem[]=[];
    if(!entered.lines.length) problems.push({code:'NO_LINES'});
    if(entered.billDate>today) problems.push({code:'BILL_DATE'});
    if(entered.receivedDate>today) problems.push({code:'RECEIVED_DATE'});
    if(entered.dueDate && entered.dueDate<entered.billDate) problems.push({code:'DUE_DATE'});
    if(!supplier.active) problems.push({code:'SUPPLIER_ARCHIVED'});
    if(await this.duplicate(s,row)) problems.push({code:'DUPLICATE_BILL'});
    problems.push(...found);
    const goods=entered.lines.filter(l=>products.get(l.productId)!.type==='goods');
    const balances=await this.stock.balances(s,[...new Set(goods.map(l=>l.productId))]);
    for(const {lineId,productId} of entered.lines) {
      if(!products.get(productId)!.active) problems.push({code:'PRODUCT_ARCHIVED',lineId});
      const held=balances.get(productId);
      if(held && entered.receivedDate<held.lastMovementDate) problems.push({code:'STOCK_DATE',lineId});
    }
    const lines:StockLine[]=totals?goods.map(l=>({lineId:l.lineId,productId:l.productId,quantity:scaled(l.quantity,quantityPlaces),
      value:stockUnits(amounts[Number(l.lineId)-1]!.stockValue!)})):[];
    const plan=planReceipt(lines,balances);
    problems.push(...plan.refused.map(lineId=>({code:'AMOUNT_LIMIT' as const,lineId})));
    const required:Acknowledgement[]=[];
    if(!seller.firstFiscalUseAt) required.push('registrationLock');
    if(goods.some(l=>!balances.has(l.productId))) required.push('startsStock');
    if(lines.some(l=>!l.value)) required.push('zeroCost');
    return {problems:problems.slice(0,200),required,amounts,totals:problems.length?undefined:totals,lines,balances,plan};
  }
}

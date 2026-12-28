import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { BillLine, BillTotals } from '../../core/purchases/purchases-api';
import { quantityText } from '../inventory/shared';
import { inr } from '../products/shared';
import { signedRupees, treatmentNames } from './shared';

@Component({
  selector:'bill-lines',standalone:true,changeDetection:ChangeDetectionStrategy.Eager,
  template:`
    @if (lines.length) {
      <table class="bill-lines" aria-label="Bill lines"><thead><tr><th scope="col">Product or service</th><th scope="col">Quantity</th><th scope="col">Price for one</th>
        <th scope="col">Discount</th><th scope="col">GST</th><th scope="col">Total</th></tr></thead>
        <tbody>@for (l of lines;track l.lineId) {
          <tr><td>{{l.lineId}}. {{l.name}} <small>SKU {{l.sku}} @if(l.hsnSac){· HSN/SAC {{l.hsnSac}}}</small></td>
            <td data-label="Quantity">{{quantityText(l.quantity,l.unit)}}</td>
            <td data-label="Price for one">{{inr(l.unitPrice)}}</td>
            <td data-label="Discount">{{l.discountMinor?rupees(l.discountMinor):'–'}} @if(l.allocatedDiscountMinor && l.allocatedDiscountMinor!=='0'){<small>{{rupees(l.allocatedDiscountMinor)}} from the bill</small>}</td>
            <td data-label="GST">{{gst(l)}} @if(l.gst?.claimable!==undefined){<small>{{l.gst?.claimable?'Claimable':'Not claimable'}}</small>}</td>
            <td data-label="Total">{{l.totalMinor===undefined?'Not complete':rupees(l.totalMinor)}}</td></tr>
        }</tbody></table>
    } @else { <p>No lines yet.</p> }`
})
export class BillLines {
  @Input({required:true}) lines!:BillLine[];
  readonly inr=inr;
  readonly rupees=signedRupees;
  readonly quantityText=quantityText;
  gst(l:BillLine) { return !l.gst?'Not chosen':l.gst.treatment==='taxable'?l.gst.rate===undefined?'Rate missing':l.gst.rate+'%':treatmentNames[l.gst.treatment]; }
}

@Component({
  selector:'bill-totals',standalone:true,changeDetection:ChangeDetectionStrategy.Eager,
  template:`<dl class="totals">@for (row of rows;track row[0]) { <div><dt>{{row[0]}}</dt><dd>{{row[1]}}</dd></div> }
    <div class="final"><dt>Bill total</dt><dd>{{rupees(totals.totalMinor)}}</dd></div></dl>`
})
export class BillTotalsList {
  rows:[string,string][]=[];
  readonly rupees=signedRupees;
  private value!:BillTotals;
  get totals() { return this.value; }
  @Input({required:true}) set totals(t:BillTotals) {
    this.value=t;
    const taxes:[string,string][]=[['CGST',t.cgstMinor],['SGST',t.sgstMinor],['UTGST',t.utgstMinor],['IGST',t.igstMinor]];
    this.rows=[['Amount before discounts',signedRupees(t.grossMinor)],...(t.discountMinor==='0'?[]:[['Discounts',signedRupees('-'+t.discountMinor)] as [string,string]]),
      ['Amount before GST',signedRupees(t.taxableMinor)],...taxes.filter(([,v])=>v!=='0').map(([k,v]):[string,string]=>[k,signedRupees(v)]),
      ...(t.roundOffMinor?[['Round-off',signedRupees(t.roundOffMinor)] as [string,string]]:[])];
  }
}

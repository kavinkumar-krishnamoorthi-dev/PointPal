import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';
import { Customer, CustomerInput, CustomerPatch, CustomersApi, Warning } from '../../core/customers/customers-api';
import { INDIAN_STATES } from '../../core/settings/states';
import { DirectoryMemory, describe, labels, message } from './shared';
import { Block, blocks, changes, customerForm, fields, populate, serialize, validate } from './profile';
import { RecordEditor } from '../records/editor';
import { Field } from '../records/field';

@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule,Field],
  templateUrl:'./record-page.html',changeDetection:ChangeDetectionStrategy.Eager
})
export class RecordPage extends RecordEditor<Customer,CustomerInput,CustomerPatch,Warning> {
  readonly memory=inject(DirectoryMemory);
  protected readonly api=inject(CustomersApi);
  protected readonly noun='customer';
  protected readonly restoreNote='Make this customer active again. You will review any duplicate matches before restoring.';
  readonly form=customerForm();
  readonly labels=labels;
  readonly fields=fields;
  readonly groups=[['customerKind','phone','email','registrationType','gstin','stateCode'],blocks,['preferredPriceTier','creditDays','notes']] as const;
  readonly blocks=blocks;
  readonly enabled=new Set<Block>();
  readonly describe=describe;
  readonly states={'':'Choose state',...Object.fromEntries(Object.entries(INDIAN_STATES)
    .sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,k+' · '+v]))};
  readonly addressFields={line1:'Address line 1',line2:'Address line 2',city:'City',stateCode:'State',postalCode:'PIN code'};
  readonly parts=Object.keys(this.addressFields) as (keyof typeof this.addressFields)[];
  readonly kinds={'':'Not specified',individual:'Individual',business:'Business'};
  readonly tiers={'':'Use business default',retail:'Retail',wholesale:'Wholesale'};
  readonly registrations={unregistered:'Unregistered',regular:'Regular GST'};

  constructor() { super(); this.start(); }
  protected override editable(row:Customer) { return row.active && row.registrationType!=='composition'; }
  protected check() { return validate(this.form,this.enabled); }
  protected serialize() { return serialize(this.form,this.enabled); }
  protected changes(row:Customer) { return changes(row,this.serialize()); }
  protected message(error:unknown) { return message(error); }
  protected fill(row?:Customer) {
    populate(this.form,row);
    this.enabled.clear();
    for (const k of blocks) if (row?.[k]) this.enabled.add(k);
  }
  protected matches(review:Warning) {
    const strong=review.level==='strong';
    return {title:strong?'Matching GSTIN':'Possible duplicates',review:{expiresAt:review.expiresAt,more:review.more,
      ...(strong?{acknowledge:'I checked the matching GSTIN and confirm these are separate customers.'}:{}),
      items:review.matches.map(m=>({id:m.id,name:m.name,active:m.active,
        detail:[m.fields.map(k=>labels[k]).join(', '),m.phoneHint,m.gstinHint].filter(Boolean).join(' ')}))}};
  }
  protected async confirmDraft(input:CustomerInput) {
    if (input.registrationType!=='unregistered' || !(this.form.controls.gstin.value || this.row?.gstin)) return true;
    return await this.ask({title:'Remove GSTIN?',message:'Unregistered customers cannot have a GSTIN. Saving will remove it.',action:'Remove and continue'})===true;
  }
  async toggle(block:Block) {
    if (this.enabled.has(block)) {
      if (await this.ask({title:'Remove '+labels[block].toLowerCase()+'?',message:'Saving will remove this address.',action:'Remove address'})!==true) return;
      this.enabled.delete(block);
      this.form.controls[block].reset();
    } else this.enabled.add(block);
    this.dirty=true;
  }
  async copy() {
    if (this.enabled.has('shippingAddress') && await this.ask({title:'Replace shipping address?',
      message:'Copy the current billing address once. Later edits stay independent.',action:'Replace shipping'})!==true) return;
    this.enabled.add('shippingAddress');
    this.form.controls.shippingAddress.setValue(this.form.controls.billingAddress.getRawValue());
    this.dirty=true;
  }
}

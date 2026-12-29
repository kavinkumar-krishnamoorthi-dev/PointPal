import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';
import { Supplier, SupplierInput, SupplierPatch, SuppliersApi, SupplierWarning } from '../../core/suppliers/suppliers-api';
import { RecordEditor } from '../records/editor';
import { Field } from '../records/field';
import { addressFields, addressParts, states } from '../records/party';
import { DirectoryMemory, describe, labels, message, rupees } from './shared';
import { changes, fields, populate, serialize, supplierForm, validate } from './profile';

@Component({
  standalone:true,imports:[RouterLink,ReactiveFormsModule,MatButtonModule,Field],
  templateUrl:'./record-page.html',changeDetection:ChangeDetectionStrategy.Eager
})
export class RecordPage extends RecordEditor<Supplier,SupplierInput,SupplierPatch,SupplierWarning> {
  readonly memory=inject(DirectoryMemory);
  protected readonly api=inject(SuppliersApi);
  protected readonly noun='supplier';
  protected readonly restoreNote='Make this supplier active again. You will review any duplicate matches before restoring.';
  readonly form=supplierForm();
  readonly labels=labels;
  readonly fields=fields;
  readonly groups=[['phone','email','registrationType','gstin','stateCode','address'],['paymentDays','notes']] as const;
  readonly describe=describe;
  readonly rupees=rupees;
  readonly states=states;
  readonly addressFields=addressFields;
  readonly parts=addressParts;
  readonly registrations={unregistered:'Unregistered',regular:'Regular GST',composition:'Composition'};
  withAddress=false;

  constructor() { super(); this.start(); }
  get registered() { return this.form.controls.registrationType.value!=='unregistered'; }
  protected check() { return validate(this.form,this.withAddress); }
  protected serialize() { return serialize(this.form,this.withAddress); }
  protected changes(row:Supplier) { return changes(row,this.serialize()); }
  protected message(error:unknown) { return message(error); }
  protected fill(row?:Supplier) {
    populate(this.form,row);
    this.withAddress=!!row?.address;
  }
  protected matches(review:SupplierWarning) {
    const strong=review.level==='strong';
    return {title:strong?'Matching GSTIN':'Possible duplicates',review:{expiresAt:review.expiresAt,more:review.more,
      ...(strong?{acknowledge:'I checked the matching GSTIN and confirm these are separate suppliers.'}:{}),
      items:review.matches.map(m=>({id:m.id,name:m.name,active:m.active,
        detail:[m.fields.map(k=>labels[k]).join(', '),m.phoneHint,m.gstinHint].filter(Boolean).join(' ')}))}};
  }
  protected async confirmDraft(input:SupplierInput) {
    if (input.registrationType!=='unregistered' || !(this.form.controls.gstin.value || this.row?.gstin)) return true;
    return await this.ask({title:'Remove GSTIN?',message:'Unregistered suppliers cannot have a GSTIN. Saving will remove it.',action:'Remove and continue'})===true;
  }
  async toggleAddress() {
    if (this.withAddress) {
      if (await this.ask({title:'Remove address?',message:'Saving will remove this address.',action:'Remove address'})!==true) return;
      this.form.controls.address.reset();
    }
    this.withAddress=!this.withAddress;
    this.dirty=true;
  }
}

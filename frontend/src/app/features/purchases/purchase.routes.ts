import { ChangeDetectionStrategy, Component, effect, inject, ViewEncapsulation } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { RouterOutlet, Routes } from '@angular/router';
import { BillPage } from './bill-page';
import { CommandPage } from './command-page';
import { EditPage } from './edit-page';
import { Directory } from './page';
import { ReviewPage } from './review-page';
import { PurchaseMemory } from './shared';

@Component({
  selector:'pp-purchases',standalone:true,imports:[RouterOutlet],providers:[PurchaseMemory],
  encapsulation:ViewEncapsulation.None,styleUrl:'./purchases.scss',changeDetection:ChangeDetectionStrategy.Eager,
  template:`@if (memory.live()) { <router-outlet /> }
    @else { <p role="alert" class="notice error">Purchase access is unavailable.</p> }`
})
class Purchases {
  readonly memory=inject(PurchaseMemory);
  private readonly dialogs=inject(MatDialog);
  constructor() {
    effect(()=>{
      if (!this.memory.live()) {
        this.memory.clear();
        for (const ref of this.dialogs.openDialogs) if (ref.id.startsWith('purchase-')) ref.close();
      }
    });
  }
}
const leave=[(page:CommandPage|null)=>page?.canLeave() ?? true];
export const purchaseRoutes:Routes=[{path:'',component:Purchases,children:[
  {path:'',pathMatch:'full',component:Directory},
  {path:'new',component:EditPage,canDeactivate:leave},
  {path:':id/edit',component:EditPage,canDeactivate:leave},
  {path:':id/review',component:ReviewPage,canDeactivate:leave},
  {path:':id',component:BillPage,canDeactivate:leave}
]}];

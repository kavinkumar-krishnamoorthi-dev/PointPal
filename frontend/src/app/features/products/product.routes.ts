import { Component, effect, inject, ViewEncapsulation, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet, Routes } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { ProductMemory } from './shared';
import { Directory } from './page';
import { RecordPage } from './record-page';
import { Activity } from './activity';

@Component({
  selector:'pp-products', standalone:true, imports:[RouterOutlet], providers:[ProductMemory],
  encapsulation:ViewEncapsulation.None, styleUrl:'./products.scss', changeDetection:ChangeDetectionStrategy.Eager,
  template:`@if (memory.live()) { <router-outlet /> }
    @else { <p role="alert" class="notice error">Product access is unavailable.</p> }`
})
class Products {
  readonly memory=inject(ProductMemory);
  private readonly dialogs=inject(MatDialog);
  constructor() {
    effect(()=>{
      if (!this.memory.live()) {
        this.memory.clear();
        for (const ref of this.dialogs.openDialogs) if (ref.id.startsWith('product-')) ref.close();
      }
    });
  }
}
// Fixed paths come before :id.
const leave=[(page:RecordPage|null)=>page?.canLeave() ?? true];
export const productRoutes:Routes=[{path:'',component:Products,children:[
  {path:'',pathMatch:'full',component:Directory},
  {path:'new',component:RecordPage,data:{mode:'create'},canDeactivate:leave},
  {path:':id/edit',component:RecordPage,data:{mode:'edit'},canDeactivate:leave},
  {path:':id/activity',component:Activity},
  {path:':id',component:RecordPage,data:{mode:'detail'},canDeactivate:leave}
]}];

import { Component, effect, inject, ViewEncapsulation, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet, Routes } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { DirectoryMemory } from './shared';
import { Directory } from './page';
import { RecordPage } from './record-page';
import { Activity } from './activity';
import { Transactions } from './transactions';

@Component({
  selector:'pp-suppliers', standalone:true, imports:[RouterOutlet], providers:[DirectoryMemory],
  encapsulation:ViewEncapsulation.None, styleUrl:'./suppliers.scss', changeDetection:ChangeDetectionStrategy.Eager,
  template:`@if (memory.live()) { <router-outlet /> }
    @else { <p role="alert" class="notice error">Supplier access is unavailable.</p> }`
})
class Suppliers {
  readonly memory=inject(DirectoryMemory);
  private readonly dialogs=inject(MatDialog);
  constructor() {
    effect(()=>{
      if (!this.memory.live()) {
        this.memory.clear();
        for (const ref of this.dialogs.openDialogs) if (ref.id.startsWith('supplier-')) ref.close();
      }
    });
  }
}
// Identity loss removes the outlet immediately, before the shell redirect completes.
const leave = [(page:RecordPage|null)=>page?.canLeave() ?? true];
export const supplierRoutes:Routes=[{path:'',component:Suppliers,children:[
  {path:'',pathMatch:'full',component:Directory},
  {path:'new',component:RecordPage,data:{mode:'create'},canDeactivate:leave},
  {path:':id/edit',component:RecordPage,data:{mode:'edit'},canDeactivate:leave},
  {path:':id/activity',component:Activity},
  {path:':id/transactions',component:Transactions},
  {path:':id',component:RecordPage,data:{mode:'detail'},canDeactivate:leave}
]}];

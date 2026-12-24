import { Component, effect, inject, ViewEncapsulation, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet, Routes } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { DirectoryMemory } from './shared';
import { Directory } from './page';
import { RecordPage } from './record-page';
import { Activity } from './activity';

@Component({
  selector:'pp-customers', standalone:true, imports:[RouterOutlet], providers:[DirectoryMemory],
  encapsulation:ViewEncapsulation.None, styleUrl:'./customers.scss', changeDetection:ChangeDetectionStrategy.Eager,
  template:`@if (memory.live()) { <router-outlet /> }
    @else { <p role="alert" class="notice error">Customer access is unavailable.</p> }`
})
class Customers {
  readonly memory=inject(DirectoryMemory);
  private readonly dialogs=inject(MatDialog);
  constructor() {
    effect(()=>{
      if (!this.memory.live()) {
        this.memory.clear();
        for (const ref of this.dialogs.openDialogs) if (ref.id.startsWith('customer-')) ref.close();
      }
    });
  }
}
// Identity loss removes the outlet immediately, before the shell redirect completes.
const leave = [(page:RecordPage|null)=>page?.canLeave() ?? true];
export const customerRoutes:Routes=[{path:'',component:Customers,children:[
  {path:'',pathMatch:'full',component:Directory},
  {path:'new',component:RecordPage,data:{mode:'create'},canDeactivate:leave},
  {path:':id/edit',component:RecordPage,data:{mode:'edit'},canDeactivate:leave},
  {path:':id/activity',component:Activity},
  {path:':id',component:RecordPage,data:{mode:'detail'},canDeactivate:leave}
]}];

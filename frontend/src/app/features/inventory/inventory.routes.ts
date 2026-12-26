import { ChangeDetectionStrategy, Component, effect, inject, ViewEncapsulation } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { RouterOutlet, Routes } from '@angular/router';
import { Alerts, Directory } from './directory';
import { EntryPage } from './entry-page';
import { History } from './history';
import { InventoryMemory } from './shared';
import { StockPage } from './stock-page';

@Component({
  selector:'pp-inventory',standalone:true,imports:[RouterOutlet],providers:[InventoryMemory],
  encapsulation:ViewEncapsulation.None,styleUrl:'./inventory.scss',changeDetection:ChangeDetectionStrategy.Eager,
  template:`@if (memory.live()) { <router-outlet /> }
    @else { <p role="alert" class="notice error">Inventory access is unavailable.</p> }`
})
class Inventory {
  readonly memory=inject(InventoryMemory);
  private readonly dialogs=inject(MatDialog);
  constructor() {
    effect(()=>{
      if (!this.memory.live()) {
        this.memory.clear();
        for (const ref of this.dialogs.openDialogs) if (ref.id.startsWith('inventory-')) ref.close();
      }
    });
  }
}
export const inventoryRoutes:Routes=[{path:'',component:Inventory,children:[
  {path:'',pathMatch:'full',component:Directory},
  {path:'alerts',component:Alerts},
  {path:'history',component:History},
  {path:'products/:id',component:StockPage},
  {path:'products/:id/entry',component:EntryPage,canDeactivate:[(page:EntryPage|null)=>page?.canLeave() ?? true]}
]}];

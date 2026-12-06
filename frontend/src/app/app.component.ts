import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
@Component({selector:'app-root',standalone:true,imports:[RouterLink,RouterLinkActive,RouterOutlet],template:`<header>PointPal <small>Development foundation</small></header><div class="layout"><nav aria-label="Modules">@for (item of modules; track item) {<a [routerLink]="item" routerLinkActive="active">{{item}}</a>}</nav><main><router-outlet /></main></div>`})
export class AppComponent {modules=["auth", "dashboard", "customers", "suppliers", "products", "sales", "purchases", "inventory", "expenses", "reports", "settings"];}

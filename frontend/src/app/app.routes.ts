import { Routes } from "@angular/router";
export const routes: Routes = [{path:"",redirectTo:"dashboard",pathMatch:"full"},
{path:"auth",loadComponent:()=>import("./features/auth/page").then(x=>x.Page)},
{path:"dashboard",loadComponent:()=>import("./features/dashboard/page").then(x=>x.Page)},
{path:"customers",loadComponent:()=>import("./features/customers/page").then(x=>x.Page)},
{path:"suppliers",loadComponent:()=>import("./features/suppliers/page").then(x=>x.Page)},
{path:"products",loadComponent:()=>import("./features/products/page").then(x=>x.Page)},
{path:"sales",loadComponent:()=>import("./features/sales/page").then(x=>x.Page)},
{path:"purchases",loadComponent:()=>import("./features/purchases/page").then(x=>x.Page)},
{path:"inventory",loadComponent:()=>import("./features/inventory/page").then(x=>x.Page)},
{path:"expenses",loadComponent:()=>import("./features/expenses/page").then(x=>x.Page)},
{path:"reports",loadComponent:()=>import("./features/reports/page").then(x=>x.Page)},
{path:"settings",loadComponent:()=>import("./features/settings/page").then(x=>x.Page)},
{path:"**",redirectTo:"dashboard"}];
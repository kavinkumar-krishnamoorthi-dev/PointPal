import { Module, Controller, Get } from "@nestjs/common";
import { AuthModule } from "./modules/auth/auth.module";
import { DashboardModule } from "./modules/dashboard/dashboard.module";
import { CustomersModule } from "./modules/customers/customers.module";
import { SuppliersModule } from "./modules/suppliers/suppliers.module";
import { ProductsModule } from "./modules/products/products.module";
import { SalesModule } from "./modules/sales/sales.module";
import { PurchasesModule } from "./modules/purchases/purchases.module";
import { InventoryModule } from "./modules/inventory/inventory.module";
import { ExpensesModule } from "./modules/expenses/expenses.module";
import { ReportsModule } from "./modules/reports/reports.module";
import { SettingsModule } from "./modules/settings/settings.module";
@Controller("health")
class HealthController { @Get() health(){return {message:"PointPal API foundation alive"};} }
@Module({imports:[AuthModule,DashboardModule,CustomersModule,SuppliersModule,ProductsModule,SalesModule,PurchasesModule,InventoryModule,ExpensesModule,ReportsModule,SettingsModule],controllers:[HealthController]})
export class AppModule {}

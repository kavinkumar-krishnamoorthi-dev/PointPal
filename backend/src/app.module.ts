import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { ConnectionModule } from "./database/connection-lifecycle";
import { pointpalConfig } from "./config/provider";
import { TrustedOriginGuard, ApiErrorFilter, AvailabilityInterceptor } from "./common/http";
import { AccessJwtGuard, AuthorizationGuard } from "./common/authorization.guard";
import { HealthController } from "./database/health.controller";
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
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [pointpalConfig], ignoreEnvFile: true }),
    ConnectionModule,
    AuthModule, DashboardModule, CustomersModule, SuppliersModule, ProductsModule, SalesModule,
    PurchasesModule, InventoryModule, ExpensesModule, ReportsModule, SettingsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: ApiErrorFilter },
    { provide: APP_INTERCEPTOR, useClass: AvailabilityInterceptor },
    { provide: APP_GUARD, useClass: AccessJwtGuard },
    { provide: APP_GUARD, useClass: AuthorizationGuard },
    { provide: APP_GUARD, useClass: TrustedOriginGuard },
  ],
})
export class AppModule {}

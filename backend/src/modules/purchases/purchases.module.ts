import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { InventoryModule } from '../inventory/inventory.module';
import { ProductsModule } from '../products/products.module';
import { SettingsModule } from '../settings/settings.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { PurchaseCommandService } from './purchase-command.service';
import { PurchaseEvaluation } from './purchase-evaluation.service';
import { PurchaseQueryService } from './purchase-query.service';
import { PurchaseRepository } from './purchase.repository';
import { PurchaseRequests, PurchasesController, SupplierPaymentsController, SupplierTransactionsController } from './purchases.controller';

@Module({
  imports:[DatabaseModule,AuthModule,SettingsModule,ProductsModule,InventoryModule,SuppliersModule],
  controllers:[PurchasesController,SupplierPaymentsController,SupplierTransactionsController],
  providers:[PurchaseRepository,PurchaseEvaluation,PurchaseCommandService,PurchaseQueryService,PurchaseRequests],
})
export class PurchasesModule {}

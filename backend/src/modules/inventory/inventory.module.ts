import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ProductsModule } from '../products/products.module';
import { SettingsModule } from '../settings/settings.module';
import { InventoryCommandService } from './inventory-command.service';
import { InventoryController } from './inventory.controller';
import { InventoryQueryService } from './inventory-query.service';
import { InventoryRepository } from './inventory.repository';
import { StockPosting } from './stock-posting.service';

@Module({
  imports:[DatabaseModule,AuthModule,SettingsModule,ProductsModule],
  controllers:[InventoryController],
  providers:[InventoryRepository,StockPosting,InventoryCommandService,InventoryQueryService],
})
export class InventoryModule {}

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';
import { ProductCommandService } from './product-command.service';
import { ProductQueryService } from './product-query.service';
import { ProductRepository } from './product.repository';
import { ProductsController } from './products.controller';

@Module({
  imports:[DatabaseModule,AuthModule,SettingsModule],
  controllers:[ProductsController],
  providers:[ProductRepository,ProductCommandService,ProductQueryService],
  exports:[ProductRepository],
})
export class ProductsModule {}

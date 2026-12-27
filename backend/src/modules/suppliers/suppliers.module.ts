import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { SupplierCommandService } from './supplier-command.service';
import { SupplierQueryService } from './supplier-query.service';
import { SupplierRepository } from './supplier.repository';
import { SuppliersController } from './suppliers.controller';

@Module({
  imports:[DatabaseModule,AuthModule],
  controllers:[SuppliersController],
  providers:[SupplierRepository,SupplierCommandService,SupplierQueryService],
})
export class SuppliersModule {}

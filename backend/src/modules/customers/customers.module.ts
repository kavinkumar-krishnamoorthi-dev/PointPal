import { Module } from "@nestjs/common";
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';
import { CustomersController } from './customers.controller';
import { CustomerCommandService } from './customer-command.service';
import { CustomerQueryService } from './customer-query.service';
import { CustomerRepository } from './customer.repository';

@Module({
  imports:[DatabaseModule,AuthModule,SettingsModule],
  controllers:[CustomersController],
  providers:[CustomerRepository,CustomerCommandService,CustomerQueryService],
  exports:[CustomerRepository],
})
export class CustomersModule {}

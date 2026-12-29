import { CustomerDefaults } from './customer-defaults.service';
import { ProductTax } from './product-tax.service';
import { ShopDetails } from './shop-details.service';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { SettingsVerificationService } from '../auth/settings-verification.service';
import { SettingsController } from './settings.controller';
import { SettingsRepository } from './settings.repository';
import { SettingsQueryService } from './query.service';
import { SettingsMutationService } from './mutation.service';
import { NumberingService } from './numbering.service';
import { ReceiptService } from './receipt.service';
import { SettingsAuditService } from './audit.service';
import { OutletService } from './outlet.service';
import { FinancialService } from './financial.service';
import { RegistrationService } from './registration.service';
import { TaxRateService } from './tax-rate.service';
import { ProfileService } from './profile.service';
import { Decoder } from '../attachments/decoder';
import { PrivateStore, LocalPrivateStore } from '../attachments/private-store';
import { AssetService } from './asset.service';
import { AssetRepository } from './asset.repository';
import { PaymentCrypto } from './payment-crypto.service';
import { PaymentService } from './payment.service';
import { InvoiceService } from './invoice.service';

@Module({
  imports:[AuthModule, DatabaseModule],
  controllers:[SettingsController],
  exports:[CustomerDefaults, ProductTax, ShopDetails],
  providers:[CustomerDefaults, ProductTax, ShopDetails, SettingsRepository, SettingsQueryService, SettingsMutationService, SettingsVerificationService,
    SettingsAuditService, ReceiptService, ProfileService, OutletService, FinancialService, RegistrationService,
    NumberingService, TaxRateService, AssetService, AssetRepository, Decoder,
    PaymentCrypto, PaymentService, InvoiceService,
    { provide:PrivateStore, useClass:LocalPrivateStore }],
})
export class SettingsModule {}

import { AccountController, ActivityController } from './account.controller';
import { AccountService } from './account.service';
﻿import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { RequestThrottling } from '../../common/throttling';
import { AccessTokenService, PasswordService } from './security';
import { AuthMailModule } from './mail';
import { DatabaseModule } from '../../database/database.module';
import { RegistrationController, SignupRequestGuard } from './registration.controller';
import { SignupService } from './signup.service';
import { OnboardingService } from './onboarding.service';
import { VerificationController, PublicAuthRequestGuard } from './verification.controller';
import { VerificationService } from './verification.service';
import { AuthEmailQueue, AuthEmailWorker } from './auth-email-worker';

import { SessionController, LoginIpGuard, RefreshCookie } from './session.controller';
import { SessionService } from './session.service';
import { SessionIdentity } from './session-identity';
import { LoginFailures } from './login-failures';

import { RecoveryController } from './recovery.controller';
import { RecoveryService } from './recovery.service';

@Module({
  imports: [JwtModule.register({}), ThrottlerModule.forRoot([]), AuthMailModule, DatabaseModule],
  controllers: [RegistrationController, VerificationController, SessionController, RecoveryController, AccountController, ActivityController],
  providers: [AccessTokenService, PasswordService, RequestThrottling, SignupRequestGuard, SignupService, OnboardingService, VerificationService, PublicAuthRequestGuard, AuthEmailQueue, AuthEmailWorker, SessionService, SessionIdentity, LoginFailures, LoginIpGuard, RefreshCookie, RecoveryService, AccountService],
  exports: [SessionService, AccessTokenService, PasswordService, RequestThrottling, AuthMailModule],
})
export class AuthModule {}

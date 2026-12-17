import { Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, HttpCode, Inject, Injectable, Post, Req, UseGuards } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { ContextRequest, Public } from '../../common/http';
import { RequestThrottling } from '../../common/throttling';
import { pointpalConfig } from '../../config/provider';
import { OnboardingCompletionDto, SignupDto } from './registration.dto';
import { SignupService } from './signup.service';
import { AccountPermissions, AuthenticatedContext, CurrentAuth, Permission } from "../../common/authorization-policy";
import { OnboardingService } from './onboarding.service';

@Injectable()
export class SignupRequestGuard implements CanActivate {
  constructor(private readonly throttling: RequestThrottling, @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<ContextRequest>();
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== this.config.trustedOrigin) throw new ForbiddenException();
    await this.throttling.consume('signupIp', req.ip ?? req.socket.remoteAddress ?? 'unknown');
    return true;
  }
}

@Controller('auth')
export class RegistrationController {
  constructor(private readonly signupService: SignupService, private readonly onboarding: OnboardingService) {}

  @Public()
  @UseGuards(SignupRequestGuard)
  @Post('signup')
  @HttpCode(200)
  signup(@Body() input: SignupDto, @Req() req: ContextRequest) {
    return this.signupService.signup(input, req.pointpal.correlationId);
  }

  @AccountPermissions(Permission.AuthOnboardingRead)
  @Get('onboarding')
  status(@CurrentAuth() actor: AuthenticatedContext) {
    return this.onboarding.status(actor);
  }

  @AccountPermissions(Permission.AuthOnboardingComplete)
  @Post('onboarding/complete')
  @HttpCode(200)
  complete(@Body() input: OnboardingCompletionDto, @CurrentAuth() actor: AuthenticatedContext) {
    return this.onboarding.complete(actor, input);
  }
}

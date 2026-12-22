import { BadRequestException, Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, HttpCode, Inject, Injectable, Post, Req, UseGuards } from '@nestjs/common';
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

// Check raw keys before class transformation can discard prototype-shaped fields.
@Injectable()
export class OnboardingInputGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const body = context.switchToHttp().getRequest<ContextRequest>().body;
    const allowed = ['templateId', 'paper', 'version', 'terms'];
    if (!body?.template || typeof body.template !== 'object' || Array.isArray(body.template)
      || Object.keys(body.template).some(k => !allowed.includes(k))
      || [body,body.address,body.outletAddress].some(o => o && Object.keys(o).some(k =>
        ['constructor','__proto__','prototype'].includes(k) || k.startsWith('$') || k.includes('.')))) {
      throw new BadRequestException();
    }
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
  @UseGuards(OnboardingInputGuard)
  @Post('onboarding/complete')
  @HttpCode(200)
  complete(@Body() input: OnboardingCompletionDto, @CurrentAuth() actor: AuthenticatedContext) {
    return this.onboarding.complete(actor, input);
  }
}

import { Body, CanActivate, Controller, ExecutionContext, ForbiddenException, HttpCode, Inject, Injectable, Post, Req, SetMetadata, UseGuards } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigType } from '@nestjs/config';
import { Transform } from 'class-transformer';
import { IsEmail, Matches } from 'class-validator';
import { ContextRequest, EmailTokenAuthenticated, Public } from '../../common/http';
import { RequestThrottling } from '../../common/throttling';
import { pointpalConfig } from '../../config/provider';
import { normalizeEmail } from './signup.service';
import { VerificationService } from './verification.service';
import { OPAQUE_TOKEN_FORMAT } from './security';

export class VerifyEmailDto {
  @Matches(OPAQUE_TOKEN_FORMAT)
  token!: string;
}

export class AuthEmailDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsEmail({ allow_utf8_local_part: false })
  email!: string;
}

type IpPolicy = 'verifyIp' | 'resendIp' | 'forgotIp' | 'resetIp';
const verificationIpPolicy = Symbol('verificationIpPolicy');
export const PublicAuthIpPolicy = (policy: IpPolicy) => SetMetadata(verificationIpPolicy, policy);

@Injectable()
export class PublicAuthRequestGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly throttling: RequestThrottling,
    @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>,
  ) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<ContextRequest>();
    const origin = req.headers.origin;
    if (origin !== undefined && origin !== this.config.trustedOrigin) throw new ForbiddenException();
    const policy = this.reflector.get<IpPolicy>(verificationIpPolicy, context.getHandler());
    await this.throttling.consume(policy, req.ip ?? req.socket.remoteAddress ?? 'unknown');
    return true;
  }
}

@Controller('auth')
@UseGuards(PublicAuthRequestGuard)
export class VerificationController {
  constructor(
    private readonly service: VerificationService,
    private readonly throttling: RequestThrottling,
  ) {}

  @EmailTokenAuthenticated()
  @Post('verify-email')
  @PublicAuthIpPolicy('verifyIp')
  @HttpCode(200)
  async verify(@Body() body: VerifyEmailDto, @Req() req: ContextRequest) {
    return this.service.verify(body.token, req.pointpal.correlationId);
  }

  @Public()
  @Post('resend-verification')
  @PublicAuthIpPolicy('resendIp')
  @HttpCode(200)
  async resend(@Body() body: AuthEmailDto, @Req() req: ContextRequest) {
    await this.throttling.consume('resendAccount', normalizeEmail(body.email));
    return this.service.resend(body.email, req.pointpal.correlationId);
  }
}

import { Body, Controller, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { IsString, Length, Matches } from 'class-validator';
import { Response } from 'express';
import { ContextRequest, EmailTokenAuthenticated, Public } from '../../common/http';
import { RequestThrottling } from '../../common/throttling';
import { RecoveryService } from './recovery.service';
import { RefreshCookie } from './session.controller';
import { OPAQUE_TOKEN_FORMAT } from './security';
import { normalizeEmail } from './signup.service';
import { PublicAuthIpPolicy, PublicAuthRequestGuard, AuthEmailDto } from './verification.controller';

export class ResetPasswordDto {
  @Matches(OPAQUE_TOKEN_FORMAT)
  token!: string;

  @IsString() @Length(12, 128)
  newPassword!: string;
}

@Controller('auth')
@UseGuards(PublicAuthRequestGuard)
export class RecoveryController {
  constructor(private readonly recovery: RecoveryService, private readonly throttle: RequestThrottling, private readonly cookies: RefreshCookie) {}

  @Public()
  @Post('forgot-password')
  @PublicAuthIpPolicy('forgotIp')
  @HttpCode(200)
  async forgot(@Body() input: AuthEmailDto, @Req() req: ContextRequest) {
    await this.throttle.consume('forgotAccount', normalizeEmail(input.email));
    return this.recovery.requestReset(input.email, req.pointpal.correlationId);
  }

  @EmailTokenAuthenticated()
  @Post('reset-password')
  @PublicAuthIpPolicy('resetIp')
  @HttpCode(200)
  async reset(@Body() input: ResetPasswordDto, @Req() req: ContextRequest, @Res({ passthrough: true }) res: Response) {
    const result = await this.recovery.reset(input.token, input.newPassword, req.pointpal.correlationId, this.cookies.read(req));
    if (result.clearCookie) this.cookies.clear(res);
    return result.body;
  }
}

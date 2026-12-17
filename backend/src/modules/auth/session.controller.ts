import { BadRequestException, Body, CanActivate, Controller, ExecutionContext, HttpCode, Inject, Injectable, Post, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Response } from 'express';
import { ContextRequest, CookieAuthenticated, CookieCsrf, Public } from '../../common/http';
import { RequestThrottling } from '../../common/throttling';
import { pointpalConfig } from '../../config/provider';
import { LoginFailures } from './login-failures';
import { SessionService } from './session.service';
import { normalizeEmail } from './signup.service';

export class LoginDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsEmail({ allow_utf8_local_part: false })
  email!: string;

  @IsString() @IsNotEmpty() @MaxLength(128)
  password!: string;
}

function connectionIp(req: ContextRequest) {
  return req.ip ?? req.socket.remoteAddress ?? 'unknown';
}

@Injectable()
export class LoginIpGuard implements CanActivate {
  constructor(private readonly throttle: RequestThrottling) {}
  async canActivate(context: ExecutionContext) {
    await this.throttle.consume('loginIp', connectionIp(context.switchToHttp().getRequest<ContextRequest>()));
    return true;
  }
}

@Injectable()
export class RefreshCookie {
  constructor(@Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>) {}

  read(req: ContextRequest) {
    const value = req.cookies?.[this.config.cookie.name];
    return typeof value === 'string' ? value : undefined;
  }

  write(res: Response, token: string, expiresAt: Date) {
    const { name, ...options } = this.config.cookie;
    res.cookie(name, token, { ...options, expires: expiresAt });
  }

  clear(res: Response) {
    const { name, ...options } = this.config.cookie;
    res.clearCookie(name, options);
  }
}

@Controller('auth')
@CookieCsrf()
export class SessionController {
  constructor(
    private readonly sessions: SessionService,
    private readonly cookies: RefreshCookie,
    private readonly failures: LoginFailures,
    private readonly throttle: RequestThrottling,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @UseGuards(LoginIpGuard)
  async login(@Body() input: LoginDto, @Req() req: ContextRequest, @Res({ passthrough: true }) res: Response) {
    const issued = await this.failures.check(normalizeEmail(input.email),
      () => this.sessions.login(input.email, input.password, req.pointpal.correlationId));
    this.cookies.write(res, issued.token, issued.expiresAt);
    return issued.body;
  }

  @CookieAuthenticated()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: ContextRequest, @Res({ passthrough: true }) res: Response) {
    await this.throttle.consume('refreshIp', connectionIp(req));
    this.requireCookieOnly(req);
    try {
      const issued = await this.sessions.refresh(this.cookies.read(req), req.pointpal.correlationId);
      this.cookies.write(res, issued.token, issued.expiresAt);
      return issued.body;
    } catch (error) {
      if (error instanceof UnauthorizedException) this.cookies.clear(res);
      throw error;
    }
  }

  @CookieAuthenticated()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: ContextRequest, @Res({ passthrough: true }) res: Response) {
    this.requireCookieOnly(req);
    try {
      const result = await this.sessions.logout(this.cookies.read(req), req.pointpal.correlationId);
      this.cookies.clear(res);
      return result;
    } catch (error) {
      if (error instanceof UnauthorizedException) this.cookies.clear(res);
      throw error;
    }
  }

  private requireCookieOnly(req: ContextRequest) {
    if (Object.keys(req.query).length || (req.body !== undefined && (
      !req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).length
    ))) throw new BadRequestException();
  }
}

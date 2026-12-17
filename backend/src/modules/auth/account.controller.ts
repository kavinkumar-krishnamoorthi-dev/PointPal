import { Body, Controller, Get, Header, HttpCode, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { Response } from 'express';
import { AccountPermissions, AuthenticatedContext, CurrentAuth, Permission } from '../../common/authorization-policy';
import { ContextRequest, CookieCsrf } from '../../common/http';
import { RequestThrottling } from '../../common/throttling';
import { AccountService } from './account.service';
import { RefreshCookie } from './session.controller';

export class ProfilePatchDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @IsNotEmpty() @MaxLength(200)
  name!: string;

  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER)
  version!: number;
}

export class ChangePasswordDto {
  @IsString() @IsNotEmpty() @MaxLength(128)
  currentPassword!: string;

  @IsString() @Length(12, 128)
  newPassword!: string;
}

export class ActivityQueryDto {
  @IsOptional() @Length(24, 24) @Matches(/^[0-9a-f]{24}$/)
  cursor?: string;

  @Transform(({ value }) => typeof value === 'string' && /^[1-9][0-9]{0,2}(?![\s\S])/.test(value) ? Number(value) : value)
  @IsInt() @Min(1) @Max(100)
  limit = 25;
}

@Controller('auth')
export class AccountController {
  constructor(private readonly accounts: AccountService, private readonly throttle: RequestThrottling, private readonly cookies: RefreshCookie) {}

  @Get('profile')
  @AccountPermissions(Permission.AuthAccountRead)
  profile(@CurrentAuth() actor: AuthenticatedContext) { return this.accounts.profile(actor); }

  @Patch('profile')
  @AccountPermissions(Permission.AuthAccountWrite)
  update(@CurrentAuth() actor: AuthenticatedContext, @Body() input: ProfilePatchDto) {
    return this.accounts.update(actor, input.name, input.version);
  }

  @Post('change-password')
  @HttpCode(200)
  @CookieCsrf()
  @AccountPermissions(Permission.AuthAccountWrite)
  async changePassword(@CurrentAuth() actor: AuthenticatedContext, @Body() input: ChangePasswordDto,
    @Req() request: ContextRequest, @Res({ passthrough: true }) response: Response) {
    await this.throttle.consume('changePasswordIp', request.ip ?? request.socket.remoteAddress ?? 'unknown');
    const result = await this.accounts.changePassword(actor, input.currentPassword, input.newPassword);
    this.cookies.clear(response);
    return result;
  }
}

@Controller('audit')
export class ActivityController {
  constructor(private readonly accounts: AccountService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @AccountPermissions(Permission.AuthAccountRead)
  list(@CurrentAuth() actor: AuthenticatedContext, @Query() query: ActivityQueryDto) {
    return this.accounts.activity(actor, query.limit, query.cursor);
  }
}

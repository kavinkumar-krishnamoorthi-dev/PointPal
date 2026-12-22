import { Controller, Delete, ForbiddenException, Get, HttpCode, Inject, Patch, Post, Put, Req, StreamableFile, UnsupportedMediaTypeException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { BusinessPermissions, CurrentAuth, Permission } from '../../common/authorization-policy';
import { ContextRequest, SettingsError } from '../../common/http';
import { parseNumbering } from './numbering';
import { readImage } from '../attachments/upload';
import { AssetService } from './asset.service';
import { pointpalConfig } from '../../config/provider';
import { SettingsVerificationService } from '../auth/settings-verification.service';
import { SettingsAuditService } from './audit.service';
import { SettingsMutationService } from './mutation.service';
import { SettingsQueryService } from './query.service';
import { TaxRateService } from './tax-rate.service';
import { parseRate, parseRateFilter, parseRetirement } from './tax-rate.dto';
import { Actor } from './settings.repository';
import { parseAudit, parseVerification, receiptKey, valid } from './settings.dto';

@Controller('settings')
export class SettingsController {
  constructor(@Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>,
    private readonly rates: TaxRateService, private readonly assets:AssetService,
    private readonly queries: SettingsQueryService, private readonly mutations: SettingsMutationService,
    private readonly verification: SettingsVerificationService, private readonly audit: SettingsAuditService) {}

  private check(req: ContextRequest, allowQuery = false) {
    if (req.headers.origin !== undefined && req.headers.origin !== this.config.trustedOrigin) throw new ForbiddenException();
    valid(!Object.keys(req.headers).some(k => /^(?:x-)?(?:pointpal-)?(?:tenant|outlet|actor|user|membership|role)(?:-?id)?$/i.test(k)));
    if (!allowQuery) valid(!Object.keys(req.query).length);
    if (req.method === 'PUT') {
      if (!req.is('multipart/form-data')) throw new UnsupportedMediaTypeException();
    } else if (req.method === 'POST' || req.method === 'PATCH') {
      if (!req.is('application/json')) throw new UnsupportedMediaTypeException();
    } else valid(req.body === undefined || !Object.keys(req.body ?? {}).length);
  }

  private grant(req: ContextRequest) {
    const grant = req.headers['settings-grant'];
    valid(grant === undefined || (typeof grant === 'string' && /^[A-Za-z0-9_-]{43}$/.test(grant)));
    return grant;
  }

  @BusinessPermissions(Permission.SettingsRead)
  @Get()
  get(@CurrentAuth() actor: Actor, @Req() req: ContextRequest) {
    this.check(req);
    const key = req.headers['settings-receipt-key'];
    return this.queries.get(actor,key === undefined ? undefined : receiptKey(key));
  }

  @BusinessPermissions(Permission.SettingsWrite)
  @Patch()
  change(@CurrentAuth() actor: Actor, @Req() req: ContextRequest) {
    this.check(req);
    return this.mutations.execute(actor,req.headers['idempotency-key'],req.body,this.grant(req));
  }

  @BusinessPermissions(Permission.SettingsWrite)
  @Patch('numbering')
  @HttpCode(200)
  numbering(@CurrentAuth() actor: Actor, @Req() req: ContextRequest) {
    this.check(req);
    const grant = this.grant(req);
    if (!grant) throw new SettingsError('RECENT_PASSWORD_REQUIRED');
    return this.mutations.configureNumbering(actor,req.headers['idempotency-key'],parseNumbering(req.body),grant);
  }

  private asset(req:ContextRequest) {
    this.check(req);
    const kind = req.params.purpose;
    valid(kind === 'signature' || kind === 'logo');
    const grant = this.grant(req);
    valid(kind === 'signature' || grant === undefined);
    return {kind,grant} as const;
  }

  @BusinessPermissions(Permission.SettingsRead)
  @Get('assets/:purpose')
  @HttpCode(200)
  async image(@CurrentAuth() actor:Actor, @Req() req:ContextRequest) {
    const {kind,grant} = this.asset(req);
    const {bytes,mime} = await this.assets.get(actor,kind,grant);
    return new StreamableFile(bytes,{ type:mime, length:bytes.length, disposition:'inline' });
  }

  private editImage(actor:Actor,req:ContextRequest) {
    const {kind,grant} = this.asset(req);
    const revision = req.headers['settings-version'];
    valid(typeof revision === 'string' && /^[1-9]\d{0,15}$/.test(revision) && Number.isSafeInteger(Number(revision)));
    const upload = req.method === 'PUT' ? {ip:req.ip ?? req.socket.remoteAddress ?? 'unknown',
      read:() => readImage(req,kind)} : undefined;
    return this.assets.change(actor,kind,Number(revision),receiptKey(req.headers['idempotency-key']),grant,upload);
  }

  @BusinessPermissions(Permission.SettingsWrite)
  @Put('assets/:purpose')
  @HttpCode(200)
  putImage(@CurrentAuth() actor:Actor, @Req() req:ContextRequest) {
    return this.editImage(actor,req);
  }

  @BusinessPermissions(Permission.SettingsWrite)
  @Delete('assets/:purpose')
  @HttpCode(200)
  removeImage(@CurrentAuth() actor:Actor, @Req() req:ContextRequest) {
    return this.editImage(actor,req);
  }

  @BusinessPermissions(Permission.SettingsRead)
  @Get('tax-rates')
  list(@CurrentAuth() actor: Actor, @Req() req: ContextRequest) {
    this.check(req,true);
    return this.rates.page(actor,parseRateFilter(req.query));
  }

  @BusinessPermissions(Permission.SettingsWrite)
  @Post('tax-rates')
  @HttpCode(201)
  create(@CurrentAuth() actor: Actor, @Req() req: ContextRequest) {
    this.check(req);
    return this.mutations.rate(actor,req.headers['idempotency-key'],parseRate(req.body));
  }

  @BusinessPermissions(Permission.SettingsWrite)
  @Patch('tax-rates/:id')
  @HttpCode(200)
  retire(@CurrentAuth() actor: Actor, @Req() req: ContextRequest) {
    this.check(req);
    return this.mutations.rate(actor,req.headers['idempotency-key'],parseRetirement(req.params.id,req.body));
  }

  @BusinessPermissions(Permission.SettingsWrite)
  @Post('verify-password')
  @HttpCode(200)
  verify(@CurrentAuth() actor: Actor, @Req() req: ContextRequest) {
    this.check(req);
    return this.verification.issue(actor,parseVerification(req.body),req.ip ?? req.socket.remoteAddress ?? 'unknown');
  }

  @BusinessPermissions(Permission.SettingsRead)
  @Get('audit')
  history(@CurrentAuth() actor: Actor, @Req() req: ContextRequest) {
    this.check(req,true);
    return this.audit.page(actor,parseAudit(req.query));
  }
}

import { Controller, ForbiddenException, Get, HttpCode, Inject, Patch, Post, Req, UnsupportedMediaTypeException } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { BusinessPermissions, CurrentAuth, Permission } from '../../common/authorization-policy';
import { ContextRequest } from '../../common/http';
import { RequestThrottling } from '../../common/throttling';
import { pointpalConfig } from '../../config/provider';
import { receiptKey } from '../settings/settings.dto';
import { command, oid, Operation, reviewInput, valid } from './customer.dto';
import { Actor } from './customer.repository';
import { CustomerQueryService } from './customer-query.service';
import { CustomerCommandService } from './customer-command.service';

const read=Permission.CustomersRead,write=Permission.CustomersWrite;
@Controller('customers')
export class CustomersController {
  constructor(@Inject(pointpalConfig.KEY) private readonly config:ConfigType<typeof pointpalConfig>,
    private readonly throttle:RequestThrottling,private readonly queries:CustomerQueryService,
    private readonly commands:CustomerCommandService) {}

  private async check(actor:Actor,r:ContextRequest,kind:'browse'|'get'|'search'|'review'|'receipt'|Operation) {
    if(r.headers.origin!==undefined && r.headers.origin!==this.config.trustedOrigin) throw new ForbiddenException();
    valid(!Object.keys(r.headers).some(k=>/^(?:x-)?(?:pointpal-)?(?:tenant|outlet|actor|user|membership|role)(?:-?id)?$/i.test(k)));
    if(kind!=='browse') valid(!Object.keys(r.query).length);
    if(r.method==='POST'||r.method==='PATCH') {
      if(!r.is('application/json')) throw new UnsupportedMediaTypeException();
    } else valid(!r.headers['transfer-encoding'] && !Number(r.headers['content-length']) &&
      (r.body===undefined || (r.body && !Object.keys(r.body).length)));
    const proof=r.headers['customer-duplicate-confirmation'];
    valid(proof===undefined || (['create','update','restore'].includes(kind) &&
      typeof proof==='string' && /^[A-Za-z0-9_-]{22,1024}$/.test(proof)));
    if(kind!=='receipt') valid(r.headers['customer-receipt-key']===undefined);
    const mutate=['create','update','restore','archive','review'].includes(kind);
    if(!mutate) valid(r.headers['idempotency-key']===undefined);
    await this.throttle.consume(mutate?'customerWrite':'customerRead',actor.tenantId+':'+actor.userId);
    return proof;
  }

  private async save(actor:Actor,r:ContextRequest,op:Operation) {
    const proof=await this.check(actor,r,op);
    return this.commands.execute(actor,receiptKey(r.headers['idempotency-key']),command(op,r.body,r.params.id),proof);
  }

  @Get() @BusinessPermissions(read)
  async list(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'browse');
    return this.queries.list(a,r.query);
  }

  @Post('search') @HttpCode(200) @BusinessPermissions(read)
  async search(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'search');
    return this.queries.list(a,r.body,true);
  }

  @Get('receipt') @BusinessPermissions(read,write)
  async receipt(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'receipt');
    return this.queries.lookup(a,receiptKey(r.headers['customer-receipt-key']));
  }

  @Post('duplicate-check') @HttpCode(200) @BusinessPermissions(read,write)
  async review(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'review');
    return this.commands.review(a,receiptKey(r.headers['idempotency-key']),reviewInput(r.body));
  }

  @Get(':id/activity') @BusinessPermissions(read)
  async activity(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'browse');
    return this.queries.activity(a,oid(r.params.id),r.query);
  }

  @Get(':id') @BusinessPermissions(read)
  async detail(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'get');
    return this.queries.detail(a,oid(r.params.id));
  }

  @Post() @HttpCode(201) @BusinessPermissions(write)
  create(@CurrentAuth() a:Actor,@Req() r:ContextRequest) { return this.save(a,r,'create'); }

  @Patch(':id') @HttpCode(200) @BusinessPermissions(write)
  update(@CurrentAuth() a:Actor,@Req() r:ContextRequest) { return this.save(a,r,'update'); }

  @Post(':id/archive') @HttpCode(200) @BusinessPermissions(write)
  archive(@CurrentAuth() a:Actor,@Req() r:ContextRequest) { return this.save(a,r,'archive'); }

  @Post(':id/restore') @HttpCode(200) @BusinessPermissions(write)
  restore(@CurrentAuth() a:Actor,@Req() r:ContextRequest) { return this.save(a,r,'restore'); }
}

import { Controller, Get, HttpCode, Inject, Patch, Post, Req } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { BusinessPermissions, CurrentAuth, Permission } from '../../common/authorization-policy';
import { ContextRequest } from '../../common/http';
import { ingress, oid, valid } from '../../common/record-input';
import { RequestThrottling } from '../../common/throttling';
import { pointpalConfig } from '../../config/provider';
import { receiptKey } from '../settings/settings.dto';
import { command, Operation, reviewInput } from './supplier.dto';
import { Actor } from './supplier.repository';
import { SupplierQueryService } from './supplier-query.service';
import { SupplierCommandService } from './supplier-command.service';

const read=Permission.SuppliersRead,write=Permission.SuppliersWrite;
@Controller('suppliers')
export class SuppliersController {
  constructor(@Inject(pointpalConfig.KEY) private readonly config:ConfigType<typeof pointpalConfig>,
    private readonly throttle:RequestThrottling,private readonly queries:SupplierQueryService,
    private readonly commands:SupplierCommandService) {}

  private async check(actor:Actor,r:ContextRequest,kind:'browse'|'get'|'search'|'review'|'receipt'|Operation) {
    ingress(r,this.config.trustedOrigin,kind==='browse');
    const proof=r.headers['supplier-duplicate-confirmation'];
    valid(proof===undefined || (['create','update','restore'].includes(kind) &&
      typeof proof==='string' && /^[A-Za-z0-9_-]{22,1024}$/.test(proof)));
    if(kind!=='receipt') valid(r.headers['supplier-receipt-key']===undefined);
    const mutate=['create','update','restore','archive','review'].includes(kind);
    if(!mutate) valid(r.headers['idempotency-key']===undefined);
    await this.throttle.consume(mutate?'supplierWrite':'supplierRead',actor.tenantId+':'+actor.userId);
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
    return this.queries.lookup(a,receiptKey(r.headers['supplier-receipt-key']));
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

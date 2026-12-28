import { Controller, Get, HttpCode, Inject, Injectable, Patch, Post, Req } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { BusinessPermissions, CurrentAuth, Permission } from '../../common/authorization-policy';
import { ContextRequest } from '../../common/http';
import { ingress, oid, valid } from '../../common/record-input';
import { RequestThrottling } from '../../common/throttling';
import { pointpalConfig } from '../../config/provider';
import { receiptKey } from '../settings/settings.dto';
import { PurchaseCommandService } from './purchase-command.service';
import { PurchaseQueryService } from './purchase-query.service';
import { cancelCommand, Command, discardCommand, draftCommand, paymentCommand, postCommand, reversalCommand } from './purchase.dto';
import { Actor } from './purchase.repository';

const read=Permission.PurchasesRead,write=Permission.PurchasesWrite,post=Permission.PurchasesPost;

@Injectable()
export class PurchaseRequests {
  constructor(@Inject(pointpalConfig.KEY) private readonly config:ConfigType<typeof pointpalConfig>,
    private readonly throttle:RequestThrottling,private readonly commands:PurchaseCommandService) {}

  async check(actor:Actor,r:ContextRequest,kind:'browse'|'get'|'receipt'|'save') {
    ingress(r,this.config.trustedOrigin,kind==='browse');
    if(kind!=='receipt') valid(r.headers['purchase-receipt-key']===undefined);
    if(kind!=='save') valid(r.headers['idempotency-key']===undefined);
    await this.throttle.consume(kind==='save'?'purchaseWrite':'purchaseRead',actor.tenantId+':'+actor.userId);
  }
  async save(actor:Actor,r:ContextRequest,parse:(body:unknown,id:string)=>Command) {
    await this.check(actor,r,'save');
    return this.commands.execute(actor,receiptKey(r.headers['idempotency-key']),parse(r.body,oid(r.params.id)));
  }
  async create(actor:Actor,r:ContextRequest) {
    await this.check(actor,r,'save');
    return this.commands.execute(actor,receiptKey(r.headers['idempotency-key']),draftCommand(r.body));
  }
}

@Controller('purchases')
export class PurchasesController {
  constructor(private readonly requests:PurchaseRequests,private readonly queries:PurchaseQueryService,
    private readonly commands:PurchaseCommandService) {}

  @Get() @BusinessPermissions(read)
  async list(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.requests.check(a,r,'browse');
    return this.queries.list(a,r.query);
  }

  @Get('receipt') @BusinessPermissions(read,write)
  async receipt(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.requests.check(a,r,'receipt');
    return this.commands.lookup(a,receiptKey(r.headers['purchase-receipt-key']));
  }

  @Get(':id') @BusinessPermissions(read)
  async detail(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.requests.check(a,r,'get');
    return this.queries.detail(a,oid(r.params.id));
  }

  @Get(':id/review') @BusinessPermissions(read,post)
  async review(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.requests.check(a,r,'get');
    return this.queries.review(a,oid(r.params.id));
  }

  @Get(':id/cancellation') @BusinessPermissions(read,post)
  async cancellation(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.requests.check(a,r,'get');
    return this.queries.cancellation(a,oid(r.params.id));
  }

  @Get(':id/payments') @BusinessPermissions(read)
  async payments(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.requests.check(a,r,'browse');
    return this.queries.payments(a,oid(r.params.id),r.query);
  }

  @Post() @HttpCode(201) @BusinessPermissions(write)
  create(@CurrentAuth() a:Actor,@Req() r:ContextRequest) { return this.requests.create(a,r); }

  @Patch(':id') @HttpCode(200) @BusinessPermissions(write)
  update(@CurrentAuth() a:Actor,@Req() r:ContextRequest) { return this.requests.save(a,r,draftCommand); }

  @Post(':id/discard') @HttpCode(200) @BusinessPermissions(write)
  discard(@CurrentAuth() a:Actor,@Req() r:ContextRequest) { return this.requests.save(a,r,discardCommand); }

  @Post(':id/post') @HttpCode(200) @BusinessPermissions(post)
  post(@CurrentAuth() a:Actor,@Req() r:ContextRequest) { return this.requests.save(a,r,postCommand); }

  @Post(':id/cancel') @HttpCode(200) @BusinessPermissions(post)
  cancel(@CurrentAuth() a:Actor,@Req() r:ContextRequest) { return this.requests.save(a,r,cancelCommand); }

  @Post(':id/payments') @HttpCode(201) @BusinessPermissions(post)
  pay(@CurrentAuth() a:Actor,@Req() r:ContextRequest) { return this.requests.save(a,r,paymentCommand); }
}

@Controller('supplier-payments')
export class SupplierPaymentsController {
  constructor(private readonly requests:PurchaseRequests) {}

  @Post(':id/reverse') @HttpCode(201) @BusinessPermissions(post)
  reverse(@CurrentAuth() a:Actor,@Req() r:ContextRequest) { return this.requests.save(a,r,reversalCommand); }
}

// Purchases owns every bill and payment row, so it also answers for one supplier's transactions.
@Controller('suppliers')
export class SupplierTransactionsController {
  constructor(private readonly requests:PurchaseRequests,private readonly queries:PurchaseQueryService) {}

  @Get(':id/transactions') @BusinessPermissions(Permission.SuppliersRead,read)
  async transactions(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.requests.check(a,r,'browse');
    return this.queries.transactions(a,oid(r.params.id),r.query);
  }
}

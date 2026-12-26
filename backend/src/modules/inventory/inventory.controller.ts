import { Controller, Get, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { BusinessPermissions, CurrentAuth, Permission } from '../../common/authorization-policy';
import { ContextRequest } from '../../common/http';
import { ingress, oid, valid } from '../../common/record-input';
import { RequestThrottling } from '../../common/throttling';
import { pointpalConfig } from '../../config/provider';
import { receiptKey } from '../settings/settings.dto';
import { stockCommand } from './inventory.dto';
import { InventoryCommandService } from './inventory-command.service';
import { InventoryQueryService } from './inventory-query.service';
import { Actor } from './inventory.repository';

const read=Permission.InventoryRead,adjust=Permission.InventoryAdjust;
@Controller('inventory')
export class InventoryController {
  constructor(@Inject(pointpalConfig.KEY) private readonly config:ConfigType<typeof pointpalConfig>,
    private readonly throttle:RequestThrottling,private readonly queries:InventoryQueryService,
    private readonly commands:InventoryCommandService) {}

  private async check(actor:Actor,r:ContextRequest,kind:'browse'|'get'|'receipt'|'preview'|'save') {
    ingress(r,this.config.trustedOrigin,kind==='browse');
    if(kind!=='receipt') valid(r.headers['inventory-receipt-key']===undefined);
    if(kind!=='save') valid(r.headers['idempotency-key']===undefined);
    await this.throttle.consume(kind==='save'||kind==='preview'?'inventoryWrite':'inventoryRead',actor.tenantId+':'+actor.userId);
  }

  @Get() @BusinessPermissions(read)
  async list(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'browse');
    return this.queries.list(a,r.query);
  }

  @Get('alerts') @BusinessPermissions(read)
  async alerts(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'browse');
    return this.queries.alerts(a,r.query);
  }

  @Get('movements') @BusinessPermissions(read)
  async movements(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'browse');
    return this.queries.movements(a,r.query);
  }

  @Get('receipt') @BusinessPermissions(read,adjust)
  async receipt(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'receipt');
    return this.commands.lookup(a,receiptKey(r.headers['inventory-receipt-key']));
  }

  @Get('products/:id') @BusinessPermissions(read)
  async detail(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'get');
    return this.queries.detail(a,oid(r.params.id));
  }

  @Post('adjustments/preview') @HttpCode(200) @BusinessPermissions(read,adjust)
  async preview(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'preview');
    return this.commands.preview(a,stockCommand(r.body));
  }

  @Post('adjustments') @HttpCode(201) @BusinessPermissions(adjust)
  async adjust(@CurrentAuth() a:Actor,@Req() r:ContextRequest) {
    await this.check(a,r,'save');
    return this.commands.execute(a,receiptKey(r.headers['idempotency-key']),stockCommand(r.body));
  }
}

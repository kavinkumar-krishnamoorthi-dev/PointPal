import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { Public } from '../common/http';
import { writablePrimary } from './connection-lifecycle';

@Controller('health')
@Public()
export class HealthController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Get()
  health() { return { message: 'PointPal API foundation alive' }; }

  @Get('ready')
  async ready() {
    try {
      await writablePrimary(this.connection);
      return { message: 'PointPal database ready' };
    } catch (cause) {
      throw new ServiceUnavailableException(undefined, { cause });
    }
  }
}

import { Controller, Get } from '@nestjs/common';
import { envelope } from '../../shared/infrastructure/envelope';

@Controller('health')
export class HealthController {
  @Get()
  check() {
    return envelope({ status: 'ok' as const });
  }
}

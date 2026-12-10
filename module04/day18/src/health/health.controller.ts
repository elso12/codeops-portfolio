import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  @ApiOperation({ summary: 'Service liveness check' })
  check(): { status: string; service: string; uptimeSeconds: number } {
    return {
      status: 'ok',
      service: 'sheger-ecommerce-api',
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }
}

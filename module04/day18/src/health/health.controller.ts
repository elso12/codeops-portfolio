import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  @ApiOperation({ summary: 'Service liveness check' })
  @ApiOkResponse({ description: 'Service is healthy' })
  check(): { status: string; service: string; uptimeSeconds: number } {
    return {
      status: 'ok',
      service: 'sheger-ecommerce-api',
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }
}

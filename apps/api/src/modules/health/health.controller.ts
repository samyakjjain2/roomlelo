import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { HealthResponse } from '@roomrenter/contracts';
import { HealthService } from './health.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Check API and backing dependency health' })
  getHealth(): Promise<HealthResponse> {
    return this.healthService.checkAll();
  }

  @Get('metrics')
  @ApiOperation({ summary: 'Basic runtime & memory metrics for uptime monitoring' })
  getMetrics() {
    const mem = process.memoryUsage();
    return {
      uptimeSec: Math.round(process.uptime()),
      rssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      nodeVersion: process.version,
      scope: 'rooms_and_flats_v1',
      timestamp: new Date().toISOString(),
    };
  }
}

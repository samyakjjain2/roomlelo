import { Controller, Get, HttpStatus, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { HealthResponse } from '@roomrenter/contracts';
import { Roles } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { HealthService } from './health.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Check API and backing dependency health' })
  async getHealth(
    @Res({ passthrough: true }) res: { status: (code: number) => void },
  ): Promise<HealthResponse> {
    const health = await this.healthService.checkAll();
    if (health.dependencies.postgres.status !== 'ok') {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return health;
  }

  @Get('metrics')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'trust_safety')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin-only runtime & memory metrics for uptime monitoring' })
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

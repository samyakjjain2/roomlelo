import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateReportRequestSchema } from '@roomrenter/contracts';
import { CurrentUser, Roles } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import type { AccessTokenPayload } from '../auth/token.util';
import {
  ALLOWED_FUNNEL_EVENTS,
  type FunnelEventName,
  TrustService,
} from './trust.service';
import { isLeegalityConfigured } from '../booking/leegality.util';
import { isRazorpayConfigured } from '../booking/razorpay.util';
import { isExotelConfigured } from '../comms/exotel.util';
import { resolveR2Config } from '../media/r2-sigv4.util';

@ApiTags('trust-and-admin')
@Controller()
export class TrustController {
  constructor(private readonly service: TrustService) {}

  @Post('events')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ingest closed-beta funnel telemetry event (persisted to Neon analytics_events)' })
  trackEvent(
    @Body()
    body: {
      eventName?: string;
      userId?: string;
      sessionId?: string;
      listingId?: string;
      locality?: string;
      properties?: Record<string, unknown>;
    },
  ) {
    const name = body?.eventName as FunnelEventName | undefined;
    if (!name || !ALLOWED_FUNNEL_EVENTS.includes(name)) {
      throw new BadRequestException({
        code: 'INVALID_EVENT_NAME',
        message: `eventName must be one of: ${ALLOWED_FUNNEL_EVENTS.join(', ')}`,
      });
    }
    return this.service.recordAnalyticsEvent({
      eventName: name,
      userId: body.userId ?? null,
      sessionId: body.sessionId ?? null,
      listingId: body.listingId ?? null,
      locality: body.locality ?? null,
      properties: body.properties && typeof body.properties === 'object' ? body.properties : {},
    });
  }

  @Get('admin/funnel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'trust_safety')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin conversion funnel & top Indore localities analytics' })
  funnel(@Query('days') days?: string) {
    return this.service.getFunnelMetrics(days ? Number(days) : 30);
  }

  @Get('admin/integrations')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'trust_safety')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Readiness matrix for live cloud, SMS, payment, e-Sign & calling integrations (no secrets exposed)' })
  integrations() {
    return {
      neonDb: Boolean(process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('YOUR_NEON')),
      cloudflareR2: resolveR2Config() !== null,
      msg91Sms: Boolean(process.env.MSG91_AUTH_KEY?.trim() && process.env.MSG91_OTP_TEMPLATE_ID?.trim()),
      razorpay: isRazorpayConfigured(),
      leegality: isLeegalityConfigured(),
      exotel: isExotelConfigured(),
      posthog: Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim()),
    };
  }

  @Post('reports')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Report a fake, stale, or spam listing' })
  createReport(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    const parsed = CreateReportRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid report' });
    }
    return this.service.createReport(user.sub, parsed.data);
  }

  @Get('admin/overview')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'trust_safety')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin & Trust/Safety console overview, queue, H3 heatmap & audit logs' })
  overview(@CurrentUser() user: AccessTokenPayload) {
    return this.service.getAdminOverview(user.sub);
  }

  @Post('admin/listings/:id/verify')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'trust_safety')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve or reject a pending listing (logged to audit_logs)' })
  verify(
    @Param('id') id: string,
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: { action?: 'approve' | 'reject' },
  ) {
    return this.service.verifyListing(id, user.sub, body.action === 'reject' ? 'reject' : 'approve');
  }

  @Post('admin/reports/:id/resolve')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'trust_safety')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resolve report (valid_pause auto-pauses ghost listing)' })
  resolveReport(
    @Param('id') id: string,
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: { resolution?: 'valid_pause' | 'dismiss' },
  ) {
    return this.service.resolveReport(id, user.sub, body.resolution === 'dismiss' ? 'dismiss' : 'valid_pause');
  }

  @Post('admin/freshness-sweep')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'trust_safety')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manually trigger ghost-listing freshness decay & auto-pause sweep' })
  sweep(@CurrentUser() user: AccessTokenPayload) {
    return this.service.runFreshnessSweep(user.sub);
  }

  @Post('admin/disputes/:offerId/refund')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'trust_safety')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resolve escrow dispute via 100% Deposit Shield refund & relist' })
  refundDispute(@Param('offerId') offerId: string, @CurrentUser() user: AccessTokenPayload) {
    return this.service.refundDispute(offerId, user.sub);
  }
}

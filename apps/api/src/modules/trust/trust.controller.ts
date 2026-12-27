import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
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
import { isEmailOtpConfigured } from '../auth/email-otp.util';
import { isGoogleAuthConfigured } from '../auth/google-auth.util';
import { isLeegalityConfigured } from '../booking/leegality.util';
import { isRazorpayConfigured } from '../booking/razorpay.util';
import { isExotelConfigured } from '../comms/exotel.util';
import { resolveR2Config } from '../media/r2-sigv4.util';

const CLIENT_ALLOWED_FUNNEL_EVENTS = new Set<FunnelEventName>([
  'map_view',
  'listing_view',
  'shortlist_toggle',
  'visit_requested',
  'whatsapp_share',
]);
const EVENT_RATE_WINDOW_MS = 60_000;
const EVENT_RATE_MAX = 60;
const EVENT_MAX_PROPS_BYTES = 2048;

@ApiTags('trust-and-admin')
@Controller()
export class TrustController {
  private readonly eventHits = new Map<string, { count: number; windowStart: number }>();

  constructor(private readonly service: TrustService) {}

  @Post('events')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ingest closed-beta funnel telemetry event (persisted to Neon analytics_events)' })
  trackEvent(
    @Req() req: { ip?: string; headers?: Record<string, string | string[] | undefined> },
    @Body()
    body?: {
      eventName?: string;
      sessionId?: string;
      listingId?: string;
      locality?: string;
      properties?: Record<string, unknown>;
    },
  ) {
    const ipKey = req.ip?.trim() || 'unknown';
    const now = Date.now();
    const bucket = this.eventHits.get(ipKey);
    if (!bucket || now - bucket.windowStart >= EVENT_RATE_WINDOW_MS) {
      if (this.eventHits.size >= 5000) {
        for (const [k, v] of this.eventHits) {
          if (now - v.windowStart >= EVENT_RATE_WINDOW_MS) this.eventHits.delete(k);
        }
        // Hard-cap eviction prevents unbounded memory growth under spoofed IP bursts
        while (this.eventHits.size >= 5000) {
          const oldestKey = this.eventHits.keys().next().value;
          if (oldestKey === undefined) break;
          this.eventHits.delete(oldestKey);
        }
      }
      this.eventHits.set(ipKey, { count: 1, windowStart: now });
    } else if (bucket.count >= EVENT_RATE_MAX) {
      throw new HttpException(
        { code: 'EVENT_RATE_LIMITED', message: 'Too many analytics events.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    } else {
      bucket.count += 1;
    }

    const name = body?.eventName as FunnelEventName | undefined;
    if (!name || !ALLOWED_FUNNEL_EVENTS.includes(name) || !CLIENT_ALLOWED_FUNNEL_EVENTS.has(name)) {
      throw new BadRequestException({
        code: 'INVALID_EVENT_NAME',
        message: `Client eventName must be one of: ${Array.from(CLIENT_ALLOWED_FUNNEL_EVENTS).join(', ')}`,
      });
    }
    const safeProps =
      body?.properties && typeof body.properties === 'object' && !Array.isArray(body.properties)
        ? body.properties
        : {};
    if (JSON.stringify(safeProps).length > EVENT_MAX_PROPS_BYTES) {
      throw new BadRequestException({
        code: 'EVENT_PAYLOAD_TOO_LARGE',
        message: 'Event properties exceed 2 KB limit.',
      });
    }
    return this.service.recordAnalyticsEvent({
      eventName: name,
      userId: null, // Never trust unauthenticated client-supplied userId
      sessionId: typeof body?.sessionId === 'string' ? body.sessionId.slice(0, 80) : null,
      listingId: typeof body?.listingId === 'string' ? body.listingId.slice(0, 80) : null,
      locality: typeof body?.locality === 'string' ? body.locality.slice(0, 80) : null,
      properties: safeProps,
    });
  }

  @Get('admin/funnel')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'trust_safety')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin conversion funnel & top Indore localities analytics' })
  funnel(@Query('days') days?: string) {
    const parsedDays = days !== undefined ? Number(days) : 30;
    return this.service.getFunnelMetrics(Number.isFinite(parsedDays) ? parsedDays : 30);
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
      googleAuth: isGoogleAuthConfigured(),
      emailOtp: isEmailOtpConfigured(),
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
    @Body() body?: { action?: 'approve' | 'reject' },
  ) {
    if (body?.action !== 'approve' && body?.action !== 'reject') {
      throw new BadRequestException({
        code: 'INVALID_MODERATION_ACTION',
        message: 'action must be either "approve" or "reject".',
      });
    }
    return this.service.verifyListing(id, user.sub, body.action);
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
    @Body() body?: { resolution?: 'valid_pause' | 'dismiss' },
  ) {
    if (body?.resolution !== 'valid_pause' && body?.resolution !== 'dismiss') {
      throw new BadRequestException({
        code: 'INVALID_RESOLUTION',
        message: 'resolution must be either "valid_pause" or "dismiss".',
      });
    }
    return this.service.resolveReport(id, user.sub, body.resolution);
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

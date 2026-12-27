import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  MessageEvent,
  Param,
  Post,
  Query,
  Sse,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CaptainDutyRequestSchema,
  CheckinVisitRequestSchema,
  CompleteVisitRequestSchema,
  CreateVisitRequestSchema,
  DispatchRespondRequestSchema,
  OwnerConfirmVisitRequestSchema,
} from '@roomrenter/contracts';
import { Observable } from 'rxjs';
import { CurrentUser, Roles } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import {
  resolveJwtAccessSecret,
  verifyAccessJwt,
  type AccessTokenPayload,
} from '../auth/token.util';
import { VisitsService } from './visits.service';

function isAdmin(user: AccessTokenPayload): boolean {
  return user.roles.includes('admin') || user.roles.includes('trust_safety');
}

function parseOrThrow<T>(
  schema: { safeParse: (d: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } } },
  data: unknown,
): T {
  const res = schema.safeParse(data);
  if (!res.success) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: res.error.issues[0]?.message ?? 'Invalid request body',
    });
  }
  return res.data;
}

@ApiTags('visits')
@Controller('visits')
export class VisitsController {
  constructor(
    private readonly service: VisitsService,
    private readonly config: ConfigService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Request Instant Captain, Scheduled Captain, or Direct Owner visit' })
  create(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    const dto = parseOrThrow(CreateVisitRequestSchema, body);
    return this.service.createVisit(user.sub, dto);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List authenticated seeker visit requests' })
  mine(@CurrentUser() user: AccessTokenPayload) {
    return this.service.listSeekerVisits(user.sub);
  }

  @Get('landlord')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('landlord', 'partner_broker', 'admin', 'trust_safety')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List incoming visit pings for landlord properties' })
  landlordVisits(@CurrentUser() user: AccessTokenPayload) {
    return this.service.listLandlordVisits(user.sub, isAdmin(user));
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get visit detail with live Captain GPS/ETA & Seeker-only OTP' })
  getOne(@Param('id') id: string, @CurrentUser() user: AccessTokenPayload) {
    return this.service.getVisit(id, user.sub, isAdmin(user));
  }

  @Sse(':id/stream')
  @ApiOperation({ summary: 'Real-time authenticated SSE stream pushing visit status & live Captain ETA updates' })
  stream(
    @Param('id') id: string,
    @Query('token') queryToken?: string,
    @Headers('authorization') authHeader?: string,
  ): Observable<MessageEvent> {
    const bearerMatch = authHeader?.match(/^\s*Bearer\s+(\S+)\s*$/i);
    const rawToken = queryToken?.trim() || bearerMatch?.[1] || '';
    const secret = resolveJwtAccessSecret(
      this.config.get<string>('JWT_ACCESS_SECRET'),
    );
    const user = rawToken ? verifyAccessJwt(rawToken, secret) : null;
    if (!user) {
      throw new UnauthorizedException({
        code: 'SSE_UNAUTHORIZED',
        message: 'Valid access token required for visit stream.',
      });
    }
    // Enforce participant check before subscribing
    this.service.getVisit(id, user.sub, isAdmin(user));

    return new Observable<MessageEvent>((subscriber) => {
      const unsubscribe = this.service.subscribeVisit(id, (summary) => {
        subscriber.next({ data: summary });
      });
      // Keepalive heartbeat prevents reverse proxies (Render) from closing idle SSE streams
      const heartbeat = setInterval(() => {
        subscriber.next({ type: 'ping', data: { ts: Date.now() } });
      }, 25000);
      heartbeat.unref?.();
      return () => {
        clearInterval(heartbeat);
        unsubscribe();
      };
    });
  }

  @Post(':id/regenerate-otp')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Regenerate 4-digit Seeker entry OTP (recovers OTP after restart)' })
  regenerateOtp(@Param('id') id: string, @CurrentUser() user: AccessTokenPayload) {
    return this.service.regenerateEntryOtp(id, user.sub, isAdmin(user));
  }

  @Post(':id/owner-confirm')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm, decline, or mark rented (auto-dispatches H3 Captain on confirm!)' })
  ownerConfirm(
    @Param('id') id: string,
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: unknown,
  ) {
    const dto = parseOrThrow(OwnerConfirmVisitRequestSchema, body);
    const allowDevOverride =
      process.env.ALLOW_DEV_VISIT_OVERRIDE === 'true' && process.env.NODE_ENV !== 'production';
    return this.service.ownerRespond(id, user.sub, dto.action, isAdmin(user) || allowDevOverride);
  }

  @Post(':id/start-route')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Captain marks trip as en_route' })
  startRoute(@Param('id') id: string, @CurrentUser() user: AccessTokenPayload) {
    return this.service.startRoute(id, user.sub, isAdmin(user));
  }

  @Post(':id/simulate-step')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('captain', 'admin')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Dev helper: move assigned Captain closer along route (or arrive inside 100m geofence)' })
  simulateStep(
    @Param('id') id: string,
    @Query('arrive') arrive?: string,
  ) {
    if (process.env.NODE_ENV === 'production') {
      throw new BadRequestException({ code: 'DEV_ONLY', message: 'Disabled in production' });
    }
    return this.service.simulateCaptainStep(id, arrive === 'true');
  }

  @Post(':id/checkin')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Strict 100m geofence + 4-digit Seeker OTP check-in' })
  checkin(
    @Param('id') id: string,
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: unknown,
  ) {
    const dto = parseOrThrow(CheckinVisitRequestSchema, body);
    return this.service.checkin(id, user.sub, dto, isAdmin(user));
  }

  @Post(':id/complete')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete visit, save accuracy rating, and credit Captain visit fee' })
  complete(
    @Param('id') id: string,
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: unknown,
  ) {
    const dto = parseOrThrow(CompleteVisitRequestSchema, body);
    return this.service.complete(id, user.sub, dto, isAdmin(user));
  }
}

@ApiTags('captains')
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('captain', 'admin')
@ApiBearerAuth()
export class CaptainsController {
  constructor(private readonly service: VisitsService) {}

  @Get('captains/me')
  @ApiOperation({ summary: 'Captain dashboard: duty status, earnings today, offers & active jobs' })
  me(@CurrentUser() user: AccessTokenPayload) {
    return this.service.getCaptainDashboard(user.sub);
  }

  @Post('captains/duty')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Toggle Captain online/offline duty status and update GPS' })
  duty(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    const dto = parseOrThrow(CaptainDutyRequestSchema, body);
    return this.service.updateCaptainDuty(user.sub, dto.isOnline, dto.lat, dto.lng);
  }

  @Post('dispatches/:id/respond')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept or decline an H3 dispatch offer (auto-cascades on decline!)' })
  respond(
    @Param('id') id: string,
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: unknown,
  ) {
    const dto = parseOrThrow(DispatchRespondRequestSchema, body);
    const allowDevOverride =
      process.env.ALLOW_DEV_VISIT_OVERRIDE === 'true' && process.env.NODE_ENV !== 'production';
    return this.service.respondDispatch(id, user.sub, dto.accept, allowDevOverride);
  }
}

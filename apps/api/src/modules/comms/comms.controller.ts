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
  CreateChatThreadRequestSchema,
  InitiateMaskedCallRequestSchema,
  SendChatMessageRequestSchema,
} from '@roomrenter/contracts';
import { Observable } from 'rxjs';
import { CurrentUser } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  resolveJwtAccessSecret,
  safeCompareExact,
  verifySseToken,
  type AccessTokenPayload,
} from '../auth/token.util';
import { CommsService } from './comms.service';

function isAdmin(user: AccessTokenPayload): boolean {
  return user.roles.includes('admin') || user.roles.includes('trust_safety');
}

@ApiTags('comms')
@Controller()
export class CommsController {
  constructor(
    private readonly service: CommsService,
    private readonly config: ConfigService,
  ) { }

  @Post('chats')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create or open a masked chat thread for a listing' })
  createThread(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    const parsed = CreateChatThreadRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid listingId' });
    }
    return this.service.createOrGetThread(user.sub, parsed.data.listingId);
  }

  @Get('chats')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List chat threads for current user' })
  listThreads(@CurrentUser() user: AccessTokenPayload) {
    return this.service.listThreads(user.sub, isAdmin(user));
  }

  @Get('chats/:threadId/messages')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get messages in a thread' })
  getMessages(
    @CurrentUser() user: AccessTokenPayload,
    @Param('threadId') threadId: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? Number(limit) : undefined;
    return this.service.getMessages(threadId, user.sub, isAdmin(user), parsedLimit);
  }

  @Post('chats/:threadId/messages')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Send message (auto-redacts phone, spelled digits, email, UPI, WA links pre-booking)' })
  sendMessage(
    @CurrentUser() user: AccessTokenPayload,
    @Param('threadId') threadId: string,
    @Body() body: unknown,
  ) {
    const parsed = SendChatMessageRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid message' });
    }
    return this.service.sendMessage(threadId, user.sub, parsed.data.body);
  }

  @Sse('chats/:threadId/stream')
  @ApiOperation({ summary: 'Real-time authenticated SSE stream for chat messages' })
  stream(
    @Param('threadId') threadId: string,
    @Query('token') queryToken?: string,
    @Headers('authorization') authHeader?: string,
  ): Observable<MessageEvent> {
    const bearerMatch = authHeader?.match(/^\s*Bearer\s+(\S+)\s*$/i);
    const rawToken = queryToken?.trim() || bearerMatch?.[1] || '';
    const secret = resolveJwtAccessSecret(
      this.config.get<string>('JWT_ACCESS_SECRET'),
    );
    const user = rawToken ? verifySseToken(rawToken, secret) : null;
    if (!user) {
      throw new UnauthorizedException({
        code: 'SSE_UNAUTHORIZED',
        message: 'Valid access token required for chat stream.',
      });
    }
    // Enforce thread participant check before subscribing
    this.service.getMessages(threadId, user.sub, isAdmin(user));

    return new Observable<MessageEvent>((subscriber) => {
      const unsub = this.service.subscribeThread(threadId, (msg) => {
        subscriber.next({ data: msg });
      });
      // Keepalive heartbeat prevents reverse proxies (Render) from closing idle SSE streams
      const heartbeat = setInterval(() => {
        subscriber.next({ type: 'ping', data: { ts: Date.now() } });
      }, 25000);
      heartbeat.unref?.();
      return () => {
        clearInterval(heartbeat);
        unsub();
      };
    });
  }

  @Post('calls/masked-bridge')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Initiate Exotel-style virtual number masked call bridge' })
  maskedCall(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    const parsed = InitiateMaskedCallRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid listingId' });
    }
    return this.service.initiateMaskedCall(
      user.sub,
      parsed.data.listingId,
      parsed.data.threadId,
    );
  }

  @Post('calls/:id/end')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'End an active masked call as caller or callee' })
  endCall(
    @Param('id') id: string,
    @CurrentUser() user: AccessTokenPayload,
    @Body() body?: { durationSec?: number },
  ) {
    const rawDuration = Number(body?.durationSec ?? 0);
    const durationSec = Number.isFinite(rawDuration)
      ? Math.min(14400, Math.max(0, Math.round(rawDuration)))
      : 0;
    return this.service.endCallByParticipant(id, user.sub, isAdmin(user), durationSec);
  }

  @Post('calls/:id/webhook-complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exotel call completion callback with duration & status (requires token in production)' })
  callWebhook(
    @Param('id') id: string,
    @Headers('x-exotel-token') exotelToken: string | undefined,
    @Body()
    body?: {
      durationSec?: number;
      status?: 'completed' | 'no_answer' | 'busy' | 'failed';
      providerCallId?: string;
    },
  ) {
    const expected = this.config.get<string>('EXOTEL_WEBHOOK_SECRET')?.trim();
    if (expected) {
      if (!exotelToken || !safeCompareExact(exotelToken, expected)) {
        throw new UnauthorizedException({
          code: 'EXOTEL_TOKEN_INVALID',
          message: 'Invalid call webhook token.',
        });
      }
    } else if (process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test') {
      throw new UnauthorizedException({
        code: 'EXOTEL_WEBHOOK_SECRET_MISSING',
        message: 'EXOTEL_WEBHOOK_SECRET must be configured in production.',
      });
    }
    const allowedStatuses = new Set(['completed', 'no_answer', 'busy', 'failed']);
    const status = body?.status ?? 'completed';
    if (!allowedStatuses.has(status)) {
      throw new BadRequestException({
        code: 'INVALID_CALL_STATUS',
        message: 'status must be one of: completed, no_answer, busy, failed',
      });
    }
    const rawDuration = Number(body?.durationSec ?? 0);
    if (!Number.isFinite(rawDuration) || rawDuration < 0) {
      throw new BadRequestException({
        code: 'INVALID_DURATION',
        message: 'durationSec must be a non-negative number.',
      });
    }
    return this.service.completeCallWebhook(id, rawDuration, status, body?.providerCallId);
  }

  @Get('calls/logs')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get masked call audit logs for current user' })
  callLogs(@CurrentUser() user: AccessTokenPayload) {
    return this.service.listCallLogs(user.sub, isAdmin(user));
  }
}

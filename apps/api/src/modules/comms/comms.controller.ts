import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  MessageEvent,
  Param,
  Post,
  Sse,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateChatThreadRequestSchema,
  InitiateMaskedCallRequestSchema,
  SendChatMessageRequestSchema,
} from '@roomrenter/contracts';
import { Observable } from 'rxjs';
import { CurrentUser } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/token.util';
import { CommsService } from './comms.service';

function isAdmin(user: AccessTokenPayload): boolean {
  return user.roles.includes('admin') || user.roles.includes('trust_safety');
}

@ApiTags('comms')
@Controller()
export class CommsController {
  constructor(private readonly service: CommsService) {}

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
  getMessages(@CurrentUser() user: AccessTokenPayload, @Param('threadId') threadId: string) {
    return this.service.getMessages(threadId, user.sub, isAdmin(user));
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
  @ApiOperation({ summary: 'Real-time SSE stream for chat messages' })
  stream(@Param('threadId') threadId: string): Observable<MessageEvent> {
    return new Observable<MessageEvent>((subscriber) => {
      const unsub = this.service.subscribeThread(threadId, (msg) => {
        subscriber.next({ data: msg });
      });
      return () => unsub();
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
    return this.service.initiateMaskedCall(user.sub, parsed.data.listingId);
  }

  @Post('calls/:id/webhook-complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Simulate Exotel call completion callback with duration & status' })
  callWebhook(
    @Param('id') id: string,
    @Body() body: { durationSec?: number; status?: 'completed' | 'no_answer' | 'busy' | 'failed' },
  ) {
    return this.service.completeCallWebhook(
      id,
      Number(body.durationSec ?? 64),
      body.status ?? 'completed',
    );
  }

  @Get('calls/logs')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get masked call audit logs for current user' })
  callLogs(@CurrentUser() user: AccessTokenPayload) {
    return this.service.listCallLogs(user.sub, isAdmin(user));
  }
}

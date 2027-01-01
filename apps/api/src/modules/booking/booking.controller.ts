import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateOfferRequestSchema,
  DisputeOfferRequestSchema,
  MoveInConfirmRequestSchema,
} from '@roomrenter/contracts';
import { CurrentUser } from '../auth/auth.decorators';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { AccessTokenPayload } from '../auth/token.util';
import { BookingService } from './booking.service';

function isAdmin(user: AccessTokenPayload): boolean {
  return user.roles.includes('admin') || user.roles.includes('trust_safety');
}

@ApiTags('booking')
@Controller()
export class BookingController {
  constructor(private readonly service: BookingService) {}

  @Post('offers')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create offer & atomically lock listing (prevents double-booking)' })
  create(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown) {
    const parsed = CreateOfferRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid offer' });
    }
    return this.service.createOfferAndReserve(user.sub, parsed.data);
  }

  @Get('offers/mine')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List offers for current seeker/landlord (all for admin)' })
  mine(@CurrentUser() user: AccessTokenPayload) {
    return this.service.listMine(user.sub, isAdmin(user));
  }

  @Get('offers/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get offer detail, agreement, invoice & move-in OTP' })
  getOne(@CurrentUser() user: AccessTokenPayload, @Param('id') id: string) {
    return this.service.getOffer(id, user.sub, isAdmin(user));
  }

  @Get('offers/:id/ledger')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get immutable double-entry ledger & debit/credit balance proof' })
  ledger(@CurrentUser() user: AccessTokenPayload, @Param('id') id: string) {
    return this.service.getLedger(id, user.sub, isAdmin(user));
  }

  @Post('webhooks/payments')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'HMAC-SHA256 verified Razorpay/Cashfree payment capture webhook' })
  paymentWebhook(
    @Body() body: unknown,
    @Req() req: { rawBody?: Buffer },
    @Headers('x-razorpay-signature') sig?: string,
    @Headers('x-razorpay-event-id') eventId?: string,
  ) {
    if (!req.rawBody && process.env.NODE_ENV === 'production') {
      throw new BadRequestException({
        code: 'RAW_BODY_MISSING',
        message: 'Raw request body is required for webhook HMAC verification.',
      });
    }
    const raw = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(body);
    return this.service.handlePaymentWebhook(raw, sig ?? '', eventId);
  }

  @Post('offers/:id/simulate-payment')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Dev helper: signs & sends real HMAC payload through payment webhook handler' })
  simPayment(@CurrentUser() user: AccessTokenPayload, @Param('id') id: string) {
    if (process.env.NODE_ENV === 'production') {
      throw new BadRequestException({ code: 'DEV_ONLY', message: 'Disabled in production' });
    }
    return this.service.simulatePaymentCapture(id, user.sub, isAdmin(user));
  }

  @Post('offers/:id/agreement/init')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Generate draft 11-month e-Agreement with Madhya Pradesh e-Stamp reference' })
  initAgreement(@CurrentUser() user: AccessTokenPayload, @Param('id') id: string) {
    return this.service.initAgreement(id, user.sub, isAdmin(user));
  }

  @Post('offers/:id/agreement/sign')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record Aadhaar e-Sign signature for seeker or landlord' })
  signAgreement(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id') id: string,
    @Body() body?: { party?: 'seeker' | 'landlord' },
  ) {
    if (body?.party !== 'seeker' && body?.party !== 'landlord') {
      throw new BadRequestException({
        code: 'INVALID_SIGN_PARTY',
        message: 'party must be either "seeker" or "landlord".',
      });
    }
    return this.service.signAgreement(id, body.party, user.sub, isAdmin(user));
  }

  @Post('offers/:id/move-in-confirm')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify Move-In OTP, settle escrow split & issue GST invoice' })
  moveIn(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const parsed = MoveInConfirmRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Invalid OTP' });
    }
    return this.service.confirmMoveInAndSettle(id, parsed.data.otp, user.sub, isAdmin(user));
  }

  @Post('offers/:id/regenerate-move-in-otp')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Regenerate 4-digit Move-In handover OTP (recovers OTP after restart)' })
  regenerateMoveInOtp(@CurrentUser() user: AccessTokenPayload, @Param('id') id: string) {
    return this.service.regenerateMoveInOtp(id, user.sub, isAdmin(user));
  }

  @Post('offers/:id/dispute')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Freeze escrow payout pending Trust & Safety review' })
  dispute(
    @CurrentUser() user: AccessTokenPayload,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const parsed = DisputeOfferRequestSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message ?? 'Provide reason' });
    }
    return this.service.raiseDispute(id, parsed.data.reason, user.sub, isAdmin(user));
  }

  @Post('offers/:id/refund')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refund 100% Deposit Shield token via balanced reversal journal & relist' })
  refund(@CurrentUser() user: AccessTokenPayload, @Param('id') id: string) {
    return this.service.refundEscrow(id, user.sub, isAdmin(user));
  }
}

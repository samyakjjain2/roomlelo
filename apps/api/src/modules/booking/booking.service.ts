import { createHmac, randomInt, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type {
  AgreementSummary,
  CreateOfferRequest,
  InvoiceSummary,
  OfferLedgerResponse,
  OfferSummary,
} from '@roomrenter/contracts';
import { DatabaseService } from '../../common/database.service';
import { AuthStore } from '../auth/auth.store';
import { hmacOtpHex, safeCompareHex, sha256Hex } from '../auth/token.util';
import { InventoryStore } from '../inventory/inventory.store';
import { LedgerService } from '../ledger/ledger.service';
import { createLeegalityAgreement } from './leegality.util';
import { createRazorpayOrder } from './razorpay.util';

interface InternalOffer extends OfferSummary {
  moveInOtpPlain: string | null;
  moveInOtpHash: string;
}

@Injectable()
export class BookingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BookingService.name);
  private readonly offers = new Map<string, InternalOffer>();
  private readonly lockedListings = new Set<string>();
  private readonly processedWebhookEvents = new Set<string>();
  private readonly moveInOtpAttempts = new Map<string, number>();
  private readonly maxMoveInOtpAttempts = 5;
  private invoiceSeq = 1;
  private holdSweepTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly inventory: InventoryStore,
    private readonly authStore: AuthStore,
    private readonly ledger: LedgerService,
    private readonly db: DatabaseService,
  ) {}

  async onModuleInit() {
    await this.db.ensureConnected();
    if (this.db.isConnected) {
      try {
        await this.hydrateFromPostgres();
        this.logger.log(`BookingService sharing Neon/PostgreSQL pool (hydrated ${this.offers.size} offers).`);
      } catch (err) {
        this.logger.warn(
          `BookingService hydrate warning: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    // Release any stale unpaid reservations immediately and every 60s thereafter
    await this.expireStaleHolds().catch((err) =>
      this.logger.warn(`Initial hold expiry sweep failed: ${err instanceof Error ? err.message : String(err)}`),
    );
    this.holdSweepTimer = setInterval(() => {
      void this.expireStaleHolds().catch((err) =>
        this.logger.warn(`Hold expiry sweep failed: ${err instanceof Error ? err.message : String(err)}`),
      );
    }, 60_000);
    this.holdSweepTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.holdSweepTimer) {
      clearInterval(this.holdSweepTimer);
      this.holdSweepTimer = null;
    }
  }

  private async hydrateFromPostgres() {
    const oRes = await this.db.query<{
      id: string;
      listing_id: string;
      listing_slug: string;
      listing_title: string;
      property_name: string;
      locality: string;
      seeker_id: string;
      seeker_name: string;
      landlord_id: string;
      closing_captain_id: string | null;
      agreed_rent_paise: string;
      agreed_deposit_paise: string;
      agreed_maint_paise: string;
      token_paise: string;
      platform_fee_paise: string;
      gst_paise: string;
      move_in_date: Date | string;
      lock_in_months: number;
      status: OfferSummary['status'];
      hold_expires_at: Date | null;
      move_in_otp_hash: string | null;
      pg_order_id: string | null;
      pg_payment_id: string | null;
      dispute_reason: string | null;
      created_at: Date;
      updated_at: Date;
    }>(`
      SELECT
        o.id, o.listing_id, l.slug AS listing_slug, l.title AS listing_title,
        p.name AS property_name, p.locality,
        o.seeker_id, s.full_name AS seeker_name, o.landlord_id, o.closing_captain_id,
        o.agreed_rent_paise::text, o.agreed_deposit_paise::text, o.agreed_maint_paise::text,
        o.token_paise::text, o.platform_fee_paise::text, o.gst_paise::text,
        o.move_in_date, o.lock_in_months, o.status, o.hold_expires_at, o.move_in_otp_hash,
        o.pg_order_id, o.pg_payment_id, o.dispute_reason, o.created_at, o.updated_at
      FROM offers o
      JOIN listings l ON l.id = o.listing_id
      JOIN properties p ON p.id = l.property_id
      JOIN users s ON s.id = o.seeker_id
      ORDER BY o.created_at DESC
    `);

    this.offers.clear();
    for (const o of oRes.rows) {
      const moveInDate =
        o.move_in_date instanceof Date
          ? o.move_in_date.toISOString().slice(0, 10)
          : String(o.move_in_date).slice(0, 10);
      this.offers.set(o.id, {
        id: o.id,
        listingId: o.listing_id,
        listingSlug: o.listing_slug,
        listingTitle: o.listing_title,
        propertyName: o.property_name,
        locality: o.locality,
        seekerId: o.seeker_id,
        seekerName: o.seeker_name,
        landlordId: o.landlord_id,
        closingCaptainId: o.closing_captain_id,
        agreedRentPaise: Number(o.agreed_rent_paise),
        agreedDepositPaise: Number(o.agreed_deposit_paise),
        agreedMaintPaise: Number(o.agreed_maint_paise),
        tokenPaise: Number(o.token_paise),
        platformFeePaise: Number(o.platform_fee_paise),
        gstPaise: Number(o.gst_paise),
        moveInDate,
        lockInMonths: o.lock_in_months,
        status: o.status,
        holdExpiresAt: o.hold_expires_at ? o.hold_expires_at.toISOString() : null,
        moveInOtp: null,
        moveInOtpPlain: null,
        moveInOtpHash: o.move_in_otp_hash ?? '',
        pgOrderId: o.pg_order_id,
        pgPaymentId: o.pg_payment_id,
        agreement: null,
        invoice: null,
        disputeReason: o.dispute_reason,
        createdAt: o.created_at.toISOString(),
        updatedAt: o.updated_at.toISOString(),
      });
    }

    const aRes = await this.db.query<{
      id: string;
      offer_id: string;
      provider: AgreementSummary['provider'];
      estamp_ref: string | null;
      estamp_state: string | null;
      seeker_signed: boolean;
      landlord_signed: boolean;
      signed_pdf_sha256: string | null;
      police_verif_status: AgreementSummary['policeVerifStatus'];
      status: AgreementSummary['status'];
      signed_at: Date | null;
    }>(`
      SELECT id, offer_id, provider, estamp_ref, estamp_state, seeker_signed, landlord_signed,
             signed_pdf_sha256, police_verif_status, status, signed_at
      FROM agreements
    `);
    for (const a of aRes.rows) {
      const offer = this.offers.get(a.offer_id);
      if (!offer) continue;
      offer.agreement = {
        id: a.id,
        offerId: a.offer_id,
        provider: a.provider,
        estampRef: a.estamp_ref ?? '',
        estampState: a.estamp_state ?? 'Madhya Pradesh',
        seekerSigned: a.seeker_signed,
        landlordSigned: a.landlord_signed,
        sha256Hash: a.signed_pdf_sha256 ?? '',
        policeVerifStatus: a.police_verif_status,
        status: a.status,
        signedAt: a.signed_at ? a.signed_at.toISOString() : null,
      };
    }

    const iRes = await this.db.query<{
      id: string;
      invoice_number: string;
      offer_id: string;
      sac_code: string;
      taxable_paise: string;
      cgst_paise: string;
      sgst_paise: string;
      total_paise: string;
      issued_at: Date;
    }>(`
      SELECT id, invoice_number, offer_id, sac_code,
             taxable_paise::text, cgst_paise::text, sgst_paise::text, total_paise::text, issued_at
      FROM invoices
    `);
    for (const inv of iRes.rows) {
      const offer = this.offers.get(inv.offer_id);
      if (!offer) continue;
      offer.invoice = {
        id: inv.id,
        invoiceNumber: inv.invoice_number,
        offerId: inv.offer_id,
        sacCode: inv.sac_code,
        taxablePaise: Number(inv.taxable_paise),
        cgstPaise: Number(inv.cgst_paise),
        sgstPaise: Number(inv.sgst_paise),
        totalPaise: Number(inv.total_paise),
        issuedAt: inv.issued_at.toISOString(),
      };
    }
  }

  private get webhookSecret(): string {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
    if (secret) return secret;
    if (process.env.NODE_ENV === 'production') {
      throw new InternalServerErrorException({
        code: 'WEBHOOK_SECRET_MISSING',
        message: 'RAZORPAY_WEBHOOK_SECRET must be configured in production.',
      });
    }
    return 'dev_razorpay_webhook_secret';
  }

  private assertParty(offer: InternalOffer, viewerId: string, isAdmin = false) {
    if (!isAdmin && offer.seekerId !== viewerId && offer.landlordId !== viewerId) {
      throw new ForbiddenException({
        code: 'OFFER_FORBIDDEN',
        message: 'You are not a party to this offer.',
      });
    }
  }

  private toPublic(o: InternalOffer, viewerUserId: string, isAdmin = false): OfferSummary {
    const isSeeker = viewerUserId === o.seekerId || isAdmin;
    const { moveInOtpPlain: _p, moveInOtpHash: _h, ...rest } = o;
    return {
      ...rest,
      moveInOtp: isSeeker ? o.moveInOtpPlain : null,
    };
  }

  private getInternal(offerId: string): InternalOffer {
    const o = this.offers.get(offerId);
    if (!o) throw new NotFoundException({ code: 'OFFER_NOT_FOUND', message: 'Offer not found' });
    return o;
  }

  async createOfferAndReserve(seekerId: string, input: CreateOfferRequest): Promise<OfferSummary> {
    await this.expireStaleHolds();
    const listing = this.inventory.findByIdOrSlug(input.listingId);

    if (this.lockedListings.has(listing.id)) {
      throw new ConflictException({
        code: 'LISTING_LOCK_CONTENTION',
        message: 'Another reservation is currently processing for this property. Please retry.',
      });
    }

    this.lockedListings.add(listing.id);
    try {
      const seeker = await this.authStore.findById(seekerId);
      if (seekerId === listing.ownerId) {
        throw new BadRequestException({
          code: 'CANNOT_BOOK_OWN_LISTING',
          message: 'Property owners cannot create a booking offer on their own listing.',
        });
      }
      const activeUnpaidOffers = Array.from(this.offers.values()).filter(
        (o) => o.seekerId === seekerId && o.status === 'accepted_awaiting_token',
      ).length;
      if (activeUnpaidOffers >= 2) {
        throw new BadRequestException({
          code: 'ACTIVE_OFFER_LIMIT',
          message:
            'You already have 2 pending booking offers. Complete or cancel an existing offer before reserving another home.',
        });
      }
      if (listing.status !== 'active_verified' && listing.status !== 'stale_warning') {
        throw new ConflictException({
          code: 'LISTING_NOT_BOOKABLE',
          message: `Listing is currently "${listing.status}" and cannot be reserved.`,
        });
      }
      const platformFeePaise = listing.isPrivateRoom
        ? Math.round(listing.rentMonthlyPaise * 0.35)
        : Math.round(listing.rentMonthlyPaise * 0.5);
      const gstPaise = Math.round(platformFeePaise * 0.18);
      const offerId = randomUUID();
      const otpPlain = String(randomInt(1000, 10000));
      const otpHash = hmacOtpHex(otpPlain, `offer:${offerId}`);
      const nowIso = new Date().toISOString();
      const moveInDate = input.moveInDate ?? new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(moveInDate) || !Number.isFinite(Date.parse(`${moveInDate}T00:00:00Z`))) {
        throw new BadRequestException({
          code: 'INVALID_MOVE_IN_DATE',
          message: 'moveInDate must be a valid YYYY-MM-DD date.',
        });
      }
      const holdExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const { orderId: pgOrderId } = await createRazorpayOrder({
        offerId,
        amountPaise: input.tokenPaise,
        listingId: listing.id,
        seekerId,
      });
      let validClosingCaptainId: string | null = input.closingCaptainId ?? null;

      if (this.db.isConnected) {
        await this.db.withTransaction(async (client) => {
          const lockRes = await client.query<{ status: string }>(
            `SELECT status FROM listings WHERE id = $1 FOR UPDATE`,
            [listing.id],
          );
          const dbStatus = lockRes.rows[0]?.status ?? listing.status;
          if (dbStatus !== 'active_verified' && dbStatus !== 'stale_warning') {
            throw new ConflictException({
              code: 'LISTING_ALREADY_RESERVED',
              message: `Listing is currently "${dbStatus}" and cannot be booked.`,
            });
          }

          if (validClosingCaptainId) {
            const capCheck = await client.query(
              `SELECT 1 FROM captains WHERE user_id = $1`,
              [validClosingCaptainId],
            );
            if (!capCheck.rowCount) validClosingCaptainId = null;
          }

          await client.query(
            `UPDATE listings SET status = 'reserved', reserved_until = $2 WHERE id = $1`,
            [listing.id, holdExpiresAt],
          );

          await client.query(
            `INSERT INTO offers (
              id, listing_id, seeker_id, landlord_id, closing_captain_id,
              agreed_rent_paise, agreed_deposit_paise, agreed_maint_paise,
              token_paise, platform_fee_paise, gst_paise, move_in_date, lock_in_months,
              status, hold_expires_at, move_in_otp_hash, pg_order_id, idempotency_key
            ) VALUES (
              $1, $2, $3, $4, $5,
              $6, $7, $8,
              $9, $10, $11, $12::date, $13,
              'accepted_awaiting_token', $14, $15, $16, $17
            )`,
            [
              offerId,
              listing.id,
              seekerId,
              listing.ownerId,
              validClosingCaptainId,
              listing.rentMonthlyPaise,
              listing.depositPaise,
              listing.maintenancePaise,
              input.tokenPaise,
              platformFeePaise,
              gstPaise,
              moveInDate,
              listing.lockInMonths,
              holdExpiresAt,
              otpHash,
              pgOrderId,
              `offer_create:${offerId}`,
            ],
          );
        });
      }

      await this.inventory.updateStatus(listing.id, 'reserved', listing.ownerId, true);

      const offer: InternalOffer = {
        id: offerId,
        listingId: listing.id,
        listingSlug: listing.slug,
        listingTitle: listing.title,
        propertyName: listing.propertyName,
        locality: listing.locality,
        seekerId,
        seekerName: seeker?.fullName ?? 'Seeker',
        landlordId: listing.ownerId,
        closingCaptainId: validClosingCaptainId,
        agreedRentPaise: listing.rentMonthlyPaise,
        agreedDepositPaise: listing.depositPaise,
        agreedMaintPaise: listing.maintenancePaise,
        tokenPaise: input.tokenPaise,
        platformFeePaise,
        gstPaise,
        moveInDate,
        lockInMonths: listing.lockInMonths,
        status: 'accepted_awaiting_token',
        holdExpiresAt,
        moveInOtp: null,
        moveInOtpPlain: otpPlain,
        moveInOtpHash: otpHash,
        pgOrderId,
        pgPaymentId: null,
        agreement: null,
        invoice: null,
        disputeReason: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.offers.set(offerId, offer);
      if (this.db.isConnected) {
        void this.db
          .query(
            `INSERT INTO analytics_events (event_name, user_id, listing_id, locality, properties)
             VALUES ('offer_created', $1, $2, $3, $4::jsonb)`,
            [seekerId, listing.id, listing.locality, JSON.stringify({ tokenPaise: input.tokenPaise })],
          )
          .catch(() => undefined);
      }
      return this.toPublic(offer, seekerId);
    } finally {
      this.lockedListings.delete(listing.id);
    }
  }

  listMine(userId: string, isAdmin: boolean): OfferSummary[] {
    return Array.from(this.offers.values())
      .filter((o) => isAdmin || o.seekerId === userId || o.landlordId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => this.toPublic(o, userId, isAdmin));
  }

  getOffer(offerId: string, viewerId: string, isAdmin = false): OfferSummary {
    const offer = this.getInternal(offerId);
    this.assertParty(offer, viewerId, isAdmin);
    return this.toPublic(offer, viewerId, isAdmin);
  }

  async getLedger(offerId: string, viewerId?: string, isAdmin = false): Promise<OfferLedgerResponse> {
    const offer = this.getInternal(offerId);
    if (viewerId) this.assertParty(offer, viewerId, isAdmin);
    return this.ledger.getOfferLedgerAsync(offerId);
  }

  signWebhookPayload(rawPayload: string): string {
    return createHmac('sha256', this.webhookSecret).update(rawPayload).digest('hex');
  }

  async handlePaymentWebhook(
    rawPayload: string,
    signatureHex: string,
    eventId?: string,
  ): Promise<OfferSummary> {
    const expected = this.signWebhookPayload(rawPayload);
    if (!signatureHex || !safeCompareHex(signatureHex, expected)) {
      throw new UnauthorizedException({
        code: 'WEBHOOK_SIGNATURE_INVALID',
        message: 'HMAC-SHA256 signature verification failed.',
      });
    }

    let parsed: {
      offerId?: string;
      pgPaymentId?: string;
      event?: string;
      amount?: number;
      order_id?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            notes?: { offerId?: string };
          };
        };
      };
    };
    try {
      parsed = JSON.parse(rawPayload) as typeof parsed;
    } catch {
      throw new BadRequestException({
        code: 'WEBHOOK_INVALID_JSON',
        message: 'Webhook payload is not valid JSON.',
      });
    }
    if (parsed.event !== 'payment.captured') {
      throw new BadRequestException({
        code: 'WEBHOOK_UNSUPPORTED_EVENT',
        message: `Ignoring unsupported webhook event "${parsed.event ?? 'missing'}".`,
      });
    }
    // Support both real Razorpay webhooks (payload.payment.entity) and legacy internal flat format
    const rzEntity = parsed.payload?.payment?.entity;
    const offerId = rzEntity?.notes?.offerId ?? parsed.offerId;
    const paymentId = rzEntity?.id ?? parsed.pgPaymentId;
    const capturedAmount = rzEntity?.amount ?? parsed.amount;
    const capturedOrderId = rzEntity?.order_id ?? parsed.order_id;
    if (!offerId || !paymentId) {
      throw new BadRequestException({
        code: 'WEBHOOK_MISSING_FIELDS',
        message: 'Webhook payload must include offerId and pgPaymentId.',
      });
    }
    const offer = this.getInternal(offerId);

    const replayKey = eventId ? `evt:${eventId}` : undefined;
    const paymentReplayKey = paymentId ? `pay:${paymentId}` : undefined;
    if (
      (replayKey && this.processedWebhookEvents.has(replayKey)) ||
      (paymentReplayKey && this.processedWebhookEvents.has(paymentReplayKey))
    ) {
      return this.toPublic(offer, offer.seekerId, true);
    }

    if (rzEntity) {
      if (typeof capturedAmount !== 'number' || capturedAmount !== offer.tokenPaise) {
        throw new BadRequestException({
          code: 'WEBHOOK_AMOUNT_MISMATCH',
          message: `Captured amount (${String(capturedAmount)}) does not match expected token (${offer.tokenPaise}).`,
        });
      }
      if (offer.pgOrderId && capturedOrderId !== offer.pgOrderId) {
        throw new BadRequestException({
          code: 'WEBHOOK_ORDER_MISMATCH',
          message: 'Webhook order_id does not match the offer payment order.',
        });
      }
    } else {
      if (typeof capturedAmount === 'number' && capturedAmount !== offer.tokenPaise) {
        throw new BadRequestException({
          code: 'WEBHOOK_AMOUNT_MISMATCH',
          message: `Captured amount (${capturedAmount}) does not match expected token (${offer.tokenPaise}).`,
        });
      }
      if (capturedOrderId && offer.pgOrderId && capturedOrderId !== offer.pgOrderId) {
        throw new BadRequestException({
          code: 'WEBHOOK_ORDER_MISMATCH',
          message: 'Webhook order_id does not match the offer payment order.',
        });
      }
    }

    await this.expireStaleHolds();

    if (
      offer.status !== 'accepted_awaiting_token' ||
      (offer.holdExpiresAt !== null && new Date(offer.holdExpiresAt).getTime() <= Date.now())
    ) {
      this.logger.warn(
        `payment.captured arrived for offer ${offer.id} in state "${offer.status}" (payment ${paymentId}) — manual refund/reconciliation required.`,
      );
      return this.toPublic(offer, offer.seekerId, true);
    }

    const holdExpiresAt = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
    const lines = [
      {
        accountCode: 'pg:razorpay_clearing',
        direction: 'debit' as const,
        amountPaise: offer.tokenPaise,
        description: `Token captured via PA (${paymentId})`,
        pgReferenceId: paymentId,
      },
      {
        accountCode: `escrow:offer:${offer.id}`,
        direction: 'credit' as const,
        amountPaise: offer.tokenPaise,
        description: 'Token held in regulated PA escrow until move-in',
        pgReferenceId: paymentId,
      },
    ];

    if (this.db.isConnected) {
      const transitioned = await this.db.withTransaction(async (client) => {
        const lock = await client.query<{ status: string }>(
          `SELECT status FROM offers WHERE id = $1 FOR UPDATE`,
          [offer.id],
        );
        if (lock.rows[0]?.status !== 'accepted_awaiting_token') return false;

        await client.query(
          `UPDATE offers SET pg_payment_id = $2, status = 'token_paid_escrow', hold_expires_at = $3 WHERE id = $1`,
          [offer.id, paymentId, holdExpiresAt],
        );
        await this.ledger.postJournalAsync(offer.id, `token_capture:${offer.id}`, lines, client);
        return true;
      });
      if (!transitioned) {
        return this.toPublic(offer, offer.seekerId, true);
      }
    } else {
      this.ledger.postJournal(offer.id, `token_capture:${offer.id}`, lines);
    }

    offer.pgPaymentId = paymentId;
    offer.status = 'token_paid_escrow';
    offer.holdExpiresAt = holdExpiresAt;
    offer.updatedAt = new Date().toISOString();

    if (this.processedWebhookEvents.size >= 10_000) {
      this.processedWebhookEvents.clear();
    }
    if (replayKey) this.processedWebhookEvents.add(replayKey);
    if (paymentReplayKey) this.processedWebhookEvents.add(paymentReplayKey);

    return this.toPublic(offer, offer.seekerId, true);
  }

  async simulatePaymentCapture(offerId: string, viewerId: string, isAdmin = false): Promise<OfferSummary> {
    const offer = this.getInternal(offerId);
    this.assertParty(offer, viewerId, isAdmin);
    const payload = JSON.stringify({
      event: 'payment.captured',
      offerId: offer.id,
      pgPaymentId: `pay_${randomUUID().slice(0, 12)}`,
    });
    const sig = this.signWebhookPayload(payload);
    const updated = await this.handlePaymentWebhook(payload, sig);
    return this.toPublic(this.getInternal(updated.id), viewerId, isAdmin);
  }

  async initAgreement(offerId: string, viewerId: string, isAdmin = false): Promise<OfferSummary> {
    const offer = this.getInternal(offerId);
    this.assertParty(offer, viewerId, isAdmin);
    if (offer.status !== 'token_paid_escrow' && offer.status !== 'kyc_and_esign') {
      throw new BadRequestException({
        code: 'TOKEN_NOT_PAID',
        message: 'Pay escrow token before generating e-Agreement.',
      });
    }
    if (offer.agreement?.status === 'completed' || offer.agreement?.status === 'partially_signed') {
      throw new ConflictException({
        code: 'AGREEMENT_ALREADY_SIGNED',
        message: 'Agreement signing has already started or completed; it cannot be overwritten.',
      });
    }

    const digest = sha256Hex(`${offer.id}:${offer.agreedRentPaise}:${offer.moveInDate}`);
    let agreementId = offer.agreement?.id ?? randomUUID();
    const landlord = await this.authStore.findById(offer.landlordId);
    const { provider, providerDocId, estampRef } = await createLeegalityAgreement(
      {
        offerId: offer.id,
        title: offer.listingTitle,
        seekerName: offer.seekerName,
        landlordName: landlord?.fullName ?? 'Property Owner',
        monthlyRentInr: Math.round(offer.agreedRentPaise / 100),
        depositInr: Math.round(offer.agreedDepositPaise / 100),
        moveInDate: offer.moveInDate,
        estampState: 'Madhya Pradesh',
      },
      digest,
    );

    if (this.db.isConnected) {
      await this.db.withTransaction(async (client) => {
        const upRes = await client.query<{ id: string }>(
          `INSERT INTO agreements (
            id, offer_id, provider, provider_doc_id, estamp_ref, estamp_state, signed_pdf_sha256,
            seeker_signed, landlord_signed, police_verif_status, status
          ) VALUES ($1, $2, $3, $4, $5, 'Madhya Pradesh', $6, FALSE, FALSE, 'packet_ready', 'awaiting_signatures')
          ON CONFLICT (offer_id) DO UPDATE SET
            provider = EXCLUDED.provider,
            provider_doc_id = EXCLUDED.provider_doc_id,
            estamp_ref = EXCLUDED.estamp_ref,
            signed_pdf_sha256 = EXCLUDED.signed_pdf_sha256,
            seeker_signed = FALSE,
            landlord_signed = FALSE,
            status = 'awaiting_signatures'
          WHERE agreements.status <> 'completed'
          RETURNING id`,
          [agreementId, offer.id, provider, providerDocId, estampRef, digest],
        );
        if (!upRes.rows[0]) {
          throw new ConflictException({
            code: 'AGREEMENT_ALREADY_SIGNED',
            message: 'Both parties have already signed this agreement; it cannot be overwritten.',
          });
        }
        agreementId = upRes.rows[0].id;
        await client.query(
          `UPDATE offers SET status = 'kyc_and_esign' WHERE id = $1`,
          [offer.id],
        );
      });
    }

    const agreement: AgreementSummary = {
      id: agreementId,
      offerId: offer.id,
      provider,
      estampRef,
      estampState: 'Madhya Pradesh',
      seekerSigned: false,
      landlordSigned: false,
      sha256Hash: digest,
      policeVerifStatus: 'packet_ready',
      status: 'awaiting_signatures',
      signedAt: null,
    };
    offer.agreement = agreement;
    offer.status = 'kyc_and_esign';
    offer.updatedAt = new Date().toISOString();
    return this.toPublic(offer, viewerId, isAdmin);
  }

  async signAgreement(
    offerId: string,
    party: 'seeker' | 'landlord',
    viewerId: string,
    isAdmin = false,
  ): Promise<OfferSummary> {
    const offer = this.getInternal(offerId);
    this.assertParty(offer, viewerId, isAdmin);
    if (!isAdmin) {
      if (party === 'seeker' && viewerId !== offer.seekerId) {
        throw new ForbiddenException({ code: 'SIGN_FORBIDDEN', message: 'Only the seeker can sign as seeker.' });
      }
      if (party === 'landlord' && viewerId !== offer.landlordId) {
        throw new ForbiddenException({ code: 'SIGN_FORBIDDEN', message: 'Only the landlord can sign as landlord.' });
      }
    }
    if (offer.status !== 'token_paid_escrow' && offer.status !== 'kyc_and_esign') {
      throw new BadRequestException({
        code: 'INVALID_OFFER_STATE',
        message: `Agreement cannot be signed while offer is "${offer.status}".`,
      });
    }
    if (!offer.agreement) {
      throw new BadRequestException({ code: 'AGREEMENT_MISSING', message: 'Initialize agreement first.' });
    }
    let nextSeeker = party === 'seeker' ? true : offer.agreement.seekerSigned;
    let nextLandlord = party === 'landlord' ? true : offer.agreement.landlordSigned;
    let nextStatus: AgreementSummary['status'] =
      nextSeeker && nextLandlord ? 'completed' : 'partially_signed';
    let signedAt: string | null = nextStatus === 'completed' ? new Date().toISOString() : null;

    if (this.db.isConnected) {
      const updated = await this.db.withTransaction(async (client) => {
        const cur = await client.query<{ seeker_signed: boolean; landlord_signed: boolean }>(
          `SELECT seeker_signed, landlord_signed FROM agreements WHERE offer_id = $1 FOR UPDATE`,
          [offer.id],
        );
        const row = cur.rows[0];
        if (!row) return null;
        const sSigned = party === 'seeker' ? true : Boolean(row.seeker_signed);
        const lSigned = party === 'landlord' ? true : Boolean(row.landlord_signed);
        const status: AgreementSummary['status'] =
          sSigned && lSigned ? 'completed' : 'partially_signed';
        const sAt = status === 'completed' ? new Date().toISOString() : null;
        await client.query(
          `UPDATE agreements
           SET seeker_signed = $2, landlord_signed = $3, status = $4, signed_at = $5
           WHERE offer_id = $1`,
          [offer.id, sSigned, lSigned, status, sAt],
        );
        return { sSigned, lSigned, status, sAt };
      });
      if (updated) {
        nextSeeker = updated.sSigned;
        nextLandlord = updated.lSigned;
        nextStatus = updated.status;
        signedAt = updated.sAt;
      }
    }

    offer.agreement.seekerSigned = nextSeeker;
    offer.agreement.landlordSigned = nextLandlord;
    offer.agreement.status = nextStatus;
    offer.agreement.signedAt = signedAt;
    offer.updatedAt = new Date().toISOString();
    return this.toPublic(offer, viewerId, isAdmin);
  }

  private async incrementMoveInOtpAttempts(offerId: string): Promise<number> {
    if (this.db.isConnected) {
      try {
        const res = await this.db.query<{ move_in_otp_attempts: number }>(
          `UPDATE offers
           SET move_in_otp_attempts = move_in_otp_attempts + 1
           WHERE id = $1
           RETURNING move_in_otp_attempts`,
          [offerId],
        );
        if (res.rows[0]) {
          const count = Number(res.rows[0].move_in_otp_attempts);
          this.moveInOtpAttempts.set(offerId, count);
          return count;
        }
      } catch (err) {
        if ((err as { code?: string })?.code !== '42703') {
          this.logger.warn(`move_in_otp_attempts update failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
    const next = (this.moveInOtpAttempts.get(offerId) ?? 0) + 1;
    this.moveInOtpAttempts.set(offerId, next);
    return next;
  }

  private async resetMoveInOtpAttempts(offerId: string): Promise<void> {
    this.moveInOtpAttempts.delete(offerId);
    if (this.db.isConnected) {
      try {
        await this.db.query(
          `UPDATE offers SET move_in_otp_attempts = 0 WHERE id = $1`,
          [offerId],
        );
      } catch (err) {
        if ((err as { code?: string })?.code !== '42703') {
          this.logger.warn(`move_in_otp_attempts reset failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
  }

  async confirmMoveInAndSettle(offerId: string, otp: string, viewerId: string, isAdmin = false): Promise<OfferSummary> {
    const offer = this.getInternal(offerId);
    this.assertParty(offer, viewerId, isAdmin);
    if (offer.status === 'disputed' || offer.status === 'refunded') {
      throw new BadRequestException({ code: 'OFFER_FROZEN', message: `Offer is "${offer.status}" — payout frozen.` });
    }
    if (offer.status !== 'kyc_and_esign') {
      throw new BadRequestException({
        code: 'AGREEMENT_REQUIRED',
        message: 'Both parties must initialize and complete the e-Agreement before move-in settlement.',
      });
    }
    if (offer.agreement?.status !== 'completed') {
      throw new BadRequestException({
        code: 'AGREEMENT_NOT_SIGNED',
        message: 'Agreement must be signed by both seeker and landlord before releasing escrow.',
      });
    }
    const attempts = await this.incrementMoveInOtpAttempts(offer.id);
    if (attempts > this.maxMoveInOtpAttempts) {
      throw new BadRequestException({
        code: 'OTP_MAX_ATTEMPTS',
        message: 'Too many invalid OTP attempts. Ask the seeker to regenerate the move-in OTP.',
      });
    }

    if (!safeCompareHex(hmacOtpHex(otp, `offer:${offer.id}`), offer.moveInOtpHash)) {
      throw new BadRequestException({
        code: 'MOVE_IN_OTP_INVALID',
        message: `Invalid 4-digit Move-In OTP. ${Math.max(0, this.maxMoveInOtpAttempts - attempts)} attempts remaining.`,
      });
    }
    await this.resetMoveInOtpAttempts(offer.id);

    const taxableFeePaise = Math.min(offer.platformFeePaise, Math.round(offer.tokenPaise * 0.3));
    const cgstPaise = Math.round(taxableFeePaise * 0.09);
    const sgstPaise = Math.round(taxableFeePaise * 0.09);
    const captainBonusPaise = offer.closingCaptainId ? Math.round(taxableFeePaise * 0.35) : 0;
    const netPlatformRevPaise = taxableFeePaise - captainBonusPaise;
    const landlordRemainderPaise = offer.tokenPaise - netPlatformRevPaise - captainBonusPaise - cgstPaise - sgstPaise;
    if (landlordRemainderPaise <= 0) {
      throw new BadRequestException({
        code: 'TOKEN_TOO_SMALL_FOR_SPLIT',
        message: 'Escrow token amount is too small to cover platform fee, GST, and landlord settlement.',
      });
    }

    const lines = [
      {
        accountCode: `escrow:offer:${offer.id}`,
        direction: 'debit' as const,
        amountPaise: offer.tokenPaise,
        description: 'Release held token escrow on verified move-in',
      },
      {
        accountCode: 'platform:fee_rev',
        direction: 'credit' as const,
        amountPaise: netPlatformRevPaise,
        description: 'Platform brokerage fee (net of captain split)',
      },
      {
        accountCode: 'tax:gst_payable',
        direction: 'credit' as const,
        amountPaise: cgstPaise + sgstPaise,
        description: '18% GST on brokerage (9% CGST + 9% SGST)',
      },
      {
        accountCode: `landlord:${offer.landlordId}`,
        direction: 'credit' as const,
        amountPaise: landlordRemainderPaise,
        description: 'Token balance settled to landlord linked account',
      },
    ];
    if (captainBonusPaise > 0 && offer.closingCaptainId) {
      lines.push({
        accountCode: `captain:${offer.closingCaptainId}`,
        direction: 'credit' as const,
        amountPaise: captainBonusPaise,
        description: 'Closing bonus to Visit Captain',
      });
    }

    let invoice: InvoiceSummary;
    if (this.db.isConnected) {
      invoice = await this.db.withTransaction(async (client) => {
        const lock = await client.query<{ status: string }>(
          `SELECT status FROM offers WHERE id = $1 FOR UPDATE`,
          [offer.id],
        );
        if (lock.rows[0]?.status !== 'kyc_and_esign') {
          throw new ConflictException({
            code: 'OFFER_STATE_CHANGED',
            message: `Offer is no longer ready for settlement (current status: ${lock.rows[0]?.status ?? 'missing'}).`,
          });
        }
        await client.query(`UPDATE listings SET status = 'occupied' WHERE id = $1`, [offer.listingId]);
        await this.ledger.postJournalAsync(offer.id, `escrow_settle:${offer.id}`, lines, client);

        const seqRes = await client.query<{ seq: string }>(`SELECT nextval('invoice_number_seq')::text AS seq`);
        const invoiceNumber = `RL/2026-27/${seqRes.rows[0]!.seq.padStart(6, '0')}`;
        const invRes = await client.query<{ id: string; issued_at: Date }>(
          `INSERT INTO invoices (
            invoice_number, offer_id, recipient_user_id, sac_code,
            taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise
          ) VALUES ($1, $2, $3, '997222', $4, $5, $6, 0, $7)
          RETURNING id, issued_at`,
          [invoiceNumber, offer.id, offer.seekerId, taxableFeePaise, cgstPaise, sgstPaise, taxableFeePaise + cgstPaise + sgstPaise],
        );

        await client.query(
          `UPDATE offers SET status = 'settled', move_in_confirmed_at = NOW() WHERE id = $1`,
          [offer.id],
        );
        // Unlock direct phone/email sharing in the chat thread once booking settles
        await client.query(
          `UPDATE chat_threads SET contact_unlocked = TRUE WHERE listing_id = $1 AND seeker_id = $2`,
          [offer.listingId, offer.seekerId],
        );

        return {
          id: invRes.rows[0]!.id,
          invoiceNumber,
          offerId: offer.id,
          sacCode: '997222',
          taxablePaise: taxableFeePaise,
          cgstPaise,
          sgstPaise,
          totalPaise: taxableFeePaise + cgstPaise + sgstPaise,
          issuedAt: invRes.rows[0]!.issued_at.toISOString(),
        };
      });
    } else {
      this.ledger.postJournal(offer.id, `escrow_settle:${offer.id}`, lines);
      invoice = {
        id: randomUUID(),
        invoiceNumber: `RL/2026-27/${String(this.invoiceSeq++).padStart(6, '0')}`,
        offerId: offer.id,
        sacCode: '997222',
        taxablePaise: taxableFeePaise,
        cgstPaise,
        sgstPaise,
        totalPaise: taxableFeePaise + cgstPaise + sgstPaise,
        issuedAt: new Date().toISOString(),
      };
    }

    await this.inventory.updateStatus(offer.listingId, 'occupied', offer.landlordId, true);
    offer.invoice = invoice;
    offer.status = 'settled';
    offer.updatedAt = new Date().toISOString();
    if (this.db.isConnected) {
      void this.db
        .query(
          `INSERT INTO analytics_events (event_name, user_id, listing_id, locality, properties)
           VALUES ('deal_closed', $1, $2, $3, $4::jsonb)`,
          [offer.seekerId, offer.listingId, offer.locality, JSON.stringify({ invoiceNumber: invoice.invoiceNumber })],
        )
        .catch(() => undefined);
    }
    return this.toPublic(offer, viewerId, isAdmin);
  }

  async raiseDispute(offerId: string, reason: string, viewerId: string, isAdmin = false): Promise<OfferSummary> {
    const offer = this.getInternal(offerId);
    this.assertParty(offer, viewerId, isAdmin);
    if (offer.status === 'accepted_awaiting_token') {
      throw new BadRequestException({
        code: 'OFFER_UNPAID',
        message: 'No escrow payment has been captured for this offer yet.',
      });
    }
    if (offer.status === 'settled' || offer.status === 'refunded' || offer.status === 'cancelled') {
      throw new BadRequestException({ code: 'CANNOT_DISPUTE', message: `Offer already ${offer.status}` });
    }
    if (this.db.isConnected) {
      const upd = await this.db.query(
        `UPDATE offers SET status = 'disputed', dispute_reason = $2
         WHERE id = $1 AND status NOT IN ('settled', 'refunded', 'cancelled', 'accepted_awaiting_token')`,
        [offer.id, reason],
      );
      if (upd.rowCount === 0) {
        throw new ConflictException({
          code: 'OFFER_STATE_CHANGED',
          message: 'Offer state changed and can no longer be disputed.',
        });
      }
    }
    offer.status = 'disputed';
    offer.disputeReason = reason;
    offer.updatedAt = new Date().toISOString();
    return this.toPublic(offer, viewerId, isAdmin);
  }

  async refundEscrow(offerId: string, viewerId: string, isAdmin = false): Promise<OfferSummary> {
    const offer = this.getInternal(offerId);
    this.assertParty(offer, viewerId, isAdmin);
    if (offer.status === 'disputed' && !isAdmin) {
      throw new ForbiddenException({
        code: 'DISPUTE_ADMIN_REQUIRED',
        message: 'Disputed escrows must be resolved by Trust & Safety before refund.',
      });
    }
    if (offer.agreement?.status === 'completed' && !isAdmin) {
      throw new ForbiddenException({
        code: 'AGREEMENT_SIGNED_ADMIN_REQUIRED',
        message: 'Signed agreements require Trust & Safety review before refunding escrow.',
      });
    }
    if (offer.status !== 'disputed' && offer.status !== 'token_paid_escrow' && offer.status !== 'kyc_and_esign') {
      throw new BadRequestException({ code: 'CANNOT_REFUND', message: `Offer in "${offer.status}" cannot be refunded.` });
    }

    const lines = [
      {
        accountCode: `escrow:offer:${offer.id}`,
        direction: 'debit' as const,
        amountPaise: offer.tokenPaise,
        description: 'Escrow reversal for refund',
      },
      {
        accountCode: `refund:seeker:${offer.seekerId}`,
        direction: 'credit' as const,
        amountPaise: offer.tokenPaise,
        description: '100% Token Deposit Shield refund to seeker',
      },
    ];

    if (this.db.isConnected) {
      await this.db.withTransaction(async (client) => {
        const lock = await client.query<{ status: string }>(
          `SELECT status FROM offers WHERE id = $1 FOR UPDATE`,
          [offer.id],
        );
        const curStatus = lock.rows[0]?.status;
        if (curStatus !== 'disputed' && curStatus !== 'token_paid_escrow' && curStatus !== 'kyc_and_esign') {
          throw new ConflictException({
            code: 'OFFER_STATE_CHANGED',
            message: `Offer can no longer be refunded (current status: ${curStatus ?? 'missing'}).`,
          });
        }
        await this.ledger.postJournalAsync(offer.id, `escrow_refund:${offer.id}`, lines, client);
        await client.query(`UPDATE offers SET status = 'refunded' WHERE id = $1`, [offer.id]);
        await client.query(`UPDATE listings SET status = 'active_verified' WHERE id = $1`, [offer.listingId]);
      });
    } else {
      this.ledger.postJournal(offer.id, `escrow_refund:${offer.id}`, lines);
    }

    offer.status = 'refunded';
    offer.updatedAt = new Date().toISOString();
    await this.inventory.updateStatus(offer.listingId, 'active_verified', offer.landlordId, true);
    return this.toPublic(offer, viewerId, isAdmin);
  }

  async regenerateMoveInOtp(offerId: string, viewerId: string, isAdmin = false): Promise<OfferSummary> {
    const offer = this.getInternal(offerId);
    if (!isAdmin && offer.seekerId !== viewerId) {
      throw new ForbiddenException({
        code: 'OTP_REGENERATE_FORBIDDEN',
        message: 'Only the seeker can regenerate the move-in handover OTP.',
      });
    }
    if (
      offer.status !== 'accepted_awaiting_token' &&
      offer.status !== 'token_paid_escrow' &&
      offer.status !== 'kyc_and_esign'
    ) {
      throw new BadRequestException({
        code: 'INVALID_STATE',
        message: `Cannot regenerate move-in OTP for offer in status "${offer.status}".`,
      });
    }

    const newOtpPlain = String(randomInt(1000, 10000));
    const newOtpHash = hmacOtpHex(newOtpPlain, `offer:${offer.id}`);
    await this.resetMoveInOtpAttempts(offer.id);
    const nowIso = new Date().toISOString();

    if (this.db.isConnected) {
      await this.db.query(
        `UPDATE offers SET move_in_otp_hash = $2, updated_at = NOW() WHERE id = $1`,
        [offer.id, newOtpHash],
      );
    }

    offer.moveInOtpPlain = newOtpPlain;
    offer.moveInOtpHash = newOtpHash;
    offer.updatedAt = nowIso;
    return this.toPublic(offer, viewerId, isAdmin);
  }

  async expireStaleHolds(): Promise<number> {
    const nowMs = Date.now();
    const expired = Array.from(this.offers.values()).filter(
      (o) =>
        o.status === 'accepted_awaiting_token' &&
        o.holdExpiresAt !== null &&
        new Date(o.holdExpiresAt).getTime() <= nowMs,
    );
    if (expired.length === 0) return 0;

    let released = 0;
    for (const offer of expired) {
      if (this.lockedListings.has(offer.listingId)) continue;
      this.lockedListings.add(offer.listingId);
      try {
        if (this.db.isConnected) {
          const didExpire = await this.db.withTransaction(async (client) => {
            const oRes = await client.query<{ status: string }>(
              `SELECT status FROM offers WHERE id = $1 FOR UPDATE`,
              [offer.id],
            );
            if (oRes.rows[0]?.status !== 'accepted_awaiting_token') return false;
            await client.query(
              `UPDATE offers SET status = 'cancelled', dispute_reason = 'Unpaid 15-min reservation hold expired', updated_at = NOW() WHERE id = $1`,
              [offer.id],
            );
            await client.query(
              `UPDATE listings SET status = 'active_verified', reserved_until = NULL WHERE id = $1 AND status = 'reserved'`,
              [offer.listingId],
            );
            return true;
          });
          if (!didExpire) continue;
        }
        offer.status = 'cancelled';
        offer.disputeReason = 'Unpaid 15-min reservation hold expired';
        offer.updatedAt = new Date().toISOString();
        try {
          const listing = this.inventory.findByIdOrSlug(offer.listingId);
          if (listing.status === 'reserved') {
            await this.inventory.updateStatus(offer.listingId, 'active_verified', offer.landlordId, true);
          }
        } catch {
          // ignore if listing no longer in memory
        }
        released += 1;
      } finally {
        this.lockedListings.delete(offer.listingId);
      }
    }
    if (released > 0) {
      this.logger.log(`Expired ${released} unpaid reservation hold(s) and released listings.`);
    }
    return released;
  }
}

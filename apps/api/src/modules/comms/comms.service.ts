import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import type {
  ChatMessage,
  ChatThreadSummary,
  MaskedCallLog,
} from '@roomrenter/contracts';
import { DatabaseService } from '../../common/database.service';
import { AuthStore } from '../auth/auth.store';
import { InventoryStore } from '../inventory/inventory.store';
import { initiateExotelBridge } from './exotel.util';
import { redactPreBookingPii } from './pii-redactor.util';

interface InternalThread {
  id: string;
  listingId: string;
  listingSlug: string;
  listingTitle: string;
  locality: string;
  seekerId: string;
  seekerName: string;
  landlordId: string;
  landlordName: string;
  contactUnlocked: boolean;
  createdAt: string;
}

const VIRTUAL_NUMBER = '+91 731-490-0100'; // Indore STD code placeholder

@Injectable()
export class CommsService implements OnModuleInit {
  private readonly logger = new Logger(CommsService.name);
  private readonly emitter = new EventEmitter();
  private readonly threads = new Map<string, InternalThread>();
  private readonly messages = new Map<string, ChatMessage[]>();
  private readonly callLogs: MaskedCallLog[] = [];
  private readonly providerCallIds = new Map<string, string>();

  constructor(
    private readonly inventory: InventoryStore,
    private readonly authStore: AuthStore,
    private readonly db: DatabaseService,
  ) {
    this.emitter.setMaxListeners(100);
  }

  async onModuleInit() {
    await this.db.ensureConnected();
    if (!this.db.isConnected) return;

    try {
      await this.hydrateFromPostgres();
      this.logger.log(
        `CommsService sharing Neon/PostgreSQL pool (hydrated ${this.threads.size} threads, ${this.callLogs.length} call logs).`,
      );
    } catch (err) {
      this.logger.warn(
        `CommsService hydrate warning: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private async hydrateFromPostgres() {
    const tRes = await this.db.query<{
      id: string;
      listing_id: string;
      listing_slug: string;
      listing_title: string;
      locality: string;
      seeker_id: string;
      seeker_name: string;
      landlord_id: string;
      landlord_name: string;
      contact_unlocked: boolean;
      created_at: Date;
    }>(`
      SELECT
        t.id, t.listing_id, l.slug AS listing_slug, l.title AS listing_title, p.locality,
        t.seeker_id, s.full_name AS seeker_name,
        t.landlord_id, o.full_name AS landlord_name,
        t.contact_unlocked, t.created_at
      FROM chat_threads t
      JOIN listings l ON l.id = t.listing_id
      JOIN properties p ON p.id = l.property_id
      JOIN users s ON s.id = t.seeker_id
      JOIN users o ON o.id = t.landlord_id
      ORDER BY t.created_at DESC
    `);

    this.threads.clear();
    this.messages.clear();
    for (const r of tRes.rows) {
      this.threads.set(r.id, {
        id: r.id,
        listingId: r.listing_id,
        listingSlug: r.listing_slug,
        listingTitle: r.listing_title,
        locality: r.locality,
        seekerId: r.seeker_id,
        seekerName: r.seeker_name,
        landlordId: r.landlord_id,
        landlordName: r.landlord_name,
        contactUnlocked: r.contact_unlocked,
        createdAt: r.created_at.toISOString(),
      });
      this.messages.set(r.id, []);
    }

    const mRes = await this.db.query<{
      id: string;
      thread_id: string;
      sender_id: string;
      sender_name: string;
      body: string;
      was_redacted: boolean;
      redaction_reasons: ChatMessage['redactionReasons'] | null;
      created_at: Date;
    }>(`
      SELECT
        m.id, m.thread_id, m.sender_id, u.full_name AS sender_name,
        m.body, m.was_redacted, m.redaction_reasons, m.created_at
      FROM chat_messages m
      JOIN users u ON u.id = m.sender_id
      ORDER BY m.created_at ASC
    `);
    for (const m of mRes.rows) {
      const list = this.messages.get(m.thread_id);
      if (!list) continue;
      list.push({
        id: m.id,
        threadId: m.thread_id,
        senderId: m.sender_id,
        senderName: m.sender_name,
        body: m.body,
        wasRedacted: m.was_redacted,
        redactionReasons: Array.isArray(m.redaction_reasons) ? m.redaction_reasons : [],
        createdAt: m.created_at.toISOString(),
      });
    }

    const cRes = await this.db.query<{
      id: string;
      listing_id: string | null;
      listing_title: string | null;
      caller_id: string;
      callee_id: string;
      callee_name: string;
      provider_call_id: string | null;
      virtual_number: string | null;
      provider: MaskedCallLog['provider'];
      duration_sec: number;
      status: MaskedCallLog['status'];
      created_at: Date;
    }>(`
      SELECT
        c.id, c.listing_id, l.title AS listing_title,
        c.caller_id, c.callee_id, u.full_name AS callee_name,
        c.provider_call_id, c.virtual_number, c.provider, c.duration_sec, c.status, c.created_at
      FROM masked_call_logs c
      LEFT JOIN listings l ON l.id = c.listing_id
      JOIN users u ON u.id = c.callee_id
      ORDER BY c.created_at DESC
    `);
    this.callLogs.length = 0;
    this.providerCallIds.clear();
    for (const c of cRes.rows) {
      if (c.provider_call_id) this.providerCallIds.set(c.id, c.provider_call_id);
      this.callLogs.push({
        id: c.id,
        listingId: c.listing_id ?? '',
        listingTitle: c.listing_title ?? 'Listing',
        callerId: c.caller_id,
        calleeId: c.callee_id,
        counterpartyName: c.callee_name,
        virtualNumber: c.virtual_number ?? (process.env.EXOTEL_VIRTUAL_NUMBER || VIRTUAL_NUMBER),
        provider: c.provider,
        durationSec: c.duration_sec,
        status: c.status,
        createdAt: c.created_at.toISOString(),
      });
    }
  }

  subscribeThread(threadId: string, listener: (msg: ChatMessage) => void): () => void {
    const ch = `thread:${threadId}`;
    this.emitter.on(ch, listener);
    return () => this.emitter.off(ch, listener);
  }

  private toSummary(t: InternalThread): ChatThreadSummary {
    const list = this.messages.get(t.id) ?? [];
    const last = list[list.length - 1];
    return {
      ...t,
      lastMessagePreview: last ? last.body : null,
      lastMessageAt: last ? last.createdAt : t.createdAt,
      messageCount: list.length,
      redactedCount: list.filter((m) => m.wasRedacted).length,
    };
  }

  private assertParticipant(t: InternalThread, userId: string) {
    if (t.seekerId !== userId && t.landlordId !== userId) {
      throw new ForbiddenException({
        code: 'THREAD_FORBIDDEN',
        message: 'You are not a participant in this chat thread.',
      });
    }
  }

  async createOrGetThread(seekerId: string, listingId: string): Promise<ChatThreadSummary> {
    const listing = this.inventory.findByIdOrSlug(listingId);
    if (seekerId === listing.ownerId) {
      throw new BadRequestException({
        code: 'CANNOT_CHAT_OWN_LISTING',
        message: 'You cannot start a chat thread with yourself on your own listing.',
      });
    }
    if (
      listing.status !== 'active_verified' &&
      listing.status !== 'stale_warning' &&
      listing.status !== 'reserved'
    ) {
      throw new BadRequestException({
        code: 'LISTING_UNAVAILABLE',
        message: `Listing is "${listing.status}" and not open for new messages.`,
      });
    }
    for (const t of this.threads.values()) {
      if (t.listingId === listing.id && t.seekerId === seekerId) {
        return this.toSummary(t);
      }
    }

    const seeker = await this.authStore.findById(seekerId);
    const landlord = await this.authStore.findById(listing.ownerId);
    let threadId: string = randomUUID();
    let createdAt = new Date().toISOString();
    let contactUnlocked = false;

    if (this.db.isConnected) {
      const res = await this.db.query<{ id: string; contact_unlocked: boolean; created_at: Date }>(
        `INSERT INTO chat_threads (id, listing_id, seeker_id, landlord_id, contact_unlocked)
         VALUES ($1, $2, $3, $4, FALSE)
         ON CONFLICT (listing_id, seeker_id) DO UPDATE SET listing_id = EXCLUDED.listing_id
         RETURNING id, contact_unlocked, created_at`,
        [threadId, listing.id, seekerId, listing.ownerId],
      );
      threadId = res.rows[0]!.id;
      contactUnlocked = Boolean(res.rows[0]!.contact_unlocked);
      createdAt = res.rows[0]!.created_at.toISOString();
    }

    const existing = this.threads.get(threadId);
    if (existing) return this.toSummary(existing);

    const thread: InternalThread = {
      id: threadId,
      listingId: listing.id,
      listingSlug: listing.slug,
      listingTitle: listing.title,
      locality: listing.locality,
      seekerId,
      seekerName: seeker?.fullName ?? 'Seeker',
      landlordId: listing.ownerId,
      landlordName: landlord?.fullName ?? 'Property Owner',
      contactUnlocked,
      createdAt,
    };
    this.threads.set(thread.id, thread);
    if (!this.messages.has(thread.id)) this.messages.set(thread.id, []);
    return this.toSummary(thread);
  }

  listThreads(userId: string, isAdmin: boolean): ChatThreadSummary[] {
    return Array.from(this.threads.values())
      .filter((t) => isAdmin || t.seekerId === userId || t.landlordId === userId)
      .map((t) => this.toSummary(t))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  }

  getMessages(threadId: string, userId: string, isAdmin: boolean, limit?: number) {
    const t = this.threads.get(threadId);
    if (!t) throw new NotFoundException({ code: 'THREAD_NOT_FOUND', message: 'Chat thread not found' });
    if (!isAdmin) this.assertParticipant(t, userId);
    const all = this.messages.get(threadId) ?? [];
    const safeLimit =
      limit !== undefined && Number.isFinite(limit)
        ? Math.min(500, Math.max(1, Math.round(limit)))
        : 200;
    const sliced = all.length > safeLimit ? all.slice(-safeLimit) : all;
    return {
      thread: this.toSummary(t),
      messages: sliced,
    };
  }

  async sendMessage(threadId: string, senderId: string, rawBody: string): Promise<ChatMessage> {
    const t = this.threads.get(threadId);
    if (!t) throw new NotFoundException({ code: 'THREAD_NOT_FOUND', message: 'Chat thread not found' });
    this.assertParticipant(t, senderId);
    try {
      const listing = this.inventory.findByIdOrSlug(t.listingId);
      if (listing.status === 'rejected' || listing.status === 'delisted') {
        throw new ForbiddenException({
          code: 'LISTING_CLOSED',
          message: 'Messaging is disabled for delisted or rejected listings.',
        });
      }
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
    }

    // Sync contact_unlocked from Postgres in case BookingService unlocked the thread after settlement
    if (!t.contactUnlocked && this.db.isConnected) {
      const unlockRes = await this.db.query<{ contact_unlocked: boolean }>(
        `SELECT contact_unlocked FROM chat_threads WHERE id = $1`,
        [threadId],
      ).catch(() => null);
      if (unlockRes?.rows[0]?.contact_unlocked) {
        t.contactUnlocked = true;
      }
    }

    const sender = await this.authStore.findById(senderId);

    const redaction = t.contactUnlocked
      ? { sanitized: rawBody, wasRedacted: false, reasons: [] }
      : redactPreBookingPii(rawBody);

    let msgId: string = randomUUID();
    let createdAt = new Date().toISOString();

    if (this.db.isConnected) {
      const res = await this.db.query<{ id: string; created_at: Date }>(
        `INSERT INTO chat_messages (id, thread_id, sender_id, body, was_redacted, redaction_reasons)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         RETURNING id, created_at`,
        [
          msgId,
          threadId,
          senderId,
          redaction.sanitized,
          redaction.wasRedacted,
          JSON.stringify(redaction.reasons),
        ],
      );
      msgId = res.rows[0]!.id;
      createdAt = res.rows[0]!.created_at.toISOString();
    }

    const msg: ChatMessage = {
      id: msgId,
      threadId,
      senderId,
      senderName: sender?.fullName ?? (senderId === t.seekerId ? t.seekerName : t.landlordName),
      body: redaction.sanitized,
      wasRedacted: redaction.wasRedacted,
      redactionReasons: redaction.reasons,
      createdAt,
    };

    const list = this.messages.get(threadId) ?? [];
    list.push(msg);
    this.messages.set(threadId, list);
    this.emitter.emit(`thread:${threadId}`, msg);
    return msg;
  }

  async initiateMaskedCall(
    callerId: string,
    listingId: string,
    threadId?: string,
  ): Promise<MaskedCallLog> {
    const listing = this.inventory.findByIdOrSlug(listingId);
    if (
      listing.status !== 'active_verified' &&
      listing.status !== 'stale_warning' &&
      listing.status !== 'reserved'
    ) {
      throw new BadRequestException({
        code: 'LISTING_NOT_CALLABLE',
        message: `Calls are unavailable while listing is "${listing.status}".`,
      });
    }
    const isOwnerCalling = callerId === listing.ownerId;
    let calleeId = listing.ownerId;
    if (isOwnerCalling) {
      const targetThread = threadId
        ? this.threads.get(threadId)
        : Array.from(this.threads.values()).find(
            (t) => t.listingId === listing.id && t.landlordId === callerId,
          );
      if (
        !targetThread ||
        targetThread.listingId !== listing.id ||
        targetThread.landlordId !== callerId
      ) {
        throw new BadRequestException({
          code: 'NO_CALL_RECIPIENT',
          message: 'No active seeker conversation found for this listing to call.',
        });
      }
      calleeId = targetThread.seekerId;
    }
    const caller = await this.authStore.findById(callerId);
    const counterparty = await this.authStore.findById(calleeId);
    if (
      process.env.EXOTEL_API_KEY?.trim() &&
      (!caller?.phoneE164 || !counterparty?.phoneE164)
    ) {
      throw new BadRequestException({
        code: 'PHONE_REQUIRED_FOR_CALL',
        message: 'Both parties must have a verified phone number linked to place a masked call.',
      });
    }
    const virtualNumber = process.env.EXOTEL_VIRTUAL_NUMBER || VIRTUAL_NUMBER;
    let callId: string = randomUUID();
    const exotel = await initiateExotelBridge({
      fromPhoneE164: caller?.phoneE164 ?? '',
      toPhoneE164: counterparty?.phoneE164 ?? '',
      customField: callId,
    });
    const provider: MaskedCallLog['provider'] = exotel.provider;
    let createdAt = new Date().toISOString();

    if (this.db.isConnected) {
      const res = await this.db.query<{ id: string; created_at: Date }>(
        `INSERT INTO masked_call_logs (
          id, listing_id, caller_id, callee_id, provider_call_id, virtual_number, provider, duration_sec, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 0, 'bridging')
        RETURNING id, created_at`,
        [callId, listing.id, callerId, calleeId, exotel.providerCallId, virtualNumber, provider],
      );
      callId = res.rows[0]!.id;
      createdAt = res.rows[0]!.created_at.toISOString();
    }

    const log: MaskedCallLog = {
      id: callId,
      listingId: listing.id,
      listingTitle: listing.title,
      callerId,
      calleeId,
      counterpartyName: counterparty?.fullName ?? (isOwnerCalling ? 'Seeker' : 'Property Owner'),
      virtualNumber,
      provider,
      durationSec: 0,
      status: 'bridging',
      createdAt,
    };
    this.callLogs.unshift(log);
    if (exotel.providerCallId) this.providerCallIds.set(callId, exotel.providerCallId);
    return log;
  }

  async completeCallWebhook(
    callId: string,
    durationSec: number,
    status: MaskedCallLog['status'],
    providerCallId?: string,
  ): Promise<MaskedCallLog> {
    const found = this.callLogs.find((c) => c.id === callId);
    if (!found) throw new NotFoundException({ code: 'CALL_NOT_FOUND', message: 'Call log not found' });
    const expectedProviderId = this.providerCallIds.get(callId);
    if (expectedProviderId && providerCallId !== expectedProviderId) {
      throw new ForbiddenException({
        code: 'PROVIDER_CALL_ID_MISMATCH',
        message: 'Provider call ID does not match this call record.',
      });
    }
    if (
      found.status === 'completed' ||
      found.status === 'failed' ||
      found.status === 'busy' ||
      found.status === 'no_answer'
    ) {
      return found;
    }
    const rounded = Number.isFinite(durationSec) ? Math.min(14400, Math.max(0, Math.round(durationSec))) : 0;
    if (this.db.isConnected) {
      await this.db.query(
        `UPDATE masked_call_logs SET duration_sec = $2, status = $3 WHERE id = $1 AND status = 'bridging'`,
        [callId, rounded, status],
      );
    }
    found.durationSec = rounded;
    found.status = status;
    return found;
  }

  async endCallByParticipant(
    callId: string,
    actorId: string,
    isAdmin: boolean,
    durationSec: number,
  ): Promise<MaskedCallLog> {
    const found = this.callLogs.find((c) => c.id === callId);
    if (!found) throw new NotFoundException({ code: 'CALL_NOT_FOUND', message: 'Call log not found' });
    if (!isAdmin && found.callerId !== actorId && found.calleeId !== actorId) {
      throw new ForbiddenException({
        code: 'CALL_FORBIDDEN',
        message: 'Only call participants can end this call.',
      });
    }
    return this.finalizeCall(found, durationSec, 'completed');
  }

  private async finalizeCall(
    found: MaskedCallLog,
    durationSec: number,
    status: MaskedCallLog['status'],
  ): Promise<MaskedCallLog> {
    if (
      found.status === 'completed' ||
      found.status === 'failed' ||
      found.status === 'busy' ||
      found.status === 'no_answer'
    ) {
      return found;
    }
    const rounded = Number.isFinite(durationSec) ? Math.min(14400, Math.max(0, Math.round(durationSec))) : 0;
    if (this.db.isConnected) {
      await this.db.query(
        `UPDATE masked_call_logs SET duration_sec = $2, status = $3 WHERE id = $1`,
        [found.id, rounded, status],
      );
    }
    found.durationSec = rounded;
    found.status = status;
    return found;
  }

  listCallLogs(userId: string, isAdmin: boolean): MaskedCallLog[] {
    return this.callLogs.filter(
      (c) => isAdmin || c.callerId === userId || c.calleeId === userId,
    );
  }
}

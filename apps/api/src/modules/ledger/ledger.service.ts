import { randomUUID } from 'node:crypto';
import {
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  Optional,
  type OnModuleInit,
} from '@nestjs/common';
import type { LedgerEntry, OfferLedgerResponse } from '@roomrenter/contracts';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../../common/database.service';

export interface JournalLineInput {
  accountCode: string;
  direction: 'debit' | 'credit';
  amountPaise: number;
  description: string;
  pgReferenceId?: string;
}

interface LedgerRow {
  id: string;
  txn_group_id: string;
  offer_id: string;
  account_code: string;
  direction: 'debit' | 'credit';
  amount_paise: string;
  currency: 'INR';
  pg_reference_id: string | null;
  description: string;
  idempotency_key: string;
  created_at: Date;
}

@Injectable()
export class LedgerService implements OnModuleInit {
  private readonly logger = new Logger(LedgerService.name);
  // Strictly append-only journal (mirrors immutable ledger_entries in schema_v1.sql)
  private readonly entries: LedgerEntry[] = [];
  private readonly idempotencyGroups = new Map<string, string>(); // baseKey -> txnGroupId

  constructor(
    @Optional() @Inject(DatabaseService) private readonly db?: DatabaseService,
  ) {}

  async onModuleInit() {
    if (!this.db) return;
    await this.db.ensureConnected();
    if (this.db.isConnected) {
      this.logger.log('LedgerService sharing Neon/PostgreSQL pool for append-only ledger_entries.');
    }
  }

  private mapRow(row: LedgerRow): LedgerEntry {
    return {
      id: row.id,
      txnGroupId: row.txn_group_id,
      offerId: row.offer_id,
      accountCode: row.account_code,
      direction: row.direction,
      amountPaise: Number(row.amount_paise),
      currency: row.currency,
      pgReferenceId: row.pg_reference_id,
      description: row.description,
      idempotencyKey: row.idempotency_key,
      createdAt: row.created_at.toISOString(),
    };
  }

  private validateLines(lines: JournalLineInput[]) {
    if (lines.length < 2) {
      throw new InternalServerErrorException({
        code: 'LEDGER_MIN_LINES',
        message: 'Double-entry journal requires at least 2 lines.',
      });
    }

    let debits = 0;
    let credits = 0;
    for (const line of lines) {
      if (!Number.isInteger(line.amountPaise) || line.amountPaise <= 0) {
        throw new InternalServerErrorException({
          code: 'LEDGER_INVALID_AMOUNT',
          message: 'Ledger amounts must be positive integer paise.',
        });
      }
      if (line.direction === 'debit') {
        if (debits > Number.MAX_SAFE_INTEGER - line.amountPaise) {
          throw new InternalServerErrorException({
            code: 'LEDGER_OVERFLOW',
            message: 'Ledger debit sum exceeds safe integer precision.',
          });
        }
        debits += line.amountPaise;
      } else {
        if (credits > Number.MAX_SAFE_INTEGER - line.amountPaise) {
          throw new InternalServerErrorException({
            code: 'LEDGER_OVERFLOW',
            message: 'Ledger credit sum exceeds safe integer precision.',
          });
        }
        credits += line.amountPaise;
      }
    }

    if (debits !== credits) {
      throw new InternalServerErrorException({
        code: 'LEDGER_UNBALANCED',
        message: `Journal rejected: debits (${debits}) != credits (${credits})`,
      });
    }
  }

  postJournal(
    offerId: string,
    baseIdempotencyKey: string,
    lines: JournalLineInput[],
  ): LedgerEntry[] {
    const existingGroup = this.idempotencyGroups.get(baseIdempotencyKey);
    if (existingGroup) {
      return this.entries.filter((e) => e.txnGroupId === existingGroup);
    }

    this.validateLines(lines);

    const txnGroupId = randomUUID();
    const nowIso = new Date().toISOString();
    const created: LedgerEntry[] = lines.map((line, idx) => ({
      id: randomUUID(),
      txnGroupId,
      offerId,
      accountCode: line.accountCode,
      direction: line.direction,
      amountPaise: line.amountPaise,
      currency: 'INR',
      pgReferenceId: line.pgReferenceId ?? null,
      description: line.description,
      idempotencyKey: `${baseIdempotencyKey}:${idx}`,
      createdAt: nowIso,
    }));

    this.entries.push(...created);
    this.idempotencyGroups.set(baseIdempotencyKey, txnGroupId);
    return created;
  }

  async postJournalAsync(
    offerId: string,
    baseIdempotencyKey: string,
    lines: JournalLineInput[],
    txClient?: PoolClient,
  ): Promise<LedgerEntry[]> {
    this.validateLines(lines);

    if (!txClient && !this.db?.isConnected) {
      return this.postJournal(offerId, baseIdempotencyKey, lines);
    }

    const execute = async (client: PoolClient): Promise<LedgerEntry[]> => {
      // Idempotency guard against Postgres UNIQUE(idempotency_key)
      const firstKey = `${baseIdempotencyKey}:0`;
      const readExisting = async (): Promise<LedgerEntry[] | null> => {
        const existing = await client.query<{ txn_group_id: string }>(
          `SELECT txn_group_id FROM ledger_entries WHERE idempotency_key = $1 LIMIT 1`,
          [firstKey],
        );
        if (!existing.rows[0]) return null;
        const rows = await client.query<LedgerRow>(
          `SELECT id, txn_group_id, offer_id, account_code, direction, amount_paise::text, currency,
                  pg_reference_id, description, idempotency_key, created_at
           FROM ledger_entries WHERE txn_group_id = $1 ORDER BY idempotency_key ASC`,
          [existing.rows[0].txn_group_id],
        );
        return rows.rows.map((r) => this.mapRow(r));
      };

      const alreadyPosted = await readExisting();
      if (alreadyPosted) return alreadyPosted;

      const txnGroupId = randomUUID();
      const inserted: LedgerEntry[] = [];
      await client.query('SAVEPOINT ledger_insert_sp');
      try {
        for (let idx = 0; idx < lines.length; idx++) {
          const line = lines[idx]!;
          const idempotencyKey = `${baseIdempotencyKey}:${idx}`;
          const res = await client.query<LedgerRow>(
            `INSERT INTO ledger_entries (
              txn_group_id, offer_id, account_code, direction, amount_paise, currency,
              pg_reference_id, description, idempotency_key
            ) VALUES ($1, $2, $3, $4, $5, 'INR', $6, $7, $8)
            RETURNING id, txn_group_id, offer_id, account_code, direction, amount_paise::text, currency,
                      pg_reference_id, description, idempotency_key, created_at`,
            [
              txnGroupId,
              offerId,
              line.accountCode,
              line.direction,
              line.amountPaise,
              line.pgReferenceId ?? null,
              line.description,
              idempotencyKey,
            ],
          );
          inserted.push(this.mapRow(res.rows[0]!));
        }
        await client.query('RELEASE SAVEPOINT ledger_insert_sp');
        return inserted;
      } catch (err) {
        await client.query('ROLLBACK TO SAVEPOINT ledger_insert_sp').catch(() => undefined);
        const pgCode = (err as { code?: string })?.code;
        if (pgCode === '23505') {
          const raced = await readExisting();
          if (raced) return raced;
        }
        throw err;
      }
    };

    if (txClient) {
      return execute(txClient);
    }
    return this.db!.withTransaction(execute);
  }

  getOfferLedger(offerId: string): OfferLedgerResponse {
    const entries = this.entries.filter((e) => e.offerId === offerId);
    const totalDebitsPaise = entries
      .filter((e) => e.direction === 'debit')
      .reduce((s, e) => s + e.amountPaise, 0);
    const totalCreditsPaise = entries
      .filter((e) => e.direction === 'credit')
      .reduce((s, e) => s + e.amountPaise, 0);
    if (!Number.isSafeInteger(totalDebitsPaise) || !Number.isSafeInteger(totalCreditsPaise)) {
      throw new Error('Ledger total exceeded safe integer bounds.');
    }
    return {
      offerId,
      entries,
      totalDebitsPaise,
      totalCreditsPaise,
      balanced: totalDebitsPaise === totalCreditsPaise,
    };
  }

  async getOfferLedgerAsync(offerId: string): Promise<OfferLedgerResponse> {
    if (!this.db?.isConnected) {
      return this.getOfferLedger(offerId);
    }
    const res = await this.db.query<LedgerRow>(
      `SELECT id, txn_group_id, offer_id, account_code, direction, amount_paise::text, currency,
              pg_reference_id, description, idempotency_key, created_at
       FROM ledger_entries WHERE offer_id = $1 ORDER BY created_at ASC, idempotency_key ASC`,
      [offerId],
    );
    const entries = res.rows.map((r) => this.mapRow(r));
    const totalDebitsPaise = entries
      .filter((e) => e.direction === 'debit')
      .reduce((s, e) => s + e.amountPaise, 0);
    const totalCreditsPaise = entries
      .filter((e) => e.direction === 'credit')
      .reduce((s, e) => s + e.amountPaise, 0);
    if (!Number.isSafeInteger(totalDebitsPaise) || !Number.isSafeInteger(totalCreditsPaise)) {
      throw new Error('Ledger total exceeded safe integer bounds.');
    }
    return {
      offerId,
      entries,
      totalDebitsPaise,
      totalCreditsPaise,
      balanced: totalDebitsPaise === totalCreditsPaise,
    };
  }
}

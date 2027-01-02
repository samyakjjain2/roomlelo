import { randomUUID } from 'node:crypto';
import { isIP as netIsIp } from 'node:net';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AuthUser,
  ConsentPurpose,
  ConsentRecord,
  UserRole,
} from '@roomrenter/contracts';
import type { Pool } from 'pg';
import { DatabaseService } from '../../common/database.service';

export interface StoredUser extends AuthUser {
  createdAt: string;
}

export interface RefreshTokenRecord {
  tokenHash: string;
  familyId: string;
  userId: string;
  activeRole: UserRole;
  expiresAt: number;
  revokedAt: number | null;
}

export interface OtpChallengeRecord {
  phoneE164: string;
  otpHash: string;
  expiresAt: number;
  attempts: number;
  sendCount: number;
  windowStart: number;
}

@Injectable()
export class AuthStore implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuthStore.name);
  private cleanupTimer: NodeJS.Timeout | null = null;

  // In-memory dev stores (only used when NODE_ENV !== 'production' and Postgres is unreachable)
  private readonly memUsers = new Map<string, StoredUser>();
  private readonly memUsersByPhone = new Map<string, string>();
  private readonly memUsersByEmail = new Map<string, string>();
  private readonly memConsents = new Map<string, ConsentRecord[]>();
  private readonly refreshTokens = new Map<string, RefreshTokenRecord>();
  private readonly memOtpChallenges = new Map<string, OtpChallengeRecord>();

  constructor(
    private readonly config: ConfigService,
    private readonly db: DatabaseService,
  ) {}

  private get pool(): Pool | null {
    return this.db.pool;
  }

  private get mode(): 'postgres' | 'memory_dev' {
    return this.db.isConnected ? 'postgres' : 'memory_dev';
  }

  async onModuleInit() {
    await this.db.ensureConnected();
    if (this.mode === 'postgres') {
      this.logger.log('AuthStore sharing Neon/PostgreSQL pool for users & consents.');
    } else {
      this.logger.log('AuthStore ready in clean memory_dev mode (zero demo users seeded). Set ADMIN_PHONES in .env for admin access.');
    }
    this.cleanupTimer = setInterval(() => {
      void this.pruneExpiredAuthRecords();
    }, 6 * 60 * 60 * 1000);
    this.cleanupTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  private async pruneExpiredAuthRecords() {
    const now = Date.now();
    if (this.mode === 'postgres' && this.pool) {
      try {
        await this.pool.query(
          `DELETE FROM otp_challenges WHERE expires_at < NOW() - INTERVAL '1 day'`,
        );
        await this.pool.query(
          `DELETE FROM refresh_tokens WHERE expires_at < NOW() - INTERVAL '7 days' OR (revoked_at IS NOT NULL AND revoked_at < NOW() - INTERVAL '7 days')`,
        );
      } catch (err) {
        this.logger.warn(`Auth cleanup failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }
    for (const [key, rec] of this.memOtpChallenges.entries()) {
      if (rec.expiresAt < now - 86_400_000) this.memOtpChallenges.delete(key);
    }
    for (const [hash, rt] of this.refreshTokens.entries()) {
      if (rt.expiresAt < now - 7 * 86_400_000) this.refreshTokens.delete(hash);
    }
  }

  getStorageMode(): 'postgres' | 'memory_dev' {
    return this.mode;
  }

  private getConfiguredAdminPhones(): Set<string> {
    const raw = this.config.get<string>('ADMIN_PHONES') ?? process.env.ADMIN_PHONES ?? '';
    return new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    );
  }

  private getConfiguredAdminEmails(): Set<string> {
    const raw = this.config.get<string>('ADMIN_EMAILS') ?? process.env.ADMIN_EMAILS ?? '';
    return new Set(
      raw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    );
  }

  async findOrCreateByEmail(rawEmail: string, fullName?: string): Promise<StoredUser> {
    const email = rawEmail.trim().toLowerCase();
    const isConfiguredAdmin = this.getConfiguredAdminEmails().has(email);
    const defaultName = fullName?.trim() || email.split('@')[0]?.slice(0, 40) || 'KamraLelo User';

    if (this.mode === 'postgres' && this.pool) {
      const existing = await this.pool.query<{
        id: string;
        phone_e164: string | null;
        full_name: string;
        email: string | null;
        trust_score: string;
        preferred_lang: string;
        created_at: Date;
      }>(
        `SELECT id, phone_e164, full_name, email, trust_score, preferred_lang, created_at
         FROM users WHERE email = $1`,
        [email],
      );

      let userRow = existing.rows[0];
      if (!userRow) {
        try {
          const inserted = await this.pool.query<{
            id: string;
            phone_e164: string | null;
            full_name: string;
            email: string | null;
            trust_score: string;
            preferred_lang: string;
            created_at: Date;
          }>(
            `INSERT INTO users (phone_e164, email, full_name) VALUES (NULL, $1, $2)
             RETURNING id, phone_e164, full_name, email, trust_score, preferred_lang, created_at`,
            [email, defaultName.length >= 2 ? defaultName : 'KamraLelo User'],
          );
          userRow = inserted.rows[0];
        } catch (err) {
          if ((err as { code?: string })?.code !== '23505') throw err;
          const retry = await this.pool.query<typeof existing.rows[number]>(
            `SELECT id, phone_e164, full_name, email, trust_score, preferred_lang, created_at
             FROM users WHERE email = $1`,
            [email],
          );
          userRow = retry.rows[0];
        }
        if (!userRow) throw new Error('Failed to create email user row');
        await this.pool.query(
          `INSERT INTO user_roles (user_id, role) VALUES ($1, 'seeker') ON CONFLICT DO NOTHING`,
          [userRow.id],
        );
      }

      if (isConfiguredAdmin) {
        await this.pool.query(
          `INSERT INTO user_roles (user_id, role)
           VALUES ($1, 'admin'), ($1, 'trust_safety'), ($1, 'landlord'), ($1, 'seeker')
           ON CONFLICT DO NOTHING`,
          [userRow.id],
        );
      }

      const rolesRes = await this.pool.query<{ role: UserRole }>(
        `SELECT role FROM user_roles WHERE user_id = $1 ORDER BY granted_at ASC`,
        [userRow.id],
      );
      const roles: UserRole[] = rolesRes.rows.map((r) => r.role);
      const emailPrefix = email.split('@')[0]?.slice(0, 40) ?? '';
      const shouldUpdateName =
        Boolean(fullName?.trim()) &&
        fullName!.trim().length >= 2 &&
        (userRow.full_name === emailPrefix || userRow.full_name === 'KamraLelo User');
      if (shouldUpdateName) {
        const nextName = fullName!.trim();
        await this.pool.query(
          `UPDATE users SET full_name = $2, last_login_at = NOW() WHERE id = $1`,
          [userRow.id, nextName],
        );
        userRow.full_name = nextName;
      } else {
        await this.pool.query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [userRow.id]);
      }

      const activeRole: UserRole =
        isConfiguredAdmin && roles.includes('admin') ? 'admin' : (roles[0] ?? 'seeker');

      return {
        id: userRow.id,
        phoneE164: userRow.phone_e164,
        fullName: userRow.full_name,
        email: userRow.email,
        roles: roles.length ? roles : ['seeker'],
        activeRole,
        trustScore: Number(userRow.trust_score),
        preferredLang: userRow.preferred_lang,
        createdAt: userRow.created_at.toISOString(),
      };
    }

    const existingId = this.memUsersByEmail.get(email);
    if (existingId) {
      const found = this.memUsers.get(existingId);
      if (found) {
        if (isConfiguredAdmin && !found.roles.includes('admin')) {
          found.roles.push('admin', 'trust_safety');
        }
        return found;
      }
    }
    const id = randomUUID();
    const initialRoles: UserRole[] = isConfiguredAdmin
      ? ['admin', 'trust_safety', 'landlord', 'seeker']
      : ['seeker'];
    const user: StoredUser = {
      id,
      phoneE164: null,
      fullName: defaultName.length >= 2 ? defaultName : 'KamraLelo User',
      email,
      roles: initialRoles,
      activeRole: initialRoles[0] ?? 'seeker',
      trustScore: 3.5,
      preferredLang: 'en',
      createdAt: new Date().toISOString(),
    };
    this.memUsers.set(id, user);
    this.memUsersByEmail.set(email, id);
    return user;
  }

  async findOrCreateByPhone(phoneE164: string, fullName?: string): Promise<StoredUser> {
    if (this.mode === 'postgres' && this.pool) {
      const existing = await this.pool.query<{
        id: string;
        phone_e164: string;
        full_name: string;
        email: string | null;
        trust_score: string;
        preferred_lang: string;
        created_at: Date;
      }>(
        `SELECT id, phone_e164, full_name, email, trust_score, preferred_lang, created_at
         FROM users WHERE phone_e164 = $1`,
        [phoneE164],
      );

      let userRow = existing.rows[0];
      if (!userRow) {
        try {
          const inserted = await this.pool.query<{
            id: string;
            phone_e164: string;
            full_name: string;
            email: string | null;
            trust_score: string;
            preferred_lang: string;
            created_at: Date;
          }>(
            `INSERT INTO users (phone_e164, full_name) VALUES ($1, $2)
             RETURNING id, phone_e164, full_name, email, trust_score, preferred_lang, created_at`,
            [phoneE164, fullName ?? `User ${phoneE164.slice(-4)}`],
          );
          userRow = inserted.rows[0];
        } catch (err) {
          if ((err as { code?: string })?.code !== '23505') throw err;
          const retry = await this.pool.query<typeof existing.rows[number]>(
            `SELECT id, phone_e164, full_name, email, trust_score, preferred_lang, created_at
             FROM users WHERE phone_e164 = $1`,
            [phoneE164],
          );
          userRow = retry.rows[0];
        }
        if (!userRow) throw new Error('Failed to create user row');
        await this.pool.query(
          `INSERT INTO user_roles (user_id, role) VALUES ($1, 'seeker') ON CONFLICT DO NOTHING`,
          [userRow.id],
        );
      }

      const isConfiguredAdmin = this.getConfiguredAdminPhones().has(phoneE164);
      if (isConfiguredAdmin) {
        await this.pool.query(
          `INSERT INTO user_roles (user_id, role)
           VALUES ($1, 'admin'), ($1, 'trust_safety'), ($1, 'landlord'), ($1, 'seeker')
           ON CONFLICT DO NOTHING`,
          [userRow.id],
        );
      }

      const rolesRes = await this.pool.query<{ role: UserRole }>(
        `SELECT role FROM user_roles WHERE user_id = $1 ORDER BY granted_at ASC`,
        [userRow.id],
      );
      const roles: UserRole[] = rolesRes.rows.map((r) => r.role);
      const shouldUpdateName =
        Boolean(fullName?.trim()) &&
        fullName!.trim().length >= 2 &&
        userRow.full_name === `User ${phoneE164.slice(-4)}`;
      if (shouldUpdateName) {
        const nextName = fullName!.trim();
        await this.pool.query(
          `UPDATE users SET full_name = $2, last_login_at = NOW() WHERE id = $1`,
          [userRow.id, nextName],
        );
        userRow.full_name = nextName;
      } else {
        await this.pool.query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [userRow.id]);
      }

      const activeRole: UserRole = isConfiguredAdmin && roles.includes('admin')
        ? 'admin'
        : (roles[0] ?? 'seeker');

      return {
        id: userRow.id,
        phoneE164: userRow.phone_e164,
        fullName: userRow.full_name,
        email: userRow.email,
        roles: roles.length ? roles : ['seeker'],
        activeRole,
        trustScore: Number(userRow.trust_score),
        preferredLang: userRow.preferred_lang,
        createdAt: userRow.created_at.toISOString(),
      };
    }

    const existingId = this.memUsersByPhone.get(phoneE164);
    const isConfiguredAdmin = this.getConfiguredAdminPhones().has(phoneE164);
    if (existingId) {
      const found = this.memUsers.get(existingId);
      if (found) {
        if (isConfiguredAdmin && !found.roles.includes('admin')) {
          found.roles.push('admin', 'trust_safety');
        }
        return found;
      }
    }
    const id = randomUUID();
    const initialRoles: UserRole[] = isConfiguredAdmin
      ? ['admin', 'trust_safety', 'landlord', 'seeker']
      : ['seeker'];
    const user: StoredUser = {
      id,
      phoneE164,
      fullName: fullName ?? `User ${phoneE164.slice(-4)}`,
      email: null,
      roles: initialRoles,
      activeRole: initialRoles[0] ?? 'seeker',
      trustScore: 3.5,
      preferredLang: 'en',
      createdAt: new Date().toISOString(),
    };
    this.memUsers.set(id, user);
    this.memUsersByPhone.set(phoneE164, id);
    return user;
  }

  async findById(userId: string): Promise<StoredUser | null> {
    if (this.mode === 'postgres' && this.pool) {
      const res = await this.pool.query<{
        id: string;
        phone_e164: string | null;
        full_name: string;
        email: string | null;
        trust_score: string;
        preferred_lang: string;
        created_at: Date;
      }>(
        `SELECT id, phone_e164, full_name, email, trust_score, preferred_lang, created_at
         FROM users WHERE id = $1`,
        [userId],
      );
      const row = res.rows[0];
      if (!row) return null;
      const rolesRes = await this.pool.query<{ role: UserRole }>(
        `SELECT role FROM user_roles WHERE user_id = $1 ORDER BY granted_at ASC`,
        [row.id],
      );
      const roles: UserRole[] = rolesRes.rows.map((r) => r.role);
      return {
        id: row.id,
        phoneE164: row.phone_e164,
        fullName: row.full_name,
        email: row.email,
        roles: roles.length ? roles : ['seeker'],
        activeRole: roles[0] ?? 'seeker',
        trustScore: Number(row.trust_score),
        preferredLang: row.preferred_lang,
        createdAt: row.created_at.toISOString(),
      };
    }
    return this.memUsers.get(userId) ?? null;
  }

  async grantRole(userId: string, role: UserRole): Promise<StoredUser | null> {
    if (this.mode === 'postgres' && this.pool) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
        return null;
      }
      await this.pool.query(
        `INSERT INTO user_roles (user_id, role) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [userId, role],
      );
      return this.findById(userId);
    }
    const user = this.memUsers.get(userId);
    if (!user) return null;
    if (!user.roles.includes(role)) {
      user.roles.push(role);
    }
    return user;
  }

  async recordConsent(input: {
    userId: string;
    purpose: ConsentPurpose;
    policyVersion: string;
    granted: boolean;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<ConsentRecord> {
    if (this.mode === 'postgres' && this.pool) {
      const existing = await this.pool.query<{
        id: string;
        user_id: string;
        purpose: ConsentPurpose;
        policy_version: string;
        granted: boolean;
        created_at: Date;
        revoked_at: Date | null;
      }>(
        `SELECT id, user_id, purpose, policy_version, granted, created_at, revoked_at
         FROM consent_records
         WHERE user_id = $1 AND purpose = $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [input.userId, input.purpose],
      );
      const prev = existing.rows[0];
      if (prev && prev.granted === input.granted && prev.policy_version === input.policyVersion) {
        return {
          id: prev.id,
          userId: prev.user_id,
          purpose: prev.purpose,
          policyVersion: prev.policy_version,
          granted: prev.granted,
          createdAt: prev.created_at.toISOString(),
          revokedAt: prev.revoked_at ? prev.revoked_at.toISOString() : null,
        };
      }

      const firstIp = input.ipAddress?.split(',')[0]?.trim().replace(/^::ffff:/i, '') ?? '';
      const validIp = netIsIp(firstIp) ? firstIp : null;
      const res = await this.pool.query<{
        id: string;
        user_id: string;
        purpose: ConsentPurpose;
        policy_version: string;
        granted: boolean;
        created_at: Date;
        revoked_at: Date | null;
      }>(
        `INSERT INTO consent_records (user_id, purpose, policy_version, granted, ip_address, user_agent, revoked_at)
         VALUES ($1, $2, $3, $4, $5::inet, $6, CASE WHEN $4 THEN NULL ELSE NOW() END)
         RETURNING id, user_id, purpose, policy_version, granted, created_at, revoked_at`,
        [
          input.userId,
          input.purpose,
          input.policyVersion,
          input.granted,
          validIp,
          input.userAgent ?? null,
        ],
      );
      const row = res.rows[0];
      if (!row) throw new Error('Consent insert failed');
      return {
        id: row.id,
        userId: row.user_id,
        purpose: row.purpose,
        policyVersion: row.policy_version,
        granted: row.granted,
        createdAt: row.created_at.toISOString(),
        revokedAt: row.revoked_at ? row.revoked_at.toISOString() : null,
      };
    }

    const list = this.memConsents.get(input.userId) ?? [];
    const prevMem = list.find((r) => r.purpose === input.purpose);
    if (prevMem && prevMem.granted === input.granted && prevMem.policyVersion === input.policyVersion) {
      return prevMem;
    }

    const record: ConsentRecord = {
      id: randomUUID(),
      userId: input.userId,
      purpose: input.purpose,
      policyVersion: input.policyVersion,
      granted: input.granted,
      createdAt: new Date().toISOString(),
      revokedAt: input.granted ? null : new Date().toISOString(),
    };
    list.unshift(record);
    this.memConsents.set(input.userId, list);
    return record;
  }

  async listConsents(userId: string): Promise<ConsentRecord[]> {
    if (this.mode === 'postgres' && this.pool) {
      const res = await this.pool.query<{
        id: string;
        user_id: string;
        purpose: ConsentPurpose;
        policy_version: string;
        granted: boolean;
        created_at: Date;
        revoked_at: Date | null;
      }>(
        `SELECT id, user_id, purpose, policy_version, granted, created_at, revoked_at
         FROM consent_records WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [userId],
      );
      return res.rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        purpose: row.purpose,
        policyVersion: row.policy_version,
        granted: row.granted,
        createdAt: row.created_at.toISOString(),
        revokedAt: row.revoked_at ? row.revoked_at.toISOString() : null,
      }));
    }
    return this.memConsents.get(userId) ?? [];
  }

  // --- OTP Challenge & Rate-Limit Store (Neon Postgres / memory_dev fallback) ---
  async checkAndSaveOtpChallenge(input: {
    phoneE164: string;
    otpHash: string;
    ttlSec: number;
    maxPerWindow: number;
    windowMs: number;
  }): Promise<{ allowed: boolean }> {
    const now = Date.now();
    const expiresAt = now + input.ttlSec * 1000;

    if (this.mode === 'postgres' && this.pool) {
      return this.db.withTransaction(async (client) => {
        const res = await client.query<{
          send_count: number;
          window_start: Date;
        }>(
          `SELECT send_count, window_start FROM otp_challenges WHERE phone_e164 = $1 FOR UPDATE`,
          [input.phoneE164],
        );
        const existing = res.rows[0];
        let nextCount = 1;
        let nextWindowStart = new Date(now);
        if (existing) {
          const windowAge = now - existing.window_start.getTime();
          if (windowAge < input.windowMs) {
            if (existing.send_count >= input.maxPerWindow) {
              return { allowed: false };
            }
            nextCount = existing.send_count + 1;
            nextWindowStart = existing.window_start;
          }
        }
        await client.query(
          `INSERT INTO otp_challenges (phone_e164, otp_hash, expires_at, attempts, send_count, window_start, updated_at)
           VALUES ($1, $2, $3, 0, $4, $5, NOW())
           ON CONFLICT (phone_e164) DO UPDATE SET
             otp_hash = EXCLUDED.otp_hash,
             expires_at = EXCLUDED.expires_at,
             attempts = 0,
             send_count = EXCLUDED.send_count,
             window_start = EXCLUDED.window_start,
             updated_at = NOW()`,
          [input.phoneE164, input.otpHash, new Date(expiresAt), nextCount, nextWindowStart],
        );
        return { allowed: true };
      });
    }

    const existing = this.memOtpChallenges.get(input.phoneE164);
    let nextCount = 1;
    let nextWindowStart = now;
    if (existing && now - existing.windowStart < input.windowMs) {
      if (existing.sendCount >= input.maxPerWindow) {
        return { allowed: false };
      }
      nextCount = existing.sendCount + 1;
      nextWindowStart = existing.windowStart;
    }
    this.memOtpChallenges.set(input.phoneE164, {
      phoneE164: input.phoneE164,
      otpHash: input.otpHash,
      expiresAt,
      attempts: 0,
      sendCount: nextCount,
      windowStart: nextWindowStart,
    });
    return { allowed: true };
  }

  async getAndIncrementOtpChallenge(phoneE164: string): Promise<OtpChallengeRecord | null> {
    if (this.mode === 'postgres' && this.pool) {
      const res = await this.pool.query<{
        phone_e164: string;
        otp_hash: string;
        expires_at: Date;
        attempts: number;
        send_count: number;
        window_start: Date;
      }>(
        `UPDATE otp_challenges
         SET attempts = attempts + 1, updated_at = NOW()
         WHERE phone_e164 = $1
         RETURNING phone_e164, otp_hash, expires_at, attempts, send_count, window_start`,
        [phoneE164],
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        phoneE164: row.phone_e164,
        otpHash: row.otp_hash,
        expiresAt: row.expires_at.getTime(),
        attempts: row.attempts,
        sendCount: row.send_count,
        windowStart: row.window_start.getTime(),
      };
    }

    const rec = this.memOtpChallenges.get(phoneE164);
    if (!rec) return null;
    rec.attempts += 1;
    return rec;
  }

  async invalidateOtpChallenge(phoneE164: string): Promise<void> {
    // Expire the active OTP hash WITHOUT deleting the row so send_count / window_start rate limits survive
    if (this.mode === 'postgres' && this.pool) {
      await this.pool.query(
        `UPDATE otp_challenges
         SET otp_hash = '', expires_at = to_timestamp(0), attempts = 0, updated_at = NOW()
         WHERE phone_e164 = $1`,
        [phoneE164],
      );
      return;
    }
    const rec = this.memOtpChallenges.get(phoneE164);
    if (rec) {
      rec.otpHash = '';
      rec.expiresAt = 0;
      rec.attempts = 0;
    }
  }

  async deleteOtpChallenge(phoneE164: string): Promise<void> {
    if (this.mode === 'postgres' && this.pool) {
      await this.pool.query(`DELETE FROM otp_challenges WHERE phone_e164 = $1`, [phoneE164]);
      return;
    }
    this.memOtpChallenges.delete(phoneE164);
  }

  // --- Refresh Token Family Store (Neon Postgres / memory_dev fallback) ---
  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    if (this.mode === 'postgres' && this.pool) {
      await this.pool.query(
        `INSERT INTO refresh_tokens (token_hash, family_id, user_id, active_role, expires_at, revoked_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (token_hash) DO NOTHING`,
        [
          record.tokenHash,
          record.familyId,
          record.userId,
          record.activeRole,
          new Date(record.expiresAt),
          record.revokedAt ? new Date(record.revokedAt) : null,
        ],
      );
      return;
    }
    this.refreshTokens.set(record.tokenHash, record);
  }

  async getRefreshToken(tokenHash: string): Promise<RefreshTokenRecord | undefined> {
    if (this.mode === 'postgres' && this.pool) {
      const res = await this.pool.query<{
        token_hash: string;
        family_id: string;
        user_id: string;
        active_role: UserRole;
        expires_at: Date;
        revoked_at: Date | null;
      }>(
        `SELECT token_hash, family_id, user_id, active_role, expires_at, revoked_at
         FROM refresh_tokens WHERE token_hash = $1`,
        [tokenHash],
      );
      const row = res.rows[0];
      if (!row) return undefined;
      return {
        tokenHash: row.token_hash,
        familyId: row.family_id,
        userId: row.user_id,
        activeRole: row.active_role,
        expiresAt: row.expires_at.getTime(),
        revokedAt: row.revoked_at ? row.revoked_at.getTime() : null,
      };
    }
    return this.refreshTokens.get(tokenHash);
  }

  async revokeRefreshToken(tokenHash: string): Promise<boolean> {
    if (this.mode === 'postgres' && this.pool) {
      const res = await this.pool.query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL`,
        [tokenHash],
      );
      return Boolean(res.rowCount && res.rowCount > 0);
    }
    const rec = this.refreshTokens.get(tokenHash);
    if (!rec || rec.revokedAt !== null) return false;
    rec.revokedAt = Date.now();
    return true;
  }

  async revokeRefreshFamily(familyId: string): Promise<void> {
    if (this.mode === 'postgres' && this.pool) {
      await this.pool.query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL`,
        [familyId],
      );
      return;
    }
    const now = Date.now();
    for (const rec of this.refreshTokens.values()) {
      if (rec.familyId === familyId && rec.revokedAt === null) {
        rec.revokedAt = now;
      }
    }
  }

  async anonymizeAndDeleteUser(userId: string): Promise<void> {
    if (this.mode === 'postgres' && this.pool) {
      await this.pool.query(
        `UPDATE users
            SET full_name = 'Deleted User',
                phone_e164 = NULL,
                email = CONCAT('deleted+', id::text, '@deleted.kamralelo.invalid'),
                updated_at = NOW()
          WHERE id = $1`,
        [userId],
      );
      await this.pool.query(
        `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
      return;
    }

    const now = Date.now();
    for (const rec of this.refreshTokens.values()) {
      if (rec.userId === userId && rec.revokedAt === null) {
        rec.revokedAt = now;
      }
    }
    const user = this.memUsers.get(userId);
    if (user) {
      if (user.phoneE164) this.memUsersByPhone.delete(user.phoneE164);
      if (user.email) this.memUsersByEmail.delete(user.email.toLowerCase());
      this.memUsers.set(userId, {
        ...user,
        fullName: 'Deleted User',
        phoneE164: null,
        email: null,
      });
    }
  }
}

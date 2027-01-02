import { randomInt, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AuthSessionResponse,
  AuthUser,
  ConsentPurpose,
  ConsentRecord,
  GoogleLoginRequest,
  SendEmailOtpResponse,
  SendOtpResponse,
  UserRole,
  VerifyEmailOtpRequest,
  VerifyOtpRequest,
} from '@roomrenter/contracts';
import { AuthStore } from './auth.store';
import { dispatchEmailOtp, getConfiguredEmailProvider } from './email-otp.util';
import { verifyGoogleIdToken } from './google-auth.util';
import {
  generateOpaqueToken,
  hmacOtpHex,
  resolveJwtAccessSecret,
  safeCompareHex,
  sha256Hex,
  signAccessJwt,
} from './token.util';

const SELF_ENABLABE_ROLES = new Set<UserRole>(['seeker', 'landlord']);
const ACCESS_TTL_SEC = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OTP_TTL_SEC = 5 * 60;
const OTP_MAX_ATTEMPTS = 5;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly store: AuthStore,
  ) {}

  private get accessSecret(): string {
    return resolveJwtAccessSecret(this.config.get<string>('JWT_ACCESS_SECRET'));
  }

  private get isProd(): boolean {
    return this.config.get<string>('NODE_ENV') === 'production';
  }

  private get msg91AuthKey(): string {
    return (this.config.get<string>('MSG91_AUTH_KEY') ?? '').trim();
  }

  private get msg91TemplateId(): string {
    return (this.config.get<string>('MSG91_OTP_TEMPLATE_ID') ?? '').trim();
  }

  private get allowDevOtp(): boolean {
    if (this.isProd) return false;
    const env = (this.config.get<string>('NODE_ENV') ?? '').trim();
    return env === 'development' || env === 'test';
  }

  private async dispatchMsg91Otp(phoneE164: string, otp: string): Promise<void> {
    const mobile = phoneE164.replace(/\D/g, '');
    const res = await fetch('https://control.msg91.com/api/v5/otp', {
      method: 'POST',
      headers: {
        authkey: this.msg91AuthKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        template_id: this.msg91TemplateId,
        mobile,
        otp,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      this.logger.error(`MSG91 OTP send failed (${res.status}): ${body.slice(0, 200)}`);
      throw new HttpException(
        {
          code: 'OTP_DELIVERY_FAILED',
          message: 'Could not send SMS OTP right now. Please try again shortly.',
        },
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  async sendOtp(phoneE164: string): Promise<SendOtpResponse> {
    const hasMsg91 = Boolean(this.msg91AuthKey && this.msg91TemplateId);
    const useDevOtp = !hasMsg91 && this.allowDevOtp;

    if (this.isProd && !hasMsg91 && !this.allowDevOtp) {
      throw new HttpException(
        {
          code: 'SMS_PROVIDER_UNCONFIGURED',
          message: 'SMS OTP provider (MSG91) is not configured yet.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const otp = useDevOtp ? '123456' : String(randomInt(100000, 1000000));

    const { allowed } = await this.store.checkAndSaveOtpChallenge({
      phoneE164,
      otpHash: hmacOtpHex(otp, phoneE164),
      ttlSec: OTP_TTL_SEC,
      maxPerWindow: 3,
      windowMs: 10 * 60 * 1000,
    });

    if (!allowed) {
      throw new HttpException(
        {
          code: 'OTP_RATE_LIMITED',
          message: 'Too many OTP requests. Please wait a few minutes.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (hasMsg91) {
      try {
        await this.dispatchMsg91Otp(phoneE164, otp);
        this.logger.log(`OTP dispatched via MSG91 to ${phoneE164.slice(0, 5)}*****`);
      } catch (err) {
        // Do not burn user's OTP rate-limit quota on upstream carrier delivery failures
        await this.store.deleteOtpChallenge(phoneE164).catch(() => undefined);
        throw err;
      }
    } else {
      if (!this.isProd) {
        this.logger.log(`[DEV OTP] ${phoneE164} -> ${otp}`);
      } else {
        this.logger.log(`[BETA DEV OTP] Issued OTP for ${phoneE164.slice(0, 5)}*****`);
      }
    }

    return {
      sent: true,
      phoneE164,
      expiresInSec: OTP_TTL_SEC,
      resendAfterSec: 30,
      ...(useDevOtp && !this.isProd ? { devHint: 'Use dev OTP 123456' } : {}),
    };
  }

  async verifyOtp(
    input: VerifyOtpRequest,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<AuthSessionResponse> {
    const challenge = await this.store.getAndIncrementOtpChallenge(input.phoneE164);
    if (!challenge || !challenge.otpHash || challenge.expiresAt < Date.now()) {
      if (challenge) await this.store.invalidateOtpChallenge(input.phoneE164);
      throw new BadRequestException({
        code: 'OTP_EXPIRED',
        message: 'OTP expired or not requested. Please resend OTP.',
      });
    }

    if (challenge.attempts > OTP_MAX_ATTEMPTS) {
      await this.store.invalidateOtpChallenge(input.phoneE164);
      throw new BadRequestException({
        code: 'OTP_MAX_ATTEMPTS',
        message: 'Too many invalid attempts. Please request a new OTP.',
      });
    }

    const candidateHash = hmacOtpHex(input.otp, input.phoneE164);
    if (!safeCompareHex(candidateHash, challenge.otpHash)) {
      throw new BadRequestException({
        code: 'OTP_INVALID',
        message: `Invalid OTP. ${Math.max(0, OTP_MAX_ATTEMPTS - challenge.attempts)} attempts remaining.`,
      });
    }

    await this.store.invalidateOtpChallenge(input.phoneE164);

    const user = await this.store.findOrCreateByPhone(input.phoneE164, input.fullName);
    this.assertAccountActive(user);

    // Record DPDP consent choices submitted at login/signup
    if (input.consents?.length) {
      for (const c of input.consents) {
        await this.store.recordConsent({
          userId: user.id,
          purpose: c.purpose,
          policyVersion: c.policyVersion,
          granted: c.granted,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
      }
    }

    return this.issueSession(user, user.activeRole, randomUUID());
  }

  async sendEmailOtp(rawEmail: string): Promise<SendEmailOtpResponse> {
    const email = rawEmail.trim().toLowerCase();
    const challengeKey = `email:${email}`;
    const emailProvider = getConfiguredEmailProvider();
    const useDevOtp = !emailProvider && this.allowDevOtp;

    if (this.isProd && !emailProvider && !this.allowDevOtp) {
      throw new HttpException(
        {
          code: 'EMAIL_PROVIDER_UNCONFIGURED',
          message: 'Email OTP provider (Resend/Brevo) is not configured yet.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const otp = useDevOtp ? '123456' : String(randomInt(100000, 1000000));

    const { allowed } = await this.store.checkAndSaveOtpChallenge({
      phoneE164: challengeKey,
      otpHash: hmacOtpHex(otp, challengeKey),
      ttlSec: OTP_TTL_SEC,
      maxPerWindow: 3,
      windowMs: 10 * 60 * 1000,
    });

    if (!allowed) {
      throw new HttpException(
        {
          code: 'OTP_RATE_LIMITED',
          message: 'Too many OTP requests. Please wait a few minutes.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    let usedProvider: 'resend' | 'brevo' | 'dev' = 'dev';
    if (emailProvider) {
      try {
        const sent = await dispatchEmailOtp({ toEmail: email, otp, expiresInMin: OTP_TTL_SEC / 60 });
        usedProvider = sent.provider;
        this.logger.log(`Email OTP dispatched via ${sent.provider} to ${email.replace(/(.).+(@.+)/, '$1***$2')}`);
      } catch (err) {
        await this.store.deleteOtpChallenge(challengeKey).catch(() => undefined);
        this.logger.error(`Email OTP delivery failed: ${err instanceof Error ? err.message : String(err)}`);
        throw new HttpException(
          {
            code: 'OTP_DELIVERY_FAILED',
            message: 'Could not send email OTP right now. Please try again shortly.',
          },
          HttpStatus.BAD_GATEWAY,
        );
      }
    } else {
      if (!this.isProd) {
        this.logger.log(`[DEV EMAIL OTP] ${email} -> ${otp}`);
      } else {
        this.logger.log(`[BETA DEV EMAIL OTP] Issued OTP for ${email.replace(/(.).+(@.+)/, '$1***$2')}`);
      }
    }

    return {
      sent: true,
      email,
      provider: usedProvider,
      expiresInSec: OTP_TTL_SEC,
      resendAfterSec: 30,
      ...(useDevOtp && !this.isProd ? { devHint: 'Use dev OTP 123456' } : {}),
    };
  }

  async verifyEmailOtp(
    input: VerifyEmailOtpRequest,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<AuthSessionResponse> {
    const email = input.email.trim().toLowerCase();
    const challengeKey = `email:${email}`;
    const challenge = await this.store.getAndIncrementOtpChallenge(challengeKey);
    if (!challenge || !challenge.otpHash || challenge.expiresAt < Date.now()) {
      if (challenge) await this.store.invalidateOtpChallenge(challengeKey);
      throw new BadRequestException({
        code: 'OTP_EXPIRED',
        message: 'OTP expired or not requested. Please resend OTP.',
      });
    }

    if (challenge.attempts > OTP_MAX_ATTEMPTS) {
      await this.store.invalidateOtpChallenge(challengeKey);
      throw new BadRequestException({
        code: 'OTP_MAX_ATTEMPTS',
        message: 'Too many invalid attempts. Please request a new OTP.',
      });
    }

    const candidateHash = hmacOtpHex(input.otp, challengeKey);
    if (!safeCompareHex(candidateHash, challenge.otpHash)) {
      throw new BadRequestException({
        code: 'OTP_INVALID',
        message: `Invalid OTP. ${Math.max(0, OTP_MAX_ATTEMPTS - challenge.attempts)} attempts remaining.`,
      });
    }

    await this.store.invalidateOtpChallenge(challengeKey);

    const user = await this.store.findOrCreateByEmail(email, input.fullName);
    this.assertAccountActive(user);

    if (input.consents?.length) {
      for (const c of input.consents) {
        await this.store.recordConsent({
          userId: user.id,
          purpose: c.purpose,
          policyVersion: c.policyVersion,
          granted: c.granted,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
      }
    }

    return this.issueSession(user, user.activeRole, randomUUID());
  }

  async verifyGoogleCredential(
    input: GoogleLoginRequest,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<AuthSessionResponse> {
    const clientId = (this.config.get<string>('GOOGLE_CLIENT_ID') ?? '').trim();
    if (!clientId) {
      throw new HttpException(
        {
          code: 'GOOGLE_AUTH_UNCONFIGURED',
          message: 'Google Sign-In is not configured yet.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    let identity;
    try {
      identity = await verifyGoogleIdToken(input.credential, clientId);
    } catch (err) {
      this.logger.warn(
        `Google ID token verification failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      throw new UnauthorizedException({
        code: 'GOOGLE_TOKEN_INVALID',
        message: 'Could not verify your Google sign-in. Please try again.',
      });
    }

    const user = await this.store.findOrCreateByEmail(identity.email, identity.fullName);
    this.assertAccountActive(user);

    if (input.consents?.length) {
      for (const c of input.consents) {
        await this.store.recordConsent({
          userId: user.id,
          purpose: c.purpose,
          policyVersion: c.policyVersion,
          granted: c.granted,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
      }
    }

    this.logger.log(
      `Google Sign-In succeeded for ${identity.email.replace(/(.).+(@.+)/, '$1***$2')}`,
    );
    return this.issueSession(user, user.activeRole, randomUUID());
  }

  private assertAccountActive(user: { fullName: string | null; email: string | null; phoneE164: string | null }): void {
    if (
      user.fullName === 'Deleted User' &&
      ((!user.email && !user.phoneE164) || Boolean(user.email?.endsWith('@deleted.kamralelo.invalid')))
    ) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_DELETED',
        message: 'This account has been deleted and can no longer sign in.',
      });
    }
  }

  async refreshSession(rawRefreshToken: string): Promise<AuthSessionResponse> {
    const tokenHash = sha256Hex(rawRefreshToken);
    const existing = await this.store.getRefreshToken(tokenHash);

    if (!existing) {
      throw new UnauthorizedException({
        code: 'REFRESH_INVALID',
        message: 'Refresh token not recognized',
      });
    }

    // Reuse detection: if an already-revoked token is replayed, revoke the entire family!
    if (existing.revokedAt !== null) {
      await this.store.revokeRefreshFamily(existing.familyId);
      this.logger.warn(`Refresh token reuse detected for family ${existing.familyId}; family revoked.`);
      throw new UnauthorizedException({
        code: 'REFRESH_REUSE_DETECTED',
        message: 'Session invalidated for security. Please sign in again.',
      });
    }

    if (existing.expiresAt < Date.now()) {
      await this.store.revokeRefreshToken(tokenHash);
      throw new UnauthorizedException({
        code: 'REFRESH_EXPIRED',
        message: 'Refresh token expired. Please sign in again.',
      });
    }

    const user = await this.store.findById(existing.userId);
    if (!user) {
      throw new UnauthorizedException({
        code: 'USER_NOT_FOUND',
        message: 'Account no longer exists',
      });
    }
    this.assertAccountActive(user);

    // Atomic rotate: only one concurrent refresh wins; loser triggers family revocation
    const revokedNow = await this.store.revokeRefreshToken(tokenHash);
    if (!revokedNow) {
      await this.store.revokeRefreshFamily(existing.familyId);
      this.logger.warn(`Concurrent refresh token replay detected for family ${existing.familyId}; family revoked.`);
      throw new UnauthorizedException({
        code: 'REFRESH_REUSE_DETECTED',
        message: 'Session invalidated for security. Please sign in again.',
      });
    }
    const nextActiveRole = user.roles.includes(existing.activeRole)
      ? existing.activeRole
      : (user.roles[0] ?? 'seeker');
    return this.issueSession(user, nextActiveRole, existing.familyId);
  }

  async logout(rawRefreshToken: string) {
    const tokenHash = sha256Hex(rawRefreshToken);
    const existing = await this.store.getRefreshToken(tokenHash);
    if (existing) {
      await this.store.revokeRefreshFamily(existing.familyId);
    }
    return { ok: true };
  }

  async getProfile(userId: string, activeRole: UserRole): Promise<AuthUser> {
    const user = await this.store.findById(userId);
    if (!user) {
      throw new UnauthorizedException({
        code: 'USER_NOT_FOUND',
        message: 'User not found',
      });
    }
    this.assertAccountActive(user);
    return {
      id: user.id,
      phoneE164: user.phoneE164,
      fullName: user.fullName,
      email: user.email,
      roles: user.roles,
      activeRole: user.roles.includes(activeRole) ? activeRole : (user.roles[0] ?? 'seeker'),
      trustScore: user.trustScore,
      preferredLang: user.preferredLang,
    };
  }

  async switchRole(
    userId: string,
    targetRole: UserRole,
    enableIfMissing: boolean,
  ): Promise<AuthSessionResponse> {
    let user = await this.store.findById(userId);
    if (!user) {
      throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }
    this.assertAccountActive(user);

    if (!user.roles.includes(targetRole)) {
      if (!enableIfMissing || !SELF_ENABLABE_ROLES.has(targetRole)) {
        throw new ForbiddenException({
          code: 'ROLE_NOT_GRANTED',
          message: `You do not have the "${targetRole}" role enabled.`,
        });
      }
      user = await this.store.grantRole(userId, targetRole);
      if (!user) {
        throw new UnauthorizedException({ code: 'USER_NOT_FOUND', message: 'User not found' });
      }
    }

    return this.issueSession(user, targetRole, randomUUID());
  }

  async recordConsent(input: {
    userId: string;
    purpose: ConsentPurpose;
    policyVersion: string;
    granted: boolean;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<ConsentRecord> {
    return this.store.recordConsent(input);
  }

  async listConsents(userId: string): Promise<ConsentRecord[]> {
    return this.store.listConsents(userId);
  }

  async exportUserData(userId: string, activeRole: UserRole) {
    const [profile, consentRecords] = await Promise.all([
      this.getProfile(userId, activeRole),
      this.store.listConsents(userId),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      user: profile,
      consentRecords,
    };
  }

  async deleteAccount(userId: string): Promise<void> {
    await this.store.anonymizeAndDeleteUser(userId);
  }

  private async issueSession(
    user: {
      id: string;
      phoneE164: string | null;
      fullName: string;
      email: string | null;
      roles: UserRole[];
      trustScore: number;
      preferredLang: string;
    },
    activeRole: UserRole,
    familyId: string,
  ): Promise<AuthSessionResponse> {
    const accessToken = signAccessJwt(
      {
        sub: user.id,
        phone: user.phoneE164,
        email: user.email,
        roles: user.roles,
        activeRole,
      },
      this.accessSecret,
      ACCESS_TTL_SEC,
    );

    const rawRefresh = generateOpaqueToken(40);
    await this.store.saveRefreshToken({
      tokenHash: sha256Hex(rawRefresh),
      familyId,
      userId: user.id,
      activeRole,
      expiresAt: Date.now() + REFRESH_TTL_MS,
      revokedAt: null,
    });

    return {
      accessToken,
      refreshToken: rawRefresh,
      expiresInSec: ACCESS_TTL_SEC,
      storageMode: this.store.getStorageMode(),
      user: {
        id: user.id,
        phoneE164: user.phoneE164,
        fullName: user.fullName,
        email: user.email,
        roles: user.roles,
        activeRole,
        trustScore: user.trustScore,
        preferredLang: user.preferredLang,
      },
    };
  }
}

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateConsentRequestSchema,
  GoogleLoginRequestSchema,
  RefreshTokenRequestSchema,
  SendEmailOtpRequestSchema,
  SendOtpRequestSchema,
  SwitchRoleRequestSchema,
  VerifyEmailOtpRequestSchema,
  VerifyOtpRequestSchema,
} from '@roomrenter/contracts';
import { CurrentUser, Roles } from './auth.decorators';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';
import { resolveJwtAccessSecret, signSseTicket, type AccessTokenPayload } from './token.util';

interface RequestMeta {
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface ResponseMeta {
  setHeader: (name: string, value: string | string[]) => void;
}

const REFRESH_COOKIE_NAME = 'rr_refresh_token';
const REFRESH_COOKIE_MAX_AGE_SEC = 30 * 24 * 60 * 60;

function readCookie(req: RequestMeta, name: string): string | undefined {
  const raw = getHeader(req, 'cookie');
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function setRefreshCookie(res: ResponseMeta, token: string) {
  const isProd = process.env.NODE_ENV === 'production';
  const attrs = isProd ? '; SameSite=None; Secure' : '; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/api/v1/auth; HttpOnly; Max-Age=${REFRESH_COOKIE_MAX_AGE_SEC}${attrs}`,
  );
}

function clearRefreshCookie(res: ResponseMeta) {
  const isProd = process.env.NODE_ENV === 'production';
  const attrs = isProd ? '; SameSite=None; Secure' : '; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE_NAME}=; Path=/api/v1/auth; HttpOnly; Max-Age=0${attrs}`,
  );
}

function getHeader(req: RequestMeta, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function parseOrThrow<T>(
  schema: { safeParse: (d: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ message: string; path: (string | number)[] }> } } },
  data: unknown,
): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: first ? `${first.path.join('.') || 'body'}: ${first.message}` : 'Invalid request',
    });
  }
  return result.data;
}

const OTP_IP_WINDOW_MS = 10 * 60 * 1000;
const OTP_IP_MAX_REQUESTS = 15;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly otpIpHits = new Map<string, { count: number; windowStart: number }>();

  constructor(private readonly authService: AuthService) {}

  private enforceOtpIpLimit(req: RequestMeta) {
    const key = req.ip?.trim() || 'unknown';
    const now = Date.now();
    const bucket = this.otpIpHits.get(key);
    if (!bucket || now - bucket.windowStart >= OTP_IP_WINDOW_MS) {
      if (this.otpIpHits.size >= 5000) {
        for (const [k, v] of this.otpIpHits) {
          if (now - v.windowStart >= OTP_IP_WINDOW_MS) this.otpIpHits.delete(k);
        }
        while (this.otpIpHits.size >= 5000) {
          const oldest = this.otpIpHits.keys().next().value;
          if (oldest === undefined) break;
          this.otpIpHits.delete(oldest);
        }
      }
      this.otpIpHits.set(key, { count: 1, windowStart: now });
      return;
    }
    if (bucket.count >= OTP_IP_MAX_REQUESTS) {
      throw new HttpException(
        {
          code: 'OTP_IP_RATE_LIMITED',
          message: 'Too many OTP requests from this network. Please wait a few minutes.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    bucket.count += 1;
  }

  @Post('otp/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send 6-digit login OTP (rate-limited; dev uses 123456)' })
  sendOtp(@Body() body: unknown, @Req() req: RequestMeta) {
    this.enforceOtpIpLimit(req);
    const dto = parseOrThrow(SendOtpRequestSchema, body);
    return this.authService.sendOtp(dto.phoneE164);
  }

  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify OTP, record DPDP consents, and issue JWT + rotating refresh token cookie' })
  async verifyOtp(
    @Body() body: unknown,
    @Req() req: RequestMeta,
    @Res({ passthrough: true }) res: ResponseMeta,
  ) {
    const dto = parseOrThrow(VerifyOtpRequestSchema, body);
    const session = await this.authService.verifyOtp(dto, {
      ipAddress: req.ip,
      userAgent: getHeader(req, 'user-agent'),
    });
    setRefreshCookie(res, session.refreshToken);
    return session;
  }

  @Post('email-otp/send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send 6-digit login OTP via Email (Resend/Brevo; dev uses 123456)' })
  sendEmailOtp(@Body() body: unknown, @Req() req: RequestMeta) {
    this.enforceOtpIpLimit(req);
    const dto = parseOrThrow(SendEmailOtpRequestSchema, body);
    return this.authService.sendEmailOtp(dto.email);
  }

  @Post('email-otp/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify Email OTP, record DPDP consents, and issue JWT + rotating refresh token cookie' })
  async verifyEmailOtp(
    @Body() body: unknown,
    @Req() req: RequestMeta,
    @Res({ passthrough: true }) res: ResponseMeta,
  ) {
    const dto = parseOrThrow(VerifyEmailOtpRequestSchema, body);
    const session = await this.authService.verifyEmailOtp(dto, {
      ipAddress: req.ip,
      userAgent: getHeader(req, 'user-agent'),
    });
    setRefreshCookie(res, session.refreshToken);
    return session;
  }

  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify Google Identity Services ID token, record DPDP consents, and issue JWT + rotating refresh token cookie' })
  async googleLogin(
    @Body() body: unknown,
    @Req() req: RequestMeta,
    @Res({ passthrough: true }) res: ResponseMeta,
  ) {
    const dto = parseOrThrow(GoogleLoginRequestSchema, body);
    const session = await this.authService.verifyGoogleCredential(dto, {
      ipAddress: req.ip,
      userAgent: getHeader(req, 'user-agent'),
    });
    setRefreshCookie(res, session.refreshToken);
    return session;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token from body or HttpOnly cookie (with reuse family revocation)' })
  async refresh(
    @Body() body: unknown,
    @Req() req: RequestMeta,
    @Res({ passthrough: true }) res: ResponseMeta,
  ) {
    const rawBodyToken =
      body && typeof body === 'object' ? (body as { refreshToken?: unknown }).refreshToken : undefined;
    if (
      rawBodyToken !== undefined &&
      rawBodyToken !== '' &&
      (typeof rawBodyToken !== 'string' || rawBodyToken.length < 16)
    ) {
      throw new UnauthorizedException({
        code: 'REFRESH_INVALID',
        message: 'Provided refresh token format is invalid.',
      });
    }
    const parsed = RefreshTokenRequestSchema.safeParse(body ?? {});
    const token =
      (parsed.success ? parsed.data.refreshToken : undefined) ??
      readCookie(req, REFRESH_COOKIE_NAME);
    if (!token) {
      throw new UnauthorizedException({
        code: 'REFRESH_MISSING',
        message: 'Refresh token missing from body and cookie',
      });
    }
    const session = await this.authService.refreshSession(token);
    setRefreshCookie(res, session.refreshToken);
    return session;
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke refresh token family, clear cookie, and sign out' })
  async logout(
    @Body() body: unknown,
    @Req() req: RequestMeta,
    @Res({ passthrough: true }) res: ResponseMeta,
  ) {
    const parsed = RefreshTokenRequestSchema.safeParse(body ?? {});
    const bodyToken = parsed.success ? parsed.data.refreshToken : undefined;
    const cookieToken = readCookie(req, REFRESH_COOKIE_NAME);
    clearRefreshCookie(res);
    if (bodyToken) await this.authService.logout(bodyToken);
    if (cookieToken && cookieToken !== bodyToken) await this.authService.logout(cookieToken);
    return { ok: true };
  }

  @Post('sse-ticket')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Issue a short-lived (45s) single-purpose SSE ticket for live streams' })
  issueSseTicket(@CurrentUser() user: AccessTokenPayload) {
    const secret = resolveJwtAccessSecret(process.env.JWT_ACCESS_SECRET);
    const ticket = signSseTicket(
      {
        sub: user.sub,
        phone: user.phone,
        email: user.email,
        roles: user.roles,
        activeRole: user.activeRole,
      },
      secret,
      45,
    );
    return { ticket, expiresInSec: 45 };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get authenticated user profile and active role' })
  getMe(@CurrentUser() user: AccessTokenPayload) {
    return this.authService.getProfile(user.sub, user.activeRole);
  }

  @Get('export')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'DPDP Act 2023 data portability export for authenticated user' })
  exportMyData(@CurrentUser() user: AccessTokenPayload) {
    return this.authService.exportUserData(user.sub, user.activeRole);
  }

  @Delete('account')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'DPDP Act 2023 account erasure and PII anonymization' })
  async deleteMyAccount(
    @CurrentUser() user: AccessTokenPayload,
    @Res({ passthrough: true }) res: ResponseMeta,
  ) {
    await this.authService.deleteAccount(user.sub);
    clearRefreshCookie(res);
    return { ok: true };
  }

  @Post('switch-role')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Switch active role (can self-enable seeker/landlord only)' })
  async switchRole(
    @CurrentUser() user: AccessTokenPayload,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: ResponseMeta,
  ) {
    const dto = parseOrThrow(SwitchRoleRequestSchema, body);
    const session = await this.authService.switchRole(user.sub, dto.role, dto.enableIfMissing);
    setRefreshCookie(res, session.refreshToken);
    return session;
  }

  // --- RBAC Verification Endpoints (Stage 1 proof gates) ---
  @Get('rbac-check/landlord')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('landlord', 'partner_broker', 'admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify landlord/broker/admin RBAC access' })
  checkLandlord(@CurrentUser() user: AccessTokenPayload) {
    return { allowed: true, gate: 'landlord_portal', activeRole: user.activeRole };
  }

  @Get('rbac-check/captain')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('captain', 'admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify Visit Captain RBAC access' })
  checkCaptain(@CurrentUser() user: AccessTokenPayload) {
    return { allowed: true, gate: 'captain_dispatch', activeRole: user.activeRole };
  }

  @Get('rbac-check/admin')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'trust_safety')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify Admin / Trust & Safety RBAC access' })
  checkAdmin(@CurrentUser() user: AccessTokenPayload) {
    return { allowed: true, gate: 'admin_console', activeRole: user.activeRole };
  }
}

@ApiTags('consents')
@Controller('consents')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ConsentsController {
  constructor(private readonly authService: AuthService) {}

  @Get()
  @ApiOperation({ summary: 'List DPDP consent audit history for the current user' })
  list(@CurrentUser() user: AccessTokenPayload) {
    return this.authService.listConsents(user.sub);
  }

  @Post()
  @ApiOperation({ summary: 'Grant or revoke a DPDP consent purpose' })
  create(@CurrentUser() user: AccessTokenPayload, @Body() body: unknown, @Req() req: RequestMeta) {
    const dto = parseOrThrow(CreateConsentRequestSchema, body);
    return this.authService.recordConsent({
      userId: user.sub,
      purpose: dto.purpose,
      policyVersion: dto.policyVersion,
      granted: dto.granted,
      ipAddress: req.ip,
      userAgent: getHeader(req, 'user-agent'),
    });
  }
}

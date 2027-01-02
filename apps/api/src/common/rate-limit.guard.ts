import {
  HttpException,
  HttpStatus,
  Injectable,
  type CanActivate,
  type ExecutionContext,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

interface WindowCounter {
  count: number;
  resetAt: number;
}

const WINDOW_SEC = 60;
const MAX_MEM_ENTRIES = 10_000;

export function resolveRateLimitPolicy(
  method: string,
  path: string,
): { bucket: string; limit: number } | null {
  const cleanPath = (path.split('?')[0] ?? '/').replace(/\/+$/, '') || '/';
  if (cleanPath === '/' || cleanPath === '/api/v1/health') return null;

  if (
    method === 'POST' &&
    (cleanPath === '/api/v1/auth/otp/verify' ||
      cleanPath === '/api/v1/auth/email-otp/verify' ||
      cleanPath === '/api/v1/auth/google')
  ) {
    return { bucket: 'auth_verify', limit: 20 };
  }
  if (
    method === 'POST' &&
    (cleanPath === '/api/v1/auth/otp/send' ||
      cleanPath === '/api/v1/auth/otp/request' ||
      cleanPath === '/api/v1/auth/email-otp/send')
  ) {
    return { bucket: 'auth_otp_send', limit: 10 };
  }
  if (method === 'POST' && cleanPath === '/api/v1/auth/refresh') {
    return { bucket: 'auth_refresh', limit: 30 };
  }
  if (method === 'POST' && cleanPath.startsWith('/api/v1/offers/') && cleanPath.endsWith('/move-in-confirm')) {
    return { bucket: 'booking_otp_confirm', limit: 10 };
  }
  if (method === 'POST' && cleanPath.startsWith('/api/v1/visits/') && cleanPath.endsWith('/checkin')) {
    return { bucket: 'visit_otp_checkin', limit: 10 };
  }
  if (method === 'POST' && cleanPath === '/api/v1/reports') {
    return { bucket: 'reports_create', limit: 20 };
  }
  if (method === 'POST' && cleanPath === '/api/v1/media/presign') {
    return { bucket: 'media_presign', limit: 30 };
  }
  return { bucket: 'api_global', limit: 120 };
}

@Injectable()
export class RateLimitGuard implements CanActivate, OnModuleDestroy {
  private readonly memCounters = new Map<string, WindowCounter>();
  private redis: Redis | null = null;
  private redisReady = false;

  constructor(private readonly config: ConfigService) {
    const redisUrl = this.config.get<string>('REDIS_URL')?.trim();
    if (redisUrl) {
      const client = new Redis(redisUrl, {
        connectTimeout: 1200,
        commandTimeout: 1200,
        maxRetriesPerRequest: 0,
        lazyConnect: true,
        retryStrategy: (times: number) => Math.min(times * 500, 30000),
      });
      client.on('ready', () => {
        this.redisReady = true;
      });
      client.on('error', () => {
        this.redisReady = false;
      });
      client.on('end', () => {
        this.redisReady = false;
      });
      this.redis = client;
      void client.connect().catch(() => {
        this.redisReady = false;
      });
    }
  }

  onModuleDestroy() {
    this.redis?.disconnect();
    this.redis = null;
    this.redisReady = false;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<{
      method?: string;
      originalUrl?: string;
      url?: string;
      ip?: string;
      socket?: { remoteAddress?: string };
    }>();
    const res = http.getResponse<{ setHeader?: (name: string, val: string) => void }>();

    const policy = resolveRateLimitPolicy(
      (req.method ?? 'GET').toUpperCase(),
      req.originalUrl ?? req.url ?? '/',
    );
    if (!policy) return true;

    const ip = (req.ip || req.socket?.remoteAddress || 'unknown').trim();
    const key = `rl:${policy.bucket}:${ip}`;
    const { count, ttlSec } = await this.incrementWindow(key);

    res.setHeader?.('X-RateLimit-Limit', String(policy.limit));
    res.setHeader?.('X-RateLimit-Remaining', String(Math.max(0, policy.limit - count)));

    if (count > policy.limit) {
      res.setHeader?.('Retry-After', String(Math.max(1, ttlSec)));
      throw new HttpException(
        {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please slow down and try again shortly.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }

  private async incrementWindow(key: string): Promise<{ count: number; ttlSec: number }> {
    if (this.redis && this.redisReady) {
      try {
        const count = await this.redis.incr(key);
        let ttl = await this.redis.ttl(key);
        if (count === 1 || ttl < 0) {
          await this.redis.expire(key, WINDOW_SEC);
          ttl = WINDOW_SEC;
        }
        return { count, ttlSec: ttl };
      } catch {
        this.redisReady = false;
      }
    }

    const now = Date.now();
    const existing = this.memCounters.get(key);
    if (!existing || existing.resetAt <= now) {
      if (this.memCounters.size >= MAX_MEM_ENTRIES) {
        for (const [k, v] of this.memCounters.entries()) {
          if (v.resetAt <= now) this.memCounters.delete(k);
        }
        if (this.memCounters.size >= MAX_MEM_ENTRIES) {
          const firstKey = this.memCounters.keys().next().value;
          if (firstKey) this.memCounters.delete(firstKey);
        }
      }
      this.memCounters.set(key, { count: 1, resetAt: now + WINDOW_SEC * 1000 });
      return { count: 1, ttlSec: WINDOW_SEC };
    }

    existing.count += 1;
    return {
      count: existing.count,
      ttlSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
}

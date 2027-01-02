import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { HealthResponse } from '@roomrenter/contracts';
import Redis from 'ioredis';
import { DatabaseService } from '../../common/database.service';

interface DependencyStatus {
  status: 'ok' | 'degraded' | 'down';
  latencyMs?: number;
  detail?: string;
}

@Injectable()
export class HealthService {
  private cachedOptional: {
    expiresAt: number;
    redis: DependencyStatus;
    typesense: DependencyStatus;
  } | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly db: DatabaseService,
  ) {}

  async checkAll(): Promise<HealthResponse> {
    const now = Date.now();
    const useCache = this.cachedOptional && now < this.cachedOptional.expiresAt;
    const [postgres, redis, typesense] = await Promise.all([
      this.checkPostgres(),
      useCache ? Promise.resolve(this.cachedOptional!.redis) : this.checkRedis(),
      useCache ? Promise.resolve(this.cachedOptional!.typesense) : this.checkTypesense(),
    ]);

    if (!useCache) {
      this.cachedOptional = { expiresAt: now + 10_000, redis, typesense };
    }

    const leanMode = postgres.status === 'ok';

    return {
      status: leanMode ? 'ok' : 'degraded',
      service: 'roomlelo-api',
      version: '0.1.0',
      scope: 'rooms_and_flats_v1',
      timestamp: new Date().toISOString(),
      devHelpersEnabled: process.env.NODE_ENV !== 'production',
      dependencies: { postgres, redis, typesense },
    };
  }

  private async checkPostgres(): Promise<DependencyStatus> {
    if (!this.db.isConnected) {
      return {
        status: 'down',
        detail: 'Database unavailable',
      };
    }
    const start = Date.now();
    try {
      await this.db.query('SELECT 1');
      return { status: 'ok', latencyMs: Date.now() - start };
    } catch {
      return {
        status: 'down',
        detail: 'unreachable',
      };
    }
  }

  private async checkRedis(): Promise<DependencyStatus> {
    const url = this.config.get<string>('REDIS_URL')?.trim();
    if (!url) {
      return { status: 'down', detail: 'not configured' };
    }
    const start = Date.now();
    let redis: Redis;
    try {
      redis = new Redis(url, {
        connectTimeout: 1200,
        commandTimeout: 1200,
        maxRetriesPerRequest: 0,
        lazyConnect: true,
        retryStrategy: () => null,
      });
    } catch {
      return { status: 'down', detail: 'invalid configuration' };
    }
    redis.on('error', () => undefined);
    try {
      await redis.connect();
      const pong = await redis.ping();
      return {
        status: pong === 'PONG' ? 'ok' : 'degraded',
        latencyMs: Date.now() - start,
      };
    } catch {
      return {
        status: 'down',
        detail: 'unreachable',
      };
    } finally {
      redis.disconnect();
    }
  }

  private async checkTypesense(): Promise<DependencyStatus> {
    const host = this.config.get<string>('TYPESENSE_HOST')?.trim();
    if (!host) {
      return { status: 'down', detail: 'not configured' };
    }
    const rawPort = this.config.get<string>('TYPESENSE_PORT')?.trim();
    const port = rawPort && /^\d+$/.test(rawPort) ? rawPort : '8108';
    const rawProto = (this.config.get<string>('TYPESENSE_PROTOCOL') ?? 'http').toLowerCase();
    const protocol = rawProto === 'https' ? 'https' : 'http';
    const apiKey = this.config.get<string>('TYPESENSE_API_KEY')?.trim();
    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    try {
      const res = await fetch(`${protocol}://${host}:${port}/health`, {
        ...(apiKey ? { headers: { 'X-TYPESENSE-API-KEY': apiKey } } : {}),
        signal: controller.signal,
      });
      if (res.ok) {
        return { status: 'ok', latencyMs: Date.now() - start };
      }
      return { status: 'degraded', detail: `HTTP ${res.status}` };
    } catch {
      return {
        status: 'down',
        detail: 'unreachable',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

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
  constructor(
    private readonly config: ConfigService,
    private readonly db: DatabaseService,
  ) {}

  async checkAll(): Promise<HealthResponse> {
    const [postgres, redis, typesense] = await Promise.all([
      this.checkPostgres(),
      this.checkRedis(),
      this.checkTypesense(),
    ]);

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
        detail: 'Database pool not connected (check DATABASE_URL in .env)',
      };
    }
    const start = Date.now();
    try {
      await this.db.query('SELECT 1');
      return { status: 'ok', latencyMs: Date.now() - start };
    } catch (err) {
      return {
        status: 'down',
        detail: err instanceof Error ? err.message : 'unreachable',
      };
    }
  }

  private async checkRedis(): Promise<DependencyStatus> {
    const url = this.config.get<string>('REDIS_URL') ?? 'redis://localhost:6379';
    const start = Date.now();
    const redis = new Redis(url, {
      connectTimeout: 1200,
      maxRetriesPerRequest: 0,
      lazyConnect: true,
      retryStrategy: () => null,
    });
    redis.on('error', () => undefined);
    try {
      await redis.connect();
      const pong = await redis.ping();
      return {
        status: pong === 'PONG' ? 'ok' : 'degraded',
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      return {
        status: 'down',
        detail: err instanceof Error ? err.message : 'unreachable',
      };
    } finally {
      redis.disconnect();
    }
  }

  private async checkTypesense(): Promise<DependencyStatus> {
    const host = this.config.get<string>('TYPESENSE_HOST') ?? 'localhost';
    const port = this.config.get<string>('TYPESENSE_PORT') ?? '8108';
    const protocol = this.config.get<string>('TYPESENSE_PROTOCOL') ?? 'http';
    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    try {
      const res = await fetch(`${protocol}://${host}:${port}/health`, {
        signal: controller.signal,
      });
      if (res.ok) {
        return { status: 'ok', latencyMs: Date.now() - start };
      }
      return { status: 'degraded', detail: `HTTP ${res.status}` };
    } catch (err) {
      return {
        status: 'down',
        detail: err instanceof Error ? err.message : 'unreachable',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

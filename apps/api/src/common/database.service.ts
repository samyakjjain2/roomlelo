import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { createPgPool } from './pg.util';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private poolInstance: Pool | null = null;
  private mode: 'postgres' | 'memory_dev' = 'memory_dev';
  private connectPromise: Promise<void> | null = null;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    await this.ensureConnected();
  }

  ensureConnected(): Promise<void> {
    if (!this.connectPromise) {
      this.connectPromise = this.connectInternal();
    }
    return this.connectPromise;
  }

  private async connectInternal(): Promise<void> {
    const isProd = this.config.get<string>('NODE_ENV') === 'production';
    const url = this.config.get<string>('DATABASE_URL');

    if (!url || url.includes('YOUR_NEON')) {
      if (isProd) {
        throw new Error('DATABASE_URL must be configured in production.');
      }
      this.logger.log(
        'DatabaseService running in memory_dev mode (no DATABASE_URL configured).',
      );
      return;
    }

    const pool = createPgPool(url, 5000);
    // Prevent idle Neon/Postgres backend disconnects from crashing the Node process
    pool.on('error', (err) => {
      this.logger.warn(
        `Unexpected idle PostgreSQL pool error: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
    try {
      await pool.query('SELECT 1');
      this.poolInstance = pool;
      this.mode = 'postgres';
      this.logger.log('DatabaseService connected single shared Neon/PostgreSQL pool.');
    } catch (err) {
      await pool.end().catch(() => undefined);
      if (isProd) {
        throw new Error(
          `PostgreSQL required in production: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      this.logger.warn(
        `PostgreSQL unavailable (${err instanceof Error ? err.message : 'unknown'}). Using memory_dev fallback.`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.poolInstance) {
      await this.poolInstance.end().catch(() => undefined);
      this.poolInstance = null;
      this.mode = 'memory_dev';
    }
  }

  get pool(): Pool | null {
    return this.poolInstance;
  }

  get isConnected(): boolean {
    return this.mode === 'postgres' && this.poolInstance !== null;
  }

  getStorageMode(): 'postgres' | 'memory_dev' {
    return this.mode;
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>> {
    if (!this.poolInstance) {
      throw new Error('Database pool is not connected.');
    }
    return this.poolInstance.query<T>(text, values);
  }

  async withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    if (!this.poolInstance) {
      throw new Error('Database pool is not connected.');
    }
    const client = await this.poolInstance.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL statement_timeout = '15000'");
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }
}

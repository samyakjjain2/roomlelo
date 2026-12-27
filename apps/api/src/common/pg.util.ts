import { Pool, type PoolConfig } from 'pg';

/**
 * Returns SSL configuration automatically for Neon DB (neon.tech),
 * Supabase, RDS, or any Postgres URL specifying sslmode.
 * Normalizes `sslmode=require` on Neon to `sslmode=verify-full` to avoid
 * pg v9 deprecation warnings and enforce verified TLS in production.
 */
export function needsSsl(connectionString: string): boolean {
  return (
    connectionString.includes('neon.tech') ||
    connectionString.includes('sslmode=require') ||
    connectionString.includes('sslmode=prefer') ||
    connectionString.includes('sslmode=verify-ca') ||
    connectionString.includes('sslmode=verify-full') ||
    connectionString.includes('supabase.co')
  );
}

export function normalizePgUrl(connectionString: string): string {
  if (connectionString.includes('neon.tech')) {
    return connectionString.replace(
      /sslmode=(?:require|prefer|verify-ca)\b/gi,
      'sslmode=verify-full',
    );
  }
  return connectionString;
}

export function buildPgConfig(connectionString: string, timeoutMs = 5000): PoolConfig {
  const normalizedUrl = normalizePgUrl(connectionString);
  const sslEnabled = needsSsl(normalizedUrl);
  const isProd = process.env.NODE_ENV === 'production';

  return {
    connectionString: normalizedUrl,
    connectionTimeoutMillis: timeoutMs,
    ...(sslEnabled ? { ssl: { rejectUnauthorized: isProd } } : {}),
  };
}

export function createPgPool(connectionString: string, timeoutMs = 5000): Pool {
  return new Pool(buildPgConfig(connectionString, timeoutMs));
}

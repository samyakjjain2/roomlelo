import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(rootDir, '.env') });

const databaseUrl = process.env.DATABASE_URL;
const MIGRATION_NAME = 'schema_v4_analytics.sql';

const SQL = `
CREATE TABLE IF NOT EXISTS analytics_events (
  id          BIGSERIAL PRIMARY KEY,
  event_name  TEXT NOT NULL,
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  session_id  TEXT,
  listing_id  UUID,
  locality    TEXT,
  properties  JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_analytics_event_time ON analytics_events (event_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_time ON analytics_events (created_at DESC);
`;

async function main() {
  if (!databaseUrl || databaseUrl.includes('YOUR_NEON')) {
    console.error('Missing DATABASE_URL in .env.');
    process.exitCode = 1;
    return;
  }

  const normalizedUrl = databaseUrl.includes('neon.tech')
    ? databaseUrl.replace(/sslmode=(?:require|prefer|verify-ca)\b/gi, 'sslmode=verify-full')
    : databaseUrl;
  const useSsl =
    !/sslmode=disable\b/i.test(normalizedUrl) &&
    (normalizedUrl.includes('neon.tech') ||
      normalizedUrl.includes('sslmode=') ||
      normalizedUrl.includes('supabase.co'));

  const client = new pg.Client({
    connectionString: normalizedUrl,
    connectionTimeoutMillis: 10000,
    ...(useSsl
      ? {
          ssl: {
            rejectUnauthorized:
              process.env.NODE_ENV === 'production' ||
              /sslmode=verify-(?:full|ca)\b/i.test(normalizedUrl),
          },
        }
      : {}),
  });

  console.log(`Connecting to Neon/PostgreSQL (${normalizedUrl.replace(/:[^:@]+@/, ':***@')}) ...`);
  await client.connect();

  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE TABLE IF NOT EXISTS _schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const check = await client.query(
      'SELECT 1 FROM _schema_migrations WHERE name = $1',
      [MIGRATION_NAME],
    );
    if (check.rowCount && check.rowCount > 0) {
      console.log(`Migration ${MIGRATION_NAME} is already applied.`);
      await client.query('ROLLBACK');
      return;
    }

    await client.query(SQL);
    await client.query(
      'INSERT INTO _schema_migrations (name) VALUES ($1)',
      [MIGRATION_NAME],
    );
    await client.query('COMMIT');
    console.log(`SUCCESS: ${MIGRATION_NAME} applied cleanly!`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Migration failed:', err);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main();

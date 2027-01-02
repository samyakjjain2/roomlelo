import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(rootDir, '.env') });

const databaseUrl = process.env.DATABASE_URL;
const MIGRATION_NAME = 'schema_v3_auth_and_media.sql';

const SQL = `
CREATE TABLE IF NOT EXISTS refresh_tokens (
  token_hash   TEXT PRIMARY KEY,
  family_id    UUID NOT NULL,
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  active_role  user_role_t NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  revoked_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family ON refresh_tokens (family_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens (user_id);

CREATE TABLE IF NOT EXISTS otp_challenges (
  phone_e164    TEXT PRIMARY KEY,
  otp_hash      TEXT NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  attempts      SMALLINT NOT NULL DEFAULT 0,
  send_count    SMALLINT NOT NULL DEFAULT 1,
  window_start  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE media_assets
  ALTER COLUMN listing_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS sha256_hex TEXT,
  ADD COLUMN IF NOT EXISTS mime_type TEXT,
  ADD COLUMN IF NOT EXISTS size_bytes INTEGER,
  ADD COLUMN IF NOT EXISTS public_url TEXT;

CREATE INDEX IF NOT EXISTS idx_media_sha256 ON media_assets (sha256_hex) WHERE sha256_hex IS NOT NULL;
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
    !/sslmode=disable/i.test(normalizedUrl) &&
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

  console.log(`Connecting to Neon/PostgreSQL (${databaseUrl.replace(/:[^:@]+@/, ':***@')}) ...`);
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

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(rootDir, '.env') });

const databaseUrl = process.env.DATABASE_URL;
const MIGRATION_NAME = 'schema_v5_email_otp.sql';

const SQL = `
ALTER TABLE users
  ALTER COLUMN phone_e164 DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_users_contact_required'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT chk_users_contact_required
      CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL);
  END IF;
END $$;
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

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(rootDir, '.env') });

const databaseUrl = process.env.DATABASE_URL;
const MIGRATION_NAME = 'schema_v6_otp_and_integrity.sql';

const SQL = `
-- 1. Persist OTP attempt counters in PostgreSQL so restarts never reset brute-force lockouts
ALTER TABLE visit_requests
  ADD COLUMN IF NOT EXISTS entry_otp_attempts SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE offers
  ADD COLUMN IF NOT EXISTS move_in_otp_attempts SMALLINT NOT NULL DEFAULT 0;

-- 2. Expiry cleanup indexes for auth challenges & rotating refresh tokens
CREATE INDEX IF NOT EXISTS idx_otp_challenges_expires_at ON otp_challenges (expires_at);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at ON refresh_tokens (expires_at);

-- 3. Deduplicate any pre-existing duplicate open reports before adding the unique index
UPDATE reports_flags r
SET status = 'dismissed'
WHERE status = 'open'
  AND reporter_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM reports_flags older
    WHERE older.status = 'open'
      AND older.reporter_id = r.reporter_id
      AND older.entity_id = r.entity_id
      AND (older.created_at < r.created_at OR (older.created_at = r.created_at AND older.id < r.id))
  );

-- Prevent concurrent duplicate open reports per (reporter, entity) at the DB layer
CREATE UNIQUE INDEX IF NOT EXISTS uq_reports_open_user_entity
  ON reports_flags (reporter_id, entity_id)
  WHERE status = 'open' AND reporter_id IS NOT NULL;

-- 4. Invoice tax-sum invariant (NOT VALID so legacy rows never block migration; enforced on new rows)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_invoices_total_sum'
  ) THEN
    ALTER TABLE invoices
      ADD CONSTRAINT chk_invoices_total_sum
      CHECK (taxable_paise + cgst_paise + sgst_paise + igst_paise = total_paise) NOT VALID;
  END IF;
END $$;

-- 5. Enforce strict append-only double-entry ledger (block UPDATE & DELETE)
CREATE OR REPLACE FUNCTION prevent_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries is strictly append-only (% not allowed)', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ledger_immutable_update ON ledger_entries;
CREATE TRIGGER trg_ledger_immutable_update
  BEFORE UPDATE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

DROP TRIGGER IF EXISTS trg_ledger_immutable_delete ON ledger_entries;
CREATE TRIGGER trg_ledger_immutable_delete
  BEFORE DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();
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

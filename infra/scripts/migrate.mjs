import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(rootDir, '.env') });

const databaseUrl = process.env.DATABASE_URL;
const schemaPath = path.join(rootDir, 'docs', 'schema_v1.sql');

async function main() {
  if (!databaseUrl || databaseUrl.includes('YOUR_NEON')) {
    console.error(
      'Missing DATABASE_URL in .env.\n' +
        '1. Go to https://console.neon.tech and create a project (region: AWS Asia Pacific / Mumbai or Singapore).\n' +
        '2. Copy the Pooled or Direct connection string (postgresql://...@...neon.tech/neondb?sslmode=require).\n' +
        '3. Paste it into DATABASE_URL=... in .env and re-run: npm run db:migrate',
    );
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

  const sql = fs.readFileSync(schemaPath, 'utf8');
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
      ['schema_v1.sql'],
    );
    if (check.rowCount && check.rowCount > 0) {
      console.log('Migration schema_v1.sql is already applied on this database.');
      await client.query('ROLLBACK');
      return;
    }

    console.log('Applying docs/schema_v1.sql (enables pgcrypto, postgis, citext, pg_trgm + creates all tables)...');
    await client.query(sql);
    await client.query(
      'INSERT INTO _schema_migrations (name) VALUES ($1)',
      ['schema_v1.sql'],
    );
    await client.query('COMMIT');
    console.log('SUCCESS: Neon PostgreSQL schema_v1.sql applied cleanly!');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('Migration failed:', err);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main();

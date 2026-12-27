import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

const REQUIRED_FILES = [
  '.dockerignore',
  'Dockerfile.api',
  'render.yaml',
  'fly.toml',
  'railway.json',
  'apps/web/vercel.json',
  'apps/web/next.config.js',
  '.env.production.example',
  'infra/scripts/migrate.mjs',
  'infra/scripts/migrate_v2_fields.mjs',
  'infra/scripts/migrate_v3_auth_and_media.mjs',
  'infra/scripts/migrate_v4_analytics.mjs',
  'infra/scripts/migrate_v5_email_otp.mjs',
  'infra/scripts/migrate_v6_otp_and_integrity.mjs',
  'infra/scripts/migrate_uploads_to_r2.mjs',
  'apps/api/dist/main.js',
  'apps/web/.next/BUILD_ID',
];

let failed = false;
console.log('=== RoomLelo Phase 1 Pre-Flight Deployment Check ===');

for (const rel of REQUIRED_FILES) {
  const exists = fs.existsSync(path.join(rootDir, rel));
  console.log(`${exists ? 'OK   ' : 'MISS '} ${rel}`);
  if (!exists) failed = true;
}

// Verify .gitignore protects .env & uploads
const gitignorePath = path.join(rootDir, '.gitignore');
if (fs.existsSync(gitignorePath)) {
  const gi = fs.readFileSync(gitignorePath, 'utf8');
  const ignoresEnv = /(^|\r?\n)\.env(\r?\n|$)/.test(gi);
  const ignoresUploads = gi.includes('uploads');
  console.log(`${ignoresEnv ? 'OK   ' : 'WARN '} .gitignore ignores .env`);
  console.log(`${ignoresUploads ? 'OK   ' : 'WARN '} .gitignore ignores uploads`);
  if (!ignoresEnv) failed = true;
}

// Verify .dockerignore protects .env
const dockerignore = fs.readFileSync(path.join(rootDir, '.dockerignore'), 'utf8');
const dockerIgnoresEnv = /(^|\r?\n)\.env(\r?\n|$)/.test(dockerignore);
console.log(`${dockerIgnoresEnv ? 'OK   ' : 'FAIL '} .dockerignore blocks .env from Docker image`);
if (!dockerIgnoresEnv) failed = true;

// Validate JSON configs parse cleanly
for (const jsonRel of ['railway.json', 'apps/web/vercel.json', 'package.json']) {
  try {
    JSON.parse(fs.readFileSync(path.join(rootDir, jsonRel), 'utf8'));
    console.log(`OK    valid JSON: ${jsonRel}`);
  } catch (err) {
    console.log(`FAIL  invalid JSON: ${jsonRel} (${err instanceof Error ? err.message : err})`);
    failed = true;
  }
}

// Optional live API health probe: `npm run deploy:check -- https://api.yourdomain.in`
const targetUrl = process.argv[2];
if (targetUrl) {
  const healthUrl = `${targetUrl.replace(/\/+$/, '')}/api/v1/health`;
  console.log(`Probing ${healthUrl} ...`);
  try {
    const res = await fetch(healthUrl, { signal: AbortSignal.timeout(8000) });
    const body = await res.json().catch(() => ({}));
    console.log(`HTTP ${res.status} -> status=${body.status}, postgres=${body.dependencies?.postgres?.status}`);
    if (!res.ok || body.dependencies?.postgres?.status !== 'ok') {
      failed = true;
    }
  } catch (err) {
    console.log(`FAIL  health probe failed: ${err instanceof Error ? err.message : err}`);
    failed = true;
  }
}

if (failed) {
  console.error('\nPre-flight check FAILED.');
  process.exit(1);
}
console.log('\nSUCCESS: Deployment pack ready for Fly.io/Railway + Vercel + Neon!');

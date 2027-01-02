import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import { resolveR2Config, signR2HeadUrl, signR2PutUrl } from '../../apps/api/dist/modules/media/r2-sigv4.util.js';
import { buildPgConfig } from '../../apps/api/dist/common/pg.util.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(rootDir, '.env') });

const dryRun = process.argv.includes('--dry-run');
const uploadDirs = [
  path.join(rootDir, 'uploads'),
  path.join(rootDir, 'apps', 'api', 'uploads'),
];

function detectMimeFromMagicBytes(buf) {
  for (const m of ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm']) {
    if (hasValidMagicBytes(buf, m)) return m;
  }
  return null;
}

function hasValidMagicBytes(buf, mimeType) {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (mimeType === 'video/mp4') return buf.subarray(4, 8).toString('ascii') === 'ftyp';
  if (mimeType === 'video/webm') {
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  return false;
}

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};

async function main() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl || databaseUrl.includes('YOUR_NEON')) {
    console.error('Missing DATABASE_URL in .env.');
    process.exitCode = 1;
    return;
  }

  const r2Cfg = resolveR2Config();
  if (!r2Cfg && !dryRun) {
    console.error(
      'Cloudflare R2 is not configured yet.\n' +
        'Set S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET, and S3_PUBLIC_CDN_URL in .env\n' +
        '(Tip: pass --dry-run to preview which local uploads are eligible without uploading.)',
    );
    process.exitCode = 1;
    return;
  }

  const existingDirs = uploadDirs.filter((d) => fs.existsSync(d));
  if (existingDirs.length === 0) {
    console.log('No local uploads/ directory found. Nothing to migrate.');
    return;
  }

  const pool = new pg.Pool(buildPgConfig(databaseUrl, 10000));
  pool.on('error', (err) => console.error('PG pool error:', err.message));

  try {
    const res = await pool.query(`
      SELECT id, uploader_id, r2_key_original, mime_type, size_bytes, public_url
      FROM media_assets
      ORDER BY created_at ASC
    `);

    const localFileMap = new Map();
    const walkDir = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkDir(full);
        } else if (entry.isFile() && !localFileMap.has(entry.name)) {
          localFileMap.set(entry.name, full);
        }
      }
    };
    for (const dir of existingDirs) {
      walkDir(dir);
    }
    let migrated = 0;
    let skipped = 0;

    for (const row of res.rows) {
      const baseName = path.basename(row.r2_key_original || '');
      const filePath = localFileMap.get(baseName);
      if (!filePath) {
        skipped += 1;
        continue;
      }

      if (row.public_url && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(row.public_url) && !row.public_url.includes('/api/v1/media/file/')) {
        console.log(`SKIP  ${row.id} (already points to remote URL)`);
        skipped += 1;
        continue;
      }

      const buffer = await fs.promises.readFile(filePath);
      const mimeType = row.mime_type || detectMimeFromMagicBytes(buffer) || 'image/jpeg';
      if (!hasValidMagicBytes(buffer, mimeType)) {
        console.log(`SKIP  ${row.id} (${baseName}, ${buffer.byteLength}B — failed magic-byte check, likely test file)`);
        skipped += 1;
        continue;
      }

      const sha256 = createHash('sha256').update(buffer).digest('hex');
      const ext = MIME_TO_EXT[mimeType] || path.extname(baseName) || '.jpg';
      const objectKey = `listings/${row.uploader_id}/${row.id}${ext}`;

      if (dryRun) {
        const previewBase = r2Cfg
          ? (r2Cfg.publicCdnUrl || `${r2Cfg.endpoint}/${r2Cfg.bucket}`).replace(/\/+$/, '')
          : 'https://<YOUR_R2_CDN_OR_BUCKET>';
        console.log(`PLAN  ${row.id}: ${baseName} (${buffer.byteLength}B, sha256=${sha256.slice(0, 12)}...) -> ${previewBase}/${objectKey}`);
        migrated += 1;
        continue;
      }

      const putUrl = signR2PutUrl(r2Cfg, objectKey, 300, new Date(), mimeType);
      const putRes = await fetch(putUrl, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: buffer,
        signal: AbortSignal.timeout(20000),
      });
      if (!putRes.ok) {
        const text = await putRes.text().catch(() => '');
        throw new Error(`R2 upload failed for ${row.id} (${putRes.status}): ${text.slice(0, 200)}`);
      }

      const headUrl = signR2HeadUrl(r2Cfg, objectKey, 60);
      const headRes = await fetch(headUrl, { method: 'HEAD', signal: AbortSignal.timeout(10000) });
      if (!headRes.ok) {
        throw new Error(`R2 HEAD verification failed for ${row.id} (${headRes.status})`);
      }

      const cdnBase = (r2Cfg.publicCdnUrl || `${r2Cfg.endpoint}/${r2Cfg.bucket}`).replace(/\/+$/, '');
      const publicUrl = `${cdnBase}/${objectKey}`;

      await pool.query(
        `UPDATE media_assets
         SET r2_key_original = $2, public_url = $3, sha256_hex = $4, size_bytes = $5
         WHERE id = $1`,
        [row.id, objectKey, publicUrl, sha256, buffer.byteLength],
      );
      console.log(`OK    ${row.id} -> ${publicUrl}`);
      migrated += 1;
    }

    console.log(`\nDone (${dryRun ? 'dry-run' : 'live'}): migrated=${migrated}, skipped=${skipped}`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('R2 migration failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type {
  CompleteMediaRequest,
  MediaAsset,
  PresignMediaRequest,
  PresignMediaResponse,
} from '@roomrenter/contracts';
import { DatabaseService } from '../../common/database.service';
import { resolveR2Config, signR2GetUrl, signR2HeadUrl, signR2PutUrl } from './r2-sigv4.util';
import { computeImageDhash64, hammingDistance64 } from './phash.util';

interface PendingUpload {
  id: string;
  ownerId: string;
  token: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  kind: MediaAsset['kind'];
  roomTag: string | null;
  captureSource: MediaAsset['captureSource'];
  storageDriver: 'local_disk' | 'r2_s3';
  objectKey: string;
  publicUrl: string;
  expiresAt: number;
  uploadedPath: string | null;
  sha256: string | null;
  phash64: bigint | null;
}

const MAX_PENDING_UPLOADS = 500;

function hasValidMagicBytes(buf: Buffer, mimeType: string): boolean {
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

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};

@Injectable()
export class MediaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MediaService.name);
  private readonly uploadDir = path.resolve(process.cwd(), 'uploads');
  private readonly pending = new Map<string, PendingUpload>();
  private readonly completingIds = new Set<string>();
  private readonly assets = new Map<string, MediaAsset & { filePath: string; ownerId: string }>();
  private readonly seenHashes = new Map<string, string>(); // sha256 -> first assetId
  private readonly seenPhashes = new Map<string, bigint>(); // assetId -> 64-bit dHash
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(private readonly db: DatabaseService) {
    fs.mkdirSync(this.uploadDir, { recursive: true });
    this.cleanupTimer = setInterval(() => this.pruneExpiredPending(), 5 * 60_000);
    this.cleanupTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  private pruneExpiredPending() {
    const now = Date.now();
    for (const [id, slot] of this.pending) {
      if (slot.expiresAt < now) {
        if (slot.uploadedPath) {
          fs.promises.unlink(slot.uploadedPath).catch(() => undefined);
        }
        this.pending.delete(id);
      }
    }
  }

  async onModuleInit() {
    await this.db.ensureConnected();
    if (!this.db.isConnected) return;

    try {
      const res = await this.db.query<{
        id: string;
        listing_id: string | null;
        uploader_id: string;
        kind: MediaAsset['kind'];
        r2_key_original: string;
        room_tag: string | null;
        capture_source: MediaAsset['captureSource'];
        moderation_status: MediaAsset['moderationStatus'];
        sort_order: number;
        sha256_hex: string | null;
        phash_64: string | null;
        mime_type: string | null;
        size_bytes: number | null;
        public_url: string | null;
        created_at: Date;
      }>(`
        SELECT id, listing_id, uploader_id, kind, r2_key_original, room_tag,
               capture_source, moderation_status, sort_order, sha256_hex,
               phash_64::text AS phash_64, mime_type, size_bytes, public_url, created_at
        FROM media_assets
        ORDER BY sort_order ASC, created_at ASC
      `);

      this.assets.clear();
      this.seenHashes.clear();
      this.seenPhashes.clear();
      for (const row of res.rows) {
        const sha = row.sha256_hex ?? '';
        const existingDupId = sha ? this.seenHashes.get(sha) ?? null : null;
        if (sha && !existingDupId) {
          this.seenHashes.set(sha, row.id);
        }
        if (row.phash_64) {
          try {
            this.seenPhashes.set(row.id, BigInt(row.phash_64));
          } catch {
            // ignore malformed phash
          }
        }
        const filePath = path.join(this.uploadDir, path.basename(row.r2_key_original));
        this.assets.set(row.id, {
          id: row.id,
          ownerId: row.uploader_id,
          listingId: row.listing_id,
          kind: row.kind,
          mimeType: row.mime_type ?? 'image/jpeg',
          sizeBytes: row.size_bytes ?? 0,
          url: row.public_url ?? `${this.apiBase}/api/v1/media/file/${row.id}`,
          roomTag: row.room_tag,
          captureSource: row.capture_source,
          sha256: sha,
          duplicateWarning: Boolean(existingDupId && existingDupId !== row.id),
          duplicateOfId: existingDupId && existingDupId !== row.id ? existingDupId : null,
          moderationStatus: row.moderation_status,
          sortOrder: row.sort_order,
          createdAt: row.created_at.toISOString(),
          filePath,
        });
      }
      this.logger.log(`MediaService sharing Neon/PostgreSQL pool (hydrated ${this.assets.size} assets).`);
    } catch (err) {
      this.logger.warn(
        `MediaService hydrate warning: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private get apiBase(): string {
    const configured =
      process.env.API_PUBLIC_URL?.trim() || process.env.RENDER_EXTERNAL_URL?.trim() || '';
    if (configured) return configured.replace(/\/+$/, '');
    const port = process.env.PORT ?? '4000';
    return `http://localhost:${port}`;
  }

  presign(ownerId: string, req: PresignMediaRequest): PresignMediaResponse {
    this.pruneExpiredPending();
    if (this.pending.size >= MAX_PENDING_UPLOADS) {
      throw new BadRequestException({
        code: 'UPLOAD_QUEUE_FULL',
        message: 'Too many pending uploads. Please try again in a minute.',
      });
    }
    let userPending = 0;
    for (const p of this.pending.values()) {
      if (p.ownerId === ownerId) userPending++;
    }
    if (userPending >= 20) {
      throw new BadRequestException({
        code: 'USER_UPLOAD_QUEUE_FULL',
        message: 'You have too many pending uploads. Please complete or wait for existing uploads.',
      });
    }
    const assetId = randomUUID();
    const token = randomBytes(20).toString('hex');
    const expiresInSec = 600;
    const ext = MIME_TO_EXT[req.mimeType] ?? '.bin';
    const r2Cfg = resolveR2Config();

    if (r2Cfg) {
      const objectKey = `listings/${ownerId}/${assetId}${ext}`;
      const uploadUrl = signR2PutUrl(
        r2Cfg,
        objectKey,
        expiresInSec,
        new Date(),
        req.mimeType,
      );
      const cdnBase = (r2Cfg.publicCdnUrl ?? `${r2Cfg.endpoint}/${r2Cfg.bucket}`).replace(/\/+$/, '');
      const fileUrl = `${cdnBase}/${objectKey}`;

      this.pending.set(assetId, {
        id: assetId,
        ownerId,
        token,
        filename: req.filename,
        mimeType: req.mimeType,
        sizeBytes: req.sizeBytes,
        kind: req.kind,
        roomTag: req.roomTag ?? null,
        captureSource: req.captureSource,
        storageDriver: 'r2_s3',
        objectKey,
        publicUrl: fileUrl,
        expiresAt: Date.now() + expiresInSec * 1000,
        uploadedPath: null,
        sha256: null,
        phash64: null,
      });

      return {
        assetId,
        uploadUrl,
        uploadMethod: 'PUT',
        storageDriver: 'r2_s3',
        expiresInSec,
        fileUrl,
      };
    }

    const fileUrl = `${this.apiBase}/api/v1/media/file/${assetId}`;
    this.pending.set(assetId, {
      id: assetId,
      ownerId,
      token,
      filename: req.filename,
      mimeType: req.mimeType,
      sizeBytes: req.sizeBytes,
      kind: req.kind,
      roomTag: req.roomTag ?? null,
      captureSource: req.captureSource,
      storageDriver: 'local_disk',
      objectKey: `${assetId}${ext}`,
      publicUrl: fileUrl,
      expiresAt: Date.now() + expiresInSec * 1000,
      uploadedPath: null,
      sha256: null,
      phash64: null,
    });

    return {
      assetId,
      uploadUrl: `${this.apiBase}/api/v1/media/upload/${assetId}?token=${token}`,
      uploadMethod: 'PUT',
      storageDriver: 'local_disk',
      expiresInSec,
      fileUrl,
    };
  }

  async receiveBinaryUpload(
    assetId: string,
    token: string,
    buffer: Buffer,
  ): Promise<{ ok: true; sizeBytes: number; sha256: string }> {
    const slot = this.pending.get(assetId);
    if (!slot || slot.expiresAt < Date.now()) {
      throw new NotFoundException({
        code: 'UPLOAD_EXPIRED',
        message: 'Upload session not found or expired',
      });
    }
    if (slot.token !== token) {
      throw new ForbiddenException({
        code: 'UPLOAD_TOKEN_INVALID',
        message: 'Invalid upload token',
      });
    }
    if (this.completingIds.has(assetId)) {
      throw new BadRequestException({
        code: 'COMPLETION_IN_PROGRESS',
        message: 'Upload completion is already in progress for this asset.',
      });
    }
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException({ code: 'EMPTY_FILE', message: 'No file bytes received' });
    }
    if (buffer.length > 25 * 1024 * 1024) {
      throw new BadRequestException({ code: 'FILE_TOO_LARGE', message: 'File exceeds 25 MB limit' });
    }
    if (!hasValidMagicBytes(buffer, slot.mimeType)) {
      throw new BadRequestException({
        code: 'INVALID_FILE_SIGNATURE',
        message: `Uploaded file content does not match declared type (${slot.mimeType}).`,
      });
    }

    const ext = MIME_TO_EXT[slot.mimeType] ?? '.bin';
    const filePath = path.join(this.uploadDir, `${assetId}${ext}`);
    await fs.promises.writeFile(filePath, buffer);

    const sha256 = createHash('sha256').update(buffer).digest('hex');
    const phash64 = await computeImageDhash64(buffer, slot.mimeType);
    slot.uploadedPath = filePath;
    slot.sha256 = sha256;
    slot.phash64 = phash64;
    slot.sizeBytes = buffer.length;

    return { ok: true, sizeBytes: buffer.length, sha256 };
  }

  async complete(ownerId: string, assetId: string, input: CompleteMediaRequest): Promise<MediaAsset> {
    const slot = this.pending.get(assetId);
    if (!slot || slot.ownerId !== ownerId) {
      throw new NotFoundException({ code: 'MEDIA_NOT_FOUND', message: 'Media upload slot not found' });
    }
    if (this.completingIds.has(assetId)) {
      throw new BadRequestException({ code: 'COMPLETION_IN_PROGRESS', message: 'Upload completion is already in progress.' });
    }
    this.completingIds.add(assetId);
    try {
    if (slot.expiresAt < Date.now()) {
      this.pending.delete(assetId);
      if (slot.uploadedPath) {
        await fs.promises.unlink(slot.uploadedPath).catch(() => undefined);
      }
      throw new BadRequestException({ code: 'UPLOAD_SLOT_EXPIRED', message: 'Upload slot expired. Please retry upload.' });
    }
    if (slot.storageDriver === 'local_disk' && (!slot.uploadedPath || !slot.sha256)) {
      throw new BadRequestException({ code: 'UPLOAD_INCOMPLETE', message: 'File bytes not uploaded yet' });
    }

    let sha256 = slot.sha256 ?? '';
    let verifiedSizeBytes = slot.sizeBytes;

    if (slot.storageDriver === 'r2_s3') {
      const r2 = resolveR2Config();
      if (!r2) {
        throw new BadRequestException({
          code: 'R2_CONFIG_MISSING',
          message: 'R2 storage credentials are not configured.',
        });
      }
      const headUrl = signR2HeadUrl(r2, slot.objectKey, 60);
      const headRes = await fetch(headUrl, {
        method: 'HEAD',
        signal: AbortSignal.timeout(10000),
      }).catch(() => null);
      if (!headRes || !headRes.ok) {
        throw new BadRequestException({
          code: 'UPLOAD_INCOMPLETE',
          message: 'Uploaded object was not found in cloud storage. Please retry upload.',
        });
      }
      const contentLen = Number(headRes.headers.get('content-length') ?? '0');
      if (!Number.isFinite(contentLen) || contentLen <= 0) {
        throw new BadRequestException({
          code: 'UPLOAD_EMPTY',
          message: 'Uploaded object is empty.',
        });
      }
      if (contentLen > 25 * 1024 * 1024) {
        throw new BadRequestException({
          code: 'FILE_TOO_LARGE',
          message: 'File exceeds 25 MB limit.',
        });
      }
      verifiedSizeBytes = contentLen;
      // Inspect first 16 bytes via Range GET so disguised executables/HTML cannot pass R2 completion
      const rangeUrl = signR2GetUrl(r2, slot.objectKey, 60);
      const rangeRes = await fetch(rangeUrl, {
        headers: { Range: 'bytes=0-15' },
        signal: AbortSignal.timeout(10000),
      }).catch(() => null);
      if (!rangeRes || (rangeRes.status !== 200 && rangeRes.status !== 206)) {
        throw new BadRequestException({
          code: 'UPLOAD_VERIFICATION_FAILED',
          message: 'Could not verify uploaded file signature in cloud storage. Please retry upload.',
        });
      }
      const headBuf = Buffer.from(await rangeRes.arrayBuffer());
      if (!hasValidMagicBytes(headBuf, slot.mimeType)) {
        throw new BadRequestException({
          code: 'INVALID_FILE_SIGNATURE',
          message: `Uploaded file content does not match declared type (${slot.mimeType}).`,
        });
      }
      const checksumHeader = headRes.headers.get('x-amz-checksum-sha256')?.trim();
      if (checksumHeader) {
        sha256 = /^[0-9a-f]{64}$/i.test(checksumHeader)
          ? checksumHeader.toLowerCase()
          : Buffer.from(checksumHeader, 'base64').toString('hex');
      }
    }

    slot.sizeBytes = verifiedSizeBytes;
    let existingDupId = sha256 ? this.seenHashes.get(sha256) ?? null : null;
    if (!existingDupId && slot.phash64 !== null) {
      for (const [seenId, seenPhash] of this.seenPhashes.entries()) {
        if (seenId !== assetId && hammingDistance64(slot.phash64, seenPhash) <= 6) {
          existingDupId = seenId;
          break;
        }
      }
    }
    const duplicateWarning = existingDupId !== null && existingDupId !== assetId;

    const moderationStatus: MediaAsset['moderationStatus'] = duplicateWarning ? 'pending' : 'approved';
    const url = slot.publicUrl;
    const storageKey = slot.storageDriver === 'r2_s3'
      ? slot.objectKey
      : path.basename(slot.uploadedPath!);
    const createdAt = new Date().toISOString();

    if (this.db.isConnected) {
      // Prevent IDOR: verify caller actually owns target listing via properties.owner_id
      if (input.listingId) {
        const own = await this.db.query<{ owner_id: string }>(
          `SELECT p.owner_id
           FROM listings l
           JOIN properties p ON p.id = l.property_id
           WHERE l.id = $1`,
          [input.listingId],
        );
        if (own.rows.length === 0) {
          throw new NotFoundException({ code: 'LISTING_NOT_FOUND', message: 'Target listing not found.' });
        }
        if (own.rows[0].owner_id !== ownerId) {
          throw new ForbiddenException({ code: 'LISTING_FORBIDDEN', message: 'You cannot attach media to another owner listing.' });
        }
      }
    } else if (input.listingId) {
      for (const existing of this.assets.values()) {
        if (existing.listingId === input.listingId && existing.ownerId !== ownerId) {
          throw new ForbiddenException({
            code: 'LISTING_FORBIDDEN',
            message: 'You cannot attach media to another owner listing.',
          });
        }
      }
    }
    if (this.db.isConnected) {
      await this.db.query(
        `INSERT INTO media_assets (
          id, listing_id, uploader_id, kind, r2_key_original, room_tag,
          capture_source, moderation_status, sort_order, sha256_hex, phash_64,
          mime_type, size_bytes, public_url
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          assetId,
          input.listingId ?? null,
          ownerId,
          slot.kind,
          storageKey,
          input.roomTag ?? slot.roomTag,
          slot.captureSource,
          moderationStatus,
          input.sortOrder ?? 0,
          sha256 || null,
          slot.phash64 !== null ? slot.phash64.toString() : null,
          slot.mimeType,
          slot.sizeBytes,
          url,
        ],
      );
    }

    if (sha256 && !existingDupId) {
      this.seenHashes.set(sha256, assetId);
    }
    if (slot.phash64 !== null && !existingDupId) {
      this.seenPhashes.set(assetId, slot.phash64);
    }

    const asset: MediaAsset & { filePath: string; ownerId: string } = {
      id: assetId,
      ownerId,
      listingId: input.listingId ?? null,
      kind: slot.kind,
      mimeType: slot.mimeType,
      sizeBytes: slot.sizeBytes,
      url,
      roomTag: input.roomTag ?? slot.roomTag,
      captureSource: slot.captureSource,
      sha256,
      duplicateWarning,
      duplicateOfId: duplicateWarning ? existingDupId : null,
      moderationStatus,
      sortOrder: input.sortOrder ?? 0,
      createdAt,
      filePath: slot.uploadedPath ?? '',
    };

    this.assets.set(assetId, asset);
    this.pending.delete(assetId);

    const { filePath: _fp, ownerId: _ow, ...publicAsset } = asset;
    return publicAsset;
    } finally {
      this.completingIds.delete(assetId);
    }
  }

  getOwnedAssets(assetIds: string[], ownerId: string): MediaAsset[] {
    const out: MediaAsset[] = [];
    for (let i = 0; i < assetIds.length; i++) {
      const id = assetIds[i];
      if (!id) continue;
      const asset = this.assets.get(id);
      if (asset && asset.ownerId === ownerId) {
        const { filePath: _fp, ownerId: _ow, ...publicAsset } = asset;
        out.push({ ...publicAsset, sortOrder: i });
      }
    }
    return out;
  }

  async attachToListing(assetIds: string[], ownerId: string, listingId: string): Promise<MediaAsset[]> {
    const attached: MediaAsset[] = [];
    const uniqueIds = Array.from(new Set(assetIds.filter(Boolean)));
    for (let i = 0; i < uniqueIds.length; i++) {
      const id = uniqueIds[i]!;
      const asset = this.assets.get(id);
      if (
        asset &&
        asset.ownerId === ownerId &&
        (asset.listingId === null || asset.listingId === listingId)
      ) {
        if (this.db.isConnected) {
          const upd = await this.db.query(
            `UPDATE media_assets
             SET listing_id = $2, sort_order = $3
             WHERE id = $1 AND uploader_id = $4 AND (listing_id IS NULL OR listing_id = $2)`,
            [id, listingId, i, ownerId],
          );
          if (!upd.rowCount) continue;
        }
        asset.listingId = listingId;
        asset.sortOrder = i;
        const { filePath: _fp, ownerId: _ow, ...publicAsset } = asset;
        attached.push(publicAsset);
      }
    }
    return attached;
  }

  getFileForStream(
    assetId: string,
    viewerId?: string,
    isAdmin = false,
  ): { filePath: string; mimeType: string } {
    const asset = this.assets.get(assetId);
    if (!asset || asset.moderationStatus === 'rejected' || !fs.existsSync(asset.filePath)) {
      throw new NotFoundException({ code: 'FILE_NOT_FOUND', message: 'Media file not found' });
    }
    const isRestricted = asset.moderationStatus !== 'approved' || asset.listingId === null;
    if (isRestricted && !isAdmin && (!viewerId || asset.ownerId !== viewerId)) {
      throw new NotFoundException({ code: 'FILE_NOT_FOUND', message: 'Media file not found' });
    }
    return { filePath: asset.filePath, mimeType: asset.mimeType };
  }
}

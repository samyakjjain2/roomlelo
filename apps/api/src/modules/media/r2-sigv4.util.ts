import { createHash, createHmac } from 'node:crypto';

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function hmac(key: Buffer | string, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest();
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export interface R2PresignConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicCdnUrl?: string;
}

function signR2MethodUrl(
  method: 'PUT' | 'HEAD' | 'GET',
  cfg: R2PresignConfig,
  objectKey: string,
  expiresInSec = 600,
  now = new Date(),
  contentType?: string,
): string {
  const endpointUrl = new URL(cfg.endpoint);
  const host = endpointUrl.host;
  const cleanKey = objectKey.replace(/^\/+/, '');
  const canonicalUri = `/${encodeRfc3986(cfg.bucket)}/${cleanKey
    .split('/')
    .map(encodeRfc3986)
    .join('/')}`;

  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const amzDate = `${iso.slice(0, 8)}T${iso.slice(9, 15)}Z`;
  const dateStamp = iso.slice(0, 8);
  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;

  const signedHeaderPairs: Array<[string, string]> = [['host', host]];
  if (method === 'PUT' && contentType?.trim()) {
    signedHeaderPairs.push(['content-type', contentType.trim()]);
  }
  signedHeaderPairs.sort(([a], [b]) => a.localeCompare(b));
  const signedHeaders = signedHeaderPairs.map(([k]) => k).join(';');
  const canonicalHeaders = signedHeaderPairs
    .map(([k, v]) => `${k}:${v}\n`)
    .join('');

  const queryParams: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${cfg.accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresInSec),
    'X-Amz-SignedHeaders': signedHeaders,
  };

  const canonicalQuery = Object.keys(queryParams)
    .sort()
    .map((k) => `${encodeRfc3986(k)}=${encodeRfc3986(queryParams[k]!)}`)
    .join('&');

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, cfg.region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  return `${endpointUrl.protocol}//${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

/**
 * Generates an AWS Signature V4 presigned PUT URL for Cloudflare R2 or S3-compatible
 * object storage with zero external SDK dependencies.
 */
export function signR2PutUrl(
  cfg: R2PresignConfig,
  objectKey: string,
  expiresInSec = 600,
  now = new Date(),
  contentType?: string,
): string {
  return signR2MethodUrl('PUT', cfg, objectKey, expiresInSec, now, contentType);
}

/**
 * Generates a short-lived AWS Signature V4 presigned HEAD URL to verify that an
 * object actually exists in Cloudflare R2 and inspect its size/ETag/checksum.
 */
export function signR2HeadUrl(
  cfg: R2PresignConfig,
  objectKey: string,
  expiresInSec = 60,
  now = new Date(),
): string {
  return signR2MethodUrl('HEAD', cfg, objectKey, expiresInSec, now);
}

/**
 * Generates a short-lived AWS Signature V4 presigned GET URL for byte-range
 * magic-byte inspection after direct-to-R2 uploads.
 */
export function signR2GetUrl(
  cfg: R2PresignConfig,
  objectKey: string,
  expiresInSec = 60,
  now = new Date(),
): string {
  return signR2MethodUrl('GET', cfg, objectKey, expiresInSec, now);
}

export function resolveR2Config(): R2PresignConfig | null {
  const endpoint = process.env.S3_ENDPOINT?.trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.S3_BUCKET?.trim();

  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) {
    return null;
  }

  // Skip default localhost MinIO placeholder unless explicitly enabled
  if (
    endpoint.includes('localhost:9000') &&
    process.env.S3_FORCE_ENABLE !== 'true'
  ) {
    return null;
  }

  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== 'https:' && process.env.S3_FORCE_ENABLE !== 'true') {
      return null;
    }
  } catch {
    return null;
  }

  return {
    endpoint,
    region: process.env.S3_REGION?.trim() || 'auto',
    bucket,
    accessKeyId,
    secretAccessKey,
    publicCdnUrl: process.env.S3_PUBLIC_CDN_URL?.trim() || undefined,
  };
}

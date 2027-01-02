import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeH3Indices,
  formatInrFromPaise,
  formatPinPrice,
  getDispatchRingCells,
  haversineMeters,
  normalizeLocalityHubName,
} from '../packages/geo-utils/dist/index.js';
import { LedgerService } from '../apps/api/dist/modules/ledger/ledger.service.js';
import { redactPreBookingPii } from '../apps/api/dist/modules/comms/pii-redactor.util.js';
import {
  hmacOtpHex,
  resolveJwtAccessSecret,
  safeCompareExact,
  safeCompareHex,
  signAccessJwt,
  signSseTicket,
  verifyAccessJwt,
  verifySseToken,
} from '../apps/api/dist/modules/auth/token.util.js';
import { signR2HeadUrl, signR2PutUrl } from '../apps/api/dist/modules/media/r2-sigv4.util.js';
import {
  computeDhash64FromLuma,
  hammingDistance64,
} from '../apps/api/dist/modules/media/phash.util.js';
import { resolveRateLimitPolicy } from '../apps/api/dist/common/rate-limit.guard.js';
import { needsSsl, normalizePgUrl } from '../apps/api/dist/common/pg.util.js';
import { createRazorpayOrder } from '../apps/api/dist/modules/booking/razorpay.util.js';
import { createLeegalityAgreement } from '../apps/api/dist/modules/booking/leegality.util.js';
import { initiateExotelBridge } from '../apps/api/dist/modules/comms/exotel.util.js';
import { mapExceptionToResponse } from '../apps/api/dist/common/global-exception.filter.js';
import { buildSentryEventPayload, parseSentryDsn } from '../apps/api/dist/common/sentry.util.js';

// --- Geo / H3 / INR Formatting ---
test('computeH3Indices returns deterministic Res-8 and Res-9 hex & int64 indices', () => {
  const a = computeH3Indices(12.9352, 77.6245);
  const b = computeH3Indices(12.9352, 77.6245);
  assert.equal(a.res8Hex, b.res8Hex);
  assert.equal(a.res9Hex, b.res9Hex);
  assert.ok(a.res9Hex.length >= 15);
  assert.match(a.res9Int64, /^-?\d+$/);
});

test('getDispatchRingCells k=1 returns exactly 7 hexagonal cells', () => {
  const cells = getDispatchRingCells(12.9352, 77.6245, 1);
  assert.equal(cells.length, 7);
});

test('haversineMeters computes accurate short distance', () => {
  const dist = haversineMeters(
    { lat: 12.9352, lng: 77.6245 },
    { lat: 12.9354, lng: 77.6245 },
  );
  assert.ok(dist >= 18 && dist <= 26, `Expected ~22m, got ${dist}m`);
});

test('INR & map pin price formatters handle integer paise correctly', () => {
  assert.equal(formatInrFromPaise(1250000), '₹12,500');
  assert.equal(formatPinPrice(1250000), '₹12.5k');
  assert.equal(formatPinPrice(3800000), '₹38k');
  assert.equal(formatPinPrice(15000000), '₹1.5L');
});

// --- Double-Entry Ledger Invariants ---
test('LedgerService posts balanced journal idempotently', () => {
  const ledger = new LedgerService();
  const lines = [
    { accountCode: 'pg:clearing', direction: 'debit', amountPaise: 500000, description: 'Capture' },
    { accountCode: 'escrow:offer:1', direction: 'credit', amountPaise: 500000, description: 'Hold' },
  ];
  const first = ledger.postJournal('offer-1', 'cap:offer-1', lines);
  const replay = ledger.postJournal('offer-1', 'cap:offer-1', lines);
  assert.equal(first.length, 2);
  assert.equal(replay.length, 2);
  assert.equal(first[0].id, replay[0].id, 'Idempotent replay must return original entries');

  const summary = ledger.getOfferLedger('offer-1');
  assert.equal(summary.balanced, true);
  assert.equal(summary.totalDebitsPaise, 500000);
  assert.equal(summary.totalCreditsPaise, 500000);
});

test('LedgerService rejects unbalanced journal postings', () => {
  const ledger = new LedgerService();
  assert.throws(() => {
    ledger.postJournal('offer-bad', 'bad:1', [
      { accountCode: 'a', direction: 'debit', amountPaise: 500000, description: 'd' },
      { accountCode: 'b', direction: 'credit', amountPaise: 499999, description: 'c' },
    ]);
  }, /debits .* != credits/i);
});

test('LedgerService rejects float/non-positive amounts', () => {
  const ledger = new LedgerService();
  assert.throws(() => {
    ledger.postJournal('offer-float', 'flt:1', [
      { accountCode: 'a', direction: 'debit', amountPaise: 100.5, description: 'd' },
      { accountCode: 'b', direction: 'credit', amountPaise: 100.5, description: 'c' },
    ]);
  }, /positive integer/i);
});

// --- Anti-Leakage PII Redactor ---
test('redactPreBookingPii leaves normal rental questions untouched', () => {
  const res = redactPreBookingPii('Is covered 2W parking and RO water included?');
  assert.equal(res.wasRedacted, false);
  assert.equal(res.reasons.length, 0);
});

test('redactPreBookingPii catches phone, spelled digits, email, UPI & WA links', () => {
  assert.ok(redactPreBookingPii('Call +91 98765 43210').reasons.includes('phone_number'));
  assert.ok(redactPreBookingPii('nine eight seven six five four').reasons.includes('spelled_phone'));
  assert.ok(redactPreBookingPii('mail owner@gmail.com').reasons.includes('email'));
  assert.ok(redactPreBookingPii('pay rahul@okicici').reasons.includes('upi_handle'));
  assert.ok(redactPreBookingPii('ping wa.me/919876543210').reasons.includes('external_link'));
});

// --- JWT & Crypto ---
test('HS256 JWT signs, verifies, rejects tampering and expiry', () => {
  const secret = 'unit_test_secret_min_32_characters_ok';
  const token = signAccessJwt(
    { sub: 'u1', phone: '+919876543211', roles: ['seeker'], activeRole: 'seeker' },
    secret,
    60,
  );
  const ok = verifyAccessJwt(token, secret);
  assert.equal(ok?.sub, 'u1');

  assert.equal(verifyAccessJwt(`${token}x`, secret), null);
  assert.equal(verifyAccessJwt(token, 'wrong_secret_value'), null);

  const expired = signAccessJwt(
    { sub: 'u1', phone: '+919876543211', roles: ['seeker'], activeRole: 'seeker' },
    secret,
    -5,
  );
  assert.equal(verifyAccessJwt(expired, secret), null);
  assert.equal(safeCompareHex('abc', 'abc'), true);
  assert.equal(safeCompareHex('abc', 'abd'), false);
});

// --- Cloudflare R2 SigV4 Presigner ---
test('signR2PutUrl produces deterministic AWS4-HMAC-SHA256 presigned PUT URL', () => {
  const url = signR2PutUrl(
    {
      endpoint: 'https://abc123.r2.cloudflarestorage.com',
      region: 'auto',
      bucket: 'roomrenter-media',
      accessKeyId: 'test_key',
      secretAccessKey: 'test_secret',
    },
    'listings/u1/photo.jpg',
    600,
    new Date('2026-12-20T12:00:00.000Z'),
  );
  assert.match(url, /^https:\/\/abc123\.r2\.cloudflarestorage\.com\/roomrenter-media\/listings\/u1\/photo\.jpg\?/);
  assert.match(url, /X-Amz-Algorithm=AWS4-HMAC-SHA256/);
  assert.match(url, /X-Amz-Credential=test_key%2F20261220%2Fauto%2Fs3%2Faws4_request/);
  assert.match(url, /X-Amz-Signature=[0-9a-f]{64}$/);
});

test('signR2HeadUrl differs from PUT signature for object verification', () => {
  const cfg = {
    endpoint: 'https://abc123.r2.cloudflarestorage.com',
    region: 'auto',
    bucket: 'roomlelo-media',
    accessKeyId: 'test_key',
    secretAccessKey: 'test_secret',
  };
  const now = new Date('2026-12-20T12:00:00.000Z');
  const putUrl = signR2PutUrl(cfg, 'listings/u1/photo.jpg', 60, now);
  const headUrl = signR2HeadUrl(cfg, 'listings/u1/photo.jpg', 60, now);
  assert.match(headUrl, /X-Amz-Signature=[0-9a-f]{64}$/);
  assert.notEqual(headUrl, putUrl);
});

test('resolveJwtAccessSecret fails closed in production when missing', () => {
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.JWT_ACCESS_SECRET;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_ACCESS_SECRET;
    assert.throws(() => resolveJwtAccessSecret(''), /JWT_ACCESS_SECRET/);
    assert.equal(
      resolveJwtAccessSecret('prod_super_secret_32_plus_chars_ok'),
      'prod_super_secret_32_plus_chars_ok',
    );
    process.env.NODE_ENV = 'development';
    assert.ok(resolveJwtAccessSecret('').length >= 32);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevSecret !== undefined) process.env.JWT_ACCESS_SECRET = prevSecret;
    else delete process.env.JWT_ACCESS_SECRET;
  }
});

test('hmacOtpHex uses server secret and domain-separates identical OTPs', () => {
  const h1 = hmacOtpHex('1234', 'visit:aaa', 'secret_one_32_plus_chars_xxxxxxxx');
  const h2 = hmacOtpHex('1234', 'visit:bbb', 'secret_one_32_plus_chars_xxxxxxxx');
  const h3 = hmacOtpHex('1234', 'visit:aaa', 'secret_two_32_plus_chars_yyyyyyyy');
  assert.equal(h1.length, 64);
  assert.notEqual(h1, h2);
  assert.notEqual(h1, h3);
  assert.equal(h1, hmacOtpHex('1234', 'visit:aaa', 'secret_one_32_plus_chars_xxxxxxxx'));
});

test('redactPreBookingPii catches Devanagari, Hinglish, multipliers, new UPI & social links', () => {
  assert.ok(redactPreBookingPii('कॉल करो ९८७६५४३२१०').reasons.includes('phone_number'));
  assert.ok(redactPreBookingPii('09876543210').reasons.includes('phone_number'));
  assert.ok(redactPreBookingPii('double nine eight seven six five four').reasons.includes('spelled_phone'));
  assert.ok(redactPreBookingPii('nau aath saat chhe paanch chaar').reasons.includes('spelled_phone'));
  assert.ok(redactPreBookingPii('pay me at shop@okbizaxis').reasons.includes('upi_handle'));
  assert.ok(redactPreBookingPii('dm instagram.com/example').reasons.includes('external_link'));
  assert.ok(redactPreBookingPii('ping wa . me/919876543210').reasons.includes('external_link'));
});

test('signR2PutUrl signs content-type when provided', () => {
  const url = signR2PutUrl(
    {
      endpoint: 'https://abc123.r2.cloudflarestorage.com',
      region: 'auto',
      bucket: 'roomlelo-media',
      accessKeyId: 'test_key',
      secretAccessKey: 'test_secret',
    },
    'listings/u1/photo.jpg',
    600,
    new Date('2026-12-20T12:00:00.000Z'),
    'image/jpeg',
  );
  assert.match(url, /X-Amz-SignedHeaders=content-type%3Bhost/);
});

test('normalizeLocalityHubName, haversineMeters antipodal & computeH3Indices bounds', () => {
  assert.equal(normalizeLocalityHubName('old  palasia'), 'Palasia');
  assert.equal(normalizeLocalityHubName('  vijay   nagar '), 'Vijay Nagar');
  assert.ok(Number.isFinite(haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 180 })));
  assert.throws(() => computeH3Indices(95, 75), /Invalid coordinates/);
});

test('normalizePgUrl upgrades prefer/verify-ca/require on Neon', () => {
  assert.equal(needsSsl('postgres://u:p@host/db?sslmode=prefer'), true);
  assert.equal(needsSsl('postgres://u:p@host/db?sslmode=verify-ca'), true);
  assert.match(normalizePgUrl('postgres://u:p@ep.neon.tech/db?sslmode=prefer'), /sslmode=verify-full/);
  assert.match(normalizePgUrl('postgres://u:p@ep.neon.tech/db?sslmode=verify-ca'), /sslmode=verify-full/);
});

test('Razorpay, Leegality & Exotel adapters reject invalid inputs', async () => {
  await assert.rejects(
    () =>
      createRazorpayOrder({
        offerId: 'o1',
        amountPaise: -100,
        listingId: 'l1',
        seekerId: 's1',
      }),
    /positive integer/i,
  );

  const prevLeeTok = process.env.LEEGALITY_AUTH_TOKEN;
  const prevLeeTpl = process.env.LEEGALITY_TEMPLATE_ID;
  const prevLeeUrl = process.env.LEEGALITY_API_URL;
  try {
    process.env.LEEGALITY_AUTH_TOKEN = 'tok';
    process.env.LEEGALITY_TEMPLATE_ID = 'tpl';
    process.env.LEEGALITY_API_URL = 'http://insecure.example.com';
    await assert.rejects(
      () =>
        createLeegalityAgreement(
          {
            offerId: 'o1',
            title: 'Room',
            seekerName: 'A',
            landlordName: 'B',
            monthlyRentInr: 7000,
            depositInr: 14000,
            moveInDate: '2026-12-28',
            estampState: 'MP',
          },
          'abcdef1234567890',
        ),
      /https:\/\//i,
    );
  } finally {
    if (prevLeeTok !== undefined) process.env.LEEGALITY_AUTH_TOKEN = prevLeeTok;
    else delete process.env.LEEGALITY_AUTH_TOKEN;
    if (prevLeeTpl !== undefined) process.env.LEEGALITY_TEMPLATE_ID = prevLeeTpl;
    else delete process.env.LEEGALITY_TEMPLATE_ID;
    if (prevLeeUrl !== undefined) process.env.LEEGALITY_API_URL = prevLeeUrl;
    else delete process.env.LEEGALITY_API_URL;
  }

  const prevExo = {
    sid: process.env.EXOTEL_SID,
    key: process.env.EXOTEL_API_KEY,
    tok: process.env.EXOTEL_API_TOKEN,
    num: process.env.EXOTEL_VIRTUAL_NUMBER,
    sub: process.env.EXOTEL_SUBDOMAIN,
  };
  try {
    process.env.EXOTEL_SID = 'mysid123';
    process.env.EXOTEL_API_KEY = 'k';
    process.env.EXOTEL_API_TOKEN = 't';
    process.env.EXOTEL_VIRTUAL_NUMBER = '+917314900100';
    process.env.EXOTEL_SUBDOMAIN = 'evil.example.com';
    await assert.rejects(
      () =>
        initiateExotelBridge({
          fromPhoneE164: '+919876543210',
          toPhoneE164: '+919876543211',
          customField: 'c1',
        }),
      /exotel\.com/i,
    );
  } finally {
    for (const [envKey, val] of [
      ['EXOTEL_SID', prevExo.sid],
      ['EXOTEL_API_KEY', prevExo.key],
      ['EXOTEL_API_TOKEN', prevExo.tok],
      ['EXOTEL_VIRTUAL_NUMBER', prevExo.num],
      ['EXOTEL_SUBDOMAIN', prevExo.sub],
    ]) {
      if (val !== undefined) process.env[envKey] = val;
      else delete process.env[envKey];
    }
  }
});

test('mapExceptionToResponse maps Postgres errors safely and hides internals', () => {
  const invalidId = mapExceptionToResponse({ code: '22P02', message: 'invalid input syntax for uuid' });
  assert.equal(invalidId.status, 400);
  assert.equal(invalidId.code, 'INVALID_INPUT_FORMAT');

  const dup = mapExceptionToResponse({ code: '23505', detail: 'secret key value' });
  assert.equal(dup.status, 409);
  assert.equal(dup.code, 'DUPLICATE_RECORD');
  assert.ok(!dup.message.includes('secret'));

  const fk = mapExceptionToResponse({ code: '23503' });
  assert.equal(fk.status, 400);
  assert.equal(fk.code, 'INVALID_REFERENCE');

  const unknown = mapExceptionToResponse(new Error('DB password leaked'));
  assert.equal(unknown.status, 500);
  assert.equal(unknown.code, 'INTERNAL_SERVER_ERROR');
  assert.ok(!unknown.message.includes('password'));
});

test('Sentry DSN parser & event builder handle valid and invalid DSNs safely', () => {
  assert.equal(parseSentryDsn(''), null);
  assert.equal(parseSentryDsn('not-a-dsn'), null);
  const parsed = parseSentryDsn('https://abc123@o42.ingest.sentry.io/987654');
  assert.deepEqual(parsed, {
    envelopeUrl: 'https://o42.ingest.sentry.io/api/987654/envelope/',
    publicKey: 'abc123',
  });
  const ev = buildSentryEventPayload(new Error('Boom'), {
    requestId: 'req-12345678',
    method: 'GET',
    url: '/api/v1/health',
  });
  assert.equal(ev.level, 'error');
  assert.equal(ev.tags.requestId, 'req-12345678');
  assert.equal(ev.exception.values[0].value, 'Boom');
});

test('Perceptual dHash64 & Hamming distance detect similar vs distinct images', () => {
  const gradA = new Uint8Array(72);
  const gradB = new Uint8Array(72);
  const gradInv = new Uint8Array(72);
  for (let i = 0; i < 72; i++) {
    gradA[i] = (i % 9) * 28;
    gradB[i] = Math.min(255, (i % 9) * 28 + 2);
    gradInv[i] = 255 - (i % 9) * 28;
  }
  const hA = computeDhash64FromLuma(gradA);
  const hB = computeDhash64FromLuma(gradB);
  const hInv = computeDhash64FromLuma(gradInv);
  assert.equal(hammingDistance64(hA, hB), 0);
  assert.ok(hammingDistance64(hA, hInv) >= 32);
});

test('signSseTicket tokens are accepted by verifySseToken but rejected by verifyAccessJwt', () => {
  const secret = 'test-secret-key-at-least-32-chars-long';
  const ticket = signSseTicket(
    { sub: 'u1', phone: null, email: 'a@b.com', roles: ['seeker'], activeRole: 'seeker' },
    secret,
    45,
  );
  assert.equal(verifyAccessJwt(ticket, secret), null);
  const verified = verifySseToken(ticket, secret);
  assert.equal(verified?.sub, 'u1');
});

test('resolveRateLimitPolicy enforces stricter buckets on auth verify and presign', () => {
  assert.equal(resolveRateLimitPolicy('GET', '/api/v1/health'), null);
  assert.equal(resolveRateLimitPolicy('POST', '/api/v1/auth/otp/verify')?.limit, 20);
  assert.equal(resolveRateLimitPolicy('POST', '/api/v1/media/presign')?.limit, 30);
  assert.equal(resolveRateLimitPolicy('GET', '/api/v1/search/listings')?.limit, 120);
});

test('MediaService.getFileForStream restricts unattached/pending assets to owner or admin', async () => {
  const os = await import('node:os');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { MediaService } = await import('../apps/api/dist/modules/media/media.service.js');
  const mockDb = { isConnected: false, ensureConnected: async () => false };
  const svc = new MediaService(mockDb);
  const tmpFile = path.join(os.tmpdir(), `kl-test-${Date.now()}.jpg`);
  fs.writeFileSync(tmpFile, Buffer.from([0xff, 0xd8, 0xff, 0xe0]));
  try {
    svc.assets.set('asset-pending', {
      id: 'asset-pending',
      listingId: null,
      ownerId: 'owner-1',
      kind: 'photo',
      roomTag: 'bedroom',
      captureSource: 'live_camera',
      moderationStatus: 'pending',
      sortOrder: 0,
      sha256: 'abc',
      phash64: null,
      mimeType: 'image/jpeg',
      sizeBytes: 4,
      url: 'http://localhost/file',
      createdAt: new Date().toISOString(),
      filePath: tmpFile,
    });
    assert.throws(() => svc.getFileForStream('asset-pending'));
    assert.throws(() => svc.getFileForStream('asset-pending', 'other-user', false));
    assert.equal(svc.getFileForStream('asset-pending', 'owner-1', false).mimeType, 'image/jpeg');
    assert.equal(svc.getFileForStream('asset-pending', 'admin-1', true).mimeType, 'image/jpeg');
  } finally {
    svc.onModuleDestroy();
    fs.rmSync(tmpFile, { force: true });
  }
});

test('safeCompareExact is case-sensitive and move-in-confirm uses strict rate limit', () => {
  assert.equal(safeCompareExact('AbCd123', 'AbCd123'), true);
  assert.equal(safeCompareExact('AbCd123', 'abcd123'), false);
  assert.equal(
    resolveRateLimitPolicy('POST', '/api/v1/offers/123/move-in-confirm')?.bucket,
    'booking_otp_confirm',
  );
  assert.equal(
    resolveRateLimitPolicy('POST', '/api/v1/offers/123/move-in-confirm')?.limit,
    10,
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeH3Indices,
  formatInrFromPaise,
  formatPinPrice,
  getDispatchRingCells,
  haversineMeters,
} from '../packages/geo-utils/dist/index.js';
import { LedgerService } from '../apps/api/dist/modules/ledger/ledger.service.js';
import { redactPreBookingPii } from '../apps/api/dist/modules/comms/pii-redactor.util.js';
import {
  hmacOtpHex,
  resolveJwtAccessSecret,
  safeCompareHex,
  signAccessJwt,
  verifyAccessJwt,
} from '../apps/api/dist/modules/auth/token.util.js';
import { signR2HeadUrl, signR2PutUrl } from '../apps/api/dist/modules/media/r2-sigv4.util.js';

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

import type { RedactionReason } from '@roomrenter/contracts';

export interface RedactionResult {
  sanitized: string;
  wasRedacted: boolean;
  reasons: RedactionReason[];
}

const PLACEHOLDER = '[Contact hidden until booking]';

// Convert Devanagari numerals (०-९) to ASCII digits before matching phone numbers
function normalizeNumerals(input: string): string {
  return input.replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966));
}

// Indian phone variants: +91 98765 43210, 09876543210, 98765-43210, Devanagari digits, etc.
const PHONE_REGEX = /(?:\+?\s*91[\s.\-]*|0[\s.\-]*)?[6-9](?:[\s.\-]*\d){9}\b/g;
const DEVANAGARI_PHONE_REGEX =
  /(?:\+?\s*(?:91|९१)[\s.\-]*|(?:0|०)[\s.\-]*)?[6-9\u096C-\u096F](?:[\s.\-]*[\d\u0966-\u096F]){9}(?![\d\u0966-\u096F])/g;

// Email addresses
const EMAIL_REGEX = /\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/gi;

// Common Indian UPI handles (exclude plain email TLDs already caught above)
const UPI_REGEX =
  /\b[A-Za-z0-9._\-]{2,}@(?:upi|ybl|oksbi|okicici|okhdfcbank|okaxis|okbizaxis|ibl|axl|paytm|ptsbi|pthdfc|ptaxis|ptyes|yapl|slice|freecharge|amazon|apl|fbl|postbank|airtel|jio|indus|kotak|icici|hdfcbank|sbi)\b/gi;

// Off-platform messaging / social links (handles spaced dots like "wa . me")
const EXTERNAL_LINK_REGEX =
  /\b(?:https?:\/\/)?(?:(?:wa|t)\s*\.\s*me|(?:api|chat)\s*\.\s*whatsapp\s*\.\s*com|whatsapp\s*\.\s*com|telegram\s*\.\s*me|instagram\s*\.\s*com|ig\s*\.\s*me|linktr\s*\.\s*ee)(?:\/\S*)?/gi;

// Spelled-out English + Hinglish digit sequences & multipliers ("double nine", "triple eight", "nau aath saat")
const DIGIT_WORD =
  '(?:zero|oh|shunya|one|ek|two|do|three|teen|tin|four|chaar|char|five|paanch|panch|six|chhe|che|seven|saat|sat|eight|aath|ath|nine|nau)';
const MULTIPLIER_WORD = '(?:double|triple)';
const SPELLED_TOKEN = `(?:${MULTIPLIER_WORD}[\\s,\\-]+)?${DIGIT_WORD}`;
const SPELLED_PHONE_REGEX = new RegExp(`\\b${SPELLED_TOKEN}(?:[\\s,\\-]+${SPELLED_TOKEN}){5,}\\b`, 'gi');

/**
 * Anti-leakage PII redactor executed on all pre-booking chat messages.
 * Blocks raw/Devanagari phone numbers, spelled-out English/Hinglish digits,
 * emails, UPI IDs, and WhatsApp/Telegram/Instagram links.
 */
export function redactPreBookingPii(input: string): RedactionResult {
  const reasons = new Set<RedactionReason>();
  let out = input;

  if (EXTERNAL_LINK_REGEX.test(out)) {
    reasons.add('external_link');
    out = out.replace(EXTERNAL_LINK_REGEX, PLACEHOLDER);
  }
  EXTERNAL_LINK_REGEX.lastIndex = 0;

  if (EMAIL_REGEX.test(out)) {
    reasons.add('email');
    out = out.replace(EMAIL_REGEX, PLACEHOLDER);
  }
  EMAIL_REGEX.lastIndex = 0;

  if (UPI_REGEX.test(out)) {
    reasons.add('upi_handle');
    out = out.replace(UPI_REGEX, PLACEHOLDER);
  }
  UPI_REGEX.lastIndex = 0;

  if (DEVANAGARI_PHONE_REGEX.test(out)) {
    reasons.add('phone_number');
    out = out.replace(DEVANAGARI_PHONE_REGEX, PLACEHOLDER);
  }
  DEVANAGARI_PHONE_REGEX.lastIndex = 0;

  const normalized = normalizeNumerals(out);
  if (PHONE_REGEX.test(normalized)) {
    reasons.add('phone_number');
    out = normalized.replace(PHONE_REGEX, PLACEHOLDER);
  }
  PHONE_REGEX.lastIndex = 0;

  if (SPELLED_PHONE_REGEX.test(out)) {
    reasons.add('spelled_phone');
    out = out.replace(SPELLED_PHONE_REGEX, PLACEHOLDER);
  }
  SPELLED_PHONE_REGEX.lastIndex = 0;

  return {
    sanitized: out,
    wasRedacted: reasons.size > 0,
    reasons: Array.from(reasons),
  };
}

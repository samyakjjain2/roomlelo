import type { RedactionReason } from '@roomrenter/contracts';

export interface RedactionResult {
  sanitized: string;
  wasRedacted: boolean;
  reasons: RedactionReason[];
}

const PLACEHOLDER = '[Contact hidden until booking]';

// Indian phone variants: +91 98765 43210, 98765-43210, 9.8.7.6.5.4.3.2.1.0, etc.
const PHONE_REGEX = /(?:\+?\s*91[\s.\-]*)?[6-9](?:[\s.\-]*\d){9}\b/g;

// Email addresses
const EMAIL_REGEX = /\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/gi;

// Common Indian UPI handles (exclude plain email TLDs already caught above)
const UPI_REGEX = /\b[A-Za-z0-9._\-]{2,}@(?:upi|ybl|oksbi|okicici|okhdfcbank|okaxis|ibl|axl|paytm|apl|fbl|postbank|airtel|jio)\b/gi;

// Off-platform messaging links
const EXTERNAL_LINK_REGEX = /\b(?:https?:\/\/)?(?:wa\.me|api\.whatsapp\.com|t\.me|telegram\.me)\/\S*/gi;

// Spelled-out digit sequences (e.g., "nine eight seven six five four")
const DIGIT_WORD = '(?:zero|oh|one|two|three|four|five|six|seven|eight|nine)';
const SPELLED_PHONE_REGEX = new RegExp(`\\b${DIGIT_WORD}(?:[\\s,\\-]+${DIGIT_WORD}){5,}\\b`, 'gi');

/**
 * Anti-leakage PII redactor executed on all pre-booking chat messages.
 * Blocks raw phone numbers, spelled-out digits, emails, UPI IDs, and WA/TG links.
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

  if (PHONE_REGEX.test(out)) {
    reasons.add('phone_number');
    out = out.replace(PHONE_REGEX, PLACEHOLDER);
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

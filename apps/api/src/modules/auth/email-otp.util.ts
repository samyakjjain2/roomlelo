export interface SendEmailOtpInput {
  toEmail: string;
  otp: string;
  expiresInMin?: number;
}

export interface SendEmailOtpResult {
  provider: 'resend' | 'brevo';
  messageId: string | null;
}

export function getConfiguredEmailProvider(): 'resend' | 'brevo' | null {
  // Prefer Brevo when both keys exist so unverified Resend sandbox mode
  // never blocks real client email addresses (Brevo sends to anyone on free tier).
  if (process.env.BREVO_API_KEY?.trim()) return 'brevo';
  if (process.env.RESEND_API_KEY?.trim()) return 'resend';
  return null;
}

export function isEmailOtpConfigured(): boolean {
  return getConfiguredEmailProvider() !== null;
}

function buildEmailHtml(otp: string, expiresInMin: number): string {
  return `<!DOCTYPE html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f6f7fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0e1726;">
    <div style="max-width:480px;margin:32px auto;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;padding:32px;">
      <div style="display:inline-block;background:#312e81;color:#ffffff;font-weight:800;font-size:14px;padding:6px 12px;border-radius:10px;letter-spacing:-0.02em;">
        KamraLelo · Indore
      </div>
      <h1 style="font-size:20px;margin:20px 0 8px;color:#0f172a;">Your login verification code</h1>
      <p style="font-size:14px;line-height:1.5;color:#475569;margin:0 0 24px;">
        Enter this 6-digit code to sign in to KamraLelo. It expires in <strong>${expiresInMin} minutes</strong>.
      </p>
      <div style="background:#0f172a;color:#fcd34d;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:800;letter-spacing:0.35em;text-align:center;padding:18px 16px;border-radius:12px;">
        ${otp}
      </div>
      <p style="font-size:12px;line-height:1.5;color:#64748b;margin:24px 0 0;">
        Never share this code with anyone. If you did not request it, you can safely ignore this email.
      </p>
    </div>
  </body>
</html>`;
}

function parseFromHeader(raw?: string, provider: 'brevo' | 'resend' = 'resend'): { name: string; email: string } {
  const value = (raw?.trim() || (provider === 'resend' ? 'KamraLelo <onboarding@resend.dev>' : '')).replace(/[\r\n]/g, '');
  if (!value) {
    throw new Error('EMAIL_FROM must be set to your verified Brevo sender address.');
  }
  const match = /^([^<]+)<([^>]+)>$/.exec(value);
  const parsed = match
    ? { name: match[1]!.trim(), email: match[2]!.trim() }
    : { name: 'KamraLelo', email: value };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parsed.email)) {
    throw new Error(`EMAIL_FROM contains an invalid sender email address: "${parsed.email}"`);
  }
  return parsed;
}

/**
 * Zero-dependency transactional email OTP dispatcher.
 * Supports Resend (3,000 free/mo) and Brevo (300 free/day) REST APIs over HTTPS
 * (works on Render free tier where outbound SMTP ports may be blocked).
 */
export async function dispatchEmailOtp(input: SendEmailOtpInput): Promise<SendEmailOtpResult> {
  const expiresInMin = input.expiresInMin ?? 5;
  const subject = `${input.otp} is your KamraLelo verification code`;
  const html = buildEmailHtml(input.otp, expiresInMin);
  const text = `Your KamraLelo verification code is ${input.otp}. It expires in ${expiresInMin} minutes. Never share this code with anyone.`;

  const brevoKey = process.env.BREVO_API_KEY?.trim();
  if (brevoKey) {
    const sender = parseFromHeader(process.env.EMAIL_FROM, 'brevo');
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': brevoKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender,
        to: [{ email: input.toEmail }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Brevo API failed (${res.status}): ${body.slice(0, 200)}`);
    }
    const data = (await res.json().catch(() => ({}))) as { messageId?: string };
    return { provider: 'brevo', messageId: data.messageId ?? null };
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const sender = parseFromHeader(process.env.EMAIL_FROM, 'resend');
    const from = `${sender.name} <${sender.email}>`;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [input.toEmail],
        subject,
        html,
        text,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Resend API failed (${res.status}): ${body.slice(0, 200)}`);
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return { provider: 'resend', messageId: data.id ?? null };
  }

  throw new Error('No email OTP provider configured (set RESEND_API_KEY or BREVO_API_KEY).');
}

export interface InitiateExotelCallInput {
  fromPhoneE164: string;
  toPhoneE164: string;
  customField: string;
}

export interface InitiateExotelCallResult {
  provider: 'exotel_live' | 'exotel_mock';
  providerCallId: string | null;
}

export function isExotelConfigured(): boolean {
  return Boolean(
    process.env.EXOTEL_SID?.trim() &&
      process.env.EXOTEL_API_KEY?.trim() &&
      process.env.EXOTEL_API_TOKEN?.trim() &&
      process.env.EXOTEL_VIRTUAL_NUMBER?.trim(),
  );
}

/**
 * Zero-dependency Exotel Voice Connect API adapter for masked caller-ID calls.
 */
export async function initiateExotelBridge(
  input: InitiateExotelCallInput,
): Promise<InitiateExotelCallResult> {
  const sid = process.env.EXOTEL_SID?.trim();
  const apiKey = process.env.EXOTEL_API_KEY?.trim();
  const apiToken = process.env.EXOTEL_API_TOKEN?.trim();
  const callerId = process.env.EXOTEL_VIRTUAL_NUMBER?.trim();

  if (!sid || !apiKey || !apiToken || !callerId) {
    return { provider: 'exotel_mock', providerCallId: null };
  }

  const auth = Buffer.from(`${apiKey}:${apiToken}`).toString('base64');
  const form = new URLSearchParams({
    From: input.fromPhoneE164,
    To: input.toPhoneE164,
    CallerId: callerId,
    CustomField: input.customField,
  });

  const subdomain = (process.env.EXOTEL_SUBDOMAIN?.trim() || 'api.exotel.com').toLowerCase();
  if (!/^[a-z0-9.-]+\.exotel\.com$/i.test(subdomain)) {
    throw new Error('EXOTEL_SUBDOMAIN must be a valid *.exotel.com hostname.');
  }
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(sid)) {
    throw new Error('EXOTEL_SID contains invalid characters.');
  }
  const res = await fetch(
    `https://${subdomain}/v1/Accounts/${encodeURIComponent(sid)}/Calls/connect.json`,
    {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Exotel connect failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = (await res.json()) as { Call?: { Sid?: string } };
  return {
    provider: 'exotel_live',
    providerCallId: data.Call?.Sid ?? null,
  };
}

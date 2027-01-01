export interface CreateLeegalityDocInput {
  offerId: string;
  title: string;
  seekerName: string;
  landlordName: string;
  monthlyRentInr: number;
  depositInr: number;
  moveInDate: string;
  estampState: string;
}

export interface CreateLeegalityDocResult {
  provider: 'leegality_live' | 'leegality_mock';
  providerDocId: string | null;
  estampRef: string;
}

export function isLeegalityConfigured(): boolean {
  return Boolean(
    process.env.LEEGALITY_AUTH_TOKEN?.trim() &&
      process.env.LEEGALITY_TEMPLATE_ID?.trim(),
  );
}

/**
 * Zero-dependency Leegality e-Stamp + Aadhaar e-Sign adapter.
 * Falls back cleanly to deterministic MP e-Stamp reference until KYB credentials are set.
 */
export async function createLeegalityAgreement(
  input: CreateLeegalityDocInput,
  digestHex: string,
): Promise<CreateLeegalityDocResult> {
  const token = process.env.LEEGALITY_AUTH_TOKEN?.trim();
  const profileId = process.env.LEEGALITY_TEMPLATE_ID?.trim();
  const fallbackRef = `IN-MP-${digestHex.slice(0, 10).toUpperCase()}`;

  if (!token || !profileId) {
    return {
      provider: 'leegality_mock',
      providerDocId: null,
      estampRef: fallbackRef,
    };
  }

  const rawBaseUrl = (process.env.LEEGALITY_API_URL ?? 'https://app1.leegality.com').trim().replace(/\/+$/, '');
  let parsedBase: URL;
  try {
    parsedBase = new URL(rawBaseUrl);
  } catch {
    throw new Error('LEEGALITY_API_URL must be a valid URL.');
  }
  if (parsedBase.protocol !== 'https:') {
    throw new Error('LEEGALITY_API_URL must use https://.');
  }
  const baseUrl = `${parsedBase.origin}${parsedBase.pathname.replace(/\/+$/, '')}`;
  const res = await fetch(`${baseUrl}/api/v3.0/sign/request`, {
    method: 'POST',
    headers: {
      'X-Auth-Token': token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      profileId,
      file: {
        name: `KamraLelo_Agreement_${input.offerId.slice(0, 8)}.pdf`,
        fields: [
          { id: 'property_title', value: input.title },
          { id: 'tenant_name', value: input.seekerName },
          { id: 'landlord_name', value: input.landlordName },
          { id: 'monthly_rent', value: String(input.monthlyRentInr) },
          { id: 'security_deposit', value: String(input.depositInr) },
          { id: 'move_in_date', value: input.moveInDate },
          { id: 'state', value: input.estampState },
        ],
      },
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Leegality API failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const body = (await res.json()) as {
    status?: number;
    messages?: Array<{ code?: string; message?: string }>;
    data?: { documentId?: unknown };
  };
  if (body.status === 0) {
    const reason = body.messages?.[0]?.message || 'Leegality returned application error status 0.';
    throw new Error(`Leegality API rejected request: ${reason}`);
  }
  const documentId =
    typeof body.data?.documentId === 'string' && body.data.documentId.trim().length > 0
      ? body.data.documentId.trim()
      : null;
  if (!documentId) {
    throw new Error('Leegality API response missing data.documentId.');
  }
  return {
    provider: 'leegality_live',
    providerDocId: documentId,
    estampRef: fallbackRef,
  };
}

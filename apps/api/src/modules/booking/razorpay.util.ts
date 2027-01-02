export interface CreateRazorpayOrderInput {
  offerId: string;
  amountPaise: number;
  listingId: string;
  seekerId: string;
}

export interface CreateRazorpayOrderResult {
  orderId: string;
  mode: 'live' | 'mock';
}

export function isRazorpayConfigured(): boolean {
  return Boolean(
    process.env.RAZORPAY_KEY_ID?.trim() &&
      process.env.RAZORPAY_KEY_SECRET?.trim(),
  );
}

/**
 * Zero-dependency Razorpay Orders API adapter.
 * Automatically creates a real order in integer paise when RAZORPAY_KEY_ID
 * and RAZORPAY_KEY_SECRET are configured; gracefully mocks in pre-KYB beta.
 */
export async function createRazorpayOrder(
  input: CreateRazorpayOrderInput,
): Promise<CreateRazorpayOrderResult> {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error('Razorpay order amountPaise must be a positive integer.');
  }

  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (!keyId || !keySecret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be configured in production.');
    }
    return {
      orderId: `order_${input.offerId.slice(0, 12)}`,
      mode: 'mock',
    };
  }

  const basic = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: input.amountPaise,
      currency: 'INR',
      receipt: input.offerId.slice(0, 40),
      notes: {
        offerId: input.offerId,
        listingId: input.listingId,
        seekerId: input.seekerId,
        city: 'Indore',
      },
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Razorpay order failed (${res.status}): ${text.slice(0, 200)}`);
  }

  const data = (await res.json()) as { id?: unknown };
  if (typeof data.id !== 'string' || data.id.trim().length === 0) {
    throw new Error('Razorpay order response missing valid order id.');
  }
  return { orderId: data.id.trim(), mode: 'live' };
}

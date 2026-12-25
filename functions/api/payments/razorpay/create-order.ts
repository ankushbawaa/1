import {
  basicAuthHeader,
  checkRateLimit,
  getClientKey,
  getRazorpayCreds,
  jsonResponse,
  readJsonLimited,
  type CloudflarePagesFunction,
} from './_shared';

const RECEIPT_RE = /^BC-[0-9]{6}$/;

/**
 * POST /api/payments/razorpay/create-order
 * Creates a server-side Razorpay order using fetch + HTTP Basic Auth.
 */
export const onRequestPost: CloudflarePagesFunction = async ({ request, env }) => {
  if (!checkRateLimit('rzp_create', getClientKey(request), 30)) {
    return jsonResponse({ error: 'Too many payment requests. Please wait a minute.' }, 429);
  }

  const creds = getRazorpayCreds(env);
  if (!creds) {
    return jsonResponse(
      {
        error:
          'Razorpay Checkout is not configured yet. Please add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Cloudflare Pages Environment Variables.',
      },
      503
    );
  }

  const bodyResult = await readJsonLimited<{
    amountInr?: unknown;
    receipt?: unknown;
  }>(request, 16 * 1024);
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error }, bodyResult.status);
  }

  const amountInr = Number(bodyResult.data.amountInr);
  const receipt =
    typeof bodyResult.data.receipt === 'string' ? bodyResult.data.receipt.trim() : '';

  if (!Number.isFinite(amountInr) || amountInr < 1 || amountInr > 505000) {
    return jsonResponse({ error: 'Invalid order amount.' }, 400);
  }
  if (!RECEIPT_RE.test(receipt)) {
    return jsonResponse({ error: 'Invalid order receipt format.' }, 400);
  }

  const amountPaise = Math.round(amountInr * 100);

  try {
    const rzResponse = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: basicAuthHeader(creds.keyId, creds.keySecret),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          merchant: 'Bawa & Co. Maison Aurelle',
          orderNumber: receipt,
        },
      }),
    });

    if (!rzResponse.ok) {
      const text = await rzResponse.text();
      console.error('Razorpay order creation failed:', rzResponse.status, text);
      let reason = 'Unable to initialize payment with Razorpay.';
      try {
        const parsed = JSON.parse(text) as { error?: { description?: string; code?: string } };
        const desc = parsed?.error?.description;
        const code = parsed?.error?.code;
        if (desc && typeof desc === 'string') {
          reason = `${desc}${code ? ` (${code})` : ''}`;
        }
      } catch {
        // Keep generic message if upstream body is not JSON
      }
      return jsonResponse({ error: reason, upstreamStatus: rzResponse.status }, 502);
    }

    const orderData = (await rzResponse.json()) as {
      id?: string;
      amount?: number;
      currency?: string;
    };

    if (!orderData.id || typeof orderData.amount !== 'number') {
      return jsonResponse({ error: 'Unexpected response from Razorpay.' }, 502);
    }

    return jsonResponse(
      {
        orderId: orderData.id,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        keyId: creds.keyId,
      },
      200
    );
  } catch (err) {
    console.error('Razorpay create-order error:', err);
    return jsonResponse({ error: 'Payment gateway could not be reached.' }, 500);
  }
};

import {
  basicAuthHeader,
  checkRateLimit,
  getClientKey,
  getRazorpayCreds,
  jsonResponse,
  readJsonLimited,
  type CloudflarePagesFunction,
} from './_shared';

const PAYMENT_ID_RE = /^pay_[a-zA-Z0-9]+$/;
const ORDER_NUMBER_RE = /^BC-[0-9]{6}$/;

/**
 * POST /api/payments/razorpay/refund
 * Initiates a Razorpay refund via fetch when processing cancellations or approved returns.
 */
export const onRequestPost: CloudflarePagesFunction = async ({ request, env }) => {
  if (!checkRateLimit('rzp_refund', getClientKey(request), 10)) {
    return jsonResponse({ refunded: false, error: 'Too many refund requests.' }, 429);
  }

  const creds = getRazorpayCreds(env);
  if (!creds) {
    return jsonResponse(
      {
        refunded: false,
        status: 'not_configured',
        error: 'Razorpay API keys are not configured. Refund queued for manual processing.',
      },
      503
    );
  }

  const bodyResult = await readJsonLimited<{
    paymentId?: unknown;
    orderNumber?: unknown;
    amountInr?: unknown;
  }>(request, 16 * 1024);
  if (!bodyResult.ok) {
    return jsonResponse({ refunded: false, error: bodyResult.error }, bodyResult.status);
  }

  const paymentId =
    typeof bodyResult.data.paymentId === 'string' ? bodyResult.data.paymentId.trim() : '';
  const orderNumber =
    typeof bodyResult.data.orderNumber === 'string' ? bodyResult.data.orderNumber.trim() : '';
  const amountInr =
    bodyResult.data.amountInr !== undefined ? Number(bodyResult.data.amountInr) : undefined;

  if (!PAYMENT_ID_RE.test(paymentId) || !ORDER_NUMBER_RE.test(orderNumber)) {
    return jsonResponse({ refunded: false, error: 'Invalid refund reference.' }, 400);
  }

  try {
    const payload: Record<string, unknown> = {
      speed: 'normal',
      notes: { orderNumber, reason: 'Bawa & Co. self-service cancellation/return' },
    };
    if (amountInr && Number.isFinite(amountInr) && amountInr > 0) {
      payload.amount = Math.round(amountInr * 100);
    }

    const rzpRes = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: basicAuthHeader(creds.keyId, creds.keySecret),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    const data = (await rzpRes.json()) as { id?: string; error?: { description?: string } };
    if (!rzpRes.ok || !data.id) {
      return jsonResponse(
        {
          refunded: false,
          status: 'failed',
          error: data?.error?.description || 'Razorpay refund request failed.',
        },
        502
      );
    }

    return jsonResponse({ refunded: true, status: 'processed', refundId: data.id }, 200);
  } catch {
    return jsonResponse(
      {
        refunded: false,
        status: 'failed',
        error: 'Unable to reach Razorpay refund API.',
      },
      500
    );
  }
};

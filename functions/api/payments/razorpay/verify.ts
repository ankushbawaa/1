import {
  checkRateLimit,
  constantTimeEqualHex,
  getClientKey,
  getRazorpayCreds,
  hmacSha256Hex,
  jsonResponse,
  readJsonLimited,
  type CloudflarePagesFunction,
} from './_shared';

const ORDER_ID_RE = /^order_[a-zA-Z0-9]+$/;
const PAYMENT_ID_RE = /^pay_[a-zA-Z0-9]+$/;
const SIG_RE = /^[a-fA-F0-9]{64}$/;

/**
 * POST /api/payments/razorpay/verify
 * Verifies Razorpay Checkout HMAC-SHA256 payment signature using Web Crypto API.
 */
export const onRequestPost: CloudflarePagesFunction = async ({ request, env }) => {
  if (!checkRateLimit('rzp_verify', getClientKey(request), 40)) {
    return jsonResponse({ verified: false, error: 'Too many verification attempts.' }, 429);
  }

  const creds = getRazorpayCreds(env);
  if (!creds) {
    return jsonResponse(
      { verified: false, error: 'Razorpay is not configured on this server.' },
      503
    );
  }

  const bodyResult = await readJsonLimited<{
    razorpay_order_id?: unknown;
    razorpay_payment_id?: unknown;
    razorpay_signature?: unknown;
  }>(request, 16 * 1024);
  if (!bodyResult.ok) {
    return jsonResponse({ verified: false, error: bodyResult.error }, bodyResult.status);
  }

  const orderId =
    typeof bodyResult.data.razorpay_order_id === 'string'
      ? bodyResult.data.razorpay_order_id.trim()
      : '';
  const paymentId =
    typeof bodyResult.data.razorpay_payment_id === 'string'
      ? bodyResult.data.razorpay_payment_id.trim()
      : '';
  const signature =
    typeof bodyResult.data.razorpay_signature === 'string'
      ? bodyResult.data.razorpay_signature.trim()
      : '';

  if (!ORDER_ID_RE.test(orderId) || !PAYMENT_ID_RE.test(paymentId) || !SIG_RE.test(signature)) {
    return jsonResponse(
      { verified: false, error: 'Invalid payment verification payload.' },
      400
    );
  }

  const expectedHex = await hmacSha256Hex(creds.keySecret, `${orderId}|${paymentId}`);
  const valid = constantTimeEqualHex(expectedHex, signature);

  if (!valid) {
    return jsonResponse({ verified: false, error: 'Payment signature mismatch.' }, 400);
  }

  return jsonResponse({ verified: true, orderId, paymentId }, 200);
};

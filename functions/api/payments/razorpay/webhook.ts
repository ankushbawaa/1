import {
  constantTimeEqualHex,
  hmacSha256Hex,
  isDuplicateWebhookEvent,
  jsonResponse,
  readRawBytesLimited,
  sha256Hex,
  type CloudflarePagesFunction,
} from './_shared';

const MAX_WEBHOOK_BYTES = 256 * 1024;
const SIG_RE = /^[a-fA-F0-9]{64}$/;

/**
 * POST /api/payments/razorpay/webhook
 * (Also re-exported at POST /api/webhooks/razorpay for full backward compatibility.)
 *
 * Verifies the raw request body using Web Crypto HMAC-SHA256 against
 * RAZORPAY_WEBHOOK_SECRET and protects against duplicate webhook deliveries.
 */
export const onRequestPost: CloudflarePagesFunction = async ({ request, env }) => {
  const webhookSecret = String(env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  if (!webhookSecret) {
    return jsonResponse(
      { received: false, error: 'Webhook secret not configured.' },
      503
    );
  }

  const signature = String(request.headers.get('x-razorpay-signature') || '').trim();
  if (!SIG_RE.test(signature)) {
    return jsonResponse(
      { received: false, error: 'Missing or invalid signature.' },
      400
    );
  }

  const rawResult = await readRawBytesLimited(request, MAX_WEBHOOK_BYTES);
  if (!rawResult.ok) {
    return jsonResponse({ received: false, error: rawResult.error }, rawResult.status);
  }

  const expectedHex = await hmacSha256Hex(webhookSecret, rawResult.bytes);
  if (!constantTimeEqualHex(expectedHex, signature)) {
    return jsonResponse(
      { received: false, error: 'Signature verification failed.' },
      400
    );
  }

  // Deterministic event key for duplicate webhook protection
  const headerEventId = String(request.headers.get('x-razorpay-event-id') || '').trim();
  const eventId = headerEventId || (await sha256Hex(rawResult.bytes));

  const duplicate = await isDuplicateWebhookEvent(eventId, env);
  if (duplicate) {
    return jsonResponse({ received: true, duplicate: true, eventId }, 200);
  }

  try {
    const payload = JSON.parse(new TextDecoder().decode(rawResult.bytes)) as {
      event?: unknown;
    };
    const eventName = typeof payload?.event === 'string' ? payload.event : 'unknown';
    console.log('Verified Razorpay webhook event:', eventName, eventId);
    return jsonResponse({ received: true, duplicate: false, event: eventName, eventId }, 200);
  } catch {
    return jsonResponse({ received: false, error: 'Invalid JSON payload.' }, 400);
  }
};

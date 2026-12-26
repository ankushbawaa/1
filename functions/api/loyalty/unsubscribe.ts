import {
  jsonResp,
  markEmailUnsubscribed,
  normalizeEmail,
  readJsonBody,
  verifyUnsubscribeToken,
  type LoyaltyPagesContext,
} from './_loyaltyShared.ts';

/**
 * GET / POST /api/loyalty/unsubscribe
 * Verifies the HMAC-SHA256 unsubscribe token and records promotional email opt-out.
 * Supports RFC 8058 One-Click List-Unsubscribe POST headers as well as web UI opt-out.
 */
export async function onRequestPost(context: LoyaltyPagesContext): Promise<Response> {
  const url = new URL(context.request.url);
  let email = normalizeEmail(url.searchParams.get('email') || '');
  let token = String(url.searchParams.get('token') || '').trim();

  if (!email || !token) {
    const parsed = await readJsonBody<{ email?: string; token?: string }>(context.request, 8 * 1024);
    if (parsed.ok) {
      email = normalizeEmail(parsed.data.email || email);
      token = String(parsed.data.token || token).trim();
    }
  }

  if (!email || !token) {
    return jsonResp({ unsubscribed: false, error: 'Missing email or unsubscribe token.' }, 400);
  }

  const valid = await verifyUnsubscribeToken(email, token, context.env);
  if (!valid) {
    return jsonResp({ unsubscribed: false, error: 'Invalid or expired unsubscribe link.' }, 403);
  }

  await markEmailUnsubscribed(email, context.env);
  return jsonResp({
    unsubscribed: true,
    email,
    message: 'You have been unsubscribed from Bawa & Co. promotional emails.',
  });
}

export async function onRequestGet(context: LoyaltyPagesContext): Promise<Response> {
  const url = new URL(context.request.url);
  const email = normalizeEmail(url.searchParams.get('email') || '');
  const token = String(url.searchParams.get('token') || '').trim();

  if (!email || !token) {
    return jsonResp({ valid: false, error: 'Missing unsubscribe parameters.' }, 400);
  }

  const valid = await verifyUnsubscribeToken(email, token, context.env);
  return jsonResp({ valid, email: valid ? email : '' }, valid ? 200 : 403);
}

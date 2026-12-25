import {
  getRazorpayCreds,
  jsonResponse,
  type CloudflarePagesFunction,
} from './_shared';

/**
 * GET /api/payments/razorpay/config
 * Returns strictly the public Razorpay Key ID (never exposes secrets).
 */
export const onRequestGet: CloudflarePagesFunction = async ({ env }) => {
  const creds = getRazorpayCreds(env);
  if (!creds) {
    return jsonResponse({ configured: false, keyId: null }, 200);
  }
  return jsonResponse({ configured: true, keyId: creds.keyId }, 200);
};

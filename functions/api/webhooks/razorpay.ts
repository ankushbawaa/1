/**
 * POST /api/webhooks/razorpay
 * Re-exports the canonical Razorpay webhook handler so both
 * /api/webhooks/razorpay (existing Express route) and
 * /api/payments/razorpay/webhook work identically on Cloudflare Pages.
 */
export { onRequestPost } from '../payments/razorpay/webhook';

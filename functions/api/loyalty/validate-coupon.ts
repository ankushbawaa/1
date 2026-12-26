import {
  jsonResp,
  readJsonBody,
  validateAndCalculateCoupon,
  type CouponCartItem,
  type LoyaltyCouponPayload,
  type LoyaltyPagesContext,
} from './_loyaltyShared.ts';

/**
 * POST /api/loyalty/validate-coupon
 * Authoritative server-side coupon validation (expiry, one-time-use, customer
 * identity binding, minimum subtotal, and birthday single-product-only rule).
 */
export async function onRequestPost(context: LoyaltyPagesContext): Promise<Response> {
  const parsed = await readJsonBody<{
    coupon?: LoyaltyCouponPayload;
    items?: CouponCartItem[];
    subtotal?: number;
    customerUid?: string;
    customerEmail?: string;
    customerPhone?: string;
    alreadyAppliedCode?: string;
    allowStacking?: boolean;
  }>(context.request, 64 * 1024);

  if (!parsed.ok) {
    return jsonResp({ valid: false, reason: parsed.error }, parsed.status);
  }

  const { coupon, items, subtotal, customerUid, customerEmail, customerPhone, alreadyAppliedCode, allowStacking } =
    parsed.data;

  if (!coupon || typeof coupon !== 'object' || !coupon.code) {
    return jsonResp({ valid: false, reason: 'Coupon payload is required.' }, 400);
  }

  const safeItems = Array.isArray(items)
    ? items.slice(0, 20).map((it) => ({
        productId: String(it?.productId || ''),
        productName: String(it?.productName || '').slice(0, 100),
        unitPrice: Number(it?.unitPrice || 0),
        quantity: Math.max(1, Math.min(20, Math.floor(Number(it?.quantity || 1)))),
      }))
    : [];

  const computedSubtotal = safeItems.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);
  const safeSubtotal = Number.isFinite(Number(subtotal)) && Number(subtotal) > 0
    ? Math.min(Number(subtotal), computedSubtotal > 0 ? computedSubtotal : Number(subtotal))
    : computedSubtotal;

  const result = validateAndCalculateCoupon({
    coupon,
    items: safeItems,
    subtotal: safeSubtotal,
    customerUid: String(customerUid || ''),
    customerEmail: String(customerEmail || ''),
    customerPhone: String(customerPhone || ''),
    alreadyAppliedCode: String(alreadyAppliedCode || ''),
    allowStacking: Boolean(allowStacking),
  });

  return jsonResp(result as unknown as Record<string, unknown>, result.valid ? 200 : 400);
}

/**
 * Pure Web-Standard server-side order validator for Bawa & Co. Razorpay checkout.
 * Works identically inside Cloudflare Pages Functions and Express (Node 18+).
 *
 * Authoritatively validates:
 * - Product existence (live Firestore REST API with starter catalog fallback on 404)
 * - Variant ID validity & availability when a product defines explicit variants
 * - Stock availability (rejects sold-out or over-quantity requests with 409)
 * - Authoritative unit prices (never trusts client-supplied unitPrice)
 * - Shipping fee (>= ₹1,000 free, else ₹100) & gift pack fee (₹100)
 * - Coupon validity against live Firestore REST coupon doc when coupon code is provided
 */

const DEFAULT_FIRESTORE_PROJECT_ID = 'gen-lang-client-0738390567';
const DEFAULT_FIRESTORE_DATABASE_ID = 'ai-studio-7b9c9f1c-70d4-432e-b413-4f9a179962de';

const FREE_SHIPPING_THRESHOLD = 1000;
const STANDARD_SHIPPING_FEE = 100;
const GIFT_PACK_FEE = 100;
const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const COUPON_RE = /^[A-Z0-9-]{2,32}$/;

/** Minimal read-only mirror of bundled starter products used ONLY when Firestore returns 404. */
const STARTER_CATALOG_FALLBACK: Record<
  string,
  { name: string; price: number; stockQty: number }
> = {
  'maharani-kundan': { name: 'Maharani Polki Kundan Jhumka', price: 3450, stockQty: 8 },
  'devika-temple-gold': { name: 'Devika Lotus Temple Jhumka', price: 2650, stockQty: 12 },
  'aurelle-pearl-chandbali': { name: 'Aurelle Pearl Chandbali Jhumka', price: 2890, stockQty: 6 },
  'jaipur-rose-meenakari': { name: 'Jaipur Rose Meenakari Jhumka', price: 2250, stockQty: 3 },
  'kolhapur-oxidized-silver': { name: 'Kolhapur Heritage Silver Jhumka', price: 1650, stockQty: 14 },
  'nizam-emerald-drop': { name: 'Nizam Emerald Drop Jhumka', price: 3850, stockQty: 5 },
};

type FirestoreValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
};

interface ParsedVariant {
  id: string;
  sku?: string;
  price?: number;
  stockQty: number;
  available: boolean;
}

interface ParsedProduct {
  id: string;
  name: string;
  price: number;
  stockQty?: number;
  variants: ParsedVariant[];
}

export interface IncomingOrderItem {
  productId?: unknown;
  productName?: unknown;
  variantId?: unknown;
  quantity?: unknown;
  unitPrice?: unknown;
}

export interface ValidatedOrderResult {
  ok: true;
  authoritativeAmountInr: number;
  subtotalInr: number;
  shippingFeeInr: number;
  giftPackFeeInr: number;
  discountAmountInr: number;
  validatedItems: {
    productId: string;
    productName: string;
    variantId?: string;
    variantSku?: string;
    quantity: number;
    unitPrice: number;
  }[];
}

export interface ValidationErrorResult {
  ok: false;
  status: 400 | 409 | 502;
  error: string;
}

function readNum(v: FirestoreValue | undefined): number | undefined {
  if (!v) return undefined;
  if (typeof v.doubleValue === 'number' && Number.isFinite(v.doubleValue)) return v.doubleValue;
  if (typeof v.integerValue === 'string') {
    const n = Number(v.integerValue);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function readStr(v: FirestoreValue | undefined): string | undefined {
  return typeof v?.stringValue === 'string' ? v.stringValue : undefined;
}

function readBool(v: FirestoreValue | undefined): boolean | undefined {
  return typeof v?.booleanValue === 'boolean' ? v.booleanValue : undefined;
}

async function fetchProductFromFirestore(
  productId: string,
  projectId: string,
  databaseId: string
): Promise<{ status: 'found'; product: ParsedProduct } | { status: 'missing' } | { status: 'error' }> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(databaseId)}/documents/products/${encodeURIComponent(productId)}`;

  try {
    const resp = await fetch(url, { method: 'GET' });
    if (resp.status === 404) return { status: 'missing' };
    if (!resp.ok) return { status: 'error' };
    const doc = (await resp.json()) as { fields?: Record<string, FirestoreValue> };
    const fields = doc.fields;
    if (!fields) return { status: 'missing' };

    const price = readNum(fields.price);
    if (price === undefined || price <= 0) return { status: 'missing' };

    const name = readStr(fields.name) || productId;
    const stockQty = readNum(fields.stockQty);

    const variantsRaw = fields.variants?.arrayValue?.values || [];
    const variants: ParsedVariant[] = [];
    for (const item of variantsRaw) {
      const vf = item.mapValue?.fields;
      if (!vf) continue;
      const vid = readStr(vf.id);
      if (!vid) continue;
      variants.push({
        id: vid,
        sku: readStr(vf.sku),
        price: readNum(vf.price),
        stockQty: Math.max(0, Math.floor(readNum(vf.stockQty) ?? 0)),
        available: readBool(vf.available) !== false,
      });
    }

    return {
      status: 'found',
      product: { id: productId, name, price, stockQty, variants },
    };
  } catch {
    return { status: 'error' };
  }
}

async function fetchAndValidateCouponDiscount(params: {
  code: string;
  items: { productId: string; unitPrice: number; quantity: number }[];
  subtotal: number;
  customerUid?: string;
  customerEmail?: string;
  customerPhone?: string;
  projectId: string;
  databaseId: string;
}): Promise<{ ok: true; discountAmount: number } | { ok: false; error: string }> {
  const cleanCode = params.code.trim().toUpperCase();
  if (!COUPON_RE.test(cleanCode)) {
    return { ok: false, error: 'Invalid coupon code format.' };
  }
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    params.projectId
  )}/databases/${encodeURIComponent(params.databaseId)}/documents/coupons/${encodeURIComponent(cleanCode)}`;

  let fields: Record<string, FirestoreValue> | undefined;
  try {
    const resp = await fetch(url, { method: 'GET' });
    if (resp.status === 404) {
      return { ok: false, error: `Coupon "${cleanCode}" was not found.` };
    }
    if (!resp.ok) {
      return { ok: false, error: 'Could not verify coupon right now. Please try again.' };
    }
    const doc = (await resp.json()) as { fields?: Record<string, FirestoreValue> };
    fields = doc.fields;
  } catch {
    return { ok: false, error: 'Could not reach coupon verification service.' };
  }

  if (!fields) {
    return { ok: false, error: `Coupon "${cleanCode}" is unavailable.` };
  }

  const active = readBool(fields.active);
  const status = readStr(fields.status) || 'active';
  if (active === false || status === 'redeemed' || status === 'expired' || status === 'disabled') {
    return { ok: false, error: `Coupon "${cleanCode}" is no longer active.` };
  }

  const expiresAtIso = readStr(fields.expiresAtIso);
  if (expiresAtIso) {
    const expMs = Date.parse(expiresAtIso);
    if (Number.isFinite(expMs) && Date.now() > expMs) {
      return { ok: false, error: `Coupon "${cleanCode}" has expired.` };
    }
  }

  const redeemedAtIso = readStr(fields.redeemedAtIso);
  if (readBool(fields.oneTimeUse) && redeemedAtIso) {
    return { ok: false, error: `Coupon "${cleanCode}" has already been redeemed.` };
  }

  const minSubtotal = readNum(fields.minSubtotal) ?? 0;
  if (params.subtotal < minSubtotal) {
    return {
      ok: false,
      error: `Coupon "${cleanCode}" requires a minimum order of ₹${Math.round(minSubtotal)}.`,
    };
  }

  const lockedEmail = (readStr(fields.customerEmail) || '').trim().toLowerCase();
  const buyerEmail = (params.customerEmail || '').trim().toLowerCase();
  const lockedPhone = (readStr(fields.customerPhone) || '').replace(/\D/g, '').slice(-10);
  const buyerPhone = (params.customerPhone || '').replace(/\D/g, '').slice(-10);
  const lockedUid = (readStr(fields.customerId) || '').trim();
  const buyerUid = (params.customerUid || '').trim();

  if (lockedEmail || lockedPhone || lockedUid) {
    const matchesEmail = Boolean(lockedEmail && buyerEmail && lockedEmail === buyerEmail);
    const matchesPhone = Boolean(lockedPhone && buyerPhone && lockedPhone === buyerPhone);
    const matchesUid = Boolean(lockedUid && buyerUid && lockedUid === buyerUid);
    if (!matchesEmail && !matchesPhone && !matchesUid) {
      return {
        ok: false,
        error: `Coupon "${cleanCode}" is reserved for a different customer account.`,
      };
    }
  }

  const couponType = readStr(fields.type) === 'flat' ? 'flat' : 'percent';
  const couponValue = Math.max(0, readNum(fields.value) ?? 0);
  const singleProductOnly = Boolean(readBool(fields.singleProductOnly));

  let discountBase = params.subtotal;
  if (singleProductOnly && params.items.length > 0) {
    discountBase = Math.max(...params.items.map((it) => it.unitPrice));
  }

  const rawDiscount =
    couponType === 'percent'
      ? Math.round((discountBase * Math.min(100, couponValue)) / 100)
      : Math.round(couponValue);
  const discountAmount = Math.max(0, Math.min(params.subtotal, rawDiscount));
  return { ok: true, discountAmount };
}

export async function validateOrderForRazorpay(params: {
  items: unknown;
  giftPack?: unknown;
  couponCode?: unknown;
  clientAmountInr?: unknown;
  customerUid?: string;
  customerEmail?: string;
  customerPhone?: string;
  firestoreProjectId?: string;
  firestoreDatabaseId?: string;
}): Promise<ValidatedOrderResult | ValidationErrorResult> {
  const projectId = params.firestoreProjectId || DEFAULT_FIRESTORE_PROJECT_ID;
  const databaseId = params.firestoreDatabaseId || DEFAULT_FIRESTORE_DATABASE_ID;

  if (!Array.isArray(params.items) || params.items.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Order items are required to verify price and stock before payment.',
    };
  }
  if (params.items.length > 10) {
    return { ok: false, status: 400, error: 'Too many line items in a single order (max 10).' };
  }

  const validatedItems: ValidatedOrderResult['validatedItems'] = [];
  const productCache = new Map<string, ParsedProduct>();
  let subtotalInr = 0;

  for (const raw of params.items as IncomingOrderItem[]) {
    const productId = typeof raw?.productId === 'string' ? raw.productId.trim() : '';
    const variantId =
      typeof raw?.variantId === 'string' && raw.variantId.trim()
        ? raw.variantId.trim()
        : undefined;
    const quantity = Number(raw?.quantity);

    if (!ID_RE.test(productId)) {
      return { ok: false, status: 400, error: 'Invalid product identifier in order.' };
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      return { ok: false, status: 400, error: 'Item quantity must be between 1 and 20.' };
    }

    let product = productCache.get(productId);
    if (!product) {
      const lookup = await fetchProductFromFirestore(productId, projectId, databaseId);
      if (lookup.status === 'found') {
        product = lookup.product;
      } else if (lookup.status === 'missing') {
        const starter = STARTER_CATALOG_FALLBACK[productId];
        if (!starter) {
          return {
            ok: false,
            status: 400,
            error: `Product "${productId}" could not be found in the store catalog.`,
          };
        }
        product = {
          id: productId,
          name: starter.name,
          price: starter.price,
          stockQty: starter.stockQty,
          variants: [],
        };
      } else {
        return {
          ok: false,
          status: 502,
          error: 'Could not verify product prices and stock. Please try again.',
        };
      }
      productCache.set(productId, product);
    }

    let authoritativeUnitPrice = product.price;
    let resolvedVariantSku: string | undefined;

    if (product.variants.length > 0) {
      if (!variantId) {
        return {
          ok: false,
          status: 400,
          error: `Please select an option for "${product.name}" before checkout.`,
        };
      }
      const matched = product.variants.find((v) => v.id === variantId);
      if (!matched) {
        return {
          ok: false,
          status: 400,
          error: `The selected option for "${product.name}" is no longer valid.`,
        };
      }
      if (!matched.available || matched.stockQty <= 0) {
        return {
          ok: false,
          status: 409,
          error: `The selected option for "${product.name}" is currently sold out.`,
        };
      }
      if (quantity > matched.stockQty) {
        return {
          ok: false,
          status: 409,
          error: `Only ${matched.stockQty} left for the selected option of "${product.name}".`,
        };
      }
      if (typeof matched.price === 'number' && matched.price > 0) {
        authoritativeUnitPrice = matched.price;
      }
      resolvedVariantSku = matched.sku;
    } else if (typeof product.stockQty === 'number') {
      if (product.stockQty <= 0) {
        return {
          ok: false,
          status: 409,
          error: `"${product.name}" is currently sold out.`,
        };
      }
      if (quantity > product.stockQty) {
        return {
          ok: false,
          status: 409,
          error: `Only ${product.stockQty} left for "${product.name}".`,
        };
      }
    }

    subtotalInr += authoritativeUnitPrice * quantity;
    validatedItems.push({
      productId,
      productName: product.name,
      ...(variantId ? { variantId } : {}),
      ...(resolvedVariantSku ? { variantSku: resolvedVariantSku } : {}),
      quantity,
      unitPrice: authoritativeUnitPrice,
    });
  }

  const shippingFeeInr = subtotalInr >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  const giftPackFeeInr = params.giftPack === true ? GIFT_PACK_FEE : 0;

  let discountAmountInr = 0;
  const couponCode =
    typeof params.couponCode === 'string' ? params.couponCode.trim().toUpperCase() : '';
  if (couponCode) {
    const couponCheck = await fetchAndValidateCouponDiscount({
      code: couponCode,
      items: validatedItems,
      subtotal: subtotalInr,
      customerUid: params.customerUid,
      customerEmail: params.customerEmail,
      customerPhone: params.customerPhone,
      projectId,
      databaseId,
    });
    if (!couponCheck.ok) {
      return { ok: false, status: 400, error: couponCheck.error };
    }
    discountAmountInr = couponCheck.discountAmount;
  }

  const authoritativeAmountInr = Math.max(
    1,
    Math.round(subtotalInr - discountAmountInr + shippingFeeInr + giftPackFeeInr)
  );

  // Guard against stale browser tabs / tampered totals
  const clientAmount = Number(params.clientAmountInr);
  if (Number.isFinite(clientAmount) && Math.abs(clientAmount - authoritativeAmountInr) > 1) {
    return {
      ok: false,
      status: 409,
      error: `Order total changed on the server (updated total: ₹${authoritativeAmountInr}). Please refresh your bag and try again.`,
    };
  }

  return {
    ok: true,
    authoritativeAmountInr,
    subtotalInr,
    shippingFeeInr,
    giftPackFeeInr,
    discountAmountInr,
    validatedItems,
  };
}

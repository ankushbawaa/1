/**
 * Pure Web-Standard Customer Loyalty, Retention & Birthday Rewards Engine
 * Compatible with Cloudflare Pages Functions, Cloudflare Workers, AND Node.js 20+.
 *
 * Security invariants:
 * - Zero Node.js built-ins (no node:crypto, Buffer, process.env).
 * - All HTML interpolations escaped; all URLs validated to https:/http:.
 * - Coupon codes generated with CSPRNG (crypto.getRandomValues).
 * - Unsubscribe tokens signed with HMAC-SHA256 & constant-time verified.
 * - Never sends marketing messages without explicit consent flags.
 * - Never fabricates delivery success without real upstream provider confirmation.
 */

export interface LoyaltyKVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface LoyaltyEnv {
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  WHATSAPP_TEMPLATE_LANG?: string;
  WHATSAPP_VERIFY_TOKEN?: string;
  WHATSAPP_APP_SECRET?: string;
  WHATSAPP_RETENTION_TEMPLATE?: string;
  WHATSAPP_BIRTHDAY_TEMPLATE?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_SENDER_NAME?: string;
  EMAIL_REPLY_TO?: string;
  SMTP_HOST?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  PUBLIC_APP_URL?: string;
  LOYALTY_CRON_SECRET?: string;
  LOYALTY_UNSUBSCRIBE_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  LOYALTY_STATE?: LoyaltyKVNamespace;
}

export interface LoyaltyPagesContext<Env = LoyaltyEnv> {
  request: Request;
  env: Env;
  params: Record<string, string | string[]>;
  next: () => Promise<Response>;
  waitUntil: (promise: Promise<unknown>) => void;
}

export type LoyaltyCampaignType = 'retention_30d' | 'birthday_20' | 'manual';

export interface LoyaltyCouponPayload {
  code: string;
  type: 'percent' | 'flat';
  value: number;
  minSubtotal: number;
  active: boolean;
  status?: 'active' | 'redeemed' | 'expired' | 'paused';
  campaignType?: 'general' | LoyaltyCampaignType;
  customerId?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerName?: string;
  oneTimeUse?: boolean;
  singleProductOnly?: boolean;
  maxProducts?: number;
  stackable?: boolean;
  expiresAtIso?: string;
  redeemedAtIso?: string;
  redeemedOrderNumber?: string;
  description?: string;
}

export interface CouponCartItem {
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
}

export interface CouponValidationResult {
  valid: boolean;
  code: string;
  discountAmount: number;
  discountLabel: string;
  appliedToItemName?: string;
  appliedToItemPrice?: number;
  singleProductOnly: boolean;
  reason: string;
}

export interface LoyaltyCustomerInput {
  customerId: string;
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth?: string; // YYYY-MM-DD
  lastCompletedOrderIso?: string;
  whatsappMarketingConsent: boolean;
  emailMarketingConsent: boolean;
  marketingOptOut?: boolean;
}

export interface LoyaltyCampaignSendOutcome {
  channel: 'whatsapp' | 'email';
  recipient: string;
  status: 'accepted' | 'sent' | 'delivered' | 'read' | 'failed' | 'skipped' | 'not_configured';
  provider: 'meta_whatsapp' | 'resend' | 'smtp' | 'none';
  providerMessageId: string;
  attempts: number;
  detail: string;
  timestampIso: string;
}

const TEXT_ENCODER = new TextEncoder();
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const HEX_64_RE = /^[a-fA-F0-9]{64}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const DOB_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const ADMIN_EMAIL_ALLOWLIST = 'ankushjibawa@gmail.com';
export const DEFAULT_BRAND_URL = 'https://bawaco.in';
export const DEFAULT_SUPPORT_PHONE = '+91 7696667410';
export const DEFAULT_SUPPORT_EMAIL = 'care@bawa.co';

// In-isolate fallback state for unsubscribe suppression & campaign idempotency
const inMemoryUnsubscribed = new Set<string>();
const inMemoryCampaignSent = new Map<string, string>();
const inMemoryWaStatuses = new Map<
  string,
  { messageId: string; status: 'sent' | 'delivered' | 'read' | 'failed'; recipient: string; timestampIso: string; reason?: string }
>();

export function jsonResp(
  data: Record<string, unknown>,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders || {}),
    },
  });
}

export function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeUrl(raw: string | undefined, fallback = DEFAULT_BRAND_URL): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function normalizePhone10(raw: string | undefined): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  return digits.slice(-10);
}

export function normalizeWaPhone(raw: string | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return '';
}

export function normalizeEmail(raw: string | undefined): string {
  const clean = String(raw || '').trim().toLowerCase().slice(0, 120);
  return EMAIL_RE.test(clean) ? clean : '';
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const keyBytes = TEXT_ENCODER.encode(secret);
  const dataBytes = TEXT_ENCODER.encode(payload);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, dataBytes);
  return bytesToHex(new Uint8Array(sig));
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  if (!HEX_64_RE.test(a) || !HEX_64_RE.test(b)) return false;
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  let diff = 0;
  for (let i = 0; i < 64; i += 1) {
    diff |= la.charCodeAt(i) ^ lb.charCodeAt(i);
  }
  return diff === 0;
}

export function constantTimeEqualString(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Generates a unique, unambiguous uppercase coupon code using CSPRNG.
 * Formats:
 * - retention_30d -> BAWA10-XXXXX
 * - birthday_20   -> BIRTHDAY20-XXXXX
 * - manual        -> BAWA-XXXXX
 */
export function generateLoyaltyCouponCode(
  campaignType: LoyaltyCampaignType,
  discountPercent?: number
): string {
  const randomBytes = new Uint8Array(5);
  crypto.getRandomValues(randomBytes);
  let suffix = '';
  for (let i = 0; i < randomBytes.length; i += 1) {
    suffix += CODE_ALPHABET[randomBytes[i] % CODE_ALPHABET.length];
  }
  if (campaignType === 'birthday_20') {
    const pct = discountPercent && discountPercent >= 1 && discountPercent <= 80 ? Math.round(discountPercent) : 20;
    return `BIRTHDAY${pct}-${suffix}`;
  }
  if (campaignType === 'retention_30d') {
    const pct = discountPercent && discountPercent >= 1 && discountPercent <= 80 ? Math.round(discountPercent) : 10;
    return `BAWA${pct}-${suffix}`;
  }
  return `BAWA-${suffix}`;
}

/**
 * Gets current calendar year, month (1-12), and day (1-31) in Asia/Kolkata timezone.
 */
export function getIstDateParts(date = new Date()): { year: number; month: number; day: number; ymd: string } {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const ymd = fmt.format(date); // YYYY-MM-DD
  const [y, m, d] = ymd.split('-').map((n) => Number(n));
  return { year: y, month: m, day: d, ymd };
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Returns true if the customer's date of birth matches today's month/day in IST.
 * Handles Feb 29 birthdays on non-leap years by celebrating on Feb 28.
 */
export function isBirthdayTodayIst(dobYmd: string | undefined, now = new Date()): boolean {
  const clean = String(dobYmd || '').trim();
  const match = DOB_RE.exec(clean);
  if (!match) return false;
  const dobMonth = Number(match[2]);
  const dobDay = Number(match[3]);
  if (dobMonth < 1 || dobMonth > 12 || dobDay < 1 || dobDay > 31) return false;

  const today = getIstDateParts(now);
  if (dobMonth === 2 && dobDay === 29 && !isLeapYear(today.year)) {
    return today.month === 2 && today.day === 28;
  }
  return today.month === dobMonth && today.day === dobDay;
}

/**
 * Returns true when at least `retentionDays` full days have elapsed since the
 * customer's last completed purchase.
 */
export function isEligibleForRetention(
  lastCompletedOrderIso: string | undefined,
  retentionDays = 30,
  nowMs = Date.now()
): boolean {
  if (!lastCompletedOrderIso) return false;
  const lastMs = Date.parse(lastCompletedOrderIso);
  if (!Number.isFinite(lastMs) || lastMs <= 0) return false;
  const thresholdMs = Math.max(1, retentionDays) * 24 * 60 * 60 * 1000;
  return nowMs - lastMs >= thresholdMs;
}

/**
 * Authoritative server-side coupon validation and discount calculator.
 * Enforces:
 * - Active, not paused, not redeemed, not expired
 * - One-time-use protection
 * - Customer identity binding (UID, verified email, or 10-digit phone)
 * - Birthday single-product-only rule (applies strictly to ONE unit of ONE product!)
 * - Minimum subtotal threshold
 * - Exact INR rounding capped at eligible subtotal
 */
export function validateAndCalculateCoupon(params: {
  coupon: LoyaltyCouponPayload | null | undefined;
  items: CouponCartItem[];
  subtotal: number;
  customerUid?: string;
  customerEmail?: string;
  customerPhone?: string;
  nowMs?: number;
  alreadyAppliedCode?: string;
  allowStacking?: boolean;
}): CouponValidationResult {
  const {
    coupon,
    items,
    subtotal,
    customerUid = '',
    customerEmail = '',
    customerPhone = '',
    nowMs = Date.now(),
    alreadyAppliedCode = '',
    allowStacking = false,
  } = params;

  const fail = (reason: string): CouponValidationResult => ({
    valid: false,
    code: coupon?.code || '',
    discountAmount: 0,
    discountLabel: '',
    singleProductOnly: Boolean(coupon?.singleProductOnly),
    reason,
  });

  if (!coupon || !coupon.code) {
    return fail('Promo code not found.');
  }

  // Stacking protection
  if (
    alreadyAppliedCode &&
    alreadyAppliedCode.toUpperCase() !== coupon.code.toUpperCase() &&
    !allowStacking &&
    !coupon.stackable
  ) {
    return fail('Only one coupon code can be applied per order.');
  }

  // Redemption / status checks
  if (coupon.status === 'redeemed' || coupon.redeemedAtIso || coupon.redeemedOrderNumber) {
    return fail('This reward code has already been redeemed.');
  }
  if (coupon.status === 'paused' || !coupon.active) {
    return fail('This promo code is currently inactive.');
  }

  // Expiry check
  if (coupon.status === 'expired') {
    return fail('This reward code has expired.');
  }
  if (coupon.expiresAtIso) {
    const expMs = Date.parse(coupon.expiresAtIso);
    if (Number.isFinite(expMs) && nowMs > expMs) {
      return fail('This reward code has expired.');
    }
  }

  // Customer identity binding check (strictly required when coupon is bound to a customer)
  const boundId = String(coupon.customerId || '').trim();
  const boundEmail = normalizeEmail(coupon.customerEmail);
  const boundPhone = normalizePhone10(coupon.customerPhone);
  const hasBinding = Boolean(boundId || boundEmail || boundPhone);

  if (hasBinding) {
    const callerUid = String(customerUid || '').trim();
    const callerEmail = normalizeEmail(customerEmail);
    const callerPhone = normalizePhone10(customerPhone);

    const uidMatches = Boolean(boundId && callerUid && callerUid !== 'guest' && boundId === callerUid);
    const emailMatches = Boolean(boundEmail && callerEmail && boundEmail === callerEmail);
    const phoneMatches = Boolean(boundPhone && callerPhone && boundPhone === callerPhone);
    const guestIdMatches = Boolean(boundId && boundId.startsWith('guest_') && (emailMatches || phoneMatches));

    if (!uidMatches && !emailMatches && !phoneMatches && !guestIdMatches) {
      return fail('This personalized reward code belongs to a different Bawa & Co. customer account.');
    }
  }

  // Minimum subtotal check
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const minSub = Math.max(0, Number(coupon.minSubtotal) || 0);
  if (safeSubtotal < minSub) {
    return fail(`Minimum order of ₹${Math.round(minSub).toLocaleString('en-IN')} required.`);
  }

  const singleProductOnly = Boolean(
    coupon.singleProductOnly || coupon.campaignType === 'birthday_20'
  );

  let discountAmount = 0;
  let appliedToItemName: string | undefined;
  let appliedToItemPrice: number | undefined;
  let discountLabel = '';

  if (singleProductOnly) {
    // Expand to unit prices and apply discount strictly to ONE single product unit (highest unit price)
    const validItems = (items || []).filter(
      (it) => Number.isFinite(Number(it.unitPrice)) && Number(it.unitPrice) > 0 && Number(it.quantity) >= 1
    );
    if (validItems.length === 0) {
      return fail('Add at least one jhumka pair to apply your birthday reward.');
    }
    const target = [...validItems].sort((a, b) => Number(b.unitPrice) - Number(a.unitPrice))[0];
    const unitPrice = Math.max(0, Number(target.unitPrice));
    appliedToItemName = String(target.productName || 'Selected piece').slice(0, 100);
    appliedToItemPrice = unitPrice;

    if (coupon.type === 'percent') {
      const pct = Math.min(80, Math.max(0, Number(coupon.value) || 0));
      discountAmount = Math.min(unitPrice, Math.round((unitPrice * pct) / 100));
      discountLabel = `${pct}% off 1 item (${appliedToItemName})`;
    } else {
      discountAmount = Math.min(unitPrice, Math.round(Math.max(0, Number(coupon.value) || 0)));
      discountLabel = `₹${discountAmount.toLocaleString('en-IN')} off 1 item (${appliedToItemName})`;
    }
  } else if (coupon.type === 'percent') {
    const pct = Math.min(80, Math.max(0, Number(coupon.value) || 0));
    discountAmount = Math.min(safeSubtotal, Math.round((safeSubtotal * pct) / 100));
    discountLabel = `${pct}% off your order`;
  } else {
    discountAmount = Math.min(safeSubtotal, Math.round(Math.max(0, Number(coupon.value) || 0)));
    discountLabel = `₹${discountAmount.toLocaleString('en-IN')} off your order`;
  }

  if (discountAmount <= 0) {
    return fail('Coupon does not yield a discount on the current bag.');
  }

  return {
    valid: true,
    code: coupon.code.toUpperCase(),
    discountAmount,
    discountLabel,
    appliedToItemName,
    appliedToItemPrice,
    singleProductOnly,
    reason: singleProductOnly
      ? `Applied ${coupon.code}: ${discountLabel} (valid on 1 product only).`
      : `Applied ${coupon.code}: ${discountLabel}.`,
  };
}

/**
 * Generates an HMAC-SHA256 signed unsubscribe token for promotional emails.
 */
function getUnsubscribeSecret(env: LoyaltyEnv): string | null {
  const s = String(env.LOYALTY_UNSUBSCRIBE_SECRET || env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  return s.length >= 16 ? s : null;
}

export async function createUnsubscribeToken(email: string, env: LoyaltyEnv): Promise<string> {
  const cleanEmail = normalizeEmail(email);
  const secret = getUnsubscribeSecret(env);
  if (!cleanEmail || !secret) return '';
  return hmacSha256Hex(secret, `unsub:bawa:${cleanEmail}`);
}

export async function verifyUnsubscribeToken(
  email: string,
  token: string,
  env: LoyaltyEnv
): Promise<boolean> {
  const cleanEmail = normalizeEmail(email);
  const secret = getUnsubscribeSecret(env);
  if (!cleanEmail || !secret || !HEX_64_RE.test(token)) return false;
  const expected = await hmacSha256Hex(secret, `unsub:bawa:${cleanEmail}`);
  return constantTimeEqualHex(expected, token);
}

export async function markEmailUnsubscribed(email: string, env: LoyaltyEnv): Promise<void> {
  const clean = normalizeEmail(email);
  if (!clean) return;
  inMemoryUnsubscribed.add(clean);
  if (env.LOYALTY_STATE) {
    await env.LOYALTY_STATE.put(`unsub:${clean}`, new Date().toISOString()).catch(() => undefined);
  }
}

export async function isEmailUnsubscribed(email: string, env: LoyaltyEnv): Promise<boolean> {
  const clean = normalizeEmail(email);
  if (!clean) return false;
  if (inMemoryUnsubscribed.has(clean)) return true;
  if (env.LOYALTY_STATE) {
    const val = await env.LOYALTY_STATE.get(`unsub:${clean}`).catch(() => null);
    if (val) {
      inMemoryUnsubscribed.add(clean);
      return true;
    }
  }
  return false;
}

export async function hasCampaignBeenSent(campaignKey: string, env: LoyaltyEnv): Promise<boolean> {
  if (!campaignKey) return false;
  if (inMemoryCampaignSent.has(campaignKey)) return true;
  if (env.LOYALTY_STATE) {
    const val = await env.LOYALTY_STATE.get(`sent:${campaignKey}`).catch(() => null);
    if (val) {
      inMemoryCampaignSent.set(campaignKey, val);
      return true;
    }
  }
  return false;
}

export async function markCampaignSent(
  campaignKey: string,
  providerMessageId: string,
  env: LoyaltyEnv
): Promise<void> {
  if (!campaignKey) return;
  const marker = providerMessageId || new Date().toISOString();
  if (inMemoryCampaignSent.size >= 5000) {
    const oldest = inMemoryCampaignSent.keys().next().value;
    if (oldest) inMemoryCampaignSent.delete(oldest);
  }
  inMemoryCampaignSent.set(campaignKey, marker);
  if (env.LOYALTY_STATE) {
    await env.LOYALTY_STATE.put(`sent:${campaignKey}`, marker, {
      expirationTtl: 180 * 24 * 60 * 60, // 180 days
    }).catch(() => undefined);
  }
}

export function recordWhatsAppStatusUpdate(upd: {
  messageId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  recipient: string;
  timestampIso: string;
  reason?: string;
}): void {
  if (!upd.messageId) return;
  if (inMemoryWaStatuses.size >= 1000) {
    const oldest = inMemoryWaStatuses.keys().next().value;
    if (oldest) inMemoryWaStatuses.delete(oldest);
  }
  inMemoryWaStatuses.set(upd.messageId, upd);
}

export function getRecentWhatsAppStatuses() {
  return Array.from(inMemoryWaStatuses.values()).slice(-100);
}

/**
 * Exact Bawa & Co. WhatsApp message copy builders (used for preview & logging).
 */
export function buildRetentionWhatsAppMessage(params: {
  customerName: string;
  couponCode: string;
  discountPercent?: number;
  siteUrl?: string;
}): string {
  const name = params.customerName || 'Valued Patron';
  const pct = params.discountPercent ?? 10;
  const url = sanitizeUrl(params.siteUrl, DEFAULT_BRAND_URL);
  return [
    `Hello ${name} ❤️`,
    '',
    'We truly appreciate having you as a part of the Bawa & Co. family.',
    '',
    "It's been a little while since your last purchase, and we just wanted to remind you that you're always special to us.",
    '',
    `As a token of appreciation, we'd love to offer you an exclusive ${pct}% discount on your next purchase.`,
    '',
    `Your personal reward code: ${params.couponCode}`,
    '',
    'We hope to see you again soon.',
    '',
    'With love,',
    'Team Bawa & Co.',
    '',
    `Explore Our Collection: ${url}`,
  ].join('\n');
}

export function buildBirthdayWhatsAppMessage(params: {
  customerName: string;
  couponCode: string;
  discountPercent?: number;
  expiryDays?: number;
  siteUrl?: string;
}): string {
  const name = params.customerName || 'Valued Patron';
  const pct = params.discountPercent ?? 20;
  const days = params.expiryDays ?? 7;
  const url = sanitizeUrl(params.siteUrl, DEFAULT_BRAND_URL);
  return [
    `Happy Birthday, ${name}! 🎂❤️`,
    '',
    'Today is all about celebrating you!',
    '',
    "At Bawa & Co., we're grateful to have you as a part of our family.",
    '',
    'To make your special day even more beautiful, here\'s an exclusive birthday gift from us:',
    '',
    `Enjoy ${pct}% OFF on any ONE product from our collection.`,
    '',
    `Your Birthday Reward Code: ${params.couponCode}`,
    '',
    `Valid for ${days} days — use your special code at checkout and treat yourself to something beautiful.`,
    '',
    'With love and warm wishes,',
    'Team Bawa & Co.',
    '',
    `Explore Our Collection: ${url}`,
  ].join('\n');
}

/**
 * Luxury Branded HTML & Plain-Text Email Templates for Retention & Birthday Campaigns.
 */
export function renderLoyaltyEmail(params: {
  campaignType: LoyaltyCampaignType;
  customerName: string;
  couponCode: string;
  discountPercent: number;
  expiryDateLabel: string;
  singleProductOnly?: boolean;
  siteUrl?: string;
  supportEmail?: string;
  supportPhone?: string;
  unsubscribeUrl?: string;
}): { subject: string; html: string; text: string } {
  const isBirthday = params.campaignType === 'birthday_20';
  const name = String(params.customerName || 'Valued Patron').trim().slice(0, 80);
  const code = String(params.couponCode || '').trim().toUpperCase();
  const pct = Math.round(params.discountPercent || (isBirthday ? 20 : 10));
  const siteUrl = sanitizeUrl(params.siteUrl, DEFAULT_BRAND_URL).replace(/\/$/, '');
  const logoUrl = `${siteUrl}/apple-touch-icon.png`;
  const supportEmail = String(params.supportEmail || DEFAULT_SUPPORT_EMAIL).trim();
  const supportPhone = String(params.supportPhone || DEFAULT_SUPPORT_PHONE).trim();
  const unsubUrl = params.unsubscribeUrl ? sanitizeUrl(params.unsubscribeUrl, '') : '';

  const subject = isBirthday
    ? 'A Little Birthday Surprise from Bawa & Co. ❤️'
    : `We Miss You, ${name} — An Exclusive ${pct}% Gift from Bawa & Co.`;

  const kicker = isBirthday ? 'Birthday Celebration' : 'A Note from Maison Aurelle';
  const heading = isBirthday ? `Happy Birthday, ${name}!` : `We Miss You at Bawa & Co.`;
  const ctaLabel = isBirthday ? 'Redeem Your Birthday Gift' : 'Explore Our Collection';

  const bodyParagraphs = isBirthday
    ? [
        `Happy Birthday, ${name}! Today is all about celebrating you.`,
        `At Bawa & Co., we're truly grateful to have you as a cherished part of our family.`,
        `To make your special day even more beautiful, here is an exclusive birthday gift from us: enjoy ${pct}% OFF on any ONE product from our handcrafted collection.`,
        `Simply apply your personal code at checkout before ${params.expiryDateLabel} and treat yourself to something timeless.`,
        `With love and warm wishes,\nTeam Bawa & Co.\nElegance in Every Detail.`,
      ]
    : [
        `Hello ${name},`,
        `We truly appreciate having you as a part of the Bawa & Co. family.`,
        `It's been a little while since your last purchase, and we just wanted to remind you that you're always special to us.`,
        `As a token of appreciation, we'd love to offer you an exclusive ${pct}% discount on your next purchase — valid through ${params.expiryDateLabel}.`,
        `We hope to see you again soon.`,
        `With love,\nTeam Bawa & Co.\nElegance in Every Detail.`,
      ];

  const conditionText = params.singleProductOnly || isBirthday
    ? `Valid on any ONE product · Single use · Expires ${params.expiryDateLabel}`
    : `One-time use per customer · Expires ${params.expiryDateLabel}`;

  const paragraphsHtml = bodyParagraphs
    .map((block) => {
      const inner = block.split('\n').map(escapeHtml).join('<br/>');
      return `<p style="margin:0 0 15px;font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.75;color:#2E2623;">${inner}</p>`;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F8F2E7;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F8F2E7;padding:30px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background-color:#FFFFFF;border:1px solid #CFCBC4;">
          <tr><td style="background-color:#5C1D24;height:5px;font-size:0;">&nbsp;</td></tr>
          <tr>
            <td align="center" style="padding:32px 36px 22px;background-color:#FAF6EE;border-bottom:1px solid #E2D9CB;">
              <img src="${escapeHtml(logoUrl)}" alt="BAWA &amp; CO." width="64" height="64" style="display:block;width:64px;height:64px;border:1px solid #CFCBC4;margin:0 auto 14px;" />
              <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:21px;letter-spacing:0.24em;color:#1D1917;text-transform:uppercase;">BAWA &amp; CO.</p>
              <p style="margin:5px 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:10px;letter-spacing:0.28em;color:#5C1D24;text-transform:uppercase;">MAISON AURELLE</p>
              <p style="margin:6px 0 0;font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:12px;color:#8A6D3B;">Elegance in Every Detail</p>
            </td>
          </tr>
          <tr>
            <td style="padding:38px 40px 30px;background-color:#FFFFFF;">
              <p style="margin:0 0 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:10px;letter-spacing:0.24em;text-transform:uppercase;color:#8A6D3B;text-align:center;">${escapeHtml(kicker)}</p>
              <h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1.2;font-weight:normal;color:#5C1D24;text-align:center;">${escapeHtml(heading)}</h1>
              <div style="width:48px;height:1px;background-color:#8A6D3B;margin:0 auto 26px;"></div>
              ${paragraphsHtml}

              <!-- Personal Reward Code Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:26px 0;background-color:#FAF6EE;border:1px solid #8A6D3B;">
                <tr>
                  <td align="center" style="padding:24px 20px;">
                    <p style="margin:0 0 6px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:10px;letter-spacing:0.2em;text-transform:uppercase;color:#8A6D3B;">${isBirthday ? 'Your Birthday Reward Code' : 'Your Personal Reward Code'}</p>
                    <p style="margin:0 0 10px;font-family:'Courier New',monospace;font-size:24px;letter-spacing:0.18em;font-weight:bold;color:#141311;">${escapeHtml(code)}</p>
                    <p style="margin:0 0 4px;font-family:Georgia,'Times New Roman',serif;font-size:16px;color:#5C1D24;">${pct}% OFF${params.singleProductOnly || isBirthday ? ' on Any One Product' : ' on Your Next Order'}</p>
                    <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:11px;color:#5A554E;">${escapeHtml(conditionText)}</p>
                  </td>
                </tr>
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:26px auto 8px;">
                <tr>
                  <td align="center" style="background-color:#5C1D24;">
                    <a href="${escapeHtml(siteUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:14px 30px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#F8F2E7;text-decoration:none;font-weight:600;">${escapeHtml(ctaLabel)}</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 36px 26px;background-color:#F8F2E7;border-top:1px solid #CFCBC4;text-align:center;">
              <p style="margin:0 0 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:11px;color:#5A554E;">
                Concierge: <a href="mailto:${escapeHtml(supportEmail)}" style="color:#5C1D24;text-decoration:none;">${escapeHtml(supportEmail)}</a> &middot; ${escapeHtml(supportPhone)}
              </p>
              <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:10px;line-height:1.6;color:#7A6B5D;">
                You received this exclusive reward because you opted in to Bawa &amp; Co. loyalty offers.<br/>
                ${
                  unsubUrl
                    ? `<a href="${escapeHtml(unsubUrl)}" style="color:#5C1D24;text-decoration:underline;">Unsubscribe from promotional emails</a> &middot; `
                    : 'Reply with UNSUBSCRIBE to opt out of promotional emails &middot; '
                }
                &copy; ${new Date().getFullYear()} Bawa &amp; Co. &ndash; Maison Aurelle
              </p>
            </td>
          </tr>
          <tr><td style="background-color:#8A6D3B;height:3px;font-size:0;">&nbsp;</td></tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    'BAWA & CO. – MAISON AURELLE',
    'Elegance in Every Detail',
    '----------------------------------------',
    heading,
    '',
    ...bodyParagraphs,
    '',
    `Reward Code: ${code}`,
    `Offer: ${pct}% OFF${params.singleProductOnly || isBirthday ? ' on any ONE product' : ''}`,
    `Terms: ${conditionText}`,
    `Shop Now: ${siteUrl}`,
    '',
    unsubUrl
      ? `Unsubscribe from promotional emails: ${unsubUrl}`
      : `To opt out of promotional emails, email ${supportEmail} with subject UNSUBSCRIBE.`,
  ].join('\n');

  return { subject, html, text };
}

/**
 * Sends a loyalty WhatsApp message using Meta WhatsApp Business Cloud API
 * approved message templates (required for business-initiated messages outside
 * the 24-hour customer care window).
 * Never fakes delivery when credentials are absent.
 */
export async function sendWhatsAppTemplateMessage(params: {
  env: LoyaltyEnv;
  toPhone: string;
  templateName: string;
  customerName: string;
  couponCode: string;
  discountPercent: number;
  expiryDateLabel: string;
  campaignKey: string;
  consentGiven: boolean;
  marketingOptOut?: boolean;
}): Promise<LoyaltyCampaignSendOutcome> {
  const nowIso = new Date().toISOString();
  const waPhone = normalizeWaPhone(params.toPhone);

  if (params.marketingOptOut) {
    return {
      channel: 'whatsapp',
      recipient: waPhone ? `+${waPhone}` : '—',
      status: 'skipped',
      provider: 'none',
      providerMessageId: '',
      attempts: 0,
      detail: 'Customer opted out of promotional messages.',
      timestampIso: nowIso,
    };
  }
  if (!params.consentGiven) {
    return {
      channel: 'whatsapp',
      recipient: waPhone ? `+${waPhone}` : '—',
      status: 'skipped',
      provider: 'none',
      providerMessageId: '',
      attempts: 0,
      detail: 'Customer has not given explicit promotional WhatsApp consent.',
      timestampIso: nowIso,
    };
  }
  if (!waPhone) {
    return {
      channel: 'whatsapp',
      recipient: '—',
      status: 'skipped',
      provider: 'none',
      providerMessageId: '',
      attempts: 0,
      detail: 'Missing or invalid mobile number.',
      timestampIso: nowIso,
    };
  }

  const token = String(params.env.WHATSAPP_TOKEN || '').trim();
  const phoneNumberId = String(params.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const lang = String(params.env.WHATSAPP_TEMPLATE_LANG || 'en_US').trim();

  if (!token || !phoneNumberId) {
    return {
      channel: 'whatsapp',
      recipient: `+${waPhone}`,
      status: 'not_configured',
      provider: 'none',
      providerMessageId: '',
      attempts: 0,
      detail: 'Configure WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID in backend secrets to send live WhatsApp templates.',
      timestampIso: nowIso,
    };
  }

  if (await hasCampaignBeenSent(`${params.campaignKey}:wa`, params.env)) {
    return {
      channel: 'whatsapp',
      recipient: `+${waPhone}`,
      status: 'skipped',
      provider: 'meta_whatsapp',
      providerMessageId: '',
      attempts: 0,
      detail: 'Duplicate prevented: WhatsApp reward already sent for this campaign cycle.',
      timestampIso: nowIso,
    };
  }

  const maxAttempts = 2;
  let lastError = 'Meta WhatsApp Cloud API delivery failed.';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: waPhone,
            type: 'template',
            template: {
              name: params.templateName,
              language: { code: lang },
              components: [
                {
                  type: 'body',
                  parameters: [
                    { type: 'text', text: params.customerName.slice(0, 60) },
                    { type: 'text', text: params.couponCode },
                    { type: 'text', text: `${params.discountPercent}%` },
                    { type: 'text', text: params.expiryDateLabel },
                  ],
                },
              ],
            },
          }),
        }
      );

      const data = (await response.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string; message_status?: string }>;
        error?: { message?: string; code?: number };
      };

      const msgId = String(data?.messages?.[0]?.id || '').trim();
      if (response.ok && msgId) {
        await markCampaignSent(`${params.campaignKey}:wa`, msgId, params.env);
        return {
          channel: 'whatsapp',
          recipient: `+${waPhone}`,
          status: 'accepted',
          provider: 'meta_whatsapp',
          providerMessageId: msgId,
          attempts: attempt,
          detail: 'Accepted by Meta WhatsApp Cloud API (template message).',
          timestampIso: new Date().toISOString(),
        };
      }

      lastError = String(
        data?.error?.message || `WhatsApp API HTTP ${response.status}`
      ).slice(0, 220);

      // Do not retry non-rate-limit 4xx errors
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        break;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message.slice(0, 200) : 'Network failure contacting WhatsApp API.';
    }
  }

  return {
    channel: 'whatsapp',
    recipient: `+${waPhone}`,
    status: 'failed',
    provider: 'meta_whatsapp',
    providerMessageId: '',
    attempts: maxAttempts,
    detail: lastError,
    timestampIso: new Date().toISOString(),
  };
}

/**
 * Sends a loyalty email via Resend REST API (100% Cloudflare Workers compatible).
 * Checks explicit consent & unsubscribe status before sending.
 * Never claims sent without real upstream provider acceptance.
 */
export async function sendLoyaltyEmailMessage(params: {
  env: LoyaltyEnv;
  toEmail: string;
  campaignType: LoyaltyCampaignType;
  customerName: string;
  couponCode: string;
  discountPercent: number;
  expiryDateLabel: string;
  singleProductOnly?: boolean;
  siteUrl?: string;
  campaignKey: string;
  consentGiven: boolean;
  marketingOptOut?: boolean;
}): Promise<LoyaltyCampaignSendOutcome> {
  const nowIso = new Date().toISOString();
  const cleanEmail = normalizeEmail(params.toEmail);

  if (params.marketingOptOut || (cleanEmail && (await isEmailUnsubscribed(cleanEmail, params.env)))) {
    return {
      channel: 'email',
      recipient: cleanEmail || '—',
      status: 'skipped',
      provider: 'none',
      providerMessageId: '',
      attempts: 0,
      detail: 'Customer opted out / unsubscribed from promotional emails.',
      timestampIso: nowIso,
    };
  }
  if (!params.consentGiven) {
    return {
      channel: 'email',
      recipient: cleanEmail || '—',
      status: 'skipped',
      provider: 'none',
      providerMessageId: '',
      attempts: 0,
      detail: 'Customer has not given explicit marketing email consent.',
      timestampIso: nowIso,
    };
  }
  if (!cleanEmail) {
    return {
      channel: 'email',
      recipient: '—',
      status: 'skipped',
      provider: 'none',
      providerMessageId: '',
      attempts: 0,
      detail: 'Missing or invalid email address.',
      timestampIso: nowIso,
    };
  }

  const resendKey = String(params.env.RESEND_API_KEY || '').trim();
  const rawFrom = String(params.env.EMAIL_FROM || '').trim();
  const senderName = String(params.env.EMAIL_SENDER_NAME || 'Bawa & Co.')
    .replace(/[\r\n"<>]+/g, ' ')
    .trim()
    .slice(0, 80);

  if (!resendKey || !rawFrom) {
    return {
      channel: 'email',
      recipient: cleanEmail,
      status: 'not_configured',
      provider: 'none',
      providerMessageId: '',
      attempts: 0,
      detail: 'Configure RESEND_API_KEY and EMAIL_FROM in backend secrets to send live loyalty emails.',
      timestampIso: nowIso,
    };
  }

  if (await hasCampaignBeenSent(`${params.campaignKey}:email`, params.env)) {
    return {
      channel: 'email',
      recipient: cleanEmail,
      status: 'skipped',
      provider: 'resend',
      providerMessageId: '',
      attempts: 0,
      detail: 'Duplicate prevented: email reward already sent for this campaign cycle.',
      timestampIso: nowIso,
    };
  }

  const siteUrl = sanitizeUrl(params.siteUrl || params.env.PUBLIC_APP_URL, DEFAULT_BRAND_URL).replace(/\/$/, '');
  const unsubToken = await createUnsubscribeToken(cleanEmail, params.env);
  const unsubscribeUrl = unsubToken
    ? `${siteUrl}/#unsubscribe?email=${encodeURIComponent(cleanEmail)}&token=${encodeURIComponent(unsubToken)}`
    : '';

  const rendered = renderLoyaltyEmail({
    campaignType: params.campaignType,
    customerName: params.customerName,
    couponCode: params.couponCode,
    discountPercent: params.discountPercent,
    expiryDateLabel: params.expiryDateLabel,
    singleProductOnly: params.singleProductOnly,
    siteUrl,
    supportEmail: params.env.EMAIL_REPLY_TO || rawFrom,
    unsubscribeUrl,
  });

  const angleMatch = rawFrom.match(/<([^>]+)>/);
  const fromEmail = (angleMatch ? angleMatch[1] : rawFrom).trim();
  const formattedFrom = `${senderName} <${fromEmail}>`;

  const maxAttempts = 2;
  let lastError = 'Email delivery failed.';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const payload: Record<string, unknown> = {
        from: formattedFrom,
        to: [cleanEmail],
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        tags: [
          { name: 'campaign', value: params.campaignType },
          { name: 'coupon', value: params.couponCode.replace(/[^a-zA-Z0-9_-]/g, '') },
        ],
      };
      if (params.env.EMAIL_REPLY_TO && EMAIL_RE.test(params.env.EMAIL_REPLY_TO.trim())) {
        payload.reply_to = params.env.EMAIL_REPLY_TO.trim();
      }
      if (unsubscribeUrl) {
        payload.headers = {
          'List-Unsubscribe': `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        };
      }

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `${params.campaignKey}:email`.slice(0, 120),
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (res.ok && data?.id) {
        await markCampaignSent(`${params.campaignKey}:email`, String(data.id), params.env);
        return {
          channel: 'email',
          recipient: cleanEmail,
          status: 'accepted',
          provider: 'resend',
          providerMessageId: String(data.id),
          attempts: attempt,
          detail: 'Accepted by Resend for delivery.',
          timestampIso: new Date().toISOString(),
        };
      }

      lastError = String(data?.message || `Resend HTTP ${res.status}`).slice(0, 220);
      if (res.status >= 400 && res.status < 500 && res.status !== 429) {
        break;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message.slice(0, 200) : 'Email network error.';
    }
  }

  return {
    channel: 'email',
    recipient: cleanEmail,
    status: 'failed',
    provider: 'resend',
    providerMessageId: '',
    attempts: maxAttempts,
    detail: lastError,
    timestampIso: new Date().toISOString(),
  };
}

/**
 * Verifies either:
 * 1) Scheduled Cron secret (`Authorization: Bearer <LOYALTY_CRON_SECRET>`), OR
 * 2) Verified Firebase Admin ID Token (RS256 verified against Google's public JWKS).
 */
export async function verifyAdminOrCronAuth(
  request: Request,
  env: LoyaltyEnv
): Promise<{ authorized: boolean; mode: 'cron' | 'admin' | 'none'; actor: string }> {
  const authHeader = String(request.headers.get('authorization') || '').trim();
  if (!authHeader.startsWith('Bearer ')) {
    return { authorized: false, mode: 'none', actor: '' };
  }
  const token = authHeader.slice(7).trim();
  if (!token) return { authorized: false, mode: 'none', actor: '' };

  // 1. Check Cron secret first
  const cronSecret = String(env.LOYALTY_CRON_SECRET || '').trim();
  if (cronSecret && cronSecret.length >= 16 && constantTimeEqualString(token, cronSecret)) {
    return { authorized: true, mode: 'cron', actor: 'cloudflare_cron' };
  }

  // 2. Verify Firebase Auth ID Token RS256 signature + claims
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return { authorized: false, mode: 'none', actor: '' };
    const headerJson = JSON.parse(atob(parts[0].replace(/-/g, '+').replace(/_/g, '/'))) as {
      alg?: string;
      kid?: string;
    };
    const payloadJson = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) as {
      iss?: string;
      aud?: string;
      exp?: number;
      email?: string;
      email_verified?: boolean;
    };

    if (headerJson.alg !== 'RS256' || !headerJson.kid) {
      return { authorized: false, mode: 'none', actor: '' };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payloadJson.exp || payloadJson.exp < nowSec) {
      return { authorized: false, mode: 'none', actor: '' };
    }
    if (
      !payloadJson.iss?.startsWith('https://securetoken.google.com/') ||
      !payloadJson.email_verified ||
      payloadJson.email !== ADMIN_EMAIL_ALLOWLIST
    ) {
      return { authorized: false, mode: 'none', actor: '' };
    }

    const jwkRes = await fetch(
      'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
    );
    if (!jwkRes.ok) return { authorized: false, mode: 'none', actor: '' };
    const jwkData = (await jwkRes.json()) as { keys?: Array<JsonWebKey & { kid?: string }> };
    const key = jwkData.keys?.find((k) => k.kid === headerJson.kid);
    if (!key) return { authorized: false, mode: 'none', actor: '' };

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      key,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signedData = TEXT_ENCODER.encode(`${parts[0]}.${parts[1]}`);
    const sigStr = atob(parts[2].replace(/-/g, '+').replace(/_/g, '/'));
    const sigBytes = new Uint8Array(sigStr.length);
    for (let i = 0; i < sigStr.length; i += 1) sigBytes[i] = sigStr.charCodeAt(i);

    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sigBytes, signedData);
    if (!ok) return { authorized: false, mode: 'none', actor: '' };

    return { authorized: true, mode: 'admin', actor: String(payloadJson.email) };
  } catch {
    return { authorized: false, mode: 'none', actor: '' };
  }
}

export async function readJsonBody<T = Record<string, unknown>>(
  request: Request,
  maxBytes = 128 * 1024
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const len = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(len) && len > maxBytes) {
    return { ok: false, status: 413, error: 'Payload too large.' };
  }
  try {
    const buf = await request.arrayBuffer();
    if (buf.byteLength > maxBytes) {
      return { ok: false, status: 413, error: 'Payload too large.' };
    }
    const parsed = JSON.parse(new TextDecoder().decode(buf)) as T;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, status: 400, error: 'Invalid JSON request body.' };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
}

export function getLoyaltyProviderReadiness(env: LoyaltyEnv) {
  const resendConfigured = Boolean(String(env.RESEND_API_KEY || '').trim() && String(env.EMAIL_FROM || '').trim());
  const smtpConfigured = Boolean(
    String(env.SMTP_HOST || '').trim() &&
      String(env.SMTP_USER || '').trim() &&
      String(env.SMTP_PASS || '').trim()
  );
  const waToken = Boolean(String(env.WHATSAPP_TOKEN || '').trim());
  const waPhoneId = Boolean(String(env.WHATSAPP_PHONE_NUMBER_ID || '').trim());
  const rawFrom = String(env.EMAIL_FROM || '').trim();
  const angleMatch = rawFrom.match(/<([^>]+)>/);
  const emailFrom = (angleMatch ? angleMatch[1] : rawFrom).trim();

  return {
    whatsappConfigured: waToken && waPhoneId,
    whatsappPhoneIdSet: waPhoneId,
    whatsappWebhookVerifySet: Boolean(String(env.WHATSAPP_VERIFY_TOKEN || '').trim()),
    whatsappAppSecretSet: Boolean(String(env.WHATSAPP_APP_SECRET || '').trim()),
    retentionTemplateName: String(env.WHATSAPP_RETENTION_TEMPLATE || 'bawa_retention_10').trim(),
    birthdayTemplateName: String(env.WHATSAPP_BIRTHDAY_TEMPLATE || 'bawa_birthday_20').trim(),
    resendConfigured,
    smtpConfigured,
    emailProvider: resendConfigured ? 'resend' : smtpConfigured ? 'smtp' : 'none',
    emailFrom,
    cronSecretConfigured: Boolean(String(env.LOYALTY_CRON_SECRET || '').trim().length >= 16),
    unsubscribeSecretConfigured: Boolean(getUnsubscribeSecret(env)),
    recentWhatsAppStatuses: getRecentWhatsAppStatuses(),
  };
}

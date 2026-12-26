import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  DEFAULT_LOYALTY_SETTINGS,
  type CouponCampaignType,
  type CouponRecord,
  type CouponStatus,
  type CustomerProfileRecord,
  type LoyaltyLogRecord,
  type LoyaltyProviderReadiness,
  type LoyaltySettings,
  type OrderItemPayload,
  type OrderRecord,
} from '../types';

export interface UnifiedCustomer {
  customerId: string;
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  dobConsentAcknowledged: boolean;
  whatsappMarketingConsent: boolean;
  emailMarketingConsent: boolean;
  marketingOptOut: boolean;
  consentUpdatedAtIso: string;
  isRegisteredAccount: boolean;
  lastCompletedOrderIso: string;
  totalOrders: number;
  totalSpend: number;
  orders: OrderRecord[];
}

export interface ServerCouponValidationResponse {
  valid: boolean;
  code: string;
  discountAmount: number;
  discountLabel: string;
  appliedToItemName?: string;
  appliedToItemPrice?: number;
  singleProductOnly: boolean;
  reason: string;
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

const DOB_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizePhone10(raw: string | undefined): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(2);
  return digits.slice(-10);
}

export function normalizeEmailLower(raw: string | undefined): string {
  return String(raw || '').trim().toLowerCase();
}

export function generateClientCouponCode(
  campaignType: CouponCampaignType,
  discountPercent?: number
): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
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

export function orderTimestampToIso(order: OrderRecord): string {
  if (order.deliveredAt && typeof order.deliveredAt.toDate === 'function') {
    return order.deliveredAt.toDate().toISOString();
  }
  if (order.createdAt && typeof order.createdAt.toDate === 'function') {
    return order.createdAt.toDate().toISOString();
  }
  if (order.updatedAt && typeof order.updatedAt.toDate === 'function') {
    return order.updatedAt.toDate().toISOString();
  }
  return '';
}

export function isCompletedOrder(order: OrderRecord): boolean {
  return order.status !== 'cancelled' && order.status !== 'returned';
}

export function getDaysSinceIso(iso: string | undefined, nowMs = Date.now()): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return Math.max(0, Math.floor((nowMs - ms) / (24 * 60 * 60 * 1000)));
}

export function getIstTodayYmd(now = new Date()): { year: number; month: number; day: number; ymd: string } {
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [y, m, d] = ymd.split('-').map(Number);
  return { year: y, month: m, day: d, ymd };
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysUntilNextBirthday(dobYmd: string | undefined, now = new Date()): number | null {
  const match = DOB_RE.exec(String(dobYmd || '').trim());
  if (!match) return null;
  const dobMonth = Number(match[2]);
  const dobDay = Number(match[3]);
  if (dobMonth < 1 || dobMonth > 12 || dobDay < 1 || dobDay > 31) return null;

  const today = getIstTodayYmd(now);
  const todayDate = Date.UTC(today.year, today.month - 1, today.day);

  const resolveDay = (yr: number) =>
    dobMonth === 2 && dobDay === 29 && !isLeapYear(yr) ? 28 : dobDay;

  let nextMs = Date.UTC(today.year, dobMonth - 1, resolveDay(today.year));
  if (nextMs < todayDate) {
    nextMs = Date.UTC(today.year + 1, dobMonth - 1, resolveDay(today.year + 1));
  }
  return Math.round((nextMs - todayDate) / (24 * 60 * 60 * 1000));
}

export function isEligibleForRetentionClient(
  lastCompletedOrderIso: string | undefined,
  retentionDays: number,
  nowMs = Date.now()
): boolean {
  const days = getDaysSinceIso(lastCompletedOrderIso, nowMs);
  return days !== null && days >= Math.max(1, retentionDays);
}

export function computeEffectiveCouponStatus(coupon: CouponRecord, nowMs = Date.now()): CouponStatus {
  if (coupon.status === 'redeemed' || coupon.redeemedAtIso || coupon.redeemedOrderNumber) {
    return 'redeemed';
  }
  if (coupon.expiresAtIso) {
    const expMs = Date.parse(coupon.expiresAtIso);
    if (Number.isFinite(expMs) && nowMs > expMs) {
      return 'expired';
    }
  }
  if (coupon.status === 'expired') return 'expired';
  if (!coupon.active || coupon.status === 'paused') return 'paused';
  return 'active';
}

export function formatExpiryIst(iso: string | undefined): string {
  if (!iso) return 'No expiry';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

/**
 * Merges registered Firebase users and historical guest/authenticated orders
 * into one deduplicated customer directory.
 */
export function buildUnifiedCustomers(
  registeredUsers: CustomerProfileRecord[],
  orders: OrderRecord[]
): UnifiedCustomer[] {
  const byKey = new Map<string, UnifiedCustomer>();
  const emailToKey = new Map<string, string>();
  const phoneToKey = new Map<string, string>();
  const uidToKey = new Map<string, string>();

  const registerKeys = (key: string, uid: string, email: string, phone10: string) => {
    if (uid && uid !== 'guest') uidToKey.set(uid, key);
    if (email) emailToKey.set(email, key);
    if (phone10.length === 10) phoneToKey.set(phone10, key);
  };

  for (const prof of registeredUsers) {
    const email = normalizeEmailLower(prof.email);
    const phone10 = normalizePhone10(prof.phone);
    const key = prof.uid;
    byKey.set(key, {
      customerId: prof.uid,
      uid: prof.uid,
      fullName: prof.fullName || email.split('@')[0] || 'Patron',
      email: prof.email || '',
      phone: prof.phone || '',
      dateOfBirth: prof.dateOfBirth || '',
      dobConsentAcknowledged: Boolean(prof.dobConsentAcknowledged),
      whatsappMarketingConsent: Boolean(prof.whatsappMarketingConsent),
      emailMarketingConsent: Boolean(prof.emailMarketingConsent),
      marketingOptOut: Boolean(prof.marketingOptOut),
      consentUpdatedAtIso: prof.consentUpdatedAtIso || '',
      isRegisteredAccount: true,
      lastCompletedOrderIso: prof.lastOrderAtIso || '',
      totalOrders: 0,
      totalSpend: 0,
      orders: [],
    });
    registerKeys(key, prof.uid, email, phone10);
  }

  for (const ord of orders) {
    const uid = ord.customerUid && ord.customerUid !== 'guest' ? ord.customerUid : '';
    const email = normalizeEmailLower(ord.customerEmail);
    const phone10 = normalizePhone10(ord.customerPhone);

    let key =
      (uid && uidToKey.get(uid)) ||
      (email && emailToKey.get(email)) ||
      (phone10.length === 10 && phoneToKey.get(phone10)) ||
      '';

    if (!key) {
      key = uid || `guest_${phone10 || email.replace(/[^a-z0-9]/g, '_') || ord.orderNumber}`;
      byKey.set(key, {
        customerId: key,
        uid,
        fullName: ord.customerName || 'Guest Patron',
        email: ord.customerEmail || '',
        phone: ord.customerPhone || '',
        dateOfBirth: ord.customerDob || '',
        dobConsentAcknowledged: Boolean(ord.dobConsentAcknowledged),
        whatsappMarketingConsent: Boolean(ord.whatsappMarketingConsent),
        emailMarketingConsent: Boolean(ord.emailMarketingConsent),
        marketingOptOut: false,
        consentUpdatedAtIso: orderTimestampToIso(ord),
        isRegisteredAccount: Boolean(uid),
        lastCompletedOrderIso: '',
        totalOrders: 0,
        totalSpend: 0,
        orders: [],
      });
    }

    const record = byKey.get(key)!;
    record.orders.push(ord);

    if (!record.fullName && ord.customerName) record.fullName = ord.customerName;
    if (!record.email && ord.customerEmail) record.email = ord.customerEmail;
    if (!record.phone && ord.customerPhone) record.phone = ord.customerPhone;
    if (!record.dateOfBirth && ord.customerDob) record.dateOfBirth = ord.customerDob;
    if (ord.dobConsentAcknowledged) record.dobConsentAcknowledged = true;

    // For guests without explicit profile preferences, carry forward latest order consent
    if (!record.isRegisteredAccount && !record.marketingOptOut) {
      if (ord.whatsappMarketingConsent) record.whatsappMarketingConsent = true;
      if (ord.emailMarketingConsent) record.emailMarketingConsent = true;
    }

    if (isCompletedOrder(ord)) {
      record.totalOrders += 1;
      record.totalSpend += Number(ord.totalAmount || 0);
      const iso = orderTimestampToIso(ord);
      if (iso && (!record.lastCompletedOrderIso || iso > record.lastCompletedOrderIso)) {
        record.lastCompletedOrderIso = iso;
      }
    }

    registerKeys(key, uid || record.uid, email, phone10);
  }

  const list = Array.from(byKey.values());
  for (const c of list) {
    c.orders.sort((a, b) => orderTimestampToIso(b).localeCompare(orderTimestampToIso(a)));
  }
  return list.sort((a, b) =>
    (b.lastCompletedOrderIso || '').localeCompare(a.lastCompletedOrderIso || '')
  );
}

// ============================================================================
// Firestore Persistence Helpers
// ============================================================================

export async function loadAllRegisteredProfiles(): Promise<CustomerProfileRecord[]> {
  const snap = await getDocs(collection(db, 'registeredUsers'));
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      uid: d.id,
      email: String(data.email || ''),
      fullName: String(data.fullName || ''),
      phone: String(data.phone || ''),
      dateOfBirth: String(data.dateOfBirth || ''),
      dobConsentAcknowledged: Boolean(data.dobConsentAcknowledged),
      welcomeEmailSent: Boolean(data.welcomeEmailSent),
      marketingOptOut: Boolean(data.marketingOptOut),
      whatsappMarketingConsent: Boolean(data.whatsappMarketingConsent),
      emailMarketingConsent: Boolean(data.emailMarketingConsent),
      consentUpdatedAtIso: String(data.consentUpdatedAtIso || ''),
      lastOrderAtIso: String(data.lastOrderAtIso || ''),
      isRegisteredAccount: true,
    };
  });
}

export async function loadMyProfilePreferences(uid: string): Promise<CustomerProfileRecord | null> {
  if (!uid) return null;
  const snap = await getDoc(doc(db, 'registeredUsers', uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    uid: snap.id,
    email: String(data.email || ''),
    fullName: String(data.fullName || ''),
    phone: String(data.phone || ''),
    dateOfBirth: String(data.dateOfBirth || ''),
    dobConsentAcknowledged: Boolean(data.dobConsentAcknowledged),
    welcomeEmailSent: Boolean(data.welcomeEmailSent),
    marketingOptOut: Boolean(data.marketingOptOut),
    whatsappMarketingConsent: Boolean(data.whatsappMarketingConsent),
    emailMarketingConsent: Boolean(data.emailMarketingConsent),
    consentUpdatedAtIso: String(data.consentUpdatedAtIso || ''),
    lastOrderAtIso: String(data.lastOrderAtIso || ''),
    isRegisteredAccount: true,
  };
}

export async function saveMyProfilePreferences(params: {
  uid: string;
  email?: string;
  fullName?: string;
  phone?: string;
  dateOfBirth?: string;
  dobConsentAcknowledged?: boolean;
  whatsappMarketingConsent?: boolean;
  emailMarketingConsent?: boolean;
  marketingOptOut?: boolean;
  lastOrderAtIso?: string;
}): Promise<void> {
  const ref = doc(db, 'registeredUsers', params.uid);
  const existing = await getDoc(ref);
  const prev = existing.exists() ? existing.data() : {};
  const cleanDob = params.dateOfBirth !== undefined ? String(params.dateOfBirth).trim() : String(prev.dateOfBirth || '');
  const validDob = DOB_RE.test(cleanDob) ? cleanDob : '';

  const payload = {
    uid: params.uid,
    email: String(params.email ?? prev.email ?? '').trim().slice(0, 120),
    fullName: String(params.fullName ?? prev.fullName ?? '').trim().slice(0, 80),
    phone: String(params.phone ?? prev.phone ?? '').trim().slice(0, 24),
    dateOfBirth: validDob,
    dobConsentAcknowledged: Boolean(params.dobConsentAcknowledged ?? prev.dobConsentAcknowledged ?? Boolean(validDob)),
    welcomeEmailSent: Boolean(prev.welcomeEmailSent),
    marketingOptOut: Boolean(params.marketingOptOut ?? prev.marketingOptOut ?? false),
    whatsappMarketingConsent:
      params.marketingOptOut === true
        ? false
        : Boolean(params.whatsappMarketingConsent ?? prev.whatsappMarketingConsent ?? false),
    emailMarketingConsent:
      params.marketingOptOut === true
        ? false
        : Boolean(params.emailMarketingConsent ?? prev.emailMarketingConsent ?? false),
    consentUpdatedAtIso: new Date().toISOString(),
    lastOrderAtIso: String(params.lastOrderAtIso ?? prev.lastOrderAtIso ?? '').slice(0, 40),
  };

  await setDoc(ref, payload);
}

export async function loadLoyaltySettings(): Promise<LoyaltySettings> {
  const snap = await getDoc(doc(db, 'loyaltySettings', 'default'));
  if (!snap.exists()) return { ...DEFAULT_LOYALTY_SETTINGS };
  return { ...DEFAULT_LOYALTY_SETTINGS, ...(snap.data() as Partial<LoyaltySettings>) };
}

export async function saveLoyaltySettings(settings: LoyaltySettings, actorEmail: string): Promise<void> {
  await setDoc(doc(db, 'loyaltySettings', 'default'), {
    retentionEnabled: Boolean(settings.retentionEnabled),
    retentionDays: Math.min(365, Math.max(1, Math.round(Number(settings.retentionDays) || 30))),
    retentionDiscountPercent: Math.min(80, Math.max(1, Number(settings.retentionDiscountPercent) || 10)),
    retentionExpiryDays: Math.min(180, Math.max(1, Math.round(Number(settings.retentionExpiryDays) || 14))),
    retentionMinSubtotal: Math.max(0, Number(settings.retentionMinSubtotal) || 0),
    retentionWhatsAppTemplate: String(settings.retentionWhatsAppTemplate || 'bawa_retention_10').trim().slice(0, 100),
    birthdayEnabled: Boolean(settings.birthdayEnabled),
    birthdayDiscountPercent: Math.min(80, Math.max(1, Number(settings.birthdayDiscountPercent) || 20)),
    birthdayExpiryDays: Math.min(90, Math.max(1, Math.round(Number(settings.birthdayExpiryDays) || 7))),
    birthdayMinSubtotal: Math.max(0, Number(settings.birthdayMinSubtotal) || 0),
    birthdaySingleProductOnly: Boolean(settings.birthdaySingleProductOnly),
    birthdayWhatsAppTemplate: String(settings.birthdayWhatsAppTemplate || 'bawa_birthday_20').trim().slice(0, 100),
    allowCouponStacking: Boolean(settings.allowCouponStacking),
    websiteUrl: String(settings.websiteUrl || 'https://bawaco.in').trim().slice(0, 200),
    updatedBy: actorEmail.slice(0, 120),
    updatedAtIso: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  });
}

export async function loadAllCoupons(): Promise<CouponRecord[]> {
  const snap = await getDocs(collection(db, 'coupons'));
  return snap.docs
    .map((d) => ({ code: d.id, ...(d.data() as Omit<CouponRecord, 'code'>) }))
    .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
}

export async function loadMyCoupons(uid: string, email: string): Promise<CouponRecord[]> {
  const found = new Map<string, CouponRecord>();
  if (uid) {
    try {
      const snap = await getDocs(query(collection(db, 'coupons'), where('customerId', '==', uid)));
      for (const d of snap.docs) {
        found.set(d.id, { code: d.id, ...(d.data() as Omit<CouponRecord, 'code'>) });
      }
    } catch {
      // Ignore if rules reject
    }
  }
  if (email) {
    try {
      const snap = await getDocs(
        query(collection(db, 'coupons'), where('customerEmail', '==', email.trim()))
      );
      for (const d of snap.docs) {
        found.set(d.id, { code: d.id, ...(d.data() as Omit<CouponRecord, 'code'>) });
      }
    } catch {
      // Ignore if rules reject
    }
  }
  return Array.from(found.values()).sort((a, b) =>
    (b.createdAtIso || '').localeCompare(a.createdAtIso || '')
  );
}

export async function createLoyaltyCoupon(params: {
  code?: string;
  campaignType: CouponCampaignType;
  type: 'percent' | 'flat';
  value: number;
  minSubtotal?: number;
  description: string;
  customerId?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerName?: string;
  oneTimeUse?: boolean;
  singleProductOnly?: boolean;
  stackable?: boolean;
  expiresAtIso?: string;
  campaignRunKey?: string;
}): Promise<CouponRecord> {
  const rawCode = (
    params.code ||
    generateClientCouponCode(params.campaignType, params.type === 'percent' ? params.value : undefined)
  )
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
  const nowIso = new Date().toISOString();

  const payload = {
    code: rawCode,
    type: params.type,
    value: Math.max(1, Number(params.value) || 10),
    minSubtotal: Math.max(0, Number(params.minSubtotal) || 0),
    active: true,
    status: 'active' as CouponStatus,
    description: params.description.trim().slice(0, 120),
    campaignType: params.campaignType,
    customerId: String(params.customerId || '').trim().slice(0, 128),
    customerEmail: String(params.customerEmail || '').trim().toLowerCase().slice(0, 120),
    customerPhone: String(params.customerPhone || '').trim().slice(0, 24),
    customerName: String(params.customerName || '').trim().slice(0, 80),
    oneTimeUse: params.oneTimeUse !== false,
    singleProductOnly: Boolean(params.singleProductOnly || params.campaignType === 'birthday_20'),
    maxProducts: params.singleProductOnly || params.campaignType === 'birthday_20' ? 1 : 20,
    stackable: Boolean(params.stackable),
    createdAtIso: nowIso,
    expiresAtIso: String(params.expiresAtIso || '').slice(0, 40),
    campaignRunKey: String(params.campaignRunKey || '').slice(0, 160),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'coupons', rawCode), payload);
  return { ...payload, updatedAt: null };
}

export async function toggleCouponPause(code: string, makeActive: boolean): Promise<void> {
  await updateDoc(doc(db, 'coupons', code), {
    active: makeActive,
    status: makeActive ? 'active' : 'paused',
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCouponRecord(code: string): Promise<void> {
  await deleteDoc(doc(db, 'coupons', code));
}

export async function loadLoyaltyLogs(): Promise<LoyaltyLogRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'loyaltyLogs'), orderBy('createdAtIso', 'desc'))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<LoyaltyLogRecord, 'id'>),
    }));
  } catch {
    const snap = await getDocs(collection(db, 'loyaltyLogs'));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<LoyaltyLogRecord, 'id'>) }))
      .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
  }
}

export async function upsertLoyaltyLog(entry: Omit<LoyaltyLogRecord, 'id' | 'createdAt'>): Promise<string> {
  const safeId = `${entry.campaignKey}_${entry.channel}`
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  await setDoc(doc(db, 'loyaltyLogs', safeId), {
    campaignKey: entry.campaignKey.slice(0, 160),
    campaignType: entry.campaignType,
    customerId: entry.customerId.slice(0, 128),
    customerName: entry.customerName.slice(0, 80),
    channel: entry.channel,
    recipient: entry.recipient.slice(0, 120),
    couponCode: (entry.couponCode || '').slice(0, 32),
    status: entry.status,
    provider: entry.provider,
    providerMessageId: (entry.providerMessageId || '').slice(0, 160),
    attempts: Math.min(20, Math.max(0, Math.round(entry.attempts || 0))),
    errorReason: (entry.errorReason || '').slice(0, 300),
    createdAtIso: entry.createdAtIso.slice(0, 40),
    updatedAtIso: entry.updatedAtIso.slice(0, 40),
    createdAt: serverTimestamp(),
  });
  return safeId;
}

// ============================================================================
// Backend Validation & Atomic Redemption
// ============================================================================

export async function validateCouponOnServer(params: {
  coupon: CouponRecord;
  items: OrderItemPayload[];
  subtotal: number;
  customerUid?: string;
  customerEmail?: string;
  customerPhone?: string;
  alreadyAppliedCode?: string;
  allowStacking?: boolean;
}): Promise<ServerCouponValidationResponse> {
  const res = await fetch('/api/loyalty/validate-coupon', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      coupon: {
        code: params.coupon.code,
        type: params.coupon.type,
        value: params.coupon.value,
        minSubtotal: params.coupon.minSubtotal,
        active: params.coupon.active,
        status: params.coupon.status,
        campaignType: params.coupon.campaignType,
        customerId: params.coupon.customerId,
        customerEmail: params.coupon.customerEmail,
        customerPhone: params.coupon.customerPhone,
        oneTimeUse: params.coupon.oneTimeUse,
        singleProductOnly: params.coupon.singleProductOnly,
        maxProducts: params.coupon.maxProducts,
        stackable: params.coupon.stackable,
        expiresAtIso: params.coupon.expiresAtIso,
        redeemedAtIso: params.coupon.redeemedAtIso,
        redeemedOrderNumber: params.coupon.redeemedOrderNumber,
        description: params.coupon.description,
      },
      items: params.items.map((it) => ({
        productId: it.productId,
        productName: it.productName,
        unitPrice: it.unitPrice,
        quantity: it.quantity,
      })),
      subtotal: params.subtotal,
      customerUid: params.customerUid || '',
      customerEmail: params.customerEmail || '',
      customerPhone: params.customerPhone || '',
      alreadyAppliedCode: params.alreadyAppliedCode || '',
      allowStacking: Boolean(params.allowStacking),
    }),
  });
  const data = (await res.json()) as ServerCouponValidationResponse;
  return data;
}

/**
 * Atomically marks a one-time-use coupon as redeemed strictly after confirmed
 * payment (or COD order creation). Uses a Firestore transaction so concurrent
 * checkouts cannot redeem the same code twice.
 */
export async function redeemCouponAtomically(params: {
  code: string;
  orderNumber: string;
  paymentRef: string;
  customerUid?: string;
  customerEmail?: string;
  customerPhone?: string;
}): Promise<{ redeemed: boolean; reason?: string }> {
  const cleanCode = params.code.trim().toUpperCase();
  if (!cleanCode) return { redeemed: false, reason: 'Empty coupon code.' };

  const ref = doc(db, 'coupons', cleanCode);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { redeemed: false, reason: 'Coupon no longer exists.' };
    }
    const data = snap.data() as CouponRecord;

    // General multi-use store coupons are left reusable unless explicitly oneTimeUse
    const isOneTime =
      data.oneTimeUse === true ||
      data.campaignType === 'retention_30d' ||
      data.campaignType === 'birthday_20' ||
      data.campaignType === 'manual';

    if (!isOneTime) {
      return { redeemed: true };
    }

    if (data.status === 'redeemed' || data.redeemedAtIso || data.redeemedOrderNumber) {
      throw new Error('This reward code has already been redeemed.');
    }
    if (!data.active || data.status === 'paused') {
      throw new Error('This reward code is no longer active.');
    }
    if (data.expiresAtIso) {
      const expMs = Date.parse(data.expiresAtIso);
      if (Number.isFinite(expMs) && Date.now() > expMs) {
        throw new Error('This reward code has expired.');
      }
    }

    tx.update(ref, {
      active: false,
      status: 'redeemed',
      redeemedAtIso: new Date().toISOString(),
      redeemedOrderNumber: params.orderNumber,
      redeemedByPaymentRef: (params.paymentRef || '').slice(0, 80),
      updatedAt: serverTimestamp(),
    });
    return { redeemed: true };
  });
}

// ============================================================================
// Admin API Callers (Firebase ID Token authenticated)
// ============================================================================

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchLoyaltyReadiness(): Promise<LoyaltyProviderReadiness | null> {
  try {
    const res = await fetch('/api/loyalty/status');
    if (!res.ok) return null;
    return (await res.json()) as LoyaltyProviderReadiness;
  } catch {
    return null;
  }
}

export async function issueAndSendCoupon(params: {
  customer: UnifiedCustomer;
  campaignType: CouponCampaignType;
  discountPercent: number;
  expiryDays: number;
  minSubtotal?: number;
  singleProductOnly?: boolean;
  customCode?: string;
  description?: string;
  channels?: Array<'whatsapp' | 'email'>;
  whatsappTemplateName?: string;
  siteUrl?: string;
  campaignKeyOverride?: string;
}): Promise<{ coupon: CouponRecord; outcomes: LoyaltyCampaignSendOutcome[] }> {
  const expIso = new Date(Date.now() + Math.max(1, params.expiryDays) * 24 * 60 * 60 * 1000).toISOString();
  const expLabel = formatExpiryIst(expIso);
  const campaignKey =
    params.campaignKeyOverride ||
    `${params.campaignType}_${params.customer.customerId}_${Date.now()}`
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 140);

  const coupon = await createLoyaltyCoupon({
    code: params.customCode,
    campaignType: params.campaignType,
    type: 'percent',
    value: params.discountPercent,
    minSubtotal: params.minSubtotal ?? 0,
    description:
      params.description ||
      (params.campaignType === 'birthday_20'
        ? `Birthday reward: ${params.discountPercent}% off 1 product`
        : params.campaignType === 'retention_30d'
          ? `30-day retention gift: ${params.discountPercent}% off`
          : `Personal reward: ${params.discountPercent}% off`),
    customerId: params.customer.customerId,
    customerEmail: params.customer.email,
    customerPhone: params.customer.phone,
    customerName: params.customer.fullName,
    oneTimeUse: true,
    singleProductOnly: params.singleProductOnly ?? params.campaignType === 'birthday_20',
    expiresAtIso: expIso,
    campaignRunKey: campaignKey,
  });

  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/loyalty/send-campaign', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      campaignType: params.campaignType,
      campaignKey,
      customerName: params.customer.fullName,
      customerEmail: params.customer.email,
      customerPhone: params.customer.phone,
      couponCode: coupon.code,
      discountPercent: params.discountPercent,
      expiryDateLabel: expLabel,
      singleProductOnly: coupon.singleProductOnly,
      whatsappMarketingConsent: params.customer.whatsappMarketingConsent,
      emailMarketingConsent: params.customer.emailMarketingConsent,
      marketingOptOut: params.customer.marketingOptOut,
      channels: params.channels || ['whatsapp', 'email'],
      whatsappTemplateName: params.whatsappTemplateName,
      siteUrl: params.siteUrl || 'https://bawaco.in',
    }),
  });

  const data = (await res.json()) as {
    outcomes?: LoyaltyCampaignSendOutcome[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to dispatch reward communication.');
  }

  const outcomes = Array.isArray(data.outcomes) ? data.outcomes : [];
  for (const out of outcomes) {
    await upsertLoyaltyLog({
      campaignKey,
      campaignType:
        params.campaignType === 'birthday_20' || params.campaignType === 'retention_30d'
          ? params.campaignType
          : 'manual',
      customerId: params.customer.customerId,
      customerName: params.customer.fullName,
      channel: out.channel,
      recipient: out.recipient,
      couponCode: coupon.code,
      status: out.status,
      provider: out.provider,
      providerMessageId: out.providerMessageId,
      attempts: out.attempts,
      errorReason: out.status === 'accepted' || out.status === 'sent' || out.status === 'delivered' ? '' : out.detail,
      createdAtIso: out.timestampIso,
      updatedAtIso: out.timestampIso,
    });
  }

  return { coupon, outcomes };
}

export async function runDailyLoyaltyAutomation(params: {
  customers: UnifiedCustomer[];
  existingCoupons: CouponRecord[];
  settings: LoyaltySettings;
  dryRun?: boolean;
}): Promise<{
  evaluatedCustomers: number;
  processedCount: number;
  skippedDuplicates: number;
  skippedOptOuts: number;
  issuedCoupons: CouponRecord[];
}> {
  const existingKeys = params.existingCoupons
    .map((c) => c.campaignRunKey || '')
    .filter(Boolean);

  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/loyalty/run-daily', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      customers: params.customers.map((c) => ({
        customerId: c.customerId,
        fullName: c.fullName,
        email: c.email,
        phone: c.phone,
        dateOfBirth: c.dateOfBirth,
        lastCompletedOrderIso: c.lastCompletedOrderIso,
        whatsappMarketingConsent: c.whatsappMarketingConsent,
        emailMarketingConsent: c.emailMarketingConsent,
        marketingOptOut: c.marketingOptOut,
      })),
      existingCampaignKeys: existingKeys,
      settings: params.settings,
      dryRun: Boolean(params.dryRun),
    }),
  });

  const data = (await res.json()) as {
    error?: string;
    evaluatedCustomers: number;
    processedCount: number;
    skippedDuplicates: number;
    skippedOptOuts: number;
    results?: Array<{
      customerId: string;
      customerName: string;
      campaignType: 'retention_30d' | 'birthday_20';
      campaignKey: string;
      couponCode: string;
      discountPercent: number;
      singleProductOnly: boolean;
      expiresAtIso: string;
      outcomes: LoyaltyCampaignSendOutcome[];
    }>;
  };

  if (!res.ok) {
    throw new Error(data.error || 'Daily loyalty automation failed.');
  }

  const issuedCoupons: CouponRecord[] = [];
  if (!params.dryRun && Array.isArray(data.results)) {
    const custMap = new Map(params.customers.map((c) => [c.customerId, c]));
    for (const item of data.results) {
      const cust = custMap.get(item.customerId);
      const coupon = await createLoyaltyCoupon({
        code: item.couponCode,
        campaignType: item.campaignType,
        type: 'percent',
        value: item.discountPercent,
        minSubtotal:
          item.campaignType === 'birthday_20'
            ? params.settings.birthdayMinSubtotal
            : params.settings.retentionMinSubtotal,
        description:
          item.campaignType === 'birthday_20'
            ? `Birthday reward: ${item.discountPercent}% off 1 product`
            : `30-day retention gift: ${item.discountPercent}% off`,
        customerId: item.customerId,
        customerEmail: cust?.email || '',
        customerPhone: cust?.phone || '',
        customerName: item.customerName,
        oneTimeUse: true,
        singleProductOnly: item.singleProductOnly,
        expiresAtIso: item.expiresAtIso,
        campaignRunKey: item.campaignKey,
      });
      issuedCoupons.push(coupon);

      for (const out of item.outcomes || []) {
        await upsertLoyaltyLog({
          campaignKey: item.campaignKey,
          campaignType: item.campaignType,
          customerId: item.customerId,
          customerName: item.customerName,
          channel: out.channel,
          recipient: out.recipient,
          couponCode: item.couponCode,
          status: out.status,
          provider: out.provider,
          providerMessageId: out.providerMessageId,
          attempts: out.attempts,
          errorReason: out.status === 'accepted' || out.status === 'sent' || out.status === 'delivered' ? '' : out.detail,
          createdAtIso: out.timestampIso,
          updatedAtIso: out.timestampIso,
        });
      }
    }
  }

  return {
    evaluatedCustomers: data.evaluatedCustomers || 0,
    processedCount: data.processedCount || 0,
    skippedDuplicates: data.skippedDuplicates || 0,
    skippedOptOuts: data.skippedOptOuts || 0,
    issuedCoupons,
  };
}

export async function retryLoyaltyLog(params: {
  log: LoyaltyLogRecord;
  customer: UnifiedCustomer;
  coupon: CouponRecord;
  settings: LoyaltySettings;
}): Promise<LoyaltyCampaignSendOutcome[]> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/loyalty/send-campaign', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      campaignType: params.log.campaignType,
      campaignKey: `${params.log.campaignKey}_retry_${Date.now()}`.slice(0, 140),
      customerName: params.customer.fullName,
      customerEmail: params.customer.email,
      customerPhone: params.customer.phone,
      couponCode: params.coupon.code,
      discountPercent: params.coupon.value,
      expiryDateLabel: formatExpiryIst(params.coupon.expiresAtIso),
      singleProductOnly: Boolean(params.coupon.singleProductOnly),
      whatsappMarketingConsent: params.customer.whatsappMarketingConsent,
      emailMarketingConsent: params.customer.emailMarketingConsent,
      marketingOptOut: params.customer.marketingOptOut,
      channels: [params.log.channel],
      whatsappTemplateName:
        params.log.campaignType === 'birthday_20'
          ? params.settings.birthdayWhatsAppTemplate
          : params.settings.retentionWhatsAppTemplate,
      siteUrl: params.settings.websiteUrl || 'https://bawaco.in',
    }),
  });
  const data = (await res.json()) as { outcomes?: LoyaltyCampaignSendOutcome[]; error?: string };
  if (!res.ok) throw new Error(data.error || 'Retry failed.');

  const outcomes = Array.isArray(data.outcomes) ? data.outcomes : [];
  const latest = outcomes[0];
  if (latest) {
    await upsertLoyaltyLog({
      campaignKey: params.log.campaignKey,
      campaignType: params.log.campaignType,
      customerId: params.log.customerId,
      customerName: params.log.customerName,
      channel: latest.channel,
      recipient: latest.recipient,
      couponCode: params.log.couponCode,
      status: latest.status,
      provider: latest.provider,
      providerMessageId: latest.providerMessageId || params.log.providerMessageId,
      attempts: (params.log.attempts || 0) + (latest.attempts || 1),
      errorReason: latest.status === 'accepted' || latest.status === 'sent' || latest.status === 'delivered' ? '' : latest.detail,
      createdAtIso: params.log.createdAtIso,
      updatedAtIso: latest.timestampIso,
    });
  }
  return outcomes;
}

// ============================================================================
// Formula-Injection-Safe CSV Exporters
// ============================================================================

function csvCell(value: unknown): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function triggerCsvDownload(filename: string, rows: string[][]): void {
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportCustomersCsv(customers: UnifiedCustomer[]): void {
  const header = [
    'Customer ID',
    'Full Name',
    'Email',
    'Mobile / WhatsApp',
    'Date of Birth',
    'Registered Account',
    'WhatsApp Promo Consent',
    'Email Promo Consent',
    'Marketing Opt-Out',
    'Total Orders',
    'Total Spend (INR)',
    'Last Completed Order',
  ];
  const rows = customers.map((c) => [
    c.customerId,
    c.fullName,
    c.email,
    c.phone,
    c.dateOfBirth,
    c.isRegisteredAccount ? 'Yes' : 'Guest',
    c.whatsappMarketingConsent ? 'Yes' : 'No',
    c.emailMarketingConsent ? 'Yes' : 'No',
    c.marketingOptOut ? 'Yes' : 'No',
    String(c.totalOrders),
    String(Math.round(c.totalSpend)),
    c.lastCompletedOrderIso ? c.lastCompletedOrderIso.slice(0, 10) : '',
  ]);
  triggerCsvDownload(`bawa-loyalty-customers-${getIstTodayYmd().ymd}.csv`, [header, ...rows]);
}

export function exportCouponsCsv(coupons: CouponRecord[]): void {
  const header = [
    'Coupon Code',
    'Campaign Type',
    'Status',
    'Discount Type',
    'Discount Value',
    'Single Product Only',
    'Customer Name',
    'Customer Email',
    'Customer Phone',
    'Created Date',
    'Expiry Date',
    'Redeemed Date',
    'Redeemed Order',
  ];
  const rows = coupons.map((c) => [
    c.code,
    c.campaignType || 'general',
    computeEffectiveCouponStatus(c),
    c.type,
    String(c.value),
    c.singleProductOnly ? 'Yes' : 'No',
    c.customerName || '',
    c.customerEmail || '',
    c.customerPhone || '',
    (c.createdAtIso || '').slice(0, 10),
    (c.expiresAtIso || '').slice(0, 10),
    (c.redeemedAtIso || '').slice(0, 10),
    c.redeemedOrderNumber || '',
  ]);
  triggerCsvDownload(`bawa-loyalty-coupons-${getIstTodayYmd().ymd}.csv`, [header, ...rows]);
}

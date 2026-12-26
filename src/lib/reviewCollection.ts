import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import { computeOrderLookupKey } from './crypto';
import { getPublicSiteOrigin } from './emailAutomation';
import {
  DEFAULT_REVIEW_COLLECTION_SETTINGS,
  OrderRecord,
  ReviewCollectionRequestRecord,
  ReviewCollectionSettings,
  ReviewRecord,
} from '../types';

function stripIndiaDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10);
  }
  return digits.slice(-10);
}

export function buildDirectProductReviewUrl(
  productId: string,
  orderNumber: string,
  customerName?: string,
  originOverride?: string
): string {
  const origin = (originOverride || getPublicSiteOrigin()).replace(/\/$/, '');
  const cleanProd = encodeURIComponent(productId || 'royale-kundan-jhumka');
  const qs = new URLSearchParams();
  qs.set('reviewOrder', orderNumber);
  if (customerName?.trim()) qs.set('name', customerName.trim().slice(0, 60));
  return `${origin}/#product/${cleanProd}?${qs.toString()}`;
}

export async function loadReviewCollectionSettings(): Promise<ReviewCollectionSettings> {
  try {
    const snap = await getDoc(doc(db, 'reviewCollectionSettings', 'default'));
    if (!snap.exists()) return DEFAULT_REVIEW_COLLECTION_SETTINGS;
    return {
      ...DEFAULT_REVIEW_COLLECTION_SETTINGS,
      ...(snap.data() as Partial<ReviewCollectionSettings>),
    };
  } catch {
    return DEFAULT_REVIEW_COLLECTION_SETTINGS;
  }
}

export async function saveReviewCollectionSettings(
  settings: ReviewCollectionSettings,
  updatedBy: string
): Promise<void> {
  await setDoc(doc(db, 'reviewCollectionSettings', 'default'), {
    enabled: Boolean(settings.enabled),
    preferredChannel: settings.preferredChannel || 'whatsapp_and_email',
    reminderEnabled: Boolean(settings.reminderEnabled),
    reminderDelayDays: Math.min(30, Math.max(1, Math.round(Number(settings.reminderDelayDays) || 4))),
    rewardEnabled: Boolean(settings.rewardEnabled),
    rewardDiscountPercent: Math.min(
      30,
      Math.max(1, Math.round(Number(settings.rewardDiscountPercent) || 10))
    ),
    rewardExpiryDays: Math.min(180, Math.max(1, Math.round(Number(settings.rewardExpiryDays) || 30))),
    rewardMinSubtotal: Math.max(0, Math.round(Number(settings.rewardMinSubtotal) || 0)),
    whatsappInitialTemplate:
      (settings.whatsappInitialTemplate || 'bawa_review_request').trim().slice(0, 100),
    whatsappReminderTemplate:
      (settings.whatsappReminderTemplate || 'bawa_review_reminder').trim().slice(0, 100),
    updatedBy: updatedBy.slice(0, 120),
    updatedAtIso: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  });
}

export async function loadReviewCollectionRequests(
  maxCount = 250
): Promise<ReviewCollectionRequestRecord[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'reviewCollectionRequests'),
        orderBy('deliveredAtIso', 'desc'),
        limit(maxCount)
      )
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ReviewCollectionRequestRecord, 'id'>),
    }));
  } catch {
    try {
      const snap = await getDocs(query(collection(db, 'reviewCollectionRequests'), limit(maxCount)));
      return snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ReviewCollectionRequestRecord, 'id'>),
        }))
        .sort((a, b) => (b.deliveredAtIso || '').localeCompare(a.deliveredAtIso || ''));
    } catch {
      return [];
    }
  }
}

interface SendCollectionApiResponse {
  orderNumber?: string;
  stage?: 'initial' | 'reminder';
  email?: { channel: 'email'; status: string; detail: string; messageId?: string };
  whatsapp?: { channel: 'whatsapp'; status: string; detail: string; messageId?: string };
  error?: string;
}

function summarizeChannelOutcomes(res: SendCollectionApiResponse): {
  channel: 'whatsapp' | 'email' | 'both' | 'none';
  anySent: boolean;
  optedOut: boolean;
  detail: string;
} {
  const eOk = res.email?.status === 'sent';
  const wOk = res.whatsapp?.status === 'sent';
  const channel: 'whatsapp' | 'email' | 'both' | 'none' =
    eOk && wOk ? 'both' : wOk ? 'whatsapp' : eOk ? 'email' : 'none';
  const optedOut =
    (res.email?.detail || '').toLowerCase().includes('opted out') ||
    (res.whatsapp?.detail || '').toLowerCase().includes('opted out');
  const detailParts: string[] = [];
  if (res.email?.status && res.email.status !== 'skipped') {
    detailParts.push(`Email: ${res.email.status} (${res.email.detail})`);
  }
  if (res.whatsapp?.status && res.whatsapp.status !== 'skipped') {
    detailParts.push(`WhatsApp: ${res.whatsapp.status} (${res.whatsapp.detail})`);
  }
  if (detailParts.length === 0) {
    detailParts.push(res.email?.detail || res.whatsapp?.detail || 'Skipped');
  }
  return {
    channel,
    anySent: eOk || wOk,
    optedOut,
    detail: detailParts.join(' · ').slice(0, 235),
  };
}

/**
 * Automatically called when an order is marked 'delivered'.
 * Idempotent per orderNumber: sends at most 1 initial review invitation via configured channels
 * with a direct product review deep-link and persists tracking state in Firestore.
 */
export async function dispatchInitialReviewRequestOnDelivery(
  order: OrderRecord,
  options?: { force?: boolean }
): Promise<ReviewCollectionRequestRecord | null> {
  if (!order.orderNumber || !/^BC-[0-9]{6}$/.test(order.orderNumber)) return null;
  if (order.returnStatus && order.returnStatus !== 'none') return null;

  try {
    const settings = await loadReviewCollectionSettings();
    if (!options?.force && !settings.enabled) return null;

    const reqRef = doc(db, 'reviewCollectionRequests', order.orderNumber);
    const existingSnap = await getDoc(reqRef);
    if (existingSnap.exists() && !options?.force) {
      return {
        id: existingSnap.id,
        ...(existingSnap.data() as Omit<ReviewCollectionRequestRecord, 'id'>),
      };
    }

    let marketingOptOut = false;
    if (order.customerUid && !order.isGuest) {
      try {
        const regSnap = await getDoc(doc(db, 'registeredUsers', order.customerUid));
        if (regSnap.exists() && regSnap.data()?.marketingOptOut === true) {
          marketingOptOut = true;
        }
      } catch {
        // non-fatal
      }
    }

    const firstItem = order.items?.[0];
    const primaryProductId = firstItem?.productId || 'royale-kundan-jhumka';
    const primaryProductName = firstItem?.productName || 'Bawa & Co. Jewellery';
    const productIds = Array.from(
      new Set((order.items || []).map((it) => it.productId).filter(Boolean))
    ).slice(0, 20);
    const directReviewUrl = buildDirectProductReviewUrl(
      primaryProductId,
      order.orderNumber,
      order.customerName
    );
    const phone10 = stripIndiaDigits(order.customerPhone);
    const orderLookupKey =
      phone10.length === 10
        ? await computeOrderLookupKey(order.orderNumber, phone10)
        : '';

    const deliveredAtIso = order.deliveryDate
      ? new Date(Date.parse(order.deliveryDate) || Date.now()).toISOString()
      : new Date().toISOString();

    const rewardNote = settings.rewardEnabled
      ? `Submit an honest review (1-5 stars) to unlock a ${settings.rewardDiscountPercent}% appreciation code for your next piece.`
      : 'Your honest feedback helps fellow jewellery lovers choose with confidence.';

    const apiRes = await fetch('/api/reviews/send-collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: order.orderNumber,
        stage: 'initial',
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        customerPhone: order.customerPhone,
        productName: primaryProductName,
        deliveryDate: order.deliveryDate || new Date().toLocaleDateString('en-IN'),
        reviewUrl: directReviewUrl,
        siteUrl: getPublicSiteOrigin(),
        rewardNote,
        preferredChannel: settings.preferredChannel,
        whatsappOptIn: order.whatsappOptIn !== false,
        marketingOptOut,
      }),
    })
      .then((r) => r.json() as Promise<SendCollectionApiResponse>)
      .catch(
        (err): SendCollectionApiResponse => ({
          error: err instanceof Error ? err.message : 'Request dispatch failed',
        })
      );

    const summary = summarizeChannelOutcomes(apiRes);
    const nowIso = new Date().toISOString();
    const record: Omit<ReviewCollectionRequestRecord, 'id'> = {
      orderId: order.id,
      orderNumber: order.orderNumber,
      ...(orderLookupKey ? { orderLookupKey } : {}),
      customerId: order.customerUid || 'guest',
      customerName: (order.customerName || 'Client').slice(0, 80),
      customerEmail: (order.customerEmail || '').slice(0, 120),
      customerPhone: (order.customerPhone || '').slice(0, 24),
      primaryProductId: primaryProductId.slice(0, 64),
      primaryProductName: primaryProductName.slice(0, 100),
      productIds,
      directReviewUrl: directReviewUrl.slice(0, 400),
      deliveredAtIso,
      status: summary.optedOut
        ? 'opt_out'
        : summary.anySent
          ? 'initial_sent'
          : 'pending',
      initialSentAtIso: nowIso,
      initialChannel: summary.channel,
      initialDetail: summary.detail,
      reminderCount: 0,
    };

    await setDoc(reqRef, {
      ...record,
      updatedAt: serverTimestamp(),
    });

    return { id: order.orderNumber, ...record };
  } catch {
    return null;
  }
}

export async function sendSinglePoliteReminder(
  req: ReviewCollectionRequestRecord,
  settings: ReviewCollectionSettings
): Promise<{ ok: boolean; status: string; detail: string }> {
  if (req.reminderCount >= 1) {
    return { ok: false, status: 'skipped', detail: 'Maximum 1 polite reminder already sent.' };
  }
  if (req.status === 'completed' || req.status === 'opt_out') {
    return { ok: false, status: 'skipped', detail: `Request is already ${req.status}.` };
  }

  const rewardNote = settings.rewardEnabled
    ? `Every verified review (any star rating) receives a ${settings.rewardDiscountPercent}% thank-you coupon.`
    : 'Your candid experience helps our artisans and community.';

  const apiRes = await fetch('/api/reviews/send-collection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderNumber: req.orderNumber,
      stage: 'reminder',
      customerName: req.customerName,
      customerEmail: req.customerEmail,
      customerPhone: req.customerPhone,
      productName: req.primaryProductName,
      reviewUrl: req.directReviewUrl,
      siteUrl: getPublicSiteOrigin(),
      rewardNote,
      preferredChannel: settings.preferredChannel,
      whatsappOptIn: true,
      marketingOptOut: false,
    }),
  })
    .then((r) => r.json() as Promise<SendCollectionApiResponse>)
    .catch(
      (err): SendCollectionApiResponse => ({
        error: err instanceof Error ? err.message : 'Reminder dispatch error',
      })
    );

  const summary = summarizeChannelOutcomes(apiRes);
  const nowIso = new Date().toISOString();

  await updateDoc(doc(db, 'reviewCollectionRequests', req.id), {
    status: summary.optedOut ? 'opt_out' : 'reminded',
    reminderCount: 1,
    reminderSentAtIso: nowIso,
    reminderChannel: summary.channel,
    reminderDetail: summary.detail,
    updatedAt: serverTimestamp(),
  });

  return {
    ok: summary.anySent,
    status: summary.anySent ? 'reminded' : 'attempted',
    detail: summary.detail,
  };
}

export async function runReviewReminderSweep(params: {
  orders: OrderRecord[];
  requests: ReviewCollectionRequestRecord[];
  reviews: ReviewRecord[];
  settings: ReviewCollectionSettings;
}): Promise<{ dispatchedInitial: number; dispatchedReminder: number; skipped: number }> {
  const { orders, requests, reviews, settings } = params;
  const reqByOrder = new Map(requests.map((r) => [r.orderNumber, r]));
  const reviewedOrderSet = new Set(
    reviews.map((r) => r.orderNumber).filter((x): x is string => Boolean(x))
  );

  let dispatchedInitial = 0;
  let dispatchedReminder = 0;
  let skipped = 0;

  const delayMs = Math.max(1, Number(settings.reminderDelayDays || 4)) * 24 * 60 * 60 * 1000;
  const now = Date.now();

  for (const order of orders) {
    if (order.status !== 'delivered') continue;
    if (order.returnStatus && order.returnStatus !== 'none') {
      skipped += 1;
      continue;
    }
    if (reviewedOrderSet.has(order.orderNumber)) {
      const existingReq = reqByOrder.get(order.orderNumber);
      if (existingReq && existingReq.status !== 'completed') {
        await updateDoc(doc(db, 'reviewCollectionRequests', existingReq.id), {
          status: 'completed',
          respondedAtIso: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
      skipped += 1;
      continue;
    }

    let req = reqByOrder.get(order.orderNumber);
    if (!req) {
      const created = await dispatchInitialReviewRequestOnDelivery(order);
      if (created) {
        dispatchedInitial += 1;
        req = created;
      } else {
        skipped += 1;
      }
      continue;
    }

    if (
      settings.reminderEnabled &&
      req.reminderCount < 1 &&
      req.status !== 'completed' &&
      req.status !== 'opt_out'
    ) {
      const deliveredMs =
        Date.parse(req.deliveredAtIso) || order.deliveredAt?.toMillis?.() || 0;
      if (deliveredMs > 0 && now - deliveredMs >= delayMs) {
        const res = await sendSinglePoliteReminder(req, settings);
        if (res.ok) dispatchedReminder += 1;
        else skipped += 1;
      } else {
        skipped += 1;
      }
    } else {
      skipped += 1;
    }
  }

  return { dispatchedInitial, dispatchedReminder, skipped };
}

/**
 * Unconditionally rewards ANY verified review submission (1-5 stars) with a one-time
 * gratitude appreciation coupon tied deterministically to the delivered order.
 */
export async function claimReviewGratitudeReward(params: {
  orderNumber: string;
  orderLookupKey: string;
  customerUid: string;
  customerName: string;
  reviewId: string;
}): Promise<{ issued: boolean; code: string; discountPercent: number; expiresAtIso: string } | null> {
  const cleanOrder = params.orderNumber.trim().toUpperCase();
  const match = cleanOrder.match(/^BC-([0-9]{6})$/);
  if (!match || !/^[a-f0-9]{64}$/.test(params.orderLookupKey)) return null;

  try {
    const settings = await loadReviewCollectionSettings();
    if (!settings.rewardEnabled) return null;

    const code = `REV${match[1]}`;
    const couponRef = doc(db, 'coupons', code);
    const existing = await getDoc(couponRef);
    const discountPercent = Math.min(30, Math.max(1, Math.round(settings.rewardDiscountPercent || 10)));
    const expiryDays = Math.min(180, Math.max(1, Math.round(settings.rewardExpiryDays || 30)));
    const now = new Date();
    const expiresAtIso = new Date(now.getTime() + expiryDays * 24 * 60 * 60 * 1000).toISOString();

    if (!existing.exists()) {
      await setDoc(couponRef, {
        code,
        type: 'percent',
        value: discountPercent,
        minSubtotal: Math.max(0, Math.round(settings.rewardMinSubtotal || 0)),
        active: true,
        status: 'active',
        description: `Verified review thank-you (${discountPercent}% off next order)`,
        campaignType: 'review_reward',
        customerId: params.customerUid || `guest_${match[1]}`,
        customerName: params.customerName.slice(0, 80),
        oneTimeUse: true,
        stackable: false,
        createdAtIso: now.toISOString(),
        expiresAtIso,
        reviewOrderLookupKey: params.orderLookupKey,
        campaignRunKey: `review_reward_${params.orderLookupKey}`,
        updatedAt: serverTimestamp(),
      });
    }

    // Attach reward code to review & close open collection request cleanly
    await updateDoc(doc(db, 'reviews', params.reviewId), {
      rewardCouponCode: code,
    }).catch(() => undefined);

    await updateDoc(doc(db, 'reviewCollectionRequests', cleanOrder), {
      status: 'completed',
      respondedAtIso: now.toISOString(),
      reviewId: params.reviewId,
      rewardCouponCode: code,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);

    return {
      issued: true,
      code,
      discountPercent: existing.exists()
        ? Number(existing.data()?.value || discountPercent)
        : discountPercent,
      expiresAtIso: existing.exists()
        ? String(existing.data()?.expiresAtIso || expiresAtIso)
        : expiresAtIso,
    };
  } catch {
    return null;
  }
}

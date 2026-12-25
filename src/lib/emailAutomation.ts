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
import {
  CustomerFeedbackRecord,
  DEFAULT_EMAIL_AUTOMATION_SETTINGS,
  EmailAutomationSettings,
  EmailDeliveryStatus,
  EmailEventKey,
  EmailLogRecord,
  OrderRecord,
} from '../types';

export interface EmailProviderStatus {
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  senderName: string;
  senderEmail: string;
  replyTo: string;
  resendWebhookConfigured: boolean;
  publicAppUrl: string;
  recentWebhookUpdates: Array<{
    messageId: string;
    eventType: string;
    status: 'accepted' | 'delivered' | 'bounced' | 'failed';
    recipient: string;
    timestampIso: string;
    reason?: string;
  }>;
}

export interface EmailTemplateVarsInput {
  customerName?: string;
  customerEmail?: string;
  orderNumber?: string;
  orderDate?: string;
  orderTotal?: string | number;
  itemsSummary?: string;
  paymentStatus?: string;
  paymentMethod?: string;
  paymentRef?: string;
  invoiceNumber?: string;
  invoiceUrl?: string;
  courierName?: string;
  awbNumber?: string;
  dispatchDate?: string;
  deliveryDate?: string;
  trackingUrl?: string;
  deliveryAddress?: string;
  feedbackUrl?: string;
  siteUrl?: string;
  accountUrl?: string;
  supportEmail?: string;
  supportPhone?: string;
}

export function getPublicSiteOrigin(settings?: Partial<EmailAutomationSettings>): string {
  if (settings?.websiteUrl?.trim()) return settings.websiteUrl.trim().replace(/\/$/, '');
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://bawa.co';
}

export function buildFeedbackUrl(
  orderNumber: string,
  customerName: string,
  settings?: Partial<EmailAutomationSettings>
): string {
  const base = settings?.feedbackBaseUrl?.trim()
    ? settings.feedbackBaseUrl.trim()
    : `${getPublicSiteOrigin(settings)}/#feedback`;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}order=${encodeURIComponent(orderNumber)}&name=${encodeURIComponent(customerName)}`;
}

export function buildOrderEmailVars(
  order: OrderRecord,
  settings?: Partial<EmailAutomationSettings>
): EmailTemplateVarsInput {
  const siteUrl = getPublicSiteOrigin(settings);
  const itemsSummary = (order.items || [])
    .map((it) => `${it.productName} (${it.finish}) × ${it.quantity}`)
    .join(', ');
  const fullAddress = [order.deliveryAddress, order.city, order.postalCode]
    .filter(Boolean)
    .join(', ');
  const createdMs = order.createdAt?.toMillis?.();
  const orderDate = createdMs
    ? new Date(createdMs).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      })
    : new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      });

  const payMethodLabel =
    order.paymentMethod === 'cod'
      ? 'Cash on Delivery (COD)'
      : 'Razorpay Online Payment';
  const payStatusLabel =
    order.paymentStatus === 'paid'
      ? 'Paid (Verified)'
      : order.paymentStatus === 'refunded'
        ? 'Refunded'
        : order.paymentStatus === 'failed'
          ? 'Payment Failed'
          : order.paymentMethod === 'cod'
            ? 'Pending (Pay on Delivery)'
            : 'Pending Confirmation';

  const trackingUrl =
    order.trackingUrl?.trim() ||
    `${siteUrl}/#track?order=${encodeURIComponent(order.orderNumber)}`;

  return {
    customerName: order.customerName || 'Valued Client',
    customerEmail: order.customerEmail || '',
    orderNumber: order.orderNumber,
    orderDate,
    orderTotal: order.totalAmount,
    itemsSummary,
    paymentStatus: payStatusLabel,
    paymentMethod: payMethodLabel,
    paymentRef: order.paymentRef || order.razorpayOrderId || '',
    invoiceNumber: order.invoiceNumber || '',
    invoiceUrl: `${siteUrl}/#orders`,
    courierName: order.courierName || '',
    awbNumber: order.awbNumber || '',
    dispatchDate: order.dispatchDate || '',
    deliveryDate: order.deliveryDate || '',
    trackingUrl,
    deliveryAddress: fullAddress,
    feedbackUrl: buildFeedbackUrl(order.orderNumber, order.customerName || '', settings),
    siteUrl,
    accountUrl: `${siteUrl}/#account`,
    supportEmail: settings?.replyToEmail || DEFAULT_EMAIL_AUTOMATION_SETTINGS.replyToEmail,
    supportPhone: settings?.supportPhone || DEFAULT_EMAIL_AUTOMATION_SETTINGS.supportPhone,
  };
}

export async function fetchEmailProviderStatus(): Promise<EmailProviderStatus | null> {
  try {
    const res = await fetch('/api/email/status');
    if (!res.ok) return null;
    return (await res.json()) as EmailProviderStatus;
  } catch {
    return null;
  }
}

export async function loadEmailSettings(): Promise<EmailAutomationSettings> {
  try {
    const snap = await getDoc(doc(db, 'emailAutomationSettings', 'default'));
    if (!snap.exists()) return DEFAULT_EMAIL_AUTOMATION_SETTINGS;
    const raw = snap.data() as Partial<EmailAutomationSettings>;
    return {
      ...DEFAULT_EMAIL_AUTOMATION_SETTINGS,
      ...raw,
      templates: {
        ...DEFAULT_EMAIL_AUTOMATION_SETTINGS.templates,
        ...(raw.templates || {}),
      },
    };
  } catch {
    return DEFAULT_EMAIL_AUTOMATION_SETTINGS;
  }
}

export async function saveEmailSettings(
  settings: EmailAutomationSettings,
  updatedBy: string
): Promise<void> {
  await setDoc(doc(db, 'emailAutomationSettings', 'default'), {
    senderName: settings.senderName.trim().slice(0, 80) || 'Bawa & Co.',
    replyToEmail: settings.replyToEmail.trim().slice(0, 120),
    supportPhone: settings.supportPhone.trim().slice(0, 32),
    feedbackDelayDays: Math.min(30, Math.max(1, Math.round(Number(settings.feedbackDelayDays) || 3))),
    feedbackBaseUrl: settings.feedbackBaseUrl.trim().slice(0, 300),
    websiteUrl: settings.websiteUrl.trim().slice(0, 300),
    masterEnabled: Boolean(settings.masterEnabled),
    templates: settings.templates,
    updatedBy: updatedBy.slice(0, 120),
    updatedAt: serverTimestamp(),
  });
}

export async function loadEmailLogs(maxCount = 200): Promise<EmailLogRecord[]> {
  try {
    const q = query(
      collection(db, 'emailLogs'),
      orderBy('createdAt', 'desc'),
      limit(maxCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<EmailLogRecord, 'id'>),
    }));
  } catch {
    try {
      const snap = await getDocs(query(collection(db, 'emailLogs'), limit(maxCount)));
      return snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<EmailLogRecord, 'id'>),
        }))
        .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
    } catch {
      return [];
    }
  }
}

export async function syncWebhookStatusesToLogs(
  logs: EmailLogRecord[],
  webhookUpdates: EmailProviderStatus['recentWebhookUpdates']
): Promise<number> {
  if (!webhookUpdates?.length || !logs.length) return 0;
  let updatedCount = 0;
  const byMsgId = new Map(webhookUpdates.map((u) => [u.messageId, u]));
  for (const log of logs) {
    if (!log.providerMessageId) continue;
    const upd = byMsgId.get(log.providerMessageId);
    if (!upd) continue;
    if (log.status === upd.status) continue;
    // Upgrade accepted -> delivered / bounced / failed
    if (log.status === 'accepted' || log.status === 'queued') {
      try {
        await updateDoc(doc(db, 'emailLogs', log.id), {
          status: upd.status,
          errorReason: upd.reason || log.errorReason || '',
          updatedAtIso: upd.timestampIso || new Date().toISOString(),
        });
        updatedCount += 1;
      } catch {
        // Non-fatal
      }
    }
  }
  return updatedCount;
}

export async function previewEmailTemplate(params: {
  event: EmailEventKey | 'test_ping';
  vars: EmailTemplateVarsInput;
  override?: { subject?: string; bodyText?: string; ctaLabel?: string };
}): Promise<{ subject: string; html: string; text: string } | null> {
  try {
    const res = await fetch('/api/email/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    return (await res.json()) as { subject: string; html: string; text: string };
  } catch {
    return null;
  }
}

function sanitizeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
}

export interface TriggerEmailResult {
  success: boolean;
  status: EmailDeliveryStatus;
  eventId: string;
  detail: string;
  deduplicated?: boolean;
  provider?: 'resend' | 'smtp' | 'none';
}

export async function triggerLifecycleEmail(params: {
  event: EmailEventKey;
  eventId?: string;
  orderNumber?: string;
  recipientEmail: string;
  customerName: string;
  vars: EmailTemplateVarsInput;
  forceResend?: boolean;
  isAdminCaller?: boolean;
  performedBy?: string;
  settingsOverride?: EmailAutomationSettings;
}): Promise<TriggerEmailResult> {
  const cleanEmail = (params.recipientEmail || '').trim();
  const safeOrderNum = (params.orderNumber || params.vars.orderNumber || '').trim();
  const eventId = sanitizeDocId(
    params.eventId ||
      (safeOrderNum ? `${params.event}_${safeOrderNum}` : `${params.event}_${cleanEmail}`)
  );
  const nowIso = new Date().toISOString();

  if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
    return {
      success: false,
      status: 'skipped',
      eventId,
      detail: 'No valid customer email address available.',
    };
  }

  let settings = params.settingsOverride || DEFAULT_EMAIL_AUTOMATION_SETTINGS;
  if (params.isAdminCaller && !params.settingsOverride) {
    settings = await loadEmailSettings();
  }

  const tpl = settings.templates[params.event] || DEFAULT_EMAIL_AUTOMATION_SETTINGS.templates[params.event];

  if (!params.forceResend && (!settings.masterEnabled || !tpl.enabled)) {
    return {
      success: false,
      status: 'skipped',
      eventId,
      detail: `Email automation disabled for ${params.event}.`,
    };
  }

  // Admin-only duplicate guard directly against Firestore (customers rely on server idempotency cache)
  if (params.isAdminCaller && !params.forceResend) {
    try {
      const existing = await getDoc(doc(db, 'emailLogs', eventId));
      if (existing.exists()) {
        const st = existing.data()?.status as EmailDeliveryStatus | undefined;
        if (st === 'accepted' || st === 'delivered') {
          return {
            success: true,
            status: st,
            eventId,
            deduplicated: true,
            detail: 'Email already sent for this milestone (duplicate suppressed).',
          };
        }
      }
    } catch {
      // Proceed to server check
    }
  }

  let apiRes: {
    success?: boolean;
    status?: EmailDeliveryStatus;
    provider?: 'resend' | 'smtp' | 'none';
    messageId?: string;
    attempts?: number;
    detail?: string;
    subject?: string;
    deduplicated?: boolean;
    timestampIso?: string;
  };

  try {
    const response = await fetch('/api/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: params.event,
        eventId,
        to: cleanEmail,
        forceResend: Boolean(params.forceResend),
        senderName: settings.senderName,
        replyTo: settings.replyToEmail,
        vars: {
          ...params.vars,
          customerEmail: cleanEmail,
          customerName: params.customerName || params.vars.customerName || 'Valued Client',
          orderNumber: safeOrderNum || params.vars.orderNumber,
          supportEmail: settings.replyToEmail,
          supportPhone: settings.supportPhone,
        },
        override: params.isAdminCaller
          ? {
              subject: tpl.subject,
              bodyText: tpl.bodyText,
              ctaLabel: tpl.ctaLabel,
            }
          : undefined,
      }),
    });
    apiRes = (await response.json().catch(() => ({}))) as typeof apiRes;
  } catch (err) {
    apiRes = {
      success: false,
      status: 'failed',
      provider: 'none',
      attempts: 1,
      detail: err instanceof Error ? err.message.slice(0, 180) : 'Could not reach email service.',
    };
  }

  const finalStatus: EmailDeliveryStatus = apiRes.status || 'failed';
  const finalProvider = apiRes.provider || 'none';
  const finalAttempts = Math.max(0, Number(apiRes.attempts || 1));
  const finalSubject = String(apiRes.subject || tpl.subject).slice(0, 200);
  const logPayload = {
    eventId,
    eventType: params.event,
    orderNumber: safeOrderNum,
    recipient: cleanEmail.slice(0, 120),
    customerName: (params.customerName || 'Valued Client').slice(0, 80),
    subject: finalSubject,
    status: finalStatus,
    provider: finalProvider,
    providerMessageId: apiRes.messageId || '',
    attempts: finalAttempts,
    errorReason: finalStatus === 'accepted' || finalStatus === 'delivered' ? '' : String(apiRes.detail || '').slice(0, 300),
    sentBy: (params.performedBy || 'system').slice(0, 120),
    createdAtIso: nowIso,
    updatedAtIso: apiRes.timestampIso || nowIso,
    createdAt: serverTimestamp(),
  };

  try {
    if (params.isAdminCaller) {
      const ref = doc(db, 'emailLogs', eventId);
      const existing = await getDoc(ref);
      if (existing.exists()) {
        await updateDoc(ref, {
          status: finalStatus,
          provider: finalProvider,
          providerMessageId: apiRes.messageId || existing.data()?.providerMessageId || '',
          attempts: Math.min(20, Number(existing.data()?.attempts || 0) + Math.max(1, finalAttempts)),
          errorReason: logPayload.errorReason,
          sentBy: logPayload.sentBy,
          updatedAtIso: logPayload.updatedAtIso,
        });
      } else {
        await setDoc(ref, logPayload);
      }
    } else {
      await setDoc(doc(db, 'emailLogs', eventId), logPayload);
    }
  } catch {
    // Do not block checkout/order flow if audit log write already exists or fails
  }

  return {
    success: Boolean(apiRes.success),
    status: finalStatus,
    eventId,
    detail: String(apiRes.detail || 'Processed'),
    deduplicated: Boolean(apiRes.deduplicated),
    provider: finalProvider,
  };
}

export async function sendWelcomeEmailOnce(user: {
  uid: string;
  email: string | null;
  displayName: string | null;
}): Promise<void> {
  if (!user?.uid || !user?.email) return;
  try {
    const sentinelRef = doc(db, 'registeredUsers', user.uid);
    const snap = await getDoc(sentinelRef);
    if (snap.exists() && snap.data()?.welcomeEmailSent) {
      return;
    }

    // Reserve sentinel first to prevent duplicate sends across rapid auth events
    await setDoc(
      sentinelRef,
      {
        uid: user.uid,
        email: user.email.slice(0, 120),
        welcomeEmailSent: true,
        marketingOptOut: false,
      },
      { merge: true }
    );

    const origin = getPublicSiteOrigin();
    await triggerLifecycleEmail({
      event: 'customer_welcome',
      eventId: sanitizeDocId(`customer_welcome_${user.uid}`),
      recipientEmail: user.email,
      customerName: user.displayName || user.email.split('@')[0] || 'Valued Client',
      vars: {
        customerName: user.displayName || user.email.split('@')[0] || 'Valued Client',
        customerEmail: user.email,
        siteUrl: origin,
        accountUrl: `${origin}/#account`,
      },
      performedBy: 'registration_trigger',
    });
  } catch {
    // Non-fatal; never interfere with customer login
  }
}

export async function sendTestEmail(params: {
  to: string;
  settings: EmailAutomationSettings;
  performedBy: string;
}): Promise<TriggerEmailResult> {
  const nowIso = new Date().toISOString();
  const eventId = sanitizeDocId(`test_ping_${Date.now()}`);
  try {
    const res = await fetch('/api/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'test_ping',
        eventId,
        to: params.to.trim(),
        forceResend: true,
        senderName: params.settings.senderName,
        replyTo: params.settings.replyToEmail,
        vars: {
          customerName: 'Master Admin',
          siteUrl: getPublicSiteOrigin(params.settings),
          supportEmail: params.settings.replyToEmail,
          supportPhone: params.settings.supportPhone,
        },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      status?: EmailDeliveryStatus;
      provider?: 'resend' | 'smtp' | 'none';
      messageId?: string;
      attempts?: number;
      detail?: string;
      subject?: string;
    };
    const finalStatus: EmailDeliveryStatus = data.status || 'failed';
    try {
      await setDoc(doc(db, 'emailLogs', eventId), {
        eventId,
        eventType: 'test_ping',
        orderNumber: '',
        recipient: params.to.trim().slice(0, 120),
        customerName: 'Master Admin',
        subject: String(data.subject || 'Test Email').slice(0, 200),
        status: finalStatus,
        provider: data.provider || 'none',
        providerMessageId: data.messageId || '',
        attempts: Math.max(0, Number(data.attempts || 1)),
        errorReason: data.success ? '' : String(data.detail || '').slice(0, 300),
        sentBy: params.performedBy.slice(0, 120),
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal
    }
    return {
      success: Boolean(data.success),
      status: finalStatus,
      eventId,
      detail: String(data.detail || 'Test completed.'),
      provider: data.provider,
    };
  } catch (err) {
    return {
      success: false,
      status: 'failed',
      eventId,
      detail: err instanceof Error ? err.message : 'Unable to send test email.',
    };
  }
}

export async function runDueFeedbackReminders(params: {
  orders: OrderRecord[];
  feedbackList: CustomerFeedbackRecord[];
  logs: EmailLogRecord[];
  settings: EmailAutomationSettings;
  performedBy: string;
}): Promise<{ sent: number; skipped: number; eligible: number; failed: number }> {
  const { orders, feedbackList, logs, settings, performedBy } = params;
  const feedbackOrderSet = new Set(feedbackList.map((f) => f.orderNumber));
  const alreadySentSet = new Set(
    logs
      .filter(
        (l) =>
          l.eventType === 'feedback_followup' &&
          (l.status === 'accepted' || l.status === 'delivered')
      )
      .map((l) => l.orderNumber)
  );
  const delayMs = Math.max(1, Number(settings.feedbackDelayDays || 3)) * 24 * 60 * 60 * 1000;
  const now = Date.now();

  let eligible = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const order of orders) {
    if (order.status !== 'delivered') continue;
    if (!order.customerEmail) {
      skipped += 1;
      continue;
    }
    if (feedbackOrderSet.has(order.orderNumber)) {
      skipped += 1;
      continue;
    }
    if (alreadySentSet.has(order.orderNumber)) {
      skipped += 1;
      continue;
    }
    // Skip orders with pending complaints/returns
    if (order.returnStatus && order.returnStatus !== 'none') {
      skipped += 1;
      continue;
    }

    // Determine confirmed delivery timestamp
    let deliveredMs = order.deliveredAt?.toMillis?.() || 0;
    if (!deliveredMs && order.deliveryDate) {
      const parsed = Date.parse(order.deliveryDate);
      if (Number.isFinite(parsed)) deliveredMs = parsed;
    }
    if (!deliveredMs || now - deliveredMs < delayMs) {
      skipped += 1;
      continue;
    }

    // Honour marketing/follow-up opt-out preference on registered user doc
    if (order.customerUid && !order.isGuest) {
      try {
        const regSnap = await getDoc(doc(db, 'registeredUsers', order.customerUid));
        if (regSnap.exists() && regSnap.data()?.marketingOptOut === true) {
          skipped += 1;
          continue;
        }
      } catch {
        // Proceed if sentinel not created yet
      }
    }

    eligible += 1;
    const res = await triggerLifecycleEmail({
      event: 'feedback_followup',
      eventId: sanitizeDocId(`feedback_followup_${order.orderNumber}`),
      orderNumber: order.orderNumber,
      recipientEmail: order.customerEmail,
      customerName: order.customerName,
      vars: buildOrderEmailVars(order, settings),
      isAdminCaller: true,
      performedBy,
      settingsOverride: settings,
    });
    if (res.success && !res.deduplicated) sent += 1;
    else if (res.deduplicated || res.status === 'skipped') skipped += 1;
    else failed += 1;
  }

  return { eligible, sent, skipped, failed };
}

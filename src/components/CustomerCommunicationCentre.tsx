import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  Mail,
  MessageSquareHeart,
  Monitor,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings,
  Smartphone,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { auth, db } from '../lib/firebase';
import { recordOrderActivity } from '../lib/orderActivities';
import { detectReviewLanguage } from '../lib/reviews';
import {
  buildOrderEmailVars,
  EmailProviderStatus,
  fetchEmailProviderStatus,
  loadEmailLogs,
  loadEmailSettings,
  previewEmailTemplate,
  runDueFeedbackReminders,
  saveEmailSettings,
  sendTestEmail,
  syncWebhookStatusesToLogs,
  triggerLifecycleEmail,
} from '../lib/emailAutomation';
import {
  CustomerFeedbackRecord,
  DEFAULT_EMAIL_AUTOMATION_SETTINGS,
  EMAIL_EVENT_LABELS,
  EmailAutomationSettings,
  EmailDeliveryStatus,
  EmailEventKey,
  EmailLogRecord,
  OrderRecord,
} from '../types';

interface CustomerCommunicationCentreProps {
  orders: OrderRecord[];
  adminEmail: string;
}

type CommTab = 'overview' | 'timelines' | 'feedback' | 'settings';

const ORDER_LIFECYCLE_EVENTS: EmailEventKey[] = [
  'order_confirmation',
  'payment_confirmation',
  'order_processing',
  'order_packed',
  'order_dispatched',
  'out_for_delivery',
  'order_delivered',
  'feedback_followup',
];

const ALL_EVENTS: EmailEventKey[] = [
  'customer_welcome',
  ...ORDER_LIFECYCLE_EVENTS,
  'lunchtime_checkin',
  'festival_wishes',
];

const STATUS_BADGE: Record<EmailDeliveryStatus, { label: string; cls: string }> = {
  queued: { label: 'Queued', cls: 'bg-[#F5EFE2] text-[#7A5B22] border-[#E0CFA8]' },
  accepted: { label: 'Accepted', cls: 'bg-[#EEF4F8] text-[#1D4E6E] border-[#C3D8E6]' },
  delivered: { label: 'Delivered', cls: 'bg-[#EEF6EE] text-[#1E5631] border-[#BBD9BE]' },
  bounced: { label: 'Bounced', cls: 'bg-[#FDF2F2] text-[#8E2A2A] border-[#E8BDBD]' },
  failed: { label: 'Failed', cls: 'bg-[#FDF2F2] text-[#8E2A2A] border-[#E8BDBD]' },
  skipped: { label: 'Skipped', cls: 'bg-[#F2F1EE] text-[#5A554E] border-[#D8D4CC]' },
  not_configured: { label: 'Not Configured', cls: 'bg-[#FDF6E9] text-[#8A5A1A] border-[#E5CCA2]' },
};

function formatDateTime(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

export function CustomerCommunicationCentre({
  orders,
  adminEmail,
}: CustomerCommunicationCentreProps) {
  const [tab, setTab] = useState<CommTab>('overview');
  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState<EmailLogRecord[]>([]);
  const [feedbackList, setFeedbackList] = useState<CustomerFeedbackRecord[]>([]);
  const [settings, setSettings] = useState<EmailAutomationSettings>(
    DEFAULT_EMAIL_AUTOMATION_SETTINGS
  );
  const [providerStatus, setProviderStatus] = useState<EmailProviderStatus | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);

  // Filters & search
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EmailDeliveryStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [runningReminders, setRunningReminders] = useState(false);

  // Timeline selection
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string>('');

  // Template studio & preview
  const [activeTemplateEvent, setActiveTemplateEvent] =
    useState<EmailEventKey>('order_confirmation');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [previewSubject, setPreviewSubject] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewModalHtml, setPreviewModalHtml] = useState<string | null>(null);
  const [previewModalTitle, setPreviewModalTitle] = useState<string>('');
  const [testEmailTo, setTestEmailTo] = useState(adminEmail || '');
  const [savingSettings, setSavingSettings] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  // Lunchtime (2-3 PM IST) & Festival Wishes Broadcast
  const [broadcastEvent, setBroadcastEvent] = useState<'lunchtime_checkin' | 'festival_wishes'>('lunchtime_checkin');
  const [festivalName, setFestivalName] = useState('Diwali');
  const [subscriberEmails, setSubscriberEmails] = useState<Array<{ email: string; name?: string }>>([]);
  const [lunchStatus, setLunchStatus] = useState<{
    isLunchtimeWindow: boolean;
    istTimeLabel: string;
    windowLabel: string;
  } | null>(null);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const uniqueCustomerRecipients = useMemo(() => {
    const map = new Map<string, { email: string; name?: string }>();
    for (const o of orders) {
      const em = String(o.customerEmail || '').trim().toLowerCase();
      if (em && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) && !map.has(em)) {
        map.set(em, { email: em, name: o.customerName || 'Valued Patron' });
      }
    }
    for (const s of subscriberEmails) {
      const em = String(s.email || '').trim().toLowerCase();
      if (em && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) && !map.has(em)) {
        map.set(em, { email: em, name: s.name || 'Valued Patron' });
      }
    }
    return Array.from(map.values());
  }, [orders, subscriberEmails]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [statusData, loadedSettings, loadedLogs, fbSnap, subSnap, lunchRes] = await Promise.all([
        fetchEmailProviderStatus(),
        loadEmailSettings(),
        loadEmailLogs(250),
        getDocs(query(collection(db, 'customerFeedback'), orderBy('createdAt', 'desc'), limit(100))).catch(
          () => getDocs(query(collection(db, 'customerFeedback'), limit(100)))
        ),
        getDocs(query(collection(db, 'newsletterSubscribers'), limit(200))).catch(() => null),
        fetch('/api/email/lunchtime-status').then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);

      if (lunchRes && typeof lunchRes.istTimeLabel === 'string') {
        setLunchStatus(lunchRes);
      }
      if (subSnap) {
        setSubscriberEmails(
          subSnap.docs
            .map((d) => {
              const data = d.data() as { email?: string; name?: string };
              return { email: String(data.email || '').trim().toLowerCase(), name: data.name };
            })
            .filter((x) => Boolean(x.email))
        );
      }

      setProviderStatus(statusData);
      setSettings(loadedSettings);

      let nextLogs = loadedLogs;
      if (statusData?.recentWebhookUpdates?.length) {
        const updated = await syncWebhookStatusesToLogs(
          loadedLogs,
          statusData.recentWebhookUpdates
        );
        if (updated > 0) {
          nextLogs = await loadEmailLogs(250);
        }
      }
      setLogs(nextLogs);

      const fbRows: CustomerFeedbackRecord[] = fbSnap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CustomerFeedbackRecord, 'id'>),
        }))
        .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
      setFeedbackList(fbRows);
    } catch {
      setBanner({ type: 'err', text: 'Could not refresh email communication data.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedOrderNumber && orders.length > 0) {
      setSelectedOrderNumber(orders[0].orderNumber);
    }
  }, [orders, selectedOrderNumber]);

  const refreshPreview = useCallback(
    async (eventKey: EmailEventKey, currentSettings: EmailAutomationSettings) => {
      setPreviewLoading(true);
      const sampleOrder = orders[0];
      const vars = sampleOrder
        ? buildOrderEmailVars(sampleOrder, currentSettings)
        : {
            customerName: 'Ananya Sharma',
            orderNumber: 'BC-102408',
            orderDate: '24 Dec 2026',
            orderTotal: 4850,
            itemsSummary: 'Royal Bridal Kundan Jhumka (Antique Gold) × 1',
            paymentStatus: 'Paid (Verified)',
            paymentMethod: 'Razorpay Online Payment',
            paymentRef: 'pay_PxDemo987654',
            courierName: 'Delhivery Express',
            awbNumber: 'DLV99482716',
            dispatchDate: '25 Dec 2026',
            deliveryDate: '28 Dec 2026',
            deliveryAddress: '14 Mall Road, Amritsar, 143001',
            supportEmail: currentSettings.replyToEmail,
            supportPhone: currentSettings.supportPhone,
          };
      const tpl = currentSettings.templates[eventKey];
      const rendered = await previewEmailTemplate({
        event: eventKey,
        vars,
        override: tpl
          ? { subject: tpl.subject, bodyText: tpl.bodyText, ctaLabel: tpl.ctaLabel }
          : undefined,
      });
      if (rendered) {
        setPreviewHtml(rendered.html);
        setPreviewSubject(rendered.subject);
      }
      setPreviewLoading(false);
    },
    [orders]
  );

  useEffect(() => {
    if (tab === 'settings') {
      void refreshPreview(activeTemplateEvent, settings);
    }
  }, [tab, activeTemplateEvent, refreshPreview]);

  // KPIs
  const stats = useMemo(() => {
    const countBy = (fn: (l: EmailLogRecord) => boolean) => logs.filter(fn).length;
    return {
      totalSent: countBy((l) => l.status === 'accepted' || l.status === 'delivered'),
      successful: countBy((l) => l.status === 'delivered'),
      failed: countBy((l) => l.status === 'failed' || l.status === 'bounced'),
      pending: countBy(
        (l) => l.status === 'queued' || l.status === 'not_configured' || l.status === 'skipped'
      ),
      registration: countBy(
        (l) => l.eventType === 'customer_welcome' && (l.status === 'accepted' || l.status === 'delivered')
      ),
      orderConfirm: countBy(
        (l) => l.eventType === 'order_confirmation' && (l.status === 'accepted' || l.status === 'delivered')
      ),
      payment: countBy(
        (l) => l.eventType === 'payment_confirmation' && (l.status === 'accepted' || l.status === 'delivered')
      ),
      dispatch: countBy(
        (l) => l.eventType === 'order_dispatched' && (l.status === 'accepted' || l.status === 'delivered')
      ),
      delivery: countBy(
        (l) => l.eventType === 'order_delivered' && (l.status === 'accepted' || l.status === 'delivered')
      ),
      feedbackReceived: feedbackList.length,
    };
  }, [logs, feedbackList]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((l) => {
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (l.orderNumber || '').toLowerCase().includes(q) ||
        (l.recipient || '').toLowerCase().includes(q) ||
        (l.customerName || '').toLowerCase().includes(q) ||
        (l.eventType || '').toLowerCase().includes(q)
      );
    });
  }, [logs, searchQuery, statusFilter]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.orderNumber === selectedOrderNumber) || null,
    [orders, selectedOrderNumber]
  );

  const handleSendForOrder = async (
    order: OrderRecord,
    eventKey: EmailEventKey,
    forceResend: boolean
  ) => {
    if (!order.customerEmail) {
      setBanner({ type: 'err', text: `Order ${order.orderNumber} has no customer email address.` });
      return;
    }
    const key = `${order.orderNumber}_${eventKey}`;
    setBusyId(key);
    setBanner(null);
    const res = await triggerLifecycleEmail({
      event: eventKey,
      eventId: `${eventKey}_${order.orderNumber}`,
      orderNumber: order.orderNumber,
      recipientEmail: order.customerEmail,
      customerName: order.customerName,
      vars: buildOrderEmailVars(order, settings),
      forceResend,
      isAdminCaller: true,
      performedBy: adminEmail || 'master_admin',
      settingsOverride: settings,
    });
    if (res.success || res.deduplicated) {
      await recordOrderActivity({
        orderId: order.id,
        orderNumber: order.orderNumber,
        action: eventKey === 'order_dispatched' ? 'tracking_shared' : 'status_changed',
        title: `${forceResend ? 'Resent' : 'Sent'}: ${EMAIL_EVENT_LABELS[eventKey].title}`,
        detail: `${order.customerEmail} · Status: ${res.status}${res.deduplicated ? ' (duplicate suppressed)' : ''}`,
        performedBy: adminEmail || 'master_admin',
      });
      setBanner({ type: 'ok', text: `${EMAIL_EVENT_LABELS[eventKey].title}: ${res.detail}` });
    } else {
      setBanner({ type: res.status === 'not_configured' ? 'info' : 'err', text: res.detail });
    }
    setBusyId(null);
    await loadAll();
  };

  const handleRetryLog = async (log: EmailLogRecord) => {
    if (log.eventType === 'test_ping') return;
    const order = orders.find((o) => o.orderNumber === log.orderNumber);
    setBusyId(log.id);
    setBanner(null);
    const res = await triggerLifecycleEmail({
      event: log.eventType,
      eventId: log.eventId,
      orderNumber: log.orderNumber,
      recipientEmail: log.recipient,
      customerName: log.customerName,
      vars: order
        ? buildOrderEmailVars(order, settings)
        : {
            customerName: log.customerName,
            customerEmail: log.recipient,
            orderNumber: log.orderNumber,
          },
      forceResend: true,
      isAdminCaller: true,
      performedBy: adminEmail || 'master_admin',
      settingsOverride: settings,
    });
    if (order) {
      await recordOrderActivity({
        orderId: order.id,
        orderNumber: order.orderNumber,
        action: 'status_changed',
        title: `Manual Email Resend (${log.eventType})`,
        detail: `${log.recipient} · Result: ${res.status} — ${res.detail}`,
        performedBy: adminEmail || 'master_admin',
      });
    }
    setBanner({
      type: res.success ? 'ok' : res.status === 'not_configured' ? 'info' : 'err',
      text: res.detail,
    });
    setBusyId(null);
    await loadAll();
  };

  const handleOpenTemplateModal = async (eventKey: EmailEventKey | 'test_ping', log?: EmailLogRecord) => {
    const sampleOrder = log?.orderNumber
      ? orders.find((o) => o.orderNumber === log.orderNumber)
      : orders[0];
    const vars = sampleOrder
      ? buildOrderEmailVars(sampleOrder, settings)
      : {
          customerName: log?.customerName || 'Ananya Sharma',
          orderNumber: log?.orderNumber || 'BC-102408',
          supportEmail: settings.replyToEmail,
          supportPhone: settings.supportPhone,
        };
    const tpl = eventKey !== 'test_ping' ? settings.templates[eventKey] : undefined;
    const rendered = await previewEmailTemplate({
      event: eventKey,
      vars,
      override: tpl
        ? { subject: tpl.subject, bodyText: tpl.bodyText, ctaLabel: tpl.ctaLabel }
        : undefined,
    });
    if (rendered) {
      setPreviewModalTitle(rendered.subject);
      setPreviewModalHtml(rendered.html);
    }
  };

  const handleRunFeedbackSweep = async () => {
    setRunningReminders(true);
    setBanner(null);
    const result = await runDueFeedbackReminders({
      orders,
      feedbackList,
      logs,
      settings,
      performedBy: adminEmail || 'master_admin',
    });
    setBanner({
      type: result.failed > 0 ? 'info' : 'ok',
      text: `Feedback reminder sweep complete: ${result.eligible} eligible, ${result.sent} sent, ${result.skipped} skipped, ${result.failed} failed.`,
    });
    setRunningReminders(false);
    await loadAll();
  };

  const handleApproveFeedback = async (fb: CustomerFeedbackRecord) => {
    if (!fb.publishConsent) {
      setBanner({
        type: 'err',
        text: 'Cannot publish feedback publicly without explicit customer consent.',
      });
      return;
    }
    setBusyId(fb.id);
    try {
      const reviewComment = (fb.lovedMost || fb.suggestions || 'Loved my Bawa & Co. jewellery!').slice(0, 1500);
      const nowIso = new Date().toISOString();
      const reviewPayload: Record<string, unknown> = {
        customerId: fb.orderNumber,
        authorUid: 'verified_order_feedback',
        authorName: fb.customerName.slice(0, 60),
        productId: fb.orderNumber,
        productName: `Order ${fb.orderNumber}`,
        orderNumber: fb.orderNumber,
        rating: Math.max(1, Math.min(5, Math.round(Number(fb.overallRating) || 5))),
        comment: reviewComment,
        reviewLanguage: detectReviewLanguage(reviewComment),
        moderationStatus: 'approved',
        mediaModerationStatus: fb.photoUrl ? 'approved' : 'none',
        verifiedBuyer: true,
        helpfulCount: 0,
        reportedCount: 0,
        moderatedBy: adminEmail || 'master_admin',
        moderatedAtIso: nowIso,
        hidden: false,
        createdAt: serverTimestamp(),
      };
      if (fb.photoUrl) {
        reviewPayload.photoUrl = fb.photoUrl;
        reviewPayload.mediaUrls = [fb.photoUrl];
      }
      const reviewRef = await addDoc(collection(db, 'reviews'), reviewPayload);
      await updateDoc(doc(db, 'customerFeedback', fb.id), {
        moderationStatus: 'approved',
        publishedReviewId: reviewRef.id,
      });
      setBanner({
        type: 'ok',
        text: `Feedback for ${fb.orderNumber} approved and published to boutique reviews.`,
      });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to publish review.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleArchiveFeedback = async (fb: CustomerFeedbackRecord) => {
    setBusyId(fb.id);
    try {
      await updateDoc(doc(db, 'customerFeedback', fb.id), {
        moderationStatus: 'archived',
      });
      await loadAll();
    } catch {
      setBanner({ type: 'err', text: 'Failed to archive feedback.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    setBanner(null);
    try {
      await saveEmailSettings(settings, adminEmail || 'master_admin');
      setBanner({ type: 'ok', text: 'Email automation settings and templates saved.' });
      await refreshPreview(activeTemplateEvent, settings);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save email settings.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendTest = async () => {
    if (!testEmailTo.trim()) return;
    setSendingTest(true);
    setBanner(null);
    const res = await sendTestEmail({
      to: testEmailTo.trim(),
      settings,
      performedBy: adminEmail || 'master_admin',
    });
    setBanner({
      type: res.success ? 'ok' : res.status === 'not_configured' ? 'info' : 'err',
      text: res.detail,
    });
    setSendingTest(false);
    await loadAll();
  };

  const handleSendBroadcast = async () => {
    if (uniqueCustomerRecipients.length === 0) {
      setBanner({ type: 'info', text: 'No customer emails found in orders or subscribers yet.' });
      return;
    }
    setSendingBroadcast(true);
    setBanner(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setBanner({ type: 'err', text: 'Please sign in as admin to send customer broadcasts.' });
        return;
      }
      const res = await fetch('/api/email/send-broadcast', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          event: broadcastEvent,
          festivalName: broadcastEvent === 'festival_wishes' ? festivalName.trim() || 'this festival' : undefined,
          recipients: uniqueCustomerRecipients.slice(0, 200),
          siteUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
          override: settings.templates[broadcastEvent]
            ? {
                subject: settings.templates[broadcastEvent].subject,
                bodyText: settings.templates[broadcastEvent].bodyText,
              }
            : undefined,
        }),
      });
      const data = (await res.json()) as {
        sent?: number;
        skipped?: number;
        failed?: number;
        error?: string;
        detail?: string;
      };
      if (!res.ok) {
        setBanner({ type: 'err', text: data.error || data.detail || 'Broadcast request failed.' });
        return;
      }
      setBanner({
        type: (data.sent || 0) > 0 ? 'ok' : 'info',
        text: `Broadcast complete — Sent: ${data.sent || 0}, Skipped: ${data.skipped || 0}, Failed: ${data.failed || 0}.${
          (data.sent || 0) === 0 && !providerStatus?.configured
            ? ' Configure RESEND_API_KEY or SMTP credentials on the server for live email dispatch.'
            : ''
        }`,
      });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to send broadcast email.',
      });
    } finally {
      setSendingBroadcast(false);
    }
  };

  const updateTemplateField = (
    eventKey: EmailEventKey,
    patch: Partial<EmailAutomationSettings['templates'][EmailEventKey]>
  ) => {
    setSettings((prev) => ({
      ...prev,
      templates: {
        ...prev.templates,
        [eventKey]: {
          ...prev.templates[eventKey],
          ...patch,
        },
      },
    }));
  };

  return (
    <div className="space-y-5 text-[#1D1917]">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#DDD8CF] pb-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.24em] text-[#8A6D3B] font-medium">
            Bawa &amp; Co. · Maison Aurelle
          </p>
          <h2 className="font-serif text-2xl sm:text-3xl text-[#5C1D24] tracking-wide">
            CUSTOMER COMMUNICATION CENTRE
          </h2>
          <p className="text-xs text-[#5A554E] mt-1">
            Automated lifecycle emails, delivery tracking, post-delivery feedback moderation, and template studio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-3 py-1.5 text-[11px] uppercase tracking-[0.12em] border ${
              providerStatus?.configured
                ? 'bg-[#EEF6EE] text-[#1E5631] border-[#BBD9BE]'
                : 'bg-[#FDF6E9] text-[#8A5A1A] border-[#E5CCA2]'
            }`}
          >
            {providerStatus?.configured
              ? `Provider: ${providerStatus.provider.toUpperCase()} Ready`
              : 'Provider: Not Configured'}
          </span>

          <button
            type="button"
            onClick={handleRunFeedbackSweep}
            disabled={runningReminders}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#5C1D24] text-[#5C1D24] text-[11px] uppercase tracking-[0.1em] hover:bg-[#5C1D24] hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
          >
            {runningReminders ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5" />}
            Send Due {settings.feedbackDelayDays}-Day Follow-Ups
          </button>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#CFCBC4] bg-white text-[11px] uppercase tracking-[0.1em] hover:border-[#1D1917] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-start justify-between gap-3 p-3.5 border text-xs ${
            banner.type === 'ok'
              ? 'bg-[#EEF6EE] border-[#BBD9BE] text-[#1E5631]'
              : banner.type === 'info'
                ? 'bg-[#FDF6E9] border-[#E5CCA2] text-[#8A5A1A]'
                : 'bg-[#FDF2F2] border-[#E8BDBD] text-[#8E2A2A]'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-[#DDD8CF] pb-3">
        {(
          [
            { id: 'overview', label: 'Overview & History', icon: Mail },
            { id: 'timelines', label: 'Order Email Timelines', icon: Send },
            {
              id: 'feedback',
              label: `Feedback Inbox (${feedbackList.filter((f) => f.moderationStatus === 'pending').length})`,
              icon: MessageSquareHeart,
            },
            { id: 'settings', label: 'Settings & Templates', icon: Settings },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 px-4 py-2 text-[11px] uppercase tracking-[0.14em] border transition-colors cursor-pointer ${
              tab === id
                ? 'bg-[#5C1D24] text-[#F8F2E7] border-[#5C1D24]'
                : 'bg-white text-[#4A413B] border-[#CFCBC4] hover:border-[#5C1D24]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* OVERVIEW & HISTORY */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Total Sent / Accepted', value: stats.totalSent, accent: 'border-l-[#1D4E6E]' },
              { label: 'Confirmed Delivered', value: stats.successful, accent: 'border-l-[#1E5631]' },
              { label: 'Failed / Bounced', value: stats.failed, accent: 'border-l-[#8E2A2A]' },
              { label: 'Pending / Skipped', value: stats.pending, accent: 'border-l-[#8A6D3B]' },
              { label: 'Feedback Received', value: stats.feedbackReceived, accent: 'border-l-[#5C1D24]' },
              { label: 'Registration Welcome', value: stats.registration, accent: 'border-l-[#8A6D3B]' },
              { label: 'Order Confirmations', value: stats.orderConfirm, accent: 'border-l-[#5C1D24]' },
              { label: 'Payment Receipts', value: stats.payment, accent: 'border-l-[#1E5631]' },
              { label: 'Dispatch Emails', value: stats.dispatch, accent: 'border-l-[#1D4E6E]' },
              { label: 'Delivery Emails', value: stats.delivery, accent: 'border-l-[#5C1D24]' },
            ].map((card) => (
              <div
                key={card.label}
                className={`bg-white border border-[#DDD8CF] border-l-2 ${card.accent} px-4 py-3`}
              >
                <p className="text-[10px] uppercase tracking-[0.14em] text-[#7A6B5D]">
                  {card.label}
                </p>
                <p className="font-serif text-2xl text-[#1D1917] mt-1">{card.value}</p>
              </div>
            ))}
          </div>

          {/* Lunchtime (2-3 PM IST) & Concise Festival Wishes Broadcast */}
          <div className="bg-[#FAF6EE] border border-[#DDD8CF] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E2D9CB] pb-3">
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-[#8A6D3B] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  Personal Patron Outreach · Signed by Ankush Kumar Bawa, CEO
                </p>
                <h3 className="font-serif text-lg text-[#5C1D24] mt-0.5">
                  Lunchtime Check-In (2–3 PM IST) &amp; Festival Wishes
                </h3>
              </div>
              {lunchStatus && (
                <span
                  className={`px-3 py-1 text-[10px] uppercase tracking-[0.12em] border whitespace-nowrap ${
                    lunchStatus.isLunchtimeWindow
                      ? 'bg-[#EEF6EE] text-[#1E5631] border-[#BBD9BE]'
                      : 'bg-white text-[#5A554E] border-[#CFCBC4]'
                  }`}
                >
                  {lunchStatus.isLunchtimeWindow
                    ? `Live Lunch Window · ${lunchStatus.istTimeLabel}`
                    : `IST ${lunchStatus.istTimeLabel} · Window 2–3 PM`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <label className="md:col-span-4 block">
                <span className="block text-[10px] uppercase tracking-[0.14em] text-[#7A6B5D] mb-1">
                  Campaign Type
                </span>
                <select
                  value={broadcastEvent}
                  onChange={(e) =>
                    setBroadcastEvent(e.target.value as 'lunchtime_checkin' | 'festival_wishes')
                  }
                  className="w-full border border-[#CFCBC4] px-3 py-2 text-xs bg-white"
                >
                  <option value="lunchtime_checkin">
                    Lunchtime Check-In (2–3 PM IST) — Casual Scroll &amp; Feel-Good
                  </option>
                  <option value="festival_wishes">
                    Concise Festival Wishes — CEO Ankush Kumar Bawa
                  </option>
                </select>
              </label>

              {broadcastEvent === 'festival_wishes' && (
                <label className="md:col-span-3 block">
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-[#7A6B5D] mb-1">
                    Festival Name
                  </span>
                  <input
                    type="text"
                    value={festivalName}
                    onChange={(e) => setFestivalName(e.target.value.slice(0, 40))}
                    placeholder="Diwali, Lohri, Eid, Holi..."
                    className="w-full border border-[#CFCBC4] px-3 py-2 text-xs bg-white"
                  />
                </label>
              )}

              <div
                className={`${
                  broadcastEvent === 'festival_wishes' ? 'md:col-span-5' : 'md:col-span-8'
                } flex flex-wrap items-center justify-between md:justify-end gap-2.5`}
              >
                <span className="text-[11px] text-[#5A554E] tabular-nums">
                  Audience: <strong>{uniqueCustomerRecipients.length}</strong> unique customer
                  {uniqueCustomerRecipients.length === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTemplateEvent(broadcastEvent);
                    setTab('settings');
                  }}
                  className="px-3.5 py-2 border border-[#CFCBC4] bg-white text-[10px] uppercase tracking-[0.12em] hover:border-[#5C1D24] cursor-pointer"
                >
                  Edit / Preview Copy
                </button>
                <button
                  type="button"
                  disabled={sendingBroadcast || uniqueCustomerRecipients.length === 0}
                  onClick={() => void handleSendBroadcast()}
                  className="inline-flex items-center gap-1.5 bg-[#5C1D24] text-[#F8F2E7] px-4 py-2 text-[10px] uppercase tracking-[0.14em] hover:bg-[#46141A] disabled:opacity-50 cursor-pointer"
                >
                  {sendingBroadcast ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Send to All ({uniqueCustomerRecipients.length})
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#7A6B5D] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Order ID (BC-...), customer email, name, or event..."
                className="w-full pl-9 pr-3 py-2 border border-[#CFCBC4] bg-white text-xs focus:outline-none focus:border-[#5C1D24]"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | EmailDeliveryStatus)}
              className="border border-[#CFCBC4] bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#5C1D24]"
            >
              <option value="all">All Statuses</option>
              <option value="accepted">Accepted</option>
              <option value="delivered">Delivered</option>
              <option value="failed">Failed</option>
              <option value="bounced">Bounced</option>
              <option value="not_configured">Not Configured</option>
              <option value="skipped">Skipped</option>
              <option value="queued">Queued</option>
            </select>
          </div>

          <div className="bg-white border border-[#DDD8CF] overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[820px]">
              <thead className="bg-[#FAF6EE] border-b border-[#DDD8CF] text-[10px] uppercase tracking-[0.14em] text-[#5A554E]">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Order ID</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE3D7]">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#7A6B5D]">
                      {loading ? 'Loading email history...' : 'No email log records match your filter yet.'}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => {
                    const badge = STATUS_BADGE[log.status] || STATUS_BADGE.failed;
                    return (
                      <tr key={log.id} className="hover:bg-[#FBF8F3]">
                        <td className="px-4 py-3 whitespace-nowrap text-[#5A554E]">
                          {formatDateTime(log.updatedAtIso || log.createdAtIso)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[#1D1917]">
                          {log.orderNumber || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#1D1917]">
                            {log.eventType === 'test_ping'
                              ? 'Test Email'
                              : EMAIL_EVENT_LABELS[log.eventType]?.title || log.eventType}
                          </div>
                          {log.errorReason && (
                            <div className="text-[11px] text-[#8E2A2A] mt-0.5 max-w-[260px] truncate" title={log.errorReason}>
                              {log.errorReason}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-[#1D1917]">{log.recipient}</div>
                          <div className="text-[11px] text-[#7A6B5D]">{log.customerName}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-block px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] border ${badge.cls}`}>
                            {badge.label}
                          </span>
                          <div className="text-[10px] text-[#7A6B5D] mt-0.5">
                            Attempts: {log.attempts}
                          </div>
                        </td>
                        <td className="px-4 py-3 uppercase text-[10px] tracking-[0.1em] text-[#5A554E]">
                          {log.provider}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleOpenTemplateModal(log.eventType, log)}
                              className="p-1.5 border border-[#CFCBC4] hover:border-[#5C1D24] text-[#5C1D24] cursor-pointer"
                              title="Preview template"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {log.eventType !== 'test_ping' && (
                              <button
                                type="button"
                                disabled={busyId === log.id}
                                onClick={() => void handleRetryLog(log)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#5C1D24] text-[#5C1D24] text-[10px] uppercase tracking-[0.08em] hover:bg-[#5C1D24] hover:text-white disabled:opacity-50 cursor-pointer"
                              >
                                {busyId === log.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <RotateCcw className="w-3 h-3" />
                                )}
                                {log.status === 'failed' || log.status === 'bounced' ? 'Retry' : 'Resend'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ORDER EMAIL TIMELINES */}
      {tab === 'timelines' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-white border border-[#DDD8CF] max-h-[540px] overflow-y-auto divide-y divide-[#EAE3D7]">
            {orders.length === 0 ? (
              <p className="p-6 text-xs text-[#7A6B5D] text-center">No orders found yet.</p>
            ) : (
              orders.map((ord) => {
                const ordLogs = logs.filter((l) => l.orderNumber === ord.orderNumber);
                const sentCount = ordLogs.filter(
                  (l) => l.status === 'accepted' || l.status === 'delivered'
                ).length;
                const active = ord.orderNumber === selectedOrderNumber;
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => setSelectedOrderNumber(ord.orderNumber)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                      active ? 'bg-[#FAF6EE] border-l-4 border-l-[#5C1D24]' : 'hover:bg-[#FBF8F3]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[#1D1917]">
                        {ord.orderNumber}
                      </span>
                      <span className="text-[10px] uppercase tracking-[0.1em] text-[#8A6D3B]">
                        {sentCount}/8 Sent
                      </span>
                    </div>
                    <p className="text-xs text-[#4A413B] mt-0.5 truncate">{ord.customerName}</p>
                    <p className="text-[11px] text-[#7A6B5D] truncate">{ord.customerEmail || 'No email'}</p>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-8 bg-white border border-[#DDD8CF] p-5">
            {!selectedOrder ? (
              <p className="text-sm text-[#7A6B5D] py-12 text-center">
                Select an order to view its 8-step automated email timeline.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="border-b border-[#EAE3D7] pb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-serif text-xl text-[#5C1D24]">
                      {selectedOrder.orderNumber} · {selectedOrder.customerName}
                    </h3>
                    <p className="text-xs text-[#5A554E]">
                      {selectedOrder.customerEmail || 'No email on order'} · Payment:{' '}
                      <strong>{selectedOrder.paymentStatus || 'pending'}</strong> · Status:{' '}
                      <strong>{selectedOrder.status}</strong>
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {ORDER_LIFECYCLE_EVENTS.map((evKey, idx) => {
                    const log = logs.find(
                      (l) => l.orderNumber === selectedOrder.orderNumber && l.eventType === evKey
                    );
                    const badge = log ? STATUS_BADGE[log.status] : null;
                    const busyKey = `${selectedOrder.orderNumber}_${evKey}`;
                    const blockedPayment =
                      evKey === 'payment_confirmation' && selectedOrder.paymentStatus !== 'paid';

                    return (
                      <div
                        key={evKey}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 border border-[#E2D9CB] bg-[#FBF8F3]"
                      >
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5">
                            {log?.status === 'delivered' || log?.status === 'accepted' ? (
                              <CheckCircle2 className="w-4 h-4 text-[#1E5631]" />
                            ) : log?.status === 'failed' || log?.status === 'bounced' ? (
                              <AlertCircle className="w-4 h-4 text-[#8E2A2A]" />
                            ) : (
                              <Clock className="w-4 h-4 text-[#8A6D3B]" />
                            )}
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-[#1D1917]">
                              {idx + 1}. {EMAIL_EVENT_LABELS[evKey].title}
                            </p>
                            <p className="text-[11px] text-[#7A6B5D]">
                              {log
                                ? `${formatDateTime(log.updatedAtIso || log.createdAtIso)}${log.errorReason ? ` · ${log.errorReason}` : ''}`
                                : blockedPayment
                                  ? 'Locked until payment is confirmed/verified as paid.'
                                  : EMAIL_EVENT_LABELS[evKey].description}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {badge && (
                            <span className={`px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] border ${badge.cls}`}>
                              {badge.label}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={busyId === busyKey || blockedPayment || !selectedOrder.customerEmail}
                            onClick={() => void handleSendForOrder(selectedOrder, evKey, Boolean(log))}
                            className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#5C1D24] text-[#5C1D24] text-[10px] uppercase tracking-[0.1em] hover:bg-[#5C1D24] hover:text-white disabled:opacity-40 cursor-pointer"
                          >
                            {busyId === busyKey && <Loader2 className="w-3 h-3 animate-spin" />}
                            {log ? 'Resend' : 'Send Now'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* FEEDBACK INBOX */}
      {tab === 'feedback' && (
        <div className="space-y-4">
          <div className="bg-[#FAF6EE] border border-[#E2D9CB] px-4 py-3 text-xs text-[#4A413B]">
            Customer feedback is <strong>never auto-published</strong>. Reviews only appear publicly when the customer gave explicit consent AND you click <strong>Approve &amp; Publish to Reviews</strong>.
          </div>

          {feedbackList.length === 0 ? (
            <div className="bg-white border border-[#DDD8CF] p-10 text-center text-sm text-[#7A6B5D]">
              No customer feedback submissions yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {feedbackList.map((fb) => (
                <div key={fb.id} className="bg-white border border-[#DDD8CF] p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-serif text-lg text-[#5C1D24]">{fb.customerName}</p>
                        <p className="text-[11px] font-mono text-[#7A6B5D]">
                          {fb.orderNumber} · {formatDateTime(fb.createdAtIso)}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] border ${
                          fb.moderationStatus === 'approved'
                            ? 'bg-[#EEF6EE] text-[#1E5631] border-[#BBD9BE]'
                            : fb.moderationStatus === 'archived'
                              ? 'bg-[#F2F1EE] text-[#5A554E] border-[#D8D4CC]'
                              : 'bg-[#FDF6E9] text-[#8A5A1A] border-[#E5CCA2]'
                        }`}
                      >
                        {fb.moderationStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] bg-[#FBF8F3] border border-[#EAE3D7] p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[#7A6B5D]">Overall</span>
                        <span className="inline-flex items-center gap-0.5 text-[#8A6D3B] font-semibold">
                          {fb.overallRating} <Star className="w-3 h-3 fill-[#8A6D3B]" />
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#7A6B5D]">Quality</span>
                        <span className="font-semibold">{fb.productQualityRating}/5</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#7A6B5D]">Packaging</span>
                        <span className="font-semibold">{fb.packagingRating}/5</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#7A6B5D]">Delivery</span>
                        <span className="font-semibold">{fb.deliveryRating}/5</span>
                      </div>
                    </div>

                    {fb.lovedMost && (
                      <p className="text-xs text-[#2E2623] leading-relaxed">
                        <strong className="text-[#5C1D24]">Loved most:</strong> {fb.lovedMost}
                      </p>
                    )}
                    {fb.suggestions && (
                      <p className="text-xs text-[#5A554E] leading-relaxed">
                        <strong>Suggestions:</strong> {fb.suggestions}
                      </p>
                    )}
                    {fb.photoUrl && (
                      <img
                        src={fb.photoUrl}
                        alt={`Feedback photo from ${fb.customerName}`}
                        className="w-24 h-24 object-cover border border-[#CFCBC4]"
                      />
                    )}
                    <p className="text-[11px]">
                      Publish Permission:{' '}
                      <strong className={fb.publishConsent ? 'text-[#1E5631]' : 'text-[#8E2A2A]'}>
                        {fb.publishConsent ? 'Consent Given' : 'Private Only (Do Not Publish)'}
                      </strong>
                    </p>
                  </div>

                  {fb.moderationStatus === 'pending' && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-[#EAE3D7]">
                      <button
                        type="button"
                        disabled={!fb.publishConsent || busyId === fb.id}
                        onClick={() => void handleApproveFeedback(fb)}
                        className="flex-1 bg-[#5C1D24] text-[#F8F2E7] py-2 px-3 text-[10px] uppercase tracking-[0.12em] hover:bg-[#46141A] disabled:opacity-40 cursor-pointer"
                      >
                        Approve &amp; Publish to Reviews
                      </button>
                      <button
                        type="button"
                        disabled={busyId === fb.id}
                        onClick={() => void handleArchiveFeedback(fb)}
                        className="border border-[#CFCBC4] px-3 py-2 text-[10px] uppercase tracking-[0.12em] hover:border-[#1D1917] cursor-pointer"
                      >
                        Archive
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SETTINGS & TEMPLATE STUDIO */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-6 space-y-5">
            <div className="bg-white border border-[#DDD8CF] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#EAE3D7] pb-3">
                <h3 className="font-serif text-lg text-[#5C1D24]">Sender &amp; Automation Settings</h3>
                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.masterEnabled}
                    onChange={(e) => setSettings((p) => ({ ...p, masterEnabled: e.target.checked }))}
                    className="accent-[#5C1D24]"
                  />
                  Master Automation ON
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-[#7A6B5D] mb-1">
                    Sender Name
                  </span>
                  <input
                    type="text"
                    value={settings.senderName}
                    onChange={(e) => setSettings((p) => ({ ...p, senderName: e.target.value }))}
                    className="w-full border border-[#CFCBC4] px-3 py-2 text-xs bg-[#FBF8F3]"
                  />
                </label>
                <label className="block">
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-[#7A6B5D] mb-1">
                    Reply-To Support Email
                  </span>
                  <input
                    type="email"
                    value={settings.replyToEmail}
                    onChange={(e) => setSettings((p) => ({ ...p, replyToEmail: e.target.value }))}
                    className="w-full border border-[#CFCBC4] px-3 py-2 text-xs bg-[#FBF8F3]"
                  />
                </label>
                <label className="block">
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-[#7A6B5D] mb-1">
                    Support Phone / WhatsApp
                  </span>
                  <input
                    type="text"
                    value={settings.supportPhone}
                    onChange={(e) => setSettings((p) => ({ ...p, supportPhone: e.target.value }))}
                    className="w-full border border-[#CFCBC4] px-3 py-2 text-xs bg-[#FBF8F3]"
                  />
                </label>
                <label className="block">
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-[#7A6B5D] mb-1">
                    Feedback Reminder Delay (Days)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={settings.feedbackDelayDays}
                    onChange={(e) =>
                      setSettings((p) => ({ ...p, feedbackDelayDays: Number(e.target.value) || 3 }))
                    }
                    className="w-full border border-[#CFCBC4] px-3 py-2 text-xs bg-[#FBF8F3]"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-[#7A6B5D] mb-1">
                    Feedback Form URL (optional override)
                  </span>
                  <input
                    type="url"
                    value={settings.feedbackBaseUrl}
                    onChange={(e) => setSettings((p) => ({ ...p, feedbackBaseUrl: e.target.value }))}
                    placeholder="Defaults to https://your-domain/#feedback"
                    className="w-full border border-[#CFCBC4] px-3 py-2 text-xs bg-[#FBF8F3]"
                  />
                </label>
              </div>

              <div className="pt-2 border-t border-[#EAE3D7] flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  value={testEmailTo}
                  onChange={(e) => setTestEmailTo(e.target.value)}
                  placeholder="Enter email for live test..."
                  className="flex-1 border border-[#CFCBC4] px-3 py-2 text-xs bg-white"
                />
                <button
                  type="button"
                  disabled={sendingTest || !testEmailTo.trim()}
                  onClick={handleSendTest}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 border border-[#5C1D24] text-[#5C1D24] text-[10px] uppercase tracking-[0.12em] hover:bg-[#5C1D24] hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  {sendingTest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Send Test Email
                </button>
              </div>
            </div>

            <div className="bg-white border border-[#DDD8CF] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE3D7] pb-3">
                <h3 className="font-serif text-lg text-[#5C1D24]">Template Editor</h3>
                <select
                  value={activeTemplateEvent}
                  onChange={(e) => setActiveTemplateEvent(e.target.value as EmailEventKey)}
                  className="border border-[#CFCBC4] px-3 py-1.5 text-xs bg-[#FBF8F3]"
                >
                  {ALL_EVENTS.map((ev) => (
                    <option key={ev} value={ev}>
                      {EMAIL_EVENT_LABELS[ev].title}
                    </option>
                  ))}
                </select>
              </div>

              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.templates[activeTemplateEvent].enabled}
                  onChange={(e) =>
                    updateTemplateField(activeTemplateEvent, { enabled: e.target.checked })
                  }
                  className="accent-[#5C1D24]"
                />
                Enable automatic sending for <strong>{EMAIL_EVENT_LABELS[activeTemplateEvent].title}</strong>
              </label>

              <label className="block">
                <span className="block text-[10px] uppercase tracking-[0.14em] text-[#7A6B5D] mb-1">
                  Subject Line
                </span>
                <input
                  type="text"
                  value={settings.templates[activeTemplateEvent].subject}
                  onChange={(e) =>
                    updateTemplateField(activeTemplateEvent, { subject: e.target.value })
                  }
                  className="w-full border border-[#CFCBC4] px-3 py-2 text-xs bg-[#FBF8F3]"
                />
              </label>

              <label className="block">
                <span className="block text-[10px] uppercase tracking-[0.14em] text-[#7A6B5D] mb-1">
                  Body Copy
                </span>
                <textarea
                  rows={8}
                  value={settings.templates[activeTemplateEvent].bodyText}
                  onChange={(e) =>
                    updateTemplateField(activeTemplateEvent, { bodyText: e.target.value })
                  }
                  className="w-full border border-[#CFCBC4] px-3 py-2 text-xs font-mono leading-relaxed bg-[#FBF8F3]"
                />
              </label>

              <p className="text-[10px] text-[#7A6B5D] leading-relaxed">
                Supported tokens: <code>{'{{customerName}}'}</code>, <code>{'{{orderNumber}}'}</code>,{' '}
                <code>{'{{orderTotal}}'}</code>, <code>{'{{courierName}}'}</code>,{' '}
                <code>{'{{awbNumber}}'}</code>, <code>{'{{trackingUrl}}'}</code>,{' '}
                <code>{'{{feedbackUrl}}'}</code>, <code>{'{{festivalName}}'}</code>
              </p>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  disabled={savingSettings}
                  className="inline-flex items-center gap-1.5 bg-[#5C1D24] text-[#F8F2E7] px-5 py-2.5 text-[11px] uppercase tracking-[0.14em] hover:bg-[#46141A] disabled:opacity-50 cursor-pointer"
                >
                  {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save All Settings
                </button>
                <button
                  type="button"
                  onClick={() => void refreshPreview(activeTemplateEvent, settings)}
                  className="inline-flex items-center gap-1.5 border border-[#CFCBC4] px-4 py-2.5 text-[11px] uppercase tracking-[0.14em] hover:border-[#5C1D24] cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Refresh Preview
                </button>
              </div>
            </div>
          </div>

          <div className="xl:col-span-6 bg-white border border-[#DDD8CF] flex flex-col">
            <div className="px-4 py-3 border-b border-[#EAE3D7] flex items-center justify-between gap-2 bg-[#FAF6EE]">
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-[0.14em] text-[#8A6D3B]">
                  Live Brand Template Preview
                </p>
                <p className="text-xs font-medium text-[#1D1917] truncate">
                  {previewSubject || settings.templates[activeTemplateEvent].subject}
                </p>
              </div>
              <div className="inline-flex border border-[#CFCBC4] bg-white shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  className={`p-1.5 cursor-pointer ${
                    previewViewport === 'desktop' ? 'bg-[#5C1D24] text-white' : 'text-[#5A554E]'
                  }`}
                  title="Desktop preview"
                >
                  <Monitor className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  className={`p-1.5 cursor-pointer ${
                    previewViewport === 'mobile' ? 'bg-[#5C1D24] text-white' : 'text-[#5A554E]'
                  }`}
                  title="Mobile preview"
                >
                  <Smartphone className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-[#EAE3D7] p-4 flex justify-center min-h-[540px]">
              {previewLoading ? (
                <div className="flex items-center gap-2 text-xs text-[#5A554E] self-center">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Rendering preview...
                </div>
              ) : (
                <iframe
                  title="Email template preview"
                  sandbox=""
                  srcDoc={previewHtml}
                  className={`bg-white border border-[#CFCBC4] shadow-sm h-[620px] transition-all ${
                    previewViewport === 'mobile' ? 'w-[375px]' : 'w-full'
                  }`}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewModalHtml !== null && (
        <div className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border border-[#CFCBC4] w-full max-w-3xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 bg-[#FAF6EE] border-b border-[#DDD8CF] flex items-center justify-between gap-3">
              <p className="font-serif text-base text-[#5C1D24] truncate">{previewModalTitle}</p>
              <button
                type="button"
                onClick={() => setPreviewModalHtml(null)}
                className="p-1 hover:bg-[#EAE3D7] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe
              title="Email log preview"
              sandbox=""
              srcDoc={previewModalHtml}
              className="w-full h-[70vh] bg-[#F8F2E7]"
            />
          </div>
        </div>
      )}
    </div>
  );
}

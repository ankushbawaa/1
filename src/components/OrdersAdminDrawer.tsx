import { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  LogOut,
  Printer,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { computeOrderLookupKey } from '../lib/crypto';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { downloadInvoicePdf, printInvoicePdf } from '../lib/invoicePdf';
import { dispatchOrderNotification } from '../lib/notifications';
import {
  BLUEPRINT_LIMITS,
  CouponRecord,
  CourierProvider,
  CourierSettings,
  DEFAULT_COURIER_SETTINGS,
  DEFAULT_GST_SETTINGS,
  DEFAULT_NOTIFICATION_SETTINGS,
  GstSettings,
  INDIAN_STATES,
  InvoiceRecord,
  NotificationEventKey,
  NotificationLogRecord,
  NotificationSettings,
  OrderRecord,
  OrderStatus,
  Product,
  RAZORPAY_PAYMENT_METHODS,
  RazorpayPaymentMethodKey,
  ReturnRequestRecord,
  ReturnStatus,
  ReviewRecord,
  StoreSettings,
  formatINR,
  formatINRDec,
} from '../types';
import { CatalogManager } from './CatalogManager';
import { OrderManagementDashboard } from './OrderManagementDashboard';
import { CustomerCommunicationCentre } from './CustomerCommunicationCentre';
import { LoyaltyRewardsDashboard } from './LoyaltyRewardsDashboard';
import { CustomerLoyaltyPreferencesCard } from './CustomerLoyaltyPreferencesCard';
import { WorkspaceManager } from './WorkspaceManager';
import { VirtualTryOnManager } from './VirtualTryOnManager';
import { buildOrderEmailVars, triggerLifecycleEmail } from '../lib/emailAutomation';

interface SubscriberRow {
  id: string;
  email: string;
}

interface IntegrationStatus {
  razorpay: boolean;
  razorpayWebhook: boolean;
  smtpEmail: boolean;
  whatsapp: boolean;
  delhivery: boolean;
  shiprocket: boolean;
  bluedart: boolean;
  courierWebhook: boolean;
}

export type AdminDrawerTab =
  | 'oms'
  | 'loyalty'
  | 'communications'
  | 'tryon'
  | 'orders'
  | 'invoices'
  | 'catalog'
  | 'reviews'
  | 'workspace'
  | 'automation'
  | 'settings';

interface OrdersAdminDrawerProps {
  open: boolean;
  initialTab: AdminDrawerTab;
  user: User | null;
  storeSettings: StoreSettings;
  razorpayConfigured: boolean;
  products: Product[];
  hasCloudProducts: boolean;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onSettingsUpdated: (settings: StoreSettings) => void;
  onProductsChanged: (next: Product[]) => void;
  onPreviewProduct?: (product: Product) => void;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending Confirmation',
  payment_verified: 'Payment Verified',
  dispatched: 'Dispatched',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
};

const NOTIFICATION_EVENT_LABELS: Record<NotificationEventKey, string> = {
  order_placed: 'Order Placed',
  payment_received: 'Payment Received',
  payment_failed: 'Payment Failed',
  order_confirmed: 'Order Confirmed',
  order_dispatched: 'Order Dispatched',
  awb_generated: 'AWB Tracking Assigned',
  out_for_delivery: 'Out for Delivery',
  order_delivered: 'Order Delivered',
  order_cancelled: 'Order Cancelled',
  order_refunded: 'Order Refunded',
  return_requested: 'Return Requested',
};

const STATUS_TO_EVENT: Partial<Record<OrderStatus, NotificationEventKey>> = {
  payment_verified: 'order_confirmed',
  dispatched: 'order_dispatched',
  out_for_delivery: 'out_for_delivery',
  delivered: 'order_delivered',
  cancelled: 'order_cancelled',
};

function stripIndiaPrefix(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 10);
}

export function OrdersAdminDrawer({
  open,
  initialTab,
  user,
  storeSettings,
  razorpayConfigured,
  products,
  hasCloudProducts,
  onClose,
  onSignIn,
  onSignOut,
  onSettingsUpdated,
  onProductsChanged,
  onPreviewProduct,
}: OrdersAdminDrawerProps) {
  const isAdmin =
    Boolean(user) &&
    user?.email === ADMIN_EMAIL &&
    Boolean(user?.emailVerified);

  const [activeTab, setActiveTab] = useState<AdminDrawerTab>(initialTab);
  const [refreshTick, setRefreshTick] = useState(0);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [returnRequests, setReturnRequests] = useState<ReturnRequestRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [awbDrafts, setAwbDrafts] = useState<
    Record<string, { awbNumber: string; courierName: string }>
  >({});
  const [trackingSavedId, setTrackingSavedId] = useState<string | null>(null);
  const [invoiceBusyId, setInvoiceBusyId] = useState<string | null>(null);

  // GST & Invoices state
  const [gstSettings, setGstSettings] = useState<GstSettings>(DEFAULT_GST_SETTINGS);
  const [gstMsg, setGstMsg] = useState('');
  const [gstErr, setGstErr] = useState('');
  const [gstSaving, setGstSaving] = useState(false);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);

  // Reviews moderation state
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);

  // Automation (Integrations, Notifications, Couriers, Logs) state
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [notifySettings, setNotifySettings] = useState<NotificationSettings>(
    DEFAULT_NOTIFICATION_SETTINGS
  );
  const [courierSettings, setCourierSettings] = useState<CourierSettings>(
    DEFAULT_COURIER_SETTINGS
  );
  const [notifyLogs, setNotifyLogs] = useState<NotificationLogRecord[]>([]);
  const [autoMsg, setAutoMsg] = useState('');
  const [autoErr, setAutoErr] = useState('');

  // Storefront settings & promo coupons state
  const [merchantName, setMerchantName] = useState(storeSettings.merchantName);
  const [heroKicker, setHeroKicker] = useState(storeSettings.heroKicker);
  const [heroTitle, setHeroTitle] = useState(storeSettings.heroTitle);
  const [heroSubtitle, setHeroSubtitle] = useState(storeSettings.heroSubtitle);
  const [announcementText, setAnnouncementText] = useState(storeSettings.announcementText);
  const [paymentLinkUrl, setPaymentLinkUrl] = useState(storeSettings.paymentLinkUrl);
  const [contactPhone, setContactPhone] = useState(
    stripIndiaPrefix(storeSettings.contactPhone)
  );
  const [enabledPaymentMethods, setEnabledPaymentMethods] = useState<
    RazorpayPaymentMethodKey[]
  >(storeSettings.enabledPaymentMethods || []);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [settingsError, setSettingsError] = useState('');

  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<'percent' | 'flat'>('percent');
  const [couponValue, setCouponValue] = useState('10');
  const [couponMinSubtotal, setCouponMinSubtotal] = useState('1000');
  const [couponDesc, setCouponDesc] = useState('');
  const [couponMsg, setCouponMsg] = useState('');
  const [couponErr, setCouponErr] = useState('');
  const [subscribers, setSubscribers] = useState<SubscriberRow[]>([]);

  useEffect(() => {
    if (open) {
      setActiveTab(isAdmin ? initialTab : 'orders');
    }
  }, [open, initialTab, isAdmin]);

  useEffect(() => {
    setMerchantName(storeSettings.merchantName);
    setHeroKicker(storeSettings.heroKicker);
    setHeroTitle(storeSettings.heroTitle);
    setHeroSubtitle(storeSettings.heroSubtitle);
    setAnnouncementText(storeSettings.announcementText);
    setPaymentLinkUrl(storeSettings.paymentLinkUrl);
    setContactPhone(stripIndiaPrefix(storeSettings.contactPhone));
    setEnabledPaymentMethods(storeSettings.enabledPaymentMethods || []);
  }, [storeSettings]);

  // Load Orders + Return Requests
  useEffect(() => {
    if (!open || !user) {
      setOrders([]);
      setReturnRequests([]);
      return;
    }
    let cancelled = false;
    const loadOrders = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const ordersRef = collection(db, 'orders');
        const q = isAdmin
          ? query(ordersRef, orderBy('createdAt', 'desc'), limit(60))
          : query(
              ordersRef,
              where('customerUid', '==', user.uid),
              orderBy('createdAt', 'desc'),
              limit(25)
            );
        const snap = await getDocs(q);
        if (cancelled) return;
        setOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OrderRecord, 'id'>),
          }))
        );
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : '';
        if (message.includes('index')) {
          try {
            const ordersRef = collection(db, 'orders');
            const fallbackQ = isAdmin
              ? query(ordersRef, limit(60))
              : query(ordersRef, where('customerUid', '==', user.uid), limit(25));
            const snap = await getDocs(fallbackQ);
            const loaded = snap.docs
              .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<OrderRecord, 'id'>),
              }))
              .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
            if (!cancelled) setOrders(loaded);
          } catch (fallbackErr) {
            setErrorMsg('Unable to load orders right now.');
            handleFirestoreError(fallbackErr, OperationType.LIST, 'orders');
          }
        } else {
          setErrorMsg('Unable to load orders right now.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }

      if (isAdmin) {
        try {
          const retSnap = await getDocs(
            query(collection(db, 'returnRequests'), limit(40))
          );
          if (!cancelled) {
            const rows = retSnap.docs
              .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<ReturnRequestRecord, 'id'>),
              }))
              .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
            setReturnRequests(rows);
          }
        } catch {
          // Non-blocking
        }
      }
    };
    void loadOrders();
    return () => {
      cancelled = true;
    };
  }, [open, user, isAdmin, refreshTick]);

  // Load GST Settings & Invoices (also used by OMS dashboard)
  useEffect(() => {
    if (!open || !isAdmin || (activeTab !== 'invoices' && activeTab !== 'oms')) return;
    let cancelled = false;
    const loadGst = async () => {
      try {
        const [gstSnap, invSnap] = await Promise.all([
          getDoc(doc(db, 'gstSettings', 'public')),
          getDocs(query(collection(db, 'invoices'), limit(100))),
        ]);
        if (cancelled) return;
        if (gstSnap.exists()) {
          setGstSettings({
            ...DEFAULT_GST_SETTINGS,
            ...(gstSnap.data() as Partial<GstSettings>),
          });
        }
        const list = invSnap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<InvoiceRecord, 'id'>),
          }))
          .sort((a, b) => (b.issuedAtIso || '').localeCompare(a.issuedAtIso || ''));
        setInvoices(list);
      } catch (err) {
        console.error('Could not load GST settings or invoices:', err);
      }
    };
    void loadGst();
    return () => {
      cancelled = true;
    };
  }, [open, isAdmin, activeTab, refreshTick]);

  // Load Reviews for moderation
  useEffect(() => {
    if (!open || !isAdmin || activeTab !== 'reviews') return;
    let cancelled = false;
    const loadReviews = async () => {
      setReviewsLoading(true);
      try {
        const snap = await getDocs(
          query(collection(db, 'reviews'), orderBy('createdAt', 'desc'), limit(80))
        );
        if (!cancelled) {
          setReviews(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ReviewRecord, 'id'>),
            }))
          );
        }
      } catch {
        // Non-blocking
      } finally {
        if (!cancelled) setReviewsLoading(false);
      }
    };
    void loadReviews();
    return () => {
      cancelled = true;
    };
  }, [open, isAdmin, activeTab]);

  // Load Automation status, settings, logs
  useEffect(() => {
    if (!open || !isAdmin || activeTab !== 'automation') return;
    let cancelled = false;
    const loadAutomation = async () => {
      try {
        const [statusRes, notifSnap, courierSnap, logsSnap] = await Promise.all([
          fetch('/api/integrations/status', {
            headers: { Accept: 'application/json' },
            cache: 'no-store',
          })
            .then((r) => {
              const ct = r.headers.get('content-type') || '';
              return r.ok && ct.includes('application/json') ? r.json() : null;
            })
            .catch(() => null),
          getDoc(doc(db, 'notificationSettings', 'default')).catch(() => null),
          getDoc(doc(db, 'courierSettings', 'default')).catch(() => null),
          getDocs(query(collection(db, 'notificationLogs'), limit(60))).catch(() => null),
        ]);
        if (cancelled) return;
        if (statusRes) setIntegrations(statusRes as IntegrationStatus);
        if (notifSnap?.exists()) {
          const d = notifSnap.data() as Partial<NotificationSettings>;
          setNotifySettings({
            emailEnabled: d.emailEnabled ?? true,
            whatsappEnabled: d.whatsappEnabled ?? true,
            events: {
              ...DEFAULT_NOTIFICATION_SETTINGS.events,
              ...(d.events || {}),
            },
          });
        }
        if (courierSnap?.exists()) {
          setCourierSettings({
            ...DEFAULT_COURIER_SETTINGS,
            ...(courierSnap.data() as Partial<CourierSettings>),
          });
        }
        if (logsSnap) {
          const rows = logsSnap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<NotificationLogRecord, 'id'>),
            }))
            .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
          setNotifyLogs(rows);
        }
      } catch {
        // Non-blocking
      }
    };
    void loadAutomation();
    return () => {
      cancelled = true;
    };
  }, [open, isAdmin, activeTab]);

  // Load Coupons & Subscribers for Store settings tab
  useEffect(() => {
    if (!open || !isAdmin || activeTab !== 'settings') return;
    let cancelled = false;
    const loadExtras = async () => {
      try {
        const [couponSnap, subSnap] = await Promise.all([
          getDocs(query(collection(db, 'coupons'), limit(40))),
          getDocs(query(collection(db, 'newsletterSubscribers'), limit(60))),
        ]);
        if (cancelled) return;
        setCoupons(couponSnap.docs.map((d) => d.data() as CouponRecord));
        setSubscribers(
          subSnap.docs.map((d) => ({
            id: d.id,
            email: String((d.data() as { email?: string }).email || ''),
          }))
        );
      } catch (err) {
        console.error('Could not load coupons or subscribers:', err);
      }
    };
    void loadExtras();
    return () => {
      cancelled = true;
    };
  }, [open, isAdmin, activeTab]);

  const reviewSummary = useMemo(() => {
    const count = reviews.length;
    const verifiedCount = reviews.filter((r) => r.verifiedBuyer).length;
    const avg = count > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / count : 0;
    return { count, verifiedCount, avg };
  }, [reviews]);

  if (!open) return null;

  const loadNotifySettingsSafe = async (): Promise<NotificationSettings> => {
    try {
      const snap = await getDoc(doc(db, 'notificationSettings', 'default'));
      if (snap.exists()) {
        const d = snap.data() as Partial<NotificationSettings>;
        return {
          emailEnabled: d.emailEnabled ?? true,
          whatsappEnabled: d.whatsappEnabled ?? true,
          events: { ...DEFAULT_NOTIFICATION_SETTINGS.events, ...(d.events || {}) },
        };
      }
    } catch {
      // Fallback
    }
    return notifySettings;
  };

  const syncMirrors = async (
    order: OrderRecord,
    overrides: {
      status?: OrderStatus;
      awbNumber?: string;
      courierName?: string;
      returnStatus?: ReturnStatus;
      paymentStatus?: OrderRecord['paymentStatus'];
      deliveredAtIso?: string;
    }
  ) => {
    const itemsCount = Math.max(
      1,
      Math.min(100, order.items.reduce((sum, item) => sum + item.quantity, 0))
    );
    const nextAwb = (overrides.awbNumber ?? order.awbNumber ?? '')
      .replace(/[^a-zA-Z0-9-]/g, '')
      .slice(0, BLUEPRINT_LIMITS.awbMax);
    const nextCourier = (overrides.courierName ?? order.courierName ?? '').slice(
      0,
      BLUEPRINT_LIMITS.courierMax
    );
    const nextStatus = overrides.status ?? order.status;

    await setDoc(doc(db, 'publicTracking', order.orderNumber), {
      orderNumber: order.orderNumber,
      status: nextStatus,
      city: order.city,
      paymentMethod: order.paymentMethod,
      itemsCount,
      awbNumber: nextAwb,
      courierName: nextCourier,
      updatedAt: serverTimestamp(),
    });

    const phone10 = stripIndiaPrefix(order.customerPhone);
    if (phone10.length === 10) {
      const lookupKey = await computeOrderLookupKey(order.orderNumber, phone10);
      const lookupRef = doc(db, 'orderLookups', lookupKey);
      const lookupPatch: Record<string, unknown> = {
        status: nextStatus,
        awbNumber: nextAwb,
        courierName: nextCourier,
        updatedAt: serverTimestamp(),
      };
      if (overrides.returnStatus) lookupPatch.returnStatus = overrides.returnStatus;
      if (overrides.paymentStatus) lookupPatch.paymentStatus = overrides.paymentStatus;
      if (overrides.deliveredAtIso) lookupPatch.deliveredAtIso = overrides.deliveredAtIso;
      await updateDoc(lookupRef, lookupPatch).catch(() => undefined);
    }
  };

  const handleUpdateStatus = async (order: OrderRecord, nextStatus: OrderStatus) => {
    setSavingId(order.id);
    setErrorMsg('');
    try {
      const nowIso = new Date().toISOString();
      const patch: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (nextStatus === 'delivered') {
        patch.deliveredAt = serverTimestamp();
      }
      if (nextStatus === 'payment_verified' && order.paymentMethod === 'razorpay') {
        patch.paymentStatus = 'paid';
      }
      await updateDoc(doc(db, 'orders', order.id), patch);
      await syncMirrors(order, {
        status: nextStatus,
        paymentStatus:
          nextStatus === 'payment_verified' && order.paymentMethod === 'razorpay'
            ? 'paid'
            : order.paymentStatus,
        deliveredAtIso: nextStatus === 'delivered' ? nowIso : undefined,
      });

      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: nextStatus,
                paymentStatus:
                  nextStatus === 'payment_verified' && order.paymentMethod === 'razorpay'
                    ? 'paid'
                    : o.paymentStatus,
              }
            : o
        )
      );

      const eventKey = STATUS_TO_EVENT[nextStatus];
      if (eventKey) {
        const cfg = await loadNotifySettingsSafe();
        void dispatchOrderNotification({
          event: eventKey,
          orderNumber: order.orderNumber,
          customerName: order.customerName,
          customerEmail: order.customerEmail,
          customerPhone: order.customerPhone,
          whatsappOptIn: order.whatsappOptIn,
          totalAmount: order.totalAmount,
          statusLabel: STATUS_LABELS[nextStatus],
          awbNumber: order.awbNumber,
          courierName: order.courierName,
          settings: cfg,
        });
      }

      if (order.customerEmail) {
        const nextOrderObj: OrderRecord = { ...order, status: nextStatus };
        const emailEvent =
          nextStatus === 'payment_verified'
            ? 'payment_confirmation'
            : nextStatus === 'dispatched'
              ? 'order_dispatched'
              : nextStatus === 'out_for_delivery'
                ? 'out_for_delivery'
                : nextStatus === 'delivered'
                  ? 'order_delivered'
                  : null;
        if (emailEvent) {
          void triggerLifecycleEmail({
            event: emailEvent,
            orderNumber: order.orderNumber,
            recipientEmail: order.customerEmail,
            customerName: order.customerName,
            vars: buildOrderEmailVars({
              ...nextOrderObj,
              paymentStatus:
                nextStatus === 'payment_verified' ? 'paid' : nextOrderObj.paymentStatus,
            }),
            isAdminCaller: true,
            performedBy: user?.email || 'master_admin',
          });
        }
      }
    } catch (err) {
      setErrorMsg('Could not update order status.');
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveTracking = async (order: OrderRecord) => {
    const draft = awbDrafts[order.id] ?? {
      awbNumber: order.awbNumber || '',
      courierName: order.courierName || '',
    };
    const prevAwb = (order.awbNumber || '').trim();
    const cleanAwb = draft.awbNumber
      .trim()
      .replace(/[^a-zA-Z0-9-]/g, '')
      .slice(0, BLUEPRINT_LIMITS.awbMax);
    const cleanCourier = draft.courierName.trim().slice(0, BLUEPRINT_LIMITS.courierMax);
    setSavingId(order.id);
    setErrorMsg('');
    setTrackingSavedId(null);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        awbNumber: cleanAwb,
        courierName: cleanCourier,
        updatedAt: serverTimestamp(),
      });
      await syncMirrors(order, { awbNumber: cleanAwb, courierName: cleanCourier });

      if (prevAwb && prevAwb !== cleanAwb) {
        await deleteDoc(doc(db, 'awbIndex', prevAwb)).catch(() => undefined);
      }
      if (cleanAwb.length >= 3) {
        await setDoc(doc(db, 'awbIndex', cleanAwb), {
          awbNumber: cleanAwb,
          orderNumber: order.orderNumber,
          updatedAt: serverTimestamp(),
        });
        if (cleanAwb !== prevAwb) {
          const cfg = await loadNotifySettingsSafe();
          void dispatchOrderNotification({
            event: 'awb_generated',
            orderNumber: order.orderNumber,
            customerName: order.customerName,
            customerEmail: order.customerEmail,
            customerPhone: order.customerPhone,
            whatsappOptIn: order.whatsappOptIn,
            totalAmount: order.totalAmount,
            statusLabel: 'AWB Tracking Assigned',
            awbNumber: cleanAwb,
            courierName: cleanCourier,
            settings: cfg,
          });
        }
      }

      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? { ...o, awbNumber: cleanAwb, courierName: cleanCourier }
            : o
        )
      );
      setTrackingSavedId(order.id);
      window.setTimeout(() => {
        setTrackingSavedId((curr) => (curr === order.id ? null : curr));
      }, 2200);
    } catch (err) {
      setErrorMsg('Could not save AWB tracking details.');
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteOrder = async (order: OrderRecord) => {
    setSavingId(order.id);
    try {
      await deleteDoc(doc(db, 'orders', order.id));
      await deleteDoc(doc(db, 'publicTracking', order.orderNumber)).catch(() => undefined);
      if (order.awbNumber) {
        await deleteDoc(doc(db, 'awbIndex', order.awbNumber)).catch(() => undefined);
      }
      setOrders((prev) => prev.filter((o) => o.id !== order.id));
    } catch (err) {
      setErrorMsg('Could not remove order.');
      handleFirestoreError(err, OperationType.DELETE, `orders/${order.id}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleInvoiceAction = async (
    invoiceId: string | undefined,
    mode: 'download' | 'print'
  ) => {
    if (!invoiceId) {
      setErrorMsg('No invoice linked to this order.');
      return;
    }
    setInvoiceBusyId(invoiceId);
    setErrorMsg('');
    try {
      const snap = await getDoc(doc(db, 'invoices', invoiceId));
      if (!snap.exists()) {
        setErrorMsg('Invoice document not found.');
        return;
      }
      const inv = { id: snap.id, ...(snap.data() as Omit<InvoiceRecord, 'id'>) };
      if (mode === 'download') await downloadInvoicePdf(inv);
      else await printInvoicePdf(inv);
    } catch {
      setErrorMsg('Failed to generate invoice PDF.');
    } finally {
      setInvoiceBusyId(null);
    }
  };

  const handleProcessReturn = async (
    req: ReturnRequestRecord,
    nextStatus: ReturnStatus
  ) => {
    setSavingId(req.id);
    setErrorMsg('');
    try {
      const linkedOrder = orders.find((o) => o.orderNumber === req.orderNumber);
      let refundId = '';

      if (
        nextStatus === 'refunded' &&
        linkedOrder &&
        linkedOrder.paymentMethod === 'razorpay' &&
        /^pay_[a-zA-Z0-9]+$/.test(linkedOrder.paymentRef || '')
      ) {
        const res = await fetch('/api/payments/razorpay/refund', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paymentId: linkedOrder.paymentRef,
            orderNumber: linkedOrder.orderNumber,
            amountInr: linkedOrder.totalAmount,
          }),
        });
        const data = (await res.json()) as {
          refunded?: boolean;
          refundId?: string;
          error?: string;
        };
        if (res.ok && data.refunded && data.refundId) {
          refundId = data.refundId;
        } else {
          setErrorMsg(
            data.error ||
              'Razorpay refund API not configured or failed. Process manually in Razorpay dashboard.'
          );
        }
      }

      await updateDoc(doc(db, 'returnRequests', req.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'orderLookups', req.orderLookupKey), {
        returnStatus: nextStatus,
        status: nextStatus === 'refunded' ? 'returned' : linkedOrder?.status || 'delivered',
        ...(nextStatus === 'refunded' ? { paymentStatus: 'refunded' } : {}),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);

      if (linkedOrder) {
        await updateDoc(doc(db, 'orders', linkedOrder.id), {
          returnStatus: nextStatus,
          ...(nextStatus === 'refunded'
            ? {
                paymentStatus: 'refunded',
                refundStatus: refundId ? 'processed' : 'pending',
                ...(refundId ? { refundId } : {}),
                status: 'returned',
              }
            : {}),
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }

      setReturnRequests((prev) =>
        prev.map((r) => (r.id === req.id ? { ...r, status: nextStatus } : r))
      );

      if (nextStatus === 'refunded') {
        const cfg = await loadNotifySettingsSafe();
        void dispatchOrderNotification({
          event: 'order_refunded',
          orderNumber: req.orderNumber,
          customerName: req.customerName,
          customerEmail: req.customerEmail,
          customerPhone: req.customerPhone,
          statusLabel: refundId ? `Refunded (${refundId})` : 'Refund Marked Complete',
          settings: cfg,
        });
      }
    } catch {
      setErrorMsg('Could not update return request.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveGstSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setGstErr('');
    setGstMsg('');
    if (gstSettings.businessName.trim().length < 2) {
      setGstErr('Business name is required.');
      return;
    }
    if (gstSettings.gstRegistered && !gstSettings.gstin.trim()) {
      setGstErr('Enter your valid GSTIN when GST Registered is turned on.');
      return;
    }
    if (gstSettings.defaultGstRate < 0 || gstSettings.defaultGstRate > 28) {
      setGstErr('GST rate must be between 0 and 28%.');
      return;
    }
    setGstSaving(true);
    try {
      await setDoc(doc(db, 'gstSettings', 'public'), {
        ...gstSettings,
        businessName: gstSettings.businessName.trim().slice(0, 100),
        gstin: gstSettings.gstin.trim().toUpperCase().slice(0, 20),
        invoicePrefix:
          gstSettings.invoicePrefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) ||
          'BC',
        defaultGstRate: Number(gstSettings.defaultGstRate) || 0,
        shippingGstRate: Number(gstSettings.shippingGstRate) || 0,
        returnWindowDays: Math.max(0, Math.min(60, Math.floor(Number(gstSettings.returnWindowDays) || 7))),
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      setGstMsg('GST & invoice settings saved live.');
    } catch (err) {
      setGstErr('Could not save GST settings.');
      handleFirestoreError(err, OperationType.WRITE, 'gstSettings/public');
    } finally {
      setGstSaving(false);
    }
  };

  const handleToggleReviewHidden = async (review: ReviewRecord) => {
    try {
      const nextHidden = !review.hidden;
      await updateDoc(doc(db, 'reviews', review.id), { hidden: nextHidden });
      setReviews((prev) =>
        prev.map((r) => (r.id === review.id ? { ...r, hidden: nextHidden } : r))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reviews/${review.id}`);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    try {
      await deleteDoc(doc(db, 'reviews', reviewId));
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reviews/${reviewId}`);
    }
  };

  const handleSaveAutomation = async () => {
    setAutoErr('');
    setAutoMsg('');
    try {
      await Promise.all([
        setDoc(doc(db, 'notificationSettings', 'default'), {
          emailEnabled: notifySettings.emailEnabled,
          whatsappEnabled: notifySettings.whatsappEnabled,
          events: notifySettings.events,
          updatedAt: serverTimestamp(),
        }),
        setDoc(doc(db, 'courierSettings', 'default'), {
          defaultProvider: courierSettings.defaultProvider,
          delhiveryEnabled: courierSettings.delhiveryEnabled,
          shiprocketEnabled: courierSettings.shiprocketEnabled,
          bluedartEnabled: courierSettings.bluedartEnabled,
          updatedAt: serverTimestamp(),
        }),
      ]);
      setAutoMsg('Notification and courier settings saved.');
    } catch {
      setAutoErr('Could not save automation settings.');
    }
  };

  const handleSaveCoupon = async () => {
    setCouponMsg('');
    setCouponErr('');
    const code = couponCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!BLUEPRINT_LIMITS.couponCodeRegex.test(code)) {
      setCouponErr('Code must be 3–24 uppercase letters, numbers, or hyphens.');
      return;
    }
    const val = Number(couponValue);
    const minSub = Number(couponMinSubtotal || 0);
    if (!Number.isFinite(val) || val <= 0 || val > 50000) {
      setCouponErr('Enter a valid discount value.');
      return;
    }
    if (couponType === 'percent' && val > 80) {
      setCouponErr('Percentage discount cannot exceed 80%.');
      return;
    }
    try {
      const record: CouponRecord = {
        code,
        type: couponType,
        value: val,
        minSubtotal: Math.max(0, minSub),
        active: true,
        description: couponDesc.trim().slice(0, 120),
      };
      await setDoc(doc(db, 'coupons', code), {
        ...record,
        updatedAt: serverTimestamp(),
      });
      setCoupons((prev) => [record, ...prev.filter((c) => c.code !== code)]);
      setCouponCode('');
      setCouponDesc('');
      setCouponMsg(`Coupon ${code} is now active.`);
    } catch (err) {
      setCouponErr('Could not save coupon.');
      handleFirestoreError(err, OperationType.WRITE, `coupons/${code}`);
    }
  };

  const handleToggleCoupon = async (coupon: CouponRecord) => {
    try {
      const next = { ...coupon, active: !coupon.active };
      await setDoc(doc(db, 'coupons', coupon.code), {
        ...next,
        updatedAt: serverTimestamp(),
      });
      setCoupons((prev) => prev.map((c) => (c.code === coupon.code ? next : c)));
    } catch (err) {
      setCouponErr('Could not update coupon status.');
      handleFirestoreError(err, OperationType.WRITE, `coupons/${coupon.code}`);
    }
  };

  const handleDeleteCoupon = async (code: string) => {
    try {
      await deleteDoc(doc(db, 'coupons', code));
      setCoupons((prev) => prev.filter((c) => c.code !== code));
    } catch (err) {
      setCouponErr('Could not remove coupon.');
      handleFirestoreError(err, OperationType.DELETE, `coupons/${code}`);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setSettingsError('');
    setSettingsSaved(false);

    const cleanMerchant = merchantName.trim();
    const cleanTitle = heroTitle.trim();
    const cleanLink = paymentLinkUrl.trim();
    const phoneDigits = contactPhone.replace(/\D/g, '').slice(0, 10);
    if (phoneDigits.length > 0 && phoneDigits.length !== 10) {
      setSettingsError('Enter a 10-digit Indian mobile number or leave it blank.');
      return;
    }
    const cleanPhone = phoneDigits ? `+91 ${phoneDigits}` : '';

    if (cleanMerchant.length < BLUEPRINT_LIMITS.merchantName.min) {
      setSettingsError('Merchant name must be at least 2 characters.');
      return;
    }
    if (cleanTitle.length < BLUEPRINT_LIMITS.heroTitle.min) {
      setSettingsError('Hero headline must be at least 4 characters.');
      return;
    }
    if (cleanLink !== '' && !cleanLink.startsWith('https://')) {
      setSettingsError('Razorpay hosted link must start with https:// or be blank.');
      return;
    }

    try {
      await setDoc(doc(db, 'storeSettings', 'public'), {
        merchantName: cleanMerchant,
        heroKicker: heroKicker.trim().slice(0, BLUEPRINT_LIMITS.heroKickerMax),
        heroTitle: cleanTitle,
        heroSubtitle: heroSubtitle.trim().slice(0, BLUEPRINT_LIMITS.heroSubtitleMax),
        announcementText: announcementText.trim().slice(0, BLUEPRINT_LIMITS.announcementTextMax),
        paymentLinkUrl: cleanLink,
        contactPhone: cleanPhone,
        enabledPaymentMethods,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      onSettingsUpdated({
        merchantName: cleanMerchant,
        heroKicker: heroKicker.trim(),
        heroTitle: cleanTitle,
        heroSubtitle: heroSubtitle.trim(),
        announcementText: announcementText.trim(),
        paymentLinkUrl: cleanLink,
        contactPhone: cleanPhone,
        enabledPaymentMethods,
      });
      setSettingsSaved(true);
    } catch (err) {
      setSettingsError('Failed to save store settings.');
      handleFirestoreError(err, OperationType.WRITE, 'storeSettings/public');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141311]/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Order History and Store Manager"
      onClick={onClose}
    >
      <div
        className={`w-full ${
          (activeTab === 'oms' ||
            activeTab === 'loyalty' ||
            activeTab === 'communications' ||
            activeTab === 'tryon') &&
          isAdmin
            ? 'max-w-[96vw] xl:max-w-[1440px]'
            : 'max-w-3xl'
        } h-full bg-[#F8F6F1] border-l border-[#DDD8CF] flex flex-col transition-[max-width] duration-200`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#DDD8CF]">
          <div>
            <h2 className="font-serif text-2xl text-[#141311]">
              {isAdmin ? 'Bawa & Co. Admin Console' : 'Order History'}
            </h2>
            {user && (
              <p className="text-xs text-[#5A554E] mt-0.5 truncate max-w-[300px]">
                {user.email}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {user && (
              <button
                type="button"
                onClick={onSignOut}
                className="flex items-center gap-1.5 px-3 py-2 text-xs text-[#5A554E] border border-[#DDD8CF] hover:text-[#141311] hover:bg-[#EFEDE7] transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="w-10 h-10 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!user ? (
          <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
            <h3 className="font-serif text-3xl text-[#141311] mb-3">
              View your order history
            </h3>
            <p className="text-sm text-[#5A554E] max-w-sm leading-relaxed mb-6">
              Sign in with Google to view account orders, download invoices, and manage your store.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="px-6 py-3 bg-[#141311] text-[#F8F6F1] text-sm font-medium hover:bg-[#262420] transition-colors"
            >
              Continue with Google
            </button>
          </div>
        ) : (
          <>
            {isAdmin && (
              <div className="flex border-b border-[#DDD8CF] px-6 gap-5 bg-[#FFFFFF] overflow-x-auto">
                {(
                  [
                    { id: 'oms', label: 'Order Management' },
                    { id: 'loyalty', label: 'Customer Loyalty & Rewards' },
                    { id: 'communications', label: 'Email Centre' },
                    { id: 'tryon', label: 'Try-On Studio' },
                    { id: 'orders', label: `Orders (${orders.length})` },
                    { id: 'invoices', label: 'GST & Invoices' },
                    { id: 'catalog', label: `Products (${products.length})` },
                    { id: 'reviews', label: 'Reviews' },
                    { id: 'workspace', label: 'Drive & Gmail' },
                    { id: 'automation', label: 'Automation' },
                    { id: 'settings', label: 'Store' },
                  ] as { id: AdminDrawerTab; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`py-3.5 text-xs tracking-[0.04em] font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === tab.id
                        ? 'border-[#141311] text-[#141311]'
                        : 'border-transparent text-[#5A554E] hover:text-[#141311]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-6 py-6">
              {activeTab === 'oms' && isAdmin ? (
                <OrderManagementDashboard
                  user={user}
                  orders={orders}
                  invoices={invoices}
                  onOrderUpdated={(updated) =>
                    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)))
                  }
                  onRefreshOrders={() => setRefreshTick((n) => n + 1)}
                />
              ) : activeTab === 'loyalty' && isAdmin ? (
                <LoyaltyRewardsDashboard
                  orders={orders}
                  adminEmail={user?.email || 'master_admin'}
                  onCouponsChanged={() => setRefreshTick((n) => n + 1)}
                />
              ) : activeTab === 'communications' && isAdmin ? (
                <CustomerCommunicationCentre
                  orders={orders}
                  adminEmail={user?.email || 'master_admin'}
                />
              ) : activeTab === 'tryon' && isAdmin ? (
                <VirtualTryOnManager
                  user={user}
                  products={products}
                  onProductsChanged={onProductsChanged}
                />
              ) : activeTab === 'catalog' && isAdmin ? (
                <CatalogManager
                  user={user}
                  products={products}
                  hasCloudProducts={hasCloudProducts}
                  onProductsChanged={onProductsChanged}
                  onPreviewProduct={onPreviewProduct}
                />
              ) : activeTab === 'invoices' && isAdmin ? (
                <div className="space-y-8">
                  <form
                    onSubmit={(e) => void handleSaveGstSettings(e)}
                    className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 space-y-4"
                  >
                    <div className="border-b border-[#DDD8CF] pb-3">
                      <h3 className="font-serif text-xl text-[#141311]">
                        GST &amp; Invoice Configuration
                      </h3>
                      <p className="text-xs text-[#5A554E] mt-1 leading-relaxed">
                        No GSTIN, HSN code, or tax rate is invented automatically. Keep GST Registered turned off to issue compliant Bill of Supply PDFs until your GSTIN is active.
                      </p>
                    </div>

                    <label className="flex items-center gap-2.5 text-xs font-medium text-[#141311] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={gstSettings.gstRegistered}
                        onChange={(e) =>
                          setGstSettings((s) => ({ ...s, gstRegistered: e.target.checked }))
                        }
                        className="accent-[#141311]"
                      />
                      Business is GST Registered (issues Tax Invoice with CGST/SGST or IGST)
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          Legal Business Name
                        </label>
                        <input
                          type="text"
                          value={gstSettings.businessName}
                          onChange={(e) =>
                            setGstSettings((s) => ({ ...s, businessName: e.target.value }))
                          }
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          GSTIN (only if registered)
                        </label>
                        <input
                          type="text"
                          maxLength={20}
                          value={gstSettings.gstin}
                          onChange={(e) =>
                            setGstSettings((s) => ({
                              ...s,
                              gstin: e.target.value.toUpperCase(),
                            }))
                          }
                          placeholder="Leave blank if non-GST"
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs font-mono text-[#141311]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          Business Address
                        </label>
                        <input
                          type="text"
                          value={gstSettings.businessAddress}
                          onChange={(e) =>
                            setGstSettings((s) => ({ ...s, businessAddress: e.target.value }))
                          }
                          placeholder="Studio street & building"
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          City
                        </label>
                        <input
                          type="text"
                          value={gstSettings.businessCity}
                          onChange={(e) =>
                            setGstSettings((s) => ({ ...s, businessCity: e.target.value }))
                          }
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          State (determines CGST+SGST vs IGST)
                        </label>
                        <select
                          value={gstSettings.businessState}
                          onChange={(e) =>
                            setGstSettings((s) => ({ ...s, businessState: e.target.value }))
                          }
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311]"
                        >
                          <option value="">Select state…</option>
                          {INDIAN_STATES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          Postal Code
                        </label>
                        <input
                          type="text"
                          value={gstSettings.businessPostalCode}
                          onChange={(e) =>
                            setGstSettings((s) => ({
                              ...s,
                              businessPostalCode: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          Business Email
                        </label>
                        <input
                          type="email"
                          value={gstSettings.businessEmail}
                          onChange={(e) =>
                            setGstSettings((s) => ({ ...s, businessEmail: e.target.value }))
                          }
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          Default HSN Code (optional)
                        </label>
                        <input
                          type="text"
                          maxLength={16}
                          value={gstSettings.defaultHsnCode}
                          onChange={(e) =>
                            setGstSettings((s) => ({ ...s, defaultHsnCode: e.target.value }))
                          }
                          placeholder="Enter applicable HSN"
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs font-mono text-[#141311]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          Default GST Rate (%)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={28}
                          value={gstSettings.defaultGstRate}
                          onChange={(e) =>
                            setGstSettings((s) => ({
                              ...s,
                              defaultGstRate: Number(e.target.value),
                            }))
                          }
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          Shipping GST Rate (%)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={28}
                          value={gstSettings.shippingGstRate}
                          onChange={(e) =>
                            setGstSettings((s) => ({
                              ...s,
                              shippingGstRate: Number(e.target.value),
                            }))
                          }
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          Invoice Prefix
                        </label>
                        <input
                          type="text"
                          maxLength={10}
                          value={gstSettings.invoicePrefix}
                          onChange={(e) =>
                            setGstSettings((s) => ({
                              ...s,
                              invoicePrefix: e.target.value.toUpperCase(),
                            }))
                          }
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs font-mono text-[#141311]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#141311] mb-1">
                          Return Window (days after delivery)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={60}
                          value={gstSettings.returnWindowDays}
                          onChange={(e) =>
                            setGstSettings((s) => ({
                              ...s,
                              returnWindowDays: Number(e.target.value),
                            }))
                          }
                          className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311]"
                        />
                      </div>
                    </div>

                    {gstErr && <p className="text-xs text-[#8C2D2D]">{gstErr}</p>}
                    {gstMsg && <p className="text-xs text-[#2B5D3A]">{gstMsg}</p>}
                    <button
                      type="submit"
                      disabled={gstSaving}
                      className="px-5 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] disabled:opacity-60"
                    >
                      {gstSaving ? 'Saving…' : 'Save GST & Invoice Settings'}
                    </button>
                  </form>

                  <div className="space-y-3">
                    <h4 className="font-serif text-xl text-[#141311]">
                      Generated Invoices ({invoices.length})
                    </h4>
                    {invoices.length === 0 ? (
                      <p className="text-xs text-[#5A554E]">
                        No invoices generated yet. Every new order automatically allocates a unique sequential invoice number.
                      </p>
                    ) : (
                      <div className="border border-[#DDD8CF] bg-[#FFFFFF] divide-y divide-[#DDD8CF]">
                        {invoices.map((inv) => (
                          <div
                            key={inv.id}
                            className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                          >
                            <div>
                              <p className="font-mono font-medium text-[#141311]">
                                {inv.invoiceNumber}{' '}
                                <span className="font-sans text-[#5A554E] font-normal">
                                  · {inv.orderNumber} ·{' '}
                                  {inv.invoiceType === 'tax_invoice'
                                    ? 'GST Tax Invoice'
                                    : 'Bill of Supply'}
                                </span>
                              </p>
                              <p className="text-[#5A554E] mt-0.5">
                                {inv.customerName} · {formatINRDec(inv.grandTotal)} ·{' '}
                                {inv.paymentStatus}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={invoiceBusyId === inv.id}
                                onClick={() => void handleInvoiceAction(inv.id, 'download')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#141311] text-[#F8F6F1] text-[11px] font-medium disabled:opacity-60"
                              >
                                <Download className="w-3 h-3" />
                                PDF
                              </button>
                              <button
                                type="button"
                                disabled={invoiceBusyId === inv.id}
                                onClick={() => void handleInvoiceAction(inv.id, 'print')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#141311] text-[#141311] text-[11px] font-medium disabled:opacity-60"
                              >
                                <Printer className="w-3 h-3" />
                                Print
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : activeTab === 'reviews' && isAdmin ? (
                <div className="space-y-5">
                  <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h3 className="font-serif text-xl text-[#141311]">
                        Reviews Moderation
                      </h3>
                      <p className="text-xs text-[#5A554E] mt-0.5">
                        Verified Buyer status is strictly system-verified from delivered orders and cannot be toggled manually.
                      </p>
                    </div>
                    <div className="text-right text-xs text-[#5A554E] tabular-nums">
                      <p className="font-serif text-2xl text-[#141311]">
                        {reviewSummary.avg.toFixed(1)} / 5
                      </p>
                      <p>
                        {reviewSummary.verifiedCount} verified · {reviewSummary.count} total
                      </p>
                    </div>
                  </div>

                  {reviewsLoading ? (
                    <p className="text-sm text-[#5A554E] py-8 text-center">
                      Loading reviews…
                    </p>
                  ) : reviews.length === 0 ? (
                    <p className="text-xs text-[#5A554E]">No reviews submitted yet.</p>
                  ) : (
                    <div className="divide-y divide-[#DDD8CF] border border-[#DDD8CF] bg-[#FFFFFF]">
                      {reviews.map((r) => (
                        <div
                          key={r.id}
                          className={`p-4 space-y-2 ${r.hidden ? 'opacity-60 bg-[#F8F6F1]' : ''}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-[#141311]">
                                {r.authorName}
                              </span>
                              <span className="text-[#5A554E]">· {r.productName}</span>
                              <span className="text-[#8A6D3B] tabular-nums">
                                · {r.rating}★
                              </span>
                              {r.verifiedBuyer ? (
                                <span className="inline-flex items-center gap-1 text-[#2B5D3A] border border-[#B8D8C2] bg-[#F3FAF5] px-1.5 py-0.5 text-[10px] font-medium">
                                  <BadgeCheck className="w-3 h-3" />
                                  Verified Buyer
                                  {r.orderNumber ? ` (${r.orderNumber})` : ''}
                                </span>
                              ) : (
                                <span className="text-[10px] px-1.5 py-0.5 border border-[#DDD8CF] text-[#767067]">
                                  Unverified
                                </span>
                              )}
                              {r.hidden && (
                                <span className="text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 bg-[#EFEDE7] text-[#5A554E]">
                                  Hidden
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleToggleReviewHidden(r)}
                                className="inline-flex items-center gap-1 px-2 py-1 border border-[#DDD8CF] text-[11px] text-[#141311] hover:bg-[#EFEDE7]"
                              >
                                {r.hidden ? (
                                  <>
                                    <Eye className="w-3 h-3" /> Show
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="w-3 h-3" /> Hide
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete review by ${r.authorName}`}
                                onClick={() => void handleDeleteReview(r.id)}
                                className="p-1.5 text-[#767067] hover:text-[#8C2D2D]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-xs text-[#141311] leading-relaxed">{r.comment}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : activeTab === 'workspace' && isAdmin ? (
                <WorkspaceManager
                  user={user}
                  orders={orders}
                  invoices={invoices}
                  onSignIn={onSignIn}
                />
              ) : activeTab === 'automation' && isAdmin ? (
                <div className="space-y-6">
                  {/* Live Integration Readiness */}
                  <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-serif text-xl text-[#141311]">
                        Integration Readiness
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          void fetch('/api/integrations/status')
                            .then((r) => r.json())
                            .then((d) => setIntegrations(d as IntegrationStatus))
                            .catch(() => undefined);
                        }}
                        className="inline-flex items-center gap-1 text-xs text-[#8A6D3B] hover:text-[#141311]"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Refresh
                      </button>
                    </div>
                    <p className="text-xs text-[#5A554E]">
                      Add missing API credentials securely in Settings → Secrets (never inside client fields).
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      {(
                        [
                          { label: 'Razorpay', ok: integrations?.razorpay },
                          { label: 'Razorpay Webhook', ok: integrations?.razorpayWebhook },
                          { label: 'SMTP Email', ok: integrations?.smtpEmail },
                          { label: 'WhatsApp API', ok: integrations?.whatsapp },
                          { label: 'Delhivery API', ok: integrations?.delhivery },
                          { label: 'Shiprocket API', ok: integrations?.shiprocket },
                          { label: 'Blue Dart API', ok: integrations?.bluedart },
                          { label: 'Courier Webhook', ok: integrations?.courierWebhook },
                        ] as { label: string; ok?: boolean }[]
                      ).map((item) => (
                        <div
                          key={item.label}
                          className="border border-[#DDD8CF] bg-[#F8F6F1] px-3 py-2"
                        >
                          <p className="text-[#141311] font-medium truncate">{item.label}</p>
                          <p
                            className={`text-[11px] mt-0.5 ${
                              item.ok ? 'text-[#2B5D3A]' : 'text-[#8A6D3B]'
                            }`}
                          >
                            {item.ok ? 'Connected' : 'Not configured'}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Notification & Courier Settings */}
                  <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 space-y-5">
                    <h4 className="font-serif text-lg text-[#141311]">
                      Notification &amp; Courier Preferences
                    </h4>
                    <div className="flex flex-wrap gap-6 text-xs text-[#141311]">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={notifySettings.emailEnabled}
                          onChange={(e) =>
                            setNotifySettings((s) => ({
                              ...s,
                              emailEnabled: e.target.checked,
                            }))
                          }
                          className="accent-[#141311]"
                        />
                        Email Notifications (SMTP)
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={notifySettings.whatsappEnabled}
                          onChange={(e) =>
                            setNotifySettings((s) => ({
                              ...s,
                              whatsappEnabled: e.target.checked,
                            }))
                          }
                          className="accent-[#141311]"
                        />
                        WhatsApp Cloud API (opt-in only)
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {(Object.keys(NOTIFICATION_EVENT_LABELS) as NotificationEventKey[]).map(
                        (key) => (
                          <label
                            key={key}
                            className="flex items-center gap-2 text-[#5A554E] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(notifySettings.events[key])}
                              onChange={(e) =>
                                setNotifySettings((s) => ({
                                  ...s,
                                  events: { ...s.events, [key]: e.target.checked },
                                }))
                              }
                              className="accent-[#141311]"
                            />
                            {NOTIFICATION_EVENT_LABELS[key]}
                          </label>
                        )
                      )}
                    </div>

                    <div className="pt-4 border-t border-[#DDD8CF] space-y-3">
                      <label className="block text-xs font-medium text-[#141311]">
                        Default Live Tracking Provider
                      </label>
                      <select
                        value={courierSettings.defaultProvider}
                        onChange={(e) =>
                          setCourierSettings((s) => ({
                            ...s,
                            defaultProvider: e.target.value as CourierProvider,
                          }))
                        }
                        className="w-full sm:w-64 px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311]"
                      >
                        <option value="delhivery">Delhivery</option>
                        <option value="shiprocket">Shiprocket</option>
                        <option value="bluedart">Blue Dart</option>
                        <option value="manual">Manual Only</option>
                      </select>
                      <div className="flex flex-wrap gap-5 text-xs text-[#5A554E]">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={courierSettings.delhiveryEnabled}
                            onChange={(e) =>
                              setCourierSettings((s) => ({
                                ...s,
                                delhiveryEnabled: e.target.checked,
                              }))
                            }
                            className="accent-[#141311]"
                          />
                          Delhivery
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={courierSettings.shiprocketEnabled}
                            onChange={(e) =>
                              setCourierSettings((s) => ({
                                ...s,
                                shiprocketEnabled: e.target.checked,
                              }))
                            }
                            className="accent-[#141311]"
                          />
                          Shiprocket
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={courierSettings.bluedartEnabled}
                            onChange={(e) =>
                              setCourierSettings((s) => ({
                                ...s,
                                bluedartEnabled: e.target.checked,
                              }))
                            }
                            className="accent-[#141311]"
                          />
                          Blue Dart
                        </label>
                      </div>
                    </div>

                    {autoErr && <p className="text-xs text-[#8C2D2D]">{autoErr}</p>}
                    {autoMsg && <p className="text-xs text-[#2B5D3A]">{autoMsg}</p>}
                    <button
                      type="button"
                      onClick={() => void handleSaveAutomation()}
                      className="px-5 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420]"
                    >
                      Save Preferences
                    </button>
                  </div>

                  {/* Notification Delivery Logs */}
                  <div className="space-y-2.5">
                    <h4 className="font-serif text-lg text-[#141311]">
                      Notification Delivery History ({notifyLogs.length})
                    </h4>
                    {notifyLogs.length === 0 ? (
                      <p className="text-xs text-[#5A554E]">
                        No notifications logged yet. Every order update records honest delivery status here.
                      </p>
                    ) : (
                      <div className="border border-[#DDD8CF] bg-[#FFFFFF] divide-y divide-[#DDD8CF] max-h-72 overflow-y-auto">
                        {notifyLogs.map((log) => (
                          <div key={log.id} className="p-3 text-xs space-y-0.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono text-[#141311]">
                                {log.orderNumber} · {log.channel.toUpperCase()} · {log.event}
                              </span>
                              <span
                                className={`text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border ${
                                  log.status === 'sent'
                                    ? 'border-[#B8D8C2] text-[#2B5D3A]'
                                    : log.status === 'failed'
                                      ? 'border-[#E2B8B8] text-[#8C2D2D]'
                                      : 'border-[#DDD8CF] text-[#5A554E]'
                                }`}
                              >
                                {log.status.replace('_', ' ')}
                              </span>
                            </div>
                            <p className="text-[#5A554E]">
                              {log.recipient} — {log.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : activeTab === 'settings' && isAdmin ? (
                <form onSubmit={handleSaveSettings} className="space-y-5">
                  <div>
                    <h3 className="font-serif text-xl text-[#141311] mb-1">
                      Edit Storefront &amp; Razorpay
                    </h3>
                    <p className="text-xs text-[#5A554E] leading-relaxed">
                      Edit homepage copy, announcement banner, contact number, and Razorpay hosted link live.
                    </p>
                  </div>

                  <div className="border border-[#DDD8CF] bg-[#FFFFFF] p-4 space-y-1.5">
                    <p className="text-xs font-medium text-[#141311]">
                      Razorpay Checkout API Status:{' '}
                      <span className={razorpayConfigured ? 'text-[#2B5D3A]' : 'text-[#8A6D3B]'}>
                        {razorpayConfigured ? 'Connected' : 'Waiting for API Keys'}
                      </span>
                    </p>
                    {razorpayConfigured ? (
                      <p className="text-xs text-[#2B5D3A] leading-relaxed">
                        Live Razorpay Checkout is connected and ready to accept UPI, Cards, and Netbanking.
                      </p>
                    ) : (
                      <p className="text-xs text-[#5A554E] leading-relaxed">
                        Add <span className="font-mono">RAZORPAY_KEY_ID</span> and{' '}
                        <span className="font-mono">RAZORPAY_KEY_SECRET</span> in Settings → Secrets.
                      </p>
                    )}
                    <div className="pt-3 mt-3 border-t border-[#E6E0D6] space-y-2">
                      <p className="text-xs font-medium text-[#141311]">
                        Verified Payment Method Logos Shown on Storefront
                      </p>
                      <p className="text-[11px] text-[#5A554E] leading-relaxed">
                        Select <strong>only</strong> the payment methods currently enabled in your Razorpay Dashboard. Unchecked methods will not be shown to shoppers.
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                        {RAZORPAY_PAYMENT_METHODS.map((m) => {
                          const checked = enabledPaymentMethods.includes(m.key);
                          return (
                            <label
                              key={m.key}
                              className="flex items-center gap-2 text-xs text-[#141311] bg-[#F8F6F1] border border-[#DDD8CF] px-2.5 py-2 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setEnabledPaymentMethods((prev) =>
                                      prev.includes(m.key) ? prev : [...prev, m.key]
                                    );
                                  } else {
                                    setEnabledPaymentMethods((prev) =>
                                      prev.filter((x) => x !== m.key)
                                    );
                                  }
                                }}
                                className="accent-[#141311]"
                              />
                              <span>{m.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#141311] mb-1.5">
                      Top Announcement Strip (optional)
                    </label>
                    <input
                      type="text"
                      value={announcementText}
                      onChange={(e) => setAnnouncementText(e.target.value)}
                      maxLength={BLUEPRINT_LIMITS.announcementTextMax}
                      className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-sm text-[#141311]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#141311] mb-1.5">
                      Merchant Display Name
                    </label>
                    <input
                      type="text"
                      value={merchantName}
                      onChange={(e) => setMerchantName(e.target.value)}
                      required
                      maxLength={BLUEPRINT_LIMITS.merchantName.max}
                      className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-sm text-[#141311]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#141311] mb-1.5">
                      Hero Small Tagline
                    </label>
                    <input
                      type="text"
                      value={heroKicker}
                      onChange={(e) => setHeroKicker(e.target.value)}
                      maxLength={BLUEPRINT_LIMITS.heroKickerMax}
                      className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-sm text-[#141311]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#141311] mb-1.5">
                      Hero Main Headline
                    </label>
                    <input
                      type="text"
                      value={heroTitle}
                      onChange={(e) => setHeroTitle(e.target.value)}
                      required
                      maxLength={BLUEPRINT_LIMITS.heroTitle.max}
                      className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-sm text-[#141311]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#141311] mb-1.5">
                      Hero Subtitle
                    </label>
                    <textarea
                      rows={3}
                      value={heroSubtitle}
                      onChange={(e) => setHeroSubtitle(e.target.value)}
                      maxLength={BLUEPRINT_LIMITS.heroSubtitleMax}
                      className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-sm text-[#141311] resize-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#141311] mb-1.5">
                      Hosted Razorpay Payment Page URL (optional)
                    </label>
                    <input
                      type="url"
                      value={paymentLinkUrl}
                      onChange={(e) => setPaymentLinkUrl(e.target.value)}
                      placeholder="https://rzp.io/l/your-payment-page"
                      className="w-full px-3.5 py-2.5 bg-[#FFFFFF] border border-[#DDD8CF] text-sm text-[#141311]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#141311] mb-1.5">
                      Store Contact / WhatsApp Phone
                    </label>
                    <div className="flex items-stretch bg-[#FFFFFF] border border-[#DDD8CF]">
                      <span className="inline-flex items-center px-3 bg-[#EFEDE7] border-r border-[#DDD8CF] text-sm font-medium text-[#141311]">
                        +91
                      </span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(stripIndiaPrefix(e.target.value))}
                        maxLength={10}
                        className="w-full px-3.5 py-2.5 bg-transparent text-sm tabular-nums text-[#141311] focus:outline-none"
                      />
                    </div>
                  </div>

                  {settingsError && <p className="text-xs text-[#8C2D2D]">{settingsError}</p>}
                  {settingsSaved && (
                    <p className="text-xs text-[#2B5D3A]">Storefront updated and saved live.</p>
                  )}
                  <button
                    type="submit"
                    className="px-6 py-2.5 bg-[#141311] text-[#F8F6F1] text-sm font-medium hover:bg-[#262420]"
                  >
                    Save Store Changes
                  </button>

                  {/* Promo Coupons */}
                  <div className="pt-6 mt-6 border-t border-[#DDD8CF] space-y-4">
                    <h4 className="font-serif text-lg text-[#141311]">Promo Coupons</h4>
                    <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-3.5 space-y-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={couponCode}
                          onChange={(e) =>
                            setCouponCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
                          }
                          placeholder="BAWA10"
                          className="px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs font-mono"
                        />
                        <select
                          value={couponType}
                          onChange={(e) => setCouponType(e.target.value as 'percent' | 'flat')}
                          className="px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs"
                        >
                          <option value="percent">% Off</option>
                          <option value="flat">Flat ₹ Off</option>
                        </select>
                        <input
                          type="number"
                          value={couponValue}
                          onChange={(e) => setCouponValue(e.target.value)}
                          placeholder="Value"
                          className="px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums"
                        />
                        <input
                          type="number"
                          value={couponMinSubtotal}
                          onChange={(e) => setCouponMinSubtotal(e.target.value)}
                          placeholder="Min subtotal ₹"
                          className="px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums"
                        />
                      </div>
                      <input
                        type="text"
                        value={couponDesc}
                        onChange={(e) => setCouponDesc(e.target.value)}
                        placeholder="Short description"
                        className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveCoupon()}
                        className="px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium"
                      >
                        Add Coupon
                      </button>
                      {couponErr && <p className="text-xs text-[#8C2D2D]">{couponErr}</p>}
                      {couponMsg && <p className="text-xs text-[#2B5D3A]">{couponMsg}</p>}
                    </div>
                    {coupons.length > 0 && (
                      <div className="divide-y divide-[#DDD8CF] border border-[#DDD8CF] bg-[#FFFFFF]">
                        {coupons.map((c) => (
                          <div
                            key={c.code}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <span>
                              <strong className="font-mono">{c.code}</strong> ·{' '}
                              {c.type === 'percent' ? `${c.value}%` : formatINR(c.value)} off
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleToggleCoupon(c)}
                                className={`px-2 py-0.5 border text-[11px] ${
                                  c.active
                                    ? 'border-[#2B5D3A] text-[#2B5D3A]'
                                    : 'border-[#DDD8CF] text-[#767067]'
                                }`}
                              >
                                {c.active ? 'Active' : 'Paused'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteCoupon(c.code)}
                                className="p-1 text-[#767067] hover:text-[#8C2D2D]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Subscribers */}
                  <div className="pt-6 border-t border-[#DDD8CF] space-y-2">
                    <h4 className="font-serif text-lg text-[#141311]">
                      Newsletter Subscribers ({subscribers.length})
                    </h4>
                    {subscribers.length === 0 ? (
                      <p className="text-xs text-[#5A554E]">No signups yet.</p>
                    ) : (
                      <div className="max-h-36 overflow-y-auto border border-[#DDD8CF] bg-[#FFFFFF] divide-y divide-[#DDD8CF]">
                        {subscribers.map((s) => (
                          <div key={s.id} className="px-3 py-1.5 text-xs">
                            {s.email}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </form>
              ) : (
                <div className="space-y-6">
                  {errorMsg && (
                    <p className="text-xs text-[#8C2D2D] border border-[#E2B8B8] bg-[#FDF5F5] px-3 py-2">
                      {errorMsg}
                    </p>
                  )}

                  {/* Admin Return & Cancellation Refund Queue */}
                  {isAdmin && returnRequests.length > 0 && (
                    <div className="border border-[#8A6D3B]/40 bg-[#FFFFFF] p-4 space-y-3">
                      <h3 className="font-serif text-lg text-[#141311]">
                        Return &amp; Refund Requests ({returnRequests.length})
                      </h3>
                      <div className="divide-y divide-[#DDD8CF]">
                        {returnRequests.map((req) => (
                          <div key={req.id} className="py-3 first:pt-0 space-y-2 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono font-medium text-[#141311]">
                                {req.orderNumber} · {req.reason}
                              </span>
                              <span className="uppercase text-[10px] tracking-[0.06em] px-2 py-0.5 border border-[#DDD8CF] text-[#8A6D3B]">
                                {req.status}
                              </span>
                            </div>
                            <p className="text-[#5A554E]">
                              {req.customerName} · {req.customerPhone}
                              {req.details ? ` — ${req.details}` : ''}
                            </p>
                            {req.status === 'requested' && (
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={savingId === req.id}
                                  onClick={() => void handleProcessReturn(req, 'approved')}
                                  className="px-3 py-1 bg-[#141311] text-[#F8F6F1] text-[11px]"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={savingId === req.id}
                                  onClick={() => void handleProcessReturn(req, 'refunded')}
                                  className="px-3 py-1 border border-[#2B5D3A] text-[#2B5D3A] text-[11px]"
                                >
                                  Mark / Trigger Refund
                                </button>
                                <button
                                  type="button"
                                  disabled={savingId === req.id}
                                  onClick={() => void handleProcessReturn(req, 'rejected')}
                                  className="px-3 py-1 border border-[#8C2D2D]/40 text-[#8C2D2D] text-[11px]"
                                >
                                  Decline
                                </button>
                              </div>
                            )}
                            {req.status === 'approved' && (
                              <button
                                type="button"
                                disabled={savingId === req.id}
                                onClick={() => void handleProcessReturn(req, 'refunded')}
                                className="px-3 py-1 border border-[#2B5D3A] text-[#2B5D3A] text-[11px]"
                              >
                                Complete Refund
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {!isAdmin && user && (
                    <CustomerLoyaltyPreferencesCard user={user} />
                  )}

                  {loading ? (
                    <p className="text-sm text-[#5A554E] py-12 text-center">
                      Loading orders…
                    </p>
                  ) : orders.length === 0 ? (
                    <div className="py-12 text-center">
                      <p className="font-serif text-2xl text-[#141311] mb-2">
                        No booked orders yet
                      </p>
                      <p className="text-sm text-[#5A554E]">
                        Both guest and Google-authenticated orders appear here live.
                      </p>
                    </div>
                  ) : (
                    orders.map((order) => (
                      <article
                        key={order.id}
                        className="border-b border-[#DDD8CF] pb-6 last:border-b-0 space-y-3"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-serif text-xl text-[#141311] tabular-nums">
                                {order.orderNumber}
                              </h3>
                              <span className="text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border border-[#DDD8CF] bg-[#FFFFFF] text-[#5A554E]">
                                {order.isGuest ? 'Guest' : 'Account'}
                              </span>
                              <span
                                className={`text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border ${
                                  order.paymentStatus === 'paid'
                                    ? 'border-[#B8D8C2] text-[#2B5D3A]'
                                    : order.paymentStatus === 'refunded'
                                      ? 'border-[#8A6D3B]/50 text-[#8A6D3B]'
                                      : order.paymentStatus === 'failed'
                                        ? 'border-[#E2B8B8] text-[#8C2D2D]'
                                        : 'border-[#DDD8CF] text-[#5A554E]'
                                }`}
                              >
                                {order.paymentStatus || 'pending'}
                              </span>
                            </div>
                            <p className="text-xs text-[#5A554E] mt-0.5">
                              {STATUS_LABELS[order.status]} ·{' '}
                              {order.paymentMethod === 'razorpay'
                                ? 'Razorpay'
                                : 'Cash on Delivery'}
                              {order.invoiceNumber ? ` · Inv: ${order.invoiceNumber}` : ''}
                            </p>
                          </div>
                          <span className="text-base font-medium text-[#141311] tabular-nums">
                            {formatINR(order.totalAmount)}
                          </span>
                        </div>

                        <div className="text-xs text-[#5A554E] space-y-1">
                          {order.items.map((item, idx) => (
                            <div key={idx} className="flex justify-between gap-2">
                              <span>
                                {item.quantity} × {item.productName} ({item.variantLabel || item.finish})
                                {item.variantSku ? (
                                  <span className="ml-1 font-mono text-[10px] text-[#767067]">
                                    [{item.variantSku}]
                                  </span>
                                ) : null}
                              </span>
                              <span className="tabular-nums">
                                {formatINR(item.unitPrice * item.quantity)}
                              </span>
                            </div>
                          ))}
                          {order.giftPack && (
                            <div className="flex justify-between gap-2 text-[#8A6D3B]">
                              <span>Gift Pack</span>
                              <span className="tabular-nums">
                                {formatINR(order.giftPackFee ?? 100)}
                              </span>
                            </div>
                          )}
                          {order.discountAmount && order.discountAmount > 0 ? (
                            <div className="flex justify-between gap-2 text-[#2B5D3A]">
                              <span>
                                Promo{order.discountCode ? ` (${order.discountCode})` : ''}
                              </span>
                              <span className="tabular-nums">
                                −{formatINR(order.discountAmount)}
                              </span>
                            </div>
                          ) : null}
                        </div>

                        <div className="text-xs text-[#5A554E] pt-1">
                          <span className="text-[#141311] font-medium">
                            {order.customerName}
                          </span>
                          {' · '}
                          {order.customerPhone}
                          {order.customerEmail ? ` · ${order.customerEmail}` : ''}
                          <br />
                          {order.deliveryAddress}, {order.city}
                          {order.shippingState ? `, ${order.shippingState}` : ''} —{' '}
                          {order.postalCode}
                        </div>

                        {order.paymentRef && (
                          <p className="text-xs text-[#5A554E]">
                            Payment ID:{' '}
                            <span className="font-mono text-[#141311]">
                              {order.paymentRef}
                            </span>
                          </p>
                        )}

                        {isAdmin && (
                          <div className="pt-2 border-t border-[#DDD8CF]/70 space-y-2">
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                              <input
                                type="text"
                                aria-label={`AWB number for ${order.orderNumber}`}
                                maxLength={BLUEPRINT_LIMITS.awbMax}
                                value={
                                  awbDrafts[order.id]?.awbNumber ??
                                  order.awbNumber ??
                                  ''
                                }
                                onChange={(e) => {
                                  const cleaned = e.target.value
                                    .replace(/[^a-zA-Z0-9-]/g, '')
                                    .slice(0, BLUEPRINT_LIMITS.awbMax);
                                  setAwbDrafts((prev) => ({
                                    ...prev,
                                    [order.id]: {
                                      awbNumber: cleaned,
                                      courierName:
                                        prev[order.id]?.courierName ??
                                        order.courierName ??
                                        '',
                                    },
                                  }));
                                }}
                                placeholder="AWB Number"
                                className="sm:col-span-5 px-2.5 py-1.5 text-xs font-mono bg-[#FFFFFF] border border-[#DDD8CF]"
                              />
                              <input
                                type="text"
                                aria-label={`Courier name for ${order.orderNumber}`}
                                maxLength={BLUEPRINT_LIMITS.courierMax}
                                value={
                                  awbDrafts[order.id]?.courierName ??
                                  order.courierName ??
                                  ''
                                }
                                onChange={(e) => {
                                  const val = e.target.value.slice(
                                    0,
                                    BLUEPRINT_LIMITS.courierMax
                                  );
                                  setAwbDrafts((prev) => ({
                                    ...prev,
                                    [order.id]: {
                                      awbNumber:
                                        prev[order.id]?.awbNumber ??
                                        order.awbNumber ??
                                        '',
                                      courierName: val,
                                    },
                                  }));
                                }}
                                placeholder="Courier (Delhivery / Shiprocket / Blue Dart)"
                                className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-[#FFFFFF] border border-[#DDD8CF]"
                              />
                              <button
                                type="button"
                                disabled={savingId === order.id}
                                onClick={() => void handleSaveTracking(order)}
                                className="sm:col-span-3 px-3 py-1.5 bg-[#141311] text-[#F8F6F1] text-xs font-medium disabled:opacity-60"
                              >
                                {trackingSavedId === order.id ? 'Saved' : 'Save AWB'}
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          {order.invoiceId && (
                            <>
                              <button
                                type="button"
                                disabled={invoiceBusyId === order.invoiceId}
                                onClick={() =>
                                  void handleInvoiceAction(order.invoiceId, 'download')
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#141311] text-[11px] font-medium text-[#141311] hover:bg-[#EFEDE7] disabled:opacity-60"
                              >
                                <Download className="w-3 h-3" />
                                Invoice PDF
                              </button>
                              <button
                                type="button"
                                disabled={invoiceBusyId === order.invoiceId}
                                onClick={() =>
                                  void handleInvoiceAction(order.invoiceId, 'print')
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#DDD8CF] text-[11px] text-[#5A554E] hover:text-[#141311] disabled:opacity-60"
                              >
                                <Printer className="w-3 h-3" />
                                Print
                              </button>
                            </>
                          )}

                          {order.status === 'pending' &&
                            storeSettings.paymentLinkUrl &&
                            storeSettings.paymentLinkUrl.startsWith('https://') && (
                              <a
                                href={storeSettings.paymentLinkUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-[#8A6D3B] underline underline-offset-4"
                              >
                                Payment Page
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}

                          {isAdmin && (
                            <div className="ml-auto flex items-center gap-2">
                              <select
                                aria-label={`Update status for ${order.orderNumber}`}
                                value={order.status}
                                disabled={savingId === order.id}
                                onChange={(e) =>
                                  void handleUpdateStatus(
                                    order,
                                    e.target.value as OrderStatus
                                  )
                                }
                                className="px-2.5 py-1.5 text-xs bg-[#FFFFFF] border border-[#DDD8CF] text-[#141311]"
                              >
                                {(Object.keys(STATUS_LABELS) as OrderStatus[]).map((st) => (
                                  <option key={st} value={st}>
                                    {STATUS_LABELS[st]}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                aria-label={`Delete ${order.orderNumber}`}
                                onClick={() => void handleDeleteOrder(order)}
                                className="p-1.5 text-[#767067] hover:text-[#8C2D2D]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </article>
                    ))
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

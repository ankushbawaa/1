import { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  CloudUpload,
  Download,
  ExternalLink,
  PackageCheck,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { ADMIN_EMAIL, db } from '../lib/firebase';
import {
  LocalGuestOrderRef,
  computeOrderLookupKey,
  readLocalGuestOrders,
} from '../lib/crypto';
import { downloadInvoicePdf, printInvoicePdf } from '../lib/invoicePdf';
import {
  connectGoogleWorkspace,
  getCachedAccessToken,
  uploadInvoicePdfToDrive,
} from '../lib/workspace';
import { dispatchOrderNotification } from '../lib/notifications';
import {
  BLUEPRINT_LIMITS,
  CourierSettings,
  DEFAULT_COURIER_SETTINGS,
  DEFAULT_GST_SETTINGS,
  DEFAULT_NOTIFICATION_SETTINGS,
  GstSettings,
  InvoiceRecord,
  LiveTrackingResponse,
  NotificationSettings,
  OrderLookupRecord,
  OrderRecord,
  OrderStatus,
  PublicTrackingRecord,
  ReturnStatus,
  formatINR,
} from '../types';

type TrackMode = 'order_mobile' | 'order_id' | 'awb';

interface TrackOrderPageProps {
  user: User | null;
  onSignIn: () => void;
  onNavigateOrder: () => void;
}

const TIMELINE_STEPS: {
  status: Exclude<OrderStatus, 'cancelled' | 'returned'>;
  label: string;
}[] = [
  { status: 'pending', label: 'Order Placed' },
  { status: 'payment_verified', label: 'Confirmed' },
  { status: 'dispatched', label: 'Dispatched' },
  { status: 'out_for_delivery', label: 'Out for Delivery' },
  { status: 'delivered', label: 'Delivered' },
];

const STATUS_INDEX: Record<OrderStatus, number> = {
  pending: 0,
  payment_verified: 1,
  dispatched: 2,
  out_for_delivery: 3,
  delivered: 4,
  cancelled: -1,
  returned: -2,
};

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending Confirmation',
  payment_verified: 'Payment Verified',
  dispatched: 'Dispatched',
  out_for_delivery: 'Out for Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
};

const RETURN_LABELS: Record<ReturnStatus, string> = {
  none: '',
  requested: 'Return Requested',
  approved: 'Return Approved',
  rejected: 'Return Declined',
  refunded: 'Refunded',
};

const RETURN_REASONS = [
  'Damaged during transit',
  'Received wrong design or finish',
  'Missing piece or clasp defect',
  'Size or weight not as expected',
  'Other reason',
];

function stripIndiaDigits(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 10);
}

export function TrackOrderPage({
  user,
  onSignIn,
  onNavigateOrder,
}: TrackOrderPageProps) {
  const isAdmin =
    Boolean(user) &&
    user?.email === ADMIN_EMAIL &&
    Boolean(user?.emailVerified);

  const [trackMode, setTrackMode] = useState<TrackMode>('order_mobile');
  const [orderInput, setOrderInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [awbInput, setAwbInput] = useState('');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Settings needed for return window, provider fallback, and notification toggles
  const [gstSettings, setGstSettings] = useState<GstSettings>(DEFAULT_GST_SETTINGS);
  const [courierSettings, setCourierSettings] = useState<CourierSettings>(
    DEFAULT_COURIER_SETTINGS
  );
  const [notifySettings, setNotifySettings] = useState<NotificationSettings>(
    DEFAULT_NOTIFICATION_SETTINGS
  );

  // Guest verified lookup state (full order details + self-service)
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [verifiedLookup, setVerifiedLookup] = useState<{
    lookupKey: string;
    phone10: string;
    data: OrderLookupRecord;
  } | null>(null);
  const [publicResult, setPublicResult] = useState<PublicTrackingRecord | null>(null);

  // Device-local guest orders (auto-shown after Guest Checkout on this browser)
  const [localGuestRefs, setLocalGuestRefs] = useState<LocalGuestOrderRef[]>([]);
  const [localGuestRecords, setLocalGuestRecords] = useState<
    Array<{ ref: LocalGuestOrderRef; data: OrderLookupRecord }>
  >([]);

  // Live courier tracking results keyed by AWB
  const [liveTrackMap, setLiveTrackMap] = useState<
    Record<string, { loading: boolean; data?: LiveTrackingResponse }>
  >({});

  // Invoice action busy state
  const [invoiceBusyId, setInvoiceBusyId] = useState<string | null>(null);
  const [invoiceNotice, setInvoiceNotice] = useState('');
  const [driveBusyId, setDriveBusyId] = useState<string | null>(null);
  const [driveSavedMap, setDriveSavedMap] = useState<Record<string, { link?: string; name: string }>>({});

  // Cancel / Return modal or inline state keyed by orderNumber
  const [cancelDraftOrder, setCancelDraftOrder] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [returnDraftOrder, setReturnDraftOrder] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState(RETURN_REASONS[0]);
  const [returnDetails, setReturnDetails] = useState('');
  const [actionBusyOrder, setActionBusyOrder] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ order: string; text: string; isError?: boolean } | null>(null);

  useEffect(() => {
    setLocalGuestRefs(readLocalGuestOrders());
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadMeta = async () => {
      try {
        const [gstSnap, courierSnap, notifSnap] = await Promise.all([
          getDoc(doc(db, 'gstSettings', 'public')).catch(() => null),
          getDoc(doc(db, 'courierSettings', 'default')).catch(() => null),
          getDoc(doc(db, 'notificationSettings', 'default')).catch(() => null),
        ]);
        if (cancelled) return;
        if (gstSnap?.exists()) {
          setGstSettings({
            ...DEFAULT_GST_SETTINGS,
            ...(gstSnap.data() as Partial<GstSettings>),
          });
        }
        if (courierSnap?.exists()) {
          setCourierSettings({
            ...DEFAULT_COURIER_SETTINGS,
            ...(courierSnap.data() as Partial<CourierSettings>),
          });
        }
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
      } catch {
        // Fall back to defaults
      }
    };
    void loadMeta();
    return () => {
      cancelled = true;
    };
  }, []);

  // Load device-local guest order statuses from SHA-256 lookup records
  useEffect(() => {
    if (localGuestRefs.length === 0) {
      setLocalGuestRecords([]);
      return;
    }
    let cancelled = false;
    const loadLocal = async () => {
      const results: Array<{ ref: LocalGuestOrderRef; data: OrderLookupRecord }> = [];
      for (const ref of localGuestRefs.slice(0, 8)) {
        try {
          const snap = await getDoc(doc(db, 'orderLookups', ref.lookupKey));
          if (snap.exists()) {
            results.push({ ref, data: snap.data() as OrderLookupRecord });
          }
        } catch {
          // Skip inaccessible records
        }
      }
      if (!cancelled) setLocalGuestRecords(results);
    };
    void loadLocal();
    return () => {
      cancelled = true;
    };
  }, [localGuestRefs]);

  useEffect(() => {
    if (!user) {
      setOrders([]);
      setErrorMsg('');
      return;
    }
    let cancelled = false;
    const fetchOrders = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const ref = collection(db, 'orders');
        const q = isAdmin
          ? query(ref, orderBy('createdAt', 'desc'), limit(50))
          : query(
              ref,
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
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('index')) {
          try {
            const ref = collection(db, 'orders');
            const fallbackQ = isAdmin
              ? query(ref, limit(50))
              : query(ref, where('customerUid', '==', user.uid), limit(25));
            const snap = await getDocs(fallbackQ);
            if (cancelled) return;
            const list: OrderRecord[] = snap.docs
              .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<OrderRecord, 'id'>),
              }))
              .sort((a, b) => {
                const ta = a.createdAt?.toMillis() ?? 0;
                const tb = b.createdAt?.toMillis() ?? 0;
                return tb - ta;
              });
            setOrders(list);
          } catch {
            setErrorMsg('Unable to load your orders right now.');
          }
        } else {
          setErrorMsg('Unable to load your orders right now.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetchOrders();
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin]);

  const fetchLiveTracking = useCallback(
    async (awb: string, courierName?: string) => {
      const cleanAwb = awb.trim();
      if (!cleanAwb) return;
      const providerHint = (courierName || courierSettings.defaultProvider || 'delhivery').toLowerCase();
      setLiveTrackMap((prev) => ({
        ...prev,
        [cleanAwb]: { loading: true, data: prev[cleanAwb]?.data },
      }));
      try {
        const res = await fetch(
          `/api/tracking/live?awb=${encodeURIComponent(cleanAwb)}&provider=${encodeURIComponent(providerHint)}`
        );
        const json = (await res.json()) as LiveTrackingResponse;
        setLiveTrackMap((prev) => ({
          ...prev,
          [cleanAwb]: { loading: false, data: json },
        }));
      } catch {
        setLiveTrackMap((prev) => ({
          ...prev,
          [cleanAwb]: {
            loading: false,
            data: {
              available: false,
              provider: courierName || 'Courier',
              awbNumber: cleanAwb,
              currentStatus: '',
              checkpoints: [],
              message: 'Live tracking unavailable right now. Please try again shortly.',
            },
          },
        }));
      }
    },
    [courierSettings.defaultProvider]
  );

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError('');
    setVerifiedLookup(null);
    setPublicResult(null);
    setInvoiceNotice('');

    if (trackMode === 'order_mobile') {
      const cleanOrder = orderInput.trim().toUpperCase();
      const phone10 = stripIndiaDigits(phoneInput);
      if (!BLUEPRINT_LIMITS.orderNumberRegex.test(cleanOrder)) {
        setLookupError('Order ID must follow the format BC-123456.');
        return;
      }
      if (phone10.length !== 10) {
        setLookupError('Enter the 10-digit mobile number used when placing the order.');
        return;
      }
      setLookupBusy(true);
      try {
        const key = await computeOrderLookupKey(cleanOrder, phone10);
        const snap = await getDoc(doc(db, 'orderLookups', key));
        if (!snap.exists()) {
          setLookupError(
            'No matching order found for this Order ID and mobile number. Double-check both and try again.'
          );
          return;
        }
        const data = snap.data() as OrderLookupRecord;
        setVerifiedLookup({ lookupKey: key, phone10, data });
        if (data.awbNumber) {
          void fetchLiveTracking(data.awbNumber, data.courierName);
        }
      } catch {
        setLookupError('Unable to retrieve order details right now.');
      } finally {
        setLookupBusy(false);
      }
      return;
    }

    // Quick PII-free public status check by Order ID or AWB
    setLookupBusy(true);
    try {
      let targetOrderNum = orderInput.trim().toUpperCase();
      if (trackMode === 'awb') {
        const cleanAwb = awbInput.trim();
        if (cleanAwb.length < 3) {
          setLookupError('Enter a valid courier AWB number.');
          return;
        }
        const awbSnap = await getDoc(doc(db, 'awbIndex', cleanAwb));
        if (!awbSnap.exists()) {
          setLookupError('No dispatched shipment found for this AWB number yet.');
          return;
        }
        const awbData = awbSnap.data() as { orderNumber?: string };
        if (!awbData.orderNumber) {
          setLookupError('No dispatched shipment found for this AWB number yet.');
          return;
        }
        targetOrderNum = awbData.orderNumber;
      } else if (!BLUEPRINT_LIMITS.orderNumberRegex.test(targetOrderNum)) {
        setLookupError('Order ID must follow the format BC-123456.');
        return;
      }

      const trackSnap = await getDoc(doc(db, 'publicTracking', targetOrderNum));
      if (!trackSnap.exists()) {
        setLookupError('No matching order found. Please check your reference and try again.');
        return;
      }
      const pub = trackSnap.data() as PublicTrackingRecord;
      setPublicResult(pub);
      if (pub.awbNumber) {
        void fetchLiveTracking(pub.awbNumber, pub.courierName);
      }
    } catch {
      setLookupError('Unable to check order status right now.');
    } finally {
      setLookupBusy(false);
    }
  };

  const handleInvoiceAction = async (
    invoiceId: string | undefined,
    mode: 'download' | 'print'
  ) => {
    if (!invoiceId) {
      setInvoiceNotice('Invoice is not available for this legacy order.');
      return;
    }
    setInvoiceBusyId(invoiceId);
    setInvoiceNotice('');
    try {
      const snap = await getDoc(doc(db, 'invoices', invoiceId));
      if (!snap.exists()) {
        setInvoiceNotice('Invoice record could not be found.');
        return;
      }
      const invoice = {
        id: snap.id,
        ...(snap.data() as Omit<InvoiceRecord, 'id'>),
      };
      if (mode === 'download') {
        await downloadInvoicePdf(invoice);
      } else {
        await printInvoicePdf(invoice);
      }
    } catch {
      setInvoiceNotice('Unable to generate invoice PDF right now.');
    } finally {
      setInvoiceBusyId(null);
    }
  };

  const handleSaveToDrive = async (invoiceId: string | undefined) => {
    if (!invoiceId) {
      setInvoiceNotice('Invoice is not available for this legacy order.');
      return;
    }
    setDriveBusyId(invoiceId);
    setInvoiceNotice('');
    try {
      let token = getCachedAccessToken();
      if (!token) {
        const connected = await connectGoogleWorkspace();
        token = connected.accessToken;
      }
      const snap = await getDoc(doc(db, 'invoices', invoiceId));
      if (!snap.exists()) {
        setInvoiceNotice('Invoice record could not be found.');
        return;
      }
      const invoice = {
        id: snap.id,
        ...(snap.data() as Omit<InvoiceRecord, 'id'>),
      };
      const file = await uploadInvoicePdfToDrive(token, invoice);
      setDriveSavedMap((prev) => ({
        ...prev,
        [invoiceId]: { link: file.webViewLink, name: file.name },
      }));
    } catch (err) {
      let msg =
        err instanceof Error ? err.message : 'Failed to save invoice to Google Drive.';
      if (
        msg.includes('access_denied') ||
        msg.includes('403') ||
        msg.includes('verification') ||
        msg.includes('testing')
      ) {
        msg =
          'Direct Google Drive export requires owner authorization. Please use "Download Invoice PDF" to save your invoice.';
      }
      setInvoiceNotice(msg);
    } finally {
      setDriveBusyId(null);
    }
  };

  const isWithinReturnWindow = (deliveredAtIso?: string, deliveredAtTs?: OrderRecord['deliveredAt']) => {
    const windowDays = Math.max(0, gstSettings.returnWindowDays ?? 7);
    if (windowDays === 0) return false;
    let ms = 0;
    if (deliveredAtIso) {
      const parsed = Date.parse(deliveredAtIso);
      if (!Number.isNaN(parsed)) ms = parsed;
    } else if (deliveredAtTs) {
      try {
        ms = deliveredAtTs.toMillis();
      } catch {
        ms = 0;
      }
    }
    if (!ms) return true; // If delivered without timestamp recorded yet, allow request
    const elapsedDays = (Date.now() - ms) / (1000 * 60 * 60 * 24);
    return elapsedDays <= windowDays;
  };

  const handleConfirmCancel = async (params: {
    orderId: string;
    orderNumber: string;
    lookupKey: string;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    paymentMethod: 'razorpay' | 'cod';
    paymentStatus?: string;
    paymentRef?: string;
    totalAmount: number;
    whatsappOptIn?: boolean;
  }) => {
    const reason = cancelReason.trim() || 'Cancelled by customer before dispatch';
    setActionBusyOrder(params.orderNumber);
    setActionMsg(null);
    try {
      // Update lookup record (allowed by firestore.rules before dispatch)
      await updateDoc(doc(db, 'orderLookups', params.lookupKey), {
        status: 'cancelled',
        cancelReason: reason.slice(0, 300),
        updatedAt: serverTimestamp(),
      });

      // Keep PII-free public tracking mirror in sync
      await updateDoc(doc(db, 'publicTracking', params.orderNumber), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);

      // If signed-in admin/user cancelled a paid Razorpay order, initiate refund API when available
      let refundNote = '';
      if (params.paymentMethod === 'razorpay' && params.paymentStatus === 'paid') {
        if (params.paymentRef && /^pay_[a-zA-Z0-9]+$/.test(params.paymentRef) && (isAdmin || user)) {
          const rfRes = await fetch('/api/payments/razorpay/refund', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              paymentId: params.paymentRef,
              orderNumber: params.orderNumber,
              amountInr: params.totalAmount,
            }),
          });
          const rfData = (await rfRes.json()) as {
            refunded?: boolean;
            refundId?: string;
            error?: string;
          };
          if (rfRes.ok && rfData.refunded) {
            refundNote = ` Refund initiated (${rfData.refundId}).`;
            void dispatchOrderNotification({
              event: 'order_refunded',
              orderNumber: params.orderNumber,
              customerName: params.customerName,
              customerEmail: params.customerEmail,
              customerPhone: params.customerPhone,
              whatsappOptIn: params.whatsappOptIn,
              totalAmount: params.totalAmount,
              statusLabel: `Refund Processed (${rfData.refundId})`,
              settings: notifySettings,
            });
          } else {
            refundNote = ' Refund has been queued for atelier processing.';
          }
        } else {
          // Guest cancellation on prepaid order: persist refund request for admin queue
          const nowIso = new Date().toISOString();
          await addDoc(collection(db, 'returnRequests'), {
            orderId: params.orderId,
            orderNumber: params.orderNumber,
            orderLookupKey: params.lookupKey,
            customerName: params.customerName,
            customerPhone: params.customerPhone,
            customerEmail: params.customerEmail || '',
            reason: 'Cancellation Refund',
            details: `Order cancelled before dispatch. Reason: ${reason}`.slice(0, 500),
            status: 'requested',
            createdAtIso: nowIso,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          refundNote = ' Your prepaid refund request has been queued for atelier review.';
        }
      }

      if (isAdmin && params.orderId) {
        await updateDoc(doc(db, 'orders', params.orderId), {
          status: 'cancelled',
          cancelReason: reason.slice(0, 300),
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }

      void dispatchOrderNotification({
        event: 'order_cancelled',
        orderNumber: params.orderNumber,
        customerName: params.customerName,
        customerEmail: params.customerEmail,
        customerPhone: params.customerPhone,
        whatsappOptIn: params.whatsappOptIn,
        totalAmount: params.totalAmount,
        statusLabel: 'Order Cancelled',
        settings: notifySettings,
      });

      // Reflect immediately in UI state
      setVerifiedLookup((prev) =>
        prev && prev.data.orderNumber === params.orderNumber
          ? {
              ...prev,
              data: { ...prev.data, status: 'cancelled', cancelReason: reason },
            }
          : prev
      );
      setLocalGuestRecords((prev) =>
        prev.map((row) =>
          row.data.orderNumber === params.orderNumber
            ? { ...row, data: { ...row.data, status: 'cancelled', cancelReason: reason } }
            : row
        )
      );
      setOrders((prev) =>
        prev.map((o) =>
          o.orderNumber === params.orderNumber
            ? { ...o, status: 'cancelled', cancelReason: reason }
            : o
        )
      );
      setCancelDraftOrder(null);
      setCancelReason('');
      setActionMsg({
        order: params.orderNumber,
        text: `Order ${params.orderNumber} has been cancelled.${refundNote}`,
      });
    } catch {
      setActionMsg({
        order: params.orderNumber,
        text: 'Unable to cancel this order right now. Please contact our concierge on WhatsApp.',
        isError: true,
      });
    } finally {
      setActionBusyOrder(null);
    }
  };

  const handleSubmitReturn = async (params: {
    orderId: string;
    orderNumber: string;
    lookupKey: string;
    customerName: string;
    customerPhone: string;
    customerEmail?: string;
    whatsappOptIn?: boolean;
  }) => {
    const cleanReason = returnReason.trim();
    const cleanDetails = returnDetails.trim();
    if (cleanReason.length < 3) {
      setActionMsg({
        order: params.orderNumber,
        text: 'Please choose a return reason.',
        isError: true,
      });
      return;
    }
    setActionBusyOrder(params.orderNumber);
    setActionMsg(null);
    try {
      const nowIso = new Date().toISOString();
      await addDoc(collection(db, 'returnRequests'), {
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        orderLookupKey: params.lookupKey,
        customerName: params.customerName,
        customerPhone: params.customerPhone,
        customerEmail: params.customerEmail || '',
        reason: cleanReason.slice(0, 160),
        details: cleanDetails.slice(0, 500),
        status: 'requested',
        createdAtIso: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'orderLookups', params.lookupKey), {
        returnStatus: 'requested',
        returnReason: cleanReason.slice(0, 300),
        updatedAt: serverTimestamp(),
      });

      void dispatchOrderNotification({
        event: 'return_requested',
        orderNumber: params.orderNumber,
        customerName: params.customerName,
        customerEmail: params.customerEmail,
        customerPhone: params.customerPhone,
        whatsappOptIn: params.whatsappOptIn,
        statusLabel: 'Return Request Received',
        settings: notifySettings,
      });

      setVerifiedLookup((prev) =>
        prev && prev.data.orderNumber === params.orderNumber
          ? {
              ...prev,
              data: { ...prev.data, returnStatus: 'requested', returnReason: cleanReason },
            }
          : prev
      );
      setLocalGuestRecords((prev) =>
        prev.map((row) =>
          row.data.orderNumber === params.orderNumber
            ? { ...row, data: { ...row.data, returnStatus: 'requested', returnReason: cleanReason } }
            : row
        )
      );
      setReturnDraftOrder(null);
      setReturnDetails('');
      setActionMsg({
        order: params.orderNumber,
        text: `Return request submitted for ${params.orderNumber}. Our studio will review and confirm pickup.`,
      });
    } catch {
      setActionMsg({
        order: params.orderNumber,
        text: 'Could not submit return request right now. Please try again or reach out on WhatsApp.',
        isError: true,
      });
    } finally {
      setActionBusyOrder(null);
    }
  };

  const getStepIcon = (stepStatus: Exclude<OrderStatus, 'cancelled' | 'returned'>) => {
    switch (stepStatus) {
      case 'pending':
        return ClipboardList;
      case 'payment_verified':
        return ShieldCheck;
      case 'dispatched':
        return Truck;
      case 'out_for_delivery':
        return Truck;
      case 'delivered':
        return PackageCheck;
    }
  };

  const renderTimeline = (status: OrderStatus) => {
    if (status === 'cancelled') {
      return (
        <div className="flex items-center gap-2.5 text-sm text-[#8C2D2D] py-2">
          <XCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>This order was cancelled. Contact the atelier if you need assistance.</span>
        </div>
      );
    }
    if (status === 'returned') {
      return (
        <div className="flex items-center gap-2.5 text-sm text-[#8A6D3B] py-2">
          <RotateCcw className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>This order has been returned and processed.</span>
        </div>
      );
    }
    const currentIdx = STATUS_INDEX[status];
    return (
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 py-1">
        {TIMELINE_STEPS.map((step, idx) => {
          const reached = idx <= currentIdx;
          const Icon =
            step.status === 'delivered' && reached
              ? CheckCircle2
              : getStepIcon(step.status);
          return (
            <div key={step.status} className="space-y-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-7 h-7 flex items-center justify-center border shrink-0 ${
                    reached
                      ? 'bg-[#141311] border-[#141311] text-[#F8F6F1]'
                      : 'bg-[#F8F6F1] border-[#DDD8CF] text-[#9E978B]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <div
                  className={`hidden sm:block h-px flex-1 ${
                    idx < TIMELINE_STEPS.length - 1
                      ? idx < currentIdx
                        ? 'bg-[#141311]'
                        : 'bg-[#DDD8CF]'
                      : 'bg-transparent'
                  }`}
                />
              </div>
              <p
                className={`text-[11px] leading-snug ${
                  reached ? 'font-medium text-[#141311]' : 'text-[#767067]'
                }`}
              >
                {step.label}
              </p>
            </div>
          );
        })}
      </div>
    );
  };

  const renderLiveCourierPanel = (awbNumber: string | undefined, courierName?: string) => {
    if (!awbNumber) return null;
    const state = liveTrackMap[awbNumber];
    return (
      <div className="border-t border-[#DDD8CF] pt-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-[#141311]">
            Live Courier Tracking ({courierName || courierSettings.defaultProvider})
          </p>
          <button
            type="button"
            disabled={state?.loading}
            onClick={() => void fetchLiveTracking(awbNumber, courierName)}
            className="inline-flex items-center gap-1.5 text-xs text-[#8A6D3B] hover:text-[#141311] disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${state?.loading ? 'animate-spin' : ''}`} />
            {state?.loading ? 'Checking courier…' : 'Refresh Live Status'}
          </button>
        </div>

        {!state ? (
          <p className="text-xs text-[#5A554E]">
            Tap Refresh Live Status to fetch real-time scans directly from the courier.
          </p>
        ) : state.loading ? (
          <p className="text-xs text-[#5A554E]">Fetching live updates…</p>
        ) : state.data?.available && state.data.checkpoints.length > 0 ? (
          <div className="border border-[#DDD8CF] overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F8F6F1] border-b border-[#DDD8CF] text-[#5A554E]">
                <tr>
                  <th className="py-2 px-3 font-medium">Date</th>
                  <th className="py-2 px-3 font-medium">Time</th>
                  <th className="py-2 px-3 font-medium">Courier Update</th>
                  <th className="py-2 px-3 font-medium">Location</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DDD8CF] bg-[#FFFFFF]">
                {state.data.checkpoints.map((cp, idx) => (
                  <tr key={`${cp.date}-${cp.time}-${idx}`}>
                    <td className="py-2 px-3 tabular-nums whitespace-nowrap text-[#141311]">
                      {cp.date}
                    </td>
                    <td className="py-2 px-3 tabular-nums whitespace-nowrap text-[#5A554E]">
                      {cp.time}
                    </td>
                    <td className="py-2 px-3 text-[#141311]">{cp.status}</td>
                    <td className="py-2 px-3 text-[#5A554E]">{cp.location}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex items-start gap-2 bg-[#F8F6F1] border border-[#DDD8CF] px-3.5 py-2.5 text-xs text-[#5A554E]">
            <AlertCircle className="w-4 h-4 text-[#8A6D3B] shrink-0 mt-0.5" />
            <span>
              {state.data?.message ||
                'Live tracking unavailable for this shipment right now.'}
            </span>
          </div>
        )}
      </div>
    );
  };

  const renderLookupCard = (
    data: OrderLookupRecord,
    lookupKey: string,
    phone10: string,
    badgeLabel?: string
  ) => {
    const canCancel = data.status === 'pending' || data.status === 'payment_verified';
    const canReturn =
      data.status === 'delivered' &&
      (data.returnStatus === 'none' || !data.returnStatus) &&
      isWithinReturnWindow(data.deliveredAtIso);
    const isCancelled = data.status === 'cancelled';

    return (
      <article
        key={`${lookupKey}-${data.orderNumber}`}
        className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#DDD8CF]">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-serif text-2xl text-[#141311]">{data.orderNumber}</h2>
              <span
                className={`text-xs font-medium ${
                  isCancelled ? 'text-[#8C2D2D]' : 'text-[#8A6D3B]'
                }`}
              >
                · {STATUS_LABELS[data.status]}
              </span>
              {badgeLabel && (
                <span className="text-[10px] uppercase tracking-[0.08em] px-2 py-0.5 border border-[#DDD8CF] bg-[#F8F6F1] text-[#5A554E]">
                  {badgeLabel}
                </span>
              )}
              {data.returnStatus && data.returnStatus !== 'none' && (
                <span className="text-[10px] uppercase tracking-[0.08em] px-2 py-0.5 border border-[#8A6D3B]/50 text-[#8A6D3B]">
                  {RETURN_LABELS[data.returnStatus]}
                </span>
              )}
            </div>
            <p className="text-xs text-[#5A554E] mt-1">
              {data.city}
              {data.shippingState ? `, ${data.shippingState}` : ''} — {data.postalCode} ·{' '}
              {data.paymentMethod === 'razorpay' ? 'Razorpay Online' : 'Cash on Delivery'}
              {data.paymentStatus ? ` · Payment: ${data.paymentStatus}` : ''}
            </p>
          </div>
          <span className="text-lg font-medium text-[#141311] tabular-nums shrink-0">
            {formatINR(data.totalAmount)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8F6F1] border border-[#DDD8CF] px-4 py-3 text-xs">
          <div>
            <span className="text-[#5A554E]">AWB Number: </span>
            {data.awbNumber ? (
              <span className="font-mono font-medium text-[#141311]">{data.awbNumber}</span>
            ) : (
              <span className="text-[#767067]">Pending dispatch</span>
            )}
          </div>
          {data.courierName && (
            <div>
              <span className="text-[#5A554E]">Courier: </span>
              <span className="font-medium text-[#141311]">{data.courierName}</span>
            </div>
          )}
          {data.invoiceNumber && (
            <div>
              <span className="text-[#5A554E]">Invoice: </span>
              <span className="font-mono text-[#141311]">{data.invoiceNumber}</span>
            </div>
          )}
        </div>

        {renderTimeline(data.status)}

        {renderLiveCourierPanel(data.awbNumber, data.courierName)}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[#DDD8CF] text-xs text-[#5A554E]">
          <div className="space-y-1.5">
            <p className="font-medium text-[#141311] mb-1">Items</p>
            {data.items.map((item, idx) => (
              <div key={idx} className="flex justify-between gap-2">
                <span>
                  {item.quantity} × {item.productName} ({item.finish})
                </span>
                <span className="tabular-nums text-[#141311]">
                  {formatINR(item.unitPrice * item.quantity)}
                </span>
              </div>
            ))}
            {data.giftPackFee > 0 && (
              <div className="flex justify-between gap-2 text-[#8A6D3B]">
                <span>Gift Keepsake Packaging</span>
                <span className="tabular-nums">{formatINR(data.giftPackFee)}</span>
              </div>
            )}
            {data.discountAmount > 0 && (
              <div className="flex justify-between gap-2 text-[#2B5D3A]">
                <span>Promo ({data.discountCode || 'Applied'})</span>
                <span className="tabular-nums">-{formatINR(data.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between gap-2 pt-1 border-t border-[#DDD8CF]/60">
              <span>Shipping</span>
              <span className="tabular-nums">
                {data.shippingFee === 0 ? 'Free' : formatINR(data.shippingFee)}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <p className="font-medium text-[#141311]">Recipient</p>
              <p>{data.customerName}</p>
              <p>
                {data.city}
                {data.shippingState ? `, ${data.shippingState}` : ''} — {data.postalCode}
              </p>
            </div>

            {data.cancelReason && (
              <p className="text-[#8C2D2D]">Cancellation note: {data.cancelReason}</p>
            )}
            {data.returnReason && (
              <p className="text-[#8A6D3B]">Return reason: {data.returnReason}</p>
            )}
          </div>
        </div>

        {/* Invoice & Self-Service Actions */}
        <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[#DDD8CF]">
          {data.invoiceId && (
            <>
              <button
                type="button"
                disabled={invoiceBusyId === data.invoiceId}
                onClick={() => void handleInvoiceAction(data.invoiceId, 'download')}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.05em] font-medium hover:bg-[#262420] disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                {invoiceBusyId === data.invoiceId ? 'Preparing…' : 'Download Invoice PDF'}
              </button>
              <button
                type="button"
                disabled={invoiceBusyId === data.invoiceId}
                onClick={() => void handleInvoiceAction(data.invoiceId, 'print')}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#141311] text-[#141311] text-xs tracking-[0.05em] font-medium hover:bg-[#EFEDE7] disabled:opacity-60"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Invoice
              </button>
              {driveSavedMap[data.invoiceId] ? (
                <a
                  href={driveSavedMap[data.invoiceId].link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#2D4A3E]/10 border border-[#2D4A3E]/30 text-[#2D4A3E] text-xs font-medium hover:bg-[#2D4A3E]/20 transition-colors"
                  title="View saved PDF in Google Drive"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#2D4A3E]" />
                  <span>Saved to Drive</span>
                  <ExternalLink className="w-3 h-3 opacity-70" />
                </a>
              ) : (
                <button
                  type="button"
                  disabled={driveBusyId === data.invoiceId}
                  onClick={() => void handleSaveToDrive(data.invoiceId)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#B39359] text-[#7A5C28] hover:bg-[#B39359]/10 text-xs tracking-[0.05em] font-medium transition-colors disabled:opacity-60"
                  title="Save invoice PDF to your personal Google Drive in 'Bawa & Co. — Invoices'"
                >
                  <CloudUpload className="w-3.5 h-3.5 text-[#B39359]" />
                  {driveBusyId === data.invoiceId ? 'Saving to Drive…' : 'Save to Google Drive'}
                </button>
              )}
            </>
          )}

          {canCancel && cancelDraftOrder !== data.orderNumber && (
            <button
              type="button"
              onClick={() => {
                setCancelDraftOrder(data.orderNumber);
                setReturnDraftOrder(null);
              }}
              className="px-4 py-2 border border-[#8C2D2D]/40 text-[#8C2D2D] text-xs font-medium hover:bg-[#FDF5F5] sm:ml-auto"
            >
              Cancel Order
            </button>
          )}

          {canReturn && returnDraftOrder !== data.orderNumber && (
            <button
              type="button"
              onClick={() => {
                setReturnDraftOrder(data.orderNumber);
                setCancelDraftOrder(null);
              }}
              className="px-4 py-2 border border-[#8A6D3B] text-[#8A6D3B] text-xs font-medium hover:bg-[#F8F6F1] sm:ml-auto"
            >
              Request Return
            </button>
          )}
        </div>

        {actionMsg?.order === data.orderNumber && (
          <p
            className={`text-xs px-4 py-3 border ${
              actionMsg.isError
                ? 'border-[#E2B8B8] bg-[#FDF5F5] text-[#8C2D2D]'
                : 'border-[#B8D8C2] bg-[#F3FAF5] text-[#2B5D3A]'
            }`}
          >
            {actionMsg.text}
          </p>
        )}

        {/* Inline Cancel Confirmation */}
        {cancelDraftOrder === data.orderNumber && (
          <div className="bg-[#FDF5F5] border border-[#E2B8B8] p-4 space-y-3">
            <p className="text-xs font-medium text-[#8C2D2D]">
              Confirm cancellation for {data.orderNumber}
            </p>
            <input
              type="text"
              maxLength={240}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Optional reason for cancelling…"
              className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E2B8B8] text-xs text-[#141311] focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={actionBusyOrder === data.orderNumber}
                onClick={() =>
                  void handleConfirmCancel({
                    orderId: data.orderId,
                    orderNumber: data.orderNumber,
                    lookupKey,
                    customerName: data.customerName,
                    customerPhone: `+91 ${phone10}`,
                    paymentMethod: data.paymentMethod,
                    paymentStatus: data.paymentStatus,
                    totalAmount: data.totalAmount,
                  })
                }
                className="px-4 py-2 bg-[#8C2D2D] text-[#FFFFFF] text-xs font-medium hover:opacity-90 disabled:opacity-60"
              >
                {actionBusyOrder === data.orderNumber ? 'Cancelling…' : 'Confirm Cancel'}
              </button>
              <button
                type="button"
                onClick={() => setCancelDraftOrder(null)}
                className="px-4 py-2 border border-[#DDD8CF] bg-[#FFFFFF] text-xs text-[#141311]"
              >
                Keep Order
              </button>
            </div>
          </div>
        )}

        {/* Inline Return Request Form */}
        {returnDraftOrder === data.orderNumber && (
          <div className="bg-[#F8F6F1] border border-[#DDD8CF] p-4 space-y-3">
            <p className="text-xs font-medium text-[#141311]">
              Request a return for {data.orderNumber} (within {gstSettings.returnWindowDays}{' '}
              days of delivery)
            </p>
            <div>
              <label className="block text-[11px] text-[#5A554E] mb-1">Return Reason</label>
              <select
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              >
                {RETURN_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#5A554E] mb-1">
                Additional details (optional)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={returnDetails}
                onChange={(e) => setReturnDetails(e.target.value)}
                placeholder="Describe any issue with the piece or packaging…"
                className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none resize-none"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={actionBusyOrder === data.orderNumber}
                onClick={() =>
                  void handleSubmitReturn({
                    orderId: data.orderId,
                    orderNumber: data.orderNumber,
                    lookupKey,
                    customerName: data.customerName,
                    customerPhone: `+91 ${phone10}`,
                  })
                }
                className="px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] disabled:opacity-60"
              >
                {actionBusyOrder === data.orderNumber ? 'Submitting…' : 'Submit Return Request'}
              </button>
              <button
                type="button"
                onClick={() => setReturnDraftOrder(null)}
                className="px-4 py-2 border border-[#DDD8CF] bg-[#FFFFFF] text-xs text-[#141311]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </article>
    );
  };

  const filteredSignedInOrders = useMemo(() => {
    const qOrder = orderInput.trim().toLowerCase();
    const qAwb = awbInput.trim().toLowerCase();
    if (trackMode === 'awb' && qAwb) {
      return orders.filter((o) => (o.awbNumber || '').toLowerCase().includes(qAwb));
    }
    if (qOrder) {
      return orders.filter((o) => o.orderNumber.toLowerCase().includes(qOrder));
    }
    return orders;
  }, [orders, trackMode, orderInput, awbInput]);

  return (
    <section className="min-h-[calc(100vh-4rem)] py-16 lg:py-24 px-6 lg:px-10 bg-[#F8F6F1]">
      <div className="max-w-5xl mx-auto">
        <div className="max-w-2xl pb-10 mb-10 border-b border-[#DDD8CF]">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-3">
            Client Concierge
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl lg:text-[56px] text-[#141311] leading-[1.06] mb-3">
            Track Your Order
          </h1>
          <p className="text-sm sm:text-[15px] text-[#5A554E] leading-relaxed">
            Track live courier scans, download your invoice, cancel before dispatch, or request a return — no login required.
          </p>
        </div>

        {/* Tracking Lookup Form */}
        <form
          onSubmit={(e) => void handleLookupSubmit(e)}
          className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 mb-12 max-w-2xl space-y-6"
        >
          <div
            role="tablist"
            aria-label="Choose tracking method"
            className="grid grid-cols-1 sm:grid-cols-3 border border-[#DDD8CF]"
          >
            {(
              [
                { id: 'order_mobile', label: 'Order ID + Mobile' },
                { id: 'order_id', label: 'Order ID Only' },
                { id: 'awb', label: 'AWB Number' },
              ] as { id: TrackMode; label: string }[]
            ).map((tab, idx) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={trackMode === tab.id}
                onClick={() => {
                  setTrackMode(tab.id);
                  setLookupError('');
                  setVerifiedLookup(null);
                  setPublicResult(null);
                }}
                className={`py-3 px-3 text-[11px] tracking-[0.06em] uppercase font-medium transition-colors ${
                  idx > 0 ? 'border-t sm:border-t-0 sm:border-l border-[#DDD8CF]' : ''
                } ${
                  trackMode === tab.id
                    ? 'bg-[#141311] text-[#F8F6F1]'
                    : 'bg-[#F8F6F1] text-[#5A554E] hover:text-[#141311]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {trackMode === 'order_mobile' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="track-order-id-mob"
                  className="block text-xs font-medium text-[#141311] mb-1.5"
                >
                  Order ID Number
                </label>
                <input
                  id="track-order-id-mob"
                  type="text"
                  maxLength={12}
                  value={orderInput}
                  onChange={(e) =>
                    setOrderInput(
                      e.target.value.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase()
                    )
                  }
                  placeholder="BC-123456"
                  className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm font-mono text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="track-mobile"
                  className="block text-xs font-medium text-[#141311] mb-1.5"
                >
                  Mobile Number
                </label>
                <div className="flex items-stretch bg-[#F8F6F1] border border-[#DDD8CF] focus-within:border-[#8A6D3B]">
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center px-3 bg-[#EFEDE7] border-r border-[#DDD8CF] text-sm font-medium text-[#141311] select-none shrink-0 tabular-nums"
                  >
                    +91
                  </span>
                  <input
                    id="track-mobile"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(stripIndiaDigits(e.target.value))}
                    placeholder="10-digit number"
                    className="w-full px-3.5 py-2.5 bg-transparent text-sm tabular-nums text-[#141311] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {trackMode === 'order_id' && (
            <div>
              <label
                htmlFor="track-order-only"
                className="block text-xs font-medium text-[#141311] mb-1.5"
              >
                Enter Order ID Number
              </label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="w-4 h-4 text-[#8A6D3B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  id="track-order-only"
                  type="text"
                  maxLength={24}
                  value={orderInput}
                  onChange={(e) =>
                    setOrderInput(
                      e.target.value.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase()
                    )
                  }
                  placeholder="e.g. BC-123456"
                  className="w-full pl-10 pr-4 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm font-mono text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
            </div>
          )}

          {trackMode === 'awb' && (
            <div>
              <label
                htmlFor="track-awb-only"
                className="block text-xs font-medium text-[#141311] mb-1.5"
              >
                Enter Courier AWB Number
              </label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="w-4 h-4 text-[#8A6D3B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  id="track-awb-only"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.awbMax}
                  value={awbInput}
                  onChange={(e) =>
                    setAwbInput(e.target.value.replace(/[^a-zA-Z0-9-]/g, ''))
                  }
                  placeholder="e.g. 123456789012 or DLV987654"
                  className="w-full pl-10 pr-4 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm font-mono text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-[#5A554E] max-w-sm leading-relaxed">
              {trackMode === 'order_mobile'
                ? 'Recommended for guests: unlocks your invoice PDF, live courier scans, cancellation, and return requests.'
                : 'Quick lookup shows dispatch status and live courier scans without exposing personal addresses.'}
            </p>
            <button
              type="submit"
              disabled={lookupBusy}
              className="px-6 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {lookupBusy ? 'Checking…' : 'Track Order'}
            </button>
          </div>

          {!user && (
            <div className="pt-4 border-t border-[#DDD8CF] flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#5A554E]">
                Placed orders with a Google account? Sign in to view your full history.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 border border-[#141311] text-[#141311] text-xs tracking-[0.06em] uppercase font-medium hover:bg-[#EFEDE7] transition-colors whitespace-nowrap"
              >
                Sign in with Google
              </button>
            </div>
          )}
        </form>

        {invoiceNotice && (
          <p className="text-xs text-[#8C2D2D] border border-[#E2B8B8] bg-[#FDF5F5] px-4 py-3 max-w-2xl mb-6">
            {invoiceNotice}
          </p>
        )}

        {lookupError && (
          <p className="text-sm text-[#8C2D2D] border border-[#E2B8B8] bg-[#FDF5F5] px-5 py-4 max-w-2xl mb-8">
            {lookupError}
          </p>
        )}

        {/* Verified Compound-Key Guest Lookup Result */}
        {verifiedLookup && (
          <div className="mb-12">
            {renderLookupCard(
              verifiedLookup.data,
              verifiedLookup.lookupKey,
              verifiedLookup.phone10,
              'Verified Lookup'
            )}
          </div>
        )}

        {/* PII-free Public Status Result */}
        {publicResult && (
          <article className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 max-w-3xl space-y-6 mb-12">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DDD8CF]">
              <div>
                <h2 className="font-serif text-2xl text-[#141311]">
                  {publicResult.orderNumber}{' '}
                  <span className="text-sm font-sans font-medium text-[#8A6D3B]">
                    · {STATUS_LABELS[publicResult.status]}
                  </span>
                </h2>
                <p className="text-xs text-[#5A554E] mt-1">
                  Destination: {publicResult.city} · {publicResult.itemsCount}{' '}
                  {publicResult.itemsCount === 1 ? 'pair' : 'pairs'} ·{' '}
                  {publicResult.paymentMethod === 'razorpay' ? 'Razorpay' : 'Cash on Delivery'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8F6F1] border border-[#DDD8CF] px-4 py-3 text-xs">
              <div>
                <span className="text-[#5A554E]">AWB Number: </span>
                {publicResult.awbNumber ? (
                  <span className="font-mono font-medium text-[#141311]">
                    {publicResult.awbNumber}
                  </span>
                ) : (
                  <span className="text-[#767067]">Pending dispatch</span>
                )}
              </div>
              {publicResult.courierName && (
                <div>
                  <span className="text-[#5A554E]">Courier: </span>
                  <span className="font-medium text-[#141311]">
                    {publicResult.courierName}
                  </span>
                </div>
              )}
            </div>

            {renderTimeline(publicResult.status)}
            {renderLiveCourierPanel(publicResult.awbNumber, publicResult.courierName)}
          </article>
        )}

        {/* Recent Guest Orders Placed on This Device */}
        {!user && localGuestRecords.length > 0 && (
          <div className="space-y-6 mb-12">
            <h2 className="font-serif text-2xl text-[#141311]">
              Recent Orders on This Device
            </h2>
            {localGuestRecords.map((row) =>
              renderLookupCard(row.data, row.ref.lookupKey, row.ref.phone10, 'This Device')
            )}
          </div>
        )}

        {/* Signed-in Google Account Orders */}
        {user && (
          <div className="space-y-6">
            <div className="flex items-center justify-between border-b border-[#DDD8CF] pb-3">
              <h2 className="font-serif text-2xl text-[#141311]">
                {isAdmin ? 'All Store Orders (Admin View)' : 'Your Account Orders'}
              </h2>
              <span className="text-xs text-[#5A554E] tabular-nums">
                {filteredSignedInOrders.length}{' '}
                {filteredSignedInOrders.length === 1 ? 'order' : 'orders'}
              </span>
            </div>

            {errorMsg && (
              <p className="text-xs text-[#8C2D2D] border border-[#E2B8B8] bg-[#FDF5F5] px-4 py-3">
                {errorMsg}
              </p>
            )}

            {loading ? (
              <p className="text-sm text-[#5A554E] py-6">Loading your orders…</p>
            ) : filteredSignedInOrders.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-8 sm:p-10 max-w-xl">
                <p className="font-serif text-2xl text-[#141311] mb-2">
                  No orders found
                </p>
                <p className="text-sm text-[#5A554E] mb-6 leading-relaxed">
                  {orders.length === 0
                    ? 'Once you book a jhumka order, its dispatch timeline, live courier scans, and invoice will appear here.'
                    : 'Clear your filter above to see all your orders.'}
                </p>
                <button
                  type="button"
                  onClick={onNavigateOrder}
                  className="px-6 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.06em] uppercase font-medium hover:bg-[#262420] transition-colors"
                >
                  Book Your First Order
                </button>
              </div>
            ) : (
              filteredSignedInOrders.map((order) => {
                const isCancelled = order.status === 'cancelled';
                const phone10 = stripIndiaDigits(order.customerPhone);
                const canCancel =
                  order.status === 'pending' || order.status === 'payment_verified';

                return (
                  <article
                    key={order.id}
                    className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 space-y-6"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#DDD8CF]">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="font-serif text-2xl text-[#141311]">
                            {order.orderNumber}
                          </h3>
                          <span
                            className={`text-xs font-medium ${
                              isCancelled ? 'text-[#8C2D2D]' : 'text-[#8A6D3B]'
                            }`}
                          >
                            · {STATUS_LABELS[order.status]}
                          </span>
                          {order.isGuest && (
                            <span className="text-[10px] uppercase tracking-[0.08em] px-2 py-0.5 border border-[#DDD8CF] bg-[#F8F6F1] text-[#5A554E]">
                              Guest
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#5A554E] mt-1">
                          {order.city}
                          {order.shippingState ? `, ${order.shippingState}` : ''} —{' '}
                          {order.postalCode} ·{' '}
                          {order.paymentMethod === 'razorpay'
                            ? 'Razorpay Checkout'
                            : 'Cash on Delivery'}
                          {order.paymentStatus ? ` · Payment: ${order.paymentStatus}` : ''}
                        </p>
                      </div>
                      <span className="text-lg font-medium text-[#141311] tabular-nums shrink-0">
                        {formatINR(order.totalAmount)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F8F6F1] border border-[#DDD8CF] px-4 py-3 text-xs">
                      <div>
                        <span className="text-[#5A554E]">AWB Number: </span>
                        {order.awbNumber ? (
                          <span className="font-mono font-medium text-[#141311]">
                            {order.awbNumber}
                          </span>
                        ) : (
                          <span className="text-[#767067]">Pending dispatch</span>
                        )}
                      </div>
                      {order.courierName && (
                        <div>
                          <span className="text-[#5A554E]">Courier: </span>
                          <span className="font-medium text-[#141311]">
                            {order.courierName}
                          </span>
                        </div>
                      )}
                      {order.invoiceNumber && (
                        <div>
                          <span className="text-[#5A554E]">Invoice: </span>
                          <span className="font-mono text-[#141311]">
                            {order.invoiceNumber}
                          </span>
                        </div>
                      )}
                    </div>

                    {renderTimeline(order.status)}
                    {renderLiveCourierPanel(order.awbNumber, order.courierName)}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[#DDD8CF] text-xs text-[#5A554E]">
                      <div className="space-y-1.5">
                        <p className="font-medium text-[#141311] mb-1">Items</p>
                        {order.items.map((item, idx) => (
                          <div key={idx} className="flex justify-between gap-2">
                            <span>
                              {item.quantity} × {item.productName} ({item.finish})
                            </span>
                            <span className="tabular-nums text-[#141311]">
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
                            <span>Promo ({order.discountCode || 'Applied'})</span>
                            <span className="tabular-nums">
                              -{formatINR(order.discountAmount)}
                            </span>
                          </div>
                        ) : null}
                      </div>

                      <div className="space-y-1">
                        <p className="font-medium text-[#141311] mb-1">Delivery Address</p>
                        <p>{order.customerName}</p>
                        <p className="tabular-nums">{order.customerPhone}</p>
                        <p>
                          {order.deliveryAddress}, {order.city} — {order.postalCode}
                        </p>
                        {order.paymentRef && (
                          <p className="pt-1">
                            Payment ID:{' '}
                            <span className="font-mono text-[#141311]">
                              {order.paymentRef}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-[#DDD8CF]">
                      {order.invoiceId && (
                        <>
                          <button
                            type="button"
                            disabled={invoiceBusyId === order.invoiceId}
                            onClick={() => void handleInvoiceAction(order.invoiceId, 'download')}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] disabled:opacity-60"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {invoiceBusyId === order.invoiceId
                              ? 'Preparing…'
                              : 'Download Invoice PDF'}
                          </button>
                          <button
                            type="button"
                            disabled={invoiceBusyId === order.invoiceId}
                            onClick={() => void handleInvoiceAction(order.invoiceId, 'print')}
                            className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#141311] text-[#141311] text-xs font-medium hover:bg-[#EFEDE7] disabled:opacity-60"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Print Invoice
                          </button>
                          {driveSavedMap[order.invoiceId] ? (
                            <a
                              href={driveSavedMap[order.invoiceId].link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#2D4A3E]/10 border border-[#2D4A3E]/30 text-[#2D4A3E] text-xs font-medium hover:bg-[#2D4A3E]/20 transition-colors"
                              title="View saved PDF in Google Drive"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#2D4A3E]" />
                              <span>Saved to Drive</span>
                              <ExternalLink className="w-3 h-3 opacity-70" />
                            </a>
                          ) : (
                            <button
                              type="button"
                              disabled={driveBusyId === order.invoiceId}
                              onClick={() => void handleSaveToDrive(order.invoiceId)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#B39359] text-[#7A5C28] hover:bg-[#B39359]/10 text-xs tracking-[0.05em] font-medium transition-colors disabled:opacity-60"
                              title="Save invoice PDF to your personal Google Drive in 'Bawa & Co. — Invoices'"
                            >
                              <CloudUpload className="w-3.5 h-3.5 text-[#B39359]" />
                              {driveBusyId === order.invoiceId ? 'Saving…' : 'Save to Drive'}
                            </button>
                          )}
                        </>
                      )}

                      {canCancel && phone10.length === 10 && (
                        <button
                          type="button"
                          onClick={async () => {
                            const key = await computeOrderLookupKey(order.orderNumber, phone10);
                            setCancelReason('');
                            await handleConfirmCancel({
                              orderId: order.id,
                              orderNumber: order.orderNumber,
                              lookupKey: key,
                              customerName: order.customerName,
                              customerPhone: order.customerPhone,
                              customerEmail: order.customerEmail,
                              paymentMethod: order.paymentMethod,
                              paymentStatus: order.paymentStatus,
                              paymentRef: order.paymentRef,
                              totalAmount: order.totalAmount,
                              whatsappOptIn: order.whatsappOptIn,
                            });
                          }}
                          disabled={actionBusyOrder === order.orderNumber}
                          className="px-4 py-2 border border-[#8C2D2D]/40 text-[#8C2D2D] text-xs font-medium hover:bg-[#FDF5F5] sm:ml-auto disabled:opacity-60"
                        >
                          {actionBusyOrder === order.orderNumber ? 'Cancelling…' : 'Cancel Order'}
                        </button>
                      )}
                    </div>

                    {actionMsg?.order === order.orderNumber && (
                      <p
                        className={`text-xs px-4 py-3 border ${
                          actionMsg.isError
                            ? 'border-[#E2B8B8] bg-[#FDF5F5] text-[#8C2D2D]'
                            : 'border-[#B8D8C2] bg-[#F3FAF5] text-[#2B5D3A]'
                        }`}
                      >
                        {actionMsg.text}
                      </p>
                    )}
                  </article>
                );
              })
            )}
          </div>
        )}
      </div>
    </section>
  );
}

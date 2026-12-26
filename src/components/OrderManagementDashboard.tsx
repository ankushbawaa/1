import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  Archive,
  ArrowRight,
  BadgeCheck,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Layers,
  Mail,
  MessageSquare,
  Package,
  PackageCheck,
  Printer,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  Trash2,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { dispatchOrderNotification } from '../lib/notifications';
import { buildOrderEmailVars, triggerLifecycleEmail } from '../lib/emailAutomation';
import { dispatchInitialReviewRequestOnDelivery } from '../lib/reviewCollection';
import {
  InvoiceRecord,
  OmsSectionKey,
  OrderActivityLogRecord,
  OrderRecord,
  OrderStatus,
  StaffMemberRecord,
  StaffRole,
  formatINR,
} from '../types';
import { downloadInvoicePdf, printInvoicePdf, generateInvoicePdfBlob } from '../lib/invoicePdf';
import {
  exportDateWiseRegisterWorkbook,
  exportFilteredOrders,
  groupOrdersByDate,
} from '../lib/orderExcel';
import { fetchOrderActivities, fetchRecentActivities, recordOrderActivity } from '../lib/orderActivities';

interface OrderManagementDashboardProps {
  user: User | null;
  orders: OrderRecord[];
  invoices: InvoiceRecord[];
  onOrderUpdated: (updated: OrderRecord) => void;
  onRefreshOrders: () => void;
}

export function OrderManagementDashboard({
  user,
  orders,
  invoices,
  onOrderUpdated,
  onRefreshOrders,
}: OrderManagementDashboardProps) {
  const [activeSection, setActiveSection] = useState<OmsSectionKey>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | OrderStatus | 'pending_dispatch' | 'invoice_email_pending' | 'payment_pending'
  >('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'yesterday' | 'week' | 'month' | 'custom'>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [selectedExportDate, setSelectedExportDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Selected Order for Detail Modal
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [selectedOrderActivities, setSelectedOrderActivities] = useState<OrderActivityLogRecord[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [editingRemark, setEditingRemark] = useState('');
  const [savingRemark, setSavingRemark] = useState(false);

  // Quick Action States
  const [actionNotice, setActionNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  // AWB Entry Modal
  const [awbModalOrder, setAwbModalOrder] = useState<OrderRecord | null>(null);
  const [awbInput, setAwbInput] = useState('');
  const [courierInput, setCourierInput] = useState('Delhivery');
  const [trackingUrlInput, setTrackingUrlInput] = useState('');

  // Dispatched Confirmation Override Modal (if AWB is missing)
  const [dispatchOverrideOrder, setDispatchOverrideOrder] = useState<OrderRecord | null>(null);
  const [overrideConfirmed, setOverrideConfirmed] = useState(false);

  // Recent Global Activities
  const [globalActivities, setGlobalActivities] = useState<OrderActivityLogRecord[]>([]);
  const [loadingGlobalActivities, setLoadingGlobalActivities] = useState(false);

  // Staff and Role Management
  const [staffList, setStaffList] = useState<StaffMemberRecord[]>([]);
  const [currentStaffRole, setCurrentStaffRole] = useState<StaffRole>('master_admin');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<StaffRole>('operations');
  const [savingStaff, setSavingStaff] = useState(false);
  const [staffNotice, setStaffNotice] = useState<{ text: string; isError?: boolean } | null>(null);

  // Google Space Webhook Settings
  const [googleSpaceWebhookUrl, setGoogleSpaceWebhookUrl] = useState(() => {
    return typeof window !== 'undefined' ? localStorage.getItem('bawa_google_space_url') || '' : '';
  });
  const [serverSpaceConfigured, setServerSpaceConfigured] = useState(false);
  const [spaceNotice, setSpaceNotice] = useState<string | null>(null);
  const [testingSpace, setTestingSpace] = useState(false);

  // Invoice Map for fast lookup
  const invoiceMap = useMemo(() => {
    const map = new Map<string, InvoiceRecord>();
    invoices.forEach((inv) => {
      map.set(inv.orderNumber, inv);
      if (inv.orderId) map.set(inv.orderId, inv);
    });
    return map;
  }, [invoices]);

  // Check server-configured Google Space webhook status
  useEffect(() => {
    fetch('/api/space/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { configured?: boolean } | null) => {
        if (d && typeof d.configured === 'boolean') {
          setServerSpaceConfigured(d.configured);
        }
      })
      .catch(() => undefined);
  }, []);

  // Load staff list and determine current user staff role
  useEffect(() => {
    if (!user) return;
    const isMaster = user.email === 'ankushjibawa@gmail.com';
    if (isMaster) {
      setCurrentStaffRole('master_admin');
    }
    const checkStaff = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'staff'), limit(40)));
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMemberRecord, 'id'>) }));
        setStaffList(list);
        if (!isMaster) {
          const match = list.find((s) => s.email.toLowerCase() === (user.email || '').toLowerCase() && s.active);
          setCurrentStaffRole(match ? match.role : 'operations');
        }
      } catch {
        if (isMaster) setCurrentStaffRole('master_admin');
      }
    };
    void checkStaff();
  }, [user]);

  // Load activities when activeSection === 'staff_activity'
  useEffect(() => {
    if (activeSection === 'staff_activity') {
      setLoadingGlobalActivities(true);
      fetchRecentActivities(80)
        .then(setGlobalActivities)
        .finally(() => setLoadingGlobalActivities(false));
    }
  }, [activeSection]);

  // Load selected order activities
  useEffect(() => {
    if (!selectedOrder) {
      setSelectedOrderActivities([]);
      return;
    }
    setEditingRemark(selectedOrder.adminRemarks || '');
    setLoadingActivities(true);
    fetchOrderActivities(selectedOrder.id)
      .then(setSelectedOrderActivities)
      .finally(() => setLoadingActivities(false));
  }, [selectedOrder]);

  // Auto clear temporary toast notice
  const showNotice = (text: string, isError = false) => {
    setActionNotice({ text, isError });
    setTimeout(() => {
      setActionNotice((curr) => (curr?.text === text ? null : curr));
    }, 4000);
  };

  // Helper date filters
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const yesterdayStr = useMemo(() => {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    return y.toISOString().slice(0, 10);
  }, []);

  const getOrderDateKey = (order: OrderRecord): string => {
    if (!order.createdAt) return 'Unknown';
    try {
      const d = order.createdAt.toDate();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    } catch {
      return 'Unknown';
    }
  };

  // KPI Metrics Calculation
  const metrics = useMemo(() => {
    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    let todayOrdersCount = 0;
    let monthOrdersCount = 0;
    let pendingCount = 0;
    let processingCount = 0;
    let packedCount = 0;
    let dispatchedCount = 0;
    let deliveredCount = 0;
    let pendingInvoiceEmailCount = 0;
    let cancelledCount = 0;
    let totalSales = 0;
    let pendingDispatchValue = 0;

    orders.forEach((o) => {
      const dKey = getOrderDateKey(o);
      const isPaid = o.paymentStatus === 'paid' || o.status === 'payment_verified';
      const isDelivered = o.status === 'delivered';
      const isDispatched = o.status === 'dispatched' || o.status === 'out_for_delivery';
      const isPacked = Boolean(o.packed);
      const isCancelled = o.status === 'cancelled';

      if (dKey === todayStr) todayOrdersCount += 1;
      if (dKey.startsWith(currentMonthKey)) monthOrdersCount += 1;

      if (!isCancelled) {
        totalSales += o.totalAmount || 0;
      }

      if (isCancelled) {
        cancelledCount += 1;
      } else if (isDelivered) {
        deliveredCount += 1;
      } else if (isDispatched) {
        dispatchedCount += 1;
      } else if (isPacked) {
        packedCount += 1;
        pendingDispatchValue += o.totalAmount || 0;
      } else if (isPaid || o.processingStatus === 'processing' || o.orderConfirmed) {
        processingCount += 1;
        pendingDispatchValue += o.totalAmount || 0;
      } else {
        pendingCount += 1;
        pendingDispatchValue += o.totalAmount || 0;
      }

      if (!o.invoiceEmailSent && o.status !== 'cancelled') {
        pendingInvoiceEmailCount += 1;
      }
    });

    return {
      todayOrdersCount,
      monthOrdersCount,
      pendingCount,
      processingCount,
      packedCount,
      dispatchedCount,
      deliveredCount,
      pendingInvoiceEmailCount,
      cancelledCount,
      totalSales,
      pendingDispatchValue,
    };
  }, [orders, todayStr]);

  // Filtered Orders for the Table
  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      // 1. Sidebar section constraint
      if (activeSection === 'today_orders') {
        if (getOrderDateKey(o) !== todayStr) return false;
      } else if (activeSection === 'pending_orders') {
        if (o.status !== 'pending' && o.status !== 'payment_verified' && !o.orderConfirmed) return false;
      } else if (activeSection === 'invoice_mgmt') {
        // Shown all for invoice checking
      } else if (activeSection === 'packing_dispatch') {
        if (o.status === 'delivered' || o.status === 'cancelled') return false;
      } else if (activeSection === 'awb_tracking') {
        if (!o.awbNumber && o.status !== 'dispatched') return false;
      } else if (activeSection === 'delivered_orders') {
        if (o.status !== 'delivered') return false;
      }

      // 2. Search query (Order ID, Name, Phone, Email, AWB)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesId = o.orderNumber.toLowerCase().includes(q);
        const matchesName = (o.customerName || '').toLowerCase().includes(q);
        const matchesPhone = (o.customerPhone || '').includes(q);
        const matchesEmail = (o.customerEmail || '').toLowerCase().includes(q);
        const matchesAwb = (o.awbNumber || '').toLowerCase().includes(q);
        if (!matchesId && !matchesName && !matchesPhone && !matchesEmail && !matchesAwb) {
          return false;
        }
      }

      // 3. Status filter
      if (statusFilter === 'pending_dispatch') {
        if (o.status === 'dispatched' || o.status === 'delivered' || o.status === 'cancelled') return false;
      } else if (statusFilter === 'invoice_email_pending') {
        if (o.invoiceEmailSent || o.status === 'cancelled') return false;
      } else if (statusFilter === 'payment_pending') {
        if (o.paymentStatus === 'paid' || o.status === 'payment_verified' || o.status === 'cancelled') return false;
      } else if (statusFilter !== 'all') {
        if (o.status !== statusFilter) return false;
      }

      // 4. Date filter
      const dKey = getOrderDateKey(o);
      if (dateFilter === 'today') {
        if (dKey !== todayStr) return false;
      } else if (dateFilter === 'yesterday') {
        if (dKey !== yesterdayStr) return false;
      } else if (dateFilter === 'week') {
        const nowMs = Date.now();
        const orderMs = o.createdAt ? o.createdAt.toMillis() : 0;
        if (nowMs - orderMs > 7 * 24 * 60 * 60 * 1000) return false;
      } else if (dateFilter === 'month') {
        const nowMs = Date.now();
        const orderMs = o.createdAt ? o.createdAt.toMillis() : 0;
        if (nowMs - orderMs > 30 * 24 * 60 * 60 * 1000) return false;
      } else if (dateFilter === 'custom') {
        if (customStartDate && dKey < customStartDate) return false;
        if (customEndDate && dKey > customEndDate) return false;
      }

      return true;
    });
  }, [orders, activeSection, searchQuery, statusFilter, dateFilter, customStartDate, customEndDate, todayStr, yesterdayStr]);

  // Date-wise grouping map for the Daily Excel section
  const dateWiseGroups = useMemo(() => {
    return groupOrdersByDate(orders);
  }, [orders]);

  // ==================== INTERACTIVE CHECKBOX ACTIONS ====================

  const updateOrderInDb = async (
    order: OrderRecord,
    changes: Partial<OrderRecord>,
    activity: { action: OrderActivityLogRecord['action']; title: string; detail: string }
  ) => {
    setBusyOrderId(order.id);
    try {
      const orderRef = doc(db, 'orders', order.id);
      await updateDoc(orderRef, {
        ...changes,
        updatedAt: serverTimestamp(),
      });

      const updated = { ...order, ...changes };
      onOrderUpdated(updated);
      if (selectedOrder?.id === order.id) {
        setSelectedOrder(updated);
      }

      // Record immutable audit log
      const actor = user?.email || 'master_admin';
      await recordOrderActivity({
        orderId: order.id,
        orderNumber: order.orderNumber,
        action: activity.action,
        title: activity.title,
        detail: activity.detail,
        performedBy: actor,
      });

      // Reload selected order activity log if open
      if (selectedOrder?.id === order.id) {
        fetchOrderActivities(order.id).then(setSelectedOrderActivities);
      }

      showNotice(`Updated: ${activity.title}`);
    } catch (err) {
      console.error('Failed to update order in Firestore:', err);
      showNotice('Failed to update order status. Please check permissions.', true);
    } finally {
      setBusyOrderId(null);
    }
  };

  // Toggle Payment Received Checkbox
  const handleTogglePayment = async (order: OrderRecord) => {
    const isCurrentlyPaid = order.paymentStatus === 'paid' || order.status === 'payment_verified';
    const nextStatus = isCurrentlyPaid ? 'pending' : 'paid';
    const nextOrderStatus: OrderStatus = isCurrentlyPaid ? 'pending' : 'payment_verified';

    await updateOrderInDb(
      order,
      {
        paymentStatus: nextStatus,
        status: nextOrderStatus,
      },
      {
        action: 'payment_confirmed',
        title: isCurrentlyPaid ? 'Payment marked pending' : 'Payment received & verified',
        detail: isCurrentlyPaid ? 'Payment status changed to pending' : 'Payment confirmed by staff',
      }
    );
  };

  // Toggle Order Confirmed Checkbox
  const handleToggleConfirmed = async (order: OrderRecord) => {
    const next = !order.orderConfirmed;
    await updateOrderInDb(
      order,
      {
        orderConfirmed: next,
        processingStatus: next ? 'processing' : 'pending',
      },
      {
        action: 'order_confirmed',
        title: next ? 'Order Confirmed' : 'Confirmation Revoked',
        detail: next ? 'Staff reviewed order and confirmed production' : 'Order confirmation unmarked',
      }
    );
    if (next && order.customerEmail) {
      void triggerLifecycleEmail({
        event: 'order_processing',
        orderNumber: order.orderNumber,
        recipientEmail: order.customerEmail,
        customerName: order.customerName,
        vars: buildOrderEmailVars(order),
        isAdminCaller: true,
        performedBy: user?.email || 'staff',
      });
    }
  };

  // Toggle Product Packed Checkbox
  const handleTogglePacked = async (order: OrderRecord) => {
    const next = !order.packed;
    const nowIso = new Date().toLocaleDateString('en-IN');
    await updateOrderInDb(
      order,
      {
        packed: next,
        packedBy: next ? user?.email || 'staff' : '',
        processingStatus: next ? 'packed' : 'processing',
      },
      {
        action: 'packing_completed',
        title: next ? 'Product Packed & QC Completed' : 'Packing Status Reset',
        detail: next ? `Jhumkas verified in velvet heirloom case on ${nowIso}` : 'Packing checkmark removed',
      }
    );
    if (next && order.customerEmail) {
      void triggerLifecycleEmail({
        event: 'order_packed',
        orderNumber: order.orderNumber,
        recipientEmail: order.customerEmail,
        customerName: order.customerName,
        vars: buildOrderEmailVars(order),
        isAdminCaller: true,
        performedBy: user?.email || 'staff',
      });
    }
  };

  // Toggle Order Dispatched Checkbox (with AWB check guard!)
  const handleToggleDispatched = async (order: OrderRecord) => {
    const isAlreadyDispatched = order.status === 'dispatched' || order.status === 'out_for_delivery' || order.status === 'delivered';

    if (!isAlreadyDispatched) {
      // Guard: Check if AWB and courier exist
      if (!order.awbNumber || !order.courierName) {
        setDispatchOverrideOrder(order);
        setOverrideConfirmed(false);
        return;
      }
    }

    const nextStatus: OrderStatus = isAlreadyDispatched ? 'payment_verified' : 'dispatched';
    const todayFormatted = new Date().toLocaleDateString('en-IN');

    await updateOrderInDb(
      order,
      {
        status: nextStatus,
        dispatchDate: isAlreadyDispatched ? '' : todayFormatted,
        dispatchedBy: isAlreadyDispatched ? '' : user?.email || 'staff',
        processingStatus: isAlreadyDispatched ? 'packed' : 'dispatched',
      },
      {
        action: 'order_dispatched',
        title: isAlreadyDispatched ? 'Dispatch status reverted' : 'Order Dispatched to Courier',
        detail: isAlreadyDispatched ? 'Status moved back to in-atelier' : `Handed over to ${order.courierName || 'courier'} (AWB: ${order.awbNumber || 'Manual'})`,
      }
    );

    // Trigger Google Space Notification & sync public tracking if newly dispatched
    if (!isAlreadyDispatched) {
      void syncPublicTracking(order, { status: nextStatus });
      void sendSpaceNotification({
        event: 'dispatched',
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        totalAmount: order.totalAmount,
        awbNumber: order.awbNumber,
        courierName: order.courierName,
      });
      if (order.customerEmail) {
        void triggerLifecycleEmail({
          event: 'order_dispatched',
          orderNumber: order.orderNumber,
          recipientEmail: order.customerEmail,
          customerName: order.customerName,
          vars: buildOrderEmailVars({
            ...order,
            status: nextStatus,
            dispatchDate: todayFormatted,
          }),
          isAdminCaller: true,
          performedBy: user?.email || 'staff',
        });
      }
    }
  };

  // Toggle Order Delivered Checkbox
  const handleToggleDelivered = async (order: OrderRecord) => {
    const isAlreadyDelivered = order.status === 'delivered';
    const nextStatus: OrderStatus = isAlreadyDelivered ? 'dispatched' : 'delivered';
    const todayFormatted = new Date().toLocaleDateString('en-IN');

    await updateOrderInDb(
      order,
      {
        status: nextStatus,
        deliveryDate: isAlreadyDelivered ? '' : todayFormatted,
        processingStatus: isAlreadyDelivered ? 'dispatched' : 'delivered',
      },
      {
        action: 'order_delivered',
        title: isAlreadyDelivered ? 'Delivery status reverted' : 'Order Marked Delivered',
        detail: isAlreadyDelivered ? 'Status reset to dispatched' : `Consignment confirmed delivered to ${order.customerName} on ${todayFormatted}`,
      }
    );

    void syncPublicTracking(order, { status: nextStatus });

    // Trigger Google Space Notification if newly delivered
    if (!isAlreadyDelivered) {
      void sendSpaceNotification({
        event: 'delivered',
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        totalAmount: order.totalAmount,
      });
      if (order.customerEmail) {
        void triggerLifecycleEmail({
          event: 'order_delivered',
          orderNumber: order.orderNumber,
          recipientEmail: order.customerEmail,
          customerName: order.customerName,
          vars: buildOrderEmailVars({
            ...order,
            status: nextStatus,
            deliveryDate: todayFormatted,
          }),
          isAdminCaller: true,
          performedBy: user?.email || 'staff',
        });
      }
      void dispatchInitialReviewRequestOnDelivery({
        ...order,
        status: nextStatus,
        deliveryDate: todayFormatted,
      });
    }
  };

  // Toggle Tracking Shared Checkbox
  const handleToggleTrackingShared = async (order: OrderRecord) => {
    const next = !order.trackingShared;
    await updateOrderInDb(
      order,
      {
        trackingShared: next,
      },
      {
        action: 'tracking_shared',
        title: next ? 'Tracking Shared with Customer' : 'Tracking Shared Unchecked',
        detail: next ? `Customer provided with tracking details (${order.awbNumber || 'Courier'})` : 'Reset tracking shared flag',
      }
    );
  };

  // Sync customer-facing publicTracking mirror (best-effort)
  const syncPublicTracking = async (
    order: OrderRecord,
    overrides: { status?: OrderStatus; awbNumber?: string; courierName?: string }
  ) => {
    try {
      const itemsCount = Math.max(
        1,
        Math.min(100, (order.items || []).reduce((sum, i) => sum + (i.quantity || 1), 0))
      );
      const nextAwb = (overrides.awbNumber ?? order.awbNumber ?? '')
        .replace(/[^a-zA-Z0-9-]/g, '')
        .slice(0, 40);
      const nextCourier = (overrides.courierName ?? order.courierName ?? '').slice(0, 60);
      await setDoc(doc(db, 'publicTracking', order.orderNumber), {
        orderNumber: order.orderNumber,
        status: overrides.status ?? order.status,
        city: order.city || '',
        paymentMethod: order.paymentMethod || 'cod',
        itemsCount,
        awbNumber: nextAwb,
        courierName: nextCourier,
        updatedAt: serverTimestamp(),
      });
      if (nextAwb.length >= 3) {
        await setDoc(doc(db, 'awbIndex', nextAwb), {
          awbNumber: nextAwb,
          orderNumber: order.orderNumber,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
      }
    } catch {
      // Non-blocking mirror sync
    }
  };

  // Safe URL helper for courier tracking links
  const sanitizeTrackingUrl = (raw: string): string => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      // Fall through to empty
    }
    return '';
  };

  // Save AWB Number & Courier Partner
  const handleSaveAwb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!awbModalOrder) return;

    const cleanAwb = awbInput.trim().replace(/[^a-zA-Z0-9-]/g, '').slice(0, 40);
    if (!cleanAwb) {
      showNotice('Enter a valid alphanumeric AWB number (letters, numbers, hyphens).', true);
      return;
    }
    const cleanCourier = courierInput.trim().slice(0, 60) || 'Delhivery';
    let cleanUrl = sanitizeTrackingUrl(trackingUrlInput);
    if (!cleanUrl && cleanAwb) {
      if (cleanCourier.toLowerCase().includes('delhivery')) {
        cleanUrl = `https://track.delhivery.com/p/${encodeURIComponent(cleanAwb)}`;
      } else if (cleanCourier.toLowerCase().includes('shiprocket')) {
        cleanUrl = `https://shiprocket.co/tracking/${encodeURIComponent(cleanAwb)}`;
      } else if (cleanCourier.toLowerCase().includes('blue')) {
        cleanUrl = `https://www.bluedart.com/tracking?awb=${encodeURIComponent(cleanAwb)}`;
      } else if (cleanCourier.toLowerCase().includes('dtdc')) {
        cleanUrl = `https://www.dtdc.in/tracking/tracking_results.asp?Ttype=awb_no&strCnno=${encodeURIComponent(cleanAwb)}`;
      } else if (cleanCourier.toLowerCase().includes('india post')) {
        cleanUrl = `https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx`;
      }
    }

    await updateOrderInDb(
      awbModalOrder,
      {
        awbNumber: cleanAwb,
        courierName: cleanCourier,
        trackingUrl: cleanUrl,
      },
      {
        action: 'awb_entered',
        title: `AWB Tracking Assigned: ${cleanAwb}`,
        detail: `Courier: ${cleanCourier}. Tracking URL: ${cleanUrl || 'Default'}`,
      }
    );

    void syncPublicTracking(awbModalOrder, {
      awbNumber: cleanAwb,
      courierName: cleanCourier,
    });

    setAwbModalOrder(null);
  };

  // Send Tracking Details Email to Customer via existing notifications API
  const handleSendTrackingEmail = async (order: OrderRecord) => {
    if (!order.customerEmail) {
      showNotice('No customer email on record for this order.', true);
      return;
    }
    if (!order.awbNumber) {
      showNotice('Assign an AWB tracking number before sharing tracking details.', true);
      return;
    }
    setBusyOrderId(order.id);
    try {
      const results = await dispatchOrderNotification({
        event: 'order_dispatched',
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        customerPhone: order.customerPhone,
        whatsappOptIn: order.whatsappOptIn,
        totalAmount: order.totalAmount,
        statusLabel: 'Order Dispatched',
        awbNumber: order.awbNumber,
        courierName: order.courierName || 'Courier',
        trackingUrl: sanitizeTrackingUrl(order.trackingUrl || '') || `${window.location.origin}/#track-order`,
      });
      const emailRes = results.find((r) => r.channel === 'email');
      if (emailRes && emailRes.status === 'sent') {
        await updateOrderInDb(
          order,
          {
            trackingShared: true,
          },
          {
            action: 'tracking_shared',
            title: `Tracking Shared via Email to ${order.customerEmail}`,
            detail: `AWB: ${order.awbNumber} (${order.courierName || 'Courier'})`,
          }
        );
        showNotice(`Tracking details emailed to ${order.customerEmail}`);
      } else {
        showNotice(
          `Tracking email not sent: ${emailRes?.detail || 'SMTP email service not configured or rejected.'}`,
          true
        );
      }
    } catch {
      showNotice('Could not reach notification server endpoint.', true);
    } finally {
      setBusyOrderId(null);
    }
  };

  // Save Internal Admin Remarks
  const handleSaveRemark = async (order: OrderRecord) => {
    setSavingRemark(true);
    await updateOrderInDb(
      order,
      {
        adminRemarks: editingRemark.slice(0, 500),
      },
      {
        action: 'remark_added',
        title: 'Admin Remarks Updated',
        detail: editingRemark.slice(0, 200) || 'Cleared remarks',
      }
    );
    setSavingRemark(false);
  };

  // Send / Resend Invoice Email via Server
  const handleSendInvoiceEmail = async (order: OrderRecord) => {
    if (!order.customerEmail) {
      showNotice('No customer email on record for this order.', true);
      return;
    }
    setBusyOrderId(order.id);
    try {
      const invoice = invoiceMap.get(order.orderNumber) || invoiceMap.get(order.id);
      let pdfBase64 = '';
      if (invoice) {
        try {
          const blob = await generateInvoicePdfBlob(invoice);
          const reader = new FileReader();
          pdfBase64 = await new Promise<string>((resolve) => {
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.readAsDataURL(blob);
          });
        } catch {
          // If blob generation fails, send HTML invoice directly
        }
      }

      const itemsSummary = (order.items || []).map((i) => `${i.quantity} × ${i.productName}`).join(', ');

      const res = await fetch('/api/invoices/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderNumber: order.orderNumber,
          invoiceNumber: order.invoiceNumber || invoice?.invoiceNumber || order.orderNumber,
          customerName: order.customerName,
          recipientEmail: order.customerEmail,
          totalAmount: order.totalAmount,
          itemsSummary,
          pdfBase64,
        }),
      });

      const data = (await res.json()) as { success: boolean; messageId?: string; reason?: string; sentAt?: string };

      if (data.success) {
        const sentTime = data.sentAt || new Date().toISOString();
        await updateOrderInDb(
          order,
          {
            invoiceEmailSent: true,
            invoiceEmailSentAt: new Date(sentTime).toLocaleString('en-IN'),
            invoiceEmailRecipient: order.customerEmail,
            invoiceEmailStatus: 'sent',
            invoiceEmailFailureReason: '',
          },
          {
            action: 'invoice_email_sent',
            title: `Invoice Email Dispatched to ${order.customerEmail}`,
            detail: `Message ID: ${data.messageId || 'Delivered via SMTP'}`,
          }
        );
        showNotice(`Invoice email sent successfully to ${order.customerEmail}`);
      } else {
        await updateOrderInDb(
          order,
          {
            invoiceEmailSent: false,
            invoiceEmailStatus: 'failed',
            invoiceEmailFailureReason: data.reason || 'Server SMTP transmission rejected',
          },
          {
            action: 'invoice_email_failed',
            title: 'Invoice Email Transmission Failed',
            detail: data.reason || 'SMTP failure',
          }
        );
        showNotice(`Invoice email failed: ${data.reason}`, true);
      }
    } catch {
      showNotice('Unable to contact invoice email server endpoint.', true);
    } finally {
      setBusyOrderId(null);
    }
  };

  // Google Space Webhook Dispatcher (falls back to server-side GOOGLE_SPACE_WEBHOOK_URL)
  const sendSpaceNotification = async (payload: {
    event: 'new_order' | 'dispatched' | 'delivered' | 'test';
    orderNumber?: string;
    customerName?: string;
    totalAmount?: number;
    awbNumber?: string;
    courierName?: string;
  }) => {
    const url = googleSpaceWebhookUrl.trim();
    if (!url && !serverSpaceConfigured) return;
    try {
      await fetch('/api/space/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          ...(url ? { webhookUrl: url } : {}),
        }),
      });
    } catch {
      // Non-blocking
    }
  };

  // Test Space Webhook
  const handleTestSpaceWebhook = async () => {
    const url = googleSpaceWebhookUrl.trim();
    if (!url && !serverSpaceConfigured) {
      setSpaceNotice('Please enter your Google Space / Chat webhook URL or configure GOOGLE_SPACE_WEBHOOK_URL in server secrets.');
      return;
    }
    setTestingSpace(true);
    setSpaceNotice(null);
    try {
      const res = await fetch('/api/space/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'test',
          orderNumber: 'BC-TEST01',
          customerName: 'Ankush Kumar Bawa',
          totalAmount: 4999,
          ...(url ? { webhookUrl: url } : {}),
        }),
      });
      const data = (await res.json()) as { success: boolean; reason?: string };
      if (data.success) {
        setSpaceNotice('✓ Verified! Test message posted to your Google Space.');
        if (url && typeof window !== 'undefined') {
          localStorage.setItem('bawa_google_space_url', url);
        }
      } else {
        setSpaceNotice(`✕ Webhook rejected: ${data.reason}`);
      }
    } catch {
      setSpaceNotice('✕ Could not reach server webhook handler.');
    } finally {
      setTestingSpace(false);
    }
  };

  // Staff Member CRUD (Master Admin only)
  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffNotice(null);
    const email = newStaffEmail.trim().toLowerCase();
    const name = newStaffName.trim();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setStaffNotice({ text: 'Enter a valid staff email address.', isError: true });
      return;
    }
    if (name.length < 2) {
      setStaffNotice({ text: 'Enter the staff member name.', isError: true });
      return;
    }
    setSavingStaff(true);
    try {
      const safeId = email.replace(/[^a-z0-9]/g, '_').slice(0, 64);
      const record: Omit<StaffMemberRecord, 'id'> = {
        email,
        name: name.slice(0, 80),
        role: newStaffRole,
        active: true,
        createdAtIso: new Date().toISOString(),
        updatedAt: serverTimestamp() as any,
      };
      await setDoc(doc(db, 'staff', safeId), record);
      setStaffList((prev) => [{ id: safeId, ...record }, ...prev.filter((s) => s.id !== safeId)]);
      setNewStaffEmail('');
      setNewStaffName('');
      setStaffNotice({ text: `Added ${name} (${newStaffRole.replace('_', ' ')}).` });
    } catch {
      setStaffNotice({ text: 'Could not save staff member. Only Master Admin can modify roles.', isError: true });
    } finally {
      setSavingStaff(false);
    }
  };

  const handleToggleStaffActive = async (member: StaffMemberRecord) => {
    try {
      const next = !member.active;
      await updateDoc(doc(db, 'staff', member.id), { active: next });
      setStaffList((prev) => prev.map((s) => (s.id === member.id ? { ...s, active: next } : s)));
      showNotice(`${member.name} marked ${next ? 'active' : 'inactive'}.`);
    } catch {
      showNotice('Could not update staff status.', true);
    }
  };

  const handleDeleteStaff = async (member: StaffMemberRecord) => {
    try {
      await deleteDoc(doc(db, 'staff', member.id));
      setStaffList((prev) => prev.filter((s) => s.id !== member.id));
      showNotice(`Removed ${member.name} from staff list.`);
    } catch {
      showNotice('Could not remove staff member.', true);
    }
  };

  // 1-Click Copy AWB
  const handleCopyAwb = (awb: string) => {
    navigator.clipboard.writeText(awb);
    showNotice(`Copied AWB "${awb}" to clipboard.`);
  };

  return (
    <div className="flex flex-col lg:flex-row min-h-[750px] bg-[#F8F6F1] border border-[#DDD8CF]">
      {/* Toast Notice */}
      {actionNotice && (
        <div
          className={`fixed top-4 right-4 z-50 px-4 py-3 rounded shadow-xl text-xs font-medium flex items-center gap-2 border ${
            actionNotice.isError
              ? 'bg-[#8C2D2D] text-white border-[#8C2D2D]'
              : 'bg-[#141311] text-[#F8F6F1] border-[#8A6D3B]'
          }`}
        >
          {actionNotice.isError ? <AlertCircle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0 text-[#8A6D3B]" />}
          <span>{actionNotice.text}</span>
        </div>
      )}

      {/* ==================== 12-SECTION SIDEBAR ==================== */}
      <aside className="w-full lg:w-64 bg-[#FFFFFF] border-b lg:border-b-0 lg:border-r border-[#DDD8CF] shrink-0 p-4 flex flex-col justify-between">
        <div className="space-y-6">
          <div>
            <div className="flex items-center gap-2 text-[#8A6D3B] text-xs uppercase tracking-[0.16em] font-medium">
              <Shield className="w-3.5 h-3.5" />
              <span>Dispatch Command</span>
            </div>
            <h2 className="font-serif text-lg text-[#141311] mt-1">OMS &amp; Registers</h2>
            <div className="flex items-center gap-2 mt-2">
              <span className="px-2 py-0.5 bg-[#EFEDE7] text-[#141311] text-[10px] font-mono uppercase tracking-wider">
                Role: {currentStaffRole.replace('_', ' ')}
              </span>
              <button
                type="button"
                onClick={onRefreshOrders}
                title="Refresh order database"
                className="p-1 text-[#767067] hover:text-[#141311] transition-colors"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>
          </div>

          <nav className="space-y-0.5 text-xs">
            {(
              [
                { id: 'overview', label: 'Overview', icon: Layers, badge: orders.length },
                { id: 'all_orders', label: 'All Orders', icon: Package, badge: orders.length },
                { id: 'today_orders', label: "Today's Orders", icon: Clock, badge: metrics.todayOrdersCount },
                { id: 'pending_orders', label: 'Pending Orders', icon: AlertCircle, badge: metrics.pendingCount + metrics.processingCount },
                { id: 'invoice_mgmt', label: 'Invoice Management', icon: FileText, badge: metrics.pendingInvoiceEmailCount },
                { id: 'packing_dispatch', label: 'Packing & Dispatch', icon: PackageCheck, badge: metrics.packedCount },
                { id: 'awb_tracking', label: 'AWB Tracking', icon: Truck, badge: metrics.dispatchedCount },
                { id: 'delivered_orders', label: 'Delivered Orders', icon: CheckCircle2, badge: metrics.deliveredCount },
                { id: 'daily_excel', label: 'Daily Excel Reports', icon: FileSpreadsheet },
                { id: 'monthly_reports', label: 'Monthly Reports', icon: Calendar },
                { id: 'staff_activity', label: 'Staff Activity Log', icon: Users },
                { id: 'settings', label: 'Settings & Staff Access', icon: Settings },
              ] as { id: OmsSectionKey; label: string; icon: typeof Layers; badge?: number }[]
            ).map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-left transition-colors font-medium ${
                    isActive
                      ? 'bg-[#141311] text-[#F8F6F1]'
                      : 'text-[#5A554E] hover:bg-[#EFEDE7] hover:text-[#141311]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#B39359]' : 'text-[#8A6D3B]'}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
                        isActive ? 'bg-[#262420] text-[#B39359]' : 'bg-[#EFEDE7] text-[#141311]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* 1-Click Fast Excel Backup Button in Sidebar */}
        <div className="pt-4 border-t border-[#DDD8CF] mt-4">
          <button
            type="button"
            onClick={() => exportDateWiseRegisterWorkbook(orders)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-[#2D4A3E] text-[#F8F6F1] text-xs font-medium hover:bg-[#20362D] transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#B39359]" />
            <span>Download All Registers</span>
          </button>
          <p className="text-[10px] text-[#767067] text-center mt-1.5">
            26-Column Date-Wise Excel
          </p>
        </div>
      </aside>

      {/* ==================== MAIN CONTENT AREA ==================== */}
      <main className="flex-1 p-5 lg:p-7 overflow-y-auto">
        {/* Top Header Bar with Fast Filters & Search */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pb-5 border-b border-[#DDD8CF]">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#767067] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search Order ID, Client, Phone, Email, AWB…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] placeholder-[#8A857C] focus:outline-none focus:border-[#141311]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="payment_pending">Payment Pending</option>
              <option value="payment_verified">Payment Verified</option>
              <option value="pending_dispatch">Pending Dispatch</option>
              <option value="dispatched">Dispatched</option>
              <option value="delivered">Delivered</option>
              <option value="invoice_email_pending">Invoice Email Pending</option>
              <option value="cancelled">Cancelled</option>
            </select>

            {/* Date Filter */}
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as any)}
              className="px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:outline-none"
            >
              <option value="all">All Dates</option>
              <option value="today">Today ({todayStr})</option>
              <option value="yesterday">Yesterday</option>
              <option value="week">Last 7 Days</option>
              <option value="month">Last 30 Days</option>
              <option value="custom">Custom Date Range</option>
            </select>

            {dateFilter === 'custom' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="px-2 py-1.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs"
                />
                <span className="text-xs text-[#767067]">—</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="px-2 py-1.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs"
                />
              </div>
            )}

            {/* Excel Export Button for current view */}
            <button
              type="button"
              onClick={() => exportFilteredOrders(filteredOrders, 'custom', `${activeSection.replace('_', ' ')}`)}
              className="px-3.5 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#B39359]" />
              <span>Export View ({filteredOrders.length})</span>
            </button>
          </div>
        </div>

        {/* ==================== 1. OVERVIEW SECTION (KPI CARDS) ==================== */}
        {activeSection === 'overview' && (
          <div className="space-y-6 pt-5">
            <div>
              <h3 className="font-serif text-2xl text-[#141311]">Order Management &amp; Dispatch Control</h3>
              <p className="text-xs text-[#5A554E] mt-0.5">Real-time status tracking, date-wise Excel registers, and courier dispatch</p>
            </div>

            {/* Dashboard Cards Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3.5">
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#767067]">Today's Orders</p>
                <p className="font-serif text-2xl text-[#141311] mt-1 tabular-nums">{metrics.todayOrdersCount}</p>
                <p className="text-[10px] text-[#2D4A3E] mt-1 font-medium">{todayStr}</p>
              </div>

              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#767067]">This Month</p>
                <p className="font-serif text-2xl text-[#141311] mt-1 tabular-nums">{metrics.monthOrdersCount}</p>
                <p className="text-[10px] text-[#767067] mt-1 font-medium">Monthly Active</p>
              </div>

              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#8A6D3B]">Pending Payment / Conf</p>
                <p className="font-serif text-2xl text-[#8A6D3B] mt-1 tabular-nums">{metrics.pendingCount}</p>
                <p className="text-[10px] text-[#767067] mt-1 font-medium">Awaiting action</p>
              </div>

              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#2B5D3A]">Being Processed</p>
                <p className="font-serif text-2xl text-[#2B5D3A] mt-1 tabular-nums">{metrics.processingCount}</p>
                <p className="text-[10px] text-[#767067] mt-1 font-medium">Confirmed / Atelier</p>
              </div>

              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#141311]">Orders Packed</p>
                <p className="font-serif text-2xl text-[#141311] mt-1 tabular-nums">{metrics.packedCount}</p>
                <p className="text-[10px] text-[#2D4A3E] mt-1 font-medium">Ready for courier</p>
              </div>

              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#8A6D3B]">Dispatched</p>
                <p className="font-serif text-2xl text-[#8A6D3B] mt-1 tabular-nums">{metrics.dispatchedCount}</p>
                <p className="text-[10px] text-[#767067] mt-1 font-medium">In Transit</p>
              </div>

              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#2D4A3E]">Delivered</p>
                <p className="font-serif text-2xl text-[#2D4A3E] mt-1 tabular-nums">{metrics.deliveredCount}</p>
                <p className="text-[10px] text-[#2D4A3E] mt-1 font-medium">Completed</p>
              </div>

              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#8C2D2D]">Invoice Email Pending</p>
                <p className="font-serif text-2xl text-[#8C2D2D] mt-1 tabular-nums">{metrics.pendingInvoiceEmailCount}</p>
                <p className="text-[10px] text-[#767067] mt-1 font-medium">Requires sending</p>
              </div>

              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#767067]">Cancelled Orders</p>
                <p className="font-serif text-2xl text-[#767067] mt-1 tabular-nums">{metrics.cancelledCount}</p>
                <p className="text-[10px] text-[#767067] mt-1 font-medium">Voided</p>
              </div>

              <div className="bg-[#FFFFFF] border border-[#B39359] p-4 sm:col-span-2">
                <p className="text-[10px] uppercase tracking-wider text-[#8A6D3B] font-medium">Total Sales Amount</p>
                <p className="font-serif text-2xl text-[#141311] mt-1 tabular-nums">{formatINR(metrics.totalSales)}</p>
                <p className="text-[10px] text-[#767067] mt-1 font-medium">All non-cancelled gross orders</p>
              </div>

              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#8A6D3B]">Pending Dispatch Value</p>
                <p className="font-serif text-lg text-[#141311] mt-1 tabular-nums">{formatINR(metrics.pendingDispatchValue)}</p>
                <p className="text-[10px] text-[#767067] mt-1 font-medium">Pipeline volume</p>
              </div>
            </div>

            {/* Quick Navigation Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div
                onClick={() => setActiveSection('packing_dispatch')}
                className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 hover:border-[#141311] cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="font-serif text-base text-[#141311]">Packing &amp; Dispatch Queue</span>
                  <ArrowRight className="w-4 h-4 text-[#8A6D3B]" />
                </div>
                <p className="text-xs text-[#5A554E] mt-1">
                  Tick mark checklist for packing, AWB entry, and handing over to courier.
                </p>
              </div>

              <div
                onClick={() => setActiveSection('daily_excel')}
                className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 hover:border-[#141311] cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="font-serif text-base text-[#141311]">Daily Excel Registers</span>
                  <FileSpreadsheet className="w-4 h-4 text-[#2D4A3E]" />
                </div>
                <p className="text-xs text-[#5A554E] mt-1">
                  Automated worksheets grouped by order creation date with 26 standard audit columns.
                </p>
              </div>

              <div
                onClick={() => setActiveSection('invoice_mgmt')}
                className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 hover:border-[#141311] cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="font-serif text-base text-[#141311]">Invoice Email Tracker</span>
                  <Mail className="w-4 h-4 text-[#8A6D3B]" />
                </div>
                <p className="text-xs text-[#5A554E] mt-1">
                  Monitor delivered invoice PDFs, recipients, timestamps, and resend with one click.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 2. ORDERS TABLE & CHECKBOX TRACKING SYSTEM ==================== */}
        {(activeSection === 'overview' ||
          activeSection === 'all_orders' ||
          activeSection === 'today_orders' ||
          activeSection === 'pending_orders' ||
          activeSection === 'packing_dispatch' ||
          activeSection === 'awb_tracking' ||
          activeSection === 'delivered_orders' ||
          activeSection === 'invoice_mgmt') && (
          <div className="mt-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-serif text-lg text-[#141311]">
                  {activeSection === 'today_orders'
                    ? "Today's Orders Register"
                    : activeSection === 'pending_orders'
                    ? 'Pending Orders Queue'
                    : activeSection === 'packing_dispatch'
                    ? 'Packing & Dispatch Control Table'
                    : activeSection === 'awb_tracking'
                    ? 'AWB & Courier Dispatch Management'
                    : activeSection === 'delivered_orders'
                    ? 'Delivered Consignments'
                    : activeSection === 'invoice_mgmt'
                    ? 'Invoice Generation & Email Transmission'
                    : 'Order Master Register'}
                </h4>
                <p className="text-[11px] text-[#5A554E]">
                  Showing {filteredOrders.length} {filteredOrders.length === 1 ? 'order' : 'orders'} · Click checkboxes to update status instantly
                </p>
              </div>
            </div>

            {filteredOrders.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-12 text-center text-[#5A554E] text-xs">
                No orders matching the selected filters.
              </div>
            ) : activeSection === 'invoice_mgmt' ? (
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] overflow-x-auto shadow-xs">
                <table className="w-full text-left text-xs text-[#141311] border-collapse min-w-[960px]">
                  <thead>
                    <tr className="bg-[#EFEDE7] text-[#5A554E] text-[11px] uppercase tracking-wider border-b border-[#DDD8CF]">
                      <th className="py-3 px-3">Order ID</th>
                      <th className="py-3 px-3 text-center">Invoice Gen</th>
                      <th className="py-3 px-3 text-center">Email Sent</th>
                      <th className="py-3 px-3">Recipient</th>
                      <th className="py-3 px-3">Sent At</th>
                      <th className="py-3 px-3">Delivery Status / Failure</th>
                      <th className="py-3 px-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDD8CF]">
                    {filteredOrders.map((order) => {
                      const inv = invoiceMap.get(order.orderNumber) || invoiceMap.get(order.id);
                      const hasInv = Boolean(inv || order.invoiceNumber || order.invoiceId);
                      const isSent = Boolean(order.invoiceEmailSent);
                      const isBusy = busyOrderId === order.id;
                      return (
                        <tr key={order.id} className="hover:bg-[#F8F6F1]">
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => setSelectedOrder(order)}
                              className="font-mono font-medium text-[#141311] hover:text-[#8A6D3B] hover:underline"
                            >
                              {order.orderNumber}
                            </button>
                            <p className="text-[10px] text-[#767067]">{order.customerName}</p>
                          </td>
                          <td className="py-3 px-3 text-center">
                            {hasInv ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#2D4A3E]/10 text-[#2D4A3E] text-[11px] font-medium">
                                <Check className="w-3 h-3" /> Yes
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#767067]">No</span>
                            )}
                            {order.invoiceNumber && (
                              <p className="text-[10px] font-mono text-[#767067] mt-0.5">{order.invoiceNumber}</p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            {isSent ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#2D4A3E] text-white text-[11px] font-medium">
                                <Check className="w-3 h-3" /> Yes
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#EFEDE7] text-[#8A6D3B] text-[11px]">
                                No
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-[11px] text-[#5A554E]">
                            {order.invoiceEmailRecipient || order.customerEmail || '—'}
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px] text-[#5A554E] whitespace-nowrap">
                            {order.invoiceEmailSentAt || '—'}
                          </td>
                          <td className="py-3 px-3 text-[11px] max-w-[240px]">
                            {order.invoiceEmailStatus === 'failed' ? (
                              <span className="text-[#8C2D2D] font-medium">
                                Failed: {order.invoiceEmailFailureReason || 'SMTP rejected'}
                              </span>
                            ) : isSent ? (
                              <span className="text-[#2D4A3E] font-medium">Accepted by SMTP</span>
                            ) : (
                              <span className="text-[#767067]">Pending send</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              {inv && (
                                <button
                                  type="button"
                                  onClick={() => void downloadInvoicePdf(inv)}
                                  className="px-2 py-1 border border-[#DDD8CF] text-[11px] hover:bg-[#EFEDE7] inline-flex items-center gap-1"
                                >
                                  <Download className="w-3 h-3" /> PDF
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy || !order.customerEmail}
                                onClick={() => void handleSendInvoiceEmail(order)}
                                className="px-2.5 py-1 bg-[#141311] text-[#F8F6F1] text-[11px] font-medium hover:bg-[#262420] disabled:opacity-50 inline-flex items-center gap-1"
                              >
                                <Send className="w-3 h-3" /> {isSent ? 'Resend' : 'Send'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : activeSection === 'awb_tracking' ? (
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] overflow-x-auto shadow-xs">
                <table className="w-full text-left text-xs text-[#141311] border-collapse min-w-[980px]">
                  <thead>
                    <tr className="bg-[#EFEDE7] text-[#5A554E] text-[11px] uppercase tracking-wider border-b border-[#DDD8CF]">
                      <th className="py-3 px-3">Order ID</th>
                      <th className="py-3 px-3">Courier</th>
                      <th className="py-3 px-3">AWB Number</th>
                      <th className="py-3 px-3">Dispatch Date</th>
                      <th className="py-3 px-3">Tracking URL</th>
                      <th className="py-3 px-3">Delivery</th>
                      <th className="py-3 px-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDD8CF]">
                    {filteredOrders.map((order) => {
                      const safeUrl = sanitizeTrackingUrl(order.trackingUrl || '');
                      const isBusy = busyOrderId === order.id;
                      return (
                        <tr key={order.id} className="hover:bg-[#F8F6F1]">
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => setSelectedOrder(order)}
                              className="font-mono font-medium text-[#141311] hover:text-[#8A6D3B] hover:underline"
                            >
                              {order.orderNumber}
                            </button>
                            <p className="text-[10px] text-[#767067]">{order.customerName}</p>
                          </td>
                          <td className="py-3 px-3 text-xs">{order.courierName || '—'}</td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {order.awbNumber ? (
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-xs">{order.awbNumber}</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyAwb(order.awbNumber!)}
                                  title="Copy AWB"
                                  className="text-[#767067] hover:text-[#141311]"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#8A6D3B]">Not assigned</span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px] text-[#5A554E] whitespace-nowrap">
                            {order.dispatchDate || '—'}
                          </td>
                          <td className="py-3 px-3 text-[11px]">
                            {safeUrl ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#8A6D3B] hover:underline"
                              >
                                Track Link <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3 px-3 text-[11px]">
                            <p className={order.status === 'delivered' ? 'text-[#2D4A3E] font-medium' : 'text-[#5A554E]'}>
                              {order.status.replace(/_/g, ' ')}
                            </p>
                            {order.deliveryDate && (
                              <p className="font-mono text-[10px] text-[#767067]">{order.deliveryDate}</p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setAwbModalOrder(order);
                                  setAwbInput(order.awbNumber || '');
                                  setCourierInput(order.courierName || 'Delhivery');
                                  setTrackingUrlInput(order.trackingUrl || '');
                                }}
                                className="px-2 py-1 border border-[#DDD8CF] text-[11px] hover:bg-[#EFEDE7]"
                              >
                                Edit AWB
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || !order.awbNumber || !order.customerEmail}
                                onClick={() => void handleSendTrackingEmail(order)}
                                className="px-2.5 py-1 bg-[#2D4A3E] text-[#F8F6F1] text-[11px] font-medium hover:bg-[#20362D] disabled:opacity-50 inline-flex items-center gap-1"
                              >
                                <Mail className="w-3 h-3" /> {order.trackingShared ? 'Resend Track' : 'Email Track'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] overflow-x-auto shadow-xs">
                <table className="w-full text-left text-xs text-[#141311] border-collapse min-w-[950px]">
                  <thead>
                    <tr className="bg-[#EFEDE7] text-[#5A554E] text-[11px] uppercase tracking-wider border-b border-[#DDD8CF]">
                      <th className="py-3 px-3 w-12 text-center">#</th>
                      <th className="py-3 px-3">Order Details</th>
                      <th className="py-3 px-3">Client &amp; City</th>
                      <th className="py-3 px-3 text-right">Amount</th>
                      {/* Interactive Checklist Columns */}
                      <th className="py-3 px-3 text-center" title="Payment Received">Paid</th>
                      <th className="py-3 px-3 text-center" title="Order Confirmed">Conf</th>
                      <th className="py-3 px-3 text-center" title="Product Packed">Packed</th>
                      <th className="py-3 px-3 text-center" title="Order Dispatched">Disp</th>
                      <th className="py-3 px-3 text-center" title="Order Delivered">Delivered</th>
                      <th className="py-3 px-3 text-center" title="Invoice Email Status">Inv Email</th>
                      <th className="py-3 px-3">AWB / Courier</th>
                      <th className="py-3 px-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DDD8CF]">
                    {filteredOrders.map((order, idx) => {
                      const isPaid = order.paymentStatus === 'paid' || order.status === 'payment_verified';
                      const isConfirmed = Boolean(order.orderConfirmed);
                      const isPacked = Boolean(order.packed);
                      const isDispatched = order.status === 'dispatched' || order.status === 'out_for_delivery' || order.status === 'delivered';
                      const isDelivered = order.status === 'delivered';
                      const hasInvoice = Boolean(order.invoiceNumber || order.invoiceId);
                      const isEmailSent = Boolean(order.invoiceEmailSent);
                      const isBusy = busyOrderId === order.id;

                      return (
                        <tr
                          key={order.id}
                          className={`hover:bg-[#F8F6F1] transition-colors ${
                            order.status === 'cancelled' ? 'opacity-50 bg-[#FDF5F5]' : ''
                          }`}
                        >
                          {/* 1. Serial */}
                          <td className="py-3 px-3 text-center text-[#767067] font-mono text-[11px]">
                            {idx + 1}
                          </td>

                          {/* 2. Order ID & Date */}
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => setSelectedOrder(order)}
                              className="font-mono font-medium text-[#141311] hover:text-[#8A6D3B] hover:underline flex items-center gap-1"
                            >
                              <span>{order.orderNumber}</span>
                              <ChevronRight className="w-3 h-3 text-[#767067]" />
                            </button>
                            <p className="text-[10px] text-[#767067] mt-0.5">
                              {getOrderDateKey(order)} · {(order.items || []).length} {order.items?.length === 1 ? 'item' : 'items'}
                            </p>
                          </td>

                          {/* 3. Customer */}
                          <td className="py-3 px-3">
                            <p className="font-medium truncate max-w-[150px]">{order.customerName}</p>
                            <p className="text-[10px] text-[#767067] truncate">{order.city || order.customerPhone}</p>
                          </td>

                          {/* 4. Amount */}
                          <td className="py-3 px-3 text-right font-medium tabular-nums">
                            {formatINR(order.totalAmount || 0)}
                          </td>

                          {/* 5. Checkbox: Payment Received */}
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleTogglePayment(order)}
                              title={isPaid ? 'Payment Received (Click to toggle)' : 'Mark Payment Received'}
                              className={`w-6 h-6 rounded flex items-center justify-center transition-colors mx-auto ${
                                isPaid
                                  ? 'bg-[#2D4A3E] text-white hover:bg-[#20362D]'
                                  : 'border border-[#DDD8CF] bg-white hover:border-[#141311]'
                              }`}
                            >
                              {isPaid ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : null}
                            </button>
                          </td>

                          {/* 6. Checkbox: Order Confirmed */}
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleConfirmed(order)}
                              title={isConfirmed ? 'Order Confirmed' : 'Mark Confirmed'}
                              className={`w-6 h-6 rounded flex items-center justify-center transition-colors mx-auto ${
                                isConfirmed
                                  ? 'bg-[#2D4A3E] text-white hover:bg-[#20362D]'
                                  : 'border border-[#DDD8CF] bg-white hover:border-[#141311]'
                              }`}
                            >
                              {isConfirmed ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : null}
                            </button>
                          </td>

                          {/* 7. Checkbox: Product Packed */}
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleTogglePacked(order)}
                              title={isPacked ? 'Product Packed' : 'Mark Packed'}
                              className={`w-6 h-6 rounded flex items-center justify-center transition-colors mx-auto ${
                                isPacked
                                  ? 'bg-[#2D4A3E] text-white hover:bg-[#20362D]'
                                  : 'border border-[#DDD8CF] bg-white hover:border-[#141311]'
                              }`}
                            >
                              {isPacked ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : null}
                            </button>
                          </td>

                          {/* 8. Checkbox: Order Dispatched */}
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleDispatched(order)}
                              title={isDispatched ? 'Order Dispatched' : 'Mark Dispatched (Requires AWB)'}
                              className={`w-6 h-6 rounded flex items-center justify-center transition-colors mx-auto ${
                                isDispatched
                                  ? 'bg-[#2D4A3E] text-white hover:bg-[#20362D]'
                                  : 'border border-[#DDD8CF] bg-white hover:border-[#141311]'
                              }`}
                            >
                              {isDispatched ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : null}
                            </button>
                          </td>

                          {/* 9. Checkbox: Order Delivered */}
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleDelivered(order)}
                              title={isDelivered ? 'Order Delivered' : 'Mark Delivered'}
                              className={`w-6 h-6 rounded flex items-center justify-center transition-colors mx-auto ${
                                isDelivered
                                  ? 'bg-[#2D4A3E] text-white hover:bg-[#20362D]'
                                  : 'border border-[#DDD8CF] bg-white hover:border-[#141311]'
                              }`}
                            >
                              {isDelivered ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : null}
                            </button>
                          </td>

                          {/* 10. Invoice Email Status & Resend Button */}
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              {isEmailSent ? (
                                <span className="inline-flex items-center gap-1 text-[11px] text-[#2D4A3E] font-medium" title={`Sent to ${order.customerEmail}`}>
                                  <CheckCircle2 className="w-3 h-3 text-[#2D4A3E]" />
                                  <span>Sent</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] text-[#8A6D3B]">
                                  <Clock className="w-3 h-3 text-[#8A6D3B]" />
                                  <span>Pending</span>
                                </span>
                              )}
                              <button
                                type="button"
                                disabled={isBusy || !order.customerEmail}
                                onClick={() => void handleSendInvoiceEmail(order)}
                                title="Send / Resend Invoice Email"
                                className="p-1 text-[#767067] hover:text-[#141311] hover:bg-[#EFEDE7] rounded"
                              >
                                <Send className="w-3 h-3" />
                              </button>
                            </div>
                          </td>

                          {/* 11. Courier / AWB Info */}
                          <td className="py-3 px-3 whitespace-nowrap">
                            {order.awbNumber ? (
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-xs">{order.awbNumber}</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyAwb(order.awbNumber!)}
                                  title="Copy AWB Number"
                                  className="text-[#767067] hover:text-[#141311]"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                {order.trackingUrl && (
                                  <a
                                    href={order.trackingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Open tracking URL"
                                    className="text-[#8A6D3B] hover:text-[#141311]"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setAwbModalOrder(order);
                                  setAwbInput('');
                                  setCourierInput(order.courierName || 'Delhivery');
                                  setTrackingUrlInput(order.trackingUrl || '');
                                }}
                                className="text-[11px] text-[#8A6D3B] hover:underline"
                              >
                                + Add AWB
                              </button>
                            )}
                          </td>

                          {/* 12. Actions */}
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedOrder(order)}
                                title="View Complete Order Details & Timeline"
                                className="p-1.5 text-[#141311] hover:bg-[#EFEDE7] rounded"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {order.invoiceId && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const inv = invoiceMap.get(order.orderNumber) || invoiceMap.get(order.id);
                                    if (inv) await downloadInvoicePdf(inv);
                                  }}
                                  title="Download Invoice PDF"
                                  className="p-1.5 text-[#141311] hover:bg-[#EFEDE7] rounded"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ==================== 9. DAILY EXCEL REPORTS SECTION ==================== */}
        {activeSection === 'daily_excel' && (
          <div className="space-y-6 pt-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-2xl text-[#141311]">Automatic Date-Wise Excel Order Registers</h3>
                <p className="text-xs text-[#5A554E] mt-0.5">
                  Orders automatically grouped by creation date with full 26-column audit structure
                </p>
              </div>

              <button
                type="button"
                onClick={() => exportDateWiseRegisterWorkbook(orders)}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#2D4A3E] text-[#F8F6F1] text-xs font-medium hover:bg-[#20362D] transition-colors"
              >
                <Download className="w-4 h-4 text-[#B39359]" />
                <span>Export Multi-Date Consolidated Excel</span>
              </button>
            </div>

            {/* 8 One-Click Excel Reports Bar */}
            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#141311] uppercase tracking-wider">
                  Quick Report Exports (26 Formatted Columns)
                </p>
                <div className="flex items-center gap-2 text-xs">
                  <input
                    type="date"
                    value={selectedExportDate}
                    onChange={(e) => setSelectedExportDate(e.target.value)}
                    className="px-2.5 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const dayRows = orders.filter((o) => getOrderDateKey(o) === selectedExportDate);
                      if (dayRows.length === 0) {
                        showNotice(`No orders recorded on ${selectedExportDate}.`, true);
                        return;
                      }
                      exportDateWiseRegisterWorkbook(orders, { selectedDateKey: selectedExportDate });
                    }}
                    className="px-3 py-1.5 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420]"
                  >
                    Export Selected Date
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    const todayRows = orders.filter((o) => getOrderDateKey(o) === todayStr);
                    exportFilteredOrders(todayRows, 'today', `Today_${todayStr}`);
                  }}
                  className="py-2 px-3 border border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#141311] font-medium text-left flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#2D4A3E] shrink-0" />
                  <span>1. Today&apos;s Orders</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const dayRows = orders.filter((o) => getOrderDateKey(o) === selectedExportDate);
                    exportFilteredOrders(dayRows, 'custom', `Date_${selectedExportDate}`);
                  }}
                  className="py-2 px-3 border border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#141311] font-medium text-left flex items-center gap-2"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#8A6D3B] shrink-0" />
                  <span>2. Selected Date</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nowMs = Date.now();
                    const weekRows = orders.filter((o) => nowMs - (o.createdAt ? o.createdAt.toMillis() : 0) <= 7 * 86400000);
                    exportFilteredOrders(weekRows, 'custom', 'Weekly_Report');
                  }}
                  className="py-2 px-3 border border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#141311] font-medium text-left flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#2D4A3E] shrink-0" />
                  <span>3. Weekly (7 Days)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const monthKey = new Date().toISOString().slice(0, 7);
                    const monthRows = orders.filter((o) => getOrderDateKey(o).startsWith(monthKey));
                    exportFilteredOrders(monthRows, 'custom', `Monthly_${monthKey}`);
                  }}
                  className="py-2 px-3 border border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#141311] font-medium text-left flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#2D4A3E] shrink-0" />
                  <span>4. Monthly Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportDateWiseRegisterWorkbook(orders)}
                  className="py-2 px-3 border border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#141311] font-medium text-left flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 text-[#8A6D3B] shrink-0" />
                  <span>5. All Orders (Tabs)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pendingRows = orders.filter(
                      (o) => o.status !== 'dispatched' && o.status !== 'delivered' && o.status !== 'cancelled'
                    );
                    exportFilteredOrders(pendingRows, 'pending_dispatch', 'Pending_Dispatch');
                  }}
                  className="py-2 px-3 border border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#141311] font-medium text-left flex items-center gap-2"
                >
                  <Truck className="w-3.5 h-3.5 text-[#8A6D3B] shrink-0" />
                  <span>6. Pending Dispatch</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const deliveredRows = orders.filter((o) => o.status === 'delivered');
                    exportFilteredOrders(deliveredRows, 'delivered', 'Delivered_Orders');
                  }}
                  className="py-2 px-3 border border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#141311] font-medium text-left flex items-center gap-2"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#2D4A3E] shrink-0" />
                  <span>7. Delivered Only</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const invPending = orders.filter((o) => !o.invoiceEmailSent && o.status !== 'cancelled');
                    exportFilteredOrders(invPending, 'invoice_email_pending', 'Invoice_Email_Pending');
                  }}
                  className="py-2 px-3 border border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#141311] font-medium text-left flex items-center gap-2"
                >
                  <Mail className="w-3.5 h-3.5 text-[#8C2D2D] shrink-0" />
                  <span>8. Inv Email Pending</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.keys(dateWiseGroups)
                .sort()
                .reverse()
                .map((dateKey) => {
                  const dayOrders = dateWiseGroups[dateKey];
                  const dayTotal = dayOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
                  const isToday = dateKey === todayStr;

                  return (
                    <div
                      key={dateKey}
                      className={`bg-[#FFFFFF] border p-5 space-y-3 transition-colors ${
                        isToday ? 'border-[#B39359] shadow-sm' : 'border-[#DDD8CF]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-mono text-sm font-semibold text-[#141311]">
                            {dateKey}
                          </span>
                          {isToday && (
                            <span className="ml-2 px-1.5 py-0.5 bg-[#2D4A3E] text-[#F8F6F1] text-[9px] uppercase tracking-wider font-medium">
                              Today
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-medium text-[#767067]">
                          {dayOrders.length} {dayOrders.length === 1 ? 'order' : 'orders'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs border-t border-[#DDD8CF] pt-2">
                        <span className="text-[#5A554E]">Total Day Volume:</span>
                        <span className="font-semibold text-[#141311] tabular-nums">{formatINR(dayTotal)}</span>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => exportDateWiseRegisterWorkbook(orders, { selectedDateKey: dateKey })}
                          className="flex-1 py-1.5 px-3 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] flex items-center justify-center gap-1.5"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-[#B39359]" />
                          <span>Download Day Sheet</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* ==================== 10. MONTHLY REPORTS SECTION ==================== */}
        {activeSection === 'monthly_reports' && (
          <div className="space-y-6 pt-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-2xl text-[#141311]">Monthly Order Registers &amp; Audits</h3>
                <p className="text-xs text-[#5A554E] mt-0.5">
                  Consolidated monthly financial and delivery logs with summary totals
                </p>
              </div>

              <button
                type="button"
                onClick={() => exportFilteredOrders(orders, 'all', 'All Orders Archive')}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420]"
              >
                <Download className="w-4 h-4 text-[#B39359]" />
                <span>Export Lifetime Master Archive</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 space-y-3">
                <h4 className="font-serif text-lg text-[#141311]">Current Month Export</h4>
                <p className="text-xs text-[#5A554E]">
                  All orders booked during the active billing cycle with live payment and courier status.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nowKey = new Date().toISOString().slice(0, 7);
                      const monthOrders = orders.filter((o) => getOrderDateKey(o).startsWith(nowKey));
                      exportFilteredOrders(monthOrders, 'custom', `Month_${nowKey}`);
                    }}
                    className="px-4 py-2 bg-[#2D4A3E] text-[#F8F6F1] text-xs font-medium hover:bg-[#20362D] inline-flex items-center gap-2"
                  >
                    <Download className="w-4 h-4 text-[#B39359]" />
                    <span>Download Current Month Register</span>
                  </button>
                </div>
              </div>

              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 space-y-3">
                <h4 className="font-serif text-lg text-[#141311]">Last 30 Days Rolling Report</h4>
                <p className="text-xs text-[#5A554E]">
                  Rolling 30-day view including dispatch pipeline and delivered items.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nowMs = Date.now();
                      const recent30 = orders.filter((o) => {
                        const ms = o.createdAt ? o.createdAt.toMillis() : 0;
                        return nowMs - ms <= 30 * 24 * 60 * 60 * 1000;
                      });
                      exportFilteredOrders(recent30, 'custom', 'Rolling_30_Days');
                    }}
                    className="px-4 py-2 border border-[#141311] text-[#141311] text-xs font-medium hover:bg-[#EFEDE7] inline-flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download 30-Day Rolling Excel</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 11. STAFF ACTIVITY AUDIT LOG ==================== */}
        {activeSection === 'staff_activity' && (
          <div className="space-y-6 pt-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif text-2xl text-[#141311]">Staff Activity Log &amp; Accountability</h3>
                <p className="text-xs text-[#5A554E] mt-0.5">
                  Immutable chronological log of all order status changes, packing notes, and dispatch actions
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setLoadingGlobalActivities(true);
                  fetchRecentActivities(80)
                    .then(setGlobalActivities)
                    .finally(() => setLoadingGlobalActivities(false));
                }}
                className="px-3 py-1.5 border border-[#DDD8CF] bg-white text-xs text-[#141311] hover:bg-[#EFEDE7] flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Log</span>
              </button>
            </div>

            {loadingGlobalActivities ? (
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-8 text-center text-xs text-[#767067]">
                Loading audit trail…
              </div>
            ) : globalActivities.length === 0 ? (
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-8 text-center text-xs text-[#767067]">
                No staff activities logged yet. Activity logs are recorded automatically as checkboxes are updated.
              </div>
            ) : (
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] divide-y divide-[#DDD8CF]">
                {globalActivities.map((act) => (
                  <div key={act.id} className="p-4 flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-medium text-xs text-[#141311]">{act.orderNumber}</span>
                        <span className="px-1.5 py-0.5 bg-[#EFEDE7] text-[#141311] text-[10px] font-mono uppercase">
                          {act.action.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[#141311]">{act.title}</p>
                      {act.detail && <p className="text-[11px] text-[#5A554E]">{act.detail}</p>}
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-[11px] font-mono text-[#767067]">
                        {act.timestampIso ? new Date(act.timestampIso).toLocaleString('en-IN') : '—'}
                      </p>
                      <p className="text-[10px] text-[#8A6D3B] font-medium">{act.performedBy}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== 12. SETTINGS & STAFF ACCESS ==================== */}
        {activeSection === 'settings' && (
          <div className="space-y-8 pt-5 max-w-4xl">
            <div>
              <h3 className="font-serif text-2xl text-[#141311]">OMS Settings &amp; Access Control</h3>
              <p className="text-xs text-[#5A554E] mt-0.5">
                Google Space webhook notifications, staff account roles, and dispatch rules
              </p>
            </div>

            {/* Google Space Integration Box */}
            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-[#8A6D3B] text-xs font-medium uppercase tracking-wider">
                  <MessageSquare className="w-4 h-4" />
                  <span>Automatic Google Space / Chat Webhook</span>
                </div>
                <span
                  className={`px-2 py-0.5 text-[10px] font-mono uppercase ${
                    serverSpaceConfigured ? 'bg-[#2D4A3E] text-white' : 'bg-[#EFEDE7] text-[#5A554E]'
                  }`}
                >
                  {serverSpaceConfigured ? 'Server Secret Active' : 'Using Optional Browser URL'}
                </span>
              </div>
              <h4 className="font-serif text-lg text-[#141311]">Google Space Order &amp; Dispatch Notifications</h4>
              <p className="text-xs text-[#5A554E] leading-relaxed">
                Connect your team&apos;s Google Space to receive real-time cards whenever an order is placed, dispatched with AWB, or delivered. For production, set <span className="font-mono">GOOGLE_SPACE_WEBHOOK_URL</span> in server secrets.
              </p>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#141311]">
                  Incoming Webhook URL (optional override if server secret is set)
                </label>
                <input
                  type="url"
                  placeholder="https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=..."
                  value={googleSpaceWebhookUrl}
                  onChange={(e) => setGoogleSpaceWebhookUrl(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs font-mono text-[#141311] focus:outline-none focus:border-[#141311]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={testingSpace}
                  onClick={() => void handleTestSpaceWebhook()}
                  className="px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] transition-colors disabled:opacity-50"
                >
                  {testingSpace ? 'Testing Connection…' : 'Save & Test Ping to Google Space'}
                </button>
              </div>

              {spaceNotice && (
                <p className={`text-xs font-medium ${spaceNotice.startsWith('✓') ? 'text-[#2D4A3E]' : 'text-[#8C2D2D]'}`}>
                  {spaceNotice}
                </p>
              )}
            </div>

            {/* Staff Role Permissions Box */}
            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 space-y-4">
              <div className="flex items-center gap-2 text-[#8A6D3B] text-xs font-medium uppercase tracking-wider">
                <UserCheck className="w-4 h-4" />
                <span>Role-Based Access Control</span>
              </div>
              <h4 className="font-serif text-lg text-[#141311]">Atelier Staff Permissions</h4>
              <p className="text-xs text-[#5A554E] leading-relaxed">
                <strong>Master Admin</strong> (ankushjibawa@gmail.com): Full unrestricted access.<br />
                <strong>Operations Staff</strong>: Update packing, dispatch, AWB, and remarks.<br />
                <strong>Accounts Staff</strong>: Manage invoices, email delivery, and revenue reports.
              </p>

              {/* Add Staff Member Form */}
              <form
                onSubmit={(e) => void handleAddStaff(e)}
                className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-[#F8F6F1] border border-[#DDD8CF] p-4"
              >
                <input
                  type="text"
                  placeholder="Staff Name"
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  className="px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311]"
                />
                <input
                  type="email"
                  placeholder="staff@example.com"
                  value={newStaffEmail}
                  onChange={(e) => setNewStaffEmail(e.target.value)}
                  className="px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311]"
                />
                <select
                  value={newStaffRole}
                  onChange={(e) => setNewStaffRole(e.target.value as StaffRole)}
                  className="px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311]"
                >
                  <option value="operations">Operations Staff</option>
                  <option value="accounts">Accounts Staff</option>
                  <option value="master_admin">Master Admin</option>
                </select>
                <button
                  type="submit"
                  disabled={savingStaff}
                  className="px-3 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] disabled:opacity-50"
                >
                  {savingStaff ? 'Saving…' : 'Add Staff'}
                </button>
                {staffNotice && (
                  <p
                    className={`sm:col-span-4 text-xs font-medium ${
                      staffNotice.isError ? 'text-[#8C2D2D]' : 'text-[#2D4A3E]'
                    }`}
                  >
                    {staffNotice.text}
                  </p>
                )}
              </form>

              {/* Staff Table */}
              <div className="border border-[#DDD8CF] divide-y divide-[#DDD8CF]">
                <div className="p-3 bg-[#EFEDE7] text-[11px] font-medium text-[#5A554E] flex justify-between">
                  <span>Authorized Staff Member</span>
                  <span>Permission Level &amp; Controls</span>
                </div>
                <div className="p-3 text-xs flex justify-between items-center bg-[#FFFFFF]">
                  <div>
                    <span className="font-medium text-[#141311]">Ankush Kumar Bawa</span>
                    <span className="text-[11px] text-[#767067] ml-2">(ankushjibawa@gmail.com)</span>
                  </div>
                  <span className="px-2 py-0.5 bg-[#2D4A3E] text-white text-[10px] font-mono uppercase">
                    Master Admin (Primary)
                  </span>
                </div>
                {staffList.map((s) => (
                  <div key={s.id} className="p-3 text-xs flex flex-wrap justify-between items-center gap-2 bg-[#FFFFFF]">
                    <div>
                      <span className={`font-medium ${s.active ? 'text-[#141311]' : 'text-[#767067] line-through'}`}>
                        {s.name}
                      </span>
                      <span className="text-[11px] text-[#767067] ml-2">({s.email})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 bg-[#EFEDE7] text-[#141311] text-[10px] font-mono uppercase">
                        {s.role.replace('_', ' ')}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleToggleStaffActive(s)}
                        className="px-2 py-0.5 border border-[#DDD8CF] text-[10px] hover:bg-[#EFEDE7]"
                      >
                        {s.active ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteStaff(s)}
                        title="Remove staff member"
                        className="p-1 text-[#767067] hover:text-[#8C2D2D]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ==================== 4. INDIVIDUAL ORDER DETAIL MODAL ==================== */}
      {selectedOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#141311]/60 backdrop-blur-xs"
        >
          <div className="bg-[#FFFFFF] border border-[#DDD8CF] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-6">
            <div className="flex items-start justify-between border-b border-[#DDD8CF] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xl font-medium text-[#141311]">
                    {selectedOrder.orderNumber}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                      selectedOrder.status === 'delivered'
                        ? 'bg-[#2D4A3E] text-white'
                        : selectedOrder.status === 'dispatched'
                        ? 'bg-[#8A6D3B] text-white'
                        : 'bg-[#EFEDE7] text-[#141311]'
                    }`}
                  >
                    {selectedOrder.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="text-xs text-[#767067] mt-1">
                  Placed on {getOrderDateKey(selectedOrder)} · Payment: {selectedOrder.paymentMethod.toUpperCase()} (
                  {selectedOrder.paymentStatus || 'pending'})
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="w-8 h-8 flex items-center justify-center text-[#767067] hover:text-[#141311]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Visual 8-Stage Order Timeline */}
            <div className="bg-[#F8F6F1] border border-[#DDD8CF] p-4">
              <p className="text-[10px] uppercase tracking-wider text-[#767067] font-medium mb-3">
                Order Lifecycle Timeline
              </p>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 text-center text-[10px]">
                {[
                  { label: 'Placed', done: true },
                  { label: 'Paid', done: selectedOrder.paymentStatus === 'paid' || selectedOrder.status === 'payment_verified' },
                  { label: 'Invoice', done: Boolean(selectedOrder.invoiceNumber || selectedOrder.invoiceId || invoiceMap.get(selectedOrder.orderNumber)) },
                  { label: 'Inv Sent', done: Boolean(selectedOrder.invoiceEmailSent) },
                  { label: 'Processing', done: Boolean(selectedOrder.orderConfirmed || selectedOrder.processingStatus === 'processing' || selectedOrder.packed) },
                  { label: 'Packed', done: Boolean(selectedOrder.packed) },
                  { label: 'Dispatched', done: selectedOrder.status === 'dispatched' || selectedOrder.status === 'out_for_delivery' || selectedOrder.status === 'delivered' },
                  { label: 'Delivered', done: selectedOrder.status === 'delivered' },
                ].map((step, sIdx) => (
                  <div key={step.label} className="flex flex-col items-center">
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center mb-1 text-[9px] font-bold ${
                        step.done ? 'bg-[#2D4A3E] text-white' : 'border border-[#DDD8CF] bg-white text-[#767067]'
                      }`}
                    >
                      {step.done ? '✓' : sIdx + 1}
                    </div>
                    <span className={step.done ? 'font-medium text-[#141311]' : 'text-[#767067]'}>
                      {step.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Interactive 9-Point Fulfillment Checklist */}
            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 space-y-2.5">
              <p className="text-[10px] uppercase tracking-wider text-[#767067] font-medium">
                9-Point Fulfillment Checklist
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {[
                  {
                    label: 'Payment received',
                    done: selectedOrder.paymentStatus === 'paid' || selectedOrder.status === 'payment_verified',
                    onClick: () => void handleTogglePayment(selectedOrder),
                  },
                  {
                    label: 'Invoice generated',
                    done: Boolean(selectedOrder.invoiceNumber || selectedOrder.invoiceId || invoiceMap.get(selectedOrder.orderNumber)),
                    onClick: () => showNotice('Invoices are automatically created when an order is booked.'),
                  },
                  {
                    label: 'Invoice email sent',
                    done: Boolean(selectedOrder.invoiceEmailSent),
                    onClick: () => void handleSendInvoiceEmail(selectedOrder),
                  },
                  {
                    label: 'Order confirmed',
                    done: Boolean(selectedOrder.orderConfirmed),
                    onClick: () => void handleToggleConfirmed(selectedOrder),
                  },
                  {
                    label: 'Product packed',
                    done: Boolean(selectedOrder.packed),
                    onClick: () => void handleTogglePacked(selectedOrder),
                  },
                  {
                    label: 'AWB number entered',
                    done: Boolean(selectedOrder.awbNumber),
                    onClick: () => {
                      setAwbModalOrder(selectedOrder);
                      setAwbInput(selectedOrder.awbNumber || '');
                      setCourierInput(selectedOrder.courierName || 'Delhivery');
                      setTrackingUrlInput(selectedOrder.trackingUrl || '');
                    },
                  },
                  {
                    label: 'Order dispatched',
                    done: selectedOrder.status === 'dispatched' || selectedOrder.status === 'out_for_delivery' || selectedOrder.status === 'delivered',
                    onClick: () => void handleToggleDispatched(selectedOrder),
                  },
                  {
                    label: 'Tracking info shared',
                    done: Boolean(selectedOrder.trackingShared),
                    onClick: () => void handleToggleTrackingShared(selectedOrder),
                  },
                  {
                    label: 'Order delivered',
                    done: selectedOrder.status === 'delivered',
                    onClick: () => void handleToggleDelivered(selectedOrder),
                  },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={busyOrderId === selectedOrder.id}
                    onClick={item.onClick}
                    className={`flex items-center gap-2 px-2.5 py-2 border text-left transition-colors ${
                      item.done
                        ? 'border-[#2D4A3E]/40 bg-[#2D4A3E]/5 text-[#141311]'
                        : 'border-[#DDD8CF] bg-[#F8F6F1] text-[#5A554E] hover:border-[#141311]'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded shrink-0 flex items-center justify-center ${
                        item.done ? 'bg-[#2D4A3E] text-white' : 'border border-[#B6AEA2] bg-white'
                      }`}
                    >
                      {item.done && <Check className="w-3 h-3 stroke-[2.5]" />}
                    </span>
                    <span className="truncate font-medium">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Customer & Delivery Information */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="bg-[#F8F6F1] p-3.5 border border-[#DDD8CF] space-y-1">
                <p className="text-[10px] uppercase tracking-wider text-[#767067] font-medium">Customer Information</p>
                <p className="font-medium text-[#141311]">{selectedOrder.customerName}</p>
                <p className="font-mono text-[#5A554E]">{selectedOrder.customerPhone}</p>
                <p className="text-[#5A554E]">{selectedOrder.customerEmail || 'No email provided'}</p>
              </div>

              <div className="bg-[#F8F6F1] p-3.5 border border-[#DDD8CF] space-y-1">
                <p className="text-[10px] uppercase tracking-wider text-[#767067] font-medium">Delivery Address</p>
                <p className="text-[#141311]">{selectedOrder.deliveryAddress}</p>
                <p className="text-[#5A554E]">
                  {selectedOrder.city}, {selectedOrder.shippingState || ''} — {selectedOrder.postalCode}
                </p>
              </div>
            </div>

            {/* Ordered Items List */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#141311]">Ordered Jewellery Items</p>
              <div className="border border-[#DDD8CF] divide-y divide-[#DDD8CF]">
                {(selectedOrder.items || []).map((item, iIdx) => (
                  <div key={iIdx} className="p-3 text-xs flex justify-between items-center">
                    <div>
                      <p className="font-medium text-[#141311]">{item.productName}</p>
                      <p className="text-[11px] text-[#767067]">
                        Finish: {item.finish} · Qty: {item.quantity} · SKU: {item.productId.toUpperCase()}
                      </p>
                    </div>
                    <span className="font-mono font-medium text-[#141311]">
                      {formatINR((item.unitPrice || 0) * (item.quantity || 1))}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between items-center text-xs font-medium pt-1 px-1">
                <span>Grand Total:</span>
                <span className="font-serif text-base text-[#141311]">{formatINR(selectedOrder.totalAmount || 0)}</span>
              </div>
            </div>

            {/* Invoice & Dispatch Action Strip */}
            <div className="p-4 bg-[#EFEDE7] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <p className="font-medium text-[#141311]">
                  Invoice: {selectedOrder.invoiceNumber || invoiceMap.get(selectedOrder.orderNumber)?.invoiceNumber || 'Generated upon order'}
                </p>
                <p className="text-[11px] text-[#5A554E]">
                  Email: {selectedOrder.invoiceEmailSent ? `Sent to ${selectedOrder.invoiceEmailRecipient || selectedOrder.customerEmail} (${selectedOrder.invoiceEmailSentAt || 'confirmed'})` : 'Not sent yet'}
                </p>
                {selectedOrder.invoiceEmailStatus === 'failed' && selectedOrder.invoiceEmailFailureReason && (
                  <p className="text-[11px] text-[#8C2D2D] font-medium">
                    Failure reason: {selectedOrder.invoiceEmailFailureReason}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const inv = invoiceMap.get(selectedOrder.orderNumber) || invoiceMap.get(selectedOrder.id);
                    if (inv) await downloadInvoicePdf(inv);
                    else showNotice('Invoice document not loaded for this order.', true);
                  }}
                  className="px-3 py-1.5 bg-[#141311] text-[#F8F6F1] font-medium text-xs flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  disabled={busyOrderId === selectedOrder.id || !selectedOrder.customerEmail}
                  onClick={() => void handleSendInvoiceEmail(selectedOrder)}
                  className="px-3 py-1.5 border border-[#141311] text-[#141311] font-medium text-xs flex items-center gap-1.5 hover:bg-[#FFFFFF] disabled:opacity-50"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{selectedOrder.invoiceEmailSent ? 'Resend Invoice Email' : 'Send Invoice Email'}</span>
                </button>
                <button
                  type="button"
                  disabled={busyOrderId === selectedOrder.id || !selectedOrder.awbNumber || !selectedOrder.customerEmail}
                  onClick={() => void handleSendTrackingEmail(selectedOrder)}
                  className="px-3 py-1.5 bg-[#2D4A3E] text-[#F8F6F1] font-medium text-xs flex items-center gap-1.5 hover:bg-[#20362D] disabled:opacity-50"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Send Tracking Email</span>
                </button>
              </div>
            </div>

            {/* Internal Admin Remarks */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#141311]">
                Internal Admin &amp; Staff Remarks
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. Special bridal gift box requested, called customer to verify pin code…"
                  value={editingRemark}
                  onChange={(e) => setEditingRemark(e.target.value)}
                  className="flex-1 px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:outline-none focus:border-[#141311]"
                />
                <button
                  type="button"
                  disabled={savingRemark}
                  onClick={() => void handleSaveRemark(selectedOrder)}
                  className="px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] shrink-0"
                >
                  {savingRemark ? 'Saving…' : 'Save Note'}
                </button>
              </div>
            </div>

            {/* Order Activity History */}
            <div className="space-y-2 border-t border-[#DDD8CF] pt-4">
              <p className="text-xs font-medium text-[#141311]">Order Activity History</p>
              {loadingActivities ? (
                <p className="text-xs text-[#767067]">Loading history…</p>
              ) : selectedOrderActivities.length === 0 ? (
                <p className="text-xs text-[#767067]">No recorded actions yet.</p>
              ) : (
                <div className="max-h-48 overflow-y-auto border border-[#DDD8CF] divide-y divide-[#DDD8CF]">
                  {selectedOrderActivities.map((act) => (
                    <div key={act.id} className="p-2.5 text-xs flex justify-between items-start bg-[#FFFFFF]">
                      <div>
                        <p className="font-medium text-[#141311]">{act.title}</p>
                        {act.detail && <p className="text-[11px] text-[#5A554E]">{act.detail}</p>}
                      </div>
                      <div className="text-right text-[10px] text-[#767067] font-mono shrink-0 ml-2">
                        <span>{new Date(act.timestampIso).toLocaleString('en-IN')}</span>
                        <p className="text-[#8A6D3B]">{act.performedBy}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== AWB & COURIER ENTRY MODAL ==================== */}
      {awbModalOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#141311]/60 backdrop-blur-xs"
        >
          <form
            onSubmit={(e) => void handleSaveAwb(e)}
            className="bg-[#FFFFFF] border border-[#DDD8CF] max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between border-b border-[#DDD8CF] pb-3">
              <div>
                <h4 className="font-serif text-lg text-[#141311]">Enter AWB &amp; Courier Partner</h4>
                <p className="text-xs text-[#767067] mt-0.5">Order: {awbModalOrder.orderNumber} ({awbModalOrder.customerName})</p>
              </div>
              <button
                type="button"
                onClick={() => setAwbModalOrder(null)}
                className="w-8 h-8 flex items-center justify-center text-[#767067] hover:text-[#141311]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#141311] mb-1">Courier Partner</label>
                <select
                  value={courierInput}
                  onChange={(e) => setCourierInput(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:outline-none"
                >
                  <option value="Delhivery">Delhivery</option>
                  <option value="Shiprocket">Shiprocket</option>
                  <option value="Blue Dart">Blue Dart</option>
                  <option value="DTDC">DTDC</option>
                  <option value="India Post">India Post</option>
                  <option value="Other Courier">Other Courier</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#141311] mb-1">AWB / Consignment Tracking Number</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 143278912345"
                  value={awbInput}
                  onChange={(e) => setAwbInput(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs font-mono text-[#141311] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-[#141311] mb-1">Custom Tracking URL (Optional)</label>
                <input
                  type="url"
                  placeholder="Auto-generated if left blank"
                  value={trackingUrlInput}
                  onChange={(e) => setTrackingUrlInput(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#DDD8CF]">
              <button
                type="button"
                onClick={() => setAwbModalOrder(null)}
                className="px-4 py-2 border border-[#DDD8CF] text-xs font-medium text-[#141311]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420]"
              >
                Save AWB Details
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== DISPATCH OVERRIDE MODAL ==================== */}
      {dispatchOverrideOrder && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#141311]/60 backdrop-blur-xs"
        >
          <div className="bg-[#FFFFFF] border border-[#DDD8CF] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3 text-[#8C2D2D]">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <h4 className="font-serif text-lg text-[#141311]">AWB Number Required</h4>
                <p className="text-xs text-[#5A554E] mt-1 leading-relaxed">
                  Order <strong>{dispatchOverrideOrder.orderNumber}</strong> has not had an AWB number or courier partner entered yet.
                </p>
              </div>
            </div>

            <div className="bg-[#F8F6F1] p-3 border border-[#DDD8CF] text-xs space-y-2">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideConfirmed}
                  onChange={(e) => setOverrideConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-[#141311]">
                  Master Admin Override: Mark order dispatched without courier tracking number (e.g. Local studio delivery).
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDispatchOverrideOrder(null)}
                className="px-4 py-2 border border-[#DDD8CF] text-xs font-medium text-[#141311]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = dispatchOverrideOrder;
                  setDispatchOverrideOrder(null);
                  setAwbModalOrder(target);
                }}
                className="px-4 py-2 bg-[#2D4A3E] text-white text-xs font-medium hover:bg-[#20362D]"
              >
                Enter AWB Now
              </button>
              {overrideConfirmed && (
                <button
                  type="button"
                  onClick={async () => {
                    const target = dispatchOverrideOrder;
                    setDispatchOverrideOrder(null);
                    await updateOrderInDb(
                      target,
                      {
                        status: 'dispatched',
                        dispatchDate: new Date().toLocaleDateString('en-IN'),
                        dispatchedBy: `${user?.email || 'master_admin'} (Override)`,
                        processingStatus: 'dispatched',
                      },
                      {
                        action: 'order_dispatched',
                        title: 'Order Dispatched (Master Admin Override)',
                        detail: 'Dispatched marked without formal courier AWB',
                      }
                    );
                  }}
                  className="px-4 py-2 bg-[#8C2D2D] text-white text-xs font-medium"
                >
                  Force Dispatch
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

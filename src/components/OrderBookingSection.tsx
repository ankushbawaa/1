import { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  Lock,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import { PaymentTrustStrip } from './PaymentTrustStrip';
import { PaymentMethodsBanner } from './PaymentMethodsBanner';
import { getCartItemKey } from '../lib/variants';
import { buildWhatsAppUrl } from '../data/products';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { computeOrderLookupKey, saveLocalGuestOrder } from '../lib/crypto';
import { downloadInvoicePdf, printInvoicePdf } from '../lib/invoicePdf';
import { dispatchOrderNotification } from '../lib/notifications';
import { getPublicSiteOrigin, triggerLifecycleEmail } from '../lib/emailAutomation';
import {
  loadMyProfilePreferences,
  redeemCouponAtomically,
  saveMyProfilePreferences,
  validateCouponOnServer,
  type ServerCouponValidationResponse,
} from '../lib/loyalty';
import {
  BLUEPRINT_LIMITS,
  CartItem,
  CouponRecord,
  DEFAULT_GST_SETTINGS,
  FREE_SHIPPING_THRESHOLD,
  GIFT_PACK_FEE,
  GstSettings,
  INDIAN_STATES,
  InvoiceRecord,
  NotificationSettings,
  OrderPaymentMethod,
  OrderPaymentStatus,
  OrderStatus,
  Product,
  STANDARD_SHIPPING_FEE,
  StoreSettings,
  computeInvoiceBreakdown,
  formatINR,
  getIndianFinancialYear,
} from '../types';
import { CityPinPicker } from './CityPinPicker';

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name: string; email: string; contact: string };
  theme: { color: string };
  handler: (response: RazorpaySuccessResponse) => void;
  modal: { ondismiss: () => void };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, cb: (payload: { error?: { description?: string } }) => void) => void;
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const existing = document.querySelector('script[data-razorpay-checkout="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpayCheckout = 'true';
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface OrderBookingSectionProps {
  user: User | null;
  products: Product[];
  cartItems: CartItem[];
  buyNowItem?: CartItem | null;
  storeSettings: StoreSettings;
  razorpayConfigured: boolean;
  quickBookProductId: string | null;
  quickBookFinish: string | null;
  onSignIn: () => void;
  onClearBag: () => void;
  onUpdateBuyNowQty?: (delta: number) => void;
  onClearBuyNow?: (purchased?: boolean) => void;
  onIncludeBagWithBuyNow?: () => void;
  onSwitchToBag?: () => void;
  onOpenMyOrders: () => void;
  onBackToShop: () => void;
}

interface ConfirmedReceipt {
  orderNumber: string;
  invoice: InvoiceRecord;
  totalAmount: number;
  customerName: string;
  paymentMethod: OrderPaymentMethod;
  paymentStatus: OrderPaymentStatus;
  paymentRef: string;
  razorpayOrderId: string;
  discountAmount: number;
  giftPack: boolean;
  itemsCount: number;
  isGuest: boolean;
}

function generateOrderNumber(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `BC-${num}`;
}

export function OrderBookingSection({
  user,
  products,
  cartItems,
  buyNowItem = null,
  storeSettings,
  razorpayConfigured,
  quickBookProductId,
  quickBookFinish,
  onSignIn,
  onClearBag,
  onUpdateBuyNowQty,
  onClearBuyNow,
  onIncludeBagWithBuyNow,
  onSwitchToBag,
  onOpenMyOrders,
  onBackToShop,
}: OrderBookingSectionProps) {
  const isAdmin =
    Boolean(user) &&
    user?.email === ADMIN_EMAIL &&
    Boolean(user?.emailVerified);

  const [gstSettings, setGstSettings] = useState<GstSettings>(DEFAULT_GST_SETTINGS);
  const [notifSettings, setNotifSettings] = useState<NotificationSettings | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadConfigs = async () => {
      try {
        const [gstSnap, notifSnap] = await Promise.all([
          getDoc(doc(db, 'gstSettings', 'public')),
          getDoc(doc(db, 'notificationSettings', 'default')),
        ]);
        if (cancelled) return;
        if (gstSnap.exists()) {
          setGstSettings({
            ...DEFAULT_GST_SETTINGS,
            ...(gstSnap.data() as Partial<GstSettings>),
          });
        }
        if (notifSnap.exists()) {
          setNotifSettings(notifSnap.data() as NotificationSettings);
        }
      } catch {
        // Fallback cleanly to defaults
      }
    };
    void loadConfigs();
    return () => {
      cancelled = true;
    };
  }, []);

  const [directProductId, setDirectProductId] = useState(products[0]?.id || '');
  const directProduct = useMemo(
    () => products.find((p) => p.id === directProductId) ?? products[0],
    [products, directProductId]
  );
  const [directFinish, setDirectFinish] = useState(
    directProduct?.finishes[0]?.label || 'Antique Gold'
  );
  const [directQty, setDirectQty] = useState(1);

  useEffect(() => {
    if (quickBookProductId) {
      const found = products.find((p) => p.id === quickBookProductId);
      if (found) {
        setDirectProductId(found.id);
        setDirectFinish(quickBookFinish || found.finishes[0]?.label || 'Antique Gold');
      }
    }
  }, [quickBookProductId, quickBookFinish, products]);

  useEffect(() => {
    if (directProduct && !directProduct.finishes.some((f) => f.label === directFinish)) {
      setDirectFinish(directProduct.finishes[0]?.label || 'Antique Gold');
    }
  }, [directProduct, directFinish]);

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [shippingState, setShippingState] = useState('Punjab');

  const [billingSameAsShipping, setBillingSameAsShipping] = useState(true);
  const [billingAddress, setBillingAddress] = useState('');
  const [billingCity, setBillingCity] = useState('');
  const [billingPostalCode, setBillingPostalCode] = useState('');
  const [billingState, setBillingState] = useState('Punjab');

  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>(
    razorpayConfigured ? 'razorpay' : 'cod'
  );
  const [giftPack, setGiftPack] = useState(false);
  const [whatsappOptIn, setWhatsappOptIn] = useState(true);
  // Loyalty DOB & separate explicit promotional consent (unchecked by default)
  const [customerDob, setCustomerDob] = useState('');
  const [whatsappMarketingConsent, setWhatsappMarketingConsent] = useState(false);
  const [emailMarketingConsent, setEmailMarketingConsent] = useState(false);
  const [notes, setNotes] = useState('');

  // Promo coupon state
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<CouponRecord | null>(null);
  const [couponValidation, setCouponValidation] = useState<ServerCouponValidationResponse | null>(
    null
  );
  const [couponMsg, setCouponMsg] = useState('');
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [receipt, setReceipt] = useState<ConfirmedReceipt | null>(null);

  useEffect(() => {
    if (user) {
      if (!customerName && user.displayName) {
        setCustomerName(
          user.displayName
            .replace(/[^a-zA-Z\s]/g, '')
            .replace(/\s{2,}/g, ' ')
            .trim()
        );
      }
      if (!customerEmail && user.email) setCustomerEmail(user.email);
    }
  }, [user, customerName, customerEmail]);

  // Pre-fill saved Date of Birth & promotional consent preferences for signed-in patrons
  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    void loadMyProfilePreferences(user.uid)
      .then((prof) => {
        if (!active || !prof) return;
        if (prof.dateOfBirth) setCustomerDob((prev) => prev || prof.dateOfBirth);
        if (prof.phone) {
          const digits = prof.phone.replace(/\D/g, '').replace(/^91/, '').slice(-10);
          if (digits.length === 10) setCustomerPhone((prev) => prev || digits);
        }
        if (!prof.marketingOptOut) {
          setWhatsappMarketingConsent(Boolean(prof.whatsappMarketingConsent));
          setEmailMarketingConsent(Boolean(prof.emailMarketingConsent));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user?.uid]);

  const activeItems = useMemo(() => {
    if (buyNowItem) {
      const match = products.find((p) => p.id === buyNowItem.productId);
      return [
        {
          productId: buyNowItem.productId,
          productName: buyNowItem.productName,
          finish: buyNowItem.finish,
          unitPrice: buyNowItem.unitPrice,
          quantity: buyNowItem.quantity,
          hsnCode: match?.hsnCode || gstSettings.defaultHsnCode || '',
          gstRate: Number(match?.gstRate ?? gstSettings.defaultGstRate ?? 0),
          ...(buyNowItem.variantId ? { variantId: buyNowItem.variantId } : {}),
          ...(buyNowItem.variantSku ? { variantSku: buyNowItem.variantSku } : {}),
          ...(buyNowItem.variantLabel ? { variantLabel: buyNowItem.variantLabel } : {}),
          ...(buyNowItem.selectedAttributes
            ? { selectedAttributes: buyNowItem.selectedAttributes }
            : {}),
        },
      ];
    }
    if (cartItems.length > 0) {
      return cartItems.slice(0, BLUEPRINT_LIMITS.maxItems).map((item) => {
        const match = products.find((p) => p.id === item.productId);
        return {
          productId: item.productId,
          productName: item.productName,
          finish: item.finish,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          hsnCode: match?.hsnCode || gstSettings.defaultHsnCode || '',
          gstRate: Number(match?.gstRate ?? gstSettings.defaultGstRate ?? 0),
          ...(item.variantId ? { variantId: item.variantId } : {}),
          ...(item.variantSku ? { variantSku: item.variantSku } : {}),
          ...(item.variantLabel ? { variantLabel: item.variantLabel } : {}),
          ...(item.selectedAttributes ? { selectedAttributes: item.selectedAttributes } : {}),
        };
      });
    }
    if (!directProduct) return [];
    return [
      {
        productId: directProduct.id,
        productName: directProduct.name,
        finish: directFinish,
        unitPrice: directProduct.price,
        quantity: directQty,
        hsnCode: directProduct.hsnCode || gstSettings.defaultHsnCode || '',
        gstRate: Number(directProduct.gstRate ?? gstSettings.defaultGstRate ?? 0),
      },
    ];
  }, [buyNowItem, cartItems, directProduct, directFinish, directQty, products, gstSettings]);

  const subtotal = useMemo(
    () => activeItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [activeItems]
  );

  const discountAmount = useMemo(() => {
    if (!appliedCoupon || !appliedCoupon.active || subtotal < appliedCoupon.minSubtotal) {
      return 0;
    }
    if (couponValidation && couponValidation.valid && couponValidation.code === appliedCoupon.code) {
      return Math.min(subtotal, Math.max(0, Math.round(couponValidation.discountAmount)));
    }
    // Single-product birthday rule safeguard even during local recalculation
    if (appliedCoupon.singleProductOnly || appliedCoupon.campaignType === 'birthday_20') {
      const highestUnit = activeItems.reduce(
        (max, item) => (item.unitPrice > max ? item.unitPrice : max),
        0
      );
      if (highestUnit <= 0) return 0;
      return appliedCoupon.type === 'percent'
        ? Math.min(highestUnit, Math.round((highestUnit * appliedCoupon.value) / 100))
        : Math.min(highestUnit, Math.round(appliedCoupon.value));
    }
    if (appliedCoupon.type === 'percent') {
      return Math.min(subtotal, Math.round((subtotal * appliedCoupon.value) / 100));
    }
    return Math.min(subtotal, Math.round(appliedCoupon.value));
  }, [appliedCoupon, couponValidation, subtotal, activeItems]);

  const shippingFee = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  const giftPackFee = giftPack ? GIFT_PACK_FEE : 0;
  const totalAmount = Math.max(0, subtotal + shippingFee + giftPackFee - discountAmount);

  const effectiveBillingState = billingSameAsShipping ? shippingState : billingState;
  const liveTaxBreakdown = useMemo(
    () =>
      computeInvoiceBreakdown({
        items: activeItems,
        subtotal,
        discountAmount,
        shippingFee,
        giftPackFee,
        gstSettings,
        billingState: effectiveBillingState,
      }),
    [
      activeItems,
      subtotal,
      discountAmount,
      shippingFee,
      giftPackFee,
      gstSettings,
      effectiveBillingState,
    ]
  );

  const handleApplyCoupon = async () => {
    setCouponMsg('');
    const code = couponInput.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!code || code.length < 3) {
      setCouponMsg('Enter a valid promo code.');
      return;
    }
    if (activeItems.length === 0) {
      setCouponMsg('Please select at least one jhumka pair first.');
      return;
    }
    setCheckingCoupon(true);
    try {
      const snap = await getDoc(doc(db, 'coupons', code));
      if (!snap.exists()) {
        setAppliedCoupon(null);
        setCouponValidation(null);
        setCouponMsg('Promo code not found or expired.');
        return;
      }
      const coupon = { code: snap.id, ...(snap.data() as Omit<CouponRecord, 'code'>) };

      // Authoritative backend validation (expiry, one-time use, customer identity binding, birthday single-product rule)
      const check = await validateCouponOnServer({
        coupon,
        items: activeItems,
        subtotal,
        customerUid: user?.uid || 'guest',
        customerEmail: customerEmail.trim() || user?.email || '',
        customerPhone: customerPhone.trim(),
        alreadyAppliedCode: appliedCoupon?.code || '',
      });

      if (!check.valid) {
        setAppliedCoupon(null);
        setCouponValidation(null);
        setCouponMsg(check.reason || 'This promo code cannot be applied.');
        return;
      }

      setAppliedCoupon(coupon);
      setCouponValidation(check);
      setCouponMsg(check.reason || `Applied ${coupon.code}: ${coupon.description || 'Discount applied.'}`);
    } catch {
      setCouponMsg('Could not verify promo code right now.');
    } finally {
      setCheckingCoupon(false);
    }
  };

  const guestWhatsAppUrl = useMemo(() => {
    const itemLines = activeItems
      .map(
        (i) =>
          `• ${i.quantity} × ${i.productName} (${i.finish}) — ${formatINR(i.unitPrice * i.quantity)}`
      )
      .join('\n');
    const summaryLines = [
      `Hello Bawa & Co., I would like to book an order:`,
      '',
      itemLines,
      '',
      `Subtotal: ${formatINR(subtotal)}`,
      `Delivery: ${shippingFee === 0 ? 'Free' : formatINR(shippingFee)}`,
      giftPack ? `Gift Pack: ${formatINR(giftPackFee)}` : '',
      discountAmount > 0 && appliedCoupon
        ? `Promo (${appliedCoupon.code}): -${formatINR(discountAmount)}`
        : '',
      `Total Payable: ${formatINR(totalAmount)}`,
      `Payment Preference: ${paymentMethod === 'cod' ? 'Cash on Delivery' : 'Razorpay / Online'}`,
      customerName ? `Name: ${customerName}` : '',
      customerPhone ? `Phone: +91 ${customerPhone}` : '',
      deliveryAddress ? `Address: ${deliveryAddress}, ${city} (${shippingState}) - ${postalCode}` : '',
      notes ? `Note: ${notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    return buildWhatsAppUrl(storeSettings.contactPhone, summaryLines);
  }, [
    activeItems,
    subtotal,
    shippingFee,
    giftPack,
    giftPackFee,
    discountAmount,
    appliedCoupon,
    totalAmount,
    paymentMethod,
    customerName,
    customerPhone,
    deliveryAddress,
    city,
    shippingState,
    postalCode,
    notes,
    storeSettings.contactPhone,
  ]);

  const allocateSequentialInvoiceNumber = async (): Promise<{
    seq: number;
    fy: string;
    invoiceNumber: string;
  }> => {
    const fy = getIndianFinancialYear();
    const counterRef = doc(db, 'counters', `invoices_${fy}`);
    const prefix = (gstSettings.invoicePrefix || 'BC').replace(/[^A-Z0-9-]/gi, '').toUpperCase() || 'BC';
    const nextSeq = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      const current = snap.exists() ? Number((snap.data() as { seq?: number }).seq || 0) : 0;
      const allocated = current + 1;
      tx.set(counterRef, { seq: allocated, updatedAt: serverTimestamp() });
      return allocated;
    });
    const invoiceNumber = `${prefix}/${fy}/${String(nextSeq).padStart(4, '0')}`;
    return { seq: nextSeq, fy, invoiceNumber };
  };

  const persistOrder = async (payload: {
    orderNumber: string;
    cleanName: string;
    cleanEmail: string;
    phone10: string;
    cleanPhone: string;
    cleanAddress: string;
    cleanCity: string;
    cleanPostal: string;
    cleanShippingState: string;
    cleanBillAddress: string;
    cleanBillCity: string;
    cleanBillPostal: string;
    cleanBillState: string;
    cleanNotes: string;
    method: OrderPaymentMethod;
    paymentStatus: OrderPaymentStatus;
    orderStatus: OrderStatus;
    paymentRef: string;
    razorpayOrderId: string;
  }) => {
    const isGuest = !user;
    const customerUid = user ? user.uid : 'guest';
    const totalItems = Math.max(
      1,
      Math.min(100, activeItems.reduce((sum, i) => sum + i.quantity, 0))
    );
    const nowIso = new Date().toISOString();
    const lookupKey = await computeOrderLookupKey(payload.orderNumber, payload.phone10);

    // 1. Allocate unique sequential invoice number atomically
    let seq = 1;
    let fy = getIndianFinancialYear();
    let invoiceNumber = `${(gstSettings.invoicePrefix || 'BC').toUpperCase()}/${fy}/${payload.orderNumber.slice(-4)}`;
    try {
      const allocated = await allocateSequentialInvoiceNumber();
      seq = allocated.seq;
      fy = allocated.fy;
      invoiceNumber = allocated.invoiceNumber;
    } catch {
      // Fallback preserves unique order-linked invoice number
    }

    const invoiceType: InvoiceRecord['invoiceType'] =
      gstSettings.gstRegistered && gstSettings.gstin.trim()
        ? 'tax_invoice'
        : 'bill_of_supply';

    const orderDocRef = await addDoc(collection(db, 'orders'), {
      orderNumber: payload.orderNumber,
      customerUid,
      isGuest,
      customerName: payload.cleanName,
      customerEmail: payload.cleanEmail,
      customerPhone: payload.cleanPhone,
      deliveryAddress: payload.cleanAddress,
      city: payload.cleanCity,
      postalCode: payload.cleanPostal,
      shippingState: payload.cleanShippingState,
      billingSameAsShipping,
      billingAddress: payload.cleanBillAddress,
      billingCity: payload.cleanBillCity,
      billingPostalCode: payload.cleanBillPostal,
      billingState: payload.cleanBillState,
      paymentMethod: payload.method,
      paymentStatus: payload.paymentStatus,
      paymentRef: payload.paymentRef,
      razorpayOrderId: payload.razorpayOrderId,
      refundId: '',
      refundStatus: 'none',
      status: payload.orderStatus,
      items: activeItems,
      subtotal,
      shippingFee,
      giftPack,
      giftPackFee,
      discountCode: discountAmount > 0 && appliedCoupon ? appliedCoupon.code : '',
      discountAmount,
      totalAmount,
      notes: payload.cleanNotes,
      whatsappOptIn,
      whatsappMarketingConsent,
      emailMarketingConsent,
      customerDob: /^\d{4}-\d{2}-\d{2}$/.test(customerDob) ? customerDob : '',
      dobConsentAcknowledged: /^\d{4}-\d{2}-\d{2}$/.test(customerDob),
      invoiceNumber,
      invoiceId: '',
      cancelReason: '',
      returnStatus: 'none',
      returnReason: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Atomically mark one-time loyalty coupon redeemed strictly after order/payment confirmation
    if (discountAmount > 0 && appliedCoupon) {
      try {
        await redeemCouponAtomically({
          code: appliedCoupon.code,
          orderNumber: payload.orderNumber,
          paymentRef: payload.paymentRef || payload.method,
          customerUid,
          customerEmail: payload.cleanEmail,
          customerPhone: payload.cleanPhone,
        });
      } catch {
        // Non-blocking after verified payment; admin audit log still shows order discountCode
      }
    }

    // Persist DOB & explicit marketing consent preferences to registeredUsers profile
    if (user?.uid) {
      void saveMyProfilePreferences({
        uid: user.uid,
        email: payload.cleanEmail || user.email || '',
        fullName: payload.cleanName,
        phone: payload.cleanPhone,
        dateOfBirth: /^\d{4}-\d{2}-\d{2}$/.test(customerDob) ? customerDob : undefined,
        dobConsentAcknowledged: /^\d{4}-\d{2}-\d{2}$/.test(customerDob) ? true : undefined,
        whatsappMarketingConsent,
        emailMarketingConsent,
        marketingOptOut: !whatsappMarketingConsent && !emailMarketingConsent ? undefined : false,
        lastOrderAtIso: nowIso,
      }).catch(() => undefined);
    }

    // 2. Create immutable GST Tax Invoice / Bill of Supply record
    const invoiceId = `inv_${payload.orderNumber.toLowerCase().replace(/[^a-z0-9]/g, '')}_${seq}`;
    const invoiceData: Omit<InvoiceRecord, 'id' | 'createdAt'> = {
      invoiceNumber,
      invoiceSequence: seq,
      financialYear: fy,
      invoiceType,
      isGstRegistered: Boolean(gstSettings.gstRegistered && gstSettings.gstin.trim()),
      orderId: orderDocRef.id,
      orderNumber: payload.orderNumber,
      orderLookupKey: lookupKey,
      customerUid,
      isGuest,
      issuedAtIso: nowIso,
      sellerName: gstSettings.businessName || storeSettings.merchantName || 'Bawa & Co.',
      sellerGstin: gstSettings.gstRegistered ? gstSettings.gstin.trim() : '',
      sellerAddress: gstSettings.businessAddress || '',
      sellerCity: gstSettings.businessCity || '',
      sellerState: gstSettings.businessState || '',
      sellerPostalCode: gstSettings.businessPostalCode || '',
      sellerPhone: gstSettings.businessPhone || storeSettings.contactPhone || '',
      sellerEmail: gstSettings.businessEmail || '',
      customerName: payload.cleanName,
      customerEmail: payload.cleanEmail,
      customerPhone: payload.cleanPhone,
      billingAddress: payload.cleanBillAddress,
      billingCity: payload.cleanBillCity,
      billingState: payload.cleanBillState,
      billingPostalCode: payload.cleanBillPostal,
      shippingAddress: payload.cleanAddress,
      shippingCity: payload.cleanCity,
      shippingState: payload.cleanShippingState,
      shippingPostalCode: payload.cleanPostal,
      interState: liveTaxBreakdown.interState,
      items: liveTaxBreakdown.lines,
      subtotal,
      discountCode: discountAmount > 0 && appliedCoupon ? appliedCoupon.code : '',
      discountAmount,
      shippingFee,
      giftPackFee,
      totalTaxableValue: liveTaxBreakdown.totalTaxableValue,
      totalCgst: liveTaxBreakdown.totalCgst,
      totalSgst: liveTaxBreakdown.totalSgst,
      totalIgst: liveTaxBreakdown.totalIgst,
      totalGst: liveTaxBreakdown.totalGst,
      grandTotal: liveTaxBreakdown.grandTotal,
      paymentMethod: payload.method,
      paymentStatus: payload.paymentStatus,
      paymentRef: payload.paymentRef,
    };

    try {
      await setDoc(doc(db, 'invoices', invoiceId), {
        ...invoiceData,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal fallback; downloadable invoice object still provided in receipt
    }

    // 3. Write PII-free public tracking mirror (Order ID only)
    try {
      await setDoc(doc(db, 'publicTracking', payload.orderNumber), {
        orderNumber: payload.orderNumber,
        status: payload.orderStatus,
        city: payload.cleanCity,
        paymentMethod: payload.method,
        itemsCount: totalItems,
        awbNumber: '',
        courierName: '',
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal
    }

    // 4. Write compound-key lookup record (Order ID + SHA-256 phone10) for Guest Invoice, Cancel, Return & Verified Reviews
    try {
      await setDoc(doc(db, 'orderLookups', lookupKey), {
        orderId: orderDocRef.id,
        orderNumber: payload.orderNumber,
        status: payload.orderStatus,
        paymentMethod: payload.method,
        paymentStatus: payload.paymentStatus,
        customerName: payload.cleanName,
        city: payload.cleanCity,
        shippingState: payload.cleanShippingState,
        postalCode: payload.cleanPostal,
        items: activeItems,
        subtotal,
        discountCode: discountAmount > 0 && appliedCoupon ? appliedCoupon.code : '',
        discountAmount,
        shippingFee,
        giftPackFee,
        totalAmount,
        awbNumber: '',
        courierName: '',
        invoiceNumber,
        invoiceId,
        returnStatus: 'none',
        returnReason: '',
        cancelReason: '',
        isGuest,
        deliveredAtIso: '',
        createdAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal
    }

    // 5. Save device-local guest order reference
    saveLocalGuestOrder({
      orderId: orderDocRef.id,
      orderNumber: payload.orderNumber,
      phone10: payload.phone10,
      lookupKey,
      invoiceNumber,
      invoiceId,
      createdAtIso: nowIso,
    });

    // 6. Dispatch real automated notifications (Email + opted-in WhatsApp)
    const itemsSummary = activeItems
      .map((i) => `${i.quantity} × ${i.productName}`)
      .join(', ');
    void dispatchOrderNotification({
      event: payload.paymentStatus === 'paid' ? 'payment_received' : 'order_placed',
      orderNumber: payload.orderNumber,
      customerName: payload.cleanName,
      customerEmail: payload.cleanEmail,
      customerPhone: payload.cleanPhone,
      whatsappOptIn,
      totalAmount,
      statusLabel:
        payload.paymentStatus === 'paid'
          ? 'Payment Verified & Confirmed'
          : 'Order Placed — Pending Confirmation',
      itemsSummary,
      settings: notifSettings,
    });

    // Automated Branded Customer Email Communication (never falsely claims paid)
    if (payload.cleanEmail) {
      const origin = getPublicSiteOrigin();
      const baseVars = {
        customerName: payload.cleanName,
        customerEmail: payload.cleanEmail,
        orderNumber: payload.orderNumber,
        orderTotal: totalAmount,
        itemsSummary,
        paymentMethod:
          paymentMethod === 'cod'
            ? 'Cash on Delivery (COD)'
            : 'Razorpay Online Payment',
        paymentStatus:
          payload.paymentStatus === 'paid'
            ? 'Paid (Verified)'
            : paymentMethod === 'cod'
              ? 'Pending (Pay on Delivery)'
              : 'Pending Confirmation',
        paymentRef: payload.paymentRef || '',
        invoiceNumber,
        deliveryAddress: [payload.cleanAddress, payload.cleanCity, payload.cleanPostal]
          .filter(Boolean)
          .join(', '),
        trackingUrl: `${origin}/#track?order=${encodeURIComponent(payload.orderNumber)}`,
        siteUrl: origin,
      };
      void triggerLifecycleEmail({
        event: 'order_confirmation',
        orderNumber: payload.orderNumber,
        recipientEmail: payload.cleanEmail,
        customerName: payload.cleanName,
        vars: baseVars,
        performedBy: 'checkout_order_created',
      });
      if (payload.paymentStatus === 'paid' && payload.paymentRef) {
        void triggerLifecycleEmail({
          event: 'payment_confirmation',
          orderNumber: payload.orderNumber,
          recipientEmail: payload.cleanEmail,
          customerName: payload.cleanName,
          vars: baseVars,
          performedBy: 'razorpay_payment_verified',
        });
      }
    }

    // Notify admin Google Space if configured on server
    void fetch('/api/space/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'new_order',
        orderNumber: payload.orderNumber,
        customerName: payload.cleanName,
        totalAmount,
        itemsSummary,
      }),
    }).catch(() => undefined);

    setReceipt({
      orderNumber: payload.orderNumber,
      invoice: { id: invoiceId, ...invoiceData },
      totalAmount,
      customerName: payload.cleanName,
      paymentMethod: payload.method,
      paymentStatus: payload.paymentStatus,
      paymentRef: payload.paymentRef,
      razorpayOrderId: payload.razorpayOrderId,
      discountAmount,
      giftPack,
      itemsCount: totalItems,
      isGuest,
    });

    if (buyNowItem) {
      onClearBuyNow?.(true);
    } else if (cartItems.length > 0) {
      onClearBag();
    }
    setGiftPack(false);
    setAppliedCoupon(null);
    setCouponValidation(null);
    setCouponInput('');
    setCouponMsg('');
    setNotes('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (activeItems.length === 0) {
      setFormError('Please choose at least one jhumka pair.');
      return;
    }

    const cleanName = customerName.trim();
    const cleanEmail = customerEmail.trim();
    const cleanAddress = deliveryAddress.trim();
    const cleanCity = city.trim();
    const cleanPostal = postalCode.trim();
    const cleanNotes = notes.trim();
    const cleanBillAddress = billingSameAsShipping ? cleanAddress : billingAddress.trim();
    const cleanBillCity = billingSameAsShipping ? cleanCity : billingCity.trim();
    const cleanBillPostal = billingSameAsShipping ? cleanPostal : billingPostalCode.trim();
    const cleanBillState = billingSameAsShipping ? shippingState : billingState;

    if (
      cleanName.length < BLUEPRINT_LIMITS.customerName.min ||
      cleanName.length > BLUEPRINT_LIMITS.customerName.max ||
      !/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(cleanName)
    ) {
      setFormError('Full name must contain letters only (no numbers or symbols).');
      return;
    }
    if (!/^[0-9]{10}$/.test(customerPhone)) {
      setFormError('Mobile number must contain digits only (exactly 10 digits).');
      return;
    }
    if (
      cleanEmail !== '' &&
      (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail) ||
        cleanEmail.length > BLUEPRINT_LIMITS.customerEmailMax)
    ) {
      setFormError('Please enter a valid email address or leave it blank.');
      return;
    }
    const cleanPhone = `+91 ${customerPhone}`;
    if (
      cleanAddress.length < BLUEPRINT_LIMITS.deliveryAddress.min ||
      cleanAddress.length > BLUEPRINT_LIMITS.deliveryAddress.max
    ) {
      setFormError('Please provide a complete delivery address (at least 8 characters).');
      return;
    }
    if (
      cleanCity.length < BLUEPRINT_LIMITS.city.min ||
      cleanCity.length > BLUEPRINT_LIMITS.city.max ||
      !/^[A-Za-z\s-]+$/.test(cleanCity)
    ) {
      setFormError('Please select or enter a valid Indian city name (letters only).');
      return;
    }
    if (!/^[1-9][0-9]{5}$/.test(cleanPostal)) {
      setFormError('Please enter a valid 6-digit Indian PIN code.');
      return;
    }
    if (!billingSameAsShipping) {
      if (cleanBillAddress.length < 8 || !cleanBillCity || !/^[1-9][0-9]{5}$/.test(cleanBillPostal)) {
        setFormError('Please complete the billing address or select "Same as delivery address".');
        return;
      }
    }
    if (cleanNotes.length > BLUEPRINT_LIMITS.notesMax) {
      setFormError('Order note must be 400 characters or fewer.');
      return;
    }

    const orderNumber = generateOrderNumber();

    if (paymentMethod === 'cod') {
      setSubmitting(true);
      try {
        await persistOrder({
          orderNumber,
          cleanName,
          cleanEmail,
          phone10: customerPhone,
          cleanPhone,
          cleanAddress,
          cleanCity,
          cleanPostal,
          cleanShippingState: shippingState,
          cleanBillAddress,
          cleanBillCity,
          cleanBillPostal,
          cleanBillState,
          cleanNotes,
          method: 'cod',
          paymentStatus: 'pending',
          orderStatus: 'pending',
          paymentRef: '',
          razorpayOrderId: '',
        });
      } catch (err) {
        setFormError('We could not save your order right now. Please try again.');
        handleFirestoreError(err, OperationType.CREATE, 'orders');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!razorpayConfigured) {
      setFormError(
        'Online Razorpay checkout is opening shortly. Please choose Cash on Delivery or Express WhatsApp Order right now.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !window.Razorpay) {
        setFormError('Unable to load Razorpay Checkout. Please check your connection.');
        setSubmitting(false);
        return;
      }

      const createRes = await fetch('/api/payments/razorpay/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountInr: totalAmount,
          receipt: orderNumber,
          subtotalInr: subtotal,
          shippingFeeInr: shippingFee,
          giftPack,
          giftPackFeeInr: giftPackFee,
          customerUid: user?.uid || 'guest',
          customerEmail: cleanEmail,
          customerPhone: cleanPhone,
          // Always send line items so the server validates variant IDs, prices & stock authoritatively
          items: activeItems.map((it) => ({
            productId: it.productId,
            productName: it.productName,
            finish: it.finish,
            unitPrice: it.unitPrice,
            quantity: it.quantity,
            ...(it.variantId ? { variantId: it.variantId } : {}),
            ...(it.variantSku ? { variantSku: it.variantSku } : {}),
          })),
          ...(appliedCoupon && discountAmount > 0
            ? {
                coupon: {
                  code: appliedCoupon.code,
                  type: appliedCoupon.type,
                  value: appliedCoupon.value,
                  minSubtotal: appliedCoupon.minSubtotal,
                  active: appliedCoupon.active,
                  status: appliedCoupon.status,
                  campaignType: appliedCoupon.campaignType,
                  customerId: appliedCoupon.customerId,
                  customerEmail: appliedCoupon.customerEmail,
                  customerPhone: appliedCoupon.customerPhone,
                  oneTimeUse: appliedCoupon.oneTimeUse,
                  singleProductOnly: appliedCoupon.singleProductOnly,
                  maxProducts: appliedCoupon.maxProducts,
                  stackable: appliedCoupon.stackable,
                  expiresAtIso: appliedCoupon.expiresAtIso,
                  redeemedAtIso: appliedCoupon.redeemedAtIso,
                  redeemedOrderNumber: appliedCoupon.redeemedOrderNumber,
                },
              }
            : {}),
        }),
      });
      const createData = (await createRes.json()) as {
        orderId?: string;
        amount?: number;
        currency?: string;
        keyId?: string;
        error?: string;
      };

      if (!createRes.ok || !createData.orderId || !createData.keyId || !createData.amount) {
        setFormError(createData.error || 'Could not start Razorpay payment.');
        setSubmitting(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: createData.keyId,
        amount: createData.amount,
        currency: createData.currency || 'INR',
        name: storeSettings.merchantName,
        description: `Order ${orderNumber}`,
        order_id: createData.orderId,
        prefill: { name: cleanName, email: cleanEmail, contact: cleanPhone },
        theme: { color: '#141311' },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            setFormError('Payment window was closed before completing payment.');
          },
        },
        handler: (response) => {
          void (async () => {
            try {
              const verifyRes = await fetch('/api/payments/razorpay/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(response),
              });
              const verifyData = (await verifyRes.json()) as {
                verified?: boolean;
                paymentId?: string;
                orderId?: string;
                error?: string;
              };

              if (!verifyRes.ok || !verifyData.verified || !verifyData.paymentId) {
                void dispatchOrderNotification({
                  event: 'payment_failed',
                  orderNumber,
                  customerName: cleanName,
                  customerEmail: cleanEmail,
                  customerPhone: cleanPhone,
                  whatsappOptIn,
                  totalAmount,
                  statusLabel: 'Payment Verification Failed',
                  settings: notifSettings,
                });
                setFormError(verifyData.error || 'Payment verification failed.');
                setSubmitting(false);
                return;
              }

              await persistOrder({
                orderNumber,
                cleanName,
                cleanEmail,
                phone10: customerPhone,
                cleanPhone,
                cleanAddress,
                cleanCity,
                cleanPostal,
                cleanShippingState: shippingState,
                cleanBillAddress,
                cleanBillCity,
                cleanBillPostal,
                cleanBillState,
                cleanNotes,
                method: 'razorpay',
                paymentStatus: 'paid',
                orderStatus: 'payment_verified',
                paymentRef: verifyData.paymentId,
                razorpayOrderId: verifyData.orderId || response.razorpay_order_id,
              });
            } catch (err) {
              setFormError(
                'Payment succeeded, please contact the store with your Razorpay Payment ID.'
              );
              handleFirestoreError(err, OperationType.CREATE, 'orders');
            } finally {
              setSubmitting(false);
            }
          })();
        },
      });

      rzp.on('payment.failed', (failure) => {
        void dispatchOrderNotification({
          event: 'payment_failed',
          orderNumber,
          customerName: cleanName,
          customerEmail: cleanEmail,
          customerPhone: cleanPhone,
          whatsappOptIn,
          totalAmount,
          statusLabel: 'Payment Failed',
          settings: notifSettings,
        });
        setFormError(
          failure?.error?.description || 'Payment failed inside Razorpay. Please try again.'
        );
        setSubmitting(false);
      });

      rzp.open();
    } catch (err) {
      console.error('Razorpay checkout error:', err);
      setFormError('Unable to reach payment gateway. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <section
      id="book-order"
      className="min-h-[calc(100vh-4rem)] py-14 lg:py-20 px-6 lg:px-10 bg-[#F8F6F1]"
    >
      <div className="max-w-7xl mx-auto">
        <button
          type="button"
          onClick={onBackToShop}
          className="inline-flex items-center gap-2 text-xs tracking-[0.06em] uppercase font-medium text-[#5A554E] hover:text-[#141311] transition-colors mb-8"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Collection
        </button>

        <div className="max-w-2xl pb-10 mb-10 border-b border-[#DDD8CF]">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-3">
            Guest &amp; Member Checkout
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl lg:text-[52px] text-[#141311] leading-[1.08] mb-3">
            Reserve your jhumkas
          </h1>
          <p className="text-sm sm:text-base text-[#5A554E] leading-relaxed">
            Checkout directly as a guest — no account required — with Razorpay or Cash on Delivery and receive an instant downloadable invoice.
          </p>
        </div>

        {receipt ? (
          <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-8 sm:p-10 max-w-2xl space-y-6">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-[#2B5D3A] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-serif text-3xl text-[#141311]">
                  Order {receipt.orderNumber} Confirmed
                </h3>
                <p className="text-sm text-[#5A554E] mt-1 leading-relaxed">
                  Thank you, {receipt.customerName}. Your order for {receipt.itemsCount}{' '}
                  {receipt.itemsCount === 1 ? 'pair' : 'pairs'} totaling{' '}
                  <span className="font-medium text-[#141311] tabular-nums">
                    {formatINR(receipt.totalAmount)}
                  </span>{' '}
                  is saved. Track anytime using{' '}
                  <span className="font-mono text-[#141311]">{receipt.orderNumber}</span> and your
                  mobile number.
                </p>
              </div>
            </div>

            <div className="border-t border-b border-[#DDD8CF] py-4 text-xs text-[#5A554E] space-y-2">
              <div className="flex justify-between">
                <span>Invoice Number</span>
                <span className="font-mono text-[#141311] font-medium">
                  {receipt.invoice.invoiceNumber}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Document Type</span>
                <span className="text-[#141311]">
                  {receipt.invoice.invoiceType === 'tax_invoice'
                    ? 'GST Tax Invoice'
                    : 'Bill of Supply'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Payment Method</span>
                <span className="text-[#141311] font-medium">
                  {receipt.paymentMethod === 'razorpay'
                    ? `Razorpay (${receipt.paymentStatus === 'paid' ? 'Paid & Verified' : 'Pending'})`
                    : 'Cash on Delivery (Due on Delivery)'}
                </span>
              </div>
              {receipt.discountAmount > 0 && (
                <div className="flex justify-between text-[#2B5D3A]">
                  <span>Promo Savings</span>
                  <span className="tabular-nums">-{formatINR(receipt.discountAmount)}</span>
                </div>
              )}
              {receipt.paymentRef && (
                <div className="flex justify-between">
                  <span>Razorpay Payment ID</span>
                  <span className="text-[#141311] font-mono">{receipt.paymentRef}</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void downloadInvoicePdf(receipt.invoice)}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.06em] uppercase font-medium hover:bg-[#262420] transition-colors"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download Invoice PDF
              </button>
              <button
                type="button"
                onClick={() => void printInvoicePdf(receipt.invoice)}
                className="inline-flex items-center gap-2 px-5 py-2.5 border border-[#141311] text-xs uppercase tracking-[0.06em] text-[#141311] hover:bg-[#EFEDE7] transition-colors"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                Print Invoice
              </button>
              <button
                type="button"
                onClick={onOpenMyOrders}
                className="px-5 py-2.5 border border-[#DDD8CF] text-xs uppercase tracking-[0.06em] text-[#141311] hover:bg-[#EFEDE7] transition-colors"
              >
                Track &amp; Manage Order
              </button>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="px-5 py-2.5 border border-[#DDD8CF] text-xs uppercase tracking-[0.06em] text-[#5A554E] hover:text-[#141311]"
              >
                Book Another
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handleSubmit}
              className="lg:col-span-7 bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 space-y-6"
            >
              {!user && (
                <div className="pb-5 border-b border-[#DDD8CF] flex flex-wrap items-center justify-between gap-3 bg-[#F8F6F1] p-4 border">
                  <div>
                    <p className="text-xs font-medium text-[#141311]">
                      Checking out as a Guest
                    </p>
                    <p className="text-[11px] text-[#5A554E] mt-0.5">
                      No account needed. Optionally sign in with Google to sync order history across devices.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="px-3.5 py-2 border border-[#141311] bg-[#FFFFFF] text-[11px] uppercase tracking-[0.06em] font-medium text-[#141311] hover:bg-[#EFEDE7] whitespace-nowrap"
                  >
                    Sign in (Optional)
                  </button>
                </div>
              )}

              {cartItems.length === 0 && !buyNowItem ? (
                <div className="pb-6 border-b border-[#DDD8CF] space-y-4">
                  <h3 className="font-serif text-2xl text-[#141311]">Choose your pair</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div className="sm:col-span-6">
                      <label className="block text-xs font-medium text-[#141311] mb-1.5">
                        Jhumka Design
                      </label>
                      <select
                        value={directProduct?.id || ''}
                        onChange={(e) => setDirectProductId(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatINR(p.price)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-[#141311] mb-1.5">
                        Finish
                      </label>
                      <select
                        value={directFinish}
                        onChange={(e) => setDirectFinish(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                      >
                        {(directProduct?.finishes || []).map((f) => (
                          <option key={f.label} value={f.label}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-[#141311] mb-1.5">
                        Qty
                      </label>
                      <div className="flex items-center justify-between border border-[#DDD8CF] bg-[#F8F6F1] h-[42px]">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => setDirectQty((q) => Math.max(1, q - 1))}
                          className="w-7 h-full flex items-center justify-center hover:bg-[#EFEDE7]"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-medium tabular-nums">{directQty}</span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={() => setDirectQty((q) => Math.min(10, q + 1))}
                          className="w-7 h-full flex items-center justify-center hover:bg-[#EFEDE7]"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="pb-5 border-b border-[#DDD8CF] flex items-center justify-between gap-4">
                  <h3 className="font-serif text-2xl text-[#141311]">Delivery details</h3>
                  <span className="text-xs text-[#5A554E] tabular-nums">
                    Booking {activeItems.reduce((sum, i) => sum + i.quantity, 0)} item(s) from bag
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="booking-fullname" className="block text-xs font-medium text-[#141311] mb-1.5">
                    Full Name (letters only)
                  </label>
                  <input
                    id="booking-fullname"
                    type="text"
                    required
                    minLength={BLUEPRINT_LIMITS.customerName.min}
                    maxLength={BLUEPRINT_LIMITS.customerName.max}
                    pattern="[A-Za-z ]+"
                    title="Full name must contain letters only (no numbers or symbols)"
                    value={customerName}
                    onChange={(e) =>
                      setCustomerName(
                        e.target.value.replace(/[^a-zA-Z\s]/g, '').replace(/\s{2,}/g, ' ')
                      )
                    }
                    placeholder="Ananya Sharma"
                    className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="booking-phone" className="block text-xs font-medium text-[#141311] mb-1.5">
                    Mobile Number (digits only)
                  </label>
                  <div className="flex items-stretch bg-[#F8F6F1] border border-[#DDD8CF] focus-within:border-[#8A6D3B]">
                    <span
                      aria-hidden="true"
                      className="inline-flex items-center px-3 bg-[#EFEDE7] border-r border-[#DDD8CF] text-sm font-medium text-[#141311] select-none shrink-0 tabular-nums"
                    >
                      +91
                    </span>
                    <input
                      id="booking-phone"
                      type="tel"
                      inputMode="numeric"
                      required
                      minLength={10}
                      maxLength={10}
                      pattern="[0-9]{10}"
                      title="Enter exactly 10 digits (numbers only)"
                      value={customerPhone}
                      onKeyDown={(e) => {
                        if (
                          e.key.length === 1 &&
                          !/[0-9]/.test(e.key) &&
                          !e.ctrlKey &&
                          !e.metaKey
                        ) {
                          e.preventDefault();
                        }
                      }}
                      onChange={(e) => {
                        let digits = e.target.value.replace(/\D/g, '');
                        if (digits.length > 10 && digits.startsWith('91')) {
                          digits = digits.slice(2);
                        }
                        setCustomerPhone(digits.slice(0, 10));
                      }}
                      placeholder="9876543210"
                      className="w-full px-3.5 py-2.5 bg-transparent text-sm text-[#141311] tabular-nums focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1.5">
                  Email Address <span className="text-[#767067] font-normal">(optional — for invoice &amp; status emails)</span>
                </label>
                <input
                  type="email"
                  maxLength={BLUEPRINT_LIMITS.customerEmailMax}
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="ananya@example.com"
                  className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="checkout-dob"
                  className="block text-xs font-medium text-[#141311] mb-1.5"
                >
                  Date of Birth{' '}
                  <span className="text-[#767067] font-normal">(optional — for birthday rewards)</span>
                </label>
                <input
                  id="checkout-dob"
                  type="date"
                  max={new Date().toISOString().slice(0, 10)}
                  value={customerDob}
                  onChange={(e) => setCustomerDob(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
                <p className="text-[11px] text-[#5A554E] mt-1 leading-relaxed">
                  Why we ask: To celebrate your special day with an exclusive 20% birthday gift on any one piece from our collection. Kept private and never shared.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1.5">
                  Delivery Street Address &amp; Landmark
                </label>
                <input
                  type="text"
                  required
                  minLength={BLUEPRINT_LIMITS.deliveryAddress.min}
                  maxLength={BLUEPRINT_LIMITS.deliveryAddress.max}
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="House / Flat No., Street Name, Landmark"
                  className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>

              <CityPinPicker
                city={city}
                postalCode={postalCode}
                onCityChange={setCity}
                onPostalCodeChange={setPostalCode}
              />

              <div>
                <label htmlFor="shipping-state" className="block text-xs font-medium text-[#141311] mb-1.5">
                  Delivery State (for GST Place of Supply)
                </label>
                <select
                  id="shipping-state"
                  value={shippingState}
                  onChange={(e) => setShippingState(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-3">
                <label className="flex items-center gap-2.5 text-xs text-[#141311] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={billingSameAsShipping}
                    onChange={(e) => setBillingSameAsShipping(e.target.checked)}
                    className="w-4 h-4 accent-[#141311]"
                  />
                  Billing address is the same as delivery address
                </label>
                {!billingSameAsShipping && (
                  <div className="p-4 border border-[#DDD8CF] bg-[#F8F6F1] space-y-3">
                    <p className="text-xs font-medium text-[#141311]">Billing Address</p>
                    <input
                      type="text"
                      value={billingAddress}
                      onChange={(e) => setBillingAddress(e.target.value)}
                      placeholder="Billing street address"
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={billingCity}
                        onChange={(e) =>
                          setBillingCity(e.target.value.replace(/[^a-zA-Z\s-]/g, ''))
                        }
                        placeholder="City"
                        className="px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                      />
                      <select
                        value={billingState}
                        onChange={(e) => setBillingState(e.target.value)}
                        className="px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                      >
                        {INDIAN_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={billingPostalCode}
                        onChange={(e) =>
                          setBillingPostalCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        placeholder="PIN Code"
                        className="px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs tabular-nums text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <span className="block text-xs font-medium text-[#141311] mb-2">
                  Payment Method
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('razorpay')}
                    className={`px-4 py-3 text-left border transition-colors ${
                      paymentMethod === 'razorpay'
                        ? 'border-[#141311] bg-[#141311] text-[#F8F6F1]'
                        : 'border-[#DDD8CF] bg-[#F8F6F1] text-[#141311] hover:border-[#8A6D3B]'
                    }`}
                  >
                    <span className="block text-sm font-medium">
                      Pay Online via Razorpay
                    </span>
                    <span
                      className={`block text-xs mt-0.5 ${
                        paymentMethod === 'razorpay' ? 'text-[#D7D2C8]' : 'text-[#5A554E]'
                      }`}
                    >
                      UPI, Cards, Netbanking &amp; Wallets
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cod')}
                    className={`px-4 py-3 text-left border transition-colors ${
                      paymentMethod === 'cod'
                        ? 'border-[#141311] bg-[#141311] text-[#F8F6F1]'
                        : 'border-[#DDD8CF] bg-[#F8F6F1] text-[#141311] hover:border-[#8A6D3B]'
                    }`}
                  >
                    <span className="block text-sm font-medium">Cash on Delivery</span>
                    <span
                      className={`block text-xs mt-0.5 ${
                        paymentMethod === 'cod' ? 'text-[#D7D2C8]' : 'text-[#5A554E]'
                      }`}
                    >
                      Pay at your doorstep upon delivery
                    </span>
                  </button>
                </div>
              </div>

              <label className="flex items-start gap-3.5 p-4 bg-[#F8F6F1] border border-[#DDD8CF] hover:border-[#8A6D3B] transition-colors cursor-pointer">
                <input
                  type="checkbox"
                  checked={giftPack}
                  onChange={(e) => setGiftPack(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#141311] shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[#141311]">Add Gift Pack</span>
                    <span className="text-sm font-medium text-[#8A6D3B] tabular-nums shrink-0">
                      +{formatINR(GIFT_PACK_FEE)}
                    </span>
                  </div>
                  <p className="text-xs text-[#5A554E] mt-0.5">
                    Cushioned heirloom gift box with ribbon wrap (optional).
                  </p>
                </div>
              </label>

              <div className="space-y-2.5 pt-1 border-t border-[#ECE7DE]">
                <label className="flex items-start gap-2.5 text-xs text-[#5A554E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={whatsappOptIn}
                    onChange={(e) => setWhatsappOptIn(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#141311] shrink-0"
                  />
                  <span>
                    Send me order confirmation and shipping updates on WhatsApp (+91 {customerPhone || 'mobile'}).
                  </span>
                </label>

                <div className="pt-2 space-y-2">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-[#8A6D3B] font-medium">
                    Optional Loyalty &amp; Reward Preferences
                  </p>
                  <label className="flex items-start gap-2.5 text-xs text-[#5A554E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={whatsappMarketingConsent}
                      onChange={(e) => setWhatsappMarketingConsent(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#5C1D24] shrink-0"
                    />
                    <span>
                      Yes, I agree to receive promotional offers, 30-day loyalty gifts, and birthday rewards on WhatsApp. You may opt out anytime.
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 text-xs text-[#5A554E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={emailMarketingConsent}
                      onChange={(e) => setEmailMarketingConsent(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#5C1D24] shrink-0"
                    />
                    <span>
                      Yes, I agree to receive promotional emails, exclusive collection previews, and birthday rewards from Bawa &amp; Co. Unsubscribe anytime in one click.
                    </span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#141311] mb-1.5">
                  Gift Note or Customization Request (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.notesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Include a handwritten card or velvet gift box note…"
                  className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none resize-none"
                />
              </div>

              {formError && (
                <p className="text-xs text-[#8C2D2D] border border-[#E2B8B8] bg-[#FDF5F5] px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="pt-2 space-y-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center px-8 py-3.5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {submitting
                    ? 'Processing…'
                    : paymentMethod === 'razorpay'
                      ? `Pay Securely with Razorpay · ${formatINR(totalAmount)}`
                      : `Place COD Order · ${formatINR(totalAmount)}`}
                </button>

                <PaymentTrustStrip
                  variant="checkout"
                  enabledMethods={storeSettings.enabledPaymentMethods || []}
                />

                <div className="pt-2">
                  <PaymentMethodsBanner enabledMethods={storeSettings.enabledPaymentMethods} />
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <a
                    href={guestWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 text-xs tracking-[0.06em] uppercase font-medium text-[#141311] border border-[#DDD8CF] bg-[#F8F6F1] px-5 py-2.5 hover:border-[#8A6D3B] transition-colors whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-[#8A6D3B]" aria-hidden="true" />
                    Order via WhatsApp Concierge
                  </a>
                  <button
                    type="button"
                    onClick={onOpenMyOrders}
                    className="min-h-[44px] inline-flex items-center text-xs text-[#5A554E] underline underline-offset-4 hover:text-[#141311] whitespace-nowrap"
                  >
                    Track Orders &amp; Invoices
                  </button>
                </div>
              </div>
            </form>

            {/* Right Column: Order Summary, Tax Preview, Promo Code & Protection */}
            <aside className="lg:col-span-5 bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 space-y-6">
              <div>
                <h3 className="font-serif text-2xl text-[#141311] mb-4">Order Summary</h3>

                {buyNowItem && (
                  <div className="mb-4 p-3.5 bg-[#FAF6EE] border border-[#C8A86B]/70 space-y-2.5">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.12em] font-medium text-[#8A6D3B]">
                        Express Buy Now
                      </p>
                      <p className="text-xs text-[#5A554E] mt-0.5 leading-relaxed">
                        {cartItems.length > 0
                          ? `Checking out this item only. Your ${cartItems.reduce((s, i) => s + i.quantity, 0)} saved ${
                              cartItems.reduce((s, i) => s + i.quantity, 0) === 1 ? 'item' : 'items'
                            } in the Bag stay untouched.`
                          : 'Checking out this item directly.'}
                      </p>
                    </div>
                    {cartItems.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        {onIncludeBagWithBuyNow && (
                          <button
                            type="button"
                            onClick={onIncludeBagWithBuyNow}
                            className="px-3 py-1.5 bg-[#141311] text-[#F8F6F1] text-[10.5px] uppercase tracking-[0.06em] font-medium hover:bg-[#8A6D3B] transition-colors"
                          >
                            + Add Bag Items ({cartItems.reduce((s, i) => s + i.quantity, 0)})
                          </button>
                        )}
                        {onSwitchToBag && (
                          <button
                            type="button"
                            onClick={onSwitchToBag}
                            className="px-3 py-1.5 border border-[#DDD8CF] bg-[#FFFFFF] text-[10.5px] uppercase tracking-[0.06em] text-[#5A554E] hover:border-[#8A6D3B] hover:text-[#141311] transition-colors"
                          >
                            Checkout Bag Instead
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="divide-y divide-[#DDD8CF] text-sm">
                  {activeItems.map((item) => {
                    const matchedProd = products.find((p) => p.id === item.productId);
                    const matchedVar =
                      item.variantId && Array.isArray(matchedProd?.variants)
                        ? matchedProd?.variants.find((v) => v.id === item.variantId)
                        : undefined;
                    const maxBuyNowQty = matchedVar
                      ? Math.max(1, Math.min(10, matchedVar.stockQty))
                      : typeof buyNowItem?.stockQty === 'number'
                        ? Math.max(1, Math.min(10, buyNowItem.stockQty))
                        : typeof matchedProd?.stockQty === 'number'
                          ? Math.max(1, Math.min(10, matchedProd.stockQty))
                          : 10;
                    return (
                      <div
                        key={getCartItemKey(item)}
                        className="py-3 first:pt-0 flex justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <p className="text-[#141311] font-medium">{item.productName}</p>
                          <p className="text-xs text-[#5A554E]">
                            {item.variantLabel || item.finish} · Qty {item.quantity}
                          </p>
                          {item.variantSku && (
                            <p className="text-[10px] font-mono text-[#767067] mt-0.5">
                              SKU: {item.variantSku}
                            </p>
                          )}
                          {buyNowItem && onUpdateBuyNowQty && (
                            <div className="pt-1.5 inline-flex items-center border border-[#DDD8CF] bg-[#F8F6F1]">
                              <button
                                type="button"
                                disabled={item.quantity <= 1}
                                aria-label="Decrease quantity"
                                onClick={() => onUpdateBuyNowQty(-1)}
                                className="w-7 h-7 flex items-center justify-center hover:bg-[#EFEDE7] disabled:opacity-35 transition-colors"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-7 text-center text-xs font-medium tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={item.quantity >= maxBuyNowQty}
                                aria-label="Increase quantity"
                                onClick={() => onUpdateBuyNowQty(1)}
                                className="w-7 h-7 flex items-center justify-center hover:bg-[#EFEDE7] disabled:opacity-35 transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                        <span className="tabular-nums text-[#141311] shrink-0">
                          {formatINR(item.unitPrice * item.quantity)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Promo Code Input */}
                <div className="mt-4 pt-4 border-t border-[#DDD8CF] space-y-2">
                  <label
                    htmlFor="promo-code-input"
                    className="flex items-center gap-1.5 text-xs font-medium text-[#141311]"
                  >
                    <Tag className="w-3.5 h-3.5 text-[#8A6D3B]" aria-hidden="true" />
                    Promo Code
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="promo-code-input"
                      type="text"
                      maxLength={24}
                      value={couponInput}
                      onChange={(e) =>
                        setCouponInput(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')
                        )
                      }
                      placeholder="Enter code"
                      className="flex-1 px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs font-mono text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={checkingCoupon}
                      onClick={() => void handleApplyCoupon()}
                      className="px-4 py-2 border border-[#141311] text-[11px] uppercase tracking-[0.06em] font-medium text-[#141311] hover:bg-[#EFEDE7] transition-colors disabled:opacity-50"
                    >
                      {checkingCoupon ? '…' : 'Apply'}
                    </button>
                  </div>
                  {couponMsg && (
                    <div className="space-y-1">
                      <p
                        className={`text-xs ${
                          appliedCoupon && discountAmount > 0 ? 'text-[#2B5D3A]' : 'text-[#8C2D2D]'
                        }`}
                      >
                        {couponMsg}
                      </p>
                      {appliedCoupon && couponValidation?.singleProductOnly && couponValidation.appliedToItemName && (
                        <p className="text-[11px] text-[#8A6D3B]">
                          Birthday Reward applies to 1 piece only: {couponValidation.appliedToItemName} ({formatINR(couponValidation.appliedToItemPrice || 0)}).
                        </p>
                      )}
                      {appliedCoupon && (
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedCoupon(null);
                            setCouponValidation(null);
                            setCouponMsg('');
                          }}
                          className="text-[11px] text-[#5A554E] underline underline-offset-2 hover:text-[#141311]"
                        >
                          Remove code
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="border-t border-[#DDD8CF] mt-4 pt-4 space-y-2 text-sm">
                  <div className="flex justify-between text-[#5A554E]">
                    <span>Subtotal</span>
                    <span className="tabular-nums">{formatINR(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-[#5A554E]">
                    <span>Delivery</span>
                    <span className="tabular-nums">
                      {shippingFee === 0 ? 'Free' : formatINR(shippingFee)}
                    </span>
                  </div>
                  {giftPack && (
                    <div className="flex justify-between text-[#5A554E]">
                      <span>Gift Pack</span>
                      <span className="tabular-nums">{formatINR(giftPackFee)}</span>
                    </div>
                  )}
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-[#2B5D3A]">
                      <span>Promo Discount</span>
                      <span className="tabular-nums">-{formatINR(discountAmount)}</span>
                    </div>
                  )}
                  {gstSettings.gstRegistered && liveTaxBreakdown.totalGst > 0 && (
                    <div className="text-xs text-[#767067] pt-1 space-y-0.5">
                      <div className="flex justify-between">
                        <span>
                          Incl.{' '}
                          {liveTaxBreakdown.interState ? 'IGST' : 'CGST + SGST'}
                        </span>
                        <span className="tabular-nums">
                          ₹{liveTaxBreakdown.totalGst.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-medium text-[#141311] pt-2 border-t border-[#DDD8CF]">
                    <span>Total Payable</span>
                    <span className="tabular-nums">{formatINR(totalAmount)}</span>
                  </div>
                </div>
                <p className="text-xs text-[#5A554E] mt-3">
                  Free delivery at {formatINR(FREE_SHIPPING_THRESHOLD)}+ ·{' '}
                  {gstSettings.gstRegistered && gstSettings.gstin
                    ? 'GST Tax Invoice generated automatically.'
                    : 'Official Bill of Supply PDF generated automatically.'}
                </p>
              </div>

              <div className="border-t border-[#DDD8CF] pt-6 space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#8A6D3B] shrink-0 mt-0.5" />
                  <div>
                    <h4 className="font-serif text-xl text-[#141311] leading-snug">
                      Protected Guest Checkout
                    </h4>
                    <p className="text-xs text-[#5A554E] leading-relaxed mt-1">
                      Insured dispatch across India, instant PDF invoice, self-service cancellation before dispatch, and verified reviews after delivery.
                    </p>
                  </div>
                </div>

                {razorpayConfigured ? (
                  <p className="text-xs text-[#2B5D3A] border border-[#B8D8C2] bg-[#F3FAF5] px-3.5 py-2.5 flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    Razorpay Checkout is active for UPI, Cards, and Netbanking.
                  </p>
                ) : isAdmin ? (
                  <div className="border border-[#DDD8CF] bg-[#F8F6F1] px-4 py-3.5 space-y-1.5">
                    <p className="text-xs font-medium text-[#141311]">
                      Owner Setup Notice (hidden from shoppers)
                    </p>
                    <p className="text-xs text-[#5A554E] leading-relaxed">
                      Add <span className="font-mono text-[#141311]">RAZORPAY_KEY_ID</span> and{' '}
                      <span className="font-mono text-[#141311]">RAZORPAY_KEY_SECRET</span> in
                      Settings → Secrets to enable live Razorpay payments.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[#5A554E] border border-[#DDD8CF] bg-[#F8F6F1] px-4 py-3 leading-relaxed">
                    Cash on Delivery and WhatsApp Concierge are open immediately. Online card &amp; UPI payments are launching shortly.
                  </p>
                )}

                {storeSettings.paymentLinkUrl &&
                  storeSettings.paymentLinkUrl.startsWith('https://') && (
                    <a
                      href={storeSettings.paymentLinkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 border border-[#8A6D3B] text-[#8A6D3B] hover:bg-[#8A6D3B] hover:text-[#F8F6F1] text-xs font-medium transition-colors flex items-center justify-center gap-2"
                    >
                      Official Razorpay Payment Page
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
              </div>
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}

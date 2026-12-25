import { Timestamp } from 'firebase/firestore';

export type ProductCategory =
  | 'All'
  | 'Bridal Kundan'
  | 'Antique Gold'
  | 'Pearl Drop'
  | 'Meenakari'
  | 'Oxidized Silver';

export interface ProductFinish {
  label: string;
  swatchHex: string;
}

export interface Product {
  id: string;
  name: string;
  category: Exclude<ProductCategory, 'All'>;
  price: number;
  compareAtPrice?: number;
  stockQty?: number;
  hsnCode?: string;
  gstRate?: number;
  weightGrams: number;
  dropLengthMm: number;
  material: string;
  tag?: string;
  image: string;
  galleryImages?: string[];
  shortNote: string;
  description: string;
  careNote: string;
  finishes: ProductFinish[];
}

export interface CartItem {
  productId: string;
  productName: string;
  finish: string;
  unitPrice: number;
  quantity: number;
  image: string;
}

export type OrderPaymentMethod = 'razorpay' | 'cod';

export type OrderPaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type OrderStatus =
  | 'pending'
  | 'payment_verified'
  | 'dispatched'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'returned';

export type ReturnStatus = 'none' | 'requested' | 'approved' | 'rejected' | 'refunded';

export interface OrderItemPayload {
  productId: string;
  productName: string;
  finish: string;
  unitPrice: number;
  quantity: number;
  hsnCode?: string;
  gstRate?: number;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerUid: string;
  isGuest?: boolean;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: string;
  city: string;
  postalCode: string;
  shippingState?: string;
  billingSameAsShipping?: boolean;
  billingAddress?: string;
  billingCity?: string;
  billingPostalCode?: string;
  billingState?: string;
  paymentMethod: OrderPaymentMethod;
  paymentStatus?: OrderPaymentStatus;
  paymentRef: string;
  razorpayOrderId: string;
  refundId?: string;
  refundStatus?: 'none' | 'pending' | 'processed' | 'failed';
  status: OrderStatus;
  items: OrderItemPayload[];
  subtotal: number;
  shippingFee: number;
  giftPack?: boolean;
  giftPackFee?: number;
  discountCode?: string;
  discountAmount?: number;
  totalAmount: number;
  notes: string;
  whatsappOptIn?: boolean;
  awbNumber?: string;
  courierName?: string;
  trackingUrl?: string;
  trackingShared?: boolean;
  trackingSharedAt?: Timestamp | null;
  invoiceNumber?: string;
  invoiceId?: string;
  invoiceEmailSent?: boolean;
  invoiceEmailSentAt?: string;
  invoiceEmailRecipient?: string;
  invoiceEmailStatus?: 'pending' | 'sent' | 'failed';
  invoiceEmailFailureReason?: string;
  orderConfirmed?: boolean;
  orderConfirmedAt?: Timestamp | null;
  packed?: boolean;
  packedAt?: Timestamp | null;
  packedBy?: string;
  dispatchDate?: string;
  dispatchedAt?: Timestamp | null;
  dispatchedBy?: string;
  deliveryDate?: string;
  deliveredAt?: Timestamp | null;
  adminRemarks?: string;
  processingStatus?: 'pending' | 'processing' | 'packed' | 'dispatched' | 'delivered' | 'cancelled';
  cancelReason?: string;
  returnStatus?: ReturnStatus;
  returnReason?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type StaffRole = 'master_admin' | 'operations' | 'accounts';

export interface StaffMemberRecord {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  active: boolean;
  createdAtIso?: string;
  updatedAt?: Timestamp | null;
}

export interface OrderActivityLogRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  action:
    | 'order_placed'
    | 'payment_confirmed'
    | 'invoice_generated'
    | 'invoice_email_sent'
    | 'invoice_email_failed'
    | 'order_confirmed'
    | 'packing_completed'
    | 'awb_entered'
    | 'tracking_shared'
    | 'order_dispatched'
    | 'order_delivered'
    | 'order_cancelled'
    | 'remark_added'
    | 'status_changed';
  title: string;
  detail: string;
  performedBy: string;
  timestampIso: string;
  createdAt?: Timestamp | null;
}

export type OmsSectionKey =
  | 'overview'
  | 'all_orders'
  | 'today_orders'
  | 'pending_orders'
  | 'invoice_mgmt'
  | 'packing_dispatch'
  | 'awb_tracking'
  | 'delivered_orders'
  | 'daily_excel'
  | 'monthly_reports'
  | 'staff_activity'
  | 'settings';

export interface PublicTrackingRecord {
  orderNumber: string;
  status: OrderStatus;
  city: string;
  paymentMethod: OrderPaymentMethod;
  itemsCount: number;
  awbNumber: string;
  courierName: string;
  updatedAt: Timestamp | null;
}

export interface GstSettings {
  businessName: string;
  gstRegistered: boolean;
  gstin: string;
  businessAddress: string;
  businessCity: string;
  businessState: string;
  businessPostalCode: string;
  businessEmail: string;
  businessPhone: string;
  defaultHsnCode: string;
  defaultGstRate: number;
  shippingGstRate: number;
  invoicePrefix: string;
  returnWindowDays: number;
  updatedBy?: string;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_GST_SETTINGS: GstSettings = {
  businessName: 'Bawa & Co.',
  gstRegistered: false,
  gstin: '',
  businessAddress: '',
  businessCity: '',
  businessState: '',
  businessPostalCode: '',
  businessEmail: '',
  businessPhone: '+91 7696667410',
  defaultHsnCode: '',
  defaultGstRate: 0,
  shippingGstRate: 0,
  invoicePrefix: 'BC',
  returnWindowDays: 7,
};

export interface InvoiceLineItem {
  productId: string;
  productName: string;
  finish: string;
  hsnCode: string;
  quantity: number;
  unitPrice: number;
  taxableValue: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  lineTotal: number;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  invoiceSequence: number;
  financialYear: string;
  invoiceType: 'tax_invoice' | 'bill_of_supply';
  isGstRegistered: boolean;
  orderId: string;
  orderNumber: string;
  orderLookupKey?: string;
  customerUid: string;
  isGuest: boolean;
  issuedAtIso: string;
  sellerName: string;
  sellerGstin: string;
  sellerAddress: string;
  sellerCity: string;
  sellerState: string;
  sellerPostalCode: string;
  sellerPhone: string;
  sellerEmail: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  billingAddress: string;
  billingCity: string;
  billingState: string;
  billingPostalCode: string;
  shippingAddress: string;
  shippingCity: string;
  shippingState: string;
  shippingPostalCode: string;
  interState: boolean;
  items: InvoiceLineItem[];
  subtotal: number;
  discountCode: string;
  discountAmount: number;
  shippingFee: number;
  giftPackFee: number;
  totalTaxableValue: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalGst: number;
  grandTotal: number;
  paymentMethod: OrderPaymentMethod;
  paymentStatus: OrderPaymentStatus;
  paymentRef: string;
  createdAt?: Timestamp | null;
}

export interface OrderLookupRecord {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: OrderPaymentMethod;
  paymentStatus: OrderPaymentStatus;
  customerName: string;
  city: string;
  shippingState: string;
  postalCode: string;
  items: OrderItemPayload[];
  subtotal: number;
  discountCode: string;
  discountAmount: number;
  shippingFee: number;
  giftPackFee: number;
  totalAmount: number;
  awbNumber: string;
  courierName: string;
  invoiceNumber: string;
  invoiceId: string;
  returnStatus: ReturnStatus;
  returnReason: string;
  cancelReason: string;
  isGuest: boolean;
  deliveredAtIso: string;
  createdAtIso: string;
  updatedAt?: Timestamp | null;
}

export interface CouponRecord {
  code: string;
  type: 'percent' | 'flat';
  value: number;
  minSubtotal: number;
  active: boolean;
  description: string;
  updatedAt?: Timestamp | null;
}

export interface ReviewRecord {
  id: string;
  authorUid: string;
  authorName: string;
  productId: string;
  productName: string;
  orderId?: string;
  orderNumber?: string;
  orderLookupKey?: string;
  rating: number;
  comment: string;
  photoUrl?: string;
  verifiedBuyer: boolean;
  hidden?: boolean;
  createdAt: Timestamp | null;
}

export type NotificationEventKey =
  | 'order_placed'
  | 'payment_received'
  | 'payment_failed'
  | 'order_confirmed'
  | 'order_dispatched'
  | 'awb_generated'
  | 'out_for_delivery'
  | 'order_delivered'
  | 'order_cancelled'
  | 'order_refunded'
  | 'return_requested';

export interface NotificationSettings {
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  events: Record<NotificationEventKey, boolean>;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  emailEnabled: true,
  whatsappEnabled: true,
  events: {
    order_placed: true,
    payment_received: true,
    payment_failed: true,
    order_confirmed: true,
    order_dispatched: true,
    awb_generated: true,
    out_for_delivery: true,
    order_delivered: true,
    order_cancelled: true,
    order_refunded: true,
    return_requested: true,
  },
};

export interface NotificationLogRecord {
  id: string;
  orderNumber: string;
  event: NotificationEventKey;
  channel: 'email' | 'whatsapp';
  recipient: string;
  status: 'sent' | 'failed' | 'skipped' | 'not_configured';
  detail: string;
  createdAtIso: string;
  createdAt?: Timestamp | null;
}

export type CourierProvider = 'delhivery' | 'shiprocket' | 'bluedart' | 'manual';

export interface CourierSettings {
  defaultProvider: CourierProvider;
  delhiveryEnabled: boolean;
  shiprocketEnabled: boolean;
  bluedartEnabled: boolean;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_COURIER_SETTINGS: CourierSettings = {
  defaultProvider: 'delhivery',
  delhiveryEnabled: false,
  shiprocketEnabled: false,
  bluedartEnabled: false,
};

export interface TrackingCheckpoint {
  date: string;
  time: string;
  status: string;
  location: string;
}

export interface LiveTrackingResponse {
  available: boolean;
  provider: string;
  awbNumber: string;
  currentStatus: string;
  mappedOrderStatus?: OrderStatus;
  estimatedDelivery?: string;
  checkpoints: TrackingCheckpoint[];
  message?: string;
}

export interface ReturnRequestRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  orderLookupKey: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  reason: string;
  details: string;
  status: ReturnStatus;
  createdAtIso: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StoreSettings {
  merchantName: string;
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  announcementText: string;
  paymentLinkUrl: string;
  contactPhone: string;
  updatedBy?: string;
  updatedAt?: Timestamp | null;
}

export type PolicyTab = 'shipping' | 'returns' | 'privacy' | 'terms' | 'care';

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Chandigarh',
] as const;

export function getIndianFinancialYear(date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1-12
  if (month >= 4) {
    return `${String(year).slice(-2)}-${String(year + 1).slice(-2)}`;
  }
  return `${String(year - 1).slice(-2)}-${String(year).slice(-2)}`;
}

/**
 * Calculates GST-inclusive line breakdown strictly using configured rates.
 * When gstRegistered is false or rate is 0, zero tax is fabricated.
 */
export function computeInvoiceBreakdown(params: {
  items: OrderItemPayload[];
  subtotal: number;
  discountAmount: number;
  shippingFee: number;
  giftPackFee: number;
  gstSettings: GstSettings;
  billingState: string;
}): {
  lines: InvoiceLineItem[];
  interState: boolean;
  totalTaxableValue: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalGst: number;
  grandTotal: number;
} {
  const { items, subtotal, discountAmount, shippingFee, giftPackFee, gstSettings, billingState } =
    params;
  const sellerStateNorm = gstSettings.businessState.trim().toLowerCase();
  const buyerStateNorm = billingState.trim().toLowerCase();
  const interState = Boolean(sellerStateNorm && buyerStateNorm && sellerStateNorm !== buyerStateNorm);
  const applyGst = Boolean(gstSettings.gstRegistered && gstSettings.gstin.trim());

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const discountRatio = subtotal > 0 ? Math.max(0, Math.min(1, discountAmount / subtotal)) : 0;

  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;

  const lines: InvoiceLineItem[] = items.map((item) => {
    const gross = item.unitPrice * item.quantity;
    const discountedGross = round2(gross * (1 - discountRatio));
    const rate = applyGst
      ? Math.max(0, Number(item.gstRate ?? gstSettings.defaultGstRate ?? 0))
      : 0;
    const hsnCode = item.hsnCode || gstSettings.defaultHsnCode || '';

    const taxableValue = rate > 0 ? round2(discountedGross / (1 + rate / 100)) : discountedGross;
    const gstAmt = rate > 0 ? round2(discountedGross - taxableValue) : 0;
    const cgst = !interState ? round2(gstAmt / 2) : 0;
    const sgst = !interState ? round2(gstAmt - cgst) : 0;
    const igst = interState ? gstAmt : 0;

    totalTaxable = round2(totalTaxable + taxableValue);
    totalCgst = round2(totalCgst + cgst);
    totalSgst = round2(totalSgst + sgst);
    totalIgst = round2(totalIgst + igst);

    return {
      productId: item.productId,
      productName: item.productName,
      finish: item.finish,
      hsnCode,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      taxableValue,
      gstRate: rate,
      cgst,
      sgst,
      igst,
      lineTotal: discountedGross,
    };
  });

  // Include shipping + gift pack tax only if GST-registered and shippingGstRate > 0
  const extraCharges = shippingFee + giftPackFee;
  if (extraCharges > 0) {
    const shipRate = applyGst ? Math.max(0, Number(gstSettings.shippingGstRate || 0)) : 0;
    const extraTaxable = shipRate > 0 ? round2(extraCharges / (1 + shipRate / 100)) : extraCharges;
    const extraGst = shipRate > 0 ? round2(extraCharges - extraTaxable) : 0;
    const extraCgst = !interState ? round2(extraGst / 2) : 0;
    const extraSgst = !interState ? round2(extraGst - extraCgst) : 0;
    const extraIgst = interState ? extraGst : 0;

    totalTaxable = round2(totalTaxable + extraTaxable);
    totalCgst = round2(totalCgst + extraCgst);
    totalSgst = round2(totalSgst + extraSgst);
    totalIgst = round2(totalIgst + extraIgst);
  }

  const totalGst = round2(totalCgst + totalSgst + totalIgst);
  const grandTotal = round2(Math.max(0, subtotal - discountAmount + shippingFee + giftPackFee));

  return {
    lines,
    interState,
    totalTaxableValue: totalTaxable,
    totalCgst,
    totalSgst,
    totalIgst,
    totalGst,
    grandTotal,
  };
}

// Validation constants mirrored verbatim from firebase-blueprint.json
export const BLUEPRINT_LIMITS = {
  upiIdRegex: /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/,
  phoneRegex: /^[0-9+\-\s()]+$/,
  phoneOptionalRegex: /^[0-9+\-\s()]*$/,
  postalRegex: /^[a-zA-Z0-9\s\-]+$/,
  orderNumberRegex: /^BC-[0-9]{6}$/,
  idRegex: /^[a-zA-Z0-9_\-]+$/,
  couponCodeRegex: /^[A-Z0-9\-]+$/,
  merchantName: { min: 2, max: 80 },
  heroKickerMax: 100,
  heroTitle: { min: 4, max: 120 },
  heroSubtitleMax: 300,
  announcementTextMax: 140,
  paymentLinkUrlMax: 300,
  contactPhoneMax: 20,
  authorName: { min: 2, max: 60 },
  comment: { min: 5, max: 800 },
  customerName: { min: 2, max: 80 },
  customerEmailMax: 120,
  customerPhone: { min: 7, max: 20 },
  deliveryAddress: { min: 8, max: 260 },
  city: { min: 2, max: 80 },
  postalCode: { min: 4, max: 12 },
  paymentRefMax: 80,
  notesMax: 400,
  awbRegex: /^[a-zA-Z0-9\-]*$/,
  awbMax: 40,
  courierMax: 60,
  maxItems: 10,
  productName: { min: 2, max: 100 },
  productMaterial: { min: 2, max: 160 },
  productTagMax: 32,
  productImageMax: 400,
  productShortNote: { min: 2, max: 140 },
  productDescription: { min: 5, max: 600 },
  productCareNoteMax: 220,
  swatchHexRegex: /^#[0-9a-fA-F]{6}$/,
} as const;

export const FREE_SHIPPING_THRESHOLD = 1000;
export const STANDARD_SHIPPING_FEE = 100;
export const GIFT_PACK_FEE = 100;

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatINRDec(amount: number): string {
  return `Rs. ${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getProductGallery(product: Product): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const src of [product.image, ...(product.galleryImages || [])]) {
    if (!src || seen.has(src)) continue;
    seen.add(src);
    list.push(src);
  }
  return list;
}

export function getSavingsPercent(product: Product): number {
  if (!product.compareAtPrice || product.compareAtPrice <= product.price) return 0;
  return Math.round(((product.compareAtPrice - product.price) / product.compareAtPrice) * 100);
}

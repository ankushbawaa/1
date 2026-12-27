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

export type RazorpayPaymentMethodKey =
  | 'upi'
  | 'visa'
  | 'mastercard'
  | 'rupay'
  | 'wallets'
  | 'netbanking';

export const RAZORPAY_PAYMENT_METHODS: {
  key: RazorpayPaymentMethodKey;
  label: string;
}[] = [
  { key: 'upi', label: 'UPI' },
  { key: 'visa', label: 'Visa' },
  { key: 'mastercard', label: 'Mastercard' },
  { key: 'rupay', label: 'RuPay' },
  { key: 'wallets', label: 'Wallets' },
  { key: 'netbanking', label: 'Netbanking' },
];

export type ProductVariantOptionType =
  | 'color'
  | 'size'
  | 'finish'
  | 'stone'
  | 'design'
  | 'custom';

export interface ProductVariantOptionValue {
  value: string;
  label: string;
  swatchHex?: string;
  measurement?: string;
  imageUrl?: string;
}

export interface ProductVariantOptionGroup {
  id: string;
  name: string;
  type: ProductVariantOptionType;
  values: ProductVariantOptionValue[];
}

export interface ProductVariant {
  id: string;
  sku: string;
  attributes: Record<string, string>;
  price?: number;
  compareAtPrice?: number;
  stockQty: number;
  available: boolean;
  imageUrl?: string;
  weightGrams?: number;
  dropLengthMm?: number;
}

export type ProductImageType =
  | 'main'
  | 'closeup'
  | 'back'
  | 'side'
  | 'model'
  | 'packaging'
  | 'scale';

export const PRODUCT_IMAGE_TYPES: ProductImageType[] = [
  'main',
  'closeup',
  'back',
  'side',
  'model',
  'packaging',
  'scale',
];

export const IMAGE_TYPE_LABELS: Record<ProductImageType, string> = {
  main: 'Studio Front',
  closeup: 'Detail Close-up',
  back: 'Back View',
  side: 'Side Profile',
  model: 'On-Ear / Model',
  packaging: 'Packaging',
  scale: 'Scale Reference',
};

export interface ProductImageMeta {
  url: string;
  type: ProductImageType;
  alt?: string;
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
  imageMeta?: ProductImageMeta[];
  imageAlt?: string;
  shortNote: string;
  description: string;
  careNote: string;
  finishes: ProductFinish[];
  // Extended merchandising & specification fields (all optional; never invented)
  baseMetal?: string;
  finishType?: string;
  stoneType?: string;
  color?: string;
  widthMm?: number;
  closureType?: string;
  countryOfOrigin?: string;
  designInspiration?: string;
  stylingNotes?: string;
  occasions?: string;
  featured?: boolean;
  seoTitle?: string;
  seoDescription?: string;
  // Virtual Jewellery Studio fields (optional; strictly disabled when assets absent)
  sku?: string;
  tryOnEnabled?: boolean;
  tryOnImage?: string;
  tryOnLeftAsset?: string;
  tryOnRightAsset?: string;
  tryOnModel3dUrl?: string;
  tryOnWidthMm?: number;
  tryOnAnchorX?: number;
  tryOnAnchorY?: number;
  tryOnScale?: number;
  tryOnRotationDeg?: number;
  // Flexible variant & product specification fields (all optional; never invented)
  variantOptions?: ProductVariantOptionGroup[];
  variants?: ProductVariant[];
  packageContents?: string;
  sizeGuideNote?: string;
}

export interface CartItem {
  productId: string;
  productName: string;
  finish: string;
  unitPrice: number;
  quantity: number;
  image: string;
  variantId?: string;
  variantSku?: string;
  variantLabel?: string;
  selectedAttributes?: Record<string, string>;
  stockQty?: number;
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
  variantId?: string;
  variantSku?: string;
  variantLabel?: string;
  selectedAttributes?: Record<string, string>;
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
  whatsappMarketingConsent?: boolean;
  emailMarketingConsent?: boolean;
  customerDob?: string;
  dobConsentAcknowledged?: boolean;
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
  variantSku?: string;
  variantLabel?: string;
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

export type CouponCampaignType =
  | 'general'
  | 'retention_30d'
  | 'birthday_20'
  | 'review_reward'
  | 'manual';
export type CouponStatus = 'active' | 'redeemed' | 'expired' | 'paused';

export interface CouponRecord {
  code: string;
  type: 'percent' | 'flat';
  value: number;
  minSubtotal: number;
  active: boolean;
  description: string;
  campaignType?: CouponCampaignType;
  status?: CouponStatus;
  customerId?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerName?: string;
  oneTimeUse?: boolean;
  singleProductOnly?: boolean;
  maxProducts?: number;
  stackable?: boolean;
  createdAtIso?: string;
  expiresAtIso?: string;
  redeemedAtIso?: string;
  redeemedOrderNumber?: string;
  redeemedByPaymentRef?: string;
  campaignRunKey?: string;
  reviewOrderLookupKey?: string;
  updatedAt?: Timestamp | null;
}

export type ReviewLanguage =
  | 'hinglish'
  | 'indian_english'
  | 'conversational_english'
  | 'detailed_english'
  | 'short_informal';

export type ReviewModerationStatus = 'pending' | 'approved' | 'rejected' | 'reported';
export type ReviewMediaModerationStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface ReviewRecord {
  id: string;
  customerId?: string;
  authorUid: string;
  authorName: string;
  productId: string;
  productName: string;
  orderId?: string;
  orderNumber?: string;
  orderLookupKey?: string;
  rating: number;
  title?: string;
  comment: string;
  reviewLanguage?: ReviewLanguage;
  city?: string;
  photoUrl?: string;
  mediaUrls?: string[];
  mediaModerationStatus?: ReviewMediaModerationStatus;
  moderationStatus?: ReviewModerationStatus;
  verifiedBuyer: boolean;
  helpfulCount?: number;
  reportedCount?: number;
  lastReportReason?: string;
  rewardCouponCode?: string;
  moderatedBy?: string;
  moderatedAtIso?: string;
  hidden?: boolean;
  createdAt: Timestamp | null;
  /** Development-only marker for sample preview items; never persisted to Firestore. */
  isSamplePreview?: boolean;
  previewDateIso?: string;
}

export type ReviewCollectionStatus =
  | 'pending'
  | 'initial_sent'
  | 'reminded'
  | 'completed'
  | 'opt_out'
  | 'failed';

export interface ReviewCollectionRequestRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  orderLookupKey?: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  primaryProductId: string;
  primaryProductName: string;
  productIds: string[];
  directReviewUrl: string;
  deliveredAtIso: string;
  status: ReviewCollectionStatus;
  initialSentAtIso?: string;
  initialChannel?: 'whatsapp' | 'email' | 'both' | 'none';
  initialDetail?: string;
  reminderCount: number;
  reminderSentAtIso?: string;
  reminderChannel?: 'whatsapp' | 'email' | 'both' | 'none';
  reminderDetail?: string;
  respondedAtIso?: string;
  reviewId?: string;
  rewardCouponCode?: string;
  updatedAt?: Timestamp | null;
}

export interface ReviewCollectionSettings {
  enabled: boolean;
  preferredChannel: 'whatsapp_and_email' | 'email' | 'whatsapp';
  reminderEnabled: boolean;
  reminderDelayDays: number;
  rewardEnabled: boolean;
  rewardDiscountPercent: number;
  rewardExpiryDays: number;
  rewardMinSubtotal: number;
  whatsappInitialTemplate: string;
  whatsappReminderTemplate: string;
  updatedBy?: string;
  updatedAtIso?: string;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_REVIEW_COLLECTION_SETTINGS: ReviewCollectionSettings = {
  enabled: true,
  preferredChannel: 'whatsapp_and_email',
  reminderEnabled: true,
  reminderDelayDays: 4,
  rewardEnabled: true,
  rewardDiscountPercent: 10,
  rewardExpiryDays: 30,
  rewardMinSubtotal: 0,
  whatsappInitialTemplate: 'bawa_review_request',
  whatsappReminderTemplate: 'bawa_review_reminder',
};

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
  enabledPaymentMethods?: RazorpayPaymentMethodKey[];
  updatedBy?: string;
  updatedAt?: Timestamp | null;
}

export type PolicyTab = 'shipping' | 'returns' | 'care' | 'faqs' | 'privacy' | 'terms';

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
      ...(item.variantSku ? { variantSku: item.variantSku } : {}),
      ...(item.variantLabel ? { variantLabel: item.variantLabel } : {}),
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
  comment: { min: 5, max: 1500 },
  reviewTitleMax: 120,
  reviewCityMax: 60,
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

export function getProductGalleryMeta(product: Product): ProductImageMeta[] {
  const metaMap = new Map<string, ProductImageMeta>();
  if (Array.isArray(product.imageMeta)) {
    for (const item of product.imageMeta) {
      if (item?.url && !metaMap.has(item.url)) {
        metaMap.set(item.url, item);
      }
    }
  }
  const urls = getProductGallery(product);
  return urls.map((url, idx) => {
    const existing = metaMap.get(url);
    if (existing) {
      return {
        url,
        type: existing.type,
        alt: existing.alt || (idx === 0 ? product.imageAlt : undefined),
      };
    }
    const lower = url.toLowerCase();
    let inferredType: ProductImageType = 'closeup';
    if (idx === 0) inferredType = 'main';
    else if (lower.includes('model_') || lower.includes('onear')) inferredType = 'model';
    else if (lower.includes('packaging') || lower.includes('box')) inferredType = 'packaging';
    else if (lower.includes('back')) inferredType = 'back';
    else if (lower.includes('side')) inferredType = 'side';
    else if (lower.includes('scale')) inferredType = 'scale';
    return {
      url,
      type: inferredType,
      alt: idx === 0 ? product.imageAlt : undefined,
    };
  });
}

export interface ProductCompletenessResult {
  images: boolean;
  description: boolean;
  specs: boolean;
  pricing: boolean;
  seo: boolean;
  missingPhotos: ProductImageType[];
  missingItems: string[];
  totalScore: number;
  totalMax: number;
  percent: number;
}

export function computeProductCompleteness(product: Product): ProductCompletenessResult {
  const galleryMeta = getProductGalleryMeta(product);
  const presentTypes = new Set<ProductImageType>(galleryMeta.map((g) => g.type));
  const recommendedPhotos: ProductImageType[] = [
    'main',
    'closeup',
    'back',
    'side',
    'model',
    'packaging',
    'scale',
  ];
  const missingPhotos = recommendedPhotos.filter((t) => !presentTypes.has(t));
  const images =
    presentTypes.has('main') && presentTypes.has('model') && galleryMeta.length >= 3;
  const description = Boolean(
    product.shortNote?.trim().length >= 8 &&
      product.description?.trim().length >= 40 &&
      product.careNote?.trim().length >= 10
  );
  const specs = Boolean(
    product.weightGrams > 0 &&
      product.dropLengthMm > 0 &&
      product.material?.trim() &&
      product.sku?.trim() &&
      (product.closureType?.trim() || product.baseMetal?.trim() || product.stoneType?.trim())
  );
  const pricing = Boolean(
    product.price > 0 && typeof product.stockQty === 'number' && product.stockQty >= 0
  );
  const seo = Boolean(
    product.seoTitle?.trim() && product.seoDescription?.trim() && product.imageAlt?.trim()
  );

  const missingItems: string[] = [];
  if (!images) {
    missingItems.push(
      missingPhotos.length > 0
        ? `Photos (${missingPhotos.slice(0, 3).map((t) => IMAGE_TYPE_LABELS[t]).join(', ')}${missingPhotos.length > 3 ? ` +${missingPhotos.length - 3}` : ''})`
        : 'Gallery images'
    );
  }
  if (!description) missingItems.push('Full copy & care note');
  if (!specs) missingItems.push('Detailed specs (metal/stone/closure/SKU)');
  if (!pricing) missingItems.push('Stock & pricing');
  if (!seo) missingItems.push('SEO title, description & alt text');

  const checks = [images, description, specs, pricing, seo];
  const totalScore = checks.filter(Boolean).length;
  const totalMax = checks.length;
  return {
    images,
    description,
    specs,
    pricing,
    seo,
    missingPhotos,
    missingItems,
    totalScore,
    totalMax,
    percent: Math.round((totalScore / totalMax) * 100),
  };
}

export function getSavingsPercent(product: Product): number {
  if (!product.compareAtPrice || product.compareAtPrice <= product.price) return 0;
  return Math.round(((product.compareAtPrice - product.price) / product.compareAtPrice) * 100);
}

/**
 * Returns true strictly when a product has explicit try-on enabled AND at least
 * one real prepared transparent asset or 3D GLB/GLTF model.
 */
export function isProductTryOnEligible(product: Product | null | undefined): boolean {
  if (!product || product.tryOnEnabled === false) return false;
  const has2D = Boolean(
    product.tryOnImage?.trim() ||
      product.tryOnLeftAsset?.trim() ||
      product.tryOnRightAsset?.trim()
  );
  const has3D = Boolean(product.tryOnModel3dUrl?.trim());
  return Boolean(product.tryOnEnabled && (has2D || has3D));
}

export function getProductTryOnAsset(
  product: Product,
  side: 'left' | 'right'
): { url: string; mirrored: boolean } | null {
  if (side === 'left' && product.tryOnLeftAsset?.trim()) {
    return { url: product.tryOnLeftAsset.trim(), mirrored: false };
  }
  if (side === 'right' && product.tryOnRightAsset?.trim()) {
    return { url: product.tryOnRightAsset.trim(), mirrored: false };
  }
  if (product.tryOnImage?.trim()) {
    return { url: product.tryOnImage.trim(), mirrored: side === 'right' };
  }
  if (product.tryOnLeftAsset?.trim()) {
    return { url: product.tryOnLeftAsset.trim(), mirrored: side === 'right' };
  }
  if (product.tryOnRightAsset?.trim()) {
    return { url: product.tryOnRightAsset.trim(), mirrored: side === 'left' };
  }
  return null;
}

// ============================================================================
// Automated Customer Email Communication & Feedback Types
// ============================================================================

export type EmailEventKey =
  | 'customer_welcome'
  | 'order_confirmation'
  | 'payment_confirmation'
  | 'order_processing'
  | 'order_packed'
  | 'order_dispatched'
  | 'out_for_delivery'
  | 'order_delivered'
  | 'feedback_followup'
  | 'review_request'
  | 'review_reminder'
  | 'lunchtime_checkin'
  | 'festival_wishes';

export type EmailDeliveryStatus =
  | 'queued'
  | 'accepted'
  | 'delivered'
  | 'bounced'
  | 'failed'
  | 'skipped'
  | 'not_configured';

export interface EmailLogRecord {
  id: string;
  eventId: string;
  eventType: EmailEventKey | 'test_ping';
  orderNumber: string;
  recipient: string;
  customerName: string;
  subject: string;
  status: EmailDeliveryStatus;
  provider: 'resend' | 'smtp' | 'none';
  providerMessageId?: string;
  attempts: number;
  errorReason?: string;
  sentBy: string;
  createdAtIso: string;
  updatedAtIso: string;
  createdAt?: Timestamp | null;
}

export interface EmailTemplateConfig {
  enabled: boolean;
  subject: string;
  bodyText: string;
  ctaLabel?: string;
}

export interface EmailAutomationSettings {
  senderName: string;
  replyToEmail: string;
  supportPhone: string;
  feedbackDelayDays: number;
  feedbackBaseUrl: string;
  websiteUrl: string;
  masterEnabled: boolean;
  templates: Record<EmailEventKey, EmailTemplateConfig>;
  updatedAt?: Timestamp | null;
  updatedBy?: string;
}

export const EMAIL_EVENT_LABELS: Record<EmailEventKey, { title: string; stageOrder: number; description: string }> = {
  customer_welcome: {
    title: 'Registration Welcome',
    stageOrder: 1,
    description: 'Sent once when a new customer creates an account.',
  },
  order_confirmation: {
    title: 'Order Confirmation',
    stageOrder: 2,
    description: 'Sent after an order is successfully saved in the database.',
  },
  payment_confirmation: {
    title: 'Payment Confirmation',
    stageOrder: 3,
    description: 'Sent strictly after payment is confirmed/verified as paid.',
  },
  order_processing: {
    title: 'Order Processing',
    stageOrder: 4,
    description: 'Sent when the order enters artisan preparation.',
  },
  order_packed: {
    title: 'Order Packed',
    stageOrder: 5,
    description: 'Sent when quality check and signature packing are completed.',
  },
  order_dispatched: {
    title: 'Order Dispatched',
    stageOrder: 6,
    description: 'Sent with courier partner, AWB number, and tracking link.',
  },
  out_for_delivery: {
    title: 'Out for Delivery',
    stageOrder: 7,
    description: 'Sent when the parcel is confirmed out for delivery.',
  },
  order_delivered: {
    title: 'Order Delivered',
    stageOrder: 8,
    description: 'Sent upon confirmed delivery with a link to share feedback.',
  },
  feedback_followup: {
    title: 'Feedback Follow-Up (3-Day)',
    stageOrder: 9,
    description: 'Optional follow-up sent once after delivery if no feedback or complaint exists.',
  },
  review_request: {
    title: 'Automated Product Review Request',
    stageOrder: 10,
    description: 'Sent upon delivery with direct product review link and genuine feedback reward note.',
  },
  review_reminder: {
    title: 'Polite 1-Time Review Reminder',
    stageOrder: 11,
    description: 'Single polite reminder sent once if customer has not yet reviewed their delivered order.',
  },
  lunchtime_checkin: {
    title: 'Lunchtime Check-In (2–3 PM IST)',
    stageOrder: 12,
    description: 'Warm, relaxed mid-day note sent between 2 and 3 PM IST inviting patrons to browse.',
  },
  festival_wishes: {
    title: 'Festival Wishes (CEO Ankush Kumar Bawa)',
    stageOrder: 13,
    description: 'Precise, short festive greeting signed personally by CEO Ankush Kumar Bawa.',
  },
};

export const DEFAULT_EMAIL_AUTOMATION_SETTINGS: EmailAutomationSettings = {
  senderName: 'Bawa & Co.',
  replyToEmail: 'care@bawa.co',
  supportPhone: '+91 7696667410',
  feedbackDelayDays: 3,
  feedbackBaseUrl: '',
  websiteUrl: '',
  masterEnabled: true,
  templates: {
    customer_welcome: {
      enabled: true,
      subject: 'Welcome to the World of Bawa & Co.!',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'A warm welcome to Bawa & Co. – Maison Aurelle!',
        '',
        "We're delighted to have you become a part of our growing family.",
        '',
        'At Bawa & Co., we believe that every piece of jewellery carries a story, a feeling and a touch of timeless elegance.',
        '',
        'We look forward to being a part of your special moments.',
        '',
        'Discover our collections and find something that speaks to your style.',
        '',
        'With love,',
        'Team Bawa & Co.',
        'Elegance in Every Detail.',
      ].join('\n'),
      ctaLabel: 'Explore Collection',
    },
    order_confirmation: {
      enabled: true,
      subject: 'Your Order Is Confirmed! – Bawa & Co. #{{orderNumber}}',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'Thank you for choosing Bawa & Co.!',
        '',
        "We're pleased to inform you that your order has been successfully placed and recorded with our atelier.",
        '',
        'We will share updates as your jewellery is carefully inspected, gift-wrapped, and prepared for dispatch.',
        '',
        'With warmth,',
        'Team Bawa & Co.',
        'Elegance in Every Detail.',
      ].join('\n'),
      ctaLabel: 'Track Your Order',
    },
    payment_confirmation: {
      enabled: true,
      subject: 'Payment Received Successfully – Bawa & Co.',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'We have safely received and verified your payment for order #{{orderNumber}}.',
        '',
        'Your handcrafted pieces are now cleared for preparation at the Bawa & Co. – Maison Aurelle atelier.',
        '',
        'Thank you for your trust and patronage.',
        '',
        'With gratitude,',
        'Team Bawa & Co.',
        'Elegance in Every Detail.',
      ].join('\n'),
      ctaLabel: 'View Invoice / Account',
    },
    order_processing: {
      enabled: true,
      subject: 'Your Bawa & Co. Jewellery Is Being Prepared!',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'Our artisans and quality team have started preparing your order #{{orderNumber}}.',
        '',
        'Each piece is inspected closely for finish, setting, clasp integrity, and polish before entering our signature Maison Aurelle packaging.',
        '',
        'We will notify you again once your parcel is beautifully packed.',
        '',
        'With care,',
        'Team Bawa & Co.',
        'Elegance in Every Detail.',
      ].join('\n'),
      ctaLabel: 'View Order Status',
    },
    order_packed: {
      enabled: true,
      subject: 'Your Bawa & Co. Parcel Is Beautifully Packed!',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'Your Bawa & Co. order #{{orderNumber}} has passed our final quality check and is now safely nestled in our signature protective packaging.',
        '',
        'It is awaiting handover to our courier partner and will be on its way shortly.',
        '',
        'With warmth,',
        'Team Bawa & Co.',
        'Elegance in Every Detail.',
      ].join('\n'),
      ctaLabel: 'Track Order Status',
    },
    order_dispatched: {
      enabled: true,
      subject: 'Your Bawa & Co. Order Is On Its Way!',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'Wonderful news — your Bawa & Co. order #{{orderNumber}} has been dispatched from our atelier and handed over to our courier partner.',
        '',
        'You can follow your parcel journey directly using the tracking button below.',
        '',
        'With excitement,',
        'Team Bawa & Co.',
        'Elegance in Every Detail.',
      ].join('\n'),
      ctaLabel: 'Track Your Parcel',
    },
    out_for_delivery: {
      enabled: true,
      subject: 'Your Bawa & Co. Parcel Is Almost There!',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'Your handcrafted Bawa & Co. order #{{orderNumber}} is confirmed out for delivery.',
        '',
        'Please keep your phone reachable so our courier partner can hand your parcel to you safely.',
        '',
        'With love,',
        'Team Bawa & Co.',
        'Elegance in Every Detail.',
      ].join('\n'),
      ctaLabel: 'Live Tracking',
    },
    order_delivered: {
      enabled: true,
      subject: 'Delivered with Love! Thank You for Choosing Bawa & Co.',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'Your Bawa & Co. order #{{orderNumber}} has been delivered!',
        '',
        'We hope your jewellery brings radiance, joy, and timeless grace to your special moments.',
        '',
        'If you have a moment, we would be honoured to hear about your experience with the piece, packaging, and delivery.',
        '',
        'With love,',
        'Team Bawa & Co.',
        'Elegance in Every Detail.',
      ].join('\n'),
      ctaLabel: 'SHARE YOUR EXPERIENCE',
    },
    feedback_followup: {
      enabled: true,
      subject: 'We Would Love to Hear From You – Bawa & Co. #{{orderNumber}}',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'A few days ago, your Bawa & Co. order #{{orderNumber}} arrived at your doorstep.',
        '',
        'Every impression matters to us. If you have a minute, please share your thoughts on the craftsmanship, packaging, and delivery so we can continue perfecting the Maison Aurelle experience.',
        '',
        'With gratitude,',
        'Team Bawa & Co.',
        'Elegance in Every Detail.',
      ].join('\n'),
      ctaLabel: 'Share Your Feedback',
    },
    review_request: {
      enabled: true,
      subject: 'How did you find your Bawa & Co. piece? (#{{orderNumber}})',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'Your handcrafted jewellery from order #{{orderNumber}} has reached you! We hope you love wearing it.',
        '',
        'We would love your honest review in English or Hinglish using the direct product link below (takes less than a minute, and you can also attach worn photographs).',
        '',
        'As a small token of gratitude, every verified customer review receives a personal appreciation code — regardless of star rating.',
        '',
        'With warmth,',
        'Team Bawa & Co.',
      ].join('\n'),
      ctaLabel: 'Review Your Piece',
    },
    review_reminder: {
      enabled: true,
      subject: 'A gentle reminder to share your thoughts – Bawa & Co. #{{orderNumber}}',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'Just a polite one-time note in case our earlier message slipped past your inbox.',
        '',
        'Whenever you have a minute, your genuine feedback on order #{{orderNumber}} helps our artisans and fellow shoppers choose with confidence — with an instant thank-you voucher for every verified review.',
        '',
        'With love,',
        'Team Bawa & Co.',
      ].join('\n'),
      ctaLabel: 'Leave Honest Review',
    },
    lunchtime_checkin: {
      enabled: true,
      subject: 'Hope your day feels good, {{customerName}} — a calm lunch break note',
      bodyText: [
        'Hi {{customerName}},',
        '',
        'How are you feeling today? Taking a short pause between 2 and 3 PM always helps reset the mood.',
        '',
        'If you have two quiet minutes over lunch, feel free to scroll through our newest personalized, customizable handmade jhumkas — crafted 100% by women artisans across Punjab and Gujarat.',
        '',
        'No rush, just sending warmth your way.',
        '',
        'Warmly,',
        'Team Bawa & Co.',
        'Maison Aurelle',
      ].join('\n'),
      ctaLabel: 'Browse Over Lunch',
    },
    festival_wishes: {
      enabled: true,
      subject: 'Happy {{festivalName}} from Ankush Kumar Bawa — Bawa & Co.',
      bodyText: [
        'Dear {{customerName}},',
        '',
        'Wishing you and your family a joyful, bright, and peaceful {{festivalName}}.',
        '',
        'Thank you for celebrating traditions with us and supporting 100% women-led handmade craft.',
        '',
        'Warm regards,',
        'Ankush Kumar Bawa',
        'CEO, Bawa & Co.',
      ].join('\n'),
      ctaLabel: 'Explore Festive Edit',
    },
  },
};

export interface CustomerFeedbackRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  overallRating: number;
  productQualityRating: number;
  packagingRating: number;
  deliveryRating: number;
  lovedMost: string;
  suggestions: string;
  photoUrl?: string;
  publishConsent: boolean;
  moderationStatus: 'pending' | 'approved' | 'archived';
  publishedReviewId?: string;
  createdAtIso: string;
  createdAt?: Timestamp | null;
}

// ============================================================================
// Customer Loyalty, 30-Day Retention & Birthday Rewards Types
// ============================================================================

export type LoyaltyChannel = 'whatsapp' | 'email';

export type LoyaltyDeliveryStatus =
  | 'queued'
  | 'accepted'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed'
  | 'skipped'
  | 'not_configured';

export type LoyaltyProvider = 'meta_whatsapp' | 'resend' | 'smtp' | 'none';

export interface CustomerProfileRecord {
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  dateOfBirth: string; // YYYY-MM-DD or ''
  dobConsentAcknowledged: boolean;
  welcomeEmailSent: boolean;
  marketingOptOut: boolean;
  whatsappMarketingConsent: boolean;
  emailMarketingConsent: boolean;
  consentUpdatedAtIso: string;
  lastOrderAtIso: string;
  isRegisteredAccount: boolean;
}

export interface LoyaltySettings {
  retentionEnabled: boolean;
  retentionDays: number;
  retentionDiscountPercent: number;
  retentionExpiryDays: number;
  retentionMinSubtotal: number;
  retentionWhatsAppTemplate: string;
  birthdayEnabled: boolean;
  birthdayDiscountPercent: number;
  birthdayExpiryDays: number;
  birthdayMinSubtotal: number;
  birthdaySingleProductOnly: boolean;
  birthdayWhatsAppTemplate: string;
  allowCouponStacking: boolean;
  websiteUrl: string;
  updatedBy?: string;
  updatedAtIso?: string;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_LOYALTY_SETTINGS: LoyaltySettings = {
  retentionEnabled: true,
  retentionDays: 30,
  retentionDiscountPercent: 10,
  retentionExpiryDays: 14,
  retentionMinSubtotal: 0,
  retentionWhatsAppTemplate: 'bawa_retention_10',
  birthdayEnabled: true,
  birthdayDiscountPercent: 20,
  birthdayExpiryDays: 7,
  birthdayMinSubtotal: 0,
  birthdaySingleProductOnly: true,
  birthdayWhatsAppTemplate: 'bawa_birthday_20',
  allowCouponStacking: false,
  websiteUrl: 'https://bawaco.in',
};

export interface LoyaltyLogRecord {
  id: string;
  campaignKey: string;
  campaignType: 'retention_30d' | 'birthday_20' | 'manual';
  customerId: string;
  customerName: string;
  channel: LoyaltyChannel;
  recipient: string;
  couponCode: string;
  status: LoyaltyDeliveryStatus;
  provider: LoyaltyProvider;
  providerMessageId: string;
  attempts: number;
  errorReason: string;
  createdAtIso: string;
  updatedAtIso: string;
  createdAt?: Timestamp | null;
}

export interface LoyaltyProviderReadiness {
  whatsappConfigured: boolean;
  whatsappPhoneIdSet: boolean;
  whatsappWebhookVerifySet: boolean;
  whatsappAppSecretSet: boolean;
  retentionTemplateName: string;
  birthdayTemplateName: string;
  resendConfigured: boolean;
  smtpConfigured: boolean;
  emailProvider: 'resend' | 'smtp' | 'none';
  emailFrom: string;
  cronSecretConfigured: boolean;
  unsubscribeSecretConfigured: boolean;
}



/**
 * BAWA & CO. – MAISON AURELLE
 * Luxury Responsive HTML & Plain-Text Email Template Engine (Server-side)
 *
 * Security notes:
 * - Every dynamic placeholder value is HTML-escaped before insertion.
 * - Every URL is strictly sanitized to http:// or https:// only.
 * - Templates support safe admin overrides via {{placeholder}} tokens.
 */

export type ServerEmailEventKey =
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
  | 'festival_wishes'
  | 'test_ping';

export interface EmailTemplateVars {
  customerName?: string;
  customerEmail?: string;
  orderNumber?: string;
  orderDate?: string;
  orderTotal?: string | number;
  itemsSummary?: string;
  productName?: string;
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
  reviewUrl?: string;
  rewardNote?: string;
  siteUrl?: string;
  accountUrl?: string;
  supportEmail?: string;
  supportPhone?: string;
  unsubscribeNote?: string;
  festivalName?: string;
}

export interface EmailTemplateOverride {
  subject?: string;
  bodyText?: string;
  ctaLabel?: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function escapeEmailHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeEmailUrl(raw: string | undefined, fallback = ''): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function formatInrSafe(val: string | number | undefined): string {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `₹${Math.round(val).toLocaleString('en-IN')}`;
  }
  const str = String(val).trim();
  if (!str) return '';
  const num = Number(str.replace(/[^\d.]/g, ''));
  if (Number.isFinite(num) && /^\d+(\.\d+)?$/.test(str)) {
    return `₹${Math.round(num).toLocaleString('en-IN')}`;
  }
  return str;
}

interface TemplateDefinition {
  kicker: string;
  heading: string;
  defaultSubject: string;
  defaultBody: string;
  ctaLabel?: string;
  ctaUrlKey?: 'siteUrl' | 'accountUrl' | 'trackingUrl' | 'invoiceUrl' | 'feedbackUrl' | 'reviewUrl';
  secondaryCtaLabel?: string;
  secondaryCtaUrlKey?: 'siteUrl' | 'accountUrl' | 'trackingUrl' | 'invoiceUrl' | 'feedbackUrl' | 'reviewUrl';
  showDetailsBox?: (v: NormalizedVars) => Array<{ label: string; value: string }>;
  isOptionalMarketing?: boolean;
}

interface NormalizedVars {
  customerName: string;
  customerEmail: string;
  orderNumber: string;
  orderDate: string;
  orderTotal: string;
  itemsSummary: string;
  productName: string;
  paymentStatus: string;
  paymentMethod: string;
  paymentRef: string;
  invoiceNumber: string;
  invoiceUrl: string;
  courierName: string;
  awbNumber: string;
  dispatchDate: string;
  deliveryDate: string;
  trackingUrl: string;
  deliveryAddress: string;
  feedbackUrl: string;
  reviewUrl: string;
  rewardNote: string;
  siteUrl: string;
  accountUrl: string;
  supportEmail: string;
  supportPhone: string;
  logoUrl: string;
  unsubscribeNote: string;
  festivalName: string;
}

function interpolateText(template: string, vars: NormalizedVars): string {
  const map: Record<string, string> = {
    customerName: vars.customerName,
    customerEmail: vars.customerEmail,
    orderNumber: vars.orderNumber,
    orderId: vars.orderNumber,
    orderDate: vars.orderDate,
    orderTotal: vars.orderTotal,
    itemsSummary: vars.itemsSummary,
    productName: vars.productName,
    paymentStatus: vars.paymentStatus,
    paymentMethod: vars.paymentMethod,
    paymentRef: vars.paymentRef,
    invoiceNumber: vars.invoiceNumber,
    courierName: vars.courierName,
    awbNumber: vars.awbNumber,
    dispatchDate: vars.dispatchDate,
    deliveryDate: vars.deliveryDate,
    deliveryAddress: vars.deliveryAddress,
    supportEmail: vars.supportEmail,
    supportPhone: vars.supportPhone,
    siteUrl: vars.siteUrl,
    accountUrl: vars.accountUrl,
    trackingUrl: vars.trackingUrl,
    invoiceUrl: vars.invoiceUrl,
    feedbackUrl: vars.feedbackUrl,
    reviewUrl: vars.reviewUrl,
    rewardNote: vars.rewardNote,
    festivalName: vars.festivalName,
  };
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) =>
    Object.prototype.hasOwnProperty.call(map, key) ? map[key] : ''
  );
}

const DEFAULT_TEMPLATES: Record<ServerEmailEventKey, TemplateDefinition> = {
  customer_welcome: {
    kicker: 'Welcome to the Maison',
    heading: 'A Warm Welcome to Bawa & Co.',
    defaultSubject: 'Welcome to the World of Bawa & Co.!',
    defaultBody: [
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
    ctaUrlKey: 'siteUrl',
    secondaryCtaLabel: 'My Account',
    secondaryCtaUrlKey: 'accountUrl',
  },
  order_confirmation: {
    kicker: 'Order Confirmation',
    heading: 'Your Order Is Confirmed',
    defaultSubject: 'Your Order Is Confirmed! – Bawa & Co. #{{orderNumber}}',
    defaultBody: [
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
    ctaUrlKey: 'trackingUrl',
    showDetailsBox: (v) =>
      [
        { label: 'Order ID', value: v.orderNumber },
        { label: 'Order Date', value: v.orderDate },
        { label: 'Items', value: v.itemsSummary },
        { label: 'Order Total', value: v.orderTotal },
        { label: 'Payment Status', value: v.paymentStatus || 'Pending Confirmation' },
        { label: 'Payment Method', value: v.paymentMethod },
        { label: 'Delivery Address', value: v.deliveryAddress },
      ].filter((r) => Boolean(r.value)),
  },
  payment_confirmation: {
    kicker: 'Payment Receipt',
    heading: 'Payment Received Successfully',
    defaultSubject: 'Payment Received Successfully – Bawa & Co.',
    defaultBody: [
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
    ctaUrlKey: 'invoiceUrl',
    secondaryCtaLabel: 'Track Order',
    secondaryCtaUrlKey: 'trackingUrl',
    showDetailsBox: (v) =>
      [
        { label: 'Order ID', value: v.orderNumber },
        { label: 'Amount Paid', value: v.orderTotal },
        { label: 'Payment Method', value: v.paymentMethod },
        { label: 'Transaction Reference', value: v.paymentRef },
        { label: 'Payment Date', value: v.orderDate },
        { label: 'Invoice Number', value: v.invoiceNumber },
      ].filter((r) => Boolean(r.value)),
  },
  order_processing: {
    kicker: 'In Preparation',
    heading: 'Your Jewellery Is Being Prepared',
    defaultSubject: 'Your Bawa & Co. Jewellery Is Being Prepared!',
    defaultBody: [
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
    ctaUrlKey: 'trackingUrl',
    showDetailsBox: (v) =>
      [
        { label: 'Order ID', value: v.orderNumber },
        { label: 'Items', value: v.itemsSummary },
        { label: 'Status', value: 'Being Prepared & Quality Checked' },
      ].filter((r) => Boolean(r.value)),
  },
  order_packed: {
    kicker: 'Ready for Courier',
    heading: 'Your Parcel Is Beautifully Packed',
    defaultSubject: 'Your Bawa & Co. Parcel Is Beautifully Packed!',
    defaultBody: [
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
    ctaUrlKey: 'trackingUrl',
    showDetailsBox: (v) =>
      [
        { label: 'Order ID', value: v.orderNumber },
        { label: 'Items', value: v.itemsSummary },
        { label: 'Status', value: 'Packed & Ready for Dispatch' },
      ].filter((r) => Boolean(r.value)),
  },
  order_dispatched: {
    kicker: 'Parcel Dispatched',
    heading: 'Your Order Is On Its Way',
    defaultSubject: 'Your Bawa & Co. Order Is On Its Way!',
    defaultBody: [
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
    ctaUrlKey: 'trackingUrl',
    showDetailsBox: (v) =>
      [
        { label: 'Order ID', value: v.orderNumber },
        { label: 'Courier Partner', value: v.courierName },
        { label: 'AWB / Tracking No.', value: v.awbNumber },
        { label: 'Dispatch Date', value: v.dispatchDate },
        { label: 'Delivery Address', value: v.deliveryAddress },
      ].filter((r) => Boolean(r.value)),
  },
  out_for_delivery: {
    kicker: 'Arriving Today',
    heading: 'Your Parcel Is Almost There',
    defaultSubject: 'Your Bawa & Co. Parcel Is Almost There!',
    defaultBody: [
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
    ctaUrlKey: 'trackingUrl',
    showDetailsBox: (v) =>
      [
        { label: 'Order ID', value: v.orderNumber },
        { label: 'Courier Partner', value: v.courierName },
        { label: 'AWB / Tracking No.', value: v.awbNumber },
        { label: 'Delivery Address', value: v.deliveryAddress },
      ].filter((r) => Boolean(r.value)),
  },
  order_delivered: {
    kicker: 'Delivered with Love',
    heading: 'Thank You for Choosing Bawa & Co.',
    defaultSubject: 'Delivered with Love! Thank You for Choosing Bawa & Co.',
    defaultBody: [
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
    ctaUrlKey: 'feedbackUrl',
    secondaryCtaLabel: 'Visit Boutique',
    secondaryCtaUrlKey: 'siteUrl',
    showDetailsBox: (v) =>
      [
        { label: 'Order ID', value: v.orderNumber },
        { label: 'Delivered On', value: v.deliveryDate },
        { label: 'Items', value: v.itemsSummary },
      ].filter((r) => Boolean(r.value)),
  },
  feedback_followup: {
    kicker: 'A Gentle Note',
    heading: 'How Do You Love Your Bawa & Co. Piece?',
    defaultSubject: 'We Would Love to Hear From You – Bawa & Co. #{{orderNumber}}',
    defaultBody: [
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
    ctaUrlKey: 'feedbackUrl',
    showDetailsBox: (v) =>
      [
        { label: 'Order ID', value: v.orderNumber },
        { label: 'Delivered On', value: v.deliveryDate },
      ].filter((r) => Boolean(r.value)),
    isOptionalMarketing: true,
  },
  review_request: {
    kicker: 'Your Honest Impressions',
    heading: 'How Do You Love Your New Piece?',
    defaultSubject: 'How did you find your {{productName}}? – Bawa & Co. #{{orderNumber}}',
    defaultBody: [
      'Dear {{customerName}},',
      '',
      'Your Bawa & Co. piece ({{productName}}) from order #{{orderNumber}} was delivered safely.',
      '',
      'We would be delighted to hear your honest experience — whether in English or Hinglish — along with photos of how you styled it.',
      '',
      '{{rewardNote}}',
      '',
      'With love,',
      'Team Bawa & Co.',
      'Elegance in Every Detail.',
    ].join('\n'),
    ctaLabel: 'Write Product Review',
    ctaUrlKey: 'reviewUrl',
    secondaryCtaLabel: 'General Feedback',
    secondaryCtaUrlKey: 'feedbackUrl',
    showDetailsBox: (v) =>
      [
        { label: 'Order ID', value: v.orderNumber },
        { label: 'Jewellery Piece', value: v.productName },
        { label: 'Delivered On', value: v.deliveryDate },
      ].filter((r) => Boolean(r.value)),
    isOptionalMarketing: true,
  },
  review_reminder: {
    kicker: 'One Polite Reminder',
    heading: 'Share Your Honest Review',
    defaultSubject: 'Gentle reminder to review {{productName}} – Bawa & Co. #{{orderNumber}}',
    defaultBody: [
      'Dear {{customerName}},',
      '',
      'Just one polite reminder in case our previous note slipped past your inbox.',
      '',
      'Your candid feedback on {{productName}} (in English or Hinglish, with or without photos) helps fellow jewellery lovers choose with confidence.',
      '',
      '{{rewardNote}}',
      '',
      'With gratitude,',
      'Team Bawa & Co.',
      'Elegance in Every Detail.',
    ].join('\n'),
    ctaLabel: 'Leave Honest Review',
    ctaUrlKey: 'reviewUrl',
    showDetailsBox: (v) =>
      [
        { label: 'Order ID', value: v.orderNumber },
        { label: 'Jewellery Piece', value: v.productName },
      ].filter((r) => Boolean(r.value)),
    isOptionalMarketing: true,
  },
  lunchtime_checkin: {
    kicker: '2–3 PM Afternoon Pause',
    heading: 'Lunch Break, Thoda Sukoon',
    defaultSubject: 'Hope your day feels good, {{customerName}} — a calm lunch break note',
    defaultBody: [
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
    ctaUrlKey: 'siteUrl',
    isOptionalMarketing: true,
  },
  festival_wishes: {
    kicker: 'Festive Greetings',
    heading: 'Warm {{festivalName}} Wishes',
    defaultSubject: 'Happy {{festivalName}} from Ankush Kumar Bawa — Bawa & Co.',
    defaultBody: [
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
    ctaUrlKey: 'siteUrl',
    isOptionalMarketing: true,
  },
  test_ping: {
    kicker: 'Configuration Test',
    heading: 'Bawa & Co. Email Service Verified',
    defaultSubject: 'Test Email – Bawa & Co. Customer Communication Centre',
    defaultBody: [
      'Dear {{customerName}},',
      '',
      'This is a live test message from the BAWA & CO. – MAISON AURELLE Customer Communication Centre.',
      '',
      'Your official brand template, responsive layout, sender identity, and email transport are working as expected.',
      '',
      'Warm regards,',
      'Team Bawa & Co.',
      'Elegance in Every Detail.',
    ].join('\n'),
    ctaLabel: 'Visit Bawa & Co.',
    ctaUrlKey: 'siteUrl',
  },
};

export function renderCustomerEmail(
  event: ServerEmailEventKey,
  rawVars: EmailTemplateVars,
  override?: EmailTemplateOverride
): RenderedEmail {
  const def = DEFAULT_TEMPLATES[event];
  const fallbackSiteUrl = sanitizeEmailUrl(process.env.PUBLIC_APP_URL || process.env.APP_URL, 'https://bawa.co');
  const siteUrl = sanitizeEmailUrl(rawVars.siteUrl, fallbackSiteUrl);
  const logoUrl = `${siteUrl.replace(/\/$/, '')}/apple-touch-icon.png`;

  const orderNumber = String(rawVars.orderNumber || '').trim().slice(0, 32);
  const customerName = String(rawVars.customerName || 'Valued Client').trim().slice(0, 80);

  const defaultTrackingUrl = orderNumber
    ? `${siteUrl.replace(/\/$/, '')}/#track?order=${encodeURIComponent(orderNumber)}`
    : `${siteUrl.replace(/\/$/, '')}/#track`;
  const defaultFeedbackUrl = orderNumber
    ? `${siteUrl.replace(/\/$/, '')}/#feedback?order=${encodeURIComponent(orderNumber)}&name=${encodeURIComponent(customerName)}`
    : `${siteUrl.replace(/\/$/, '')}/#feedback`;

  const feedbackUrl = sanitizeEmailUrl(rawVars.feedbackUrl, defaultFeedbackUrl);
  const normalized: NormalizedVars = {
    customerName,
    customerEmail: String(rawVars.customerEmail || '').trim().slice(0, 120),
    orderNumber,
    orderDate: String(rawVars.orderDate || new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })).trim().slice(0, 60),
    orderTotal: formatInrSafe(rawVars.orderTotal),
    itemsSummary: String(rawVars.itemsSummary || '').trim().slice(0, 500),
    productName: String(rawVars.productName || 'Bawa & Co. Jewellery').trim().slice(0, 100),
    paymentStatus: String(rawVars.paymentStatus || '').trim().slice(0, 60),
    paymentMethod: String(rawVars.paymentMethod || '').trim().slice(0, 60),
    paymentRef: String(rawVars.paymentRef || '').trim().slice(0, 80),
    invoiceNumber: String(rawVars.invoiceNumber || '').trim().slice(0, 60),
    invoiceUrl: sanitizeEmailUrl(rawVars.invoiceUrl, `${siteUrl.replace(/\/$/, '')}/#orders`),
    courierName: String(rawVars.courierName || '').trim().slice(0, 80),
    awbNumber: String(rawVars.awbNumber || '').trim().slice(0, 60),
    dispatchDate: String(rawVars.dispatchDate || '').trim().slice(0, 60),
    deliveryDate: String(rawVars.deliveryDate || '').trim().slice(0, 60),
    trackingUrl: sanitizeEmailUrl(rawVars.trackingUrl, defaultTrackingUrl),
    deliveryAddress: String(rawVars.deliveryAddress || '').trim().slice(0, 320),
    feedbackUrl,
    reviewUrl: sanitizeEmailUrl(rawVars.reviewUrl, feedbackUrl),
    rewardNote: String(
      rawVars.rewardNote ||
        'Every verified review receives an instant thank-you appreciation code regardless of star rating.'
    )
      .trim()
      .slice(0, 240),
    siteUrl,
    accountUrl: sanitizeEmailUrl(rawVars.accountUrl, `${siteUrl.replace(/\/$/, '')}/#account`),
    supportEmail: String(rawVars.supportEmail || process.env.EMAIL_REPLY_TO || process.env.EMAIL_FROM || 'care@bawa.co').trim().slice(0, 120),
    supportPhone: String(rawVars.supportPhone || '+91 7696667410').trim().slice(0, 32),
    logoUrl,
    unsubscribeNote:
      String(rawVars.unsubscribeNote || '').trim() ||
      (def.isOptionalMarketing
        ? 'You received this optional Bawa & Co. note as a valued patron. Reply to opt out of future check-ins or festive wishes.'
        : 'This is a transactional service email regarding your Bawa & Co. account or order.'),
    festivalName: String(rawVars.festivalName || 'Festive Season').trim().slice(0, 60),
  };

  const subjectRaw = override?.subject?.trim() || def.defaultSubject;
  const bodyRaw = override?.bodyText?.trim() || def.defaultBody;
  const subject = interpolateText(subjectRaw, normalized).replace(/[\r\n]+/g, ' ').trim();
  const bodyText = interpolateText(bodyRaw, normalized);

  const paragraphsHtml = bodyText
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const inner = block
        .split('\n')
        .map((line) => escapeEmailHtml(line))
        .join('<br/>');
      return `<p style="margin:0 0 15px;font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.72;color:#2E2623;">${inner}</p>`;
    })
    .join('\n');

  const detailsRows = def.showDetailsBox ? def.showDetailsBox(normalized) : [];
  const detailsBoxHtml =
    detailsRows.length > 0
      ? `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;background-color:#FBF8F3;border:1px solid #DCD4C7;border-left:3px solid #5C1D24;">
        <tr>
          <td style="padding:18px 22px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
              ${detailsRows
                .map(
                  (row, idx) => `
                <tr>
                  <td style="padding:6px 0;${idx > 0 ? 'border-top:1px solid #EAE3D7;' : ''}font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#7A6B5D;width:38%;vertical-align:top;">${escapeEmailHtml(row.label)}</td>
                  <td style="padding:6px 0 6px 12px;${idx > 0 ? 'border-top:1px solid #EAE3D7;' : ''}font-family:Georgia,'Times New Roman',serif;font-size:14px;color:#1D1917;font-weight:normal;vertical-align:top;word-break:break-word;">${escapeEmailHtml(row.value)}</td>
                </tr>`
                )
                .join('')}
            </table>
          </td>
        </tr>
      </table>`
      : '';

  const primaryUrl = def.ctaUrlKey ? normalized[def.ctaUrlKey] : '';
  const primaryLabel = (override?.ctaLabel?.trim() || def.ctaLabel || '').trim();
  const secondaryUrl = def.secondaryCtaUrlKey ? normalized[def.secondaryCtaUrlKey] : '';
  const secondaryLabel = def.secondaryCtaLabel || '';

  const ctaHtml =
    primaryUrl && primaryLabel
      ? `
      <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:26px auto 12px;">
        <tr>
          <td align="center" style="background-color:#5C1D24;border:1px solid #5C1D24;">
            <a href="${escapeEmailHtml(primaryUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#F8F2E7;text-decoration:none;font-weight:600;">${escapeEmailHtml(primaryLabel)}</a>
          </td>
          ${
            secondaryUrl && secondaryLabel
              ? `<td style="width:12px;"></td>
                 <td align="center" style="background-color:#FFFFFF;border:1px solid #8A6D3B;">
                   <a href="${escapeEmailHtml(secondaryUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 22px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#5C1D24;text-decoration:none;font-weight:600;">${escapeEmailHtml(secondaryLabel)}</a>
                 </td>`
              : ''
          }
        </tr>
      </table>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>${escapeEmailHtml(subject)}</title>
  <style>
    @media only screen and (max-width: 600px) {
      .email-container { width: 100% !important; }
      .email-pad { padding: 26px 20px !important; }
      .email-title { font-size: 24px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#F8F2E7;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F8F2E7;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" class="email-container" width="600" cellspacing="0" cellpadding="0" border="0" style="width:600px;max-width:600px;background-color:#FFFFFF;border:1px solid #CFCBC4;">
          <!-- Top Burgundy Band -->
          <tr>
            <td style="background-color:#5C1D24;height:5px;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <!-- Official Header -->
          <tr>
            <td align="center" style="padding:32px 36px 22px;background-color:#FAF6EE;border-bottom:1px solid #E2D9CB;">
              <img src="${escapeEmailHtml(normalized.logoUrl)}" alt="BAWA &amp; CO." width="68" height="68" style="display:block;width:68px;height:68px;border:1px solid #CFCBC4;background-color:#F8F2E7;margin:0 auto 14px;" />
              <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:22px;letter-spacing:0.24em;color:#1D1917;text-transform:uppercase;">BAWA &amp; CO.</p>
              <p style="margin:5px 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:10px;letter-spacing:0.3em;color:#5C1D24;text-transform:uppercase;">MAISON AURELLE</p>
              <p style="margin:6px 0 0;font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:12px;color:#8A6D3B;">Elegance in Every Detail</p>
            </td>
          </tr>
          <!-- Main Body -->
          <tr>
            <td class="email-pad" style="padding:36px 40px 28px;background-color:#FFFFFF;">
              <p style="margin:0 0 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:10px;letter-spacing:0.24em;text-transform:uppercase;color:#8A6D3B;text-align:center;">${escapeEmailHtml(def.kicker)}</p>
              <h1 class="email-title" style="margin:0 0 22px;font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1.25;font-weight:normal;color:#5C1D24;text-align:center;">${escapeEmailHtml(interpolateText(def.heading, normalized))}</h1>
              <div style="width:48px;height:1px;background-color:#8A6D3B;margin:0 auto 24px;"></div>
              ${paragraphsHtml}
              ${detailsBoxHtml}
              ${ctaHtml}
              ${
                primaryUrl
                  ? `<p style="margin:14px 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;color:#7A6B5D;text-align:center;word-break:break-all;">If the button doesn&rsquo;t open, visit: <a href="${escapeEmailHtml(primaryUrl)}" style="color:#5C1D24;text-decoration:underline;">${escapeEmailHtml(primaryUrl)}</a></p>`
                  : ''
              }
            </td>
          </tr>
          <!-- Support Footer -->
          <tr>
            <td style="padding:24px 36px 28px;background-color:#F8F2E7;border-top:1px solid #CFCBC4;text-align:center;">
              <p style="margin:0 0 6px;font-family:Georgia,'Times New Roman',serif;font-size:13px;color:#5C1D24;letter-spacing:0.06em;">Customer Concierge</p>
              <p style="margin:0 0 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;color:#5A554E;">
                Email: <a href="mailto:${escapeEmailHtml(normalized.supportEmail)}" style="color:#5C1D24;text-decoration:none;">${escapeEmailHtml(normalized.supportEmail)}</a>
                &nbsp;&middot;&nbsp;
                WhatsApp / Call: <span style="color:#1D1917;">${escapeEmailHtml(normalized.supportPhone)}</span>
              </p>
              <p style="margin:0 0 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;color:#7A6B5D;">
                <a href="${escapeEmailHtml(normalized.siteUrl)}" style="color:#8A6D3B;text-decoration:none;letter-spacing:0.08em;text-transform:uppercase;">Boutique</a>
                &nbsp;&bull;&nbsp;
                <a href="${escapeEmailHtml(normalized.accountUrl)}" style="color:#8A6D3B;text-decoration:none;letter-spacing:0.08em;text-transform:uppercase;">My Account</a>
                &nbsp;&bull;&nbsp;
                <a href="${escapeEmailHtml(normalized.trackingUrl)}" style="color:#8A6D3B;text-decoration:none;letter-spacing:0.08em;text-transform:uppercase;">Track Order</a>
              </p>
              <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:10px;line-height:1.5;color:#8A8278;">
                ${escapeEmailHtml(normalized.unsubscribeNote)}<br/>
                &copy; ${new Date().getFullYear()} BAWA &amp; CO. &ndash; MAISON AURELLE. Elegance in Every Detail.
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#8A6D3B;height:3px;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const detailsPlain =
    detailsRows.length > 0
      ? `\n${detailsRows.map((r) => `- ${r.label}: ${r.value}`).join('\n')}\n`
      : '';
  const ctaPlain =
    primaryUrl && primaryLabel ? `\n${primaryLabel}: ${primaryUrl}\n` : '';

  const text = [
    'BAWA & CO. – MAISON AURELLE',
    'Elegance in Every Detail',
    '----------------------------------------',
    '',
    interpolateText(def.heading, normalized).toUpperCase(),
    '',
    bodyText,
    detailsPlain,
    ctaPlain,
    '----------------------------------------',
    `Customer Concierge: ${normalized.supportEmail} | ${normalized.supportPhone}`,
    `Website: ${normalized.siteUrl}`,
    `Account: ${normalized.accountUrl}`,
    '',
    normalized.unsubscribeNote,
  ]
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { subject, html, text };
}

export const SERVER_EMAIL_EVENTS: ServerEmailEventKey[] = Object.keys(
  DEFAULT_TEMPLATES
) as ServerEmailEventKey[];

export function getDefaultTemplateCopy(event: ServerEmailEventKey): {
  subject: string;
  bodyText: string;
} {
  const def = DEFAULT_TEMPLATES[event];
  return { subject: def.defaultSubject, bodyText: def.defaultBody };
}

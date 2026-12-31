import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import { GoogleGenAI } from '@google/genai';
import { validateOrderForRazorpay } from './functions/api/payments/razorpay/_validateOrder.ts';
import {
  renderCustomerEmail,
  SERVER_EMAIL_EVENTS,
  type EmailTemplateOverride,
  type EmailTemplateVars,
  type ServerEmailEventKey,
} from './serverEmailTemplates.ts';
import {
  generateLoyaltyCouponCode,
  getIstDateParts,
  getLoyaltyProviderReadiness,
  hmacSha256Hex,
  constantTimeEqualHex,
  constantTimeEqualString,
  isBirthdayTodayIst,
  isEligibleForRetention,
  markEmailUnsubscribed,
  normalizeEmail,
  recordWhatsAppStatusUpdate,
  sendLoyaltyEmailMessage,
  sendWhatsAppTemplateMessage,
  validateAndCalculateCoupon,
  verifyAdminOrCronAuth,
  verifyUnsubscribeToken,
  type CouponCartItem,
  type LoyaltyCampaignSendOutcome,
  type LoyaltyCampaignType,
  type LoyaltyCouponPayload,
  type LoyaltyCustomerInput,
  type LoyaltyEnv,
} from './functions/api/loyalty/_loyaltyShared.ts';

function getLoyaltyEnvFromProcess(): LoyaltyEnv {
  return {
    WHATSAPP_TOKEN: process.env.WHATSAPP_TOKEN,
    WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID,
    WHATSAPP_TEMPLATE_LANG: process.env.WHATSAPP_TEMPLATE_LANG,
    WHATSAPP_VERIFY_TOKEN: process.env.WHATSAPP_VERIFY_TOKEN,
    WHATSAPP_APP_SECRET: process.env.WHATSAPP_APP_SECRET,
    WHATSAPP_RETENTION_TEMPLATE: process.env.WHATSAPP_RETENTION_TEMPLATE,
    WHATSAPP_BIRTHDAY_TEMPLATE: process.env.WHATSAPP_BIRTHDAY_TEMPLATE,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    EMAIL_SENDER_NAME: process.env.EMAIL_SENDER_NAME,
    EMAIL_REPLY_TO: process.env.EMAIL_REPLY_TO,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    PUBLIC_APP_URL: process.env.PUBLIC_APP_URL || process.env.APP_URL,
    LOYALTY_CRON_SECRET: process.env.LOYALTY_CRON_SECRET,
    LOYALTY_UNSUBSCRIBE_SECRET: process.env.LOYALTY_UNSUBSCRIBE_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
  };
}

function buildWebRequestFromExpress(req: Request, bodyOverride?: unknown): globalThis.Request {
  const host = String(req.headers.host || `localhost:${PORT}`);
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const fullUrl = `${proto}://${host}${req.originalUrl}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string') headers.set(k, v);
    else if (Array.isArray(v)) headers.set(k, v.join(', '));
  }
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  return new Request(fullUrl, {
    method: req.method,
    headers,
    body: hasBody ? JSON.stringify(bodyOverride ?? req.body ?? {}) : undefined,
  });
}

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');

const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
app.use('/uploads', express.static(uploadsDir, { maxAge: '7d', dotfiles: 'ignore' }));

// Capture raw body for Razorpay webhook HMAC verification
app.post(
  '/api/webhooks/razorpay',
  express.raw({ type: 'application/json', limit: '256kb' }),
  (req: Request, res: Response) => {
    const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      res.status(503).json({ received: false, error: 'Webhook secret not configured.' });
      return;
    }
    const signature = String(req.headers['x-razorpay-signature'] || '').trim();
    if (!/^[a-fA-F0-9]{64}$/.test(signature)) {
      res.status(400).json({ received: false, error: 'Missing or invalid signature.' });
      return;
    }
    const rawBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const expectedHex = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBuf)
      .digest('hex');
    const ok = crypto.timingSafeEqual(
      Buffer.from(expectedHex, 'hex'),
      Buffer.from(signature, 'hex')
    );
    if (!ok) {
      res.status(400).json({ received: false, error: 'Signature verification failed.' });
      return;
    }
    try {
      const event = JSON.parse(rawBuf.toString('utf8')) as { event?: string };
      console.log('Verified Razorpay webhook event:', String(event?.event || 'unknown'));
      res.json({ received: true });
    } catch {
      res.status(400).json({ received: false, error: 'Invalid JSON payload.' });
    }
  }
);

// In-memory store of verified Resend webhook delivery updates (bounded FIFO)
interface WebhookDeliveryUpdate {
  messageId: string;
  eventType: string;
  status: 'accepted' | 'delivered' | 'bounced' | 'failed';
  recipient: string;
  timestampIso: string;
  reason?: string;
}
const resendDeliveryUpdates = new Map<string, WebhookDeliveryUpdate>();

// Capture raw body for Resend (Svix) webhook signature verification
app.post(
  '/api/webhooks/resend',
  express.raw({ type: 'application/json', limit: '256kb' }),
  (req: Request, res: Response) => {
    const webhookSecret = (process.env.RESEND_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      res.status(503).json({ received: false, error: 'RESEND_WEBHOOK_SECRET not configured.' });
      return;
    }

    const rawBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const rawBody = rawBuf.toString('utf8');
    const svixId = String(req.headers['svix-id'] || '').trim();
    const svixTimestamp = String(req.headers['svix-timestamp'] || '').trim();
    const svixSignature = String(req.headers['svix-signature'] || '').trim();

    if (!svixId || !svixTimestamp || !svixSignature) {
      res.status(400).json({ received: false, error: 'Missing Svix webhook headers.' });
      return;
    }

    // Reject stale replays (>5 minutes)
    const tsSec = Number(svixTimestamp);
    if (!Number.isFinite(tsSec) || Math.abs(Date.now() / 1000 - tsSec) > 300) {
      res.status(400).json({ received: false, error: 'Stale or invalid webhook timestamp.' });
      return;
    }

    try {
      const secretBase64 = webhookSecret.startsWith('whsec_')
        ? webhookSecret.slice(6)
        : webhookSecret;
      const keyBytes = Buffer.from(secretBase64, 'base64');
      const signedPayload = `${svixId}.${svixTimestamp}.${rawBody}`;
      const expected = crypto.createHmac('sha256', keyBytes).update(signedPayload).digest('base64');
      const expectedBuf = Buffer.from(expected, 'utf8');

      const candidates = svixSignature
        .split(' ')
        .map((part) => part.trim())
        .filter((part) => part.startsWith('v1,'))
        .map((part) => part.slice(3));

      const matched = candidates.some((cand) => {
        const candBuf = Buffer.from(cand, 'utf8');
        return candBuf.length === expectedBuf.length && crypto.timingSafeEqual(candBuf, expectedBuf);
      });

      if (!matched) {
        res.status(400).json({ received: false, error: 'Webhook signature mismatch.' });
        return;
      }

      const payload = JSON.parse(rawBody) as {
        type?: string;
        created_at?: string;
        data?: { email_id?: string; to?: string[]; bounce?: { message?: string } };
      };
      const eventType = String(payload?.type || '');
      const messageId = String(payload?.data?.email_id || '').trim();
      const recipient = Array.isArray(payload?.data?.to) ? String(payload.data.to[0] || '') : '';

      let status: WebhookDeliveryUpdate['status'] | null = null;
      if (eventType === 'email.sent') status = 'accepted';
      else if (eventType === 'email.delivered') status = 'delivered';
      else if (eventType === 'email.bounced') status = 'bounced';
      else if (eventType === 'email.delivery_delayed' || eventType === 'email.complained') status = 'failed';

      if (messageId && status) {
        if (resendDeliveryUpdates.size >= 500) {
          const oldest = resendDeliveryUpdates.keys().next().value;
          if (oldest) resendDeliveryUpdates.delete(oldest);
        }
        resendDeliveryUpdates.set(messageId, {
          messageId,
          eventType,
          status,
          recipient,
          timestampIso: String(payload?.created_at || new Date().toISOString()),
          reason: payload?.data?.bounce?.message
            ? String(payload.data.bounce.message).slice(0, 180)
            : undefined,
        });
      }

      res.json({ received: true });
    } catch {
      res.status(400).json({ received: false, error: 'Invalid webhook payload.' });
    }
  }
);


// Meta WhatsApp Business Cloud API webhook (GET challenge + raw-body HMAC POST)
app.get('/api/loyalty/whatsapp-webhook', (req: Request, res: Response) => {
  const mode = String(req.query['hub.mode'] || '');
  const token = String(req.query['hub.verify_token'] || '');
  const challenge = String(req.query['hub.challenge'] || '');
  const expected = String(process.env.WHATSAPP_VERIFY_TOKEN || '').trim();
  if (!expected) {
    res.status(503).send('WHATSAPP_VERIFY_TOKEN not configured.');
    return;
  }
  if (mode === 'subscribe' && constantTimeEqualString(token, expected)) {
    res.status(200).type('text/plain').send(challenge);
    return;
  }
  res.status(403).send('Forbidden');
});

app.post(
  '/api/loyalty/whatsapp-webhook',
  express.raw({ type: 'application/json', limit: '256kb' }),
  async (req: Request, res: Response) => {
    const appSecret = String(process.env.WHATSAPP_APP_SECRET || '').trim();
    if (!appSecret) {
      res.status(503).json({ received: false, error: 'WHATSAPP_APP_SECRET not configured.' });
      return;
    }
    const sigHeader = String(req.headers['x-hub-signature-256'] || '').trim();
    if (!sigHeader.startsWith('sha256=')) {
      res.status(400).json({ received: false, error: 'Missing X-Hub-Signature-256 header.' });
      return;
    }
    const receivedHex = sigHeader.slice(7).trim();
    const rawBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const rawBody = rawBuf.toString('utf8');
    const expectedHex = await hmacSha256Hex(appSecret, rawBody);
    if (!constantTimeEqualHex(expectedHex, receivedHex)) {
      res.status(403).json({ received: false, error: 'Signature mismatch.' });
      return;
    }
    try {
      const payload = JSON.parse(rawBody) as {
        entry?: Array<{
          changes?: Array<{
            value?: {
              statuses?: Array<{
                id?: string;
                status?: string;
                recipient_id?: string;
                timestamp?: string;
                errors?: Array<{ title?: string; message?: string }>;
              }>;
            };
          }>;
        }>;
      };
      let recorded = 0;
      for (const entry of payload.entry || []) {
        for (const change of entry.changes || []) {
          for (const st of change.value?.statuses || []) {
            const id = String(st?.id || '').trim();
            const rawStatus = String(st?.status || '').toLowerCase();
            if (
              id &&
              (rawStatus === 'sent' ||
                rawStatus === 'delivered' ||
                rawStatus === 'read' ||
                rawStatus === 'failed')
            ) {
              recordWhatsAppStatusUpdate({
                messageId: id,
                status: rawStatus,
                recipient: String(st?.recipient_id || ''),
                timestampIso: st?.timestamp
                  ? new Date(Number(st.timestamp) * 1000).toISOString()
                  : new Date().toISOString(),
                reason: st?.errors?.[0]?.title || st?.errors?.[0]?.message,
              });
              recorded += 1;
            }
          }
        }
      }
      res.json({ received: true, statusesRecorded: recorded });
    } catch {
      res.status(400).json({ received: false, error: 'Invalid webhook JSON.' });
    }
  }
);

// Dedicated bounded image upload endpoint (no blobs stored inside Firestore)
const ALLOWED_UPLOAD_TYPES = new Map<string, { ext: string; magic: number[] }>([
  ['image/jpeg', { ext: 'jpg', magic: [0xff, 0xd8, 0xff] }],
  ['image/png', { ext: 'png', magic: [0x89, 0x50, 0x4e, 0x47] }],
  ['image/webp', { ext: 'webp', magic: [0x52, 0x49, 0x46, 0x46] }],
]);
const uploadRateLog = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(
  bucketMap: Map<string, { count: number; resetAt: number }>,
  key: string,
  maxPerMinute: number
): boolean {
  const now = Date.now();
  const bucket = bucketMap.get(key);
  if (!bucket || now > bucket.resetAt) {
    bucketMap.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= maxPerMinute) return false;
  bucket.count += 1;
  return true;
}

app.post(
  '/api/uploads/image',
  express.json({ limit: '4mb' }),
  (req: Request, res: Response) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(uploadRateLog, ip, 20)) {
      res.status(429).json({ error: 'Too many uploads. Please wait a minute.' });
      return;
    }

    const body = req.body as { dataUrl?: unknown };
    const dataUrl = typeof body?.dataUrl === 'string' ? body.dataUrl : '';
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Upload a JPG, PNG, or WebP image.' });
      return;
    }

    const spec = ALLOWED_UPLOAD_TYPES.get(match[1]);
    if (!spec) {
      res.status(400).json({ error: 'Unsupported image format.' });
      return;
    }

    const buf = Buffer.from(match[2], 'base64');
    if (buf.length < 16 || buf.length > 3 * 1024 * 1024) {
      res.status(400).json({ error: 'Image must be under 3 MB.' });
      return;
    }

    const magicMatches = spec.magic.every((byte, idx) => buf[idx] === byte);
    if (!magicMatches) {
      res.status(400).json({ error: 'Invalid image file contents.' });
      return;
    }

    const filename = `${crypto.randomBytes(12).toString('hex')}.${spec.ext}`;
    const targetPath = path.join(uploadsDir, filename);
    if (!targetPath.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid target path.' });
      return;
    }
    fs.writeFileSync(targetPath, buf);
    res.json({ url: `/uploads/${filename}` });
  }
);

// Dedicated bounded 3D jewellery model upload endpoint (.glb / .gltf, <= 10 MB)
app.post(
  '/api/uploads/model3d',
  express.json({ limit: '15mb' }),
  (req: Request, res: Response) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(uploadRateLog, ip, 10)) {
      res.status(429).json({ error: 'Too many uploads. Please wait a minute.' });
      return;
    }

    const body = req.body as { filename?: unknown; dataBase64?: unknown };
    const rawName = typeof body?.filename === 'string' ? body.filename.toLowerCase().trim() : '';
    const rawBase64 = typeof body?.dataBase64 === 'string' ? body.dataBase64.trim() : '';

    const isGlb = rawName.endsWith('.glb');
    const isGltf = rawName.endsWith('.gltf');
    if (!isGlb && !isGltf) {
      res.status(400).json({ error: 'Upload a .glb or .gltf 3D jewellery model.' });
      return;
    }
    if (!rawBase64 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
      res.status(400).json({ error: 'Invalid model file payload.' });
      return;
    }

    const buf = Buffer.from(rawBase64, 'base64');
    if (buf.length < 20 || buf.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: '3D model must be between 20 bytes and 10 MB.' });
      return;
    }

    if (isGlb) {
      // GLB binary magic header must be ASCII "glTF" (0x67 0x6C 0x54 0x46)
      if (buf[0] !== 0x67 || buf[1] !== 0x6c || buf[2] !== 0x54 || buf[3] !== 0x46) {
        res.status(400).json({ error: 'Invalid GLB binary header.' });
        return;
      }
    } else {
      try {
        const parsed = JSON.parse(buf.toString('utf8')) as { asset?: { version?: unknown } };
        if (!parsed?.asset?.version) {
          res.status(400).json({ error: 'GLTF JSON must contain asset.version.' });
          return;
        }
      } catch {
        res.status(400).json({ error: 'Invalid GLTF JSON file.' });
        return;
      }
    }

    const ext = isGlb ? 'glb' : 'gltf';
    const filename = `model_${crypto.randomBytes(12).toString('hex')}.${ext}`;
    const targetPath = path.join(uploadsDir, filename);
    if (!targetPath.startsWith(uploadsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid target path.' });
      return;
    }
    fs.writeFileSync(targetPath, buf);
    res.json({ url: `/uploads/${filename}` });
  }
);

// Dedicated invoice email route placed before global 64kb JSON parser to accept PDF attachments
const invoiceEmailRateLog = new Map<string, { count: number; resetAt: number }>();

function isValidGoogleChatWebhook(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'chat.googleapis.com' &&
      parsed.pathname.startsWith('/v1/spaces/') &&
      parsed.pathname.includes('/messages')
    );
  } catch {
    return false;
  }
}

app.use(
  '/api/invoices/send-email',
  express.json({ limit: '5mb' }),
  async (req: Request, res: Response) => {
    if (req.method !== 'POST') {
      res.status(405).json({ success: false, reason: 'Method not allowed.' });
      return;
    }
    const ip = req.ip || 'local';
    if (!checkRateLimit(invoiceEmailRateLog, ip, 15)) {
      res.status(429).json({ success: false, reason: 'Too many invoice email attempts. Please wait a minute.' });
      return;
    }

    const body = req.body as {
      orderNumber?: string;
      invoiceNumber?: string;
      customerName?: string;
      recipientEmail?: string;
      totalAmount?: number;
      itemsSummary?: string;
      pdfBase64?: string;
    };

    const orderNumber = String(body?.orderNumber || '').trim();
    const invoiceNumber = String(body?.invoiceNumber || '').trim().slice(0, 64);
    const customerName = String(body?.customerName || 'Valued Patron').trim().slice(0, 80);
    const recipientEmail = String(body?.recipientEmail || '').trim().slice(0, 120);
    const totalAmount = Number(body?.totalAmount || 0);
    const itemsSummary = String(body?.itemsSummary || '').trim().slice(0, 400);
    const pdfBase64 = typeof body?.pdfBase64 === 'string' ? body.pdfBase64.trim() : '';

    if (
      !/^[A-Za-z0-9\-_]{3,28}$/.test(orderNumber) ||
      !recipientEmail ||
      !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipientEmail)
    ) {
      res.status(400).json({ success: false, reason: 'Invalid order number or recipient email.' });
      return;
    }

    const smtp = getSmtpConfig();
    if (!smtp) {
      res.status(503).json({
        success: false,
        reason: 'SMTP email server is not configured in environment (SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM).',
      });
      return;
    }

    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        auth: { user: smtp.user, pass: smtp.pass },
      });

      const safeNum = invoiceNumber.replace(/[^a-zA-Z0-9\-_]/g, '_') || orderNumber;
      const attachments: Array<{ filename: string; content: Buffer; contentType: string }> = [];

      if (pdfBase64) {
        try {
          const cleanBase64 = pdfBase64.replace(/^data:application\/pdf;base64,/, '');
          const pdfBuffer = Buffer.from(cleanBase64, 'base64');
          // Verify genuine PDF header (%PDF) and bounded size (< 4 MB)
          const isPdfHeader =
            pdfBuffer.length > 50 &&
            pdfBuffer.length <= 4 * 1024 * 1024 &&
            pdfBuffer.subarray(0, 4).toString('ascii') === '%PDF';
          if (isPdfHeader) {
            attachments.push({
              filename: `BawaAndCo-Invoice-${safeNum}.pdf`,
              content: pdfBuffer,
              contentType: 'application/pdf',
            });
          }
        } catch {
          // Continue sending without attachment if buffer conversion fails
        }
      }

      const html = `
        <div style="font-family:Georgia,serif;background:#F8F6F1;padding:36px;color:#141311;">
          <div style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #DDD8CF;padding:36px;">
            <p style="font-family:sans-serif;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#8A6D3B;margin:0 0 10px;">Bawa &amp; Co. · Maison Aurelle</p>
            <h1 style="font-size:24px;font-weight:normal;margin:0 0 16px;color:#141311;">Official Tax Invoice — ${escapeHtml(invoiceNumber || orderNumber)}</h1>
            <p style="font-family:sans-serif;font-size:14px;color:#5A554E;line-height:1.6;">
              Dear ${escapeHtml(customerName)}, thank you for your order with Bawa &amp; Co. Please find your official GST Tax Invoice ${attachments.length > 0 ? 'attached ' : ''}for Order <strong>${escapeHtml(orderNumber)}</strong>.
            </p>
            ${itemsSummary ? `<p style="font-family:sans-serif;font-size:13px;color:#141311;border-top:1px solid #DDD8CF;padding-top:12px;margin-top:16px;"><strong>Items:</strong> ${escapeHtml(itemsSummary)}</p>` : ''}
            ${totalAmount > 0 ? `<p style="font-family:sans-serif;font-size:13px;color:#141311;"><strong>Grand Total:</strong> ₹${Math.round(totalAmount).toLocaleString('en-IN')}</p>` : ''}
            <p style="font-family:sans-serif;font-size:12px;color:#5A554E;margin-top:20px;line-height:1.5;">
              You can keep this invoice for your warranty, insurance, and records. Should you have any questions or bespoke requests, our concierge atelier is delighted to assist.
            </p>
            <p style="font-family:sans-serif;font-size:11px;color:#767067;margin-top:32px;border-top:1px solid #DDD8CF;padding-top:14px;">
              Handcrafted Indian Jhumkas · Bawa &amp; Co. · +91 7696667410
            </p>
          </div>
        </div>`;

      const info = await transporter.sendMail({
        from: smtp.from,
        to: recipientEmail,
        subject: `Bawa & Co. | Tax Invoice ${invoiceNumber || orderNumber}`,
        html,
        attachments,
      });

      res.json({
        success: true,
        messageId: info.messageId,
        sentAt: new Date().toISOString(),
        recipient: recipientEmail,
        attachedPdf: attachments.length > 0,
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message.slice(0, 200) : 'SMTP transmission failed.';
      res.status(500).json({ success: false, reason });
    }
  }
);

app.use(express.json({ limit: '64kb' }));

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getRazorpayCreds(): { keyId: string; keySecret: string } | null {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return null;
  if (!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(keyId)) return null;
  return { keyId, keySecret };
}

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const from = (process.env.SMTP_FROM || process.env.EMAIL_FROM || user).trim();
  if (!host || !user || !pass || !from) return null;
  return { host, port, user, pass, from };
}

function getResendConfig() {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const from = (process.env.EMAIL_FROM || process.env.SMTP_FROM || '').trim();
  if (!apiKey || !from) return null;
  return { apiKey, from };
}

function getEmailSenderIdentity(overrides?: { senderName?: string; replyTo?: string }) {
  const senderName = String(overrides?.senderName || process.env.EMAIL_SENDER_NAME || 'Bawa & Co.')
    .replace(/[\r\n"<>]+/g, ' ')
    .trim()
    .slice(0, 80);
  const resend = getResendConfig();
  const smtp = getSmtpConfig();
  const rawFrom = resend?.from || smtp?.from || (process.env.EMAIL_FROM || '').trim();
  // Extract bare email if rawFrom is formatted like "Name <addr@domain>"
  const angleMatch = rawFrom.match(/<([^>]+)>/);
  const senderEmail = (angleMatch ? angleMatch[1] : rawFrom).trim();
  const replyToCandidate = String(overrides?.replyTo || process.env.EMAIL_REPLY_TO || senderEmail).trim();
  const replyTo = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyToCandidate) ? replyToCandidate : undefined;
  const formattedFrom = senderEmail ? `${senderName} <${senderEmail}>` : '';
  return {
    provider: resend ? ('resend' as const) : smtp ? ('smtp' as const) : ('none' as const),
    senderName,
    senderEmail,
    formattedFrom,
    replyTo,
    resend,
    smtp,
  };
}

interface EmailSendOutcome {
  success: boolean;
  status: 'accepted' | 'failed' | 'not_configured' | 'skipped';
  provider: 'resend' | 'smtp' | 'none';
  messageId?: string;
  attempts: number;
  detail: string;
  deduplicated?: boolean;
  timestampIso: string;
}

// Bounded in-memory idempotency cache for duplicate click/retry suppression
const emailIdempotencyCache = new Map<string, EmailSendOutcome>();
const emailRateLog = new Map<string, { count: number; resetAt: number }>();

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendTransactionalEmail(params: {
  eventId?: string;
  forceResend?: boolean;
  to: string;
  subject: string;
  html: string;
  text: string;
  senderName?: string;
  replyTo?: string;
  tags?: Array<{ name: string; value: string }>;
}): Promise<EmailSendOutcome> {
  const nowIso = new Date().toISOString();
  const cleanTo = String(params.to || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanTo)) {
    return {
      success: false,
      status: 'skipped',
      provider: 'none',
      attempts: 0,
      detail: 'Invalid or missing recipient email address.',
      timestampIso: nowIso,
    };
  }

  const eventId = String(params.eventId || '').trim().slice(0, 120);
  if (eventId && !params.forceResend) {
    const cached = emailIdempotencyCache.get(eventId);
    if (cached && cached.status === 'accepted') {
      return { ...cached, deduplicated: true };
    }
  }

  const identity = getEmailSenderIdentity({
    senderName: params.senderName,
    replyTo: params.replyTo,
  });

  if (identity.provider === 'none' || !identity.formattedFrom) {
    return {
      success: false,
      status: 'not_configured',
      provider: 'none',
      attempts: 0,
      detail:
        'Configure RESEND_API_KEY + EMAIL_FROM (or SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM) in server environment variables.',
      timestampIso: nowIso,
    };
  }

  const maxAttempts = 3;
  let lastError = 'Email delivery failed.';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      if (identity.provider === 'resend' && identity.resend) {
        const resPayload: Record<string, unknown> = {
          from: identity.formattedFrom,
          to: [cleanTo],
          subject: params.subject,
          html: params.html,
          text: params.text,
        };
        if (identity.replyTo) resPayload.reply_to = identity.replyTo;
        if (params.tags && params.tags.length > 0) {
          resPayload.tags = params.tags
            .slice(0, 5)
            .map((t) => ({
              name: t.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40),
              value: t.value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80),
            }));
        }

        const headers: Record<string, string> = {
          Authorization: `Bearer ${identity.resend.apiKey}`,
          'Content-Type': 'application/json',
        };
        if (eventId && !params.forceResend) {
          headers['Idempotency-Key'] = eventId;
        }

        const upstream = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers,
          body: JSON.stringify(resPayload),
          signal: AbortSignal.timeout(10000),
        });

        const data = (await upstream.json().catch(() => ({}))) as {
          id?: string;
          message?: string;
          name?: string;
        };

        if (upstream.ok && data?.id) {
          const outcome: EmailSendOutcome = {
            success: true,
            status: 'accepted',
            provider: 'resend',
            messageId: String(data.id),
            attempts: attempt,
            detail: 'Accepted by Resend for delivery.',
            timestampIso: new Date().toISOString(),
          };
          if (eventId) {
            if (emailIdempotencyCache.size >= 1000) {
              const firstKey = emailIdempotencyCache.keys().next().value;
              if (firstKey) emailIdempotencyCache.delete(firstKey);
            }
            emailIdempotencyCache.set(eventId, outcome);
          }
          return outcome;
        }

        lastError = String(data?.message || data?.name || `Resend HTTP ${upstream.status}`).slice(0, 200);
        // Do not retry 4xx client errors (except 429 rate limit)
        if (upstream.status >= 400 && upstream.status < 500 && upstream.status !== 429) {
          break;
        }
      } else if (identity.provider === 'smtp' && identity.smtp) {
        const transporter = nodemailer.createTransport({
          host: identity.smtp.host,
          port: identity.smtp.port,
          secure: identity.smtp.port === 465,
          auth: { user: identity.smtp.user, pass: identity.smtp.pass },
        });
        const info = await transporter.sendMail({
          from: identity.formattedFrom,
          to: cleanTo,
          replyTo: identity.replyTo,
          subject: params.subject,
          html: params.html,
          text: params.text,
        });
        const outcome: EmailSendOutcome = {
          success: true,
          status: 'accepted',
          provider: 'smtp',
          messageId: String(info?.messageId || ''),
          attempts: attempt,
          detail: 'Accepted by SMTP server for delivery.',
          timestampIso: new Date().toISOString(),
        };
        if (eventId) {
          if (emailIdempotencyCache.size >= 1000) {
            const firstKey = emailIdempotencyCache.keys().next().value;
            if (firstKey) emailIdempotencyCache.delete(firstKey);
          }
          emailIdempotencyCache.set(eventId, outcome);
        }
        return outcome;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message.slice(0, 200) : 'Network or email transport failure.';
    }

    if (attempt < maxAttempts) {
      await sleepMs(attempt * 600);
    }
  }

  return {
    success: false,
    status: 'failed',
    provider: identity.provider,
    attempts: maxAttempts,
    detail: lastError,
    timestampIso: new Date().toISOString(),
  };
}

function getWhatsAppConfig() {
  const token = (process.env.WHATSAPP_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const lang = (process.env.WHATSAPP_TEMPLATE_LANG || 'en_US').trim();
  if (!token || !phoneNumberId) return null;
  return { token, phoneNumberId, lang };
}

// Public integration readiness flags (booleans only — NEVER exposes secrets)
app.get('/api/integrations/status', (_req: Request, res: Response) => {
  res.json({
    razorpay: Boolean(getRazorpayCreds()),
    razorpayWebhook: Boolean((process.env.RAZORPAY_WEBHOOK_SECRET || '').trim()),
    smtpEmail: Boolean(getSmtpConfig()),
    whatsapp: Boolean(getWhatsAppConfig()),
    delhivery: Boolean((process.env.DELHIVERY_API_TOKEN || '').trim()),
    shiprocket: Boolean(
      (process.env.SHIPROCKET_EMAIL || '').trim() &&
        (process.env.SHIPROCKET_PASSWORD || '').trim()
    ),
    bluedart: Boolean(
      (process.env.BLUEDART_API_KEY || '').trim() &&
        (process.env.BLUEDART_CLIENT_SECRET || '').trim()
    ),
    courierWebhook: Boolean((process.env.COURIER_WEBHOOK_SECRET || '').trim()),
  });
});

// Public status endpoint (returns public Key ID only — never exposes secret)
app.get('/api/payments/razorpay/config', (_req: Request, res: Response) => {
  const creds = getRazorpayCreds();
  if (!creds) {
    res.json({ configured: false, keyId: null });
    return;
  }
  res.json({ configured: true, keyId: creds.keyId });
});

// Create a tamper-resistant Razorpay order on the server
app.post('/api/payments/razorpay/create-order', async (req: Request, res: Response) => {
  const creds = getRazorpayCreds();
  if (!creds) {
    res.status(503).json({
      error:
        'Razorpay Checkout is not configured yet. Please add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings -> Secrets.',
    });
    return;
  }

  const body = req.body as {
    amountInr?: unknown;
    receipt?: unknown;
    giftPack?: unknown;
    coupon?: { code?: unknown } | null;
    items?: unknown;
    customerUid?: unknown;
    customerEmail?: unknown;
    customerPhone?: unknown;
  };

  const receipt = typeof body?.receipt === 'string' ? body.receipt.trim() : '';
  if (!/^BC-[0-9]{6}$/.test(receipt)) {
    res.status(400).json({ error: 'Invalid order receipt format.' });
    return;
  }

  const validation = await validateOrderForRazorpay({
    items: body?.items,
    giftPack: body?.giftPack,
    couponCode:
      body?.coupon && typeof body.coupon.code === 'string' ? body.coupon.code : '',
    clientAmountInr: body?.amountInr,
    customerUid: typeof body?.customerUid === 'string' ? body.customerUid : '',
    customerEmail: typeof body?.customerEmail === 'string' ? body.customerEmail : '',
    customerPhone: typeof body?.customerPhone === 'string' ? body.customerPhone : '',
  });

  if (!validation.ok) {
    res.status(validation.status).json({ error: validation.error });
    return;
  }

  const amountInr = validation.authoritativeAmountInr;
  if (!Number.isFinite(amountInr) || amountInr < 1 || amountInr > 505000) {
    res.status(400).json({ error: 'Invalid order amount.' });
    return;
  }

  const amountPaise = Math.round(amountInr * 100);
  const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');

  try {
    const rzResponse = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          merchant: 'Bawa & Co. Maison Aurelle',
          orderNumber: receipt,
        },
      }),
    });

    if (!rzResponse.ok) {
      const text = await rzResponse.text();
      console.error('Razorpay order creation failed:', rzResponse.status, text);
      let reason = 'Unable to initialize payment with Razorpay.';
      try {
        const parsed = JSON.parse(text) as { error?: { description?: string; code?: string } };
        const desc = parsed?.error?.description;
        const code = parsed?.error?.code;
        if (desc && typeof desc === 'string') {
          reason = `${desc}${code ? ` (${code})` : ''}`;
        }
      } catch {
        // Keep generic message if upstream body is not JSON
      }
      res.status(502).json({ error: reason, upstreamStatus: rzResponse.status });
      return;
    }

    const orderData = (await rzResponse.json()) as {
      id: string;
      amount: number;
      currency: string;
    };

    res.json({
      orderId: orderData.id,
      amount: orderData.amount,
      currency: orderData.currency,
      keyId: creds.keyId,
    });
  } catch (err) {
    console.error('Razorpay create-order error:', err);
    res.status(500).json({ error: 'Payment gateway could not be reached.' });
  }
});

// Verify Razorpay HMAC-SHA256 payment signature on the server
app.post('/api/payments/razorpay/verify', (req: Request, res: Response) => {
  const creds = getRazorpayCreds();
  if (!creds) {
    res.status(503).json({ error: 'Razorpay is not configured on this server.' });
    return;
  }

  const body = req.body as {
    razorpay_order_id?: unknown;
    razorpay_payment_id?: unknown;
    razorpay_signature?: unknown;
  };

  const orderId =
    typeof body?.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
  const paymentId =
    typeof body?.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
  const signature =
    typeof body?.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';

  if (
    !/^order_[a-zA-Z0-9]+$/.test(orderId) ||
    !/^pay_[a-zA-Z0-9]+$/.test(paymentId) ||
    !/^[a-fA-F0-9]{64}$/.test(signature)
  ) {
    res.status(400).json({ verified: false, error: 'Invalid payment verification payload.' });
    return;
  }

  const expectedHex = crypto
    .createHmac('sha256', creds.keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const receivedBuf = Buffer.from(signature, 'hex');

  const valid =
    expectedBuf.length === receivedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, receivedBuf);

  if (!valid) {
    res.status(400).json({ verified: false, error: 'Payment signature mismatch.' });
    return;
  }

  res.json({ verified: true, orderId, paymentId });
});

// Initiate a Razorpay Refund on cancellation or approved return
const refundRateLog = new Map<string, { count: number; resetAt: number }>();

app.post('/api/payments/razorpay/refund', async (req: Request, res: Response) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(refundRateLog, ip, 10)) {
    res.status(429).json({ refunded: false, error: 'Too many refund requests.' });
    return;
  }
  const creds = getRazorpayCreds();
  if (!creds) {
    res.status(503).json({
      refunded: false,
      status: 'not_configured',
      error: 'Razorpay API keys are not configured. Refund queued for manual processing.',
    });
    return;
  }

  const body = req.body as {
    paymentId?: unknown;
    orderNumber?: unknown;
    amountInr?: unknown;
  };
  const paymentId = typeof body?.paymentId === 'string' ? body.paymentId.trim() : '';
  const orderNumber = typeof body?.orderNumber === 'string' ? body.orderNumber.trim() : '';
  const amountInr = body?.amountInr !== undefined ? Number(body.amountInr) : undefined;

  if (!/^pay_[a-zA-Z0-9]+$/.test(paymentId) || !/^BC-[0-9]{6}$/.test(orderNumber)) {
    res.status(400).json({ refunded: false, error: 'Invalid refund reference.' });
    return;
  }

  const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64');
  try {
    const payload: Record<string, unknown> = {
      speed: 'normal',
      notes: { orderNumber, reason: 'Bawa & Co. self-service cancellation/return' },
    };
    if (amountInr && Number.isFinite(amountInr) && amountInr > 0) {
      payload.amount = Math.round(amountInr * 100);
    }

    const rzpRes = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );
    const data = (await rzpRes.json()) as { id?: string; error?: { description?: string } };
    if (!rzpRes.ok || !data.id) {
      res.status(502).json({
        refunded: false,
        status: 'failed',
        error: data?.error?.description || 'Razorpay refund request failed.',
      });
      return;
    }
    res.json({ refunded: true, status: 'processed', refundId: data.id });
  } catch {
    res.status(500).json({
      refunded: false,
      status: 'failed',
      error: 'Unable to reach Razorpay refund API.',
    });
  }
});

// Automated Email (SMTP via nodemailer) + WhatsApp Business Cloud API Notifications
const notifyRateLog = new Map<string, { count: number; resetAt: number }>();

const EVENT_SUBJECTS: Record<string, string> = {
  order_placed: 'Order Placed',
  payment_received: 'Payment Confirmed',
  payment_failed: 'Payment Failed',
  order_confirmed: 'Order Confirmed',
  order_dispatched: 'Order Dispatched',
  awb_generated: 'Tracking Number Assigned',
  out_for_delivery: 'Out for Delivery',
  order_delivered: 'Order Delivered',
  order_cancelled: 'Order Cancelled',
  order_refunded: 'Refund Update',
  return_requested: 'Return Request Received',
};

app.post('/api/notifications/dispatch', async (req: Request, res: Response) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(notifyRateLog, ip, 30)) {
    res.status(429).json({ results: [], error: 'Rate limit exceeded.' });
    return;
  }

  const body = req.body as {
    event?: string;
    orderNumber?: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    whatsappOptIn?: boolean;
    totalAmount?: number;
    statusLabel?: string;
    awbNumber?: string;
    courierName?: string;
    itemsSummary?: string;
    trackingUrl?: string;
    emailEnabled?: boolean;
    whatsappEnabled?: boolean;
    eventEnabled?: boolean;
  };

  const eventKey = String(body?.event || '');
  const orderNumber = String(body?.orderNumber || '').trim();
  const customerName = String(body?.customerName || 'Valued Client').trim().slice(0, 80);
  const customerEmail = String(body?.customerEmail || '').trim().slice(0, 120);
  const customerPhone = String(body?.customerPhone || '').replace(/\D/g, '');
  const whatsappOptIn = Boolean(body?.whatsappOptIn);
  const totalAmount = Number(body?.totalAmount || 0);
  const statusLabel = String(body?.statusLabel || EVENT_SUBJECTS[eventKey] || 'Update').slice(0, 80);
  const awbNumber = String(body?.awbNumber || '').trim().slice(0, 40);
  const courierName = String(body?.courierName || '').trim().slice(0, 60);
  const itemsSummary = String(body?.itemsSummary || '').trim().slice(0, 400);
  const rawTrackUrl = String(body?.trackingUrl || '').trim();
  const safeTrackUrl =
    rawTrackUrl.startsWith('https://') || rawTrackUrl.startsWith('http://')
      ? rawTrackUrl
      : '';

  if (!/^BC-[0-9]{6}$/.test(orderNumber) || !EVENT_SUBJECTS[eventKey]) {
    res.status(400).json({ results: [], error: 'Invalid notification payload.' });
    return;
  }

  const results: Array<{
    channel: 'email' | 'whatsapp';
    recipient: string;
    status: 'sent' | 'failed' | 'skipped' | 'not_configured';
    detail: string;
  }> = [];

  if (body.eventEnabled === false) {
    res.json({
      results: [
        {
          channel: 'email',
          recipient: customerEmail || '—',
          status: 'skipped',
          detail: `Notification type "${eventKey}" is disabled in admin settings.`,
        },
      ],
    });
    return;
  }

  // --- Email Channel (Upgraded to Luxury Branded Template + Resend/SMTP Transport) ---
  if (body.emailEnabled === false) {
    results.push({
      channel: 'email',
      recipient: customerEmail || '—',
      status: 'skipped',
      detail: 'Email channel disabled by admin.',
    });
  } else if (!customerEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customerEmail)) {
    results.push({
      channel: 'email',
      recipient: '—',
      status: 'skipped',
      detail: 'No email address provided on order.',
    });
  } else {
    const mapLegacyToTemplate: Record<string, ServerEmailEventKey> = {
      order_placed: 'order_confirmation',
      payment_received: 'payment_confirmation',
      order_confirmed: 'order_processing',
      order_dispatched: 'order_dispatched',
      awb_generated: 'order_dispatched',
      out_for_delivery: 'out_for_delivery',
      order_delivered: 'order_delivered',
    };
    const mappedEvent = mapLegacyToTemplate[eventKey];
    if (mappedEvent) {
      const rendered = renderCustomerEmail(mappedEvent, {
        customerName,
        customerEmail,
        orderNumber,
        orderTotal: totalAmount > 0 ? totalAmount : undefined,
        itemsSummary,
        awbNumber,
        courierName,
        trackingUrl: safeTrackUrl || undefined,
      });
      const outcome = await sendTransactionalEmail({
        eventId: `legacy_${eventKey}_${orderNumber}`,
        to: customerEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        tags: [
          { name: 'event', value: mappedEvent },
          { name: 'order', value: orderNumber },
        ],
      });
      results.push({
        channel: 'email',
        recipient: customerEmail,
        status:
          outcome.status === 'accepted'
            ? 'sent'
            : outcome.status === 'not_configured'
              ? 'not_configured'
              : outcome.status === 'skipped'
                ? 'skipped'
                : 'failed',
        detail: outcome.detail,
      });
    } else {
      const subjectTitle = EVENT_SUBJECTS[eventKey];
      const rendered = renderCustomerEmail(
        'order_confirmation',
        {
          customerName,
          customerEmail,
          orderNumber,
          orderTotal: totalAmount > 0 ? totalAmount : undefined,
          itemsSummary,
          paymentStatus: statusLabel,
          awbNumber,
          courierName,
          trackingUrl: safeTrackUrl || undefined,
        },
        {
          subject: `Bawa & Co. | ${subjectTitle} (${orderNumber})`,
          bodyText: `Dear ${customerName},\n\nThis is an update regarding your Bawa & Co. order #${orderNumber}. Current status: ${statusLabel}.\n\nWith regards,\nTeam Bawa & Co.\nElegance in Every Detail.`,
        }
      );
      const outcome = await sendTransactionalEmail({
        to: customerEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });
      results.push({
        channel: 'email',
        recipient: customerEmail,
        status:
          outcome.status === 'accepted'
            ? 'sent'
            : outcome.status === 'not_configured'
              ? 'not_configured'
              : outcome.status === 'skipped'
                ? 'skipped'
                : 'failed',
        detail: outcome.detail,
      });
    }
  }

  // --- WhatsApp Business Cloud API Channel ---
  const normalizedWaPhone = customerPhone.length === 10 ? `91${customerPhone}` : customerPhone;
  if (body.whatsappEnabled === false) {
    results.push({
      channel: 'whatsapp',
      recipient: normalizedWaPhone ? `+${normalizedWaPhone}` : '—',
      status: 'skipped',
      detail: 'WhatsApp channel disabled by admin.',
    });
  } else if (!whatsappOptIn) {
    results.push({
      channel: 'whatsapp',
      recipient: normalizedWaPhone ? `+${normalizedWaPhone}` : '—',
      status: 'skipped',
      detail: 'Customer did not opt in to WhatsApp updates.',
    });
  } else if (normalizedWaPhone.length < 11) {
    results.push({
      channel: 'whatsapp',
      recipient: '—',
      status: 'skipped',
      detail: 'Invalid mobile number for WhatsApp.',
    });
  } else {
    const wa = getWhatsAppConfig();
    if (!wa) {
      results.push({
        channel: 'whatsapp',
        recipient: `+${normalizedWaPhone}`,
        status: 'not_configured',
        detail: 'WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are not configured.',
      });
    } else {
      try {
        const waText = `Bawa & Co. (${orderNumber}): ${statusLabel}${awbNumber ? ` | AWB: ${awbNumber}${courierName ? ` (${courierName})` : ''}` : ''}${safeTrackUrl ? ` | Track: ${safeTrackUrl}` : ''}`;
        const waRes = await fetch(
          `https://graph.facebook.com/v19.0/${encodeURIComponent(wa.phoneNumberId)}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${wa.token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: normalizedWaPhone,
              type: 'text',
              text: { preview_url: false, body: waText },
            }),
          }
        );
        if (!waRes.ok) {
          const errText = await waRes.text();
          results.push({
            channel: 'whatsapp',
            recipient: `+${normalizedWaPhone}`,
            status: 'failed',
            detail: `WhatsApp API error (${waRes.status}): ${errText.slice(0, 140)}`,
          });
        } else {
          results.push({
            channel: 'whatsapp',
            recipient: `+${normalizedWaPhone}`,
            status: 'sent',
            detail: 'WhatsApp message accepted by Meta Cloud API.',
          });
        }
      } catch (err) {
        results.push({
          channel: 'whatsapp',
          recipient: `+${normalizedWaPhone}`,
          status: 'failed',
          detail: err instanceof Error ? err.message.slice(0, 180) : 'WhatsApp delivery error.',
        });
      }
    }
  }

  res.json({ results });
});

// --- Live Courier Tracking API (Shiprocket, Delhivery, Blue Dart) ---
let shiprocketTokenCache: { token: string; expiresAt: number } | null = null;

async function getShiprocketToken(): Promise<string | null> {
  const email = (process.env.SHIPROCKET_EMAIL || '').trim();
  const password = (process.env.SHIPROCKET_PASSWORD || '').trim();
  if (!email || !password) return null;
  if (shiprocketTokenCache && Date.now() < shiprocketTokenCache.expiresAt) {
    return shiprocketTokenCache.token;
  }
  const loginRes = await fetch('https://apiv2.shiprocket.in/v1/external/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!loginRes.ok) return null;
  const data = (await loginRes.json()) as { token?: string };
  if (!data.token) return null;
  shiprocketTokenCache = { token: data.token, expiresAt: Date.now() + 8 * 60 * 60 * 1000 };
  return data.token;
}

function mapCourierTextToStatus(raw: string): string | undefined {
  const s = raw.toLowerCase();
  if (s.includes('delivered') && !s.includes('out')) return 'delivered';
  if (s.includes('out for delivery')) return 'out_for_delivery';
  if (s.includes('transit') || s.includes('picked') || s.includes('dispatched') || s.includes('manifest')) {
    return 'dispatched';
  }
  if (s.includes('rto') || s.includes('cancelled')) return 'cancelled';
  return undefined;
}

app.get('/api/tracking/live', async (req: Request, res: Response) => {
  const awb = typeof req.query.awb === 'string' ? req.query.awb.trim() : '';
  const provider =
    typeof req.query.provider === 'string'
      ? req.query.provider.trim().toLowerCase()
      : 'delhivery';

  if (!/^[a-zA-Z0-9\-]{3,40}$/.test(awb)) {
    res.status(400).json({ available: false, checkpoints: [], message: 'Invalid AWB format.' });
    return;
  }

  const normalizedProvider = provider.includes('shiprocket')
    ? 'shiprocket'
    : provider.includes('blue')
      ? 'bluedart'
      : 'delhivery';

  try {
    if (normalizedProvider === 'delhivery') {
      const token = (process.env.DELHIVERY_API_TOKEN || '').trim();
      if (!token) {
        res.json({
          available: false,
          provider: 'Delhivery',
          awbNumber: awb,
          currentStatus: '',
          checkpoints: [],
          message:
            'Live tracking unavailable — Delhivery API token (DELHIVERY_API_TOKEN) is not configured yet.',
        });
        return;
      }
      const apiRes = await fetch(
        `https://track.delhivery.com/api/v1/packages/json/?waybill=${encodeURIComponent(awb)}`,
        { headers: { Authorization: `Token ${token}` } }
      );
      if (!apiRes.ok) {
        res.json({
          available: false,
          provider: 'Delhivery',
          awbNumber: awb,
          currentStatus: '',
          checkpoints: [],
          message: 'Could not retrieve tracking updates from Delhivery right now.',
        });
        return;
      }
      const data = (await apiRes.json()) as {
        ShipmentData?: Array<{
          Shipment?: {
            Status?: { Status?: string; StatusLocation?: string };
            ExpectedDeliveryDate?: string;
            Scans?: Array<{
              ScanDetail?: {
                ScanDateTime?: string;
                Scan?: string;
                Instructions?: string;
                ScannedLocation?: string;
              };
            }>;
          };
        }>;
      };
      const shipment = data.ShipmentData?.[0]?.Shipment;
      if (!shipment) {
        res.json({
          available: false,
          provider: 'Delhivery',
          awbNumber: awb,
          currentStatus: '',
          checkpoints: [],
          message: 'No live scans found for this AWB number on Delhivery yet.',
        });
        return;
      }
      const scans = (shipment.Scans || []).map((s) => {
        const dt = s.ScanDetail?.ScanDateTime ? new Date(s.ScanDetail.ScanDateTime) : null;
        return {
          date: dt && !Number.isNaN(dt.getTime()) ? dt.toLocaleDateString('en-IN') : '—',
          time:
            dt && !Number.isNaN(dt.getTime())
              ? dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
              : '—',
          status: s.ScanDetail?.Instructions || s.ScanDetail?.Scan || 'Shipment update',
          location: s.ScanDetail?.ScannedLocation || '—',
        };
      });
      const currentStatus = shipment.Status?.Status || scans[0]?.status || '';
      res.json({
        available: true,
        provider: 'Delhivery',
        awbNumber: awb,
        currentStatus,
        mappedOrderStatus: mapCourierTextToStatus(currentStatus),
        estimatedDelivery: shipment.ExpectedDeliveryDate || undefined,
        checkpoints: scans.reverse(),
      });
      return;
    }

    if (normalizedProvider === 'shiprocket') {
      const token = await getShiprocketToken();
      if (!token) {
        res.json({
          available: false,
          provider: 'Shiprocket',
          awbNumber: awb,
          currentStatus: '',
          checkpoints: [],
          message:
            'Live tracking unavailable — Shiprocket API credentials (SHIPROCKET_EMAIL, SHIPROCKET_PASSWORD) are not configured yet.',
        });
        return;
      }
      const srRes = await fetch(
        `https://apiv2.shiprocket.in/v1/external/courier/track/awb/${encodeURIComponent(awb)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!srRes.ok) {
        res.json({
          available: false,
          provider: 'Shiprocket',
          awbNumber: awb,
          currentStatus: '',
          checkpoints: [],
          message: 'Could not retrieve tracking updates from Shiprocket right now.',
        });
        return;
      }
      const data = (await srRes.json()) as {
        tracking_data?: {
          shipment_track?: Array<{ current_status?: string; edd?: string }>;
          shipment_track_activities?: Array<{
            date?: string;
            activity?: string;
            location?: string;
          }>;
        };
      };
      const activities = (data.tracking_data?.shipment_track_activities || []).map((a) => {
        const dt = a.date ? new Date(a.date) : null;
        return {
          date: dt && !Number.isNaN(dt.getTime()) ? dt.toLocaleDateString('en-IN') : a.date || '—',
          time:
            dt && !Number.isNaN(dt.getTime())
              ? dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
              : '—',
          status: a.activity || 'Tracking update',
          location: a.location || '—',
        };
      });
      const currentStatus =
        data.tracking_data?.shipment_track?.[0]?.current_status || activities[0]?.status || '';
      if (activities.length === 0 && !currentStatus) {
        res.json({
          available: false,
          provider: 'Shiprocket',
          awbNumber: awb,
          currentStatus: '',
          checkpoints: [],
          message: 'No live scans found for this AWB number on Shiprocket yet.',
        });
        return;
      }
      res.json({
        available: true,
        provider: 'Shiprocket',
        awbNumber: awb,
        currentStatus,
        mappedOrderStatus: mapCourierTextToStatus(currentStatus),
        estimatedDelivery: data.tracking_data?.shipment_track?.[0]?.edd || undefined,
        checkpoints: activities,
      });
      return;
    }

    // Blue Dart API integration
    const bdKey = (process.env.BLUEDART_API_KEY || '').trim();
    const bdSecret = (process.env.BLUEDART_CLIENT_SECRET || '').trim();
    if (!bdKey || !bdSecret) {
      res.json({
        available: false,
        provider: 'Blue Dart',
        awbNumber: awb,
        currentStatus: '',
        checkpoints: [],
        message:
          'Live tracking unavailable — Blue Dart API credentials (BLUEDART_API_KEY, BLUEDART_CLIENT_SECRET) are not configured yet.',
      });
      return;
    }
    const bdRes = await fetch(
      `https://apigateway.bluedart.com/in/transportation/tracking/v1/shipment?handler=tnt&action=custawbquery&awb=awb&numbers=${encodeURIComponent(awb)}&format=json&lickey=${encodeURIComponent(bdKey)}`,
      { headers: { 'ClientID': bdKey, 'clientSecret': bdSecret } }
    );
    if (!bdRes.ok) {
      res.json({
        available: false,
        provider: 'Blue Dart',
        awbNumber: awb,
        currentStatus: '',
        checkpoints: [],
        message: 'Could not retrieve live tracking from Blue Dart right now.',
      });
      return;
    }
    const bdData = (await bdRes.json()) as {
      ShipmentData?: {
        Shipment?: Array<{
          Status?: string;
          ExpectedDeliveryDate?: string;
          Scans?: {
            ScanDetail?: Array<{
              ScanDate?: string;
              ScanTime?: string;
              Scan?: string;
              ScannedLocation?: string;
            }>;
          };
        }>;
      };
    };
    const bdShip = bdData.ShipmentData?.Shipment?.[0];
    const bdScans = (bdShip?.Scans?.ScanDetail || []).map((s) => ({
      date: s.ScanDate || '—',
      time: s.ScanTime || '—',
      status: s.Scan || 'Shipment update',
      location: s.ScannedLocation || '—',
    }));
    res.json({
      available: bdScans.length > 0 || Boolean(bdShip?.Status),
      provider: 'Blue Dart',
      awbNumber: awb,
      currentStatus: bdShip?.Status || '',
      mappedOrderStatus: bdShip?.Status ? mapCourierTextToStatus(bdShip.Status) : undefined,
      estimatedDelivery: bdShip?.ExpectedDeliveryDate || undefined,
      checkpoints: bdScans,
      message: bdScans.length === 0 ? 'No live scans returned by Blue Dart yet.' : undefined,
    });
  } catch {
    res.json({
      available: false,
      provider: normalizedProvider,
      awbNumber: awb,
      currentStatus: '',
      checkpoints: [],
      message: 'Live courier API could not be reached right now.',
    });
  }
});

// Courier Webhook Receiver (guarded by COURIER_WEBHOOK_SECRET)
app.post('/api/webhooks/courier/:provider', (req: Request, res: Response) => {
  const secret = (process.env.COURIER_WEBHOOK_SECRET || '').trim();
  if (!secret) {
    res.status(503).json({ received: false, error: 'Courier webhook secret not configured.' });
    return;
  }
  const provided = String(req.headers['x-webhook-secret'] || '').trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ received: false, error: 'Unauthorized webhook call.' });
    return;
  }
  const provider = String(req.params.provider || '').toLowerCase();
  if (!['delhivery', 'shiprocket', 'bluedart'].includes(provider)) {
    res.status(400).json({ received: false, error: 'Unsupported courier provider.' });
    return;
  }
  console.log(`Verified courier webhook received from ${provider}`);
  res.json({ received: true, provider });
});

// Bounded cache for India Post lookups (fixed upstream host only)
interface PostalApiOffice {
  Name?: string;
  District?: string;
  State?: string;
  Pincode?: string;
}

interface PostalApiResponse {
  Status?: string;
  PostOffice?: PostalApiOffice[] | null;
}

interface NormalizedLocation {
  city: string;
  state: string;
  pinCode: string;
  officeName: string;
}

const POSTAL_CACHE = new Map<string, { expiresAt: number; results: NormalizedLocation[] }>();
const POSTAL_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_POSTAL_CACHE = 200;

function readPostalCache(key: string): NormalizedLocation[] | null {
  const entry = POSTAL_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    POSTAL_CACHE.delete(key);
    return null;
  }
  return entry.results;
}

function writePostalCache(key: string, results: NormalizedLocation[]): void {
  if (POSTAL_CACHE.size >= MAX_POSTAL_CACHE) {
    const firstKey = POSTAL_CACHE.keys().next().value;
    if (firstKey) POSTAL_CACHE.delete(firstKey);
  }
  POSTAL_CACHE.set(key, { expiresAt: Date.now() + POSTAL_CACHE_TTL_MS, results });
}

function normalizeOffices(raw: PostalApiResponse[] | unknown, maxItems: number): NormalizedLocation[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const first = raw[0] as PostalApiResponse;
  if (first?.Status !== 'Success' || !Array.isArray(first.PostOffice)) return [];
  const seen = new Set<string>();
  const out: NormalizedLocation[] = [];

  for (const office of first.PostOffice) {
    const officeName = typeof office?.Name === 'string' ? office.Name.trim() : '';
    const district = typeof office?.District === 'string' ? office.District.trim() : '';
    const state = typeof office?.State === 'string' ? office.State.trim() : '';
    const pinCode = typeof office?.Pincode === 'string' ? office.Pincode.trim() : '';
    const city = district || officeName;
    if (!city || !state || !/^[1-9][0-9]{5}$/.test(pinCode)) continue;
    const dedupeKey = `${city.toLowerCase()}-${pinCode}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push({ city, state, pinCode, officeName });
    if (out.length >= maxItems) break;
  }
  return out;
}

app.get('/api/postal/city', async (req: Request, res: Response) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!/^[a-zA-Z\s]{3,40}$/.test(rawQuery)) {
    res.status(400).json({ results: [], error: 'City query must be 3 to 40 letters.' });
    return;
  }
  const cacheKey = `city:${rawQuery.toLowerCase()}`;
  const cached = readPostalCache(cacheKey);
  if (cached) {
    res.json({ results: cached });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const upstream = await fetch(
      `https://api.postalpincode.in/postoffice/${encodeURIComponent(rawQuery)}`,
      { signal: controller.signal }
    );
    if (!upstream.ok) {
      res.json({ results: [] });
      return;
    }
    const payload = await upstream.json();
    const results = normalizeOffices(payload, 20);
    writePostalCache(cacheKey, results);
    res.json({ results });
  } catch {
    res.json({ results: [] });
  } finally {
    clearTimeout(timeout);
  }
});

app.get('/api/postal/pincode', async (req: Request, res: Response) => {
  const pin = typeof req.query.pin === 'string' ? req.query.pin.trim() : '';
  if (!/^[1-9][0-9]{5}$/.test(pin)) {
    res.status(400).json({ results: [], error: 'PIN code must be 6 digits.' });
    return;
  }
  const cacheKey = `pin:${pin}`;
  const cached = readPostalCache(cacheKey);
  if (cached) {
    res.json({ results: cached });
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const upstream = await fetch(
      `https://api.postalpincode.in/pincode/${encodeURIComponent(pin)}`,
      { signal: controller.signal }
    );
    if (!upstream.ok) {
      res.json({ results: [] });
      return;
    }
    const payload = await upstream.json();
    const results = normalizeOffices(payload, 15);
    writePostalCache(cacheKey, results);
    res.json({ results });
  } catch {
    res.json({ results: [] });
  } finally {
    clearTimeout(timeout);
  }
});

// ==================== GOOGLE SPACE / GOOGLE CHAT WEBHOOK INTEGRATION ====================
const spaceDedupeCache = new Map<string, number>();
const spaceRateLog = new Map<string, { count: number; resetAt: number }>();

app.get('/api/space/status', (_req: Request, res: Response) => {
  const configured = Boolean(
    (process.env.GOOGLE_SPACE_WEBHOOK_URL || process.env.GOOGLE_CHAT_WEBHOOK_URL || '').trim()
  );
  res.json({ configured });
});

app.post('/api/space/notify', async (req: Request, res: Response) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(spaceRateLog, ip, 20)) {
    res.status(429).json({ success: false, reason: 'Too many notification requests.' });
    return;
  }

  const body = req.body as {
    event?: 'new_order' | 'dispatched' | 'delivered' | 'test';
    orderNumber?: string;
    customerName?: string;
    totalAmount?: number;
    itemsSummary?: string;
    awbNumber?: string;
    courierName?: string;
    webhookUrl?: string;
  };

  const envWebhookUrl = (
    process.env.GOOGLE_SPACE_WEBHOOK_URL ||
    process.env.GOOGLE_CHAT_WEBHOOK_URL ||
    ''
  ).trim();
  const candidateWebhook = String(body?.webhookUrl || '').trim();
  const webhookUrl = candidateWebhook || envWebhookUrl;

  if (!webhookUrl) {
    res.status(400).json({
      success: false,
      reason: 'No Google Space webhook URL configured in Admin Settings or GOOGLE_SPACE_WEBHOOK_URL env var.',
    });
    return;
  }

  if (!isValidGoogleChatWebhook(webhookUrl)) {
    res.status(400).json({
      success: false,
      reason: 'Invalid webhook URL. Must be an HTTPS Google Chat incoming webhook (https://chat.googleapis.com/v1/spaces/.../messages).',
    });
    return;
  }

  const allowedEvents = new Set(['new_order', 'dispatched', 'delivered', 'test']);
  const event = allowedEvents.has(String(body?.event))
    ? (body.event as 'new_order' | 'dispatched' | 'delivered' | 'test')
    : 'new_order';
  const orderNumber = String(body?.orderNumber || 'TEST').trim().slice(0, 32);
  const customerName = String(body?.customerName || 'Client').trim().slice(0, 80);
  const totalAmount = Number.isFinite(Number(body?.totalAmount)) ? Math.max(0, Number(body.totalAmount)) : 0;
  const itemsSummary = String(body?.itemsSummary || '').trim().slice(0, 300);
  const awbNumber = String(body?.awbNumber || '').trim().slice(0, 40);
  const courierName = String(body?.courierName || 'Courier').trim().slice(0, 60);

  // Deduplication check & cache pruning: prevent duplicate event within 5 minutes
  const now = Date.now();
  if (spaceDedupeCache.size > 500) {
    for (const [k, ts] of spaceDedupeCache.entries()) {
      if (now - ts > 600_000) spaceDedupeCache.delete(k);
    }
  }
  const dedupeKey = `${orderNumber}:${event}`;
  const lastSent = spaceDedupeCache.get(dedupeKey);
  if (lastSent && now - lastSent < 300_000 && event !== 'test') {
    res.json({ success: true, duplicate: true, message: 'Duplicate notification suppressed.' });
    return;
  }
  spaceDedupeCache.set(dedupeKey, now);

  // Format rich Google Space / Chat Card
  let title = 'Bawa & Co. · New Order Received';
  let subtitle = `Order ${orderNumber}`;
  if (event === 'dispatched') {
    title = 'Bawa & Co. · Order Dispatched';
    subtitle = `Order ${orderNumber} · AWB: ${awbNumber || 'Assigned'} (${courierName})`;
  } else if (event === 'delivered') {
    title = 'Bawa & Co. · Order Delivered';
    subtitle = `Order ${orderNumber} · Delivered to ${customerName}`;
  } else if (event === 'test') {
    title = 'Bawa & Co. · Google Space Test Ping';
    subtitle = 'Connection Verified';
  }

  const textMessage = `*${title}*\n${subtitle}\n• *Customer:* ${customerName}\n• *Total Amount:* ₹${Math.round(totalAmount).toLocaleString('en-IN')}${itemsSummary ? `\n• *Items:* ${itemsSummary}` : ''}${awbNumber ? `\n• *AWB Tracking:* ${awbNumber} (${courierName})` : ''}\n• *Date:* ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`;

  try {
    const upstreamRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: textMessage }),
      signal: AbortSignal.timeout(8000),
    });

    if (!upstreamRes.ok) {
      const errBody = await upstreamRes.text();
      res.status(502).json({
        success: false,
        reason: `Google Space webhook returned HTTP ${upstreamRes.status}: ${errBody.slice(0, 160)}`,
      });
      return;
    }

    res.json({ success: true, delivered: true, timestamp: new Date().toISOString() });
  } catch (err) {
    const reason = err instanceof Error ? err.message.slice(0, 180) : 'Failed to reach Google Space webhook.';
    res.status(500).json({ success: false, reason });
  }
});

// ============================================================================
// BAWA & CO. – Automated Customer Email Communication APIs
// ============================================================================

app.get('/api/email/status', (_req: Request, res: Response) => {
  const identity = getEmailSenderIdentity();
  res.json({
    configured: identity.provider !== 'none',
    provider: identity.provider,
    senderName: identity.senderName,
    senderEmail: identity.senderEmail || '',
    replyTo: identity.replyTo || '',
    resendWebhookConfigured: Boolean((process.env.RESEND_WEBHOOK_SECRET || '').trim()),
    publicAppUrl: (process.env.PUBLIC_APP_URL || process.env.APP_URL || 'https://bawa.co').trim(),
    recentWebhookUpdates: Array.from(resendDeliveryUpdates.values()).slice(-50),
  });
});

app.post('/api/email/preview', (req: Request, res: Response) => {
  const body = req.body as {
    event?: string;
    vars?: EmailTemplateVars;
    override?: EmailTemplateOverride;
  };
  const eventKey = String(body?.event || '') as ServerEmailEventKey;
  if (!SERVER_EMAIL_EVENTS.includes(eventKey)) {
    res.status(400).json({ error: 'Invalid email event type.' });
    return;
  }
  const rendered = renderCustomerEmail(eventKey, body?.vars || {}, body?.override);
  res.json(rendered);
});

app.post('/api/email/send', async (req: Request, res: Response) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(emailRateLog, ip, 40)) {
    res.status(429).json({
      success: false,
      status: 'failed',
      detail: 'Email rate limit exceeded. Please wait a minute and retry.',
    });
    return;
  }

  const body = req.body as {
    event?: string;
    eventId?: string;
    to?: string;
    forceResend?: boolean;
    senderName?: string;
    replyTo?: string;
    vars?: EmailTemplateVars;
    override?: EmailTemplateOverride;
  };

  const eventKey = String(body?.event || '') as ServerEmailEventKey;
  if (!SERVER_EMAIL_EVENTS.includes(eventKey)) {
    res.status(400).json({
      success: false,
      status: 'failed',
      detail: 'Unsupported email event key.',
    });
    return;
  }

  const to = String(body?.to || body?.vars?.customerEmail || '').trim().slice(0, 120);
  if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
    res.status(400).json({
      success: false,
      status: 'skipped',
      detail: 'A valid recipient email address is required.',
    });
    return;
  }

  const orderNumber = String(body?.vars?.orderNumber || '').trim().slice(0, 32);
  if (
    (eventKey === 'order_confirmation' ||
      eventKey === 'payment_confirmation' ||
      eventKey === 'order_processing' ||
      eventKey === 'order_packed' ||
      eventKey === 'order_dispatched' ||
      eventKey === 'out_for_delivery' ||
      eventKey === 'order_delivered' ||
      eventKey === 'feedback_followup' ||
      eventKey === 'review_request' ||
      eventKey === 'review_reminder') &&
    !/^BC-[0-9]{6}$/.test(orderNumber)
  ) {
    res.status(400).json({
      success: false,
      status: 'failed',
      detail: 'A valid Order ID (BC-XXXXXX) is required for order lifecycle emails.',
    });
    return;
  }

  // Enforce: payment_confirmation must not claim success without payment ref / paid marker
  if (eventKey === 'payment_confirmation') {
    const statusNorm = String(body?.vars?.paymentStatus || '').toLowerCase();
    const hasPaidSignal =
      statusNorm.includes('paid') || statusNorm.includes('verified') || statusNorm.includes('received');
    if (!hasPaidSignal) {
      res.status(400).json({
        success: false,
        status: 'skipped',
        detail: 'Payment confirmation email blocked: payment is not marked as verified/paid.',
      });
      return;
    }
  }

  const rendered = renderCustomerEmail(
    eventKey,
    {
      ...body?.vars,
      customerEmail: to,
      supportEmail: body?.replyTo || body?.vars?.supportEmail,
    },
    body?.override
  );

  const eventId = String(body?.eventId || '').trim().slice(0, 120);
  const outcome = await sendTransactionalEmail({
    eventId,
    forceResend: Boolean(body?.forceResend),
    to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    senderName: body?.senderName,
    replyTo: body?.replyTo,
    tags: [
      { name: 'event', value: eventKey },
      ...(orderNumber ? [{ name: 'order', value: orderNumber }] : []),
    ],
  });

  res.json({
    ...outcome,
    eventId,
    event: eventKey,
    recipient: to,
    subject: rendered.subject,
  });
});

// ============================================================================
// Lunchtime (2:00–3:00 PM IST) Check-In & Concise Festival Wishes Broadcast
// + Server-Side Gemini AI Styling Concierge (/api/ai/concierge)
// ============================================================================

const aiRateLog = new Map<string, { count: number; resetAt: number }>();

app.get('/api/email/lunchtime-status', (_req: Request, res: Response) => {
  const now = new Date();
  const istParts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(now);
  const istHour24 = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      hour12: false,
    }).format(now)
  );
  res.json({
    isLunchtimeWindow: istHour24 === 14,
    istHour24,
    istTimeLabel: istParts,
    windowLabel: '2:00 PM – 3:00 PM IST',
  });
});

app.post('/api/email/send-broadcast', async (req: Request, res: Response) => {
  const authResult = await verifyAdminOrCronAuth(
    buildWebRequestFromExpress(req),
    getLoyaltyEnvFromProcess()
  );
  if (!authResult.authorized) {
    res.status(401).json({
      error: 'Unauthorized: admin sign-in or cron authorization required.',
    });
    return;
  }

  const body = (req.body || {}) as {
    event?: string;
    festivalName?: string;
    recipients?: Array<{ email?: string; name?: string }>;
    siteUrl?: string;
    override?: EmailTemplateOverride;
  };

  const eventKey = String(body.event || '') as ServerEmailEventKey;
  if (eventKey !== 'lunchtime_checkin' && eventKey !== 'festival_wishes') {
    res.status(400).json({
      error: 'Broadcast event must be lunchtime_checkin or festival_wishes.',
    });
    return;
  }

  const rawList = Array.isArray(body.recipients) ? body.recipients.slice(0, 200) : [];
  const seen = new Set<string>();
  const recipients: Array<{ email: string; name: string }> = [];
  for (const r of rawList) {
    const email = String(r?.email || '').trim().toLowerCase().slice(0, 120);
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || seen.has(email)) continue;
    seen.add(email);
    recipients.push({
      email,
      name: String(r?.name || 'Valued Patron').trim().slice(0, 60) || 'Valued Patron',
    });
  }

  if (recipients.length === 0) {
    res.status(400).json({ error: 'At least one valid recipient email is required.' });
    return;
  }

  const festivalName = String(body.festivalName || 'this joyful festival').trim().slice(0, 48);
  const siteUrl = String(
    body.siteUrl || process.env.PUBLIC_APP_URL || process.env.APP_URL || 'https://bawa.co'
  ).trim();
  const dateStamp = new Date().toISOString().slice(0, 10);

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const results: Array<{ email: string; status: string; detail: string }> = [];

  for (const r of recipients) {
    const rendered = renderCustomerEmail(
      eventKey,
      {
        customerName: r.name,
        customerEmail: r.email,
        festivalName,
        siteUrl,
      },
      body.override
    );

    const slug =
      eventKey === 'festival_wishes'
        ? festivalName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'fest'
        : dateStamp;

    const outcome = await sendTransactionalEmail({
      eventId: `${eventKey}_${slug}_${r.email.replace(/[^a-z0-9]/g, '_')}`,
      to: r.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      tags: [{ name: 'event', value: eventKey }],
    });

    if (outcome.success || outcome.status === 'accepted') {
      sent += 1;
    } else if (outcome.status === 'skipped' || outcome.status === 'not_configured') {
      skipped += 1;
    } else {
      failed += 1;
    }
    results.push({ email: r.email, status: outcome.status, detail: outcome.detail });
  }

  res.json({ sent, skipped, failed, total: recipients.length, results });
});

const reverseGeoCache = new Map<
  string,
  { expiresAt: number; data: { city: string; state: string; country: string } }
>();

app.get('/api/location/reverse', async (req: Request, res: Response) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(aiRateLog, ip, 30)) {
    res.status(429).json({ error: 'Too many location lookups right now.' });
    return;
  }

  const lat = Number(req.query.lat);
  const lon = Number(req.query.lon);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    res.status(400).json({ error: 'Valid latitude and longitude are required.' });
    return;
  }

  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = reverseGeoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    res.json({ ...cached.data, cached: true });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat.toFixed(4)
    )}&lon=${encodeURIComponent(lon.toFixed(4))}&zoom=10&addressdetails=1`;
    const geoRes = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'BawaAndCoStore/1.0 (https://bawaandco.in)',
        'Accept-Language': 'en',
      },
    });
    if (!geoRes.ok) {
      res.status(502).json({ error: 'Could not resolve city from coordinates.' });
      return;
    }
    const payload = (await geoRes.json()) as {
      address?: Record<string, string | undefined>;
      name?: string;
    };
    const addr = payload.address || {};
    const city = String(
      addr.city ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        addr.suburb ||
        addr.county ||
        addr.state_district ||
        addr.state ||
        payload.name ||
        ''
    )
      .replace(/\s+(Tahsil|Tehsil|District|Municipal Corporation)$/i, '')
      .trim()
      .slice(0, 48);
    const state = String(addr.state || '').trim().slice(0, 48);
    const country = String(addr.country || '').trim().slice(0, 48);

    if (!city) {
      res.status(404).json({ error: 'City could not be determined for this location.' });
      return;
    }

    const result = { city, state, country };
    reverseGeoCache.set(cacheKey, {
      expiresAt: Date.now() + 60 * 60 * 1000,
      data: result,
    });
    if (reverseGeoCache.size > 500) {
      const oldestKey = reverseGeoCache.keys().next().value;
      if (oldestKey) reverseGeoCache.delete(oldestKey);
    }
    res.json(result);
  } catch {
    res.status(504).json({ error: 'Location lookup timed out.' });
  } finally {
    clearTimeout(timer);
  }
});

app.post('/api/ai/concierge', async (req: Request, res: Response) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(aiRateLog, ip, 25)) {
    res.status(429).json({
      error: 'Too many stylist messages right now. Please wait a moment and try again.',
    });
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    res.status(503).json({
      error: 'AI Concierge needs GEMINI_API_KEY configured on the server.',
    });
    return;
  }

  const body = (req.body || {}) as {
    message?: string;
    history?: Array<{ role?: string; text?: string }>;
    context?: {
      userName?: string;
      city?: string;
      language?: string;
      mood?: string;
      catalog?: Array<{
        name?: string;
        category?: string;
        price?: number;
        weightGrams?: number;
        material?: string;
        finishes?: string[];
      }>;
    };
  };

  const message = String(body.message || '').trim().slice(0, 800);
  if (!message) {
    res.status(400).json({ error: 'Please type a message for the AI Concierge.' });
    return;
  }

  const userName = String(body.context?.userName || '').trim().slice(0, 60);
  const city = String(body.context?.city || 'India').trim().slice(0, 48);
  const language = String(body.context?.language || 'English / Hinglish').trim().slice(0, 48);
  const mood = String(body.context?.mood || 'Happy').trim().slice(0, 32);
  const catalogLines = Array.isArray(body.context?.catalog)
    ? body.context!.catalog!
        .slice(0, 18)
        .map(
          (p) =>
            `- ${String(p.name || 'Piece').slice(0, 60)} (${String(p.category || '').slice(0, 30)}, ₹${Number(
              p.price || 0
            )}, ${Number(p.weightGrams || 0)}g, finishes: ${(Array.isArray(p.finishes) ? p.finishes : [])
              .slice(0, 3)
              .join('/')})`
        )
        .join('\n')
    : '';

  const historyLines = Array.isArray(body.history)
    ? body.history
        .slice(-6, -1)
        .map((m) => `${m.role === 'assistant' ? 'Stylist' : 'Customer'}: ${String(m.text || '').trim().slice(0, 350)}`)
        .filter((line) => line.length > 10)
        .join('\n')
    : '';

  const systemInstruction = [
    'You are AURELIA, the warm, intelligent, fashionable, and approachable personal jewellery stylist at Bawa & Co.',
    'Personality & Voice:',
    '- Speak naturally like a trusted personal stylist and friend — graceful, confident, warm, and genuinely attentive. Never sound robotic, scripted, or overly formal.',
    '- Do not use marketing slogans about being AI or label yourself as a bot.',
    '- Help patrons discover the right jhumkas and collections, match jewellery to outfits and occasions (weddings, sangeet, Anand Karaj, office, gifting), explain materials/weight/care, and guide them smoothly with payments, shipping, and order tracking.',
    'Brand Knowledge:',
    '- Handmade, personalized, and customizable jhumkas crafted in small batches by skilled artisans. Studio headquarters in Hoshiarpur, Punjab (PIN 146001) with workshops in Gujarat.',
    '- Collections: Polki Kundan, Antique Temple Gold, Rose Meenakari, Pearl Drops, Oxidized Silver, Festive Edit, Best Sellers, and Offers & Sale.',
    '- Shipping & Payments: Free insured BlueDart delivery on orders ₹1,000 and above across India (flat ₹100 below ₹1,000). Supports Razorpay prepaid (UPI, cards, net banking) and Cash on Delivery.',
    '- Customization & Support: Custom bead colours, pearl drops, finish tweaks, and gifting notes can be arranged via Order Booking or WhatsApp (+91 7696667410).',
    `Patron Context: Name=${userName || 'Guest'}, Location=${city}, Preferred Language/Vibe=${language}, Mood=${mood}.`,
    'Reply concisely (2–5 crisp sentences or short clean picks), matching the patron’s natural language warmth (polished Punjabi warmth for Hoshiarpur/Punjab, natural English or Hinglish as appropriate). Mention exact piece names from the catalogue when relevant so they can tap directly to view them. Never invent fake prices, policies, or order IDs.',
    catalogLines ? `Current Catalogue:\n${catalogLines}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const promptInput = historyLines
    ? `Recent conversation:\n${historyLines}\n\nCustomer now asks: ${message}`
    : message;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' }, timeout: 12000 },
    });
    const interaction = await Promise.race([
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction: systemInstruction,
        input: promptInput,
        store: false,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('timeout waiting for Aurelia')), 15000)
      ),
    ]);
    const reply = String(interaction.output_text || '').trim();
    if (!reply) {
      res.status(502).json({
        error: 'Aurelia returned an empty note. Please try asking another way.',
      });
      return;
    }
    res.json({ reply });
  } catch (err) {
    const detail = err instanceof Error ? err.message.slice(0, 260) : 'Gemini service error.';
    const isRateLimit = /429|rate limit|quota/i.test(detail);
    const isTimeout = /timeout|aborted|deadline/i.test(detail);
    console.error('[Aurelia] error:', detail);
    res.status(isRateLimit ? 429 : isTimeout ? 504 : 502).json({
      error: isRateLimit
        ? 'Aurelia is receiving a lot of messages right now. Please try again in a moment.'
        : isTimeout
          ? 'Aurelia took a little too long to reply. Please try sending your message again.'
          : 'Aurelia could not respond right now. Please try again in a moment.',
    });
  }
});

app.post('/api/ai/greeting', async (req: Request, res: Response) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(aiRateLog, ip, 30)) {
    res.status(429).json({ error: 'Too many greeting refreshes right now.' });
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    res.status(503).json({ error: 'Greeting service unavailable.' });
    return;
  }

  const body = (req.body || {}) as {
    userName?: string;
    city?: string;
    language?: string;
    mood?: string;
    timeSlot?: string;
    previousLine?: string;
    purpose?: string;
  };

  const firstName = String(body.userName || '').trim().split(/\s+/)[0]?.slice(0, 32) || '';
  const city = String(body.city || 'Hoshiarpur').trim().slice(0, 48);
  const language = String(body.language || 'Punjabi').trim().slice(0, 48);
  const mood = String(body.mood || 'Happy').trim().slice(0, 32);
  const timeSlot = String(body.timeSlot || 'afternoon').trim().slice(0, 16);
  const previousLine = String(body.previousLine || '').trim().slice(0, 180);
  const purpose = body.purpose === 'aurelia_welcome' ? 'aurelia_welcome' : 'bar';

  const systemInstruction =
    purpose === 'aurelia_welcome'
      ? [
          'You write the opening welcome dialogue for AURELIA, the warm, fashionable, approachable personal jewellery companion at Bawa & Co. (a luxury handmade jhumka house rooted in Hoshiarpur, Punjab).',
          'Return ONLY valid JSON with two string fields: {"salutation":"...","line":"..."}. No markdown fences, no extra text.',
          '- salutation: A warm 1–3 word regional greeting matching their language/city (e.g., "Sat Sri Akal" for Punjab/Hoshiarpur/Amritsar/Chandigarh/Ludhiana; "Namaste" for Delhi/Jaipur/UP/Rajasthan/MP/Bihar/Haryana; "Kem Cho" for Gujarat/Ahmedabad/Surat; "Namaskar" for Maharashtra/Mumbai/Pune; "Nomoshkar" for West Bengal/Kolkata; "Vanakkam" for Tamil Nadu/Chennai; "Namaskaram" for Telangana/AP/Karnataka/Kerala; "Hello" for other/global).',
          '- line: 2 short warm sentences (max 34 words total) introducing Aurelia naturally — e.g., mentioning she is Aurelia, their personal jewellery companion at Bawa & Co., weaving in their city subtly and matching their regional warmth (for Punjab, a light natural Punjabi touch or crisp warm English without mixing Hindi/Urdu words). End warmly offering to help find their perfect sparkle or outfit pairing. Never mention AI, bots, or internal labels.',
        ].join('\n')
      : [
          'You write a single, warm, refined welcome greeting for the top bar of Bawa & Co., a handmade Indian jhumka house rooted in Hoshiarpur, Punjab.',
          'Return ONLY valid JSON with two short string fields: {"salutation":"...","line":"..."}. No markdown fences, no commentary.',
          '- salutation: 1 to 3 words in the customer’s regional language (e.g., "Sat Sri Akal" or "Jee Aayan Nu" for Punjabi; "Namaste" for Hindi; "Kem Cho" for Gujarati; "Namaskar" for Marathi; "Nomoshkar" for Bengali; "Vanakkam" for Tamil; "Namaskaram" for Telugu/Malayalam; "Hello" or "Warm welcome" for English). Do NOT include the customer’s name in salutation (the UI appends it).',
          '- line: ONE natural, elegant sentence (max 16 words) written authentically in their language (Roman script only). For Punjabi, use simple, clean, everyday Punjabi spoken in Hoshiarpur (e.g., "tuhada", "hathan naal bane", "sade") — never mix Hindi or Urdu words and never invent unusual spellings.',
          '- Naturally reference their city, time of day, or mood in a subtle, graceful way. Never include internal labels like "Afternoon Thought", "Morning Vibe", or "Thought of the Day". Never use quotation marks inside line.',
        ].join('\n');

  const prompt = [
    `City: ${city}`,
    `Language: ${language}`,
    `Mood: ${mood}`,
    `Time of day (IST): ${timeSlot}`,
    firstName
      ? purpose === 'aurelia_welcome'
        ? `Customer first name (you may greet them warmly by name once): ${firstName}`
        : `Customer first name (do not repeat in salutation): ${firstName}`
      : '',
    previousLine ? `Avoid repeating this previous greeting: ${previousLine}` : '',
    purpose === 'aurelia_welcome'
      ? 'Generate Aurelia’s fresh, location-aware welcome JSON now.'
      : 'Generate a fresh, unique greeting JSON now.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' }, timeout: 9000 },
    });
    const interaction = await Promise.race([
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction: systemInstruction,
        input: prompt,
        store: false,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), 10000)
      ),
    ]);
    const raw = String(interaction.output_text || '').trim();
    const cleaned = raw.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      res.status(502).json({ error: 'Invalid greeting format.' });
      return;
    }
    const parsed = JSON.parse(jsonMatch[0]) as { salutation?: string; line?: string };
    const salutation = String(parsed.salutation || '').trim().slice(0, 48);
    const line = String(parsed.line || '')
      .trim()
      .slice(0, purpose === 'aurelia_welcome' ? 280 : 180);
    if (!salutation || !line) {
      res.status(502).json({ error: 'Incomplete greeting generated.' });
      return;
    }
    res.json({ salutation, line, dynamic: true });
  } catch (err) {
    const detail = err instanceof Error ? err.message.slice(0, 160) : 'error';
    console.error('[Greeting] error:', detail);
    res.status(502).json({ error: 'Could not generate a fresh greeting right now.' });
  }
});

// ============================================================================
// Customer Loyalty, 30-Day Retention & Birthday Rewards API Routes
// (Mirrors Cloudflare Pages Functions under /functions/api/loyalty/*)
// ============================================================================

app.get('/api/loyalty/status', (_req: Request, res: Response) => {
  res.json(getLoyaltyProviderReadiness(getLoyaltyEnvFromProcess()));
});

app.post('/api/loyalty/validate-coupon', (req: Request, res: Response) => {
  const body = (req.body || {}) as {
    coupon?: LoyaltyCouponPayload;
    items?: CouponCartItem[];
    subtotal?: number;
    customerUid?: string;
    customerEmail?: string;
    customerPhone?: string;
    alreadyAppliedCode?: string;
    allowStacking?: boolean;
  };
  if (!body.coupon || typeof body.coupon !== 'object' || !body.coupon.code) {
    res.status(400).json({ valid: false, reason: 'Coupon payload is required.' });
    return;
  }
  const safeItems = Array.isArray(body.items)
    ? body.items.slice(0, 20).map((it) => ({
        productId: String(it?.productId || ''),
        productName: String(it?.productName || '').slice(0, 100),
        unitPrice: Number(it?.unitPrice || 0),
        quantity: Math.max(1, Math.min(20, Math.floor(Number(it?.quantity || 1)))),
      }))
    : [];
  const computedSubtotal = safeItems.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);
  const safeSubtotal =
    Number.isFinite(Number(body.subtotal)) && Number(body.subtotal) > 0
      ? Math.min(Number(body.subtotal), computedSubtotal > 0 ? computedSubtotal : Number(body.subtotal))
      : computedSubtotal;

  const result = validateAndCalculateCoupon({
    coupon: body.coupon,
    items: safeItems,
    subtotal: safeSubtotal,
    customerUid: String(body.customerUid || ''),
    customerEmail: String(body.customerEmail || ''),
    customerPhone: String(body.customerPhone || ''),
    alreadyAppliedCode: String(body.alreadyAppliedCode || ''),
    allowStacking: Boolean(body.allowStacking),
  });
  res.status(result.valid ? 200 : 400).json(result);
});

app.post('/api/loyalty/send-campaign', async (req: Request, res: Response) => {
  const env = getLoyaltyEnvFromProcess();
  const auth = await verifyAdminOrCronAuth(buildWebRequestFromExpress(req), env);
  if (!auth.authorized) {
    res.status(401).json({ error: 'Unauthorized: admin sign-in or cron secret required.' });
    return;
  }
  const d = (req.body || {}) as {
    campaignType?: LoyaltyCampaignType;
    campaignKey?: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    couponCode?: string;
    discountPercent?: number;
    expiryDateLabel?: string;
    singleProductOnly?: boolean;
    whatsappMarketingConsent?: boolean;
    emailMarketingConsent?: boolean;
    marketingOptOut?: boolean;
    channels?: Array<'whatsapp' | 'email'>;
    whatsappTemplateName?: string;
    siteUrl?: string;
  };
  const campaignType: LoyaltyCampaignType =
    d.campaignType === 'birthday_20' || d.campaignType === 'retention_30d' || d.campaignType === 'manual'
      ? d.campaignType
      : 'manual';
  const couponCode = String(d.couponCode || '').trim().toUpperCase();
  if (!couponCode || !/^[A-Z0-9-]{3,24}$/.test(couponCode)) {
    res.status(400).json({ error: 'Valid coupon code is required.' });
    return;
  }
  const campaignKey = String(d.campaignKey || `${campaignType}_${couponCode}`).trim().slice(0, 140);
  const customerName = String(d.customerName || 'Valued Patron').trim().slice(0, 80);
  const discountPercent = Math.min(80, Math.max(1, Number(d.discountPercent || (campaignType === 'birthday_20' ? 20 : 10))));
  const expiryDateLabel = String(d.expiryDateLabel || 'Soon').trim().slice(0, 40);
  const channels = Array.isArray(d.channels) && d.channels.length > 0 ? d.channels : ['whatsapp', 'email'];

  const outcomes: LoyaltyCampaignSendOutcome[] = [];
  if (channels.includes('whatsapp')) {
    const templateName = String(
      d.whatsappTemplateName ||
        (campaignType === 'birthday_20'
          ? env.WHATSAPP_BIRTHDAY_TEMPLATE || 'bawa_birthday_20'
          : env.WHATSAPP_RETENTION_TEMPLATE || 'bawa_retention_10')
    ).trim();
    outcomes.push(
      await sendWhatsAppTemplateMessage({
        env,
        toPhone: String(d.customerPhone || ''),
        templateName,
        customerName,
        couponCode,
        discountPercent,
        expiryDateLabel,
        campaignKey,
        consentGiven: Boolean(d.whatsappMarketingConsent),
        marketingOptOut: Boolean(d.marketingOptOut),
      })
    );
  }
  if (channels.includes('email')) {
    outcomes.push(
      await sendLoyaltyEmailMessage({
        env,
        toEmail: String(d.customerEmail || ''),
        campaignType,
        customerName,
        couponCode,
        discountPercent,
        expiryDateLabel,
        singleProductOnly: Boolean(d.singleProductOnly ?? campaignType === 'birthday_20'),
        siteUrl: d.siteUrl,
        campaignKey,
        consentGiven: Boolean(d.emailMarketingConsent),
        marketingOptOut: Boolean(d.marketingOptOut),
      })
    );
  }
  res.json({ campaignKey, couponCode, actor: auth.actor, outcomes });
});

app.post('/api/loyalty/run-daily', async (req: Request, res: Response) => {
  const env = getLoyaltyEnvFromProcess();
  const auth = await verifyAdminOrCronAuth(buildWebRequestFromExpress(req), env);
  if (!auth.authorized) {
    res.status(401).json({ error: 'Unauthorized: admin sign-in or cron secret required.' });
    return;
  }
  const body = (req.body || {}) as {
    customers?: LoyaltyCustomerInput[];
    existingCampaignKeys?: string[];
    settings?: {
      retentionEnabled?: boolean;
      retentionDays?: number;
      retentionDiscountPercent?: number;
      retentionExpiryDays?: number;
      retentionWhatsAppTemplate?: string;
      birthdayEnabled?: boolean;
      birthdayDiscountPercent?: number;
      birthdayExpiryDays?: number;
      birthdaySingleProductOnly?: boolean;
      birthdayWhatsAppTemplate?: string;
      websiteUrl?: string;
    };
    dryRun?: boolean;
  };
  const customers = Array.isArray(body.customers) ? body.customers.slice(0, 500) : [];
  const existingKeys = new Set(Array.isArray(body.existingCampaignKeys) ? body.existingCampaignKeys : []);
  const s = body.settings || {};

  const retentionEnabled = s.retentionEnabled !== false;
  const retentionDays = Math.min(365, Math.max(1, Number(s.retentionDays || 30)));
  const retentionPct = Math.min(80, Math.max(1, Number(s.retentionDiscountPercent || 10)));
  const retentionExpiryDays = Math.min(180, Math.max(1, Number(s.retentionExpiryDays || 14)));
  const retentionTemplate = String(s.retentionWhatsAppTemplate || env.WHATSAPP_RETENTION_TEMPLATE || 'bawa_retention_10').trim();

  const birthdayEnabled = s.birthdayEnabled !== false;
  const birthdayPct = Math.min(80, Math.max(1, Number(s.birthdayDiscountPercent || 20)));
  const birthdayExpiryDays = Math.min(90, Math.max(1, Number(s.birthdayExpiryDays || 7)));
  const birthdaySingleProduct = s.birthdaySingleProductOnly !== false;
  const birthdayTemplate = String(s.birthdayWhatsAppTemplate || env.WHATSAPP_BIRTHDAY_TEMPLATE || 'bawa_birthday_20').trim();

  const now = new Date();
  const nowMs = now.getTime();
  const todayIst = getIstDateParts(now);
  const dryRun = Boolean(body.dryRun);

  const formatExpiry = (days: number) => {
    const exp = new Date(nowMs + days * 24 * 60 * 60 * 1000);
    return {
      iso: exp.toISOString(),
      label: exp.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata',
      }),
    };
  };

  const results: Array<{
    customerId: string;
    customerName: string;
    campaignType: 'retention_30d' | 'birthday_20';
    campaignKey: string;
    couponCode: string;
    discountPercent: number;
    singleProductOnly: boolean;
    expiresAtIso: string;
    outcomes: LoyaltyCampaignSendOutcome[];
  }> = [];
  let skippedDuplicates = 0;
  let skippedOptOuts = 0;

  for (const cust of customers) {
    const customerId = String(cust?.customerId || '').trim().slice(0, 128);
    const fullName = String(cust?.fullName || 'Valued Patron').trim().slice(0, 80);
    if (!customerId) continue;
    const optedOut = Boolean(cust.marketingOptOut);
    const hasAnyConsent = !optedOut && (Boolean(cust.whatsappMarketingConsent) || Boolean(cust.emailMarketingConsent));

    if (retentionEnabled && isEligibleForRetention(cust.lastCompletedOrderIso, retentionDays, nowMs)) {
      const orderDayKey = String(cust.lastCompletedOrderIso || '').slice(0, 10) || 'unknown';
      const campaignKey = `retention_30d_${customerId}_${orderDayKey}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 140);
      if (existingKeys.has(campaignKey)) {
        skippedDuplicates += 1;
      } else if (!hasAnyConsent) {
        skippedOptOuts += 1;
      } else {
        const exp = formatExpiry(retentionExpiryDays);
        const couponCode = generateLoyaltyCouponCode('retention_30d', retentionPct);
        const outcomes: LoyaltyCampaignSendOutcome[] = [];
        if (!dryRun) {
          outcomes.push(
            await sendWhatsAppTemplateMessage({
              env,
              toPhone: cust.phone,
              templateName: retentionTemplate,
              customerName: fullName,
              couponCode,
              discountPercent: retentionPct,
              expiryDateLabel: exp.label,
              campaignKey,
              consentGiven: Boolean(cust.whatsappMarketingConsent),
              marketingOptOut: optedOut,
            })
          );
          outcomes.push(
            await sendLoyaltyEmailMessage({
              env,
              toEmail: cust.email,
              campaignType: 'retention_30d',
              customerName: fullName,
              couponCode,
              discountPercent: retentionPct,
              expiryDateLabel: exp.label,
              singleProductOnly: false,
              siteUrl: s.websiteUrl,
              campaignKey,
              consentGiven: Boolean(cust.emailMarketingConsent),
              marketingOptOut: optedOut,
            })
          );
        }
        results.push({
          customerId,
          customerName: fullName,
          campaignType: 'retention_30d',
          campaignKey,
          couponCode,
          discountPercent: retentionPct,
          singleProductOnly: false,
          expiresAtIso: exp.iso,
          outcomes,
        });
      }
    }

    if (birthdayEnabled && isBirthdayTodayIst(cust.dateOfBirth, now)) {
      const campaignKey = `birthday_20_${customerId}_${todayIst.year}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 140);
      if (existingKeys.has(campaignKey)) {
        skippedDuplicates += 1;
      } else if (!hasAnyConsent) {
        skippedOptOuts += 1;
      } else {
        const exp = formatExpiry(birthdayExpiryDays);
        const couponCode = generateLoyaltyCouponCode('birthday_20', birthdayPct);
        const outcomes: LoyaltyCampaignSendOutcome[] = [];
        if (!dryRun) {
          outcomes.push(
            await sendWhatsAppTemplateMessage({
              env,
              toPhone: cust.phone,
              templateName: birthdayTemplate,
              customerName: fullName,
              couponCode,
              discountPercent: birthdayPct,
              expiryDateLabel: exp.label,
              campaignKey,
              consentGiven: Boolean(cust.whatsappMarketingConsent),
              marketingOptOut: optedOut,
            })
          );
          outcomes.push(
            await sendLoyaltyEmailMessage({
              env,
              toEmail: cust.email,
              campaignType: 'birthday_20',
              customerName: fullName,
              couponCode,
              discountPercent: birthdayPct,
              expiryDateLabel: exp.label,
              singleProductOnly: birthdaySingleProduct,
              siteUrl: s.websiteUrl,
              campaignKey,
              consentGiven: Boolean(cust.emailMarketingConsent),
              marketingOptOut: optedOut,
            })
          );
        }
        results.push({
          customerId,
          customerName: fullName,
          campaignType: 'birthday_20',
          campaignKey,
          couponCode,
          discountPercent: birthdayPct,
          singleProductOnly: birthdaySingleProduct,
          expiresAtIso: exp.iso,
          outcomes,
        });
      }
    }
  }

  res.json({
    runAtIso: now.toISOString(),
    istDate: todayIst.ymd,
    actor: auth.actor,
    dryRun,
    evaluatedCustomers: customers.length,
    processedCount: results.length,
    skippedDuplicates,
    skippedOptOuts,
    results,
  });
});

app.get('/api/loyalty/unsubscribe', async (req: Request, res: Response) => {
  const env = getLoyaltyEnvFromProcess();
  const email = normalizeEmail(String(req.query.email || ''));
  const token = String(req.query.token || '').trim();
  if (!email || !token) {
    res.status(400).json({ valid: false, error: 'Missing unsubscribe parameters.' });
    return;
  }
  const valid = await verifyUnsubscribeToken(email, token, env);
  res.status(valid ? 200 : 403).json({ valid, email: valid ? email : '' });
});

app.post('/api/loyalty/unsubscribe', async (req: Request, res: Response) => {
  const env = getLoyaltyEnvFromProcess();
  const body = (req.body || {}) as { email?: string; token?: string };
  const email = normalizeEmail(String(req.query.email || body.email || ''));
  const token = String(req.query.token || body.token || '').trim();
  if (!email || !token) {
    res.status(400).json({ unsubscribed: false, error: 'Missing email or unsubscribe token.' });
    return;
  }
  const valid = await verifyUnsubscribeToken(email, token, env);
  if (!valid) {
    res.status(403).json({ unsubscribed: false, error: 'Invalid or expired unsubscribe link.' });
    return;
  }
  await markEmailUnsubscribed(email, env);
  res.json({
    unsubscribed: true,
    email,
    message: 'You have been unsubscribed from Bawa & Co. promotional emails.',
  });
});

app.post('/api/reviews/send-collection', async (req: Request, res: Response) => {
  const ip = req.ip || 'local';
  if (!checkRateLimit(notifyRateLog, ip, 30)) {
    res.status(429).json({ error: 'Rate limit exceeded.' });
    return;
  }

  const body = (req.body || {}) as {
    orderNumber?: string;
    stage?: 'initial' | 'reminder';
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    productName?: string;
    deliveryDate?: string;
    reviewUrl?: string;
    feedbackUrl?: string;
    siteUrl?: string;
    rewardNote?: string;
    preferredChannel?: 'whatsapp_and_email' | 'email' | 'whatsapp';
    whatsappOptIn?: boolean;
    marketingOptOut?: boolean;
  };

  const orderNumber = String(body.orderNumber || '').trim();
  if (!/^BC-[0-9]{6}$/.test(orderNumber)) {
    res.status(400).json({ error: 'Valid Order ID (BC-XXXXXX) is required.' });
    return;
  }

  const stage = body.stage === 'reminder' ? 'reminder' : 'initial';
  const customerName = String(body.customerName || 'Valued Client').trim().slice(0, 80);
  const customerEmail = String(body.customerEmail || '').trim().slice(0, 120);
  const customerPhoneDigits = String(body.customerPhone || '').replace(/\D/g, '');
  const normalizedWaPhone =
    customerPhoneDigits.length === 10 ? `91${customerPhoneDigits}` : customerPhoneDigits;
  const productName = String(body.productName || 'Bawa & Co. Jewellery').trim().slice(0, 100);
  const rawReviewUrl = String(body.reviewUrl || '').trim();
  const safeReviewUrl =
    rawReviewUrl.startsWith('https://') || rawReviewUrl.startsWith('http://')
      ? rawReviewUrl
      : '';
  const preferredChannel = body.preferredChannel || 'whatsapp_and_email';
  const wantEmail = preferredChannel === 'whatsapp_and_email' || preferredChannel === 'email';
  const wantWhatsapp = preferredChannel === 'whatsapp_and_email' || preferredChannel === 'whatsapp';

  if (body.marketingOptOut === true) {
    res.json({
      orderNumber,
      stage,
      email: { channel: 'email', status: 'skipped', detail: 'Customer opted out of follow-up communications.' },
      whatsapp: { channel: 'whatsapp', status: 'skipped', detail: 'Customer opted out of follow-up communications.' },
    });
    return;
  }

  let emailOutcome: {
    channel: 'email';
    status: 'sent' | 'skipped' | 'not_configured' | 'failed';
    detail: string;
    messageId?: string;
  } = {
    channel: 'email',
    status: 'skipped',
    detail: 'Email channel not selected.',
  };

  if (wantEmail) {
    if (!customerEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customerEmail)) {
      emailOutcome = {
        channel: 'email',
        status: 'skipped',
        detail: 'No valid email address on order.',
      };
    } else {
      const eventKey: ServerEmailEventKey = stage === 'reminder' ? 'review_reminder' : 'review_request';
      const rendered = renderCustomerEmail(eventKey, {
        customerName,
        customerEmail,
        orderNumber,
        productName,
        deliveryDate: String(body.deliveryDate || '').slice(0, 40),
        reviewUrl: safeReviewUrl || undefined,
        feedbackUrl: body.feedbackUrl,
        siteUrl: body.siteUrl,
        rewardNote: body.rewardNote,
      });
      const tx = await sendTransactionalEmail({
        eventId: `review_${stage}_${orderNumber}`,
        to: customerEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        tags: [
          { name: 'event', value: eventKey },
          { name: 'order', value: orderNumber },
        ],
      });
      emailOutcome = {
        channel: 'email',
        status:
          tx.status === 'accepted'
            ? 'sent'
            : tx.status === 'not_configured'
              ? 'not_configured'
              : tx.status === 'skipped'
                ? 'skipped'
                : 'failed',
        detail: tx.detail,
        messageId: tx.messageId,
      };
    }
  }

  let whatsappOutcome: {
    channel: 'whatsapp';
    status: 'sent' | 'skipped' | 'not_configured' | 'failed';
    detail: string;
    messageId?: string;
  } = {
    channel: 'whatsapp',
    status: 'skipped',
    detail: 'WhatsApp channel not selected.',
  };

  if (wantWhatsapp) {
    if (body.whatsappOptIn === false) {
      whatsappOutcome = {
        channel: 'whatsapp',
        status: 'skipped',
        detail: 'Customer did not opt in to WhatsApp updates.',
      };
    } else if (normalizedWaPhone.length < 11) {
      whatsappOutcome = {
        channel: 'whatsapp',
        status: 'skipped',
        detail: 'Invalid phone number for WhatsApp.',
      };
    } else {
      const wa = getWhatsAppConfig();
      if (!wa) {
        whatsappOutcome = {
          channel: 'whatsapp',
          status: 'not_configured',
          detail: 'WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are not configured.',
        };
      } else {
        try {
          const waBody =
            stage === 'reminder'
              ? `Namaste ${customerName}, just a gentle reminder from Bawa & Co. – Maison Aurelle regarding your ${productName} (Order ${orderNumber}). Share your honest review (English or Hinglish) & upload a photo here: ${safeReviewUrl || body.siteUrl || ''}`
              : `Namaste ${customerName}, thank you for receiving ${productName} (Order ${orderNumber}) from Bawa & Co. – Maison Aurelle! We'd love your honest review (with photo) here: ${safeReviewUrl || body.siteUrl || ''}`;
          const waRes = await fetch(
            `https://graph.facebook.com/v19.0/${encodeURIComponent(wa.phoneNumberId)}/messages`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${wa.token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                to: normalizedWaPhone,
                type: 'text',
                text: { preview_url: true, body: waBody.slice(0, 900) },
              }),
            }
          );
          const waJson = (await waRes.json().catch(() => ({}))) as {
            messages?: Array<{ id?: string }>;
            error?: { message?: string };
          };
          if (waRes.ok) {
            whatsappOutcome = {
              channel: 'whatsapp',
              status: 'sent',
              detail: 'Sent via Meta WhatsApp Cloud API.',
              messageId: waJson.messages?.[0]?.id,
            };
          } else {
            whatsappOutcome = {
              channel: 'whatsapp',
              status: 'failed',
              detail: waJson.error?.message || `WhatsApp API HTTP ${waRes.status}`,
            };
          }
        } catch (err) {
          whatsappOutcome = {
            channel: 'whatsapp',
            status: 'failed',
            detail: err instanceof Error ? err.message.slice(0, 180) : 'WhatsApp delivery failed.',
          };
        }
      }
    }
  }

  res.json({
    orderNumber,
    stage,
    email: emailOutcome,
    whatsapp: whatsappOutcome,
  });
});

async function startServer() {
  if (!isProduction) {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Keep all Vite client exports (updateStyle, injectQuery, createHotContext, ErrorOverlay)
    // while disabling the WebSocket transport handshake when HMR is disabled in preview iframes.
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distDir, 'index.html');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('offline.html')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(503).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bawa & Co. server running on http://localhost:${PORT}`);
  });
}

void startServer();

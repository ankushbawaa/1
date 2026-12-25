/**
 * Shared Cloudflare Pages Functions utilities for Razorpay endpoints.
 * Uses strictly Web Standard APIs (Web Crypto HMAC-SHA256, fetch, btoa)
 * so every handler runs natively on Cloudflare Workers / Pages Functions
 * with zero Node.js built-in dependencies.
 *
 * Files prefixed with "_" are ignored as routes by Cloudflare Pages.
 */

export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface CloudflareEnv {
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  /** Optional KV binding for durable cross-isolate duplicate webhook protection */
  RAZORPAY_WEBHOOK_EVENTS?: KVNamespaceLike;
  /** Optional integrations reported by /api/integrations/status */
  SMTP_HOST?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  RESEND_API_KEY?: string;
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  DELHIVERY_API_TOKEN?: string;
  SHIPROCKET_EMAIL?: string;
  SHIPROCKET_PASSWORD?: string;
  BLUEDART_API_KEY?: string;
  COURIER_WEBHOOK_SECRET?: string;
}

export interface PagesFunctionContext<Env = CloudflareEnv> {
  request: Request;
  env: Env;
  params: Record<string, string | string[]>;
  next: () => Promise<Response>;
  waitUntil: (promise: Promise<unknown>) => void;
}

export type CloudflarePagesFunction<Env = CloudflareEnv> = (
  context: PagesFunctionContext<Env>
) => Response | Promise<Response>;

const RAZORPAY_KEY_ID_RE = /^rzp_(test|live)_[A-Za-z0-9]+$/;
const HEX_64_RE = /^[a-fA-F0-9]{64}$/;
const TEXT_ENCODER = new TextEncoder();

export function jsonResponse(
  data: Record<string, unknown>,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders || {}),
    },
  });
}

export function getRazorpayCreds(
  env: CloudflareEnv
): { keyId: string; keySecret: string } | null {
  const keyId = String(env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return null;
  if (!RAZORPAY_KEY_ID_RE.test(keyId)) return null;
  return { keyId, keySecret };
}

export function basicAuthHeader(keyId: string, keySecret: string): string {
  const raw = `${keyId}:${keySecret}`;
  const bytes = TEXT_ENCODER.encode(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `Basic ${btoa(binary)}`;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return bytesToHex(new Uint8Array(digest));
}

export async function hmacSha256Hex(
  secret: string,
  payload: string | Uint8Array
): Promise<string> {
  const keyBytes = TEXT_ENCODER.encode(secret);
  const dataBytes = typeof payload === 'string' ? TEXT_ENCODER.encode(payload) : new Uint8Array(payload);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, dataBytes);
  return bytesToHex(new Uint8Array(signature));
}

/**
 * Constant-time comparison for 64-character hex HMAC-SHA256 digests.
 */
export function constantTimeEqualHex(a: string, b: string): boolean {
  if (!HEX_64_RE.test(a) || !HEX_64_RE.test(b)) return false;
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  let diff = 0;
  for (let i = 0; i < 64; i += 1) {
    diff |= la.charCodeAt(i) ^ lb.charCodeAt(i);
  }
  return diff === 0;
}

export function getClientKey(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

// Per-isolate bounded rate limit buckets
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(scope: string, clientKey: string, maxPerMinute: number): boolean {
  const now = Date.now();
  const key = `${scope}:${clientKey}`;
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    if (rateBuckets.size > 1000) {
      const oldest = rateBuckets.keys().next().value;
      if (oldest) rateBuckets.delete(oldest);
    }
    rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= maxPerMinute) return false;
  bucket.count += 1;
  return true;
}

// Bounded in-memory duplicate webhook guard (per isolate, 24h TTL, max 2000 entries)
const processedWebhookEvents = new Map<string, number>();
const WEBHOOK_TTL_MS = 24 * 60 * 60 * 1000;
const WEBHOOK_KV_TTL_SEC = 7 * 24 * 60 * 60;

/**
 * Returns true if the webhook event ID was already processed (duplicate replay).
 * Uses optional Cloudflare KV (`RAZORPAY_WEBHOOK_EVENTS`) for durable cross-edge
 * protection, plus an in-memory bounded cache within each isolate.
 */
export async function isDuplicateWebhookEvent(
  eventId: string,
  env: CloudflareEnv
): Promise<boolean> {
  const cleanId = eventId.slice(0, 128);
  if (!cleanId) return false;

  const now = Date.now();
  const memExpiry = processedWebhookEvents.get(cleanId);
  if (memExpiry && memExpiry > now) {
    return true;
  }

  if (env.RAZORPAY_WEBHOOK_EVENTS) {
    try {
      const existing = await env.RAZORPAY_WEBHOOK_EVENTS.get(`rzp_evt:${cleanId}`);
      if (existing) {
        processedWebhookEvents.set(cleanId, now + WEBHOOK_TTL_MS);
        return true;
      }
      await env.RAZORPAY_WEBHOOK_EVENTS.put(`rzp_evt:${cleanId}`, String(now), {
        expirationTtl: WEBHOOK_KV_TTL_SEC,
      });
    } catch {
      // Proceed with in-memory protection if KV is temporarily unavailable
    }
  }

  if (processedWebhookEvents.size >= 2000) {
    const oldestKey = processedWebhookEvents.keys().next().value;
    if (oldestKey) processedWebhookEvents.delete(oldestKey);
  }
  processedWebhookEvents.set(cleanId, now + WEBHOOK_TTL_MS);
  return false;
}

export async function readRawBytesLimited(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; status: number; error: string }> {
  const contentLen = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLen) && contentLen > maxBytes) {
    return { ok: false, status: 413, error: 'Request payload is too large.' };
  }
  try {
    const buf = await request.arrayBuffer();
    if (buf.byteLength > maxBytes) {
      return { ok: false, status: 413, error: 'Request payload is too large.' };
    }
    return { ok: true, bytes: new Uint8Array(buf) };
  } catch {
    return { ok: false, status: 400, error: 'Unable to read request body.' };
  }
}

export async function readJsonLimited<T = Record<string, unknown>>(
  request: Request,
  maxBytes = 64 * 1024
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
  const raw = await readRawBytesLimited(request, maxBytes);
  if (!raw.ok) return raw;
  try {
    const text = new TextDecoder().decode(raw.bytes);
    const parsed = JSON.parse(text) as T;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, status: 400, error: 'Invalid JSON request body.' };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
}

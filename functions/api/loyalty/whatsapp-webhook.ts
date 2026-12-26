import {
  constantTimeEqualHex,
  constantTimeEqualString,
  hmacSha256Hex,
  jsonResp,
  recordWhatsAppStatusUpdate,
  type LoyaltyPagesContext,
} from './_loyaltyShared.ts';

/**
 * GET /api/loyalty/whatsapp-webhook
 * Meta WhatsApp Business Cloud API webhook verification handshake.
 */
export function onRequestGet(context: LoyaltyPagesContext): Response {
  const url = new URL(context.request.url);
  const mode = url.searchParams.get('hub.mode') || '';
  const token = url.searchParams.get('hub.verify_token') || '';
  const challenge = url.searchParams.get('hub.challenge') || '';

  const expected = String(context.env.WHATSAPP_VERIFY_TOKEN || '').trim();
  if (!expected) {
    return new Response('WHATSAPP_VERIFY_TOKEN not configured.', { status: 503 });
  }

  if (mode === 'subscribe' && constantTimeEqualString(token, expected)) {
    return new Response(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  return new Response('Forbidden', { status: 403 });
}

/**
 * POST /api/loyalty/whatsapp-webhook
 * Receives Meta WhatsApp delivery status webhooks (sent, delivered, read, failed)
 * verified with HMAC-SHA256 (x-hub-signature-256).
 */
export async function onRequestPost(context: LoyaltyPagesContext): Promise<Response> {
  const appSecret = String(context.env.WHATSAPP_APP_SECRET || '').trim();
  if (!appSecret) {
    return jsonResp({ received: false, error: 'WHATSAPP_APP_SECRET not configured.' }, 503);
  }

  const sigHeader = String(context.request.headers.get('x-hub-signature-256') || '').trim();
  if (!sigHeader.startsWith('sha256=')) {
    return jsonResp({ received: false, error: 'Missing X-Hub-Signature-256 header.' }, 400);
  }
  const receivedHex = sigHeader.slice(7).trim();

  const rawBody = await context.request.text();
  if (rawBody.length > 256 * 1024) {
    return jsonResp({ received: false, error: 'Payload too large.' }, 413);
  }

  const expectedHex = await hmacSha256Hex(appSecret, rawBody);
  if (!constantTimeEqualHex(expectedHex, receivedHex)) {
    return jsonResp({ received: false, error: 'Signature mismatch.' }, 403);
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

    return jsonResp({ received: true, statusesRecorded: recorded });
  } catch {
    return jsonResp({ received: false, error: 'Invalid webhook JSON.' }, 400);
  }
}

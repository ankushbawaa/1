import {
  getRazorpayCreds,
  jsonResponse,
  type CloudflarePagesFunction,
} from '../payments/razorpay/_shared';

/**
 * GET /api/integrations/status
 * Reports boolean connection status for the Master Admin Automation panel
 * without ever returning secret values.
 */
export const onRequestGet: CloudflarePagesFunction = async ({ env }) => {
  const hasRazorpay = Boolean(getRazorpayCreds(env));
  const hasRazorpayWebhook = Boolean(String(env.RAZORPAY_WEBHOOK_SECRET || '').trim());
  const hasSmtp = Boolean(
    String(env.SMTP_HOST || '').trim() &&
      String(env.SMTP_USER || '').trim() &&
      String(env.SMTP_PASS || '').trim()
  );
  const hasWhatsapp = Boolean(
    String(env.WHATSAPP_TOKEN || '').trim() &&
      String(env.WHATSAPP_PHONE_NUMBER_ID || '').trim()
  );
  const hasDelhivery = Boolean(String(env.DELHIVERY_API_TOKEN || '').trim());
  const hasShiprocket = Boolean(
    String(env.SHIPROCKET_EMAIL || '').trim() &&
      String(env.SHIPROCKET_PASSWORD || '').trim()
  );
  const hasBluedart = Boolean(String(env.BLUEDART_API_KEY || '').trim());
  const hasCourierWebhook = Boolean(String(env.COURIER_WEBHOOK_SECRET || '').trim());

  return jsonResponse(
    {
      razorpay: hasRazorpay,
      razorpayWebhook: hasRazorpayWebhook,
      smtpEmail: hasSmtp,
      whatsapp: hasWhatsapp,
      delhivery: hasDelhivery,
      shiprocket: hasShiprocket,
      bluedart: hasBluedart,
      courierWebhook: hasCourierWebhook,
    },
    200
  );
};

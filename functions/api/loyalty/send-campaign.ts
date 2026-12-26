import {
  jsonResp,
  readJsonBody,
  sendLoyaltyEmailMessage,
  sendWhatsAppTemplateMessage,
  verifyAdminOrCronAuth,
  type LoyaltyCampaignSendOutcome,
  type LoyaltyCampaignType,
  type LoyaltyPagesContext,
} from './_loyaltyShared.ts';

/**
 * POST /api/loyalty/send-campaign
 * Protected endpoint (Master Admin Firebase ID Token OR LOYALTY_CRON_SECRET).
 * Dispatches personalized WhatsApp template and/or luxury HTML email while
 * enforcing explicit customer consent, opt-outs, and campaign idempotency.
 */
export async function onRequestPost(context: LoyaltyPagesContext): Promise<Response> {
  const auth = await verifyAdminOrCronAuth(context.request, context.env);
  if (!auth.authorized) {
    return jsonResp({ error: 'Unauthorized: admin sign-in or cron secret required.' }, 401);
  }

  const parsed = await readJsonBody<{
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
  }>(context.request, 64 * 1024);

  if (!parsed.ok) return jsonResp({ error: parsed.error }, parsed.status);

  const d = parsed.data;
  const campaignType: LoyaltyCampaignType =
    d.campaignType === 'birthday_20' || d.campaignType === 'retention_30d' || d.campaignType === 'manual'
      ? d.campaignType
      : 'manual';
  const couponCode = String(d.couponCode || '').trim().toUpperCase();
  const campaignKey = String(d.campaignKey || `${campaignType}_${couponCode}`).trim().slice(0, 140);
  const customerName = String(d.customerName || 'Valued Patron').trim().slice(0, 80);
  const discountPercent = Math.min(80, Math.max(1, Number(d.discountPercent || (campaignType === 'birthday_20' ? 20 : 10))));
  const expiryDateLabel = String(d.expiryDateLabel || 'Soon').trim().slice(0, 40);
  const channels = Array.isArray(d.channels) && d.channels.length > 0 ? d.channels : ['whatsapp', 'email'];

  if (!couponCode || !/^[A-Z0-9-]{3,24}$/.test(couponCode)) {
    return jsonResp({ error: 'Valid coupon code is required.' }, 400);
  }

  const outcomes: LoyaltyCampaignSendOutcome[] = [];

  if (channels.includes('whatsapp')) {
    const templateName = String(
      d.whatsappTemplateName ||
        (campaignType === 'birthday_20'
          ? context.env.WHATSAPP_BIRTHDAY_TEMPLATE || 'bawa_birthday_20'
          : context.env.WHATSAPP_RETENTION_TEMPLATE || 'bawa_retention_10')
    ).trim();

    outcomes.push(
      await sendWhatsAppTemplateMessage({
        env: context.env,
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
        env: context.env,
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

  return jsonResp({
    campaignKey,
    couponCode,
    actor: auth.actor,
    outcomes,
  });
}

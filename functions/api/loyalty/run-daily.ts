import {
  generateLoyaltyCouponCode,
  getIstDateParts,
  isBirthdayTodayIst,
  isEligibleForRetention,
  jsonResp,
  readJsonBody,
  sendLoyaltyEmailMessage,
  sendWhatsAppTemplateMessage,
  verifyAdminOrCronAuth,
  type LoyaltyCampaignSendOutcome,
  type LoyaltyCustomerInput,
  type LoyaltyPagesContext,
} from './_loyaltyShared.ts';

interface DailyRunResultItem {
  customerId: string;
  customerName: string;
  campaignType: 'retention_30d' | 'birthday_20';
  campaignKey: string;
  couponCode: string;
  discountPercent: number;
  singleProductOnly: boolean;
  expiresAtIso: string;
  outcomes: LoyaltyCampaignSendOutcome[];
}

/**
 * POST /api/loyalty/run-daily
 * Scheduled daily job endpoint (triggered by Cloudflare Worker Cron Trigger
 * with `Authorization: Bearer <LOYALTY_CRON_SECRET>`, or manually by the
 * Master Admin with a verified Firebase ID token).
 *
 * Evaluates retention (30+ days inactive) & birthday (matches IST date)
 * eligibility, generates unique personalized coupons, enforces consent &
 * duplicate-send protection, and dispatches WhatsApp/Email via real APIs.
 */
export async function onRequestPost(context: LoyaltyPagesContext): Promise<Response> {
  const auth = await verifyAdminOrCronAuth(context.request, context.env);
  if (!auth.authorized) {
    return jsonResp({ error: 'Unauthorized: admin sign-in or cron secret required.' }, 401);
  }

  const parsed = await readJsonBody<{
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
  }>(context.request, 512 * 1024);

  if (!parsed.ok) return jsonResp({ error: parsed.error }, parsed.status);

  const customers = Array.isArray(parsed.data.customers) ? parsed.data.customers.slice(0, 500) : [];
  const existingKeys = new Set(
    Array.isArray(parsed.data.existingCampaignKeys) ? parsed.data.existingCampaignKeys : []
  );
  const s = parsed.data.settings || {};

  const retentionEnabled = s.retentionEnabled !== false;
  const retentionDays = Math.min(365, Math.max(1, Number(s.retentionDays || 30)));
  const retentionPct = Math.min(80, Math.max(1, Number(s.retentionDiscountPercent || 10)));
  const retentionExpiryDays = Math.min(180, Math.max(1, Number(s.retentionExpiryDays || 14)));
  const retentionTemplate = String(
    s.retentionWhatsAppTemplate || context.env.WHATSAPP_RETENTION_TEMPLATE || 'bawa_retention_10'
  ).trim();

  const birthdayEnabled = s.birthdayEnabled !== false;
  const birthdayPct = Math.min(80, Math.max(1, Number(s.birthdayDiscountPercent || 20)));
  const birthdayExpiryDays = Math.min(90, Math.max(1, Number(s.birthdayExpiryDays || 7)));
  const birthdaySingleProduct = s.birthdaySingleProductOnly !== false;
  const birthdayTemplate = String(
    s.birthdayWhatsAppTemplate || context.env.WHATSAPP_BIRTHDAY_TEMPLATE || 'bawa_birthday_20'
  ).trim();

  const now = new Date();
  const nowMs = now.getTime();
  const todayIst = getIstDateParts(now);
  const dryRun = Boolean(parsed.data.dryRun);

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

  const results: DailyRunResultItem[] = [];
  let skippedDuplicates = 0;
  let skippedOptOuts = 0;

  for (const cust of customers) {
    const customerId = String(cust?.customerId || '').trim().slice(0, 128);
    const fullName = String(cust?.fullName || 'Valued Patron').trim().slice(0, 80);
    if (!customerId) continue;

    // Respect global opt-out strictly
    const optedOut = Boolean(cust.marketingOptOut);
    const hasAnyConsent = !optedOut && (Boolean(cust.whatsappMarketingConsent) || Boolean(cust.emailMarketingConsent));

    // --- 1. 30-Day Retention Campaign ---
    if (
      retentionEnabled &&
      isEligibleForRetention(cust.lastCompletedOrderIso, retentionDays, nowMs)
    ) {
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
              env: context.env,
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
              env: context.env,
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

    // --- 2. Birthday Reward Campaign ---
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
              env: context.env,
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
              env: context.env,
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

  return jsonResp({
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
}

/**
 * Cloudflare Worker — Daily Loyalty, 30-Day Retention & Birthday Rewards Cron Trigger
 *
 * Schedule: Runs daily at 04:00 UTC (09:30 AM IST) via Cloudflare Cron Triggers.
 * Calls your live Bawa & Co. API endpoint (/api/loyalty/run-daily) authenticated
 * with LOYALTY_CRON_SECRET.
 *
 * Deployment notes:
 * - Configure secrets via `wrangler secret put LOYALTY_CRON_SECRET`
 * - Optional: configure LOYALTY_TARGET_URL = "https://bawaco.in/api/loyalty/run-daily"
 * - Does not require any customer browser to be open.
 */

export interface LoyaltyCronWorkerEnv {
  LOYALTY_CRON_SECRET: string;
  LOYALTY_TARGET_URL?: string;
}

export default {
  async scheduled(_controller: unknown, env: LoyaltyCronWorkerEnv): Promise<void> {
    const targetUrl = (env.LOYALTY_TARGET_URL || 'https://bawaco.in/api/loyalty/run-daily').trim();
    if (!env.LOYALTY_CRON_SECRET) {
      console.error('LOYALTY_CRON_SECRET is not configured.');
      return;
    }

    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.LOYALTY_CRON_SECRET}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        source: 'cloudflare_cron',
        triggeredAtIso: new Date().toISOString(),
      }),
    });

    console.log('Loyalty daily cron trigger status:', res.status);
  },

  async fetch(): Promise<Response> {
    return new Response('Bawa & Co. Loyalty Cron Worker is active.', {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  },
};

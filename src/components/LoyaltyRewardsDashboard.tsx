import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cake,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Gift,
  Mail,
  MessageCircle,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import {
  DEFAULT_LOYALTY_SETTINGS,
  formatINR,
  type CouponCampaignType,
  type CouponRecord,
  type CustomerProfileRecord,
  type LoyaltyLogRecord,
  type LoyaltyProviderReadiness,
  type LoyaltySettings,
  type OrderRecord,
} from '../types';
import {
  buildUnifiedCustomers,
  computeEffectiveCouponStatus,
  deleteCouponRecord,
  exportCouponsCsv,
  exportCustomersCsv,
  fetchLoyaltyReadiness,
  formatExpiryIst,
  getDaysSinceIso,
  getDaysUntilNextBirthday,
  isEligibleForRetentionClient,
  issueAndSendCoupon,
  loadAllCoupons,
  loadAllRegisteredProfiles,
  loadLoyaltyLogs,
  loadLoyaltySettings,
  retryLoyaltyLog,
  runDailyLoyaltyAutomation,
  saveLoyaltySettings,
  toggleCouponPause,
  type UnifiedCustomer,
} from '../lib/loyalty';

interface LoyaltyRewardsDashboardProps {
  orders: OrderRecord[];
  adminEmail: string;
  onCouponsChanged?: () => void;
}

type LoyaltySubTab = 'overview' | 'customers' | 'coupons' | 'history' | 'settings';

export function LoyaltyRewardsDashboard({
  orders,
  adminEmail,
  onCouponsChanged,
}: LoyaltyRewardsDashboardProps) {
  const [subTab, setSubTab] = useState<LoyaltySubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const [profiles, setProfiles] = useState<CustomerProfileRecord[]>([]);
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [logs, setLogs] = useState<LoyaltyLogRecord[]>([]);
  const [settings, setSettings] = useState<LoyaltySettings>({ ...DEFAULT_LOYALTY_SETTINGS });
  const [readiness, setReadiness] = useState<LoyaltyProviderReadiness | null>(null);

  const [customerSearch, setCustomerSearch] = useState('');
  const [expandedCustomerId, setExpandedCustomerId] = useState<string | null>(null);
  const [couponFilter, setCouponFilter] = useState<'all' | 'active' | 'redeemed' | 'expired' | 'paused'>('all');

  // Manual coupon creation state
  const [manualCustomerId, setManualCustomerId] = useState('');
  const [manualCampaignType, setManualCampaignType] = useState<CouponCampaignType>('manual');
  const [manualCode, setManualCode] = useState('');
  const [manualPercent, setManualPercent] = useState('10');
  const [manualExpiryDays, setManualExpiryDays] = useState('14');
  const [manualMinSubtotal, setManualMinSubtotal] = useState('0');
  const [manualSingleProduct, setManualSingleProduct] = useState(false);
  const [manualSendNotify, setManualSendNotify] = useState(true);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [profs, coups, lgs, cfg, rdy] = await Promise.all([
        loadAllRegisteredProfiles().catch(() => [] as CustomerProfileRecord[]),
        loadAllCoupons().catch(() => [] as CouponRecord[]),
        loadLoyaltyLogs().catch(() => [] as LoyaltyLogRecord[]),
        loadLoyaltySettings().catch(() => ({ ...DEFAULT_LOYALTY_SETTINGS })),
        fetchLoyaltyReadiness(),
      ]);
      setProfiles(profs);
      setCoupons(coups);
      setLogs(lgs);
      setSettings(cfg);
      setReadiness(rdy);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const customers = useMemo(() => buildUnifiedCustomers(profiles, orders), [profiles, orders]);

  const retentionEligible = useMemo(
    () =>
      customers.filter((c) =>
        isEligibleForRetentionClient(c.lastCompletedOrderIso, settings.retentionDays)
      ),
    [customers, settings.retentionDays]
  );

  const upcomingBirthdays = useMemo(() => {
    return customers
      .map((c) => ({ customer: c, daysAway: getDaysUntilNextBirthday(c.dateOfBirth) }))
      .filter((x): x is { customer: UnifiedCustomer; daysAway: number } => x.daysAway !== null && x.daysAway <= 30)
      .sort((a, b) => a.daysAway - b.daysAway);
  }, [customers]);

  const kpis = useMemo(() => {
    const retentionCoupons = coupons.filter((c) => c.campaignType === 'retention_30d');
    const birthdayCoupons = coupons.filter((c) => c.campaignType === 'birthday_20');
    const redeemed = coupons.filter((c) => computeEffectiveCouponStatus(c) === 'redeemed').length;
    const expired = coupons.filter((c) => computeEffectiveCouponStatus(c) === 'expired').length;
    const waSent = logs.filter(
      (l) =>
        l.channel === 'whatsapp' &&
        (l.status === 'accepted' || l.status === 'sent' || l.status === 'delivered' || l.status === 'read')
    ).length;
    const emailSent = logs.filter(
      (l) =>
        l.channel === 'email' &&
        (l.status === 'accepted' || l.status === 'sent' || l.status === 'delivered' || l.status === 'read')
    ).length;
    const failures = logs.filter((l) => l.status === 'failed').length;

    return {
      totalCustomers: customers.length,
      retentionEligibleCount: retentionEligible.length,
      retentionIssuedCount: retentionCoupons.length,
      upcomingBirthdayCount: upcomingBirthdays.length,
      birthdayIssuedCount: birthdayCoupons.length,
      redeemedCount: redeemed,
      expiredCount: expired,
      waSent,
      emailSent,
      failures,
    };
  }, [customers, retentionEligible, coupons, upcomingBirthdays, logs]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.dateOfBirth.includes(q)
    );
  }, [customers, customerSearch]);

  const filteredCoupons = useMemo(() => {
    if (couponFilter === 'all') return coupons;
    return coupons.filter((c) => computeEffectiveCouponStatus(c) === couponFilter);
  }, [coupons, couponFilter]);

  const handleToggleCampaign = async (field: 'retentionEnabled' | 'birthdayEnabled') => {
    setBusy(true);
    setBanner(null);
    try {
      const next = { ...settings, [field]: !settings[field] };
      await saveLoyaltySettings(next, adminEmail);
      setSettings(next);
      setBanner({
        tone: 'ok',
        text: `${field === 'retentionEnabled' ? '30-Day Retention' : 'Birthday Rewards'} campaign ${
          next[field] ? 'resumed' : 'paused'
        }.`,
      });
    } catch {
      setBanner({ tone: 'err', text: 'Could not update campaign status.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRunDailyCheck = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await runDailyLoyaltyAutomation({
        customers,
        existingCoupons: coupons,
        settings,
      });
      await refreshAll();
      onCouponsChanged?.();
      setBanner({
        tone: res.processedCount > 0 ? 'ok' : 'warn',
        text: `Evaluated ${res.evaluatedCustomers} customer(s): ${res.processedCount} reward(s) generated, ${res.skippedDuplicates} duplicate(s) skipped, ${res.skippedOptOuts} skipped without consent/opted out.`,
      });
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Daily loyalty automation failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAward = async (
    customer: UnifiedCustomer,
    campaignType: 'retention_30d' | 'birthday_20'
  ) => {
    setBusy(true);
    setBanner(null);
    try {
      const pct =
        campaignType === 'birthday_20'
          ? settings.birthdayDiscountPercent
          : settings.retentionDiscountPercent;
      const expiryDays =
        campaignType === 'birthday_20'
          ? settings.birthdayExpiryDays
          : settings.retentionExpiryDays;

      const { coupon, outcomes } = await issueAndSendCoupon({
        customer,
        campaignType,
        discountPercent: pct,
        expiryDays,
        minSubtotal:
          campaignType === 'birthday_20'
            ? settings.birthdayMinSubtotal
            : settings.retentionMinSubtotal,
        singleProductOnly:
          campaignType === 'birthday_20' ? settings.birthdaySingleProductOnly : false,
        whatsappTemplateName:
          campaignType === 'birthday_20'
            ? settings.birthdayWhatsAppTemplate
            : settings.retentionWhatsAppTemplate,
        siteUrl: settings.websiteUrl,
      });
      await refreshAll();
      onCouponsChanged?.();
      const summary = outcomes
        .map((o) => `${o.channel}: ${o.status}`)
        .join(' · ');
      setBanner({
        tone: 'ok',
        text: `Generated ${coupon.code} for ${customer.fullName}${summary ? ` (${summary})` : ''}.`,
      });
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to issue coupon.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateManualCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const customer = customers.find((c) => c.customerId === manualCustomerId);
      const pct = Math.min(80, Math.max(1, Number(manualPercent) || 10));
      const days = Math.min(180, Math.max(1, Number(manualExpiryDays) || 14));
      const minSub = Math.max(0, Number(manualMinSubtotal) || 0);

      if (customer && manualSendNotify) {
        const { coupon, outcomes } = await issueAndSendCoupon({
          customer,
          campaignType: manualCampaignType,
          discountPercent: pct,
          expiryDays: days,
          minSubtotal: minSub,
          singleProductOnly: manualSingleProduct || manualCampaignType === 'birthday_20',
          customCode: manualCode.trim() || undefined,
          siteUrl: settings.websiteUrl,
        });
        setBanner({
          tone: 'ok',
          text: `Created ${coupon.code} for ${customer.fullName} (${outcomes
            .map((o) => `${o.channel}: ${o.status}`)
            .join(' · ')}).`,
        });
      } else {
        const expIso = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
        const { createLoyaltyCoupon } = await import('../lib/loyalty');
        const created = await createLoyaltyCoupon({
          code: manualCode.trim() || undefined,
          campaignType: manualCampaignType,
          type: 'percent',
          value: pct,
          minSubtotal: minSub,
          description:
            manualCampaignType === 'birthday_20'
              ? `Birthday reward: ${pct}% off 1 product`
              : `${pct}% personal loyalty reward`,
          customerId: customer?.customerId || '',
          customerEmail: customer?.email || '',
          customerPhone: customer?.phone || '',
          customerName: customer?.fullName || '',
          oneTimeUse: true,
          singleProductOnly: manualSingleProduct || manualCampaignType === 'birthday_20',
          expiresAtIso: expIso,
        });
        setBanner({ tone: 'ok', text: `Created coupon ${created.code}.` });
      }

      setManualCode('');
      setManualCustomerId('');
      await refreshAll();
      onCouponsChanged?.();
    } catch (err) {
      setBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to create coupon.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      await saveLoyaltySettings(settings, adminEmail);
      setBanner({ tone: 'ok', text: 'Loyalty & Rewards settings saved.' });
    } catch {
      setBanner({ tone: 'err', text: 'Could not save loyalty settings.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRetryLog = async (log: LoyaltyLogRecord) => {
    const customer = customers.find((c) => c.customerId === log.customerId);
    const coupon = coupons.find((c) => c.code === log.couponCode);
    if (!customer || !coupon) {
      setBanner({ tone: 'warn', text: 'Customer or coupon record no longer available for retry.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const outcomes = await retryLoyaltyLog({ log, customer, coupon, settings });
      await refreshAll();
      setBanner({
        tone: outcomes[0]?.status === 'failed' ? 'err' : 'ok',
        text: `Retry ${log.channel} → ${outcomes[0]?.status || 'done'}: ${outcomes[0]?.detail || ''}`,
      });
    } catch (err) {
      setBanner({ tone: 'err', text: err instanceof Error ? err.message : 'Retry failed.' });
    } finally {
      setBusy(false);
    }
  };

  const statusTextColor = (st: string) => {
    if (st === 'active' || st === 'accepted' || st === 'sent' || st === 'delivered' || st === 'read') {
      return 'text-[#2B5D3A] border-[#B8D8C2] bg-[#F2F8F4]';
    }
    if (st === 'failed' || st === 'expired') {
      return 'text-[#8C2D2D] border-[#E2B8B8] bg-[#FDF5F5]';
    }
    if (st === 'redeemed') {
      return 'text-[#5C1D24] border-[#DEC9CC] bg-[#FAF4F5]';
    }
    return 'text-[#5A554E] border-[#DDD8CF] bg-[#F8F6F1]';
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DDD8CF] pb-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.22em] text-[#8A6D3B] mb-1">
            Maison Aurelle Retention Suite
          </p>
          <h3 className="font-serif text-2xl text-[#141311]">Customer Loyalty &amp; Rewards</h3>
          <p className="text-xs text-[#5A554E] mt-1">
            Automated 30-day retention gifts (10%) and single-product birthday rewards (20%) with explicit consent enforcement.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => void handleRunDailyCheck()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#5C1D24] text-[#F8F2E7] text-[11px] uppercase tracking-[0.08em] font-medium hover:bg-[#49161C] transition-colors disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            Run Daily Check Now
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void refreshAll()}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#DDD8CF] bg-[#FFFFFF] text-[11px] uppercase tracking-[0.08em] text-[#141311] hover:border-[#8A6D3B] transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-3.5 py-2.5 text-xs border ${
            banner.tone === 'ok'
              ? 'border-[#B8D8C2] bg-[#F2F8F4] text-[#2B5D3A]'
              : banner.tone === 'warn'
                ? 'border-[#E2D2AC] bg-[#FCF8EE] text-[#6B5326]'
                : 'border-[#E2B8B8] bg-[#FDF5F5] text-[#8C2D2D]'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* 10 KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total Customers', value: kpis.totalCustomers, icon: Users },
          { label: '30-Day Eligible', value: kpis.retentionEligibleCount, icon: Clock },
          { label: 'Retention Issued', value: kpis.retentionIssuedCount, icon: Gift },
          { label: 'Upcoming Birthdays', value: kpis.upcomingBirthdayCount, icon: Cake },
          { label: 'Birthday Issued', value: kpis.birthdayIssuedCount, icon: Cake },
          { label: 'Coupons Redeemed', value: kpis.redeemedCount, icon: CheckCircle2 },
          { label: 'Coupons Expired', value: kpis.expiredCount, icon: Clock },
          { label: 'WhatsApp Sent', value: kpis.waSent, icon: MessageCircle },
          { label: 'Emails Sent', value: kpis.emailSent, icon: Mail },
          { label: 'Delivery Failures', value: kpis.failures, icon: RotateCcw },
        ].map((metric) => {
          const Icon = metric.icon;
          return (
            <div key={metric.label} className="bg-[#FFFFFF] border border-[#DDD8CF] p-3">
              <div className="flex items-center justify-between gap-2 mb-1">
                <p className="text-[10px] uppercase tracking-[0.08em] text-[#5A554E] truncate">
                  {metric.label}
                </p>
                <Icon className="w-3.5 h-3.5 text-[#8A6D3B] shrink-0" aria-hidden="true" />
              </div>
              <p className="font-serif text-2xl text-[#141311] tabular-nums">{metric.value}</p>
            </div>
          );
        })}
      </div>

      {/* Sub-navigation underline tabs */}
      <div className="flex flex-wrap gap-5 border-b border-[#DDD8CF] text-xs">
        {(
          [
            ['overview', 'Overview & Automation'],
            ['customers', `Customers (${customers.length})`],
            ['coupons', `Coupons (${coupons.length})`],
            ['history', `Campaign History (${logs.length})`],
            ['settings', 'Settings & Templates'],
          ] as Array<[LoyaltySubTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`pb-2.5 border-b-2 transition-colors whitespace-nowrap ${
              subTab === key
                ? 'border-[#5C1D24] text-[#5C1D24] font-medium'
                : 'border-transparent text-[#5A554E] hover:text-[#141311]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* OVERVIEW & AUTOMATION */}
      {subTab === 'overview' && (
        <div className="space-y-5">
          {/* Truthful Provider Readiness */}
          <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 space-y-2.5">
            <h4 className="text-xs uppercase tracking-[0.14em] text-[#141311] font-medium">
              Live Channel Readiness
            </h4>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="border border-[#ECE7DE] p-2.5 bg-[#FAF8F4]">
                <p className="text-[#5A554E]">Meta WhatsApp Cloud API</p>
                <p
                  className={`font-medium mt-0.5 ${
                    readiness?.whatsappConfigured ? 'text-[#2B5D3A]' : 'text-[#8C2D2D]'
                  }`}
                >
                  {readiness?.whatsappConfigured ? 'Configured' : 'Credentials Needed'}
                </p>
              </div>
              <div className="border border-[#ECE7DE] p-2.5 bg-[#FAF8F4]">
                <p className="text-[#5A554E]">Resend Email API</p>
                <p
                  className={`font-medium mt-0.5 ${
                    readiness?.resendConfigured ? 'text-[#2B5D3A]' : 'text-[#8C2D2D]'
                  }`}
                >
                  {readiness?.resendConfigured ? 'Configured' : 'Credentials Needed'}
                </p>
              </div>
              <div className="border border-[#ECE7DE] p-2.5 bg-[#FAF8F4]">
                <p className="text-[#5A554E]">Daily Cron Secret</p>
                <p
                  className={`font-medium mt-0.5 ${
                    readiness?.cronSecretConfigured ? 'text-[#2B5D3A]' : 'text-[#6B5326]'
                  }`}
                >
                  {readiness?.cronSecretConfigured ? 'Protected' : 'Not Set'}
                </p>
              </div>
              <div className="border border-[#ECE7DE] p-2.5 bg-[#FAF8F4]">
                <p className="text-[#5A554E]">Signed Unsubscribe Links</p>
                <p
                  className={`font-medium mt-0.5 ${
                    readiness?.unsubscribeSecretConfigured ? 'text-[#2B5D3A]' : 'text-[#6B5326]'
                  }`}
                >
                  {readiness?.unsubscribeSecretConfigured ? 'Active' : 'Secret Needed'}
                </p>
              </div>
            </div>
            {(!readiness?.whatsappConfigured || !readiness?.resendConfigured) && (
              <p className="text-[11px] text-[#5A554E]">
                Coupons can still be generated and validated immediately. Live WhatsApp/email dispatches stay honestly marked as <span className="font-mono">not_configured</span> until Meta WhatsApp and Resend secrets are added in Cloudflare Pages / server environment variables.
              </p>
            )}
          </div>

          {/* Pause / Resume Campaign Controls */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-serif text-[#141311]">30-Day Retention Campaign</p>
                <p className="text-xs text-[#5A554E]">
                  {settings.retentionDiscountPercent}% off after {settings.retentionDays} days · Expires in {settings.retentionExpiryDays} days
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleToggleCampaign('retentionEnabled')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 border text-[11px] uppercase tracking-[0.06em] font-medium whitespace-nowrap ${
                  settings.retentionEnabled
                    ? 'border-[#B8D8C2] bg-[#F2F8F4] text-[#2B5D3A]'
                    : 'border-[#DDD8CF] bg-[#F8F6F1] text-[#5A554E]'
                }`}
              >
                {settings.retentionEnabled ? (
                  <>
                    <Pause className="w-3 h-3" aria-hidden="true" /> Active
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" aria-hidden="true" /> Paused
                  </>
                )}
              </button>
            </div>

            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-serif text-[#141311]">Birthday Rewards Campaign</p>
                <p className="text-xs text-[#5A554E]">
                  {settings.birthdayDiscountPercent}% off {settings.birthdaySingleProductOnly ? '1 product' : 'order'} · Expires in {settings.birthdayExpiryDays} days
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleToggleCampaign('birthdayEnabled')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 border text-[11px] uppercase tracking-[0.06em] font-medium whitespace-nowrap ${
                  settings.birthdayEnabled
                    ? 'border-[#B8D8C2] bg-[#F2F8F4] text-[#2B5D3A]'
                    : 'border-[#DDD8CF] bg-[#F8F6F1] text-[#5A554E]'
                }`}
              >
                {settings.birthdayEnabled ? (
                  <>
                    <Pause className="w-3 h-3" aria-hidden="true" /> Active
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" aria-hidden="true" /> Paused
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Actionable Queues */}
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-serif text-lg text-[#141311]">
                  Eligible for 30-Day Retention
                </h4>
                <span className="text-xs text-[#8A6D3B] tabular-nums">
                  {retentionEligible.length}
                </span>
              </div>
              {retentionEligible.length === 0 ? (
                <p className="text-xs text-[#5A554E] py-3">
                  No customers have passed {settings.retentionDays} days since their last completed order yet.
                </p>
              ) : (
                <div className="divide-y divide-[#ECE7DE] max-h-64 overflow-y-auto">
                  {retentionEligible.slice(0, 15).map((cust) => {
                    const days = getDaysSinceIso(cust.lastCompletedOrderIso);
                    return (
                      <div key={cust.customerId} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#141311] truncate">{cust.fullName}</p>
                          <p className="text-[11px] text-[#5A554E]">
                            {days} days since last order ·{' '}
                            {cust.marketingOptOut
                              ? 'Opted out'
                              : cust.whatsappMarketingConsent || cust.emailMarketingConsent
                                ? 'Consented'
                                : 'No promo consent'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickAward(cust, 'retention_30d')}
                          className="px-2.5 py-1 border border-[#141311] text-[10px] uppercase tracking-[0.06em] text-[#141311] hover:bg-[#EFEDE7] shrink-0"
                        >
                          Send {settings.retentionDiscountPercent}%
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-serif text-lg text-[#141311]">Upcoming Birthdays (30d)</h4>
                <span className="text-xs text-[#8A6D3B] tabular-nums">{upcomingBirthdays.length}</span>
              </div>
              {upcomingBirthdays.length === 0 ? (
                <p className="text-xs text-[#5A554E] py-3">
                  No birthdays recorded within the next 30 days. Customers can add their DOB during checkout or in Order History preferences.
                </p>
              ) : (
                <div className="divide-y divide-[#ECE7DE] max-h-64 overflow-y-auto">
                  {upcomingBirthdays.map(({ customer, daysAway }) => (
                    <div key={customer.customerId} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#141311] truncate">{customer.fullName}</p>
                        <p className="text-[11px] text-[#5A554E]">
                          {customer.dateOfBirth} · {daysAway === 0 ? 'Today!' : `In ${daysAway} day(s)`}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuickAward(customer, 'birthday_20')}
                        className="px-2.5 py-1 border border-[#5C1D24] text-[10px] uppercase tracking-[0.06em] text-[#5C1D24] hover:bg-[#FAF4F5] shrink-0"
                      >
                        Gift {settings.birthdayDiscountPercent}%
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CUSTOMERS DIRECTORY */}
      {subTab === 'customers' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-[#767067] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search name, phone, email, or DOB…"
                className="w-full pl-9 pr-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => exportCustomersCsv(customers)}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#141311] text-[11px] uppercase tracking-[0.06em] text-[#141311] hover:bg-[#EFEDE7]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Customers CSV
            </button>
          </div>

          <div className="bg-[#FFFFFF] border border-[#DDD8CF] divide-y divide-[#ECE7DE]">
            {filteredCustomers.length === 0 ? (
              <p className="p-6 text-xs text-[#5A554E] text-center">No matching customers found.</p>
            ) : (
              filteredCustomers.map((c) => {
                const isExpanded = expandedCustomerId === c.customerId;
                const customerCoupons = coupons.filter(
                  (cp) =>
                    cp.customerId === c.customerId ||
                    (c.email && cp.customerEmail?.toLowerCase() === c.email.toLowerCase())
                );
                return (
                  <div key={c.customerId} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-[#141311]">{c.fullName}</p>
                          <span className="text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border border-[#DDD8CF] text-[#5A554E]">
                            {c.isRegisteredAccount ? 'Registered' : 'Guest'}
                          </span>
                          {c.marketingOptOut && (
                            <span className="text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border border-[#E2B8B8] bg-[#FDF5F5] text-[#8C2D2D]">
                              Opted Out
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#5A554E]">
                          {c.phone || '—'} · {c.email || '—'} · DOB: {c.dateOfBirth || 'Not provided'}
                        </p>
                        <p className="text-[11px] text-[#767067]">
                          Orders: {c.totalOrders} · Spend: {formatINR(c.totalSpend)} · Last order:{' '}
                          {c.lastCompletedOrderIso ? c.lastCompletedOrderIso.slice(0, 10) : 'None'} ·
                          WA Consent: {c.whatsappMarketingConsent ? 'Yes' : 'No'} · Email Consent:{' '}
                          {c.emailMarketingConsent ? 'Yes' : 'No'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickAward(c, 'retention_30d')}
                          className="px-2.5 py-1 border border-[#DDD8CF] text-[10px] uppercase tracking-[0.06em] text-[#141311] hover:border-[#8A6D3B]"
                        >
                          +{settings.retentionDiscountPercent}% Code
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleQuickAward(c, 'birthday_20')}
                          className="px-2.5 py-1 border border-[#5C1D24] text-[10px] uppercase tracking-[0.06em] text-[#5C1D24] hover:bg-[#FAF4F5]"
                        >
                          +{settings.birthdayDiscountPercent}% Bday
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedCustomerId(isExpanded ? null : c.customerId)}
                          className="p-1.5 border border-[#DDD8CF] text-[#5A554E] hover:text-[#141311]"
                          aria-label="Toggle purchase history"
                        >
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-[#ECE7DE] grid md:grid-cols-2 gap-4 text-xs">
                        <div>
                          <p className="text-[10px] uppercase tracking-[0.12em] text-[#8A6D3B] mb-1.5 font-medium">
                            Purchase History ({c.orders.length})
                          </p>
                          {c.orders.length === 0 ? (
                            <p className="text-[#5A554E]">No orders placed yet.</p>
                          ) : (
                            <ul className="space-y-1">
                              {c.orders.slice(0, 8).map((o) => (
                                <li key={o.id} className="flex justify-between gap-2 text-[#141311]">
                                  <span>
                                    {o.orderNumber} · {o.status.replace(/_/g, ' ')}
                                  </span>
                                  <span className="tabular-nums">{formatINR(o.totalAmount)}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-[0.12em] text-[#8A6D3B] mb-1.5 font-medium">
                            Assigned Coupons ({customerCoupons.length})
                          </p>
                          {customerCoupons.length === 0 ? (
                            <p className="text-[#5A554E]">No coupons issued yet.</p>
                          ) : (
                            <ul className="space-y-1">
                              {customerCoupons.map((cp) => (
                                <li key={cp.code} className="flex justify-between gap-2">
                                  <span className="font-mono text-[#141311]">{cp.code}</span>
                                  <span className="text-[#5A554E]">
                                    {cp.value}% · {computeEffectiveCouponStatus(cp)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* COUPONS REGISTER & MANUAL GENERATOR */}
      {subTab === 'coupons' && (
        <div className="space-y-5">
          <form onSubmit={(e) => void handleCreateManualCoupon(e)} className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 space-y-3">
            <h4 className="font-serif text-lg text-[#141311] flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#8A6D3B]" aria-hidden="true" />
              Generate Personalized Coupon
            </h4>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-[#5A554E] mb-1">Assign Customer</label>
                <select
                  value={manualCustomerId}
                  onChange={(e) => setManualCustomerId(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311]"
                >
                  <option value="">General / Unassigned</option>
                  {customers.map((c) => (
                    <option key={c.customerId} value={c.customerId}>
                      {c.fullName} ({c.phone || c.email || 'no contact'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[#5A554E] mb-1">Campaign Type</label>
                <select
                  value={manualCampaignType}
                  onChange={(e) => {
                    const next = e.target.value as CouponCampaignType;
                    setManualCampaignType(next);
                    if (next === 'birthday_20') {
                      setManualPercent(String(settings.birthdayDiscountPercent));
                      setManualExpiryDays(String(settings.birthdayExpiryDays));
                      setManualSingleProduct(true);
                    } else if (next === 'retention_30d') {
                      setManualPercent(String(settings.retentionDiscountPercent));
                      setManualExpiryDays(String(settings.retentionExpiryDays));
                      setManualSingleProduct(false);
                    }
                  }}
                  className="w-full px-2.5 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311]"
                >
                  <option value="manual">Manual Reward</option>
                  <option value="retention_30d">30-Day Retention</option>
                  <option value="birthday_20">Birthday Reward (1 item)</option>
                </select>
              </div>
              <div>
                <label className="block text-[#5A554E] mb-1">Discount %</label>
                <input
                  type="number"
                  min={1}
                  max={80}
                  value={manualPercent}
                  onChange={(e) => setManualPercent(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311]"
                />
              </div>
              <div>
                <label className="block text-[#5A554E] mb-1">Expiry (Days)</label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={manualExpiryDays}
                  onChange={(e) => setManualExpiryDays(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311]"
                />
              </div>
              <div>
                <label className="block text-[#5A554E] mb-1">Custom Code (optional)</label>
                <input
                  type="text"
                  maxLength={24}
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
                  placeholder="Auto-generated"
                  className="w-full px-2.5 py-2 bg-[#F8F6F1] border border-[#DDD8CF] font-mono text-[#141311]"
                />
              </div>
              <div>
                <label className="block text-[#5A554E] mb-1">Min Order (INR)</label>
                <input
                  type="number"
                  min={0}
                  value={manualMinSubtotal}
                  onChange={(e) => setManualMinSubtotal(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311]"
                />
              </div>
              <label className="flex items-center gap-2 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={manualSingleProduct || manualCampaignType === 'birthday_20'}
                  onChange={(e) => setManualSingleProduct(e.target.checked)}
                  className="accent-[#5C1D24]"
                />
                <span>1 product only</span>
              </label>
              <label className="flex items-center gap-2 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={manualSendNotify}
                  onChange={(e) => setManualSendNotify(e.target.checked)}
                  className="accent-[#5C1D24]"
                />
                <span>Send via consented channels</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 bg-[#141311] text-[#F8F6F1] text-[11px] uppercase tracking-[0.08em] font-medium hover:bg-[#262420] disabled:opacity-50"
            >
              Create Coupon
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 text-xs">
              {(['all', 'active', 'redeemed', 'expired', 'paused'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCouponFilter(st)}
                  className={`px-2.5 py-1 border uppercase tracking-[0.06em] text-[10px] ${
                    couponFilter === st
                      ? 'border-[#141311] bg-[#141311] text-[#F8F6F1]'
                      : 'border-[#DDD8CF] bg-[#FFFFFF] text-[#5A554E]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => exportCouponsCsv(coupons)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#141311] text-[11px] uppercase tracking-[0.06em] text-[#141311] hover:bg-[#EFEDE7]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export Coupons CSV
            </button>
          </div>

          <div className="bg-[#FFFFFF] border border-[#DDD8CF] divide-y divide-[#ECE7DE]">
            {filteredCoupons.length === 0 ? (
              <p className="p-6 text-xs text-[#5A554E] text-center">No coupons match this filter.</p>
            ) : (
              filteredCoupons.map((c) => {
                const eff = computeEffectiveCouponStatus(c);
                return (
                  <div key={c.code} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[#141311]">{c.code}</span>
                        <span className={`text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border ${statusTextColor(eff)}`}>
                          {eff}
                        </span>
                        {c.singleProductOnly && (
                          <span className="text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border border-[#E2D2AC] text-[#8A6D3B]">
                            1 item only
                          </span>
                        )}
                      </div>
                      <p className="text-[#5A554E]">
                        {c.type === 'percent' ? `${c.value}% OFF` : `${formatINR(c.value)} OFF`} ·{' '}
                        {c.customerName || c.customerEmail || 'Any customer'} · Expires:{' '}
                        {formatExpiryIst(c.expiresAtIso)}
                        {c.redeemedOrderNumber ? ` · Redeemed on ${c.redeemedOrderNumber}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {eff !== 'redeemed' && eff !== 'expired' && (
                        <button
                          type="button"
                          onClick={() => void toggleCouponPause(c.code, eff === 'paused').then(refreshAll)}
                          className="px-2.5 py-1 border border-[#DDD8CF] text-[10px] uppercase tracking-[0.06em] text-[#141311] hover:border-[#8A6D3B]"
                        >
                          {eff === 'paused' ? 'Resume' : 'Pause'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void deleteCouponRecord(c.code).then(refreshAll)}
                        className="p-1.5 border border-[#DDD8CF] text-[#8C2D2D] hover:bg-[#FDF5F5]"
                        aria-label={`Delete ${c.code}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* CAMPAIGN HISTORY */}
      {subTab === 'history' && (
        <div className="bg-[#FFFFFF] border border-[#DDD8CF] divide-y divide-[#ECE7DE]">
          {logs.length === 0 ? (
            <p className="p-6 text-xs text-[#5A554E] text-center">
              No loyalty WhatsApp or email dispatches logged yet.
            </p>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="p-3.5 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[#141311]">{log.customerName}</span>
                    <span className="uppercase text-[10px] tracking-[0.06em] text-[#8A6D3B]">
                      {log.channel}
                    </span>
                    <span className={`text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border ${statusTextColor(log.status)}`}>
                      {log.status}
                    </span>
                    {log.couponCode && (
                      <span className="font-mono text-[11px] text-[#5C1D24]">{log.couponCode}</span>
                    )}
                  </div>
                  <p className="text-[#5A554E]">
                    To: {log.recipient} · Provider: {log.provider} · Attempts: {log.attempts}
                    {log.providerMessageId ? ` · ID: ${log.providerMessageId}` : ''}
                  </p>
                  {log.errorReason && (
                    <p className="text-[11px] text-[#8C2D2D]">{log.errorReason}</p>
                  )}
                </div>
                {(log.status === 'failed' || log.status === 'not_configured') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRetryLog(log)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#141311] text-[10px] uppercase tracking-[0.06em] text-[#141311] hover:bg-[#EFEDE7]"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    Retry
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* SETTINGS & TEMPLATES */}
      {subTab === 'settings' && (
        <form onSubmit={(e) => void handleSaveSettings(e)} className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 space-y-5 text-xs">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-[#5A554E] mb-1">Retention Inactivity (Days)</label>
              <input
                type="number"
                min={1}
                max={365}
                value={settings.retentionDays}
                onChange={(e) => setSettings({ ...settings, retentionDays: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311]"
              />
            </div>
            <div>
              <label className="block text-[#5A554E] mb-1">Retention Discount (%)</label>
              <input
                type="number"
                min={1}
                max={80}
                value={settings.retentionDiscountPercent}
                onChange={(e) =>
                  setSettings({ ...settings, retentionDiscountPercent: Number(e.target.value) })
                }
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311]"
              />
            </div>
            <div>
              <label className="block text-[#5A554E] mb-1">Retention Expiry (Days)</label>
              <input
                type="number"
                min={1}
                max={180}
                value={settings.retentionExpiryDays}
                onChange={(e) =>
                  setSettings({ ...settings, retentionExpiryDays: Number(e.target.value) })
                }
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311]"
              />
            </div>
            <div>
              <label className="block text-[#5A554E] mb-1">Birthday Discount (%)</label>
              <input
                type="number"
                min={1}
                max={80}
                value={settings.birthdayDiscountPercent}
                onChange={(e) =>
                  setSettings({ ...settings, birthdayDiscountPercent: Number(e.target.value) })
                }
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311]"
              />
            </div>
            <div>
              <label className="block text-[#5A554E] mb-1">Birthday Expiry (Days)</label>
              <input
                type="number"
                min={1}
                max={90}
                value={settings.birthdayExpiryDays}
                onChange={(e) =>
                  setSettings({ ...settings, birthdayExpiryDays: Number(e.target.value) })
                }
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311]"
              />
            </div>
            <div>
              <label className="block text-[#5A554E] mb-1">Website URL (CTA Link)</label>
              <input
                type="url"
                value={settings.websiteUrl}
                onChange={(e) => setSettings({ ...settings, websiteUrl: e.target.value })}
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-[#141311]"
              />
            </div>
            <div>
              <label className="block text-[#5A554E] mb-1">Approved WA Retention Template</label>
              <input
                type="text"
                value={settings.retentionWhatsAppTemplate}
                onChange={(e) =>
                  setSettings({ ...settings, retentionWhatsAppTemplate: e.target.value })
                }
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] font-mono text-[#141311]"
              />
            </div>
            <div>
              <label className="block text-[#5A554E] mb-1">Approved WA Birthday Template</label>
              <input
                type="text"
                value={settings.birthdayWhatsAppTemplate}
                onChange={(e) =>
                  setSettings({ ...settings, birthdayWhatsAppTemplate: e.target.value })
                }
                className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] font-mono text-[#141311]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2 border-t border-[#ECE7DE]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.birthdaySingleProductOnly}
                onChange={(e) =>
                  setSettings({ ...settings, birthdaySingleProductOnly: e.target.checked })
                }
                className="accent-[#5C1D24]"
              />
              <span>Restrict birthday coupon to 1 product only</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allowCouponStacking}
                onChange={(e) =>
                  setSettings({ ...settings, allowCouponStacking: e.target.checked })
                }
                className="accent-[#5C1D24]"
              />
              <span>Allow stacking multiple coupons on one order</span>
            </label>
          </div>

          <div className="grid md:grid-cols-2 gap-4 pt-2 border-t border-[#ECE7DE]">
            <div className="bg-[#FAF8F4] border border-[#ECE7DE] p-3">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[#8A6D3B] mb-1.5 font-medium">
                Retention Copy Preview ({settings.retentionDiscountPercent}%)
              </p>
              <p className="whitespace-pre-line text-[11px] text-[#2E2623] leading-relaxed">
                {`Hello [Customer Name] ❤️\n\nWe truly appreciate having you as a part of the Bawa & Co. family.\n\nIt's been a little while since your last purchase — enjoy an exclusive ${settings.retentionDiscountPercent}% discount on your next purchase.\n\nYour personal reward code: BAWA${settings.retentionDiscountPercent}-XXXXX\n\nExplore Our Collection: ${settings.websiteUrl || 'https://bawaco.in'}`}
              </p>
            </div>
            <div className="bg-[#FAF8F4] border border-[#ECE7DE] p-3">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[#8A6D3B] mb-1.5 font-medium">
                Birthday Copy Preview ({settings.birthdayDiscountPercent}%)
              </p>
              <p className="whitespace-pre-line text-[11px] text-[#2E2623] leading-relaxed">
                {`Happy Birthday, [Customer Name]! 🎂❤️\n\nEnjoy ${settings.birthdayDiscountPercent}% OFF on any ONE product from our collection.\n\nYour Birthday Reward Code: BIRTHDAY${settings.birthdayDiscountPercent}-XXXXX\n\nValid for ${settings.birthdayExpiryDays} days · Email subject: "A Little Birthday Surprise from Bawa & Co. ❤️"`}
              </p>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="px-6 py-2.5 bg-[#5C1D24] text-[#F8F2E7] text-[11px] uppercase tracking-[0.1em] font-medium hover:bg-[#49161C] disabled:opacity-50"
          >
            Save Loyalty Settings
          </button>
        </form>
      )}
    </div>
  );
}

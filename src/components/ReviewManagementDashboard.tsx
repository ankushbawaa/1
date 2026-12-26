import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  Languages,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Star,
  Trash2,
  XCircle,
} from 'lucide-react';
import { deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  computeAdminReviewAnalytics,
  detectReviewLanguage,
  fetchAllReviewsForAdmin,
  formatReviewCountIndian,
  formatReviewDisplayDate,
  getReviewMediaUrls,
  REVIEW_LANGUAGE_LABELS,
} from '../lib/reviews';
import {
  loadReviewCollectionRequests,
  loadReviewCollectionSettings,
  runReviewReminderSweep,
  saveReviewCollectionSettings,
  sendSinglePoliteReminder,
} from '../lib/reviewCollection';
import {
  DEFAULT_REVIEW_COLLECTION_SETTINGS,
  OrderRecord,
  ReviewCollectionRequestRecord,
  ReviewCollectionSettings,
  ReviewLanguage,
  ReviewModerationStatus,
  ReviewRecord,
} from '../types';

interface ReviewManagementDashboardProps {
  orders: OrderRecord[];
  adminEmail: string;
}

type AdminReviewQueueTab =
  | 'all'
  | 'pending'
  | 'approved'
  | 'reported'
  | 'rejected'
  | 'photos';

export function ReviewManagementDashboard({
  orders,
  adminEmail,
}: ReviewManagementDashboardProps) {
  const [section, setSection] = useState<'analytics' | 'collection'>('analytics');
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [requests, setRequests] = useState<ReviewCollectionRequestRecord[]>([]);
  const [settings, setSettings] = useState<ReviewCollectionSettings>(
    DEFAULT_REVIEW_COLLECTION_SETTINGS
  );
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [runningSweep, setRunningSweep] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [queueTab, setQueueTab] = useState<AdminReviewQueueTab>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [starFilter, setStarFilter] = useState<number | 'all'>('all');
  const [languageFilter, setLanguageFilter] = useState<ReviewLanguage | 'all'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [revList, reqList, cfg] = await Promise.all([
        fetchAllReviewsForAdmin(2000),
        loadReviewCollectionRequests(250),
        loadReviewCollectionSettings(),
      ]);
      setReviews(revList);
      setRequests(reqList);
      setSettings(cfg);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load review records.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const analytics = useMemo(() => computeAdminReviewAnalytics(reviews), [reviews]);

  const getEffectiveStatus = (r: ReviewRecord): ReviewModerationStatus => {
    if (r.moderationStatus) return r.moderationStatus;
    return r.hidden ? 'rejected' : 'approved';
  };

  const filteredReviews = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return reviews.filter((r) => {
      const st = getEffectiveStatus(r);
      const rawPhotos =
        (Array.isArray(r.mediaUrls) ? r.mediaUrls.length : 0) + (r.photoUrl ? 1 : 0);

      if (queueTab === 'pending' && st !== 'pending') return false;
      if (queueTab === 'approved' && (st !== 'approved' || r.hidden)) return false;
      if (queueTab === 'reported' && st !== 'reported') return false;
      if (queueTab === 'rejected' && st !== 'rejected' && !r.hidden) return false;
      if (queueTab === 'photos' && rawPhotos === 0) return false;

      if (productFilter !== 'all' && r.productId !== productFilter) return false;
      if (starFilter !== 'all' && Math.round(Number(r.rating) || 0) !== starFilter) {
        return false;
      }
      if (languageFilter !== 'all') {
        const lang = r.reviewLanguage || detectReviewLanguage(r.comment || '');
        if (lang !== languageFilter) return false;
      }

      if (q) {
        const hay = `${r.authorName} ${r.productName} ${r.orderNumber || ''} ${r.title || ''} ${r.comment} ${r.city || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reviews, queueTab, productFilter, starFilter, languageFilter, searchTerm]);

  const handleModerate = async (
    review: ReviewRecord,
    nextStatus: ReviewModerationStatus
  ) => {
    setBusyId(review.id);
    setBanner(null);
    const nowIso = new Date().toISOString();
    const nextHidden = nextStatus === 'rejected';
    try {
      await updateDoc(doc(db, 'reviews', review.id), {
        moderationStatus: nextStatus,
        hidden: nextHidden,
        moderatedBy: adminEmail || 'master_admin',
        moderatedAtIso: nowIso,
      });
      setReviews((prev) =>
        prev.map((item) =>
          item.id === review.id
            ? {
                ...item,
                moderationStatus: nextStatus,
                hidden: nextHidden,
                moderatedBy: adminEmail || 'master_admin',
                moderatedAtIso: nowIso,
              }
            : item
        )
      );
      setBanner({
        type: 'ok',
        text: `Review by ${review.authorName} marked as ${nextStatus}.`,
      });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update moderation status.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMediaModeration = async (
    review: ReviewRecord,
    mediaStatus: 'approved' | 'rejected'
  ) => {
    setBusyId(review.id);
    setBanner(null);
    const nowIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'reviews', review.id), {
        mediaModerationStatus: mediaStatus,
        moderatedBy: adminEmail || 'master_admin',
        moderatedAtIso: nowIso,
      });
      setReviews((prev) =>
        prev.map((item) =>
          item.id === review.id ? { ...item, mediaModerationStatus: mediaStatus } : item
        )
      );
      setBanner({
        type: 'ok',
        text: `Customer media for ${review.authorName} ${mediaStatus}.`,
      });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update media moderation.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteReview = async (review: ReviewRecord) => {
    setBusyId(review.id);
    setBanner(null);
    try {
      await deleteDoc(doc(db, 'reviews', review.id));
      setReviews((prev) => prev.filter((item) => item.id !== review.id));
      setBanner({ type: 'ok', text: `Deleted review by ${review.authorName}.` });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to delete review.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCollectionSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setBanner(null);
    try {
      await saveReviewCollectionSettings(settings, adminEmail || 'master_admin');
      setBanner({
        type: 'ok',
        text: 'Automated review collection and unconditional reward settings saved.',
      });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save review collection settings.',
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRunSweep = async () => {
    setRunningSweep(true);
    setBanner(null);
    try {
      const outcome = await runReviewReminderSweep({
        orders,
        requests,
        reviews,
        settings,
      });
      setBanner({
        type: 'ok',
        text: `Sweep complete: ${outcome.dispatchedInitial} initial request(s), ${outcome.dispatchedReminder} polite reminder(s) processed (${outcome.skipped} skipped).`,
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to run review collection sweep.',
      });
    } finally {
      setRunningSweep(false);
    }
  };

  const handleSendOneReminder = async (req: ReviewCollectionRequestRecord) => {
    setBusyId(req.id);
    setBanner(null);
    try {
      const res = await sendSinglePoliteReminder(req, settings);
      setBanner({
        type: res.ok ? 'ok' : 'err',
        text: `${req.orderNumber}: ${res.detail}`,
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not send polite reminder.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const maxTrendCount = Math.max(1, ...analytics.trendBuckets.map((b) => b.count));

  return (
    <div className="space-y-6">
      {/* Header & Section Switcher */}
      <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#8A6D3B] font-medium">
            Enterprise Review Intelligence
          </p>
          <h3 className="font-serif text-2xl text-[#141311] mt-0.5">
            Customer Reviews &amp; Collection Studio
          </h3>
          <p className="text-xs text-[#5A554E] mt-1">
            Ratings aggregate strictly from approved genuine reviews. Verified Purchase status is cryptographic order-verified only.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSection('analytics')}
            className={`px-3.5 py-2 text-xs font-medium border transition-colors ${
              section === 'analytics'
                ? 'bg-[#141311] text-[#F8F6F1] border-[#141311]'
                : 'bg-[#FFFFFF] text-[#141311] border-[#DDD8CF] hover:border-[#8A6D3B]'
            }`}
          >
            Moderation &amp; Analytics
          </button>
          <button
            type="button"
            onClick={() => setSection('collection')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border transition-colors ${
              section === 'collection'
                ? 'bg-[#141311] text-[#F8F6F1] border-[#141311]'
                : 'bg-[#FFFFFF] text-[#141311] border-[#DDD8CF] hover:border-[#8A6D3B]'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            Automated Collection ({requests.length})
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#DDD8CF] text-xs text-[#141311] hover:border-[#141311] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 border text-xs flex items-center justify-between gap-3 ${
            banner.type === 'ok'
              ? 'bg-[#F3FAF5] border-[#B8D8C2] text-[#2B5D3A]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#8C2D2D]'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="underline text-[11px]"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#5A554E]">
            Approved Rating
          </p>
          <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
            <span className="font-serif text-3xl text-[#141311]">
              {analytics.approvedCount > 0 ? analytics.averageRating.toFixed(2) : '0.00'}
            </span>
            <span className="text-xs text-[#767067]">/ 5.0</span>
          </div>
          <p className="text-[11px] text-[#5A554E] mt-1 tabular-nums">
            From {formatReviewCountIndian(analytics.approvedCount)} approved
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#5A554E]">
            Total Genuine
          </p>
          <p className="mt-1.5 font-serif text-3xl text-[#141311] tabular-nums">
            {formatReviewCountIndian(analytics.totalCount)}
          </p>
          <p className="text-[11px] text-[#2B5D3A] mt-1 tabular-nums">
            {formatReviewCountIndian(analytics.verifiedCount)} verified buyers
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#5A554E]">
            Pending Queue
          </p>
          <p className="mt-1.5 font-serif text-3xl text-[#8A6D3B] tabular-nums">
            {formatReviewCountIndian(analytics.pendingCount)}
          </p>
          <p className="text-[11px] text-[#5A554E] mt-1 tabular-nums">
            {analytics.rejectedCount} rejected / hidden
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#5A554E]">
            Reported Flags
          </p>
          <p
            className={`mt-1.5 font-serif text-3xl tabular-nums ${
              analytics.reportedCount > 0 ? 'text-[#8C2D2D]' : 'text-[#141311]'
            }`}
          >
            {formatReviewCountIndian(analytics.reportedCount)}
          </p>
          <p className="text-[11px] text-[#5A554E] mt-1">
            Escalated for audit
          </p>
        </div>

        <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#5A554E]">
            Photo Reviews
          </p>
          <p className="mt-1.5 font-serif text-3xl text-[#141311] tabular-nums">
            {formatReviewCountIndian(analytics.photoReviewCount)}
          </p>
          <p className="text-[11px] text-[#5A554E] mt-1 tabular-nums">
            {analytics.pendingPhotoCount} awaiting photo check
          </p>
        </div>
      </div>

      {section === 'analytics' ? (
        <div className="space-y-6">
          {/* Distribution, Language & Submission Trends Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Star Distribution */}
            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#8A6D3B] font-medium">
                  Approved Star Distribution
                </p>
                {starFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setStarFilter('all')}
                    className="text-[11px] text-[#5C1D24] underline"
                  >
                    Clear filter
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {analytics.distribution.map((row) => {
                  const active = starFilter === row.star;
                  return (
                    <button
                      key={row.star}
                      type="button"
                      onClick={() =>
                        setStarFilter((prev) => (prev === row.star ? 'all' : row.star))
                      }
                      className={`w-full flex items-center gap-2.5 px-1.5 py-1 text-xs border transition-colors ${
                        active
                          ? 'bg-[#FBF8F3] border-[#8A6D3B]'
                          : 'border-transparent hover:bg-[#F8F6F1]'
                      }`}
                    >
                      <span className="w-8 text-left tabular-nums font-medium text-[#141311]">
                        {row.star} ★
                      </span>
                      <div className="flex-1 h-2 bg-[#EFEDE7] overflow-hidden">
                        <div
                          className="h-full bg-[#8A6D3B]"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                      <span className="w-16 text-right tabular-nums text-[#5A554E]">
                        {row.count} ({row.pct}%)
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Submission Trend Timeline */}
            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#8A6D3B] font-medium">
                  Review Submission Trends
                </p>
                <span className="text-[11px] text-[#5A554E]">Monthly volume</span>
              </div>
              {analytics.trendBuckets.length === 0 ? (
                <p className="text-xs text-[#5A554E] py-8 text-center">
                  No dated review submissions yet.
                </p>
              ) : (
                <div className="h-32 flex items-end gap-2 pt-4">
                  {analytics.trendBuckets.map((b) => {
                    const heightPct = Math.max(8, Math.round((b.count / maxTrendCount) * 100));
                    return (
                      <div
                        key={b.key}
                        className="flex-1 flex flex-col items-center justify-end gap-1 h-full"
                        title={`${b.label}: ${b.count} reviews (${b.avgRating.toFixed(1)} avg)`}
                      >
                        <span className="text-[10px] tabular-nums text-[#5A554E]">
                          {b.count}
                        </span>
                        <div className="w-full bg-[#F8F6F1] border border-[#E5DFD3] flex-1 flex items-end">
                          <div
                            className="w-full bg-[#5C1D24]"
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-[#767067] truncate max-w-full">
                          {b.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Language Diversity */}
            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#8A6D3B] font-medium flex items-center gap-1.5">
                  <Languages className="w-3.5 h-3.5" />
                  Language &amp; Style Mix
                </p>
                {languageFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setLanguageFilter('all')}
                    className="text-[11px] text-[#5C1D24] underline"
                  >
                    All styles
                  </button>
                )}
              </div>
              <div className="space-y-1.5">
                {analytics.languageBreakdown.map((item) => {
                  const pct =
                    analytics.totalCount > 0
                      ? Math.round((item.count / analytics.totalCount) * 100)
                      : 0;
                  const active = languageFilter === item.language;
                  return (
                    <button
                      key={item.language}
                      type="button"
                      onClick={() =>
                        setLanguageFilter((prev) =>
                          prev === item.language ? 'all' : item.language
                        )
                      }
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1 text-xs border transition-colors ${
                        active
                          ? 'bg-[#FBF8F3] border-[#8A6D3B]'
                          : 'border-transparent hover:bg-[#F8F6F1]'
                      }`}
                    >
                      <span className="text-[#141311] truncate">{item.label}</span>
                      <span className="tabular-nums text-[#5A554E]">
                        {item.count} ({pct}%)
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Product-Wise Breakdown */}
          {analytics.productBreakdown.length > 0 && (
            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] uppercase tracking-[0.12em] text-[#8A6D3B] font-medium">
                  Product-Wise Reviews ({analytics.productBreakdown.length} pieces)
                </p>
                {productFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setProductFilter('all')}
                    className="text-xs text-[#5C1D24] underline"
                  >
                    Show all products
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto pr-1">
                {analytics.productBreakdown.map((bp) => {
                  const selected = productFilter === bp.productId;
                  return (
                    <button
                      key={bp.productId}
                      type="button"
                      onClick={() =>
                        setProductFilter((prev) =>
                          prev === bp.productId ? 'all' : bp.productId
                        )
                      }
                      className={`p-3 border text-left transition-colors ${
                        selected
                          ? 'bg-[#FBF8F3] border-[#8A6D3B]'
                          : 'bg-[#F8F6F1] border-[#DDD8CF] hover:border-[#8A6D3B]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#141311] truncate">
                          {bp.productName}
                        </span>
                        <span className="shrink-0 tabular-nums text-[#8A6D3B] font-medium">
                          {bp.approved > 0 ? `${bp.avgRating.toFixed(1)}★` : '—'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5A554E] mt-1 tabular-nums">
                        {bp.total} total · {bp.approved} live · {bp.pending} pending ·{' '}
                        {bp.photoCount} photos
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Queue Tabs & Search Toolbar */}
          <div className="bg-[#FFFFFF] border border-[#DDD8CF]">
            <div className="p-4 border-b border-[#DDD8CF] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${analytics.totalCount})` },
                    { id: 'pending', label: `Pending (${analytics.pendingCount})` },
                    { id: 'approved', label: `Approved (${analytics.approvedCount})` },
                    { id: 'reported', label: `Reported (${analytics.reportedCount})` },
                    { id: 'rejected', label: `Rejected (${analytics.rejectedCount})` },
                    { id: 'photos', label: `Photos (${analytics.photoReviewCount})` },
                  ] as Array<{ id: AdminReviewQueueTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setQueueTab(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                      queueTab === tab.id
                        ? 'bg-[#141311] text-[#F8F6F1] border-[#141311]'
                        : 'bg-[#F8F6F1] text-[#141311] border-[#DDD8CF] hover:border-[#8A6D3B]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative min-w-[220px] flex-1 sm:flex-initial sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#767067] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search reviewer, order BC-..., text"
                  className="w-full pl-8 pr-3 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311]"
                />
              </div>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-[#5A554E] flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading review database…
              </div>
            ) : filteredReviews.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#5A554E]">
                No reviews match the selected filters.
              </div>
            ) : (
              <div className="divide-y divide-[#DDD8CF]">
                {filteredReviews.map((r) => {
                  const st = getEffectiveStatus(r);
                  const lang = r.reviewLanguage || detectReviewLanguage(r.comment || '');
                  const rawMediaUrls = Array.from(
                    new Set(
                      [...(r.mediaUrls || []), ...(r.photoUrl ? [r.photoUrl] : [])].filter(
                        Boolean
                      )
                    )
                  );
                  const isBusy = busyId === r.id;

                  return (
                    <div
                      key={r.id}
                      className={`p-4 space-y-2.5 ${
                        st === 'rejected' || r.hidden ? 'bg-[#F8F6F1] opacity-75' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-[#141311]">
                              {r.authorName}
                            </span>
                            {r.city && <span className="text-[#5A554E]">· {r.city}</span>}
                            <span className="text-[#5A554E]">· {r.productName}</span>
                            <span className="inline-flex items-center gap-0.5 text-[#8A6D3B] font-medium tabular-nums">
                              {r.rating}
                              <Star className="w-3 h-3 fill-[#8A6D3B]" />
                            </span>
                            <span className="text-[11px] text-[#767067]">
                              · {formatReviewDisplayDate(r.createdAt, r.previewDateIso)}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 border border-[#DDD8CF] bg-[#F8F6F1] text-[#5A554E]">
                              {REVIEW_LANGUAGE_LABELS[lang]}
                            </span>
                            {r.verifiedBuyer ? (
                              <span className="inline-flex items-center gap-1 text-[#2B5D3A] border border-[#B8D8C2] bg-[#F3FAF5] px-1.5 py-0.5 text-[10px] font-medium">
                                <BadgeCheck className="w-3 h-3" />
                                Verified Purchase{r.orderNumber ? ` · ${r.orderNumber}` : ''}
                              </span>
                            ) : (
                              <span className="text-[10px] px-1.5 py-0.5 border border-[#DDD8CF] text-[#767067]">
                                Unverified
                              </span>
                            )}
                            <span
                              className={`text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border font-medium ${
                                st === 'approved'
                                  ? 'border-[#B8D8C2] bg-[#F3FAF5] text-[#2B5D3A]'
                                  : st === 'reported'
                                    ? 'border-[#FECACA] bg-[#FEF2F2] text-[#8C2D2D]'
                                    : st === 'pending'
                                      ? 'border-[#E6D6B8] bg-[#FBF6EB] text-[#8A6D3B]'
                                      : 'border-[#DDD8CF] bg-[#EFEDE7] text-[#5A554E]'
                              }`}
                            >
                              {st}
                            </span>
                            {r.rewardCouponCode && (
                              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 border border-[#E6D6B8] bg-[#FBF6EB] text-[#5C1D24] font-mono">
                                <Gift className="w-3 h-3" />
                                {r.rewardCouponCode}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Moderation Actions */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {st !== 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleModerate(r, 'approved')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#2B5D3A] text-white text-[11px] font-medium hover:opacity-90 disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Approve
                            </button>
                          )}
                          {st !== 'rejected' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleModerate(r, 'rejected')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#DDD8CF] text-[#141311] text-[11px] hover:border-[#8C2D2D] hover:text-[#8C2D2D] disabled:opacity-50"
                            >
                              <EyeOff className="w-3 h-3" />
                              Reject / Hide
                            </button>
                          )}
                          {st === 'rejected' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleModerate(r, 'approved')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#DDD8CF] text-[#141311] text-[11px] hover:border-[#2B5D3A] disabled:opacity-50"
                            >
                              <Eye className="w-3 h-3" />
                              Restore
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Delete review by ${r.authorName}`}
                            onClick={() => void handleDeleteReview(r)}
                            className="p-1.5 text-[#767067] hover:text-[#8C2D2D] disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {st === 'reported' && (
                        <div className="px-3 py-2 bg-[#FEF2F2] border border-[#FECACA] text-[11px] text-[#8C2D2D] flex items-center gap-2">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Flagged ({r.reportedCount || 1}x):{' '}
                            {r.lastReportReason || 'Reported for review inspection'}
                          </span>
                        </div>
                      )}

                      {r.title && (
                        <p className="text-xs font-semibold text-[#141311]">{r.title}</p>
                      )}
                      <p className="text-xs text-[#141311] leading-relaxed">{r.comment}</p>

                      {rawMediaUrls.length > 0 && (
                        <div className="pt-1 flex flex-wrap items-center gap-3">
                          <div className="flex flex-wrap gap-2">
                            {rawMediaUrls.map((url, idx) => (
                              <a
                                key={`${r.id}_m_${idx}`}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-16 h-16 border border-[#DDD8CF] overflow-hidden block bg-[#F8F6F1]"
                              >
                                <img
                                  src={url}
                                  alt={`Customer upload ${idx + 1} from ${r.authorName}`}
                                  className="w-full h-full object-cover"
                                />
                              </a>
                            ))}
                          </div>
                          <div className="flex flex-col gap-1 text-[11px]">
                            <span className="inline-flex items-center gap-1 text-[#5A554E]">
                              <Camera className="w-3 h-3" />
                              Media status:{' '}
                              <strong className="text-[#141311]">
                                {r.mediaModerationStatus || 'approved'}
                              </strong>
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleMediaModeration(r, 'approved')}
                                className="px-2 py-0.5 border border-[#B8D8C2] text-[#2B5D3A] bg-[#F3FAF5] hover:opacity-90"
                              >
                                Approve Photo
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleMediaModeration(r, 'rejected')}
                                className="px-2 py-0.5 border border-[#FECACA] text-[#8C2D2D] bg-[#FEF2F2] hover:opacity-90"
                              >
                                Hide Photo
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Automated Collection, Polite Reminders & Gratitude Reward Settings */
        <div className="space-y-6">
          <form
            onSubmit={handleSaveCollectionSettings}
            className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="font-serif text-xl text-[#141311]">
                  Post-Delivery Review Collection &amp; Unconditional Gratitude Rewards
                </h4>
                <p className="text-xs text-[#5A554E] mt-0.5">
                  Automatically emails / WhatsApps a direct product review link on delivery, sends at most 1 polite reminder if unresponded, and rewards ALL honest verified ratings (1–5★).
                </p>
              </div>
              <button
                type="button"
                disabled={runningSweep}
                onClick={() => void handleRunSweep()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#5C1D24] text-[#F8F2E7] text-xs font-medium hover:bg-[#49161C] disabled:opacity-60"
              >
                {runningSweep ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                {runningSweep ? 'Running Sweep…' : 'Run Reminder & Collection Sweep'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-[#E8E2D8] text-xs">
              <label className="flex items-start gap-2.5 p-3 bg-[#F8F6F1] border border-[#DDD8CF]">
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, enabled: e.target.checked }))
                  }
                  className="mt-0.5"
                />
                <div>
                  <span className="font-medium text-[#141311] block">
                    Send on Delivery
                  </span>
                  <span className="text-[11px] text-[#5A554E]">
                    Auto-send review link when marked Delivered
                  </span>
                </div>
              </label>

              <div>
                <label className="block text-[11px] text-[#5A554E] mb-1">
                  Collection Channel
                </label>
                <select
                  value={settings.preferredChannel}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      preferredChannel: e.target.value as ReviewCollectionSettings['preferredChannel'],
                    }))
                  }
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311]"
                >
                  <option value="whatsapp_and_email">WhatsApp &amp; Email</option>
                  <option value="email">Email Only</option>
                  <option value="whatsapp">WhatsApp Only</option>
                </select>
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-[#F8F6F1] border border-[#DDD8CF]">
                <input
                  type="checkbox"
                  checked={settings.reminderEnabled}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, reminderEnabled: e.target.checked }))
                  }
                  className="mt-0.5"
                />
                <div>
                  <span className="font-medium text-[#141311] block">
                    1-Time Polite Reminder
                  </span>
                  <span className="text-[11px] text-[#5A554E]">
                    Max 1 follow-up if no review after delay
                  </span>
                </div>
              </label>

              <div>
                <label className="block text-[11px] text-[#5A554E] mb-1">
                  Reminder Delay (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={settings.reminderDelayDays}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      reminderDelayDays: Math.max(1, Number(e.target.value) || 4),
                    }))
                  }
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311]"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 bg-[#F8F6F1] border border-[#DDD8CF]">
                <input
                  type="checkbox"
                  checked={settings.rewardEnabled}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, rewardEnabled: e.target.checked }))
                  }
                  className="mt-0.5"
                />
                <div>
                  <span className="font-medium text-[#141311] block">
                    Gratitude Reward (1–5★)
                  </span>
                  <span className="text-[11px] text-[#5A554E]">
                    Reward genuine feedback unconditionally
                  </span>
                </div>
              </label>

              <div>
                <label className="block text-[11px] text-[#5A554E] mb-1">
                  Reward Discount (%)
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={settings.rewardDiscountPercent}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      rewardDiscountPercent: Math.min(30, Math.max(1, Number(e.target.value) || 10)),
                    }))
                  }
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#5A554E] mb-1">
                  Coupon Validity (Days)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={settings.rewardExpiryDays}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      rewardExpiryDays: Math.min(180, Math.max(1, Number(e.target.value) || 30)),
                    }))
                  }
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#5A554E] mb-1">
                  Min Order Subtotal (INR)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  value={settings.rewardMinSubtotal}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      rewardMinSubtotal: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums text-[#141311]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <p className="text-[11px] text-[#5A554E] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[#8A6D3B]" />
                Feedback rewards are granted equally for 1★–5★ verified reviews without bias.
              </p>
              <button
                type="submit"
                disabled={savingSettings}
                className="px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] disabled:opacity-60"
              >
                {savingSettings ? 'Saving…' : 'Save Collection Settings'}
              </button>
            </div>
          </form>

          {/* Automated Requests Ledger */}
          <div className="bg-[#FFFFFF] border border-[#DDD8CF]">
            <div className="px-4 py-3 border-b border-[#DDD8CF] flex items-center justify-between">
              <h4 className="font-serif text-lg text-[#141311]">
                Review Collection Ledger ({requests.length})
              </h4>
              <span className="text-[11px] text-[#5A554E]">
                Enforces max 1 reminder per order
              </span>
            </div>
            {requests.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#5A554E]">
                No automated review collection requests logged yet. Mark an order delivered or click &ldquo;Run Reminder &amp; Collection Sweep&rdquo; above.
              </div>
            ) : (
              <div className="divide-y divide-[#DDD8CF]">
                {requests.map((req) => {
                  const canRemind =
                    req.reminderCount < 1 &&
                    req.status !== 'completed' &&
                    req.status !== 'opt_out';
                  const isBusy = busyId === req.id;

                  return (
                    <div
                      key={req.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[#141311]">
                            {req.orderNumber}
                          </span>
                          <span className="text-[#141311] font-medium">
                            {req.customerName}
                          </span>
                          <span className="text-[#5A554E]">
                            · {req.primaryProductName || req.primaryProductId}
                          </span>
                          <span
                            className={`text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border font-medium ${
                              req.status === 'completed'
                                ? 'border-[#B8D8C2] bg-[#F3FAF5] text-[#2B5D3A]'
                                : req.status === 'reminded'
                                  ? 'border-[#E6D6B8] bg-[#FBF6EB] text-[#8A6D3B]'
                                  : req.status === 'opt_out'
                                    ? 'border-[#FECACA] bg-[#FEF2F2] text-[#8C2D2D]'
                                    : 'border-[#DDD8CF] bg-[#F8F6F1] text-[#141311]'
                            }`}
                          >
                            {req.status.replace('_', ' ')}
                          </span>
                          <span className="text-[11px] tabular-nums text-[#767067]">
                            Reminder {req.reminderCount}/1
                          </span>
                          {req.rewardCouponCode && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-[#E6D6B8] bg-[#FBF6EB] text-[#5C1D24] font-mono text-[10px]">
                              <Gift className="w-3 h-3" />
                              {req.rewardCouponCode}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#5A554E]">
                          {req.initialDetail || 'Queued for delivery invitation'}
                          {req.reminderDetail ? ` · Reminder: ${req.reminderDetail}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof navigator !== 'undefined' && navigator.clipboard) {
                              void navigator.clipboard.writeText(req.directReviewUrl);
                              setCopiedId(req.id);
                              setTimeout(() => setCopiedId(null), 2000);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#DDD8CF] text-[11px] text-[#141311] hover:border-[#8A6D3B]"
                        >
                          {copiedId === req.id ? (
                            <>
                              <Check className="w-3 h-3 text-[#2B5D3A]" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" /> Copy Link
                            </>
                          )}
                        </button>
                        <a
                          href={req.directReviewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#DDD8CF] text-[11px] text-[#141311] hover:border-[#141311]"
                        >
                          <ExternalLink className="w-3 h-3" /> Open
                        </a>
                        {canRemind ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSendOneReminder(req)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#141311] text-[#F8F6F1] text-[11px] font-medium hover:bg-[#262420] disabled:opacity-50"
                          >
                            <Send className="w-3 h-3" />
                            Send Polite Reminder
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-[#767067]">
                            <XCircle className="w-3 h-3" />
                            {req.status === 'completed'
                              ? 'Reviewed'
                              : req.reminderCount >= 1
                                ? 'Reminder sent'
                                : 'Closed'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

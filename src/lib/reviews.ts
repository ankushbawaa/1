import {
  average,
  collection,
  count,
  DocumentData,
  getAggregateFromServer,
  getCountFromServer,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  QueryConstraint,
  QueryDocumentSnapshot,
  startAfter,
  updateDoc,
  where,
  doc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  BLUEPRINT_LIMITS,
  Product,
  ReviewLanguage,
  ReviewRecord,
} from '../types';

export type ReviewSortOption = 'recent' | 'helpful' | 'highest' | 'lowest';

export const REVIEW_LANGUAGE_LABELS: Record<ReviewLanguage, string> = {
  hinglish: 'Hinglish',
  indian_english: 'Indian English',
  conversational_english: 'Conversational',
  detailed_english: 'Detailed Experience',
  short_informal: 'Short Note',
};

export interface ReviewDistributionRow {
  star: number;
  count: number;
  pct: number;
}

export interface ReviewMetrics {
  totalCount: number;
  averageRating: number;
  verifiedCount: number;
  distribution: ReviewDistributionRow[];
}

export interface ReviewPageResult {
  items: ReviewRecord[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
  usedFallbackSort?: boolean;
}

export interface ReviewThemeTopic {
  id: string;
  label: string;
  keywords: string[];
  matchCount: number;
  positiveCount: number;
  negativeCount: number;
  sentiment: 'positive' | 'mixed' | 'critical';
}

export interface ReviewThemeSummary {
  ready: boolean;
  minRequired: number;
  currentCount: number;
  summaryText: string;
  topics: ReviewThemeTopic[];
}

export interface ProductReviewStat {
  productId: string;
  productName: string;
  total: number;
  approved: number;
  pending: number;
  reported: number;
  avgRating: number;
  photoCount: number;
}

export interface ReviewTrendBucket {
  key: string;
  label: string;
  count: number;
  approvedCount: number;
  avgRating: number;
}

export interface AdminReviewAnalytics {
  totalCount: number;
  approvedCount: number;
  pendingCount: number;
  reportedCount: number;
  rejectedCount: number;
  verifiedCount: number;
  photoReviewCount: number;
  pendingPhotoCount: number;
  averageRating: number;
  distribution: ReviewDistributionRow[];
  languageBreakdown: Array<{ language: ReviewLanguage; label: string; count: number }>;
  productBreakdown: ProductReviewStat[];
  trendBuckets: ReviewTrendBucket[];
}

export const MIN_REVIEWS_FOR_AI_SUMMARY = 3;
export const TARGET_BENCHMARK_RATING = 4.8;

const HELPFUL_STORAGE_KEY = 'bawa_helpful_voted_reviews_v1';
const REPORTED_STORAGE_KEY = 'bawa_reported_reviews_v1';
const LAST_UNVERIFIED_POST_KEY = 'bawa_last_review_post_ts_v1';

export function isPubliclyVisibleReview(r: Partial<ReviewRecord>): boolean {
  if (r.hidden === true) return false;
  if (!r.moderationStatus) return true;
  return r.moderationStatus === 'approved';
}

export function getReviewMediaUrls(
  r: Partial<Pick<ReviewRecord, 'photoUrl' | 'mediaUrls' | 'mediaModerationStatus'>>
): string[] {
  if (r.mediaModerationStatus === 'rejected') return [];
  const urls: string[] = [];
  const seen = new Set<string>();
  const candidates = [
    ...(Array.isArray(r.mediaUrls) ? r.mediaUrls : []),
    ...(r.photoUrl ? [r.photoUrl] : []),
  ];
  for (const raw of candidates) {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    urls.push(clean);
    if (urls.length >= 4) break;
  }
  return urls;
}

export function detectReviewLanguage(text: string): ReviewLanguage {
  const clean = text.trim();
  const lower = ` ${clean.toLowerCase()} `;
  const hinglishMarkers = [
    ' kaafi ',
    ' bahut ',
    ' bohot ',
    ' bhot ',
    ' achha ',
    ' achhe ',
    ' acche ',
    ' accha ',
    ' pasand ',
    ' hain ',
    ' hai ',
    ' thi ',
    ' tha ',
    ' bhi ',
    ' mein ',
    ' me ',
    ' pehan ',
    ' kaan ',
    ' bhari ',
    ' halke ',
    ' halka ',
    ' paisa ',
    ' vasool ',
    ' mast ',
    ' sundar ',
    ' khubsurat ',
    ' dono ',
    ' bilkul ',
    ' aaya ',
    ' aayi ',
    ' nahi ',
    ' chhota ',
    ' theek ',
    ' badiya ',
    ' badhiya ',
    ' zyada ',
    ' iska ',
    ' mujhe ',
    ' itne ',
    ' pyaare ',
    ' pyaar ',
    ' lagenge ',
    ' lage ',
    ' karigari ',
    ' shadi ',
    ' shaadi ',
    ' yaar ',
    ' ekdum ',
  ];
  const hinglishHits = hinglishMarkers.reduce(
    (acc, marker) => (lower.includes(marker) ? acc + 1 : acc),
    0
  );
  if (hinglishHits >= 1) return 'hinglish';
  if (clean.length <= 65) return 'short_informal';
  if (clean.length >= 165) return 'detailed_english';
  if (
    /[!]|honestly|totally|loved it|omg|super|really good|so many compliments|worth buying|must buy/i.test(
      clean
    )
  ) {
    return 'conversational_english';
  }
  return 'indian_english';
}

export function safeReviewToMillis(ts: unknown, fallbackIso?: string): number {
  if (ts && typeof ts === 'object') {
    const anyTs = ts as { toMillis?: () => number; seconds?: number };
    if (typeof anyTs.toMillis === 'function') {
      try {
        return anyTs.toMillis();
      } catch {
        // ignore
      }
    }
    if (typeof anyTs.seconds === 'number') {
      return anyTs.seconds * 1000;
    }
  }
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (fallbackIso) {
    const parsed = Date.parse(fallbackIso);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

export function formatReviewDisplayDate(
  ts: ReviewRecord['createdAt'],
  previewDateIso?: string
): string {
  const millis = safeReviewToMillis(ts, previewDateIso);
  if (millis > 0) {
    try {
      return new Date(millis).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      // fallback
    }
  }
  return 'Recently';
}

export function formatReviewCountIndian(countVal: number): string {
  return Math.max(0, Math.round(countVal)).toLocaleString('en-IN');
}

export function getHelpfulVotedIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(HELPFUL_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function markHelpfulVotedLocally(reviewId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const current = getHelpfulVotedIds();
    current.add(reviewId);
    window.localStorage.setItem(HELPFUL_STORAGE_KEY, JSON.stringify(Array.from(current)));
  } catch {
    // ignore
  }
}

export function getReportedReviewIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(REPORTED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

export function markReportedLocally(reviewId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const current = getReportedReviewIds();
    current.add(reviewId);
    window.localStorage.setItem(REPORTED_STORAGE_KEY, JSON.stringify(Array.from(current)));
  } catch {
    // ignore
  }
}

export async function incrementReviewHelpfulVote(reviewId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'reviews', reviewId), {
      helpfulCount: increment(1),
    });
    markHelpfulVotedLocally(reviewId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
  }
}

export async function submitReviewReport(
  reviewId: string,
  reason: string
): Promise<void> {
  const cleanReason = reason.trim().slice(0, 160) || 'Flagged for moderation inspection';
  try {
    await updateDoc(doc(db, 'reviews', reviewId), {
      reportedCount: increment(1),
      lastReportReason: cleanReason,
      moderationStatus: 'reported',
    });
    markReportedLocally(reviewId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
  }
}

const SPAM_WATCH_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /(\+?\d[\d\s\-]{8,}\d)/, reason: 'Contains phone/contact number' },
  { pattern: /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i, reason: 'Contains email address' },
  { pattern: /\b(dm me|telegram|earn money|crypto|casino|click here|free gift|wholesale price)\b/i, reason: 'Promotional / solicitation phrase' },
  { pattern: /\b(stupid|idiot|scammer|fraudster|cheat|fuck|shit|bitch|bastard)\b/i, reason: 'Abusive / inappropriate language' },
];

export function assessReviewContent(params: {
  title?: string;
  comment: string;
}): { holdForModeration: boolean; holdReasons: string[] } {
  const combined = `${params.title || ''} ${params.comment}`.trim();
  const holdReasons: string[] = [];
  for (const item of SPAM_WATCH_PATTERNS) {
    if (item.pattern.test(combined)) {
      holdReasons.push(item.reason);
    }
  }
  // Excessive all-caps shouting (for reviews > 25 chars)
  const letters = combined.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 25) {
    const upperCount = (letters.match(/[A-Z]/g) || []).length;
    if (upperCount / letters.length > 0.78) {
      holdReasons.push('Excessive uppercase formatting');
    }
  }
  // High word repetition check (spam filler)
  const words = combined.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
  if (words.length >= 8) {
    const counts = new Map<string, number>();
    for (const w of words) counts.set(w, (counts.get(w) || 0) + 1);
    const maxFreq = Math.max(...counts.values());
    if (maxFreq / words.length > 0.45) {
      holdReasons.push('Repeated word spam pattern');
    }
  }
  return {
    holdForModeration: holdReasons.length > 0,
    holdReasons,
  };
}

export function isDuplicateReviewText(
  candidate: string,
  existingComments: string[]
): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const target = norm(candidate);
  if (!target || target.length < 12) return false;
  const targetWords = new Set(target.split(' ').filter((w) => w.length > 2));
  for (const existing of existingComments) {
    const other = norm(existing);
    if (!other) continue;
    if (other === target) return true;
    if (targetWords.size >= 6) {
      const otherWords = new Set(other.split(' ').filter((w) => w.length > 2));
      let overlap = 0;
      targetWords.forEach((w) => {
        if (otherWords.has(w)) overlap += 1;
      });
      const ratio = overlap / Math.max(targetWords.size, otherWords.size, 1);
      if (ratio >= 0.86) return true;
    }
  }
  return false;
}

export function validateReviewSubmission(params: {
  authorName: string;
  title?: string;
  comment: string;
  city?: string;
  requireCooldownCheck?: boolean;
}): { ok: true } | { ok: false; error: string } {
  const cleanName = params.authorName.trim();
  const cleanComment = params.comment.trim();
  const cleanTitle = (params.title || '').trim();
  const cleanCity = (params.city || '').trim();

  if (
    cleanName.length < BLUEPRINT_LIMITS.authorName.min ||
    cleanName.length > BLUEPRINT_LIMITS.authorName.max ||
    !/^[A-Za-z]+(?:[ .][A-Za-z]+)*$/.test(cleanName)
  ) {
    return {
      ok: false,
      error: 'Please enter a valid name using letters only (2 to 60 characters).',
    };
  }

  if (cleanTitle.length > BLUEPRINT_LIMITS.reviewTitleMax) {
    return {
      ok: false,
      error: `Review headline must be under ${BLUEPRINT_LIMITS.reviewTitleMax} characters.`,
    };
  }

  if (cleanCity.length > BLUEPRINT_LIMITS.reviewCityMax) {
    return {
      ok: false,
      error: `City name must be under ${BLUEPRINT_LIMITS.reviewCityMax} characters.`,
    };
  }

  if (
    cleanComment.length < BLUEPRINT_LIMITS.comment.min ||
    cleanComment.length > BLUEPRINT_LIMITS.comment.max
  ) {
    return {
      ok: false,
      error: `Please write between ${BLUEPRINT_LIMITS.comment.min} and ${BLUEPRINT_LIMITS.comment.max} characters in your review.`,
    };
  }

  const combined = `${cleanTitle} ${cleanComment}`;
  if (/(https?:\/\/|www\.|bit\.ly|tinyurl\.com|wa\.me\/|<script|<iframe)/i.test(combined)) {
    return {
      ok: false,
      error: 'Links, scripts, or promotional URLs are not permitted in product reviews.',
    };
  }
  if (/(.)\1{7,}/.test(combined)) {
    return {
      ok: false,
      error: 'Please avoid long repeated character sequences in your review.',
    };
  }

  if (params.requireCooldownCheck && typeof window !== 'undefined') {
    try {
      const lastTs = Number(window.localStorage.getItem(LAST_UNVERIFIED_POST_KEY) || '0');
      if (lastTs && Date.now() - lastTs < 30_000) {
        return {
          ok: false,
          error: 'Please wait a few seconds before submitting another review.',
        };
      }
    } catch {
      // ignore
    }
  }

  return { ok: true };
}

export function recordReviewSubmitCooldown(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_UNVERIFIED_POST_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

/**
 * Fetches accurate aggregate metrics (total count, average rating, verified buyer count,
 * and 1-to-5 star counts) directly from Firestore server aggregations over APPROVED reviews,
 * scaling cleanly to 1,478+ genuine reviews without reading every document.
 */
export async function fetchReviewMetricsFromServer(
  productId?: string
): Promise<ReviewMetrics> {
  const col = collection(db, 'reviews');
  const buildConstraints = (
    mode: 'approved' | 'unhidden' | 'all',
    extra?: QueryConstraint[]
  ): QueryConstraint[] => {
    const base: QueryConstraint[] = [];
    if (productId && productId !== 'all') {
      base.push(where('productId', '==', productId));
    }
    if (mode === 'approved') {
      base.push(where('moderationStatus', '==', 'approved'));
      base.push(where('hidden', '==', false));
    } else if (mode === 'unhidden') {
      base.push(where('hidden', '==', false));
    }
    if (extra) base.push(...extra);
    return base;
  };

  const runMetricsQuery = async (
    mode: 'approved' | 'unhidden' | 'all'
  ): Promise<ReviewMetrics> => {
    const aggSnap = await getAggregateFromServer(query(col, ...buildConstraints(mode)), {
      totalCount: count(),
      avgRating: average('rating'),
    });

    const aggData = aggSnap.data();
    const totalCount = Number(aggData.totalCount || 0);
    const averageRating = totalCount > 0 ? Number(aggData.avgRating || 0) : 0;

    if (totalCount === 0) {
      return {
        totalCount: 0,
        averageRating: 0,
        verifiedCount: 0,
        distribution: [5, 4, 3, 2, 1].map((star) => ({ star, count: 0, pct: 0 })),
      };
    }

    const [verifiedSnap, ...starSnaps] = await Promise.all([
      getCountFromServer(
        query(col, ...buildConstraints(mode, [where('verifiedBuyer', '==', true)]))
      ),
      ...[5, 4, 3, 2, 1].map((star) =>
        getCountFromServer(
          query(col, ...buildConstraints(mode, [where('rating', '==', star)]))
        )
      ),
    ]);

    const verifiedCount = Number(verifiedSnap.data().count || 0);
    const distribution = [5, 4, 3, 2, 1].map((star, idx) => {
      const starCount = Number(starSnaps[idx]?.data().count || 0);
      return {
        star,
        count: starCount,
        pct: totalCount > 0 ? Math.round((starCount / totalCount) * 100) : 0,
      };
    });

    return {
      totalCount,
      averageRating,
      verifiedCount,
      distribution,
    };
  };

  try {
    const metrics = await runMetricsQuery('approved');
    if (metrics.totalCount > 0) return metrics;
    // Check legacy docs that may not have `moderationStatus` populated yet
    const fallbackConstraints: QueryConstraint[] = [];
    if (productId && productId !== 'all') {
      fallbackConstraints.push(where('productId', '==', productId));
    }
    const snap = await getDocs(query(col, ...fallbackConstraints, limit(500)));
    const docs = snap.docs
      .map((d) => d.data() as Omit<ReviewRecord, 'id'>)
      .filter((r) => isPubliclyVisibleReview(r));
    return computeMetricsFromLoadedReviews(docs);
  } catch {
    try {
      const fallbackConstraints: QueryConstraint[] = [];
      if (productId && productId !== 'all') {
        fallbackConstraints.push(where('productId', '==', productId));
      }
      const snap = await getDocs(query(col, ...fallbackConstraints, limit(500)));
      const docs = snap.docs
        .map((d) => d.data() as Omit<ReviewRecord, 'id'>)
        .filter((r) => isPubliclyVisibleReview(r));
      return computeMetricsFromLoadedReviews(docs);
    } catch {
      return {
        totalCount: 0,
        averageRating: 0,
        verifiedCount: 0,
        distribution: [5, 4, 3, 2, 1].map((star) => ({ star, count: 0, pct: 0 })),
      };
    }
  }
}

export function computeMetricsFromLoadedReviews(
  reviews: Array<Pick<ReviewRecord, 'rating' | 'verifiedBuyer' | 'hidden' | 'moderationStatus'>>
): ReviewMetrics {
  const pub = reviews.filter((r) => isPubliclyVisibleReview(r));
  const totalCount = pub.length;
  if (totalCount === 0) {
    return {
      totalCount: 0,
      averageRating: 0,
      verifiedCount: 0,
      distribution: [5, 4, 3, 2, 1].map((star) => ({ star, count: 0, pct: 0 })),
    };
  }
  const sum = pub.reduce((acc, r) => acc + Math.max(1, Math.min(5, Number(r.rating) || 0)), 0);
  const verifiedCount = pub.filter((r) => Boolean(r.verifiedBuyer)).length;
  const distribution = [5, 4, 3, 2, 1].map((star) => {
    const starCount = pub.filter((r) => Math.round(Number(r.rating) || 0) === star).length;
    return {
      star,
      count: starCount,
      pct: Math.round((starCount / totalCount) * 100),
    };
  });
  return {
    totalCount,
    averageRating: sum / totalCount,
    verifiedCount,
    distribution,
  };
}

/**
 * Fetches paginated approved reviews using cursor (`startAfter`) so scrolling / Load More
 * scales cleanly to 1,478+ genuine reviews.
 */
export async function fetchReviewPage(params: {
  productId?: string;
  ratingFilter?: number | null;
  verifiedOnly?: boolean;
  languageFilter?: ReviewLanguage | 'all';
  sortBy: ReviewSortOption;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
  includeHidden?: boolean;
}): Promise<ReviewPageResult> {
  const col = collection(db, 'reviews');
  const pageSize = params.pageSize ?? 10;

  const tryDirectQuery = async (): Promise<ReviewPageResult> => {
    const constraints: QueryConstraint[] = [];
    if (params.productId && params.productId !== 'all') {
      constraints.push(where('productId', '==', params.productId));
    }
    if (!params.includeHidden) {
      constraints.push(where('moderationStatus', '==', 'approved'));
      constraints.push(where('hidden', '==', false));
    }
    if (typeof params.ratingFilter === 'number') {
      constraints.push(where('rating', '==', params.ratingFilter));
    }
    if (params.verifiedOnly) {
      constraints.push(where('verifiedBuyer', '==', true));
    }
    if (params.languageFilter && params.languageFilter !== 'all') {
      constraints.push(where('reviewLanguage', '==', params.languageFilter));
    }

    switch (params.sortBy) {
      case 'highest':
        constraints.push(orderBy('rating', 'desc'), orderBy('createdAt', 'desc'));
        break;
      case 'lowest':
        constraints.push(orderBy('rating', 'asc'), orderBy('createdAt', 'desc'));
        break;
      case 'helpful':
        constraints.push(orderBy('helpfulCount', 'desc'), orderBy('createdAt', 'desc'));
        break;
      case 'recent':
      default:
        constraints.push(orderBy('createdAt', 'desc'));
        break;
    }

    if (params.cursor) {
      constraints.push(startAfter(params.cursor));
    }
    constraints.push(limit(pageSize + 1));

    const snap = await getDocs(query(col, ...constraints));
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ReviewRecord, 'id'>),
      })),
      lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
      hasMore,
    };
  };

  try {
    const direct = await tryDirectQuery();
    if (
      direct.items.length === 0 &&
      !params.cursor &&
      !params.includeHidden &&
      !params.ratingFilter &&
      !params.verifiedOnly &&
      (!params.languageFilter || params.languageFilter === 'all')
    ) {
      const checkConstraints: QueryConstraint[] = [];
      if (params.productId && params.productId !== 'all') {
        checkConstraints.push(where('productId', '==', params.productId));
      }
      const probe = await getDocs(query(col, ...checkConstraints, limit(1)));
      if (!probe.empty) {
        throw new Error('LEGACY_OR_INDEX_FALLBACK');
      }
    }
    return direct;
  } catch {
    let allRows: ReviewRecord[] = [];
    try {
      const fallbackConstraints: QueryConstraint[] = [];
      if (params.productId && params.productId !== 'all') {
        fallbackConstraints.push(where('productId', '==', params.productId));
      } else {
        fallbackConstraints.push(orderBy('createdAt', 'desc'));
      }
      fallbackConstraints.push(limit(500));
      const snap = await getDocs(query(col, ...fallbackConstraints));
      allRows = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ReviewRecord, 'id'>),
        }))
        .filter((r) => (params.includeHidden ? true : isPubliclyVisibleReview(r)));
    } catch {
      const safeConstraints: QueryConstraint[] = [];
      if (params.productId && params.productId !== 'all') {
        safeConstraints.push(where('productId', '==', params.productId));
      }
      safeConstraints.push(limit(500));
      const snap = await getDocs(query(col, ...safeConstraints));
      allRows = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ReviewRecord, 'id'>),
        }))
        .filter((r) => (params.includeHidden ? true : isPubliclyVisibleReview(r)));
    }

    const filtered = sortAndFilterReviewsInMemory(allRows, {
      productId: params.productId,
      ratingFilter: params.ratingFilter,
      verifiedOnly: params.verifiedOnly,
      languageFilter: params.languageFilter,
      sortBy: params.sortBy,
    });

    return {
      items: filtered,
      lastDoc: null,
      hasMore: false,
      usedFallbackSort: true,
    };
  }
}

export async function fetchAllReviewsForAdmin(maxCount = 2000): Promise<ReviewRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'reviews'), orderBy('createdAt', 'desc'), limit(maxCount))
    );
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ReviewRecord, 'id'>),
    }));
  } catch (err) {
    try {
      const snap = await getDocs(query(collection(db, 'reviews'), limit(maxCount)));
      return snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ReviewRecord, 'id'>),
        }))
        .sort(
          (a, b) =>
            safeReviewToMillis(b.createdAt, b.previewDateIso) -
            safeReviewToMillis(a.createdAt, a.previewDateIso)
        );
    } catch {
      handleFirestoreError(err, OperationType.LIST, 'reviews');
      return [];
    }
  }
}

export function computeAdminReviewAnalytics(reviews: ReviewRecord[]): AdminReviewAnalytics {
  const effectiveStatus = (r: ReviewRecord) => {
    if (r.moderationStatus) return r.moderationStatus;
    return r.hidden ? 'rejected' : 'approved';
  };

  let approvedCount = 0;
  let pendingCount = 0;
  let reportedCount = 0;
  let rejectedCount = 0;
  let verifiedCount = 0;
  let photoReviewCount = 0;
  let pendingPhotoCount = 0;

  const approvedRatings: number[] = [];
  const langMap = new Map<ReviewLanguage, number>();
  const productMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      total: number;
      approved: number;
      pending: number;
      reported: number;
      ratingSum: number;
      ratingCount: number;
      photoCount: number;
    }
  >();

  const monthMap = new Map<
    string,
    { key: string; label: string; count: number; approvedCount: number; sum: number; rCount: number }
  >();

  for (const r of reviews) {
    const st = effectiveStatus(r);
    if (st === 'approved' && !r.hidden) {
      approvedCount += 1;
      approvedRatings.push(Math.max(1, Math.min(5, Number(r.rating) || 0)));
    } else if (st === 'pending') {
      pendingCount += 1;
    } else if (st === 'reported') {
      reportedCount += 1;
    } else {
      rejectedCount += 1;
    }

    if (r.verifiedBuyer) verifiedCount += 1;
    const rawMediaCount =
      (Array.isArray(r.mediaUrls) ? r.mediaUrls.length : 0) + (r.photoUrl ? 1 : 0);
    if (rawMediaCount > 0) {
      photoReviewCount += 1;
      if (r.mediaModerationStatus === 'pending' || (!r.mediaModerationStatus && st === 'pending')) {
        pendingPhotoCount += 1;
      }
    }

    const lang = r.reviewLanguage || detectReviewLanguage(r.comment || '');
    langMap.set(lang, (langMap.get(lang) || 0) + 1);

    const pEntry = productMap.get(r.productId) || {
      productId: r.productId,
      productName: r.productName || r.productId,
      total: 0,
      approved: 0,
      pending: 0,
      reported: 0,
      ratingSum: 0,
      ratingCount: 0,
      photoCount: 0,
    };
    pEntry.total += 1;
    if (st === 'approved' && !r.hidden) {
      pEntry.approved += 1;
      pEntry.ratingSum += Math.max(1, Math.min(5, Number(r.rating) || 0));
      pEntry.ratingCount += 1;
    } else if (st === 'pending') pEntry.pending += 1;
    else if (st === 'reported') pEntry.reported += 1;
    if (rawMediaCount > 0) pEntry.photoCount += 1;
    productMap.set(r.productId, pEntry);

    const ms = safeReviewToMillis(r.createdAt, r.previewDateIso);
    if (ms > 0) {
      const d = new Date(ms);
      const mKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const mLabel = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      const b = monthMap.get(mKey) || {
        key: mKey,
        label: mLabel,
        count: 0,
        approvedCount: 0,
        sum: 0,
        rCount: 0,
      };
      b.count += 1;
      if (st === 'approved' && !r.hidden) {
        b.approvedCount += 1;
        b.sum += Math.max(1, Math.min(5, Number(r.rating) || 0));
        b.rCount += 1;
      }
      monthMap.set(mKey, b);
    }
  }

  const distribution: ReviewDistributionRow[] = [5, 4, 3, 2, 1].map((star) => {
    const c = approvedRatings.filter((val) => Math.round(val) === star).length;
    return {
      star,
      count: c,
      pct: approvedRatings.length > 0 ? Math.round((c / approvedRatings.length) * 100) : 0,
    };
  });

  const averageRating =
    approvedRatings.length > 0
      ? approvedRatings.reduce((a, b) => a + b, 0) / approvedRatings.length
      : 0;

  const languageBreakdown = (Object.keys(REVIEW_LANGUAGE_LABELS) as ReviewLanguage[]).map((l) => ({
    language: l,
    label: REVIEW_LANGUAGE_LABELS[l],
    count: langMap.get(l) || 0,
  }));

  const productBreakdown: ProductReviewStat[] = Array.from(productMap.values())
    .map((p) => ({
      productId: p.productId,
      productName: p.productName,
      total: p.total,
      approved: p.approved,
      pending: p.pending,
      reported: p.reported,
      avgRating: p.ratingCount > 0 ? p.ratingSum / p.ratingCount : 0,
      photoCount: p.photoCount,
    }))
    .sort((a, b) => b.total - a.total);

  const trendBuckets: ReviewTrendBucket[] = Array.from(monthMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-8)
    .map((b) => ({
      key: b.key,
      label: b.label,
      count: b.count,
      approvedCount: b.approvedCount,
      avgRating: b.rCount > 0 ? b.sum / b.rCount : 0,
    }));

  return {
    totalCount: reviews.length,
    approvedCount,
    pendingCount,
    reportedCount,
    rejectedCount,
    verifiedCount,
    photoReviewCount,
    pendingPhotoCount,
    averageRating,
    distribution,
    languageBreakdown,
    productBreakdown,
    trendBuckets,
  };
}

export function sortAndFilterReviewsInMemory(
  reviews: ReviewRecord[],
  opts: {
    productId?: string;
    ratingFilter?: number | null;
    verifiedOnly?: boolean;
    withPhotosOnly?: boolean;
    languageFilter?: ReviewLanguage | 'all';
    topicKeywords?: string[] | null;
    sortBy: ReviewSortOption;
  }
): ReviewRecord[] {
  let list = [...reviews];
  if (opts.productId && opts.productId !== 'all') {
    list = list.filter((r) => r.productId === opts.productId);
  }
  if (typeof opts.ratingFilter === 'number') {
    list = list.filter((r) => Math.round(Number(r.rating) || 0) === opts.ratingFilter);
  }
  if (opts.verifiedOnly) {
    list = list.filter((r) => Boolean(r.verifiedBuyer));
  }
  if (opts.withPhotosOnly) {
    list = list.filter((r) => getReviewMediaUrls(r).length > 0);
  }
  if (opts.languageFilter && opts.languageFilter !== 'all') {
    list = list.filter((r) => {
      const lang = r.reviewLanguage || detectReviewLanguage(r.comment || '');
      return lang === opts.languageFilter;
    });
  }
  if (opts.topicKeywords && opts.topicKeywords.length > 0) {
    const kws = opts.topicKeywords.map((k) => k.toLowerCase());
    list = list.filter((r) => {
      const hay = `${r.title || ''} ${r.comment || ''}`.toLowerCase();
      return kws.some((kw) => hay.includes(kw));
    });
  }

  switch (opts.sortBy) {
    case 'highest':
      list.sort(
        (a, b) =>
          (Number(b.rating) || 0) - (Number(a.rating) || 0) ||
          safeReviewToMillis(b.createdAt, b.previewDateIso) -
            safeReviewToMillis(a.createdAt, a.previewDateIso)
      );
      break;
    case 'lowest':
      list.sort(
        (a, b) =>
          (Number(a.rating) || 0) - (Number(b.rating) || 0) ||
          safeReviewToMillis(b.createdAt, b.previewDateIso) -
            safeReviewToMillis(a.createdAt, a.previewDateIso)
      );
      break;
    case 'helpful':
      list.sort(
        (a, b) =>
          (Number(b.helpfulCount) || 0) - (Number(a.helpfulCount) || 0) ||
          safeReviewToMillis(b.createdAt, b.previewDateIso) -
            safeReviewToMillis(a.createdAt, a.previewDateIso)
      );
      break;
    case 'recent':
    default:
      list.sort(
        (a, b) =>
          safeReviewToMillis(b.createdAt, b.previewDateIso) -
          safeReviewToMillis(a.createdAt, a.previewDateIso)
      );
      break;
  }

  return list;
}

const THEME_DEFINITIONS: Array<{
  id: string;
  label: string;
  keywords: string[];
}> = [
  {
    id: 'design',
    label: 'Design & Look',
    keywords: [
      'pretty',
      'beautiful',
      'elegant',
      'gorgeous',
      'stunning',
      'royal',
      'design',
      'designs',
      'look',
      'looks',
      'compliment',
      'compliments',
      'pyaar',
      'pyaare',
      'sundar',
      'khubsurat',
      'classy',
    ],
  },
  {
    id: 'finishing',
    label: 'Craftsmanship & Finishing',
    keywords: [
      'finish',
      'finishing',
      'craft',
      'craftsmanship',
      'detail',
      'detailing',
      'polish',
      'shine',
      'colour',
      'color',
      'kundan',
      'pearl',
      'meenakari',
      'antique',
      'karigari',
      'pasand',
    ],
  },
  {
    id: 'quality',
    label: 'Product Quality',
    keywords: [
      'quality',
      'sturdy',
      'durable',
      'authentic',
      'clasp',
      'hook',
      'achhe',
      'acche',
      'badhiya',
      'badiya',
      'kaafi',
      'mast',
      'superb',
      'solid',
    ],
  },
  {
    id: 'comfort',
    label: 'Lightweight Comfort',
    keywords: [
      'lightweight',
      'light',
      'comfortable',
      'comfort',
      'halke',
      'halka',
      'weight',
      'heavy',
      'bhari',
      'wear',
      'wore',
      'hours',
      'ear',
      'ears',
    ],
  },
  {
    id: 'packaging',
    label: 'Packaging & Delivery',
    keywords: [
      'packaging',
      'packed',
      'package',
      'box',
      'pouch',
      'delivery',
      'delivered',
      'arrived',
      'shipping',
      'received',
      'intact',
      'safe',
    ],
  },
  {
    id: 'value',
    label: 'Value for Money',
    keywords: [
      'worth',
      'affordable',
      'price',
      'value',
      'budget',
      'money',
      'paisa',
      'vasool',
      'expensive',
      'overpriced',
      'deal',
    ],
  },
];

const CRITICAL_CUES = [
  'broken',
  'damaged',
  'tarnish',
  'heavy',
  'bhari',
  'pain',
  'late',
  'delayed',
  'average',
  'theek',
  'disappoint',
  'loose',
  'expensive',
  'overpriced',
  'kharab',
  'bakwas',
  'chhota',
  'small',
];

export function analyzeReviewThemes(reviews: ReviewRecord[]): ReviewThemeSummary {
  const pub = reviews.filter((r) => isPubliclyVisibleReview(r));
  if (pub.length < MIN_REVIEWS_FOR_AI_SUMMARY) {
    return {
      ready: false,
      minRequired: MIN_REVIEWS_FOR_AI_SUMMARY,
      currentCount: pub.length,
      summaryText: '',
      topics: [],
    };
  }

  const topics: ReviewThemeTopic[] = [];
  for (const def of THEME_DEFINITIONS) {
    const matched = pub.filter((r) => {
      const hay = `${r.title || ''} ${r.comment || ''}`.toLowerCase();
      return def.keywords.some((kw) => hay.includes(kw));
    });
    if (matched.length === 0) continue;

    let positiveCount = 0;
    let negativeCount = 0;
    for (const r of matched) {
      const hay = `${r.title || ''} ${r.comment || ''}`.toLowerCase();
      const hasCriticalWord = CRITICAL_CUES.some((cue) => hay.includes(cue));
      const ratingVal = Math.round(Number(r.rating) || 0);
      if (ratingVal >= 4 && !hasCriticalWord) {
        positiveCount += 1;
      } else if (ratingVal <= 2 || (ratingVal === 3 && hasCriticalWord)) {
        negativeCount += 1;
      } else if (hasCriticalWord) {
        negativeCount += 1;
      } else {
        positiveCount += 1;
      }
    }

    const sentiment: ReviewThemeTopic['sentiment'] =
      negativeCount === 0
        ? 'positive'
        : positiveCount > negativeCount
          ? 'mixed'
          : 'critical';

    topics.push({
      id: def.id,
      label: def.label,
      keywords: def.keywords,
      matchCount: matched.length,
      positiveCount,
      negativeCount,
      sentiment,
    });
  }

  topics.sort((a, b) => b.matchCount - a.matchCount);

  const positiveTopics = topics.filter((t) => t.sentiment === 'positive').map((t) => t.label.toLowerCase());
  const mixedTopics = topics.filter((t) => t.sentiment !== 'positive').map((t) => t.label.toLowerCase());

  const parts: string[] = [];
  if (positiveTopics.length > 0) {
    parts.push(
      `Customers consistently highlight ${positiveTopics.slice(0, 3).join(', ')} across ${pub.length} authentic ${pub.length === 1 ? 'review' : 'reviews'}.`
    );
  } else {
    parts.push(
      `Based on ${pub.length} customer ${pub.length === 1 ? 'review' : 'reviews'}, shoppers shared feedback on aesthetics, wearability, and finishing.`
    );
  }
  if (mixedTopics.length > 0) {
    parts.push(`Some reviewers noted mixed expectations around ${mixedTopics.slice(0, 2).join(' and ')}.`);
  }

  return {
    ready: true,
    minRequired: MIN_REVIEWS_FOR_AI_SUMMARY,
    currentCount: pub.length,
    summaryText: parts.join(' '),
    topics,
  };
}

/**
 * Strictly development-only (`import.meta.env?.DEV`) library of 30 sample reviews
 * spanning Hinglish, Indian English, Conversational English, Detailed English feedback,
 * and Short informal notes across multiple products and ratings.
 * Never persisted to Firestore, never returned in production builds, and never marked Verified Buyer.
 */
export function getDevSampleReviews(
  products: Product[],
  targetProduct?: Product | null
): ReviewRecord[] {
  if (!import.meta.env?.DEV) return [];
  if (!targetProduct && products.length === 0) return [];

  const pickProduct = (idx: number) =>
    targetProduct || products[idx % products.length] || products[0];

  const entries: Array<{
    id: string;
    productIdx: number;
    authorName: string;
    city: string;
    rating: number;
    title: string;
    comment: string;
    reviewLanguage: ReviewLanguage;
    helpfulCount: number;
    previewDateIso: string;
    includeProductPhoto?: boolean;
  }> = [
    {
      id: 'dev_sample_01',
      productIdx: 0,
      authorName: 'Ananya Verma',
      city: 'Delhi',
      rating: 5,
      title: 'Pictures se bhi zyada beautiful!',
      comment:
        'Honestly earrings kaafi pretty hain, pictures se bhi zyada beautiful. Pehan ke look bilkul royal aaya wedding sangeet mein, aur kaan mein bilkul bhari nahi lage.',
      reviewLanguage: 'hinglish',
      helpfulCount: 34,
      previewDateIso: '2026-12-18T10:30:00.000Z',
      includeProductPhoto: true,
    },
    {
      id: 'dev_sample_02',
      productIdx: 1,
      authorName: 'Meera Nair',
      city: 'Mumbai',
      rating: 5,
      title: 'Classy packaging & solid quality',
      comment:
        'Quality is really good. Packaging bhi bahut classy thi — velvet pouch and rigid box felt heirloom-grade right out of the parcel.',
      reviewLanguage: 'hinglish',
      helpfulCount: 27,
      previewDateIso: '2026-12-14T14:15:00.000Z',
      includeProductPhoto: true,
    },
    {
      id: 'dev_sample_03',
      productIdx: 0,
      authorName: 'Rhea Kapoor',
      city: 'Chandigarh',
      rating: 5,
      title: 'Amazing finishing & antique polish',
      comment:
        'Mujhe personally iska finishing bahut pasand aaya. The meenakari work and tiny pearl drops sit neatly without catching on dupatta threads.',
      reviewLanguage: 'hinglish',
      helpfulCount: 19,
      previewDateIso: '2026-12-09T09:00:00.000Z',
    },
    {
      id: 'dev_sample_04',
      productIdx: 2,
      authorName: 'Shruti Deshmukh',
      city: 'Pune',
      rating: 5,
      title: 'So elegant with silk sarees',
      comment:
        'Worth buying! The jhumkas look so elegant. Styled these with my Kanjivaram saree for Diwali pooja and got compliments all evening.',
      reviewLanguage: 'conversational_english',
      helpfulCount: 15,
      previewDateIso: '2026-12-02T16:40:00.000Z',
      includeProductPhoto: true,
    },
    {
      id: 'dev_sample_05',
      productIdx: 3,
      authorName: 'Kavya Sharma',
      city: 'Jaipur',
      rating: 5,
      title: 'Arrived safely in beautiful unboxing wrap',
      comment:
        'Received my order today, everything was packed beautifully. Delivery arrived within 3 days and the polish matches real antique gold.',
      reviewLanguage: 'indian_english',
      helpfulCount: 11,
      previewDateIso: '2026-11-28T12:10:00.000Z',
    },
    {
      id: 'dev_sample_06',
      productIdx: 1,
      authorName: 'Pooja Malhotra',
      city: 'Gurugram',
      rating: 5,
      title: 'Total paisa vasool design',
      comment:
        'Itne affordable price mein such beautiful designs, loved it! Ordered another pair for my sister’s haldi ceremony right away.',
      reviewLanguage: 'hinglish',
      helpfulCount: 22,
      previewDateIso: '2026-11-21T08:25:00.000Z',
    },
    {
      id: 'dev_sample_07',
      productIdx: 4,
      authorName: 'Niharika Joshi',
      city: 'Bengaluru',
      rating: 4,
      title: 'Got so many compliments at family function',
      comment:
        'Wore these for a family function and got so many compliments. Lightweight for long functions; slightly delicate push-back so store carefully.',
      reviewLanguage: 'conversational_english',
      helpfulCount: 14,
      previewDateIso: '2026-11-16T18:05:00.000Z',
    },
    {
      id: 'dev_sample_08',
      productIdx: 2,
      authorName: 'Simran Kaur',
      city: 'Amritsar',
      rating: 5,
      title: 'Colour and finishing dono kaafi achhe hain',
      comment:
        'Colour and finishing dono kaafi achhe hain. Exactly matches the website studio shots without looking overly shiny or artificial.',
      reviewLanguage: 'hinglish',
      helpfulCount: 9,
      previewDateIso: '2026-11-11T11:45:00.000Z',
    },
    {
      id: 'dev_sample_09',
      productIdx: 0,
      authorName: 'Divya Iyer',
      city: 'Chennai',
      rating: 5,
      title: 'True heirloom balance without neck-pulling weight',
      comment:
        'I am very particular about jewellery weight because heavy chandbalis hurt within an hour. These balance beautifully along the lobe, the kundan stones have a calm heritage lustre rather than harsh mirror glare, and the velvet storage box is genuinely reusable for travel.',
      reviewLanguage: 'detailed_english',
      helpfulCount: 25,
      previewDateIso: '2026-11-05T13:20:00.000Z',
      includeProductPhoto: true,
    },
    {
      id: 'dev_sample_10',
      productIdx: 3,
      authorName: 'Ritika Agarwal',
      city: 'Kolkata',
      rating: 5,
      title: 'Loved it!',
      comment: 'Super cute jhumkas, delivered quick and zero tarnish.',
      reviewLanguage: 'short_informal',
      helpfulCount: 4,
      previewDateIso: '2026-10-29T17:10:00.000Z',
    },
    {
      id: 'dev_sample_11',
      productIdx: 1,
      authorName: 'Aishwarya Menon',
      city: 'Kochi',
      rating: 5,
      title: 'Festive showstopper for Onam and weddings',
      comment:
        'Paired these with my kasavu mundu-set and everyone asked where the earrings came from. Even after 6 hours of wearing through rituals, my earlobes felt comfortable and the pearl tassels swayed smoothly.',
      reviewLanguage: 'detailed_english',
      helpfulCount: 16,
      previewDateIso: '2026-10-24T09:40:00.000Z',
    },
    {
      id: 'dev_sample_12',
      productIdx: 4,
      authorName: 'Tanvi Kulkarni',
      city: 'Nagpur',
      rating: 4,
      title: 'Bahut pyaare jhumkas, delivery thodi slow thi',
      comment:
        'Earrings ka look ekdum classy aur traditional hai. Courier took 6 days to Nagpur due to rain, otherwise finishing aur ghungroo sound dono mast hain.',
      reviewLanguage: 'hinglish',
      helpfulCount: 7,
      previewDateIso: '2026-10-18T15:00:00.000Z',
    },
    {
      id: 'dev_sample_13',
      productIdx: 2,
      authorName: 'Sneha Chatterjee',
      city: 'Hyderabad',
      rating: 5,
      title: 'Looks like real 22k antique jewellery',
      comment:
        'My mother-in-law thought I bought solid gold heirloom jhumkas! The carving detail underneath the dome is crisp and clean.',
      reviewLanguage: 'indian_english',
      helpfulCount: 18,
      previewDateIso: '2026-10-12T10:00:00.000Z',
    },
    {
      id: 'dev_sample_14',
      productIdx: 0,
      authorName: 'Harpreet Gill',
      city: 'Ludhiana',
      rating: 5,
      title: 'Sangeet night favourite',
      comment: 'Bhot sundar! Danced all night at my cousin’s wedding and clasp stayed locked tight.',
      reviewLanguage: 'hinglish',
      helpfulCount: 8,
      previewDateIso: '2026-10-06T20:15:00.000Z',
    },
    {
      id: 'dev_sample_15',
      productIdx: 1,
      authorName: 'Pallavi Saxena',
      city: 'Lucknow',
      rating: 3,
      title: 'Beautiful motif, slightly heavy for thin earlobes',
      comment:
        'No doubt the craftsmanship is very nice and packaging felt luxurious, though on thin earlobes it feels noticeable after 4 hours. Ear support patches help a lot.',
      reviewLanguage: 'detailed_english',
      helpfulCount: 12,
      previewDateIso: '2026-09-29T11:30:00.000Z',
    },
    {
      id: 'dev_sample_16',
      productIdx: 3,
      authorName: 'Aditi Rao',
      city: 'Mysuru',
      rating: 5,
      title: 'Subtle antique gold finish',
      comment: 'Not too loud or brassy. Exactly the muted temple gold tone I wanted.',
      reviewLanguage: 'indian_english',
      helpfulCount: 6,
      previewDateIso: '2026-09-22T14:50:00.000Z',
    },
    {
      id: 'dev_sample_17',
      productIdx: 4,
      authorName: 'Nidhi Bansal',
      city: 'Noida',
      rating: 5,
      title: 'Gifted to my bhabhi',
      comment: 'Bought gift wrap and wrote a card — she was genuinely thrilled opening the ribbon box!',
      reviewLanguage: 'conversational_english',
      helpfulCount: 10,
      previewDateIso: '2026-09-17T08:15:00.000Z',
    },
    {
      id: 'dev_sample_18',
      productIdx: 2,
      authorName: 'Ishita Sengupta',
      city: 'Howrah',
      rating: 5,
      title: 'Neat karigari',
      comment: 'Clean detailing, zero sharp edges, super easy to style with kurtis.',
      reviewLanguage: 'short_informal',
      helpfulCount: 5,
      previewDateIso: '2026-09-11T16:25:00.000Z',
    },
    {
      id: 'dev_sample_19',
      productIdx: 0,
      authorName: 'Bhavna Chauhan',
      city: 'Udaipur',
      rating: 5,
      title: 'Royal Rajasthani vibe without breaking the bank',
      comment:
        'Being from Udaipur I rarely get impressed easily by kundan imitation work, lekin iska setting aur meenakari back finish bohot neat hai. Kept it in ziplock after wear and shine is still brand new.',
      reviewLanguage: 'hinglish',
      helpfulCount: 21,
      previewDateIso: '2026-09-05T13:05:00.000Z',
    },
    {
      id: 'dev_sample_20',
      productIdx: 1,
      authorName: 'Garima Tiwari',
      city: 'Indore',
      rating: 4,
      title: 'Very pretty pastel tones',
      comment: 'Meenakari enamel colour is soft and pretty. Works with both ivory and rose gold suits.',
      reviewLanguage: 'indian_english',
      helpfulCount: 6,
      previewDateIso: '2026-08-29T19:00:00.000Z',
    },
    {
      id: 'dev_sample_21',
      productIdx: 3,
      authorName: 'Zoya Siddiqui',
      city: 'Bhopal',
      rating: 5,
      title: 'Eid outfit complete!',
      comment: 'Looked gorgeous with my sharara! Got asked at least ten times where I bought them from.',
      reviewLanguage: 'conversational_english',
      helpfulCount: 13,
      previewDateIso: '2026-08-23T12:40:00.000Z',
    },
    {
      id: 'dev_sample_22',
      productIdx: 4,
      authorName: 'Prerna Hegde',
      city: 'Mangaluru',
      rating: 5,
      title: 'Sturdy post & comfortable rubber stoppers',
      comment:
        'Really appreciate that Bawa & Co. includes snug cushioned ear backs alongside the brass screw nuts, plus care instructions inside the box.',
      reviewLanguage: 'detailed_english',
      helpfulCount: 9,
      previewDateIso: '2026-08-17T09:50:00.000Z',
    },
    {
      id: 'dev_sample_23',
      productIdx: 2,
      authorName: 'Komal Luthra',
      city: 'Patiala',
      rating: 5,
      title: 'Bahut classy!',
      comment: 'Simple yet royal. Suit aur saree dono pe achhe lagte hain.',
      reviewLanguage: 'hinglish',
      helpfulCount: 7,
      previewDateIso: '2026-08-10T15:30:00.000Z',
    },
    {
      id: 'dev_sample_24',
      productIdx: 0,
      authorName: 'Vasudha Reddy',
      city: 'Vijayawada',
      rating: 4,
      title: 'Lovely pearls, one bead slightly tilted',
      comment:
        'The overall kundan brilliance and jhumka silhouette are gorgeous. One tiny pearl drop sat slightly angled on arrival, adjusted easily by hand. Otherwise lovely.',
      reviewLanguage: 'indian_english',
      helpfulCount: 4,
      previewDateIso: '2026-08-03T11:20:00.000Z',
    },
    {
      id: 'dev_sample_25',
      productIdx: 1,
      authorName: 'Radhika Bedi',
      city: 'Jalandhar',
      rating: 5,
      title: 'Third order from Bawa & Co.',
      comment: 'Always consistent quality and very thoughtful packing. Never disappoints.',
      reviewLanguage: 'indian_english',
      helpfulCount: 11,
      previewDateIso: '2026-07-28T17:45:00.000Z',
    },
    {
      id: 'dev_sample_26',
      productIdx: 3,
      authorName: 'Manasi Gokhale',
      city: 'Thane',
      rating: 5,
      title: 'Perfect weight!',
      comment: 'Halke aur comfortable. Pora din pehna bina ear pain ke.',
      reviewLanguage: 'short_informal',
      helpfulCount: 8,
      previewDateIso: '2026-07-21T10:15:00.000Z',
    },
    {
      id: 'dev_sample_27',
      productIdx: 4,
      authorName: 'Shalini Krishnan',
      city: 'Coimbatore',
      rating: 2,
      title: 'Larger drop length than I usually wear',
      comment:
        'Quality is solid and delivery was fast, but the drop length felt longer on my face than I personally prefer for office wear. Keeping for wedding gifting.',
      reviewLanguage: 'detailed_english',
      helpfulCount: 5,
      previewDateIso: '2026-07-15T14:05:00.000Z',
    },
    {
      id: 'dev_sample_28',
      productIdx: 2,
      authorName: 'Farah Khan',
      city: 'Surat',
      rating: 5,
      title: 'Photo se bhi accha shine hai',
      comment: 'Real mein glow aur bhi accha aata hai warm lighting mein! Paisa vasool.',
      reviewLanguage: 'hinglish',
      helpfulCount: 12,
      previewDateIso: '2026-07-09T18:30:00.000Z',
    },
    {
      id: 'dev_sample_29',
      productIdx: 0,
      authorName: 'Nandini Patwardhan',
      city: 'Nashik',
      rating: 5,
      title: 'Great gifting experience',
      comment: 'Ordered for my best friend’s engagement and the unboxing experience felt genuinely bespoke.',
      reviewLanguage: 'conversational_english',
      helpfulCount: 6,
      previewDateIso: '2026-07-02T09:10:00.000Z',
    },
    {
      id: 'dev_sample_30',
      productIdx: 1,
      authorName: 'Sanya Grover',
      city: 'Faridabad',
      rating: 5,
      title: '10/10!',
      comment: 'Gorgeous jhumkas!',
      reviewLanguage: 'short_informal',
      helpfulCount: 3,
      previewDateIso: '2026-06-25T16:00:00.000Z',
    },
  ];

  return entries.map((e) => {
    const prod = pickProduct(e.productIdx);
    const samplePhoto =
      e.includeProductPhoto && prod.image ? [prod.image] : undefined;
    return {
      id: e.id,
      customerId: 'dev_sample_preview',
      authorUid: 'dev_sample_preview',
      authorName: e.authorName,
      city: e.city,
      productId: prod.id,
      productName: prod.name,
      rating: e.rating,
      title: e.title,
      comment: e.comment,
      reviewLanguage: e.reviewLanguage,
      photoUrl: samplePhoto?.[0],
      mediaUrls: samplePhoto,
      mediaModerationStatus: samplePhoto ? 'approved' : 'none',
      moderationStatus: 'approved',
      helpfulCount: e.helpfulCount,
      reportedCount: 0,
      verifiedBuyer: false, // Sample preview content never receives Verified Buyer status
      hidden: false,
      createdAt: null,
      isSamplePreview: true,
      previewDateIso: e.previewDateIso,
    };
  });
}

/**
 * Curated library of 12 AI-generated illustrative sample reviews shown to visitors
 * ONLY when no real approved reviews exist yet in Firestore (or when previewing samples).
 * Always strictly separated from live database metrics, never persisted to Firestore,
 * never marked Verified Buyer, and always labeled as AI-generated sample content.
 */
export function getPublicSampleShowcaseReviews(products: Product[]): ReviewRecord[] {
  if (products.length === 0) return [];
  const pickProduct = (idx: number) => products[idx % products.length] || products[0];

  const entries: Array<{
    id: string;
    productIdx: number;
    authorName: string;
    city: string;
    rating: number;
    title: string;
    comment: string;
    reviewLanguage: ReviewLanguage;
    helpfulCount: number;
    previewDateIso: string;
    includeProductPhoto?: boolean;
  }> = [
    {
      id: 'ai_sample_01',
      productIdx: 0,
      authorName: 'Ananya Verma',
      city: 'Delhi',
      rating: 5,
      title: 'Pictures se bhi zyada beautiful!',
      comment:
        'Honestly earrings kaafi pretty hain, pictures se bhi zyada beautiful. Pehan ke look bilkul royal aaya wedding sangeet mein, aur kaan mein bilkul bhari nahi lage.',
      reviewLanguage: 'hinglish',
      helpfulCount: 14,
      previewDateIso: '2026-12-18T10:30:00.000Z',
      includeProductPhoto: true,
    },
    {
      id: 'ai_sample_02',
      productIdx: 1,
      authorName: 'Meera Nair',
      city: 'Mumbai',
      rating: 5,
      title: 'Classy packaging & heirloom finish',
      comment:
        'Quality is really good. Packaging bhi bahut classy thi — velvet pouch and rigid box felt thoughtful right out of the parcel.',
      reviewLanguage: 'hinglish',
      helpfulCount: 11,
      previewDateIso: '2026-12-14T14:15:00.000Z',
      includeProductPhoto: true,
    },
    {
      id: 'ai_sample_03',
      productIdx: 2,
      authorName: 'Shruti Deshmukh',
      city: 'Pune',
      rating: 5,
      title: 'So elegant with silk sarees',
      comment:
        'Worth buying! The jhumkas look so elegant with a Kanjeevaram saree. Received my order on time and everything was packed with care.',
      reviewLanguage: 'conversational_english',
      helpfulCount: 9,
      previewDateIso: '2026-12-11T11:20:00.000Z',
    },
    {
      id: 'ai_sample_04',
      productIdx: 0,
      authorName: 'Rhea Kapoor',
      city: 'Chandigarh',
      rating: 5,
      title: 'Clean finishing & smooth pearl drops',
      comment:
        'Mujhe personally iska finishing bahut pasand aaya. Colour and polish dono kaafi achhe hain, and tiny pearl drops sit neatly without catching on dupattas.',
      reviewLanguage: 'hinglish',
      helpfulCount: 8,
      previewDateIso: '2026-12-07T09:00:00.000Z',
    },
    {
      id: 'ai_sample_05',
      productIdx: 3,
      authorName: 'Kavya Sharma',
      city: 'Jaipur',
      rating: 5,
      title: 'Balanced weight for long celebrations',
      comment:
        'I am particular about earring weight because heavy domes hurt within an hour. These balance comfortably along the lobe, the stone tone feels soft and heritage-inspired rather than overly flashy, and the suede pouch makes travel storage effortless.',
      reviewLanguage: 'detailed_english',
      helpfulCount: 12,
      previewDateIso: '2026-12-02T16:45:00.000Z',
    },
    {
      id: 'ai_sample_06',
      productIdx: 4,
      authorName: 'Nandini Gill',
      city: 'Ludhiana',
      rating: 4,
      title: 'Beautiful pair, slightly larger than expected',
      comment:
        'Craftsmanship and antique tone are lovely. The dome is slightly broader than I pictured from the close-up, which actually works brilliantly for festive suits and lehengas.',
      reviewLanguage: 'indian_english',
      helpfulCount: 6,
      previewDateIso: '2026-11-26T12:10:00.000Z',
    },
    {
      id: 'ai_sample_07',
      productIdx: 1,
      authorName: 'Ishita Banerjee',
      city: 'Kolkata',
      rating: 5,
      title: 'Got so many compliments!',
      comment:
        'Wore these for a family function and got so many compliments. Subtle metallic sheen photographs beautifully in warm evening light.',
      reviewLanguage: 'conversational_english',
      helpfulCount: 10,
      previewDateIso: '2026-11-20T18:05:00.000Z',
    },
    {
      id: 'ai_sample_08',
      productIdx: 5,
      authorName: 'Simran Kaur',
      city: 'Amritsar',
      rating: 5,
      title: 'Itne affordable price mein such pretty design',
      comment:
        'Itne affordable price mein such beautiful designs, loved it! Suits aur salwar dono ke saath ekdum classy lagenge.',
      reviewLanguage: 'hinglish',
      helpfulCount: 7,
      previewDateIso: '2026-11-15T10:00:00.000Z',
    },
    {
      id: 'ai_sample_09',
      productIdx: 2,
      authorName: 'Priya Menon',
      city: 'Bengaluru',
      rating: 4,
      title: 'Neatly packed & reliable delivery',
      comment:
        'Arrived well cushioned with zero bent posts. The finish looks refined and matches pastel kurtas cleanly.',
      reviewLanguage: 'indian_english',
      helpfulCount: 4,
      previewDateIso: '2026-11-08T15:30:00.000Z',
    },
    {
      id: 'ai_sample_10',
      productIdx: 3,
      authorName: 'Tanvi Joshi',
      city: 'Ahmedabad',
      rating: 5,
      title: 'Loved it!',
      comment: 'Ekdum sundar finishing — ordered another pair for my sister’s wedding.',
      reviewLanguage: 'short_informal',
      helpfulCount: 5,
      previewDateIso: '2026-11-02T09:40:00.000Z',
    },
    {
      id: 'ai_sample_11',
      productIdx: 4,
      authorName: 'Aarohi Kulkarni',
      city: 'Surat',
      rating: 5,
      title: 'Thoughtful gifting presentation',
      comment:
        'Purchased as a birthday gift and the unboxing presentation genuinely felt bespoke. Secure clasp tension and clean detailing along the bell rim.',
      reviewLanguage: 'indian_english',
      helpfulCount: 6,
      previewDateIso: '2026-10-25T13:25:00.000Z',
    },
    {
      id: 'ai_sample_12',
      productIdx: 0,
      authorName: 'Niharika Rao',
      city: 'Hyderabad',
      rating: 5,
      title: 'Timeless ethnic silhouette',
      comment:
        'Feels traditional yet easy to style with modern ethnic silhouettes. Careful workmanship and comfortable backs for a full evening.',
      reviewLanguage: 'indian_english',
      helpfulCount: 8,
      previewDateIso: '2026-10-18T17:15:00.000Z',
    },
  ];

  return entries.map((e) => {
    const prod = pickProduct(e.productIdx);
    const samplePhoto =
      e.includeProductPhoto && prod.image ? [prod.image] : undefined;
    return {
      id: e.id,
      customerId: 'ai_sample_showcase',
      authorUid: 'ai_sample_showcase',
      authorName: e.authorName,
      city: e.city,
      productId: prod.id,
      productName: prod.name,
      rating: e.rating,
      title: e.title,
      comment: e.comment,
      reviewLanguage: e.reviewLanguage,
      photoUrl: samplePhoto?.[0],
      mediaUrls: samplePhoto,
      mediaModerationStatus: samplePhoto ? 'approved' : 'none',
      moderationStatus: 'approved',
      helpfulCount: e.helpfulCount,
      reportedCount: 0,
      verifiedBuyer: false,
      hidden: false,
      createdAt: null,
      isSamplePreview: true,
      previewDateIso: e.previewDateIso,
    };
  });
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getDoc,
  QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Flag,
  Gift,
  ImagePlus,
  Loader2,
  Sparkles,
  Star,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { computeOrderLookupKey, readLocalGuestOrders } from '../lib/crypto';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { claimReviewGratitudeReward } from '../lib/reviewCollection';
import {
  analyzeReviewThemes,
  assessReviewContent,
  computeMetricsFromLoadedReviews,
  detectReviewLanguage,
  fetchReviewMetricsFromServer,
  fetchReviewPage,
  formatReviewCountIndian,
  formatReviewDisplayDate,
  getDevSampleReviews,
  getHelpfulVotedIds,
  getPublicSampleShowcaseReviews,
  getReportedReviewIds,
  getReviewMediaUrls,
  incrementReviewHelpfulVote,
  isDuplicateReviewText,
  isPubliclyVisibleReview,
  markHelpfulVotedLocally,
  MIN_REVIEWS_FOR_AI_SUMMARY,
  recordReviewSubmitCooldown,
  REVIEW_LANGUAGE_LABELS,
  ReviewMetrics,
  ReviewSortOption,
  sortAndFilterReviewsInMemory,
  submitReviewReport,
  TARGET_BENCHMARK_RATING,
  validateReviewSubmission,
} from '../lib/reviews';
import {
  BLUEPRINT_LIMITS,
  OrderLookupRecord,
  Product,
  ReviewLanguage,
  ReviewModerationStatus,
  ReviewRecord,
} from '../types';

export interface FrontPageReviewsSummary {
  totalCount: number;
  averageRating: number;
  verifiedCount: number;
  highlights: ReviewRecord[];
  loading: boolean;
  isSampleShowcase?: boolean;
}

interface ReviewsSectionProps {
  user: User | null;
  products: Product[];
  onSignIn: () => void;
  onSummaryChange?: (summary: FrontPageReviewsSummary) => void;
}

const PAGE_SIZE = 8;

function stripIndiaDigits(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 10);
}

interface VerifiedOrderMatch {
  orderId: string;
  orderNumber: string;
  orderLookupKey: string;
  productIds: string[];
  customerName: string;
}

export function ReviewsSection({
  user,
  products,
  onSignIn,
  onSummaryChange,
}: ReviewsSectionProps) {
  const isAdmin =
    Boolean(user) &&
    user?.email === ADMIN_EMAIL &&
    Boolean(user?.emailVerified);

  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [serverMetrics, setServerMetrics] = useState<ReviewMetrics>({
    totalCount: 0,
    averageRating: 0,
    verifiedCount: 0,
    distribution: [5, 4, 3, 2, 1].map((star) => ({ star, count: 0, pct: 0 })),
  });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [cursorDoc, setCursorDoc] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [usedFallbackPagination, setUsedFallbackPagination] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Filtering & sorting state
  const [filterProduct, setFilterProduct] = useState('all');
  const [ratingFilter, setRatingFilter] = useState<number | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [withPhotosOnly, setWithPhotosOnly] = useState(false);
  const [languageFilter, setLanguageFilter] = useState<ReviewLanguage | 'all'>('all');
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<ReviewSortOption>('recent');

  // Persisted helpful votes & reports per browser
  const [votedIds, setVotedIds] = useState<Set<string>>(() => getHelpfulVotedIds());
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => getReportedReviewIds());
  const [reportingReviewId, setReportingReviewId] = useState<string | null>(null);
  const [devPreviewVotes, setDevPreviewVotes] = useState<Record<string, number>>({});

  // Development-only sample preview mode (strictly gated behind import.meta.env.DEV)
  const [devSampleMode, setDevSampleMode] = useState(false);

  // Submission form state
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [authorName, setAuthorName] = useState('');
  const [city, setCity] = useState('');
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [rewardClaimed, setRewardClaimed] = useState<{
    code: string;
    discountPercent: number;
    expiresAtIso: string;
  } | null>(null);
  const [rewardCopied, setRewardCopied] = useState(false);

  // Verified Buyer lookup state
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyOrderNum, setVerifyOrderNum] = useState('');
  const [verifyPhone, setVerifyPhone] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [verifiedMatch, setVerifiedMatch] = useState<VerifiedOrderMatch | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoCarouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!productId && products[0]?.id) {
      setProductId(products[0].id);
    }
  }, [products, productId]);

  useEffect(() => {
    if (user?.displayName && !authorName) {
      setAuthorName(
        user.displayName.replace(/[^a-zA-Z.\s]/g, '').replace(/\s{2,}/g, ' ').trim()
      );
    }
  }, [user, authorName]);

  useEffect(() => {
    const locals = readLocalGuestOrders();
    if (locals.length > 0 && !verifyOrderNum && !verifyPhone) {
      setVerifyOrderNum(locals[0].orderNumber);
      setVerifyPhone(locals[0].phone10);
    }
  }, [verifyOrderNum, verifyPhone]);

  const loadInitialMetricsAndReviews = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [metricsRes, pageRes] = await Promise.all([
        fetchReviewMetricsFromServer(filterProduct),
        fetchReviewPage({
          productId: filterProduct,
          ratingFilter,
          verifiedOnly,
          languageFilter,
          sortBy,
          pageSize: PAGE_SIZE,
          includeHidden: isAdmin,
        }),
      ]);
      setServerMetrics(metricsRes);
      setReviews(pageRes.items);
      setCursorDoc(pageRes.lastDoc);
      setHasMore(pageRes.hasMore);
      setUsedFallbackPagination(Boolean(pageRes.usedFallbackSort));
    } catch (err) {
      setLoadError('Unable to load customer reviews right now.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [filterProduct, ratingFilter, verifiedOnly, languageFilter, sortBy, isAdmin]);

  useEffect(() => {
    void loadInitialMetricsAndReviews();
  }, [loadInitialMetricsAndReviews]);

  const handleLoadMore = async () => {
    if (!hasMore || loadingMore || !cursorDoc) return;
    setLoadingMore(true);
    try {
      const next = await fetchReviewPage({
        productId: filterProduct,
        ratingFilter,
        verifiedOnly,
        languageFilter,
        sortBy,
        pageSize: PAGE_SIZE,
        cursor: cursorDoc,
        includeHidden: isAdmin,
      });
      setReviews((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        const merged = [...prev];
        for (const item of next.items) {
          if (!seen.has(item.id)) merged.push(item);
        }
        return merged;
      });
      setCursorDoc(next.lastDoc);
      setHasMore(next.hasMore);
    } catch (err) {
      console.error('Failed to load more reviews:', err);
    } finally {
      setLoadingMore(false);
    }
  };

  // Strict Dev-Only Sample Preview Mode (empty & unreachable in production builds)
  const devSampleList = useMemo(() => {
    if (!import.meta.env?.DEV || !devSampleMode) return [];
    return getDevSampleReviews(products);
  }, [devSampleMode, products]);

  // Public AI-Generated Sample Showcase (shown ONLY when no real approved reviews exist in Firestore yet)
  const publicSampleList = useMemo(() => {
    return getPublicSampleShowcaseReviews(products);
  }, [products]);

  const isShowingDevPreview = Boolean(import.meta.env?.DEV && devSampleMode);
  const hasRealApprovedReviews = useMemo(() => {
    if (serverMetrics.totalCount > 0) return true;
    return reviews.some((r) => isPubliclyVisibleReview(r));
  }, [serverMetrics.totalCount, reviews]);

  const isShowingPublicSamples =
    !isShowingDevPreview && !loading && !hasRealApprovedReviews && publicSampleList.length > 0;
  const isShowingAnySamples = isShowingDevPreview || isShowingPublicSamples;

  const activeSourceReviews = useMemo(() => {
    if (isShowingDevPreview) {
      return filterProduct === 'all'
        ? devSampleList
        : devSampleList.filter((r) => r.productId === filterProduct);
    }
    if (isShowingPublicSamples) {
      return filterProduct === 'all'
        ? publicSampleList
        : publicSampleList.filter((r) => r.productId === filterProduct);
    }
    return isAdmin ? reviews : reviews.filter((r) => isPubliclyVisibleReview(r));
  }, [
    isShowingDevPreview,
    isShowingPublicSamples,
    devSampleList,
    publicSampleList,
    filterProduct,
    isAdmin,
    reviews,
  ]);

  const effectiveMetrics: ReviewMetrics = useMemo(() => {
    if (isShowingAnySamples) {
      return computeMetricsFromLoadedReviews(activeSourceReviews);
    }
    return serverMetrics;
  }, [isShowingAnySamples, activeSourceReviews, serverMetrics]);

  // Share live overview (clearly flags when illustrative AI samples are shown so real nav rating stays honest)
  useEffect(() => {
    if (!onSummaryChange || filterProduct !== 'all' || isShowingDevPreview) return;
    if (isShowingPublicSamples) {
      onSummaryChange({
        totalCount: 0,
        averageRating: 0,
        verifiedCount: 0,
        highlights: publicSampleList.slice(0, 3),
        loading: false,
        isSampleShowcase: true,
      });
      return;
    }
    const publicHighlights = reviews
      .filter((r) => isPubliclyVisibleReview(r))
      .slice(0, 3);
    onSummaryChange({
      totalCount: serverMetrics.totalCount,
      averageRating: serverMetrics.averageRating,
      verifiedCount: serverMetrics.verifiedCount,
      highlights: publicHighlights,
      loading,
      isSampleShowcase: false,
    });
  }, [
    onSummaryChange,
    filterProduct,
    isShowingDevPreview,
    isShowingPublicSamples,
    publicSampleList,
    reviews,
    serverMetrics.totalCount,
    serverMetrics.averageRating,
    serverMetrics.verifiedCount,
    loading,
  ]);

  const themeSummary = useMemo(() => {
    return analyzeReviewThemes(activeSourceReviews);
  }, [activeSourceReviews]);

  const selectedTopicKeywords = useMemo(() => {
    if (!selectedTopicId) return null;
    const found = themeSummary.topics.find((t) => t.id === selectedTopicId);
    return found ? found.keywords : null;
  }, [selectedTopicId, themeSummary.topics]);

  const displayedReviews = useMemo(() => {
    return sortAndFilterReviewsInMemory(activeSourceReviews, {
      productId: filterProduct,
      ratingFilter,
      verifiedOnly,
      withPhotosOnly,
      languageFilter,
      topicKeywords: selectedTopicKeywords,
      sortBy,
    });
  }, [
    activeSourceReviews,
    filterProduct,
    ratingFilter,
    verifiedOnly,
    withPhotosOnly,
    languageFilter,
    selectedTopicKeywords,
    sortBy,
  ]);

  const customerPhotoItems = useMemo(() => {
    const out: Array<{ key: string; url: string; review: ReviewRecord }> = [];
    for (const r of activeSourceReviews) {
      const urls = getReviewMediaUrls(r);
      urls.forEach((url, idx) => {
        out.push({ key: `${r.id}_${idx}`, url, review: r });
      });
    }
    return out;
  }, [activeSourceReviews]);

  const handleHelpfulClick = async (review: ReviewRecord) => {
    if (votedIds.has(review.id)) return;
    if (review.isSamplePreview) {
      markHelpfulVotedLocally(review.id);
      setVotedIds(getHelpfulVotedIds());
      setDevPreviewVotes((prev) => ({
        ...prev,
        [review.id]: (prev[review.id] || 0) + 1,
      }));
      return;
    }

    // Optimistic increment
    markHelpfulVotedLocally(review.id);
    setVotedIds(getHelpfulVotedIds());
    setReviews((prev) =>
      prev.map((r) =>
        r.id === review.id ? { ...r, helpfulCount: (Number(r.helpfulCount) || 0) + 1 } : r
      )
    );
    await incrementReviewHelpfulVote(review.id);
  };

  const handleReportReview = async (review: ReviewRecord, reason: string) => {
    if (review.isSamplePreview || reportedIds.has(review.id)) return;
    setReportingReviewId(null);
    await submitReviewReport(review.id, reason);
    setReportedIds(getReportedReviewIds());
    setReviews((prev) =>
      prev.map((r) =>
        r.id === review.id
          ? {
              ...r,
              reportedCount: (Number(r.reportedCount) || 0) + 1,
              lastReportReason: reason,
              moderationStatus: 'reported',
            }
          : r
      )
    );
  };

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setFormError('');
    const remainingSlots = 4 - mediaUrls.length;
    if (remainingSlots <= 0) {
      setFormError('Maximum 4 photos can be attached to a single review.');
      return;
    }
    const queue = Array.from(files).slice(0, remainingSlots);
    for (const file of queue) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setFormError('Please upload JPG, PNG, or WebP photos only.');
        return;
      }
      if (file.size > 3 * 1024 * 1024) {
        setFormError('Each photo must be under 3 MB.');
        return;
      }
    }

    setUploadingPhoto(true);
    try {
      const uploaded: string[] = [];
      for (const file of queue) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read image file'));
          reader.readAsDataURL(file);
        });
        const res = await fetch('/api/uploads/image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl }),
        });
        const json = (await res.json()) as { url?: string; error?: string };
        if (!res.ok || !json.url) {
          setFormError(json.error || 'Could not upload one of the selected photos.');
          continue;
        }
        uploaded.push(json.url);
      }
      if (uploaded.length > 0) {
        setMediaUrls((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 4));
      }
    } catch {
      setFormError('Could not upload photo right now.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleVerifyPurchase = async () => {
    setVerifyError('');
    setVerifiedMatch(null);
    const cleanOrder = verifyOrderNum.trim().toUpperCase();
    const phone10 = stripIndiaDigits(verifyPhone);

    if (!BLUEPRINT_LIMITS.orderNumberRegex.test(cleanOrder)) {
      setVerifyError('Order ID must follow the format BC-123456.');
      return;
    }
    if (phone10.length !== 10) {
      setVerifyError('Enter the 10-digit mobile number used on your order.');
      return;
    }

    setVerifying(true);
    try {
      const lookupKey = await computeOrderLookupKey(cleanOrder, phone10);
      const snap = await getDoc(doc(db, 'orderLookups', lookupKey));
      if (!snap.exists()) {
        setVerifyError('No matching order found for this Order ID and mobile number.');
        return;
      }
      const data = snap.data() as OrderLookupRecord;

      if (data.status === 'cancelled') {
        setVerifyError('Cancelled orders are not eligible for a Verified Buyer review.');
        return;
      }
      if (data.returnStatus === 'refunded') {
        setVerifyError('Refunded orders are not eligible for a Verified Buyer review.');
        return;
      }
      if (data.status !== 'delivered') {
        setVerifyError(
          `Your order is currently "${data.status.replace(/_/g, ' ')}". Verified Buyer reviews unlock automatically once your parcel is delivered.`
        );
        return;
      }
      const productIds = Array.from(new Set(data.items.map((i) => i.productId)));
      if (productIds.length === 0) {
        setVerifyError('No eligible products were found on this order.');
        return;
      }

      setVerifiedMatch({
        orderId: data.orderId,
        orderNumber: data.orderNumber,
        orderLookupKey: lookupKey,
        productIds,
        customerName: data.customerName,
      });

      if (!productIds.includes(productId)) {
        setProductId(productIds[0]);
      }
      if (!authorName.trim() && data.customerName) {
        const cleanCustomer = data.customerName
          .replace(/[^a-zA-Z.\s]/g, '')
          .replace(/\s{2,}/g, ' ')
          .trim();
        if (cleanCustomer.length >= 2) setAuthorName(cleanCustomer);
      }
      if (!city.trim() && data.city) {
        setCity(data.city.trim().slice(0, BLUEPRINT_LIMITS.reviewCityMax));
      }
    } catch {
      setVerifyError('Could not verify your order right now.');
    } finally {
      setVerifying(false);
    }
  };

  const selectedProductIsVerified = Boolean(
    verifiedMatch && verifiedMatch.productIds.includes(productId)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    if (!selectedProductIsVerified && !user) {
      onSignIn();
      return;
    }

    const selectedProduct = products.find((p) => p.id === productId) ?? products[0];
    if (!selectedProduct) {
      setFormError('Please select a jhumka pair.');
      return;
    }

    const validation = validateReviewSubmission({
      authorName,
      title,
      comment,
      city,
      requireCooldownCheck: !selectedProductIsVerified,
    });
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    const cleanName = authorName.trim();
    const cleanComment = comment.trim();
    const cleanTitle = title.trim();
    const cleanCity = city.trim();

    if (
      isDuplicateReviewText(
        cleanComment,
        reviews.map((r) => r.comment)
      )
    ) {
      setFormError('A very similar review was already submitted recently.');
      return;
    }

    const holdCheck = assessReviewContent({ title: cleanTitle, comment: cleanComment });
    const detectedLanguage = detectReviewLanguage(`${cleanTitle} ${cleanComment}`.trim());

    setSubmitting(true);
    setRewardClaimed(null);
    setRewardCopied(false);
    try {
      if (selectedProductIsVerified && verifiedMatch) {
        const reviewDocId = `${verifiedMatch.orderLookupKey}_${selectedProduct.id}`;

        const existingSnap = await getDoc(doc(db, 'reviews', reviewDocId));
        if (existingSnap.exists()) {
          setFormError(
            `You have already submitted a Verified Buyer review for ${selectedProduct.name} on order ${verifiedMatch.orderNumber}.`
          );
          return;
        }

        const modStatus: ReviewModerationStatus = holdCheck.holdForModeration
          ? 'pending'
          : 'approved';
        const mediaModStatus =
          mediaUrls.length > 0 ? (holdCheck.holdForModeration ? 'pending' : 'approved') : 'none';

        const payload: Record<string, unknown> = {
          customerId: user ? user.uid : `guest_${verifiedMatch.orderNumber}`,
          authorUid: user ? user.uid : 'guest',
          authorName: cleanName,
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          orderId: verifiedMatch.orderId,
          orderNumber: verifiedMatch.orderNumber,
          orderLookupKey: verifiedMatch.orderLookupKey,
          rating: Math.round(rating),
          comment: cleanComment,
          reviewLanguage: detectedLanguage,
          mediaModerationStatus: mediaModStatus,
          moderationStatus: modStatus,
          verifiedBuyer: true,
          helpfulCount: 0,
          reportedCount: 0,
          hidden: false,
          createdAt: serverTimestamp(),
        };
        if (cleanTitle) payload.title = cleanTitle;
        if (cleanCity) payload.city = cleanCity;
        if (mediaUrls.length > 0) {
          payload.mediaUrls = mediaUrls;
          payload.photoUrl = mediaUrls[0];
        }

        await setDoc(doc(db, 'reviews', reviewDocId), payload);

        const reward = await claimReviewGratitudeReward({
          orderNumber: verifiedMatch.orderNumber,
          orderLookupKey: verifiedMatch.orderLookupKey,
          customerUid: user ? user.uid : `guest_${verifiedMatch.orderNumber}`,
          customerName: cleanName,
          reviewId: reviewDocId,
        });
        if (reward) {
          setRewardClaimed(reward);
        }

        if (modStatus === 'approved') {
          const optimistic: ReviewRecord = {
            id: reviewDocId,
            customerId: user ? user.uid : `guest_${verifiedMatch.orderNumber}`,
            authorUid: user ? user.uid : 'guest',
            authorName: cleanName,
            productId: selectedProduct.id,
            productName: selectedProduct.name,
            orderId: verifiedMatch.orderId,
            orderNumber: verifiedMatch.orderNumber,
            orderLookupKey: verifiedMatch.orderLookupKey,
            rating: Math.round(rating),
            title: cleanTitle || undefined,
            comment: cleanComment,
            reviewLanguage: detectedLanguage,
            city: cleanCity || undefined,
            photoUrl: mediaUrls[0] || undefined,
            mediaUrls: mediaUrls.length > 0 ? mediaUrls : undefined,
            mediaModerationStatus: mediaModStatus,
            moderationStatus: modStatus,
            rewardCouponCode: reward?.code,
            verifiedBuyer: true,
            helpfulCount: 0,
            reportedCount: 0,
            hidden: false,
            createdAt: null,
          };
          setReviews((prev) => [optimistic, ...prev]);
          setFormSuccess('Thank you! Your Verified Buyer review has been published.');
        } else {
          setFormSuccess(
            'Thank you! Your Verified Buyer review is queued for quick moderation review before publishing.'
          );
        }

        setTitle('');
        setComment('');
        setMediaUrls([]);
        setRating(5);
        void fetchReviewMetricsFromServer(filterProduct).then(setServerMetrics);
      } else {
        const mediaModStatus = mediaUrls.length > 0 ? 'pending' : 'none';
        const payload: Record<string, unknown> = {
          customerId: user!.uid,
          authorUid: user!.uid,
          authorName: cleanName,
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          rating: Math.round(rating),
          comment: cleanComment,
          reviewLanguage: detectedLanguage,
          mediaModerationStatus: mediaModStatus,
          moderationStatus: 'pending',
          verifiedBuyer: false,
          helpfulCount: 0,
          reportedCount: 0,
          hidden: false,
          createdAt: serverTimestamp(),
        };
        if (cleanTitle) payload.title = cleanTitle;
        if (cleanCity) payload.city = cleanCity;
        if (mediaUrls.length > 0) {
          payload.mediaUrls = mediaUrls;
          payload.photoUrl = mediaUrls[0];
        }

        const ref = await addDoc(collection(db, 'reviews'), payload);
        recordReviewSubmitCooldown();

        if (isAdmin) {
          const optimistic: ReviewRecord = {
            id: ref.id,
            customerId: user!.uid,
            authorUid: user!.uid,
            authorName: cleanName,
            productId: selectedProduct.id,
            productName: selectedProduct.name,
            rating: Math.round(rating),
            title: cleanTitle || undefined,
            comment: cleanComment,
            reviewLanguage: detectedLanguage,
            city: cleanCity || undefined,
            photoUrl: mediaUrls[0] || undefined,
            mediaUrls: mediaUrls.length > 0 ? mediaUrls : undefined,
            mediaModerationStatus: mediaModStatus,
            moderationStatus: 'pending',
            verifiedBuyer: false,
            helpfulCount: 0,
            reportedCount: 0,
            hidden: false,
            createdAt: null,
          };
          setReviews((prev) => [optimistic, ...prev]);
        }

        setTitle('');
        setComment('');
        setMediaUrls([]);
        setRating(5);
        setFormSuccess(
          'Thank you! Your review has been received and will appear publicly after moderation approval.'
        );
      }
    } catch (err) {
      setFormError('Could not post your feedback right now.');
      handleFirestoreError(err, OperationType.CREATE, 'reviews');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleHidden = async (review: ReviewRecord) => {
    if (!isAdmin || review.isSamplePreview) return;
    try {
      const nextHidden = !review.hidden;
      await updateDoc(doc(db, 'reviews', review.id), {
        hidden: nextHidden,
        moderationStatus: nextHidden ? 'rejected' : 'approved',
        moderatedBy: user?.email || 'admin',
        moderatedAtIso: new Date().toISOString(),
      });
      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? { ...r, hidden: nextHidden, moderationStatus: nextHidden ? 'rejected' : 'approved' }
            : r
        )
      );
      void fetchReviewMetricsFromServer(filterProduct).then(setServerMetrics);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reviews/${review.id}`);
    }
  };

  const handleDelete = async (reviewId: string) => {
    try {
      await deleteDoc(doc(db, 'reviews', reviewId));
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
      void fetchReviewMetricsFromServer(filterProduct).then(setServerMetrics);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reviews/${reviewId}`);
    }
  };

  const hasActiveFilters =
    ratingFilter !== null ||
    verifiedOnly ||
    withPhotosOnly ||
    languageFilter !== 'all' ||
    selectedTopicId !== null ||
    filterProduct !== 'all';

  const clearAllFilters = () => {
    setFilterProduct('all');
    setRatingFilter(null);
    setVerifiedOnly(false);
    setWithPhotosOnly(false);
    setLanguageFilter('all');
    setSelectedTopicId(null);
  };

  return (
    <section
      id="reviews"
      className="scroll-mt-16 py-20 lg:py-28 px-6 lg:px-10 bg-[#F8F6F1] border-t border-[#DDD8CF]"
    >
      <div className="max-w-7xl mx-auto">
        {/* Top Editorial Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 mb-10 border-b border-[#DDD8CF]">
          <div className="max-w-2xl">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-2">
              Collector Chronicles
            </p>
            <h2 className="font-serif text-4xl sm:text-5xl text-[#141311] leading-[1.08] mb-3">
              Customer reviews &amp; stories
            </h2>
            <p className="text-sm sm:text-[15px] text-[#5A554E] leading-relaxed">
              Every rating, star breakdown, and Verified Buyer badge is calculated directly from delivered Bawa &amp; Co. orders across India.
            </p>
          </div>

          {import.meta.env?.DEV && (
            <div className="shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDevSampleMode((v) => !v);
                  setSelectedTopicId(null);
                }}
                className={`px-3.5 py-2 text-[11px] uppercase tracking-[0.08em] border transition-colors cursor-pointer ${
                  devSampleMode
                    ? 'bg-[#5C1D24] text-[#F8F6F1] border-[#5C1D24]'
                    : 'bg-[#FFFFFF] text-[#5A554E] border-[#DDD8CF] hover:border-[#8A6D3B] hover:text-[#141311]'
                }`}
              >
                {devSampleMode
                  ? 'Exit Sample Preview (Dev)'
                  : 'Preview 30 Samples (Dev Only)'}
              </button>
            </div>
          )}
        </div>

        {/* Sample Preview / AI-Generated Showcase Disclosure Notice */}
        {(isShowingDevPreview || isShowingPublicSamples) && (
          <div
            role="status"
            className="mb-8 p-4 bg-[#FDF8EC] border border-[#D4AF37] flex flex-wrap items-center justify-between gap-3 text-xs text-[#141311]"
          >
            <div>
              <span className="font-semibold uppercase tracking-[0.08em] text-[#8A6D3B]">
                {isShowingDevPreview
                  ? 'Development Preview Mode — Sample Content Only:'
                  : 'AI-Generated Sample Reviews — Illustrative Preview:'}
              </span>{' '}
              Displaying illustrative Indian English &amp; Hinglish sample reviews while genuine customer reviews are collected. These are not real customer orders or verified purchases and are never stored in the database.
            </div>
            {isShowingDevPreview && (
              <button
                type="button"
                onClick={() => setDevSampleMode(false)}
                className="underline text-[#5C1D24] font-medium cursor-pointer"
              >
                Return to Live Database Reviews
              </button>
            )}
          </div>
        )}

        {/* Two-Column Amazon-Inspired Editorial Overview Band */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mb-12">
          {/* LEFT: Customer Ratings & Clickable Distribution Bars */}
          <div className="lg:col-span-5 bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-serif text-xl text-[#141311] mb-2">
                  {isShowingAnySamples ? 'Sample Ratings Preview' : 'Customer Ratings'}
                </h3>
                {effectiveMetrics.totalCount > 0 ? (
                  <>
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-serif text-5xl text-[#141311] leading-none tabular-nums">
                        {effectiveMetrics.averageRating.toFixed(1)}
                      </span>
                      <span className="text-sm text-[#5A554E]">out of 5</span>
                    </div>
                    <div className="flex items-center gap-1 mt-2" aria-hidden="true">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`w-4 h-4 ${
                            n <= Math.round(effectiveMetrics.averageRating)
                              ? 'fill-[#D4AF37] text-[#D4AF37]'
                              : 'text-[#DDD8CF]'
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-xs text-[#5A554E] mt-2 tabular-nums">
                      {isShowingAnySamples
                        ? `${formatReviewCountIndian(effectiveMetrics.totalCount)} AI-generated sample reviews · not real ratings`
                        : `Based on ${formatReviewCountIndian(effectiveMetrics.totalCount)} ${
                            effectiveMetrics.totalCount === 1 ? 'review' : 'reviews'
                          }${
                            effectiveMetrics.verifiedCount > 0
                              ? ` · ${formatReviewCountIndian(effectiveMetrics.verifiedCount)} verified`
                              : ''
                          }`}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-[#5A554E] pt-1">
                    No customer ratings recorded yet for this selection.
                  </p>
                )}
              </div>

              {!isShowingAnySamples &&
                effectiveMetrics.totalCount > 0 &&
                effectiveMetrics.averageRating >= TARGET_BENCHMARK_RATING && (
                  <div className="border border-[#D4AF37]/60 bg-[#FAF6EE] px-2.5 py-1.5 text-right shrink-0">
                    <p className="text-[10px] uppercase tracking-[0.12em] text-[#8A6D3B] font-medium">
                      Collector Loved
                    </p>
                    <p className="text-xs font-semibold text-[#141311] tabular-nums">
                      {effectiveMetrics.averageRating.toFixed(1)} ★ Average
                    </p>
                  </div>
                )}
            </div>

            {/* 5 to 1 Star Clickable Horizontal Distribution Bars */}
            <div className="space-y-2 pt-3 border-t border-[#DDD8CF]">
              {effectiveMetrics.distribution.map((row) => {
                const isSelected = ratingFilter === row.star;
                return (
                  <button
                    key={row.star}
                    type="button"
                    onClick={() =>
                      setRatingFilter((curr) => (curr === row.star ? null : row.star))
                    }
                    className={`w-full flex items-center gap-3 text-xs transition-colors p-1.5 cursor-pointer ${
                      isSelected
                        ? 'bg-[#FAF6EE] border border-[#D4AF37] text-[#141311] font-medium'
                        : 'text-[#5A554E] hover:bg-[#F8F6F1] hover:text-[#141311] border border-transparent'
                    }`}
                    aria-pressed={isSelected}
                    aria-label={`Filter by ${row.star} star reviews (${row.pct}%)`}
                  >
                    <span className="w-12 text-left whitespace-nowrap tabular-nums">
                      {row.star} star{row.star > 1 ? 's' : ''}
                    </span>
                    <div className="flex-1 h-2.5 bg-[#EFEDE7] overflow-hidden border border-[#DDD8CF]/60">
                      <div
                        className={`h-full transition-all ${
                          isSelected ? 'bg-[#5C1D24]' : 'bg-[#D4AF37]'
                        }`}
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                    <span className="w-14 text-right tabular-nums">
                      {row.pct}% ({formatReviewCountIndian(row.count)})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* RIGHT: AI-Generated "Customers Say" Dynamic Theme Analysis */}
          <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-serif text-xl text-[#141311] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#8A6D3B]" aria-hidden="true" />
                  Customers Say
                </h3>
                {themeSummary.ready && (
                  <span className="text-[10px] uppercase tracking-[0.14em] text-[#8A6D3B] bg-[#F8F6F1] px-2.5 py-1 border border-[#DDD8CF]">
                    AI-generated from customer reviews
                  </span>
                )}
              </div>

              {themeSummary.ready ? (
                <>
                  <p className="text-sm text-[#5A554E] leading-relaxed">
                    {themeSummary.summaryText}
                  </p>
                  {themeSummary.topics.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] uppercase tracking-[0.12em] text-[#767067]">
                        Click a topic to filter matching reviews
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {themeSummary.topics.map((topic) => {
                          const active = selectedTopicId === topic.id;
                          return (
                            <button
                              key={topic.id}
                              type="button"
                              onClick={() =>
                                setSelectedTopicId((curr) => (curr === topic.id ? null : topic.id))
                              }
                              aria-pressed={active}
                              className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#5C1D24] text-[#F8F6F1] border-[#5C1D24]'
                                  : topic.sentiment === 'positive'
                                    ? 'bg-[#F8F6F1] border-[#DDD8CF] text-[#141311] hover:border-[#8A6D3B]'
                                    : 'bg-[#FFF9F2] border-[#E6CEAC] text-[#5A4223] hover:border-[#8A6D3B]'
                              }`}
                            >
                              {topic.sentiment === 'positive' ? '✓ ' : '• '}
                              {topic.label} ({topic.matchCount})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="py-4 space-y-2">
                  <p className="text-sm text-[#5A554E] leading-relaxed">
                    Our intelligent review summary analyses recurring themes once at least{' '}
                    {MIN_REVIEWS_FOR_AI_SUMMARY} genuine customer reviews are posted—never from assumed or fabricated opinions.
                  </p>
                  <p className="text-xs text-[#767067] tabular-nums">
                    Current visible reviews: {themeSummary.currentCount} / {themeSummary.minRequired} required for theme extraction.
                  </p>
                </div>
              )}
            </div>

            {/* Customer Worn Photos Strip (Real Uploaded Customer Photos Only) */}
            {customerPhotoItems.length > 0 && (
              <div className="pt-4 border-t border-[#DDD8CF] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs uppercase tracking-[0.12em] text-[#141311] font-medium flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-[#8A6D3B]" aria-hidden="true" />
                    Customer Photos ({customerPhotoItems.length})
                  </p>
                  <div className="hidden sm:flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        photoCarouselRef.current?.scrollBy({ left: -240, behavior: 'smooth' })
                      }
                      aria-label="Scroll customer photos left"
                      className="w-7 h-7 flex items-center justify-center border border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#8A6D3B] cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        photoCarouselRef.current?.scrollBy({ left: 240, behavior: 'smooth' })
                      }
                      aria-label="Scroll customer photos right"
                      className="w-7 h-7 flex items-center justify-center border border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#8A6D3B] cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div
                  ref={photoCarouselRef}
                  className="flex gap-3 overflow-x-auto pb-1 scrollbar-none"
                >
                  {customerPhotoItems.map((item) => (
                    <button
                      key={`photo-${item.key}`}
                      type="button"
                      onClick={() => setLightboxPhoto(item.url)}
                      className="shrink-0 w-20 h-24 overflow-hidden border border-[#DDD8CF] bg-[#EFEDE7] hover:border-[#8A6D3B] relative group cursor-pointer"
                      aria-label={`View customer photo by ${item.review.authorName}`}
                    >
                      <img
                        src={item.url}
                        alt={`Worn by ${item.review.authorName}`}
                        className="w-full h-full object-cover transition-transform group-hover:scale-105"
                      />
                      <span className="absolute bottom-0 inset-x-0 bg-black/65 px-1.5 py-0.5 text-[10px] text-white text-left tabular-nums">
                        {item.review.rating}★ · {item.review.authorName.split(' ')[0]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Main 12-Col Grid: Write Form (Left) + Paginated Reviews Feed (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-start">
          {/* Left: Write a Review Form */}
          <div id="write-review" className="lg:col-span-5 scroll-mt-24">
            <form
              onSubmit={handleSubmit}
              className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-serif text-2xl text-[#141311]">Write a review</h3>
                  <p className="text-xs text-[#5A554E] mt-1">
                    Share your honest feedback in English or Hinglish.
                  </p>
                </div>
                {selectedProductIsVerified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2B5D3A] border border-[#B8D8C2] bg-[#F3FAF5] px-2 py-0.5 shrink-0">
                    <BadgeCheck className="w-3.5 h-3.5" />
                    Verified Purchase
                  </span>
                )}
              </div>

              {/* Automatic Verified Buyer Purchase Check */}
              <div className="bg-[#F8F6F1] border border-[#DDD8CF] p-3.5 space-y-3">
                <button
                  type="button"
                  onClick={() => setVerifyOpen((v) => !v)}
                  className="w-full flex items-center justify-between text-left text-xs font-medium text-[#141311] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <BadgeCheck className="w-3.5 h-3.5 text-[#8A6D3B]" />
                    Purchased this pair? Verify your order
                  </span>
                  <span className="text-[11px] text-[#8A6D3B] underline underline-offset-4">
                    {verifyOpen ? 'Hide' : 'Verify'}
                  </span>
                </button>

                {verifyOpen && (
                  <div className="space-y-2.5 pt-2 border-t border-[#DDD8CF]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        maxLength={12}
                        value={verifyOrderNum}
                        onChange={(e) =>
                          setVerifyOrderNum(
                            e.target.value.replace(/[^a-zA-Z0-9-]/g, '').toUpperCase()
                          )
                        }
                        placeholder="BC-123456"
                        className="px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs font-mono text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                      />
                      <div className="flex items-stretch bg-[#FFFFFF] border border-[#DDD8CF] focus-within:border-[#8A6D3B]">
                        <span className="inline-flex items-center px-2 bg-[#EFEDE7] border-r border-[#DDD8CF] text-xs text-[#141311] select-none">
                          +91
                        </span>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={verifyPhone}
                          onChange={(e) => setVerifyPhone(stripIndiaDigits(e.target.value))}
                          placeholder="10-digit mobile"
                          className="w-full px-2.5 py-2 bg-transparent text-xs tabular-nums text-[#141311] focus:outline-none"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={verifying}
                      onClick={() => void handleVerifyPurchase()}
                      className="w-full py-2 bg-[#141311] text-[#F8F6F1] text-[11px] uppercase tracking-[0.08em] font-medium hover:bg-[#262420] disabled:opacity-60 cursor-pointer"
                    >
                      {verifying ? 'Checking Delivery Status…' : 'Verify Delivered Order'}
                    </button>
                    {verifyError && (
                      <p className="text-[11px] text-[#8C2D2D] leading-snug">{verifyError}</p>
                    )}
                    {verifiedMatch && (
                      <p className="text-[11px] text-[#2B5D3A] leading-snug">
                        Order {verifiedMatch.orderNumber} verified as delivered. Select a purchased piece below for the automatic Verified Buyer badge.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs tracking-[0.04em] font-medium text-[#141311] mb-1.5">
                  Which pair did you wear?
                </label>
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                >
                  {products.map((p) => {
                    const bought = verifiedMatch?.productIds.includes(p.id);
                    return (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {bought ? ' (Purchased ✓)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <span className="block text-xs tracking-[0.04em] font-medium text-[#141311] mb-2">
                  Your Rating
                </span>
                <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Star rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={rating === n}
                      aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
                      onClick={() => setRating(n)}
                      className="p-1 transition-transform hover:scale-110 cursor-pointer"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          n <= rating
                            ? 'fill-[#D4AF37] text-[#D4AF37]'
                            : 'text-[#D7D2C8]'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="text-xs text-[#5A554E] ml-2 tabular-nums">
                    {rating} / 5
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs tracking-[0.04em] font-medium text-[#141311] mb-1.5">
                    Your Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={BLUEPRINT_LIMITS.authorName.min}
                    maxLength={BLUEPRINT_LIMITS.authorName.max}
                    value={authorName}
                    onChange={(e) =>
                      setAuthorName(
                        e.target.value.replace(/[^a-zA-Z.\s]/g, '').replace(/\s{2,}/g, ' ')
                      )
                    }
                    placeholder="Ananya Verma"
                    className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs tracking-[0.04em] font-medium text-[#141311] mb-1.5">
                    City (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.reviewCityMax}
                    value={city}
                    onChange={(e) =>
                      setCity(e.target.value.replace(/[^a-zA-Z\s-]/g, '').slice(0, 60))
                    }
                    placeholder="Jaipur / Mumbai"
                    className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs tracking-[0.04em] font-medium text-[#141311] mb-1.5">
                  Review Headline (optional)
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.reviewTitleMax}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Pictures se bhi zyada sundar finishing"
                  className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs tracking-[0.04em] font-medium text-[#141311]">
                    Your Review
                  </label>
                  <span className="text-xs text-[#767067] tabular-nums">
                    {comment.length}/{BLUEPRINT_LIMITS.comment.max}
                  </span>
                </div>
                <textarea
                  rows={4}
                  required
                  minLength={BLUEPRINT_LIMITS.comment.min}
                  maxLength={BLUEPRINT_LIMITS.comment.max}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share how the finish, weight, packaging, or styling felt — English or Hinglish both welcome…"
                  className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none resize-none"
                />
              </div>

              {/* Optional Multi-Photo Upload (up to 4) */}
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handlePhotoUpload(e.target.files);
                    e.target.value = '';
                  }}
                />
                {mediaUrls.length > 0 && (
                  <div className="grid grid-cols-4 gap-2">
                    {mediaUrls.map((url, idx) => (
                      <div
                        key={url}
                        className="relative aspect-square border border-[#DDD8CF] bg-[#F8F6F1] overflow-hidden"
                      >
                        <img
                          src={url}
                          alt={`Review upload ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setMediaUrls((prev) => prev.filter((item) => item !== url))
                          }
                          aria-label={`Remove photo ${idx + 1}`}
                          className="absolute top-1 right-1 w-5 h-5 flex items-center justify-center bg-[#141311]/80 text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {mediaUrls.length < 4 && (
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-2.5 px-4 border border-dashed border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#8A6D3B] text-xs text-[#5A554E] hover:text-[#141311] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4 text-[#8A6D3B]" aria-hidden="true" />
                    {uploadingPhoto
                      ? 'Uploading photo…'
                      : mediaUrls.length > 0
                        ? `Add more photos (${mediaUrls.length}/4)`
                        : 'Add worn photos (optional · up to 4)'}
                  </button>
                )}
              </div>

              {formError && <p className="text-xs text-[#8C2D2D]">{formError}</p>}
              {formSuccess && <p className="text-xs text-[#2B5D3A]">{formSuccess}</p>}

              {rewardClaimed && (
                <div className="p-3.5 bg-[#FAF6EE] border border-[#D4AF37] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8A6D3B]">
                      <Gift className="w-3.5 h-3.5" />
                      Thank-You Appreciation Unlocked
                    </span>
                    <span className="text-[11px] font-medium text-[#141311] tabular-nums">
                      {rewardClaimed.discountPercent}% Off Next Order
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5A554E]">
                    As a thank-you for sharing honest feedback, enjoy code{' '}
                    <span className="font-mono font-semibold text-[#141311]">
                      {rewardClaimed.code}
                    </span>{' '}
                    valid for 1 next order.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(rewardClaimed.code).catch(() => undefined);
                      setRewardCopied(true);
                      window.setTimeout(() => setRewardCopied(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#141311] text-[#F8F6F1] text-[10px] uppercase tracking-[0.08em] cursor-pointer"
                  >
                    {rewardCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {rewardCopied ? 'Copied Code' : `Copy ${rewardClaimed.code}`}
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || uploadingPhoto}
                className="w-full py-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#5C1D24] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {submitting
                  ? 'Posting Feedback…'
                  : selectedProductIsVerified
                    ? 'Post Verified Buyer Review'
                    : user
                      ? 'Submit Review for Approval'
                      : 'Verify Order or Sign in to Review'}
              </button>
            </form>
          </div>

          {/* Right: Filter Bar + Paginated Customer Reviews Feed */}
          <div className="lg:col-span-7">
            <div className="space-y-6">
              {/* Toolbar: Filters & Sort */}
              <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#141311] tabular-nums">
                    Showing {displayedReviews.length}{' '}
                    {!isShowingDevPreview &&
                    effectiveMetrics.totalCount > displayedReviews.length &&
                    !hasActiveFilters
                      ? `of ${formatReviewCountIndian(effectiveMetrics.totalCount)} `
                      : ''}
                    {displayedReviews.length === 1 ? 'review' : 'reviews'}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter reviews by product"
                      value={filterProduct}
                      onChange={(e) => setFilterProduct(e.target.value)}
                      className="px-3 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                    >
                      <option value="all">All Jhumkas</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filter reviews by language style"
                      value={languageFilter}
                      onChange={(e) =>
                        setLanguageFilter(e.target.value as ReviewLanguage | 'all')
                      }
                      className="px-3 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                    >
                      <option value="all">All Styles &amp; Languages</option>
                      {(Object.keys(REVIEW_LANGUAGE_LABELS) as ReviewLanguage[]).map((langKey) => (
                        <option key={langKey} value={langKey}>
                          {REVIEW_LANGUAGE_LABELS[langKey]}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Sort customer reviews"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as ReviewSortOption)}
                      className="px-3 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                    >
                      <option value="recent">Most Recent</option>
                      <option value="helpful">Most Helpful</option>
                      <option value="highest">Highest Rated</option>
                      <option value="lowest">Lowest Rated</option>
                    </select>
                  </div>
                </div>

                {/* Secondary Quick Filter Bar */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#DDD8CF]/70">
                  <button
                    type="button"
                    onClick={() => setVerifiedOnly((v) => !v)}
                    aria-pressed={verifiedOnly}
                    className={`px-2.5 py-1 text-[11px] border transition-colors cursor-pointer ${
                      verifiedOnly
                        ? 'bg-[#141311] text-[#F8F6F1] border-[#141311]'
                        : 'bg-[#F8F6F1] text-[#5A554E] border-[#DDD8CF] hover:border-[#8A6D3B]'
                    }`}
                  >
                    Verified Purchases
                  </button>
                  <button
                    type="button"
                    onClick={() => setWithPhotosOnly((v) => !v)}
                    aria-pressed={withPhotosOnly}
                    className={`px-2.5 py-1 text-[11px] border transition-colors cursor-pointer ${
                      withPhotosOnly
                        ? 'bg-[#141311] text-[#F8F6F1] border-[#141311]'
                        : 'bg-[#F8F6F1] text-[#5A554E] border-[#DDD8CF] hover:border-[#8A6D3B]'
                    }`}
                  >
                    With Photos
                  </button>
                  {ratingFilter !== null && (
                    <span className="px-2.5 py-1 text-[11px] bg-[#FAF6EE] border border-[#D4AF37] text-[#141311] tabular-nums">
                      {ratingFilter} Star Only
                    </span>
                  )}
                  {languageFilter !== 'all' && (
                    <span className="px-2.5 py-1 text-[11px] bg-[#FAF6EE] border border-[#D4AF37] text-[#141311]">
                      {REVIEW_LANGUAGE_LABELS[languageFilter]}
                    </span>
                  )}
                  {selectedTopicId && (
                    <span className="px-2.5 py-1 text-[11px] bg-[#5C1D24] text-[#F8F6F1]">
                      Topic: {themeSummary.topics.find((t) => t.id === selectedTopicId)?.label}
                    </span>
                  )}
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="text-[11px] text-[#8A6D3B] underline underline-offset-4 ml-auto cursor-pointer"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              </div>

              {loadError && <p className="text-sm text-[#8C2D2D] py-4">{loadError}</p>}

              {loading && !isShowingDevPreview ? (
                <div className="py-12 text-center bg-[#FFFFFF] border border-[#DDD8CF] space-y-2">
                  <Loader2 className="w-5 h-5 animate-spin text-[#8A6D3B] mx-auto" />
                  <p className="text-sm text-[#5A554E]">Loading customer reviews…</p>
                </div>
              ) : displayedReviews.length === 0 ? (
                <div className="p-8 bg-[#FFFFFF] border border-[#DDD8CF] space-y-2">
                  <p className="font-serif text-2xl text-[#141311]">
                    {hasActiveFilters ? 'No reviews match these filters' : 'No customer reviews yet'}
                  </p>
                  <p className="text-sm text-[#5A554E]">
                    {hasActiveFilters
                      ? 'Try clearing one of your active filters to see other collector feedback.'
                      : 'Be the first collector to share an authentic note on your Bawa & Co. jhumkas.'}
                  </p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="mt-2 text-xs text-[#8A6D3B] underline underline-offset-4 cursor-pointer"
                    >
                      Reset all filters
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {displayedReviews.map((review) => {
                    const canDelete =
                      !review.isSamplePreview &&
                      (isAdmin || (user && user.uid === review.authorUid));
                    const baseHelpful = Number(review.helpfulCount) || 0;
                    const helpfulTotal = review.isSamplePreview
                      ? baseHelpful + (devPreviewVotes[review.id] || 0)
                      : baseHelpful;
                    const alreadyVoted = votedIds.has(review.id);
                    const alreadyReported = reportedIds.has(review.id);
                    const photos = getReviewMediaUrls(review);
                    const langLabel =
                      review.reviewLanguage && REVIEW_LANGUAGE_LABELS[review.reviewLanguage]
                        ? REVIEW_LANGUAGE_LABELS[review.reviewLanguage]
                        : null;

                    return (
                      <article
                        key={review.id}
                        className={`bg-[#FFFFFF] border border-[#DDD8CF] p-5 sm:p-6 space-y-3 ${
                          review.hidden ? 'opacity-60' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A554E]">
                              <span className="font-semibold text-[#141311]">
                                {review.authorName}
                              </span>
                              {review.city && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{review.city}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span>{review.productName}</span>
                              {langLabel && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[11px] text-[#767067]">{langLabel}</span>
                                </>
                              )}
                              {review.verifiedBuyer && (
                                <span className="inline-flex items-center gap-1 text-[#2B5D3A] font-medium border border-[#B8D8C2] bg-[#F3FAF5] px-1.5 py-0.5 text-[11px]">
                                  <BadgeCheck className="w-3 h-3" />
                                  Verified Buyer
                                </span>
                              )}
                              {review.isSamplePreview && (
                                <span className="text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border border-[#D4AF37] bg-[#FDF8EC] text-[#8A6D3B] font-medium">
                                  AI-Generated Sample · Not a Real Order
                                </span>
                              )}
                              {review.hidden && isAdmin && (
                                <span className="text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border border-[#DDD8CF] bg-[#EFEDE7] text-[#5A554E]">
                                  Hidden from public
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex items-center gap-0.5" aria-label={`${review.rating} out of 5 stars`}>
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <Star
                                    key={n}
                                    className={`w-3.5 h-3.5 ${
                                      n <= Math.round(review.rating)
                                        ? 'fill-[#D4AF37] text-[#D4AF37]'
                                        : 'text-[#D7D2C8]'
                                    }`}
                                  />
                                ))}
                              </div>
                              {review.title && (
                                <h4 className="font-serif text-base font-medium text-[#141311]">
                                  {review.title}
                                </h4>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] text-[#767067] tabular-nums hidden sm:inline">
                              Reviewed on{' '}
                              {formatReviewDisplayDate(review.createdAt, review.previewDateIso)}
                            </span>
                            {isAdmin && !review.isSamplePreview && (
                              <button
                                type="button"
                                aria-label={
                                  review.hidden
                                    ? `Show review by ${review.authorName}`
                                    : `Hide review by ${review.authorName}`
                                }
                                title={review.hidden ? 'Restore review' : 'Hide review'}
                                onClick={() => void handleToggleHidden(review)}
                                className="p-1.5 text-[#767067] hover:text-[#141311] transition-colors cursor-pointer"
                              >
                                {review.hidden ? (
                                  <Eye className="w-3.5 h-3.5" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                aria-label={`Delete review by ${review.authorName}`}
                                onClick={() => void handleDelete(review.id)}
                                className="p-1.5 text-[#767067] hover:text-[#8C2D2D] transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="text-[11px] text-[#767067] tabular-nums sm:hidden">
                          Reviewed on {formatReviewDisplayDate(review.createdAt, review.previewDateIso)}
                        </p>

                        <p className="text-sm sm:text-[15px] text-[#141311] leading-relaxed">
                          {review.comment}
                        </p>

                        {photos.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {photos.map((url, idx) => (
                              <button
                                key={`${review.id}_img_${idx}`}
                                type="button"
                                onClick={() => setLightboxPhoto(url)}
                                className="block w-20 h-20 sm:w-24 sm:h-24 overflow-hidden border border-[#DDD8CF] bg-[#EFEDE7] hover:border-[#8A6D3B] transition-colors cursor-pointer"
                                aria-label={`View photo ${idx + 1} attached by ${review.authorName}`}
                              >
                                <img
                                  src={url}
                                  alt={`Worn review ${idx + 1} by ${review.authorName}`}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="pt-2 border-t border-[#DDD8CF]/60 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#5A554E]">
                            <span className="tabular-nums">
                              {helpfulTotal > 0
                                ? `${formatReviewCountIndian(helpfulTotal)} ${
                                    helpfulTotal === 1 ? 'person' : 'people'
                                  } found this helpful`
                                : 'Was this review helpful to you?'}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={alreadyVoted}
                                onClick={() => void handleHelpfulClick(review)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1 border text-xs transition-colors ${
                                  alreadyVoted
                                    ? 'bg-[#FAF6EE] border-[#D4AF37] text-[#8A6D3B] cursor-default'
                                    : 'bg-[#F8F6F1] border-[#DDD8CF] text-[#141311] hover:border-[#8A6D3B] cursor-pointer'
                                }`}
                              >
                                <ThumbsUp className="w-3 h-3" aria-hidden="true" />
                                {alreadyVoted ? 'Helpful ✓' : 'Helpful'}
                              </button>
                              {!review.isSamplePreview && (
                                <button
                                  type="button"
                                  disabled={alreadyReported}
                                  onClick={() =>
                                    setReportingReviewId((curr) =>
                                      curr === review.id ? null : review.id
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 border text-[11px] transition-colors ${
                                    alreadyReported
                                      ? 'border-[#DDD8CF] text-[#767067] cursor-default'
                                      : 'border-[#DDD8CF] text-[#767067] hover:text-[#8C2D2D] hover:border-[#8C2D2D]/40 cursor-pointer'
                                  }`}
                                >
                                  <Flag className="w-3 h-3" aria-hidden="true" />
                                  {alreadyReported ? 'Reported' : 'Report'}
                                </button>
                              )}
                            </div>
                          </div>

                          {reportingReviewId === review.id && (
                            <div className="p-2.5 bg-[#FAF7F2] border border-[#DDD8CF] flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="text-[#5A554E] font-medium">Reason:</span>
                              {[
                                'Inappropriate language',
                                'Spam or promotion',
                                'Fake or unrelated',
                                'Wrong product',
                              ].map((reason) => (
                                <button
                                  key={reason}
                                  type="button"
                                  onClick={() => void handleReportReview(review, reason)}
                                  className="px-2 py-1 border border-[#DDD8CF] bg-[#FFFFFF] hover:border-[#5C1D24] text-[#141311] cursor-pointer"
                                >
                                  {reason}
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => setReportingReviewId(null)}
                                className="ml-auto text-[#767067] underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}

                  {/* Scalable Load More Cursor Pagination Button */}
                  {!isShowingDevPreview && hasMore && !usedFallbackPagination && (
                    <div className="pt-4 text-center">
                      <button
                        type="button"
                        disabled={loadingMore}
                        onClick={() => void handleLoadMore()}
                        className="px-8 py-3 bg-[#FFFFFF] border border-[#141311] text-[#141311] text-xs uppercase tracking-[0.12em] font-medium hover:bg-[#141311] hover:text-[#F8F6F1] transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {loadingMore ? 'Loading More Reviews…' : 'Load More Reviews'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/80 p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Review photo"
          onClick={() => setLightboxPhoto(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxPhoto(null)}
            aria-label="Close photo preview"
            className="absolute top-6 right-6 w-10 h-10 flex items-center justify-center bg-[#F8F6F1] text-[#141311] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <img
            src={lightboxPhoto}
            alt="Customer review photo"
            className="max-w-full max-h-[85vh] object-contain border border-white/20"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </section>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Check,
  Copy,
  Gift,
  ImagePlus,
  Star,
  X,
} from 'lucide-react';
import { computeOrderLookupKey, readLocalGuestOrders } from '../lib/crypto';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { claimReviewGratitudeReward } from '../lib/reviewCollection';
import {
  assessReviewContent,
  detectReviewLanguage,
  fetchReviewMetricsFromServer,
  fetchReviewPage,
  getPublicSampleShowcaseReviews,
  isDuplicateReviewText,
  isPubliclyVisibleReview,
  recordReviewSubmitCooldown,
  ReviewMetrics,
  validateReviewSubmission,
} from '../lib/reviews';
import {
  BLUEPRINT_LIMITS,
  OrderLookupRecord,
  Product,
  ReviewModerationStatus,
  ReviewRecord,
} from '../types';

export interface FrontPageReviewsSummary {
  totalCount: number;
  averageRating: number;
  verifiedCount: number;
  highlights: ReviewRecord[];
  allReviews: ReviewRecord[];
  loading: boolean;
  isSampleShowcase?: boolean;
}

interface ReviewsSectionProps {
  user: User | null;
  products: Product[];
  onSignIn: () => void;
  onSummaryChange?: (summary: FrontPageReviewsSummary) => void;
}

const PAGE_SIZE = 24;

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

  // Submission form state
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [authorName, setAuthorName] = useState('');
  const [city, setCity] = useState('');
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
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
    try {
      const [metricsRes, pageRes] = await Promise.all([
        fetchReviewMetricsFromServer('all'),
        fetchReviewPage({
          productId: 'all',
          ratingFilter: null,
          verifiedOnly: false,
          languageFilter: 'all',
          sortBy: 'recent',
          pageSize: PAGE_SIZE,
          includeHidden: isAdmin,
        }),
      ]);
      setServerMetrics(metricsRes);
      setReviews(pageRes.items);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadInitialMetricsAndReviews();
  }, [loadInitialMetricsAndReviews]);

  const publicSampleList = useMemo(() => {
    return getPublicSampleShowcaseReviews(products);
  }, [products]);

  const hasRealApprovedReviews = useMemo(() => {
    if (serverMetrics.totalCount > 0) return true;
    return reviews.some((r) => isPubliclyVisibleReview(r));
  }, [serverMetrics.totalCount, reviews]);

  const isShowingPublicSamples =
    !loading && !hasRealApprovedReviews && publicSampleList.length > 0;

  // Feed the single front-page "Customer Reviews & Ratings" showcase section
  useEffect(() => {
    if (!onSummaryChange) return;
    if (isShowingPublicSamples) {
      onSummaryChange({
        totalCount: 0,
        averageRating: 0,
        verifiedCount: 0,
        highlights: publicSampleList.slice(0, 3),
        allReviews: publicSampleList,
        loading: false,
        isSampleShowcase: true,
      });
      return;
    }
    const publicList = reviews.filter((r) => isPubliclyVisibleReview(r));
    onSummaryChange({
      totalCount: serverMetrics.totalCount,
      averageRating: serverMetrics.averageRating,
      verifiedCount: serverMetrics.verifiedCount,
      highlights: publicList.slice(0, 3),
      allReviews: publicList,
      loading,
      isSampleShowcase: false,
    });
  }, [
    onSummaryChange,
    isShowingPublicSamples,
    publicSampleList,
    reviews,
    serverMetrics.totalCount,
    serverMetrics.averageRating,
    serverMetrics.verifiedCount,
    loading,
  ]);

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
          setFormSuccess('Thank you! Your Verified Buyer review has been published above.');
        } else {
          setFormSuccess(
            'Thank you! Your Verified Buyer review is queued for quick moderation review before publishing.'
          );
        }

        setTitle('');
        setComment('');
        setMediaUrls([]);
        setRating(5);
        void fetchReviewMetricsFromServer('all').then(setServerMetrics);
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
          'Thank you! Your review has been received and will appear in Customer Reviews & Ratings after approval.'
        );
      }
    } catch (err) {
      setFormError('Could not post your feedback right now.');
      handleFirestoreError(err, OperationType.CREATE, 'reviews');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="write-review"
      className="scroll-mt-16 py-20 lg:py-24 px-6 lg:px-10 bg-[#F8F6F1] border-t border-[#DDD8CF]"
    >
      <div className="max-w-3xl mx-auto">
        <div className="text-center space-y-2.5 mb-10">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B]">
            Share Your Experience
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl text-[#141311] leading-tight">
            Write a review
          </h2>
          <p className="text-sm text-[#5A554E] max-w-xl mx-auto leading-relaxed">
            Loved wearing your handcrafted Bawa &amp; Co. jhumkas? Submit your feedback below — every verified note appears in Customer Reviews &amp; Ratings.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-serif text-xl text-[#141311]">Feedback submission</h3>
              <p className="text-xs text-[#5A554E] mt-1">
                English and Hinglish notes are both welcome.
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
                  className="w-full min-h-[40px] py-2 bg-[#141311] text-[#F8F6F1] text-[11px] uppercase tracking-[0.08em] font-medium hover:bg-[#262420] disabled:opacity-60 cursor-pointer"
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
                      n <= rating ? 'fill-[#D4AF37] text-[#D4AF37]' : 'text-[#D7D2C8]'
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
                className="w-full min-h-[42px] py-2.5 px-4 border border-dashed border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#8A6D3B] text-xs text-[#5A554E] hover:text-[#141311] transition-colors flex items-center justify-center gap-2 cursor-pointer"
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
            className="w-full min-h-[44px] py-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#5C1D24] transition-colors disabled:opacity-60 cursor-pointer"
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
    </section>
  );
}

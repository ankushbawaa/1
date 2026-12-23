import { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  BadgeCheck,
  Eye,
  EyeOff,
  ImagePlus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { computeOrderLookupKey, readLocalGuestOrders } from '../lib/crypto';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  BLUEPRINT_LIMITS,
  OrderLookupRecord,
  Product,
  ReviewRecord,
} from '../types';
import { ScrollReveal } from './ScrollReveal';

interface ReviewsSectionProps {
  user: User | null;
  products: Product[];
  onSignIn: () => void;
}

function formatReviewDate(ts: ReviewRecord['createdAt']): string {
  if (!ts) return 'Just now';
  try {
    return ts.toDate().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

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

export function ReviewsSection({ user, products, onSignIn }: ReviewsSectionProps) {
  const isAdmin =
    Boolean(user) &&
    user?.email === ADMIN_EMAIL &&
    Boolean(user?.emailVerified);

  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [productId, setProductId] = useState(products[0]?.id || '');
  const [authorName, setAuthorName] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [filterProduct, setFilterProduct] = useState('all');

  // Automatic Verified Buyer lookup state
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyOrderNum, setVerifyOrderNum] = useState('');
  const [verifyPhone, setVerifyPhone] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [verifiedMatch, setVerifiedMatch] = useState<VerifiedOrderMatch | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (user?.displayName && !authorName) {
      setAuthorName(
        user.displayName.replace(/[^a-zA-Z\s]/g, '').replace(/\s{2,}/g, ' ').trim()
      );
    }
  }, [user, authorName]);

  // Pre-fill most recent order from this device for convenience
  useEffect(() => {
    const locals = readLocalGuestOrders();
    if (locals.length > 0 && !verifyOrderNum && !verifyPhone) {
      setVerifyOrderNum(locals[0].orderNumber);
      setVerifyPhone(locals[0].phone10);
    }
  }, [verifyOrderNum, verifyPhone]);

  useEffect(() => {
    let cancelled = false;
    const loadReviews = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const q = query(
          collection(db, 'reviews'),
          orderBy('createdAt', 'desc'),
          limit(60)
        );
        const snap = await getDocs(q);
        if (cancelled) return;
        setReviews(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ReviewRecord, 'id'>),
          }))
        );
      } catch (err) {
        if (cancelled) return;
        setLoadError('Unable to load customer feedback right now.');
        console.error(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadReviews();
    return () => {
      cancelled = true;
    };
  }, []);

  // Only show non-hidden reviews to public shoppers; admins can view & unhide moderated ones
  const visibleReviews = useMemo(() => {
    return isAdmin ? reviews : reviews.filter((r) => !r.hidden);
  }, [reviews, isAdmin]);

  const filteredReviews = useMemo(() => {
    if (filterProduct === 'all') return visibleReviews;
    return visibleReviews.filter((r) => r.productId === filterProduct);
  }, [visibleReviews, filterProduct]);

  const stats = useMemo(() => {
    const pub = reviews.filter((r) => !r.hidden);
    const count = pub.length;
    if (count === 0) {
      return {
        average: 0,
        count: 0,
        distribution: [5, 4, 3, 2, 1].map((s) => ({ star: s, pct: 0, total: 0 })),
      };
    }
    const sum = pub.reduce((acc, r) => acc + r.rating, 0);
    const distribution = [5, 4, 3, 2, 1].map((star) => {
      const total = pub.filter((r) => r.rating === star).length;
      return { star, total, pct: Math.round((total / count) * 100) };
    });
    return { average: sum / count, count, distribution };
  }, [reviews]);

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setFormError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFormError('Please upload a JPG, PNG, or WebP photo.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setFormError('Photo must be under 3 MB.');
      return;
    }
    setUploadingPhoto(true);
    try {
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
        setFormError(json.error || 'Could not upload photo.');
        return;
      }
      setPhotoUrl(json.url);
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

      // Automatically select a product from the delivered order
      if (!productIds.includes(productId)) {
        setProductId(productIds[0]);
      }
      if (!authorName.trim() && data.customerName) {
        const lettersOnly = data.customerName
          .replace(/[^a-zA-Z\s]/g, '')
          .replace(/\s{2,}/g, ' ')
          .trim();
        if (lettersOnly.length >= 2) setAuthorName(lettersOnly);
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

    // Verified buyer reviews can be submitted even by guests without Google Sign-In
    if (!selectedProductIsVerified && !user) {
      onSignIn();
      return;
    }

    const cleanName = authorName.trim();
    const cleanComment = comment.trim();
    const selectedProduct = products.find((p) => p.id === productId) ?? products[0];
    if (!selectedProduct) {
      setFormError('Please select a jhumka pair.');
      return;
    }

    if (
      cleanName.length < BLUEPRINT_LIMITS.authorName.min ||
      cleanName.length > BLUEPRINT_LIMITS.authorName.max ||
      !/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(cleanName)
    ) {
      setFormError('Name must contain letters only (2 to 60 characters).');
      return;
    }
    if (
      cleanComment.length < BLUEPRINT_LIMITS.comment.min ||
      cleanComment.length > BLUEPRINT_LIMITS.comment.max
    ) {
      setFormError('Please write at least 5 characters of feedback (max 800).');
      return;
    }

    setSubmitting(true);
    try {
      if (selectedProductIsVerified && verifiedMatch) {
        const reviewDocId = `${verifiedMatch.orderLookupKey}_${selectedProduct.id}`;

        // Prevent duplicate reviews cleanly before attempting create
        const existingSnap = await getDoc(doc(db, 'reviews', reviewDocId));
        if (existingSnap.exists()) {
          setFormError(
            `You have already submitted a Verified Buyer review for ${selectedProduct.name} on order ${verifiedMatch.orderNumber}.`
          );
          return;
        }

        const payload: Record<string, unknown> = {
          authorUid: user ? user.uid : 'guest',
          authorName: cleanName,
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          orderId: verifiedMatch.orderId,
          orderNumber: verifiedMatch.orderNumber,
          orderLookupKey: verifiedMatch.orderLookupKey,
          rating: Math.round(rating),
          comment: cleanComment,
          verifiedBuyer: true,
          hidden: false,
          createdAt: serverTimestamp(),
        };
        if (photoUrl) payload.photoUrl = photoUrl;

        await setDoc(doc(db, 'reviews', reviewDocId), payload);

        const optimistic: ReviewRecord = {
          id: reviewDocId,
          authorUid: user ? user.uid : 'guest',
          authorName: cleanName,
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          orderId: verifiedMatch.orderId,
          orderNumber: verifiedMatch.orderNumber,
          orderLookupKey: verifiedMatch.orderLookupKey,
          rating: Math.round(rating),
          comment: cleanComment,
          photoUrl: photoUrl || undefined,
          verifiedBuyer: true,
          hidden: false,
          createdAt: null,
        };
        setReviews((prev) => [optimistic, ...prev]);
        setComment('');
        setPhotoUrl('');
        setRating(5);
        setFormSuccess(
          'Thank you! Your Verified Buyer review has been published.'
        );
      } else {
        // Signed-in unverified public review
        const payload: Record<string, unknown> = {
          authorUid: user!.uid,
          authorName: cleanName,
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          rating: Math.round(rating),
          comment: cleanComment,
          verifiedBuyer: false,
          hidden: false,
          createdAt: serverTimestamp(),
        };
        if (photoUrl) payload.photoUrl = photoUrl;

        const ref = await addDoc(collection(db, 'reviews'), payload);

        const optimistic: ReviewRecord = {
          id: ref.id,
          authorUid: user!.uid,
          authorName: cleanName,
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          rating: Math.round(rating),
          comment: cleanComment,
          photoUrl: photoUrl || undefined,
          verifiedBuyer: false,
          hidden: false,
          createdAt: null,
        };
        setReviews((prev) => [optimistic, ...prev]);
        setComment('');
        setPhotoUrl('');
        setRating(5);
        setFormSuccess('Thank you for sharing your feedback with Bawa & Co.');
      }
    } catch (err) {
      setFormError('Could not post your feedback right now.');
      handleFirestoreError(err, OperationType.CREATE, 'reviews');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleHidden = async (review: ReviewRecord) => {
    if (!isAdmin) return;
    try {
      const nextHidden = !review.hidden;
      await updateDoc(doc(db, 'reviews', review.id), { hidden: nextHidden });
      setReviews((prev) =>
        prev.map((r) => (r.id === review.id ? { ...r, hidden: nextHidden } : r))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reviews/${review.id}`);
    }
  };

  const handleDelete = async (reviewId: string) => {
    try {
      await deleteDoc(doc(db, 'reviews', reviewId));
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reviews/${reviewId}`);
    }
  };

  return (
    <section
      id="reviews"
      className="scroll-mt-16 py-20 lg:py-28 px-6 lg:px-10 bg-[#F8F6F1] border-t border-[#DDD8CF]"
    >
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 pb-10 mb-14 border-b border-[#DDD8CF]">
          <div className="max-w-xl">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-3">
              Client Notes
            </p>
            <h2 className="font-serif text-4xl sm:text-5xl text-[#141311] leading-[1.08] mb-3">
              Feedback &amp; reviews
            </h2>
            <p className="text-sm sm:text-[15px] text-[#5A554E] leading-relaxed">
              Verified Buyer badges are awarded automatically only when linked to a delivered, non-refunded Bawa &amp; Co. order.
            </p>
          </div>

          {stats.count > 0 && (
            <div className="flex items-center gap-6 shrink-0">
              <div>
                <div className="font-serif text-5xl text-[#141311] leading-none tabular-nums">
                  {stats.average.toFixed(1)}
                </div>
                <div className="flex items-center gap-0.5 mt-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={`w-3.5 h-3.5 ${
                        n <= Math.round(stats.average)
                          ? 'fill-[#8A6D3B] text-[#8A6D3B]'
                          : 'text-[#D7D2C8]'
                      }`}
                    />
                  ))}
                </div>
                <p className="text-xs text-[#5A554E] mt-1 tabular-nums">
                  {stats.count} {stats.count === 1 ? 'review' : 'reviews'}
                </p>
              </div>
              <div className="hidden sm:block space-y-1.5 w-36">
                {stats.distribution.map((row) => (
                  <div key={row.star} className="flex items-center gap-2 text-xs text-[#5A554E]">
                    <span className="w-3 tabular-nums">{row.star}</span>
                    <div className="flex-1 h-1 bg-[#E5E0D5] overflow-hidden">
                      <div
                        className="h-full bg-[#8A6D3B]"
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                    <span className="w-6 text-right tabular-nums">{row.total}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
          {/* Left: Write a Review Form */}
          <ScrollReveal direction="left" className="lg:col-span-5">
            <form
              onSubmit={handleSubmit}
              className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-serif text-2xl text-[#141311]">Write a review</h3>
                {selectedProductIsVerified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2B5D3A] border border-[#B8D8C2] bg-[#F3FAF5] px-2 py-0.5">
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
                  className="w-full flex items-center justify-between text-left text-xs font-medium text-[#141311]"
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
                      className="w-full py-2 bg-[#141311] text-[#F8F6F1] text-[11px] uppercase tracking-[0.08em] font-medium hover:bg-[#262420] disabled:opacity-60"
                    >
                      {verifying ? 'Checking Delivery Status…' : 'Verify Delivered Order'}
                    </button>
                    {verifyError && (
                      <p className="text-[11px] text-[#8C2D2D] leading-snug">{verifyError}</p>
                    )}
                    {verifiedMatch && (
                      <p className="text-[11px] text-[#2B5D3A] leading-snug">
                        Order {verifiedMatch.orderNumber} verified as delivered. Select a purchased piece below to earn the automatic Verified Buyer badge.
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
                      className="p-1 transition-transform hover:scale-110"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          n <= rating
                            ? 'fill-[#8A6D3B] text-[#8A6D3B]'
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

              <div>
                <label className="block text-xs tracking-[0.04em] font-medium text-[#141311] mb-1.5">
                  Your Name
                </label>
                <input
                  type="text"
                  required
                  minLength={BLUEPRINT_LIMITS.authorName.min}
                  maxLength={BLUEPRINT_LIMITS.authorName.max}
                  pattern="[A-Za-z ]+"
                  title="Name must contain letters only"
                  value={authorName}
                  onChange={(e) =>
                    setAuthorName(
                      e.target.value.replace(/[^a-zA-Z\s]/g, '').replace(/\s{2,}/g, ' ')
                    )
                  }
                  placeholder="Meera Kapoor"
                  className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs tracking-[0.04em] font-medium text-[#141311]">
                    Feedback Comment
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
                  placeholder="Share your thoughts on craftsmanship, comfort, finish, or delivery…"
                  className="w-full px-3.5 py-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-sm text-[#141311] focus:border-[#8A6D3B] focus:outline-none resize-none"
                />
              </div>

              {/* Optional Customer Photo Upload */}
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handlePhotoUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                {photoUrl ? (
                  <div className="flex items-center gap-3 p-2.5 bg-[#F8F6F1] border border-[#DDD8CF]">
                    <img
                      src={photoUrl}
                      alt="Uploaded review preview"
                      className="w-12 h-12 object-cover shrink-0 border border-[#DDD8CF]"
                    />
                    <span className="text-xs text-[#5A554E] flex-1">Photo attached</span>
                    <button
                      type="button"
                      onClick={() => setPhotoUrl('')}
                      aria-label="Remove review photo"
                      className="p-1.5 text-[#767067] hover:text-[#141311]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-2.5 px-4 border border-dashed border-[#DDD8CF] bg-[#F8F6F1] hover:border-[#8A6D3B] text-xs text-[#5A554E] hover:text-[#141311] transition-colors flex items-center justify-center gap-2"
                  >
                    <ImagePlus className="w-4 h-4 text-[#8A6D3B]" aria-hidden="true" />
                    {uploadingPhoto ? 'Uploading photo…' : 'Add a worn photo (optional)'}
                  </button>
                )}
              </div>

              {formError && <p className="text-xs text-[#8C2D2D]">{formError}</p>}
              {formSuccess && <p className="text-xs text-[#2B5D3A]">{formSuccess}</p>}

              <button
                type="submit"
                disabled={submitting || uploadingPhoto}
                className="w-full py-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors disabled:opacity-60"
              >
                {submitting
                  ? 'Posting Feedback…'
                  : selectedProductIsVerified
                    ? 'Post Verified Buyer Review'
                    : user
                      ? 'Post Review'
                      : 'Verify Order or Sign in to Review'}
              </button>
            </form>
          </ScrollReveal>

          {/* Right: Open-canvas Customer Comment Feed */}
          <ScrollReveal direction="right" delayMs={80} className="lg:col-span-7">
            <div>
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#DDD8CF] mb-6">
                <span className="text-xs tracking-[0.04em] text-[#5A554E] tabular-nums">
                  {filteredReviews.length} feedback{' '}
                  {filteredReviews.length === 1 ? 'note' : 'notes'}
                </span>
                <select
                  aria-label="Filter reviews by product"
                  value={filterProduct}
                  onChange={(e) => setFilterProduct(e.target.value)}
                  className="px-3 py-1.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                >
                  <option value="all">All Jhumkas</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {loadError && <p className="text-sm text-[#8C2D2D] py-6">{loadError}</p>}

              {loading ? (
                <p className="text-sm text-[#5A554E] py-12 text-center">
                  Loading customer reviews…
                </p>
              ) : filteredReviews.length === 0 ? (
                <div className="py-12 border-b border-[#DDD8CF]">
                  <p className="font-serif text-2xl text-[#141311] mb-2">No reviews yet</p>
                  <p className="text-sm text-[#5A554E]">
                    Be the first collector to share a note on Bawa &amp; Co. jhumkas.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#DDD8CF]">
                  {filteredReviews.map((review) => {
                    const canDelete = isAdmin || (user && user.uid === review.authorUid);
                    return (
                      <article
                        key={review.id}
                        className={`py-6 first:pt-0 space-y-3 ${review.hidden ? 'opacity-60' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-0.5 mb-2">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <Star
                                  key={n}
                                  className={`w-3.5 h-3.5 ${
                                    n <= review.rating
                                      ? 'fill-[#8A6D3B] text-[#8A6D3B]'
                                      : 'text-[#D7D2C8]'
                                  }`}
                                />
                              ))}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A554E]">
                              <span className="font-medium text-[#141311]">
                                {review.authorName}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{review.productName}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatReviewDate(review.createdAt)}</span>
                              {review.verifiedBuyer && (
                                <span className="inline-flex items-center gap-1 text-[#2B5D3A] font-medium border border-[#B8D8C2] bg-[#F3FAF5] px-1.5 py-0.5 text-[11px]">
                                  <BadgeCheck className="w-3 h-3" />
                                  Verified Buyer
                                </span>
                              )}
                              {review.hidden && isAdmin && (
                                <span className="text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border border-[#DDD8CF] bg-[#EFEDE7] text-[#5A554E]">
                                  Hidden from public
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isAdmin && (
                              <button
                                type="button"
                                aria-label={
                                  review.hidden
                                    ? `Show review by ${review.authorName}`
                                    : `Hide review by ${review.authorName}`
                                }
                                title={review.hidden ? 'Restore review' : 'Hide review'}
                                onClick={() => void handleToggleHidden(review)}
                                className="p-1.5 text-[#767067] hover:text-[#141311] transition-colors"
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
                                className="p-1.5 text-[#767067] hover:text-[#8C2D2D] transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="text-sm sm:text-[15px] text-[#141311] leading-relaxed">
                          {review.comment}
                        </p>

                        {review.photoUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxPhoto(review.photoUrl || null)}
                            className="block w-24 h-24 overflow-hidden border border-[#DDD8CF] bg-[#EFEDE7] hover:border-[#8A6D3B] transition-colors"
                            aria-label={`View photo attached by ${review.authorName}`}
                          >
                            <img
                              src={review.photoUrl}
                              alt={`Worn review by ${review.authorName}`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </ScrollReveal>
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
            className="absolute top-6 right-6 w-10 h-10 flex items-center justify-center bg-[#F8F6F1] text-[#141311]"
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

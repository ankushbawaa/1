import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BadgeCheck,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flag,
  Gift,
  Heart,
  ImagePlus,
  Loader2,
  MessageCircle,
  Minus,
  Plus,
  RotateCcw,
  Shield as ShieldCheck,
  Share2,
  Sparkles,
  Star,
  ThumbsUp,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  DocumentData,
  getDoc,
  QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { computeOrderLookupKey, readLocalGuestOrders } from '../lib/crypto';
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
  getReportedReviewIds,
  getReviewMediaUrls,
  incrementReviewHelpfulVote,
  isDuplicateReviewText,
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
import { buildWhatsAppUrl } from '../data/products';
import { findBuiltinByPin } from '../data/indiaLocations';
import {
  BLUEPRINT_LIMITS,
  FREE_SHIPPING_THRESHOLD,
  IMAGE_TYPE_LABELS,
  OrderLookupRecord,
  PolicyTab,
  Product,
  RazorpayPaymentMethodKey,
  ReviewLanguage,
  ReviewModerationStatus,
  ReviewRecord,
  STANDARD_SHIPPING_FEE,
  formatINR,
  getProductGalleryMeta,
  isProductTryOnEligible,
} from '../types';
import {
  getInitialSelectedAttributes,
  getOptionValueStatus,
  hasSizeGuideContent,
  resolveProductVariantState,
} from '../lib/variants';
import { ResilientImage } from './ResilientImage';
import { PaymentTrustStrip } from './PaymentTrustStrip';
import { PaymentMethodsBanner } from './PaymentMethodsBanner';
import { SizeGuideModal } from './SizeGuideModal';
import { TrustConversionStrip } from './TrustConversionStrip';

export interface VariantAddPayload {
  variantId?: string;
  variantSku?: string;
  variantLabel?: string;
  selectedAttributes?: Record<string, string>;
  unitPrice?: number;
  image?: string;
  stockQty?: number;
}

interface ProductDetailModalProps {
  product: Product | null;
  allProducts?: Product[];
  recentlyViewedIds?: string[];
  contactPhone: string;
  enabledPaymentMethods?: RazorpayPaymentMethodKey[];
  user?: User | null;
  onSignIn?: () => void;
  initialReviewOrder?: string;
  initialReviewName?: string;
  wishlisted: boolean;
  onToggleWishlist: (productId: string) => void;
  onSelectProduct?: (product: Product) => void;
  onOpenPolicy?: (tab: PolicyTab) => void;
  onClose: () => void;
  onAddToBag: (
    product: Product,
    finish: string,
    quantity: number,
    variantInfo?: VariantAddPayload
  ) => void;
  onBookNow: (
    product: Product,
    finish: string,
    quantity: number,
    variantInfo?: VariantAddPayload
  ) => void;
  onTryLive?: (product: Product) => void;
}

const METRO_PREFIXES = new Set([
  '110', '400', '560', '600', '500', '700', '411', '380', '160', '143', '302',
]);

export function ProductDetailModal({
  product,
  allProducts = [],
  recentlyViewedIds = [],
  contactPhone,
  enabledPaymentMethods = [],
  user = null,
  onSignIn,
  initialReviewOrder,
  initialReviewName,
  wishlisted,
  onToggleWishlist,
  onSelectProduct,
  onOpenPolicy,
  onClose,
  onAddToBag,
  onBookNow,
  onTryLive,
}: ProductDetailModalProps) {
  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [zoomScale, setZoomScale] = useState(1);
  const [pinInput, setPinInput] = useState('');
  const [pinNote, setPinNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const [selectionWarning, setSelectionWarning] = useState('');
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);

  // Scalable product review state
  const [productReviews, setProductReviews] = useState<ReviewRecord[]>([]);
  const [serverMetrics, setServerMetrics] = useState<ReviewMetrics>({
    totalCount: 0,
    averageRating: 0,
    verifiedCount: 0,
    distribution: [5, 4, 3, 2, 1].map((star) => ({ star, count: 0, pct: 0 })),
  });
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const [loadingMoreReviews, setLoadingMoreReviews] = useState(false);
  const [hasMoreReviews, setHasMoreReviews] = useState(false);
  const [reviewsCursor, setReviewsCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [usedFallbackPagination, setUsedFallbackPagination] = useState(false);

  const [reviewSort, setReviewSort] = useState<ReviewSortOption>('recent');
  const [ratingFilter, setRatingFilter] = useState<number | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [withPhotosOnly, setWithPhotosOnly] = useState(false);
  const [languageFilter, setLanguageFilter] = useState<ReviewLanguage | 'all'>('all');
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);

  const [votedReviewIds, setVotedReviewIds] = useState<Set<string>>(() => getHelpfulVotedIds());
  const [reportedReviewIds, setReportedReviewIds] = useState<Set<string>>(() =>
    getReportedReviewIds()
  );
  const [reportingReviewId, setReportingReviewId] = useState<string | null>(null);
  const [devPreviewVotes, setDevPreviewVotes] = useState<Record<string, number>>({});
  const [devSampleMode, setDevSampleMode] = useState(false);

  // Write a Product Review state
  const [writeReviewOpen, setWriteReviewOpen] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [newAuthor, setNewAuthor] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newComment, setNewComment] = useState('');
  const [newMediaUrls, setNewMediaUrls] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');
  const [rewardClaimed, setRewardClaimed] = useState<{
    code: string;
    discountPercent: number;
    expiresAtIso: string;
  } | null>(null);
  const [rewardCopied, setRewardCopied] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);

  // Order lookup verification for genuine Verified Buyer badge inside PDP
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyOrderNum, setVerifyOrderNum] = useState('');
  const [verifyPhone, setVerifyPhone] = useState('');
  const [verifyingOrder, setVerifyingOrder] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [verifiedOrderMatch, setVerifiedOrderMatch] = useState<{
    orderId: string;
    orderNumber: string;
    orderLookupKey: string;
    productIds: string[];
    customerName: string;
  } | null>(null);

  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef(1);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const variantSectionRef = useRef<HTMLDivElement>(null);
  const reviewFileRef = useRef<HTMLInputElement>(null);
  const pdpPhotoCarouselRef = useRef<HTMLDivElement>(null);
  const reviewsSectionRef = useRef<HTMLElement>(null);

  const galleryMeta = useMemo(() => {
    if (!product) return [];
    try {
      const base = getProductGalleryMeta(product);
      const seen = new Set(base.map((m) => m.url));
      const extras: typeof base = [];
      const variants = Array.isArray(product.variants) ? product.variants : [];
      for (const v of variants) {
        if (v?.imageUrl && !seen.has(v.imageUrl)) {
          seen.add(v.imageUrl);
          extras.push({ url: v.imageUrl, type: 'main', alt: `${product.name} variant` });
        }
      }
      const variantOptions = Array.isArray(product.variantOptions) ? product.variantOptions : [];
      for (const g of variantOptions) {
        const values = Array.isArray(g?.values) ? g.values : [];
        for (const opt of values) {
          if (opt?.imageUrl && !seen.has(opt.imageUrl)) {
            seen.add(opt.imageUrl);
            extras.push({ url: opt.imageUrl, type: 'main', alt: `${product.name} — ${opt.label}` });
          }
        }
      }
      return [...base, ...extras];
    } catch {
      return [{ url: product.image, type: 'main' as const, alt: product.name }];
    }
  }, [product]);

  useEffect(() => {
    if (user?.displayName && !newAuthor) {
      setNewAuthor(
        user.displayName.replace(/[^a-zA-Z.\s]/g, '').replace(/\s{2,}/g, ' ').trim()
      );
    }
  }, [user, newAuthor]);

  useEffect(() => {
    const locals = readLocalGuestOrders();
    if (locals.length > 0 && !verifyOrderNum && !verifyPhone) {
      setVerifyOrderNum(locals[0].orderNumber);
      setVerifyPhone(locals[0].phone10);
    }
  }, [verifyOrderNum, verifyPhone]);

  useEffect(() => {
    if (product) {
      try {
        setSelectedAttributes(getInitialSelectedAttributes(product));
      } catch {
        setSelectedAttributes({});
      }
      setQuantity(1);
      setActiveImageIdx(0);
      setZoomScale(1);
      setPinNote('');
      setCopied(false);
      setJustAdded(false);
      setSelectionWarning('');
      setSizeGuideOpen(false);
      setRatingFilter(null);
      setVerifiedOnly(false);
      setWithPhotosOnly(false);
      setLanguageFilter('all');
      setSelectedTopicId(null);
      setNewTitle('');
      setNewComment('');
      setNewMediaUrls([]);
      setReviewError('');
      setReviewSuccess('');
      setRewardClaimed(null);
      setRewardCopied(false);
      setReportingReviewId(null);

      if (initialReviewOrder || initialReviewName) {
        if (initialReviewOrder) {
          setVerifyOrderNum(initialReviewOrder.toUpperCase());
          setVerifyOpen(true);
        }
        if (initialReviewName) {
          const cleanCust = initialReviewName
            .replace(/[^a-zA-Z.\s]/g, '')
            .replace(/\s{2,}/g, ' ')
            .trim();
          if (cleanCust.length >= 2) setNewAuthor(cleanCust);
        }
        setWriteReviewOpen(true);
        window.setTimeout(() => {
          reviewsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 220);
      } else {
        setWriteReviewOpen(false);
        try {
          scrollContainerRef.current?.scrollTo({ top: 0 });
        } catch {
          // Safe fallback for browsers/environments
        }
      }
    }
  }, [product, initialReviewOrder, initialReviewName]);

  const loadProductReviewsData = useCallback(async () => {
    if (!product) return;
    setReviewsLoaded(false);
    try {
      const [metricsRes, pageRes] = await Promise.all([
        fetchReviewMetricsFromServer(product.id),
        fetchReviewPage({
          productId: product.id,
          ratingFilter,
          verifiedOnly,
          languageFilter,
          sortBy: reviewSort,
          pageSize: 6,
          includeHidden: false,
        }),
      ]);
      setServerMetrics(metricsRes);
      setProductReviews(pageRes.items);
      setReviewsCursor(pageRes.lastDoc);
      setHasMoreReviews(pageRes.hasMore);
      setUsedFallbackPagination(Boolean(pageRes.usedFallbackSort));
    } catch {
      setProductReviews([]);
    } finally {
      setReviewsLoaded(true);
    }
  }, [product, ratingFilter, verifiedOnly, languageFilter, reviewSort]);

  useEffect(() => {
    if (!product) return;
    void loadProductReviewsData();
  }, [product, loadProductReviewsData]);

  const variantState = useMemo(() => {
    if (!product) return null;
    try {
      return resolveProductVariantState(product, selectedAttributes);
    } catch {
      return {
        hasExplicitVariants: false,
        optionGroups: [],
        visibleOptionGroups: [],
        requiresSelection: false,
        missingOptionNames: [],
        selectedVariant: null,
        effectivePrice: product.price || 0,
        effectiveCompareAtPrice: product.compareAtPrice,
        effectiveStockQty: product.stockQty,
        effectiveSku: product.sku,
        effectiveImage: product.image,
        effectiveWeightGrams: product.weightGrams || 0,
        effectiveDropLengthMm: product.dropLengthMm || 0,
        isAvailable: true,
        isSoldOut: false,
        variantLabel: product.finishes?.[0]?.label || '',
      };
    }
  }, [product, selectedAttributes]);

  useEffect(() => {
    if (!product || !variantState) return;
    const targetUrl = variantState.effectiveImage;
    if (!targetUrl) return;
    const idx = galleryMeta.findIndex((m) => m.url === targetUrl);
    if (idx >= 0 && idx !== activeImageIdx) {
      setActiveImageIdx(idx);
      setZoomScale(1);
    }
  }, [variantState?.selectedVariant?.id, variantState?.effectiveImage, galleryMeta, activeImageIdx]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (sizeGuideOpen) setSizeGuideOpen(false);
        else if (zoomScale > 1) setZoomScale(1);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, zoomScale, sizeGuideOpen, onClose]);

  const related = useMemo(() => {
    if (!product || !Array.isArray(allProducts) || allProducts.length <= 1) {
      return { similar: [], youMayAlsoLike: [], paired: [], recent: [] };
    }
    const others = allProducts.filter((p) => p && p.id !== product.id);
    const similar = others.filter((p) => p.category === product.category).slice(0, 3);
    const similarIds = new Set(similar.map((p) => p.id));
    const youMayAlsoLike = others.filter((p) => !similarIds.has(p.id)).slice(0, 4);
    const paired = others.filter((p) => p.category !== product.category).slice(0, 2);
    const recent = (recentlyViewedIds || [])
      .filter((id) => id !== product.id)
      .map((id) => allProducts.find((p) => p && p.id === id))
      .filter((p): p is Product => Boolean(p))
      .slice(0, 4);
    return { similar, youMayAlsoLike, paired, recent };
  }, [product, allProducts, recentlyViewedIds]);

  const isShowingDevPreview = Boolean(import.meta.env?.DEV && devSampleMode);

  const activeSourceReviews = useMemo(() => {
    if (!product) return [];
    if (isShowingDevPreview) {
      return getDevSampleReviews(allProducts, product);
    }
    return productReviews;
  }, [product, isShowingDevPreview, allProducts, productReviews]);

  const effectiveMetrics: ReviewMetrics = useMemo(() => {
    if (isShowingDevPreview) {
      return computeMetricsFromLoadedReviews(activeSourceReviews);
    }
    return serverMetrics;
  }, [isShowingDevPreview, activeSourceReviews, serverMetrics]);

  const reviewCount = effectiveMetrics.totalCount;
  const averageRating = effectiveMetrics.averageRating;

  const themeSummary = useMemo(() => {
    return analyzeReviewThemes(activeSourceReviews);
  }, [activeSourceReviews]);

  const selectedTopicKeywords = useMemo(() => {
    if (!selectedTopicId) return null;
    const found = themeSummary.topics.find((t) => t.id === selectedTopicId);
    return found ? found.keywords : null;
  }, [selectedTopicId, themeSummary.topics]);

  const filteredSortedReviews = useMemo(() => {
    return sortAndFilterReviewsInMemory(activeSourceReviews, {
      productId: product?.id,
      ratingFilter,
      verifiedOnly,
      withPhotosOnly,
      languageFilter,
      topicKeywords: selectedTopicKeywords,
      sortBy: reviewSort,
    });
  }, [
    activeSourceReviews,
    product?.id,
    ratingFilter,
    verifiedOnly,
    withPhotosOnly,
    languageFilter,
    selectedTopicKeywords,
    reviewSort,
  ]);

  const customerPhotoItems = useMemo(() => {
    const out: Array<{ key: string; url: string; review: ReviewRecord }> = [];
    for (const r of activeSourceReviews || []) {
      const urls = getReviewMediaUrls(r);
      urls.forEach((url, idx) => {
        out.push({ key: `${r.id}_${idx}`, url, review: r });
      });
    }
    return out;
  }, [activeSourceReviews]);

  if (!product || !variantState) return null;

  const activeMedia = galleryMeta[activeImageIdx] || {
    url: variantState.effectiveImage || product.image,
    type: 'main' as const,
    alt: product.imageAlt,
  };

  const stockQty = variantState.effectiveStockQty ?? 12;
  const isSoldOut = variantState.isSoldOut;
  const needsSelection = variantState.requiresSelection;
  const isUnavailableCombo =
    variantState.hasExplicitVariants &&
    !needsSelection &&
    (!variantState.selectedVariant || !variantState.isAvailable);
  const maxSelectable = Math.max(1, Math.min(10, stockQty));
  const clampedQty = Math.min(quantity, maxSelectable);

  const effectivePrice = Math.max(0, variantState.effectivePrice || product.price || 0);
  const effectiveCompareAt = variantState.effectiveCompareAtPrice;
  const savingsPct =
    typeof effectiveCompareAt === 'number' &&
    effectiveCompareAt > effectivePrice &&
    effectiveCompareAt > 0
      ? Math.round(((effectiveCompareAt - effectivePrice) / effectiveCompareAt) * 100)
      : 0;

  const lineSubtotal = effectivePrice * clampedQty;
  const estimatedShipping =
    lineSubtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;

  const showSizeGuide = hasSizeGuideContent(product);

  const displayFinish =
    variantState.variantLabel ||
    selectedAttributes['finish'] ||
    product.finishes?.[0]?.label ||
    'Standard';

  const buildVariantPayload = (): VariantAddPayload | undefined => {
    if (!variantState.hasExplicitVariants && !variantState.variantLabel) {
      return undefined;
    }
    return {
      variantId: variantState.selectedVariant?.id,
      variantSku: variantState.effectiveSku,
      variantLabel: variantState.variantLabel || displayFinish,
      selectedAttributes: { ...selectedAttributes },
      unitPrice: effectivePrice,
      image: variantState.effectiveImage,
      stockQty: variantState.effectiveStockQty,
    };
  };

  const handleSelectOption = (groupId: string, value: string) => {
    setSelectionWarning('');
    setSelectedAttributes((prev) => {
      const next = { ...prev, [groupId]: value };
      if (variantState.hasExplicitVariants) {
        const variants = product.variants || [];
        const exactStillValid = variants.some((v) =>
          Object.entries(next).every(([k, val]) => !val || v.attributes[k] === val)
        );
        if (!exactStillValid) {
          const bestMatch =
            variants.find((v) => v.attributes[groupId] === value && v.available !== false && v.stockQty > 0) ||
            variants.find((v) => v.attributes[groupId] === value);
          if (bestMatch) {
            return { ...bestMatch.attributes };
          }
        }
      }
      return next;
    });
    setQuantity(1);
  };

  const ensureReadyForPurchase = (): boolean => {
    if (needsSelection) {
      setSelectionWarning(`Please select ${variantState.missingOptionNames.join(' and ')} to continue.`);
      variantSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    if (isUnavailableCombo) {
      setSelectionWarning('This combination is currently unavailable. Please choose another option.');
      return false;
    }
    if (isSoldOut) return false;
    return true;
  };

  const handleAddClick = () => {
    if (!ensureReadyForPurchase()) return;
    onAddToBag(product, displayFinish, clampedQty, buildVariantPayload());
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 2200);
  };

  const handleBuyNowClick = () => {
    if (!ensureReadyForPurchase()) return;
    onBookNow(product, displayFinish, clampedQty, buildVariantPayload());
    onClose();
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartScaleRef.current = zoomScale;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartDistRef.current;
      const next = Math.max(1, Math.min(2.6, pinchStartScaleRef.current * ratio));
      setZoomScale(next);
    }
  };

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null;
  };

  const handleCheckPin = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = pinInput.replace(/\D/g, '');
    if (!/^[1-9][0-9]{5}$/.test(digits)) {
      setPinNote('Enter a valid 6-digit Indian PIN code.');
      return;
    }
    const matches = findBuiltinByPin(digits);
    const isMetro = METRO_PREFIXES.has(digits.slice(0, 3));
    const windowLabel = isMetro ? '2–4 business days' : '4–7 business days';
    if (matches.length > 0) {
      setPinNote(
        `Estimated delivery to ${matches[0].city}, ${matches[0].state}: ${windowLabel} (subject to courier serviceability).`
      );
    } else {
      setPinNote(
        `Standard Pan-India dispatch (PIN ${digits}): est. ${windowLabel}. Final confirmation at checkout.`
      );
    }
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#product/${product.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const handleVerifyOrderPurchase = async () => {
    setVerifyError('');
    setVerifiedOrderMatch(null);
    const cleanOrder = verifyOrderNum.trim().toUpperCase();
    let digits = verifyPhone.replace(/\D/g, '');
    if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(2);
    const phone10 = digits.slice(0, 10);

    if (!BLUEPRINT_LIMITS.orderNumberRegex.test(cleanOrder)) {
      setVerifyError('Order ID must follow the format BC-123456.');
      return;
    }
    if (phone10.length !== 10) {
      setVerifyError('Enter the 10-digit mobile number used on your order.');
      return;
    }

    setVerifyingOrder(true);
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
          `Your order is currently "${data.status.replace(/_/g, ' ')}". Verified Buyer reviews unlock once delivered.`
        );
        return;
      }
      const productIds = Array.from(new Set(data.items.map((i) => i.productId)));
      if (!productIds.includes(product.id)) {
        setVerifyError(`Order ${data.orderNumber} does not include ${product.name}.`);
        return;
      }
      setVerifiedOrderMatch({
        orderId: data.orderId,
        orderNumber: data.orderNumber,
        orderLookupKey: lookupKey,
        productIds,
        customerName: data.customerName,
      });
      if (!newAuthor.trim() && data.customerName) {
        const cleanCust = data.customerName
          .replace(/[^a-zA-Z.\s]/g, '')
          .replace(/\s{2,}/g, ' ')
          .trim();
        if (cleanCust.length >= 2) setNewAuthor(cleanCust);
      }
      if (!newCity.trim() && data.city) {
        setNewCity(data.city.trim().slice(0, BLUEPRINT_LIMITS.reviewCityMax));
      }
    } catch {
      setVerifyError('Could not verify your order right now.');
    } finally {
      setVerifyingOrder(false);
    }
  };

  const selectedProductIsVerified = Boolean(
    verifiedOrderMatch && verifiedOrderMatch.productIds.includes(product.id)
  );

  const handleLoadMoreReviews = async () => {
    if (!hasMoreReviews || loadingMoreReviews || !reviewsCursor) return;
    setLoadingMoreReviews(true);
    try {
      const next = await fetchReviewPage({
        productId: product.id,
        ratingFilter,
        verifiedOnly,
        languageFilter,
        sortBy: reviewSort,
        pageSize: 6,
        cursor: reviewsCursor,
        includeHidden: false,
      });
      setProductReviews((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        const merged = [...prev];
        for (const item of next.items) {
          if (!seen.has(item.id)) merged.push(item);
        }
        return merged;
      });
      setReviewsCursor(next.lastDoc);
      setHasMoreReviews(next.hasMore);
    } catch (err) {
      console.error('Could not load additional reviews:', err);
    } finally {
      setLoadingMoreReviews(false);
    }
  };

  const handleHelpfulVote = async (rev: ReviewRecord) => {
    if (votedReviewIds.has(rev.id)) return;
    if (rev.isSamplePreview) {
      markHelpfulVotedLocally(rev.id);
      setVotedReviewIds(getHelpfulVotedIds());
      setDevPreviewVotes((prev) => ({ ...prev, [rev.id]: (prev[rev.id] || 0) + 1 }));
      return;
    }
    markHelpfulVotedLocally(rev.id);
    setVotedReviewIds(getHelpfulVotedIds());
    setProductReviews((prev) =>
      prev.map((r) =>
        r.id === rev.id ? { ...r, helpfulCount: (Number(r.helpfulCount) || 0) + 1 } : r
      )
    );
    await incrementReviewHelpfulVote(rev.id);
  };

  const handleReportReview = async (rev: ReviewRecord, reason: string) => {
    if (rev.isSamplePreview || reportedReviewIds.has(rev.id)) return;
    setReportingReviewId(null);
    await submitReviewReport(rev.id, reason);
    setReportedReviewIds(getReportedReviewIds());
    setProductReviews((prev) =>
      prev.map((r) =>
        r.id === rev.id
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

  const handleReviewPhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setReviewError('');
    const remainingSlots = 4 - newMediaUrls.length;
    if (remainingSlots <= 0) {
      setReviewError('Maximum 4 photos can be attached to a review.');
      return;
    }
    const queue = Array.from(files).slice(0, remainingSlots);
    for (const file of queue) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setReviewError('Please upload JPG, PNG, or WebP photos only.');
        return;
      }
      if (file.size > 3 * 1024 * 1024) {
        setReviewError('Each photo must be under 3 MB.');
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
          reader.onerror = () => reject(new Error('Failed to read file'));
          reader.readAsDataURL(file);
        });
        const res = await fetch('/api/uploads/image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl }),
        });
        const json = (await res.json()) as { url?: string; error?: string };
        if (!res.ok || !json.url) {
          setReviewError(json.error || 'Could not upload photo.');
          continue;
        }
        uploaded.push(json.url);
      }
      if (uploaded.length > 0) {
        setNewMediaUrls((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 4));
      }
    } catch {
      setReviewError('Could not upload photo right now.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePublishReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    setReviewSuccess('');

    if (!selectedProductIsVerified && !user) {
      if (onSignIn) {
        onSignIn();
      } else {
        setReviewError('Please verify your delivered order above or sign in to submit a review.');
      }
      return;
    }

    const validation = validateReviewSubmission({
      authorName: newAuthor,
      title: newTitle,
      comment: newComment,
      city: newCity,
      requireCooldownCheck: !selectedProductIsVerified,
    });
    if (!validation.ok) {
      setReviewError(validation.error);
      return;
    }

    const cleanName = newAuthor.trim();
    const cleanTitle = newTitle.trim();
    const cleanComment = newComment.trim();
    const cleanCity = newCity.trim();

    if (
      isDuplicateReviewText(
        cleanComment,
        productReviews.map((r) => r.comment)
      )
    ) {
      setReviewError('A very similar review was already submitted recently.');
      return;
    }

    const holdCheck = assessReviewContent({ title: cleanTitle, comment: cleanComment });
    const detectedLanguage = detectReviewLanguage(`${cleanTitle} ${cleanComment}`.trim());

    setSubmittingReview(true);
    setRewardClaimed(null);
    setRewardCopied(false);
    try {
      if (selectedProductIsVerified && verifiedOrderMatch) {
        const reviewDocId = `${verifiedOrderMatch.orderLookupKey}_${product.id}`;
        const existingSnap = await getDoc(doc(db, 'reviews', reviewDocId));
        if (existingSnap.exists()) {
          setReviewError(
            `You have already submitted a Verified Buyer review for ${product.name} on order ${verifiedOrderMatch.orderNumber}.`
          );
          return;
        }

        const modStatus: ReviewModerationStatus = holdCheck.holdForModeration
          ? 'pending'
          : 'approved';
        const mediaModStatus =
          newMediaUrls.length > 0 ? (holdCheck.holdForModeration ? 'pending' : 'approved') : 'none';

        const payload: Record<string, unknown> = {
          customerId: user ? user.uid : `guest_${verifiedOrderMatch.orderNumber}`,
          authorUid: user ? user.uid : 'guest',
          authorName: cleanName,
          productId: product.id,
          productName: product.name,
          orderId: verifiedOrderMatch.orderId,
          orderNumber: verifiedOrderMatch.orderNumber,
          orderLookupKey: verifiedOrderMatch.orderLookupKey,
          rating: Math.round(newRating),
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
        if (newMediaUrls.length > 0) {
          payload.mediaUrls = newMediaUrls;
          payload.photoUrl = newMediaUrls[0];
        }

        await setDoc(doc(db, 'reviews', reviewDocId), payload);

        const reward = await claimReviewGratitudeReward({
          orderNumber: verifiedOrderMatch.orderNumber,
          orderLookupKey: verifiedOrderMatch.orderLookupKey,
          customerUid: user ? user.uid : `guest_${verifiedOrderMatch.orderNumber}`,
          customerName: cleanName,
          reviewId: reviewDocId,
        });
        if (reward) {
          setRewardClaimed(reward);
        }

        if (modStatus === 'approved') {
          const optimistic: ReviewRecord = {
            id: reviewDocId,
            customerId: user ? user.uid : `guest_${verifiedOrderMatch.orderNumber}`,
            authorUid: user ? user.uid : 'guest',
            authorName: cleanName,
            productId: product.id,
            productName: product.name,
            orderId: verifiedOrderMatch.orderId,
            orderNumber: verifiedOrderMatch.orderNumber,
            orderLookupKey: verifiedOrderMatch.orderLookupKey,
            rating: Math.round(newRating),
            title: cleanTitle || undefined,
            comment: cleanComment,
            reviewLanguage: detectedLanguage,
            city: cleanCity || undefined,
            photoUrl: newMediaUrls[0] || undefined,
            mediaUrls: newMediaUrls.length > 0 ? newMediaUrls : undefined,
            mediaModerationStatus: mediaModStatus,
            moderationStatus: modStatus,
            rewardCouponCode: reward?.code,
            verifiedBuyer: true,
            helpfulCount: 0,
            reportedCount: 0,
            hidden: false,
            createdAt: null,
          };
          setProductReviews((prev) => [optimistic, ...prev]);
          setReviewSuccess('Thank you! Your Verified Buyer review has been published.');
        } else {
          setReviewSuccess(
            'Thank you! Your Verified Buyer review is queued for quick moderation review before publishing.'
          );
        }

        setNewTitle('');
        setNewComment('');
        setNewMediaUrls([]);
        setNewRating(5);
        void fetchReviewMetricsFromServer(product.id).then(setServerMetrics);
      } else {
        const mediaModStatus = newMediaUrls.length > 0 ? 'pending' : 'none';
        const payload: Record<string, unknown> = {
          customerId: user!.uid,
          authorUid: user!.uid,
          authorName: cleanName,
          productId: product.id,
          productName: product.name,
          rating: Math.round(newRating),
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
        if (newMediaUrls.length > 0) {
          payload.mediaUrls = newMediaUrls;
          payload.photoUrl = newMediaUrls[0];
        }

        await addDoc(collection(db, 'reviews'), payload);
        recordReviewSubmitCooldown();
        setNewTitle('');
        setNewComment('');
        setNewMediaUrls([]);
        setNewRating(5);
        setReviewSuccess(
          'Thank you! Your review has been received and will appear publicly after moderation approval.'
        );
      }
    } catch (err) {
      setReviewError('Could not submit review right now.');
      handleFirestoreError(err, OperationType.CREATE, 'reviews');
    } finally {
      setSubmittingReview(false);
    }
  };

  const whatsappUrl = buildWhatsAppUrl(
    contactPhone,
    `Hello Bawa & Co., I'm interested in "${product.name}"${variantState.effectiveSku ? ` (SKU: ${variantState.effectiveSku})` : ''}${displayFinish ? ` — ${displayFinish}` : ''} priced at ${formatINR(effectivePrice)}. Could you share more details?`
  );

  const materialRows = [
    { label: 'Material Composition', value: product?.material },
    { label: 'Base Metal', value: product?.baseMetal || '' },
    { label: 'Finish / Plating', value: product?.finishType || '' },
    { label: 'Stone Type', value: product?.stoneType || '' },
    { label: 'Colour Tone', value: product?.color || '' },
    { label: 'Closure / Backing', value: product?.closureType || '' },
  ].filter((r) => Boolean(r.value && String(r.value).trim()));

  const dimensionRows = [
    { label: 'SKU', value: variantState?.effectiveSku || '' },
    { label: 'Pair Weight', value: typeof variantState?.effectiveWeightGrams === 'number' && variantState.effectiveWeightGrams > 0 ? `${variantState.effectiveWeightGrams} g` : '' },
    { label: 'Drop Length', value: typeof variantState?.effectiveDropLengthMm === 'number' && variantState.effectiveDropLengthMm > 0 ? `${variantState.effectiveDropLengthMm} mm (${(variantState.effectiveDropLengthMm / 10).toFixed(1)} cm)` : '' },
    { label: 'Width', value: typeof product?.widthMm === 'number' && product.widthMm > 0 ? `${product.widthMm} mm` : '' },
    { label: 'Category', value: product?.category },
    { label: 'Country of Origin', value: product?.countryOfOrigin || 'India' },
    { label: 'Occasions', value: product?.occasions || 'Weddings, Festivities, Heirloom Gifting' },
  ].filter((r) => Boolean(r.value && String(r.value).trim()));

  const renderDiscoveryRow = (title: string, items: Product[], subtitle?: string) => {
    if (!onSelectProduct || !Array.isArray(items) || items.length === 0) return null;
    return (
      <div className="space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-serif text-xl sm:text-2xl text-[#141311]">{title}</h3>
          {subtitle && <span className="text-[11px] text-[#5A554E]">{subtitle}</span>}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectProduct(item)}
              className="group text-left space-y-2 cursor-pointer"
            >
              <div className="aspect-[4/5] bg-[#EFEDE7] overflow-hidden border border-[#DDD8CF]">
                <ResilientImage
                  src={item.image}
                  alt={item.imageAlt || item.name}
                  loading="lazy"
                  decoding="async"
                  fallbackLabel={item.name}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              </div>
              <p className="font-serif text-sm text-[#141311] leading-snug line-clamp-1 group-hover:text-[#8A6D3B] transition-colors">
                {item.name}
              </p>
              <p className="text-xs text-[#5A554E] tabular-nums">{formatINR(item.price)}</p>
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/70 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-modal-title"
      onClick={onClose}
    >
      <div
        ref={scrollContainerRef}
        className="relative w-full max-w-7xl h-full sm:h-auto sm:max-h-[94vh] overflow-y-auto bg-[#F8F6F1] border-0 sm:border border-[#DDD8CF] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Sticky Bar */}
        <div className="sticky top-0 z-30 flex items-center justify-between px-6 py-3.5 bg-[#F8F6F1]/96 backdrop-blur-sm border-b border-[#DDD8CF]">
          <div className="flex items-center gap-3">
            <span className="font-serif text-base tracking-wide text-[#141311]">Bawa &amp; Co.</span>
            <span className="text-[10px] uppercase tracking-[0.2em] text-[#8A6D3B] hidden sm:inline">
              Maison Aurelle PDP
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="Copy product link"
              className="w-9 h-9 flex items-center justify-center bg-[#FFFFFF] text-[#141311] border border-[#DDD8CF] hover:border-[#8A6D3B] transition-colors cursor-pointer"
              title="Copy product link"
            >
              {copied ? <Check className="w-4 h-4 text-[#2B5D3A]" /> : <Share2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onToggleWishlist(product.id)}
              aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
              aria-pressed={wishlisted}
              className="w-9 h-9 flex items-center justify-center bg-[#FFFFFF] text-[#141311] border border-[#DDD8CF] hover:border-[#8A6D3B] transition-colors cursor-pointer"
            >
              <Heart className={`w-4 h-4 ${wishlisted ? 'fill-[#5C1D24] text-[#5C1D24]' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close product details"
              className="w-9 h-9 flex items-center justify-center bg-[#FFFFFF] text-[#141311] border border-[#DDD8CF] hover:bg-[#EFEDE7] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3-Column Amazon-Inspired Luxury Architecture */}
        <div className="grid grid-cols-1 lg:grid-cols-12 items-start">
          
          {/* COLUMN 1: LEFT IMAGE GALLERY (~35%) */}
          <div className="lg:col-span-4 bg-[#EFEDE7] flex flex-col border-b lg:border-b-0 lg:border-r border-[#DDD8CF] p-4 sm:p-6 sticky top-16">
            <div
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className="relative aspect-[4/5] w-full overflow-hidden select-none touch-pan-y bg-[#FFFFFF] border border-[#DDD8CF]"
            >
              <button
                type="button"
                onClick={() => setZoomScale((s) => (s > 1 ? 1 : 1.75))}
                aria-label={zoomScale > 1 ? 'Reset zoom' : 'Zoom product photo'}
                className="w-full h-full block cursor-zoom-in"
              >
                <ResilientImage
                  src={activeMedia.url}
                  alt={
                    activeMedia.alt ||
                    `${product.name} — ${IMAGE_TYPE_LABELS[activeMedia.type] || 'Studio Front'}`
                  }
                  loading="eager"
                  decoding="async"
                  fallbackLabel={product.name}
                  className={`w-full h-full object-cover transition-transform duration-300 ${
                    zoomScale > 1 ? 'cursor-zoom-out' : ''
                  }`}
                  style={{ transform: `scale(${zoomScale})` }}
                />
              </button>

              <span className="absolute top-3 left-3 px-2.5 py-1 bg-[#F8F6F1]/92 border border-[#DDD8CF] text-[10px] uppercase tracking-[0.12em] text-[#141311]">
                {IMAGE_TYPE_LABELS[activeMedia.type] || 'Studio Front'}
              </span>

              <button
                type="button"
                onClick={() => setZoomScale((s) => (s > 1 ? 1 : 1.75))}
                className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#F8F6F1]/92 border border-[#DDD8CF] text-[10px] uppercase tracking-[0.12em] text-[#141311] cursor-pointer"
              >
                {zoomScale > 1 ? (
                  <>
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    Reset ({zoomScale.toFixed(1)}×)
                  </>
                ) : (
                  <>
                    <ZoomIn className="w-3 h-3" aria-hidden="true" />
                    Zoom View
                  </>
                )}
              </button>
            </div>

            {/* Vertical / Horizontal Thumbnail Gallery */}
            {galleryMeta.length > 1 && (
              <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
                {galleryMeta.map((media, idx) => {
                  const active = idx === activeImageIdx;
                  return (
                    <button
                      key={`${media.url}-${idx}`}
                      type="button"
                      onClick={() => {
                        setActiveImageIdx(idx);
                        setZoomScale(1);
                      }}
                      className={`shrink-0 flex flex-col items-center gap-1 cursor-pointer ${
                        active ? 'opacity-100' : 'opacity-60 hover:opacity-100'
                      }`}
                      aria-label={`View ${IMAGE_TYPE_LABELS[media.type] || 'Studio Front'}`}
                    >
                      <div
                        className={`w-14 h-18 overflow-hidden border transition-colors bg-[#FFFFFF] ${
                          active ? 'border-[#8A6D3B] ring-1 ring-[#8A6D3B]' : 'border-[#DDD8CF]'
                        }`}
                      >
                        <ResilientImage
                          src={media.url}
                          alt={IMAGE_TYPE_LABELS[media.type] || product.name}
                          loading="lazy"
                          decoding="async"
                          fallbackLabel=""
                          className="w-full h-full object-cover object-top"
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* COLUMN 2: MIDDLE INFORMATION COLUMN (~45%) */}
          <div className="lg:col-span-5 p-6 sm:p-8 space-y-6 border-b lg:border-b-0 lg:border-r border-[#DDD8CF] bg-[#F8F6F1]">
            <div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-1">
                Bawa &amp; Co. · Maison Aurelle
              </p>
              <h1
                id="pdp-modal-title"
                className="font-serif text-3xl sm:text-4xl text-[#141311] leading-[1.15] mb-2"
              >
                {product.name}
              </h1>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5A554E] mb-4">
                {reviewCount > 0 && averageRating > 0 && (
                  <a
                    href="#amazon-customer-reviews-section"
                    className="inline-flex items-center gap-1.5 text-[#141311] font-medium hover:text-[#8A6D3B] transition-colors"
                  >
                    <div className="flex items-center gap-0.5" aria-hidden="true">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`w-3.5 h-3.5 ${
                            n <= Math.round(averageRating)
                              ? 'fill-[#D4AF37] text-[#D4AF37]'
                              : 'text-[#DDD8CF]'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="tabular-nums font-semibold">{averageRating.toFixed(1)}</span>
                    <span className="text-[#5A554E] font-normal tabular-nums">
                      ({formatReviewCountIndian(reviewCount)}{' '}
                      {reviewCount === 1 ? 'review' : 'reviews'})
                    </span>
                  </a>
                )}
                <span>Category: {product.category}</span>
                {variantState.effectiveSku && <span>SKU: {variantState.effectiveSku}</span>}
              </div>

              {/* Brand Tradition Quote */}
              <div className="my-4 p-4 bg-[#FFFFFF] border-l-2 border-[#8A6D3B] border-y border-r border-[#DDD8CF] flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-[#8A6D3B] shrink-0 mt-0.5" />
                <div>
                  <p className="font-serif text-sm italic text-[#141311]">
                    &ldquo;Not Just Jewellery. A Piece of Tradition.&rdquo;
                  </p>
                  <p className="text-[11px] text-[#5A554E] mt-0.5">
                    Hand-wired in small artisan batches honoring timeless Indian craftsmanship.
                  </p>
                </div>
              </div>

              <p className="text-sm text-[#5A554E] leading-[1.8] mt-3">
                {product.description}
              </p>
            </div>

            {/* Horizontal Offer Banners */}
            <div className="space-y-2 bg-[#FFFFFF] border border-[#DDD8CF] p-4">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#8A6D3B] font-medium flex items-center gap-1.5">
                <Gift className="w-3.5 h-3.5" />
                <span>Available Offers &amp; Benefits</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#5A554E]">
                <div className="p-2.5 bg-[#F8F6F1] border border-[#DDD8CF]/70">
                  <span className="font-medium text-[#141311] block mb-0.5">Prepaid Benefit</span>
                  Extra ₹100 instant discount on UPI &amp; NetBanking orders.
                </div>
                <div className="p-2.5 bg-[#F8F6F1] border border-[#DDD8CF]/70">
                  <span className="font-medium text-[#141311] block mb-0.5">Complimentary Delivery</span>
                  Free insured Pan-India shipping on orders above ₹1,000.
                </div>
              </div>
            </div>

            {/* Expandable Specification Accordions */}
            <div className="space-y-2 border-t border-[#DDD8CF] pt-4 divide-y divide-[#DDD8CF]">
              <details open className="group py-2.5">
                <summary className="flex items-center justify-between cursor-pointer list-none text-xs uppercase tracking-[0.12em] text-[#141311] font-medium">
                  <span>Product Details &amp; Materials</span>
                  <ChevronDown className="w-4 h-4 text-[#8A6D3B] transition-transform group-open:rotate-180" />
                </summary>
                <dl className="pt-3 divide-y divide-[#DDD8CF]/60 text-xs">
                  {materialRows.map((row) => (
                    <div key={row.label} className="py-2 flex justify-between gap-4">
                      <dt className="text-[#141311] font-medium shrink-0">{row.label}</dt>
                      <dd className="text-[#5A554E] text-right">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              </details>

              <details className="group py-2.5">
                <summary className="flex items-center justify-between cursor-pointer list-none text-xs uppercase tracking-[0.12em] text-[#141311] font-medium">
                  <span>Dimensions, Weight &amp; Scale</span>
                  <ChevronDown className="w-4 h-4 text-[#8A6D3B] transition-transform group-open:rotate-180" />
                </summary>
                <dl className="pt-3 divide-y divide-[#DDD8CF]/60 text-xs">
                  {dimensionRows.map((row) => (
                    <div key={row.label} className="py-2 flex justify-between gap-4">
                      <dt className="text-[#141311] font-medium shrink-0">{row.label}</dt>
                      <dd className="text-[#5A554E] text-right tabular-nums">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              </details>

              <details className="group py-2.5">
                <summary className="flex items-center justify-between cursor-pointer list-none text-xs uppercase tracking-[0.12em] text-[#141311] font-medium">
                  <span>Jewellery Care &amp; Warranty</span>
                  <ChevronDown className="w-4 h-4 text-[#8A6D3B] transition-transform group-open:rotate-180" />
                </summary>
                <p className="pt-3 text-xs text-[#5A554E] leading-relaxed">{product.careNote}</p>
              </details>

              {product.packageContents && product.packageContents.trim() && (
                <details className="group py-2.5">
                  <summary className="flex items-center justify-between cursor-pointer list-none text-xs uppercase tracking-[0.12em] text-[#141311] font-medium">
                    <span>What&rsquo;s In The Box</span>
                    <ChevronDown className="w-4 h-4 text-[#8A6D3B] transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="pt-3 text-xs text-[#5A554E] leading-relaxed">
                    {product.packageContents}
                  </p>
                </details>
              )}
            </div>

            {/* Trust and Service Icons Strip */}
            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-[#DDD8CF] text-center text-xs">
              <div className="p-3 bg-[#FFFFFF] border border-[#DDD8CF]">
                <ShieldCheck className="w-5 h-5 text-[#8A6D3B] mx-auto mb-1.5" />
                <span className="font-medium text-[#141311] block mb-0.5">Secure Payments</span>
                <span className="text-[10px] text-[#5A554E]">Razorpay Encrypted</span>
              </div>
              <div className="p-3 bg-[#FFFFFF] border border-[#DDD8CF]">
                <Truck className="w-5 h-5 text-[#8A6D3B] mx-auto mb-1.5" />
                <span className="font-medium text-[#141311] block mb-0.5">Pan-India Delivery</span>
                <span className="text-[10px] text-[#5A554E]">Insured Transit</span>
              </div>
              <div className="p-3 bg-[#FFFFFF] border border-[#DDD8CF]">
                <Sparkles className="w-5 h-5 text-[#8A6D3B] mx-auto mb-1.5" />
                <span className="font-medium text-[#141311] block mb-0.5">Master Craft</span>
                <span className="text-[10px] text-[#5A554E]">Certified Authenticity</span>
              </div>
            </div>
          </div>

          {/* COLUMN 3: RIGHT STICKY PURCHASE BOX (~20%) */}
          <div className="lg:col-span-3 p-6 sm:p-8 bg-[#FFFFFF] border-l border-[#DDD8CF] sticky top-16 space-y-6">
            <div>
              <div className="flex items-baseline gap-2 tabular-nums mb-1">
                <span className="text-3xl font-medium text-[#141311]">
                  {formatINR(effectivePrice)}
                </span>
                {effectiveCompareAt && effectiveCompareAt > effectivePrice && (
                  <span className="text-xs text-[#767067] line-through">
                    {formatINR(effectiveCompareAt)}
                  </span>
                )}
              </div>
              {savingsPct > 0 && (
                <p className="text-xs font-medium text-[#5C1D24] mb-3">
                  You Save {savingsPct}% ({formatINR((effectiveCompareAt || effectivePrice) - effectivePrice)})
                </p>
              )}

              <p className="text-xs text-[#2B5D3A] font-medium mb-4">
                {isSoldOut ? 'Currently Out of Stock' : stockQty <= 3 ? `Only ${stockQty} units remaining` : 'In Stock · Ready to dispatch'}
              </p>
            </div>

            {/* Variant / Option Selectors in Right Panel */}
            <div ref={variantSectionRef} className="space-y-4 pt-4 border-t border-[#DDD8CF]">
              {(variantState.visibleOptionGroups || []).map((group) => {
                if (!group || !Array.isArray(group.values)) return null;
                const currentVal = selectedAttributes[group.id] || '';
                const isSizeGroup = group.type === 'size';

                return (
                  <div key={group.id} className="space-y-2">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-medium text-[#141311]">
                        {group.name}: <span className="font-normal text-[#5A554E]">{currentVal || 'Select'}</span>
                      </span>
                      {isSizeGroup && showSizeGuide && (
                        <button
                          type="button"
                          onClick={() => setSizeGuideOpen(true)}
                          className="text-[11px] text-[#8A6D3B] underline underline-offset-4 cursor-pointer"
                        >
                          Size Guide
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {group.values.map((opt) => {
                        if (!opt) return null;
                        const active = currentVal === opt.value;
                        const status = getOptionValueStatus(
                          product,
                          group.id,
                          opt.value,
                          selectedAttributes
                        );
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={status.disabled}
                            onClick={() => handleSelectOption(group.id, opt.value)}
                            className={`px-3 py-1.5 text-xs border transition-colors cursor-pointer disabled:opacity-40 ${
                              active
                                ? 'border-[#141311] bg-[#141311] text-[#F8F6F1]'
                                : 'border-[#DDD8CF] bg-[#F8F6F1] text-[#141311] hover:border-[#8A6D3B]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {selectionWarning && (
                <p className="text-xs text-[#8C2D2D] font-medium" role="alert">
                  {selectionWarning}
                </p>
              )}

              {/* Quantity Selector */}
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs font-medium text-[#141311]">Quantity</span>
                <div className="inline-flex items-center border border-[#DDD8CF] bg-[#F8F6F1]">
                  <button
                    type="button"
                    disabled={isSoldOut || isUnavailableCombo}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-8 h-8 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="w-8 text-center text-xs font-medium tabular-nums">
                    {clampedQty}
                  </span>
                  <button
                    type="button"
                    disabled={isSoldOut || isUnavailableCombo || clampedQty >= maxSelectable}
                    onClick={() => setQuantity((q) => Math.min(maxSelectable, q + 1))}
                    className="w-8 h-8 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Purchase Buttons (Champagne Gold Add to Bag + Dark Burgundy Buy Now) */}
            <div className="space-y-3 pt-4 border-t border-[#DDD8CF]">
              {onTryLive && isProductTryOnEligible(product) && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onTryLive(product);
                  }}
                  className="w-full min-h-[44px] py-2.5 px-4 bg-[#5C1D24] text-[#F8F6F1] text-xs tracking-[0.1em] uppercase font-medium hover:bg-[#49151B] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-[#DFD2BE]" />
                  Try On With Camera
                </button>
              )}

              <button
                type="button"
                disabled={isSoldOut || isUnavailableCombo}
                onClick={handleAddClick}
                className="w-full min-h-[46px] py-3 px-4 bg-[#D4AF37] text-[#141311] text-xs tracking-[0.1em] uppercase font-semibold hover:bg-[#C5A028] transition-colors shadow-sm disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                {isSoldOut || isUnavailableCombo ? 'Unavailable' : justAdded ? 'Added to Bag ✓' : 'Add to Bag'}
              </button>

              <button
                type="button"
                disabled={isSoldOut || isUnavailableCombo}
                onClick={handleBuyNowClick}
                className="w-full min-h-[46px] py-3 px-4 bg-[#5C1D24] text-[#F8F6F1] text-xs tracking-[0.1em] uppercase font-semibold hover:bg-[#49151B] transition-colors shadow-sm disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                {isSoldOut || isUnavailableCombo ? 'Sold Out' : 'Proceed to Buy Now'}
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] py-2.5 px-4 border border-[#DDD8CF] bg-[#F8F6F1] text-[#141311] hover:border-[#8A6D3B] text-xs tracking-[0.08em] uppercase font-medium flex items-center justify-center gap-2 transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#8A6D3B]" />
                WhatsApp Concierge
              </a>
            </div>

            {/* Delivery & Pin Code Check */}
            <form onSubmit={handleCheckPin} className="space-y-2 pt-2 border-t border-[#DDD8CF]">
              <label htmlFor="pdp-right-pin" className="text-xs font-medium text-[#141311] block">
                Delivery Pin Check
              </label>
              <div className="flex gap-2">
                <input
                  id="pdp-right-pin"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="PIN code"
                  className="flex-1 h-9 px-2.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs tabular-nums focus:border-[#8A6D3B] focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-9 px-3 bg-[#141311] text-[#F8F6F1] text-[10px] uppercase tracking-wider font-medium hover:bg-[#262420] cursor-pointer"
                >
                  Check
                </button>
              </div>
              {pinNote && <p className="text-[11px] text-[#5A554E] leading-relaxed">{pinNote}</p>}
            </form>

            {/* Quick Payment Security Indicator */}
            <div className="pt-2 border-t border-[#DDD8CF]/80">
              <PaymentTrustStrip />
            </div>
          </div>
        </div>

        {/* Accepted Payment Methods Banner under product details */}
        <div className="border-t border-[#DDD8CF] bg-[#F8F6F1] px-4 sm:px-8 py-8">
          <PaymentMethodsBanner enabledMethods={enabledPaymentMethods} />
        </div>

        {/* Complete the Shopping Experience (Discovery Carousels) */}
        {(related.similar.length > 0 ||
          related.paired.length > 0 ||
          related.youMayAlsoLike.length > 0 ||
          related.recent.length > 0) && (
          <div className="border-t border-[#DDD8CF] bg-[#FFFFFF] px-6 sm:px-10 py-12 space-y-12">
            {related.paired.length > 0 && (
              <div className="space-y-4">
                <h3 className="font-serif text-2xl text-[#141311]">Frequently Bought Together</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {related.paired.map((pair) => (
                    <div
                      key={pair.id}
                      className="flex items-center gap-4 p-3 bg-[#F8F6F1] border border-[#DDD8CF]"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectProduct?.(pair)}
                        className="w-16 h-20 bg-[#EFEDE7] overflow-hidden shrink-0 cursor-pointer"
                      >
                        <ResilientImage
                          src={pair.image}
                          alt={pair.name}
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectProduct?.(pair)}
                          className="font-serif text-base text-[#141311] truncate block hover:text-[#8A6D3B] text-left cursor-pointer"
                        >
                          {pair.name}
                        </button>
                        <p className="text-xs text-[#5A554E] tabular-nums mb-2">
                          {formatINR(pair.price)} · {pair.weightGrams}g
                        </p>
                        <button
                          type="button"
                          onClick={() => onSelectProduct?.(pair)}
                          className="text-xs font-medium text-[#141311] underline underline-offset-4 hover:text-[#8A6D3B] cursor-pointer"
                        >
                          View Piece
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {renderDiscoveryRow('Similar Jhumkas', related.similar, `More in ${product.category}`)}
            {renderDiscoveryRow('You May Also Like', related.youMayAlsoLike)}
            {renderDiscoveryRow('Recently Viewed Products', related.recent)}
          </div>
        )}

        {/* ==================================================================== */}
        {/* AMAZON-STYLE CUSTOMER REVIEWS SECTION AT THE VERY BOTTOM             */}
        {/* ==================================================================== */}
        <section
          ref={reviewsSectionRef}
          id="amazon-customer-reviews-section"
          className="border-t-2 border-[#DDD8CF] bg-[#F8F6F1] px-6 sm:px-10 lg:px-12 py-16 space-y-10 pb-24 md:pb-16"
        >
          <div className="max-w-7xl mx-auto space-y-8">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#DDD8CF] pb-6">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-1">
                  Product Reviews &amp; Collector Impressions
                </p>
                <h2 className="font-serif text-3xl sm:text-4xl text-[#141311]">
                  Customer Reviews
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {import.meta.env?.DEV && (
                  <button
                    type="button"
                    onClick={() => {
                      setDevSampleMode((v) => !v);
                      setSelectedTopicId(null);
                    }}
                    className={`min-h-[42px] px-3.5 py-2 text-[11px] uppercase tracking-[0.08em] border transition-colors cursor-pointer ${
                      devSampleMode
                        ? 'bg-[#5C1D24] text-[#F8F6F1] border-[#5C1D24]'
                        : 'bg-[#FFFFFF] text-[#5A554E] border-[#DDD8CF] hover:border-[#8A6D3B]'
                    }`}
                  >
                    {devSampleMode ? 'Exit Sample Preview (Dev)' : 'Preview 30 Samples (Dev Only)'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setWriteReviewOpen((v) => !v)}
                  className="min-h-[42px] px-6 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs uppercase tracking-[0.1em] font-medium hover:bg-[#5C1D24] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {writeReviewOpen ? 'Close Review Form' : 'Write a Product Review'}
                </button>
              </div>
            </div>

            {isShowingDevPreview && (
              <div
                role="status"
                className="p-4 bg-[#FDF8EC] border border-[#D4AF37] flex flex-wrap items-center justify-between gap-3 text-xs text-[#141311]"
              >
                <div>
                  <span className="font-semibold uppercase tracking-[0.08em] text-[#8A6D3B]">
                    Development Preview Mode — Sample Content Only:
                  </span>{' '}
                  Showing illustrative English &amp; Hinglish examples for layout review. Never published or treated as verified purchases.
                </div>
                <button
                  type="button"
                  onClick={() => setDevSampleMode(false)}
                  className="underline text-[#5C1D24] font-medium cursor-pointer"
                >
                  Return to Live Database
                </button>
              </div>
            )}

            {/* Write Review Collapsible Form */}
            {writeReviewOpen && (
              <form
                onSubmit={handlePublishReview}
                className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 space-y-4 max-w-2xl mx-auto shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-2xl text-[#141311]">Review {product.name}</h3>
                    <p className="text-xs text-[#5A554E] mt-0.5">
                      Write comfortably in English or Hinglish. Verified Buyer badges require a delivered order.
                    </p>
                  </div>
                  {selectedProductIsVerified && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2B5D3A] border border-[#B8D8C2] bg-[#F3FAF5] px-2 py-0.5 shrink-0">
                      <BadgeCheck className="w-3.5 h-3.5" />
                      Verified Purchase
                    </span>
                  )}
                </div>

                {/* Delivered Order Lookup Verification */}
                <div className="bg-[#F8F6F1] border border-[#DDD8CF] p-3.5 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setVerifyOpen((v) => !v)}
                    className="w-full flex items-center justify-between text-left text-xs font-medium text-[#141311] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <BadgeCheck className="w-3.5 h-3.5 text-[#8A6D3B]" />
                      Purchased this pair? Verify your order for a Verified Buyer badge
                    </span>
                    <span className="text-[11px] text-[#8A6D3B] underline underline-offset-4">
                      {verifyOpen ? 'Hide' : 'Verify'}
                    </span>
                  </button>
                  {verifyOpen && (
                    <div className="space-y-2 pt-2 border-t border-[#DDD8CF]">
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
                        <div className="flex items-stretch bg-[#FFFFFF] border border-[#DDD8CF]">
                          <span className="inline-flex items-center px-2 bg-[#EFEDE7] border-r border-[#DDD8CF] text-xs text-[#141311]">
                            +91
                          </span>
                          <input
                            type="tel"
                            inputMode="numeric"
                            maxLength={10}
                            value={verifyPhone}
                            onChange={(e) =>
                              setVerifyPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                            }
                            placeholder="10-digit mobile"
                            className="w-full px-2.5 py-2 bg-transparent text-xs tabular-nums text-[#141311] focus:outline-none"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={verifyingOrder}
                        onClick={() => void handleVerifyOrderPurchase()}
                        className="w-full py-2 bg-[#141311] text-[#F8F6F1] text-[11px] uppercase tracking-[0.08em] font-medium hover:bg-[#262420] disabled:opacity-60 cursor-pointer"
                      >
                        {verifyingOrder ? 'Verifying Order…' : 'Verify Delivered Order'}
                      </button>
                      {verifyError && <p className="text-[11px] text-[#8C2D2D]">{verifyError}</p>}
                      {verifiedOrderMatch && (
                        <p className="text-[11px] text-[#2B5D3A]">
                          Order {verifiedOrderMatch.orderNumber} verified for {product.name}.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#141311] mb-1">Rating</label>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setNewRating(n)}
                        className="p-1 cursor-pointer"
                        aria-label={`${n} out of 5 stars`}
                      >
                        <Star
                          className={`w-5 h-5 ${
                            n <= newRating ? 'fill-[#D4AF37] text-[#D4AF37]' : 'text-[#DDD8CF]'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#141311] mb-1">Your Name</label>
                    <input
                      type="text"
                      required
                      minLength={BLUEPRINT_LIMITS.authorName.min}
                      maxLength={BLUEPRINT_LIMITS.authorName.max}
                      value={newAuthor}
                      onChange={(e) =>
                        setNewAuthor(
                          e.target.value.replace(/[^a-zA-Z.\s]/g, '').replace(/\s{2,}/g, ' ')
                        )
                      }
                      placeholder="Ananya Verma"
                      className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#141311] mb-1">
                      City (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.reviewCityMax}
                      value={newCity}
                      onChange={(e) =>
                        setNewCity(e.target.value.replace(/[^a-zA-Z\s-]/g, '').slice(0, 60))
                      }
                      placeholder="Delhi / Jaipur"
                      className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#141311] mb-1">
                    Review Title (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.reviewTitleMax}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g., Kaafi lightweight & festive finish"
                    className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <label className="text-xs font-medium text-[#141311]">Written Feedback</label>
                    <span className="text-[11px] text-[#767067] tabular-nums">
                      {newComment.length}/{BLUEPRINT_LIMITS.comment.max}
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    required
                    minLength={BLUEPRINT_LIMITS.comment.min}
                    maxLength={BLUEPRINT_LIMITS.comment.max}
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Share your honest thoughts on craftsmanship, weight, comfort, or packaging (English or Hinglish)…"
                    className="w-full px-3 py-2 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none resize-none"
                  />
                </div>

                <div className="space-y-2">
                  <input
                    ref={reviewFileRef}
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      void handleReviewPhotoUpload(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  {newMediaUrls.length > 0 && (
                    <div className="grid grid-cols-4 gap-2">
                      {newMediaUrls.map((url, idx) => (
                        <div
                          key={url}
                          className="relative aspect-square border border-[#DDD8CF] bg-[#F8F6F1] overflow-hidden"
                        >
                          <img
                            src={url}
                            alt={`Review attachment ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setNewMediaUrls((prev) => prev.filter((item) => item !== url))
                            }
                            aria-label={`Remove attachment ${idx + 1}`}
                            className="absolute top-1 right-1 w-5 h-5 flex items-center justify-center bg-[#141311]/80 text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {newMediaUrls.length < 4 && (
                    <button
                      type="button"
                      disabled={uploadingPhoto}
                      onClick={() => reviewFileRef.current?.click()}
                      className="w-full py-2 px-3 border border-dashed border-[#DDD8CF] bg-[#F8F6F1] text-xs text-[#5A554E] hover:text-[#141311] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4 text-[#8A6D3B]" />
                      {uploadingPhoto
                        ? 'Uploading photo…'
                        : newMediaUrls.length > 0
                          ? `Add more photos (${newMediaUrls.length}/4)`
                          : 'Add worn photos (optional · up to 4)'}
                    </button>
                  )}
                </div>

                {reviewError && <p className="text-xs text-[#8C2D2D]">{reviewError}</p>}
                {reviewSuccess && <p className="text-xs text-[#2B5D3A]">{reviewSuccess}</p>}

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
                      Thank you for sharing candid feedback! Use code{' '}
                      <span className="font-mono font-semibold text-[#141311]">
                        {rewardClaimed.code}
                      </span>{' '}
                      on your next purchase.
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
                  disabled={submittingReview || uploadingPhoto}
                  className="w-full py-2.5 bg-[#141311] text-[#F8F6F1] text-xs uppercase tracking-[0.08em] font-medium hover:bg-[#5C1D24] cursor-pointer disabled:opacity-60"
                >
                  {submittingReview
                    ? 'Submitting…'
                    : selectedProductIsVerified
                      ? 'Submit Verified Buyer Review'
                      : user
                        ? 'Submit Review for Approval'
                        : 'Verify Order or Sign in to Submit'}
                </button>
              </form>
            )}

            {/* Two-Column Amazon Review Overview & AI Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* LEFT COLUMN: Ratings & Clickable Distribution Bars */}
              <div className="lg:col-span-5 bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-serif text-xl text-[#141311] mb-2">Customer Ratings</h3>
                    {reviewCount > 0 ? (
                      <>
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-0.5" aria-hidden="true">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                className={`w-4 h-4 ${
                                  n <= Math.round(averageRating)
                                    ? 'fill-[#D4AF37] text-[#D4AF37]'
                                    : 'text-[#DDD8CF]'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-base font-semibold text-[#141311] tabular-nums">
                            {averageRating.toFixed(1)} out of 5
                          </span>
                        </div>
                        <p className="text-xs text-[#5A554E] mt-1 tabular-nums">
                          Based on {formatReviewCountIndian(reviewCount)}{' '}
                          {reviewCount === 1 ? 'rating' : 'ratings'}
                          {effectiveMetrics.verifiedCount > 0
                            ? ` · ${formatReviewCountIndian(effectiveMetrics.verifiedCount)} verified buyers`
                            : ''}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-[#5A554E]">
                        No customer ratings recorded yet for this piece.
                      </p>
                    )}
                  </div>

                  {reviewCount > 0 && averageRating >= TARGET_BENCHMARK_RATING && (
                    <span className="text-[10px] uppercase tracking-[0.12em] text-[#8A6D3B] bg-[#FAF6EE] border border-[#D4AF37]/60 px-2 py-1 shrink-0 tabular-nums">
                      {averageRating.toFixed(1)} ★ Top Rated
                    </span>
                  )}
                </div>

                {/* Clickable Rating Distribution Bars */}
                <div className="space-y-2 pt-2 border-t border-[#DDD8CF]">
                  {effectiveMetrics.distribution.map((row) => (
                    <button
                      key={row.star}
                      type="button"
                      onClick={() =>
                        setRatingFilter((curr) => (curr === row.star ? null : row.star))
                      }
                      aria-pressed={ratingFilter === row.star}
                      className={`w-full flex items-center gap-3 text-xs text-[#5A554E] hover:text-[#141311] group cursor-pointer p-1.5 transition-colors ${
                        ratingFilter === row.star
                          ? 'bg-[#FAF6EE] border border-[#D4AF37] font-medium text-[#141311]'
                          : 'border border-transparent hover:bg-[#F8F6F1]'
                      }`}
                      aria-label={`Filter by ${row.star} stars`}
                    >
                      <span className="w-12 text-left whitespace-nowrap group-hover:underline tabular-nums">
                        {row.star} star{row.star > 1 ? 's' : ''}
                      </span>
                      <div className="flex-1 h-2.5 bg-[#EFEDE7] overflow-hidden border border-[#DDD8CF]/60">
                        <div
                          className={`h-full transition-all ${
                            ratingFilter === row.star ? 'bg-[#5C1D24]' : 'bg-[#D4AF37]'
                          }`}
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                      <span className="w-14 text-right tabular-nums">
                        {row.pct}% ({formatReviewCountIndian(row.count)})
                      </span>
                    </button>
                  ))}
                  {ratingFilter !== null && (
                    <div className="pt-2 flex justify-between items-center text-xs">
                      <span className="text-[#8A6D3B] font-medium">
                        Showing {ratingFilter}-star reviews only
                      </span>
                      <button
                        type="button"
                        onClick={() => setRatingFilter(null)}
                        className="underline text-[#767067] hover:text-[#141311] cursor-pointer"
                      >
                        Clear filter
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT COLUMN: Dynamic AI-Generated "Customers Say" Summary */}
              <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#DDD8CF] p-6 sm:p-8 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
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
                    <p className="text-xs sm:text-sm text-[#5A554E] leading-relaxed">
                      {themeSummary.summaryText}
                    </p>
                    {themeSummary.topics.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <p className="text-[11px] uppercase tracking-[0.12em] text-[#767067]">
                          Click a topic to filter relevant reviews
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
                                className={`px-3 py-1.5 border text-xs font-medium transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#5C1D24] border-[#5C1D24] text-[#F8F6F1]'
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
                  <div className="py-3 space-y-2">
                    <p className="text-xs sm:text-sm text-[#5A554E] leading-relaxed">
                      Customer sentiment summaries are generated dynamically once at least{' '}
                      {MIN_REVIEWS_FOR_AI_SUMMARY} genuine reviews exist for {product.name}—never fabricated from templates.
                    </p>
                    <p className="text-[11px] text-[#767067] tabular-nums">
                      Current reviews for this piece: {themeSummary.currentCount} /{' '}
                      {themeSummary.minRequired} required.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Customer Photos Gallery */}
            {customerPhotoItems.length > 0 && (
              <div className="space-y-4 pt-4 border-t border-[#DDD8CF]">
                <div className="flex items-center justify-between">
                  <h3 className="font-serif text-2xl text-[#141311]">
                    Customer Photos ({customerPhotoItems.length})
                  </h3>
                  <div className="hidden sm:flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        pdpPhotoCarouselRef.current?.scrollBy({ left: -240, behavior: 'smooth' })
                      }
                      aria-label="Previous customer photos"
                      className="w-8 h-8 flex items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] hover:border-[#8A6D3B] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        pdpPhotoCarouselRef.current?.scrollBy({ left: 240, behavior: 'smooth' })
                      }
                      aria-label="Next customer photos"
                      className="w-8 h-8 flex items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] hover:border-[#8A6D3B] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div
                  ref={pdpPhotoCarouselRef}
                  className="flex gap-4 overflow-x-auto pb-2 scrollbar-none"
                >
                  {customerPhotoItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setLightboxPhoto(item.url)}
                      className="shrink-0 w-28 h-36 bg-[#EFEDE7] overflow-hidden border border-[#DDD8CF] relative group cursor-pointer"
                    >
                      <img
                        src={item.url}
                        alt={`Worn by ${item.review.authorName}`}
                        className="w-full h-full object-cover transition-transform group-hover:scale-105"
                      />
                      <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent p-2 text-left">
                        <div className="flex items-center gap-0.5" aria-hidden="true">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`w-2.5 h-2.5 ${
                                n <= Math.round(Number(item.review?.rating) || 0)
                                  ? 'fill-[#D4AF37] text-[#D4AF37]'
                                  : 'text-[#DDD8CF]'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-[10px] text-white truncate">
                          {item.review?.authorName || 'Customer'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Top Reviews from India & Filters/Sorting */}
            <div className="space-y-6 pt-4 border-t border-[#DDD8CF]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-serif text-2xl text-[#141311]">
                    Top Reviews from India ({formatReviewCountIndian(filteredSortedReviews.length)})
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <button
                      type="button"
                      onClick={() => setVerifiedOnly((v) => !v)}
                      aria-pressed={verifiedOnly}
                      className={`px-2.5 py-1 text-[11px] border cursor-pointer ${
                        verifiedOnly
                          ? 'bg-[#141311] text-[#F8F6F1] border-[#141311]'
                          : 'bg-[#FFFFFF] text-[#5A554E] border-[#DDD8CF] hover:border-[#8A6D3B]'
                      }`}
                    >
                      Verified Buyers Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setWithPhotosOnly((v) => !v)}
                      aria-pressed={withPhotosOnly}
                      className={`px-2.5 py-1 text-[11px] border cursor-pointer ${
                        withPhotosOnly
                          ? 'bg-[#141311] text-[#F8F6F1] border-[#141311]'
                          : 'bg-[#FFFFFF] text-[#5A554E] border-[#DDD8CF] hover:border-[#8A6D3B]'
                      }`}
                    >
                      With Photos
                    </button>
                    {(ratingFilter !== null ||
                      verifiedOnly ||
                      withPhotosOnly ||
                      languageFilter !== 'all' ||
                      selectedTopicId) && (
                      <button
                        type="button"
                        onClick={() => {
                          setRatingFilter(null);
                          setVerifiedOnly(false);
                          setWithPhotosOnly(false);
                          setLanguageFilter('all');
                          setSelectedTopicId(null);
                        }}
                        className="text-[11px] text-[#8A6D3B] underline underline-offset-4 cursor-pointer"
                      >
                        Reset filters
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A554E]">
                  <select
                    aria-label="Filter reviews by language style"
                    value={languageFilter}
                    onChange={(e) => setLanguageFilter(e.target.value as ReviewLanguage | 'all')}
                    className="px-3 py-1.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                  >
                    <option value="all">All Styles</option>
                    {(Object.keys(REVIEW_LANGUAGE_LABELS) as ReviewLanguage[]).map((langKey) => (
                      <option key={langKey} value={langKey}>
                        {REVIEW_LANGUAGE_LABELS[langKey]}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Sort reviews"
                    value={reviewSort}
                    onChange={(e) => setReviewSort(e.target.value as ReviewSortOption)}
                    className="px-3 py-1.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                  >
                    <option value="recent">Most Recent</option>
                    <option value="helpful">Most Helpful</option>
                    <option value="highest">Highest Rated</option>
                    <option value="lowest">Lowest Rated</option>
                  </select>
                </div>
              </div>

              {!reviewsLoaded && !isShowingDevPreview ? (
                <div className="py-12 bg-[#FFFFFF] border border-[#DDD8CF] text-center space-y-2">
                  <Loader2 className="w-5 h-5 animate-spin text-[#8A6D3B] mx-auto" />
                  <p className="text-xs text-[#5A554E]">Loading customer reviews…</p>
                </div>
              ) : filteredSortedReviews.length === 0 ? (
                <div className="py-12 bg-[#FFFFFF] border border-[#DDD8CF] text-center space-y-2">
                  <p className="font-serif text-lg text-[#141311]">
                    {reviewCount === 0
                      ? 'No customer reviews for this piece yet'
                      : 'No reviews match these filters'}
                  </p>
                  {ratingFilter !== null ||
                  verifiedOnly ||
                  withPhotosOnly ||
                  languageFilter !== 'all' ||
                  selectedTopicId ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRatingFilter(null);
                        setVerifiedOnly(false);
                        setWithPhotosOnly(false);
                        setLanguageFilter('all');
                        setSelectedTopicId(null);
                      }}
                      className="text-xs text-[#8A6D3B] underline underline-offset-4 cursor-pointer"
                    >
                      Clear active filters
                    </button>
                  ) : (
                    <p className="text-xs text-[#5A554E]">
                      Have you worn {product.name}? Share your honest impression above.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredSortedReviews.map((rev) => {
                    const baseVotes = Number(rev.helpfulCount) || 0;
                    const votes = rev.isSamplePreview
                      ? baseVotes + (devPreviewVotes[rev.id] || 0)
                      : baseVotes;
                    const alreadyVoted = votedReviewIds.has(rev.id);
                    const alreadyReported = reportedReviewIds.has(rev.id);
                    const photos = getReviewMediaUrls(rev);
                    const langLabel =
                      rev.reviewLanguage && REVIEW_LANGUAGE_LABELS[rev.reviewLanguage]
                        ? REVIEW_LANGUAGE_LABELS[rev.reviewLanguage]
                        : null;

                    return (
                      <article
                        key={rev.id}
                        className="bg-[#FFFFFF] border border-[#DDD8CF] p-5 sm:p-6 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-[#141311]">{rev.authorName}</span>
                            {rev.city && <span className="text-[#5A554E]">· {rev.city}</span>}
                            {langLabel && <span className="text-[#767067]">· {langLabel}</span>}
                            {rev.verifiedBuyer && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-[#2B5D3A] font-semibold border border-[#B8D8C2] bg-[#F3FAF5] px-1.5 py-0.5">
                                <BadgeCheck className="w-3 h-3" />
                                Verified Buyer
                              </span>
                            )}
                            {rev.isSamplePreview && (
                              <span className="text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 border border-[#D4AF37] bg-[#FDF8EC] text-[#8A6D3B] font-medium">
                                Sample Preview · Not a Real Order
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-[#767067] tabular-nums">
                            Reviewed in India on{' '}
                            {formatReviewDisplayDate(rev.createdAt, rev.previewDateIso)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-0.5" aria-hidden="true">
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star
                                key={n}
                                className={`w-3.5 h-3.5 ${
                                  n <= Math.round(Number(rev?.rating) || 0)
                                    ? 'fill-[#D4AF37] text-[#D4AF37]'
                                    : 'text-[#DDD8CF]'
                                }`}
                              />
                            ))}
                          </div>
                          {rev.title && (
                            <span className="font-serif text-sm font-medium text-[#141311]">
                              {rev.title}
                            </span>
                          )}
                        </div>

                        <p className="text-sm text-[#141311] leading-relaxed">{rev.comment}</p>

                        {photos.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {photos.map((url, idx) => (
                              <button
                                key={`${rev.id}_img_${idx}`}
                                type="button"
                                onClick={() => setLightboxPhoto(url)}
                                className="block w-20 h-24 overflow-hidden border border-[#DDD8CF] bg-[#EFEDE7] cursor-pointer"
                              >
                                <img
                                  src={url}
                                  alt={`Review attachment ${idx + 1} by ${rev.authorName}`}
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="pt-2 border-t border-[#DDD8CF]/60 space-y-2 text-xs text-[#5A554E]">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <span className="tabular-nums">
                              {votes > 0
                                ? `${formatReviewCountIndian(votes)} ${
                                    votes === 1 ? 'person' : 'people'
                                  } found this helpful`
                                : 'Was this review helpful?'}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={alreadyVoted}
                                onClick={() => void handleHelpfulVote(rev)}
                                className={`inline-flex items-center gap-1 px-3 py-1 border transition-colors ${
                                  alreadyVoted
                                    ? 'bg-[#FAF6EE] border-[#D4AF37] text-[#8A6D3B] cursor-default'
                                    : 'bg-[#F8F6F1] border-[#DDD8CF] hover:border-[#8A6D3B] text-[#141311] cursor-pointer'
                                }`}
                              >
                                <ThumbsUp className="w-3 h-3" />
                                {alreadyVoted ? 'Helpful ✓' : 'Helpful'}
                              </button>
                              {!rev.isSamplePreview && (
                                <button
                                  type="button"
                                  disabled={alreadyReported}
                                  onClick={() =>
                                    setReportingReviewId((curr) => (curr === rev.id ? null : rev.id))
                                  }
                                  className={`inline-flex items-center gap-1 px-2.5 py-1 border text-[11px] transition-colors ${
                                    alreadyReported
                                      ? 'border-[#DDD8CF] text-[#767067] cursor-default'
                                      : 'border-[#DDD8CF] text-[#767067] hover:text-[#8C2D2D] hover:border-[#8C2D2D]/40 cursor-pointer'
                                  }`}
                                >
                                  <Flag className="w-3 h-3" />
                                  {alreadyReported ? 'Reported' : 'Report'}
                                </button>
                              )}
                            </div>
                          </div>

                          {reportingReviewId === rev.id && (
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
                                  onClick={() => void handleReportReview(rev, reason)}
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

                  {!isShowingDevPreview && hasMoreReviews && !usedFallbackPagination && (
                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        disabled={loadingMoreReviews}
                        onClick={() => void handleLoadMoreReviews()}
                        className="px-6 py-2.5 bg-[#FFFFFF] border border-[#141311] text-[#141311] text-xs uppercase tracking-[0.1em] font-medium hover:bg-[#141311] hover:text-[#F8F6F1] transition-colors disabled:opacity-60 cursor-pointer"
                      >
                        {loadingMoreReviews ? 'Loading More…' : 'Load More Reviews'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Sticky Mobile Buy Bar (< md only) */}
        <div className="md:hidden sticky bottom-0 z-30 bg-[#F8F6F1]/98 backdrop-blur-sm border-t border-[#DDD8CF] px-4 py-2.5 flex items-center justify-between gap-3 shadow-2xl">
          <div>
            <p className="text-xs font-medium text-[#141311] truncate max-w-[160px]">
              {product.name}
            </p>
            <p className="text-xs font-medium text-[#141311] tabular-nums">
              {formatINR(effectivePrice)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSoldOut || isUnavailableCombo}
              onClick={handleAddClick}
              className="px-3.5 py-2.5 bg-[#D4AF37] text-[#141311] text-[11px] uppercase tracking-[0.08em] font-semibold whitespace-nowrap disabled:opacity-40 cursor-pointer"
            >
              Add to Bag
            </button>
            <button
              type="button"
              disabled={isSoldOut || isUnavailableCombo}
              onClick={handleBuyNowClick}
              className="px-3.5 py-2.5 bg-[#5C1D24] text-[#F8F6F1] text-[11px] uppercase tracking-[0.08em] font-semibold whitespace-nowrap disabled:opacity-40 cursor-pointer"
            >
              Buy Now
            </button>
          </div>
        </div>
      </div>

      {sizeGuideOpen && (
        <SizeGuideModal
          product={product}
          effectiveDropLengthMm={variantState.effectiveDropLengthMm}
          effectiveWeightGrams={variantState.effectiveWeightGrams}
          onClose={() => setSizeGuideOpen(false)}
        />
      )}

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
    </div>
  );
}

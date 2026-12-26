import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  RotateCcw,
  Ruler,
  Share2,
  Star,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { buildWhatsAppUrl } from '../data/products';
import { findBuiltinByPin } from '../data/indiaLocations';
import {
  FREE_SHIPPING_THRESHOLD,
  GIFT_PACK_FEE,
  IMAGE_TYPE_LABELS,
  PolicyTab,
  Product,
  RazorpayPaymentMethodKey,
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
  const [productReviews, setProductReviews] = useState<ReviewRecord[]>([]);
  const [reviewsLoaded, setReviewsLoaded] = useState(false);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef(1);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const variantSectionRef = useRef<HTMLDivElement>(null);

  const galleryMeta = useMemo(() => {
    if (!product) return [];
    const base = getProductGalleryMeta(product);
    const seen = new Set(base.map((m) => m.url));
    const extras: typeof base = [];
    // Include any distinct variant-specific images so clicking a variant smoothly highlights them
    for (const v of product.variants || []) {
      if (v.imageUrl && !seen.has(v.imageUrl)) {
        seen.add(v.imageUrl);
        extras.push({ url: v.imageUrl, type: 'main', alt: `${product.name} variant` });
      }
    }
    for (const g of product.variantOptions || []) {
      for (const opt of g.values) {
        if (opt.imageUrl && !seen.has(opt.imageUrl)) {
          seen.add(opt.imageUrl);
          extras.push({ url: opt.imageUrl, type: 'main', alt: `${product.name} — ${opt.label}` });
        }
      }
    }
    return [...base, ...extras];
  }, [product]);

  useEffect(() => {
    if (product) {
      setSelectedAttributes(getInitialSelectedAttributes(product));
      setQuantity(1);
      setActiveImageIdx(0);
      setZoomScale(1);
      setPinNote('');
      setCopied(false);
      setJustAdded(false);
      setSelectionWarning('');
      setSizeGuideOpen(false);
      scrollContainerRef.current?.scrollTo({ top: 0 });
    }
  }, [product]);

  // Fetch genuine approved customer reviews for this product only
  useEffect(() => {
    if (!product) return;
    let cancelled = false;
    setReviewsLoaded(false);
    setProductReviews([]);
    (async () => {
      try {
        const q = query(
          collection(db, 'reviews'),
          where('productId', '==', product.id)
        );
        const snap = await getDocs(q);
        if (cancelled) return;
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewRecord, 'id'>) }))
          .filter((r) => !r.hidden)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setProductReviews(rows);
      } catch {
        // Silently show honest empty state if offline/unavailable
        if (!cancelled) setProductReviews([]);
      } finally {
        if (!cancelled) setReviewsLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [product]);

  const variantState = useMemo(() => {
    if (!product) return null;
    return resolveProductVariantState(product, selectedAttributes);
  }, [product, selectedAttributes]);

  // Switch active gallery image when chosen variant defines a dedicated image
  useEffect(() => {
    if (!product || !variantState) return;
    const targetUrl = variantState.effectiveImage;
    if (!targetUrl) return;
    const idx = galleryMeta.findIndex((m) => m.url === targetUrl);
    if (idx >= 0 && idx !== activeImageIdx) {
      setActiveImageIdx(idx);
      setZoomScale(1);
    }
    // Only respond to explicit variant image change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variantState?.selectedVariant?.id, variantState?.effectiveImage]);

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
    if (!product || allProducts.length <= 1) {
      return { similar: [], youMayAlsoLike: [], paired: [], recent: [] };
    }
    const others = allProducts.filter((p) => p.id !== product.id);
    const similar = others.filter((p) => p.category === product.category).slice(0, 3);
    const similarIds = new Set(similar.map((p) => p.id));
    const youMayAlsoLike = others.filter((p) => !similarIds.has(p.id)).slice(0, 4);
    const paired = others.filter((p) => p.category !== product.category).slice(0, 2);
    const recent = recentlyViewedIds
      .filter((id) => id !== product.id)
      .map((id) => allProducts.find((p) => p.id === id))
      .filter((p): p is Product => Boolean(p))
      .slice(0, 4);
    return { similar, youMayAlsoLike, paired, recent };
  }, [product, allProducts, recentlyViewedIds]);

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

  const effectivePrice = variantState.effectivePrice;
  const effectiveCompareAt = variantState.effectiveCompareAtPrice;
  const savingsPct =
    effectiveCompareAt && effectiveCompareAt > effectivePrice
      ? Math.round(((effectiveCompareAt - effectivePrice) / effectiveCompareAt) * 100)
      : 0;

  const lineSubtotal = effectivePrice * clampedQty;
  const estimatedShipping =
    lineSubtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;

  const showSizeGuide = hasSizeGuideContent(product);

  const reviewCount = productReviews.length;
  const averageRating =
    reviewCount > 0
      ? productReviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / reviewCount
      : 0;

  const displayFinish =
    variantState.variantLabel ||
    selectedAttributes['finish'] ||
    product.finishes[0]?.label ||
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
      // If switching this option makes the current combo nonexistent in explicit variants,
      // clear only conflicting options OR snap cleanly to a matching valid variant.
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

  const whatsappUrl = buildWhatsAppUrl(
    contactPhone,
    `Hello Bawa & Co., I'm interested in "${product.name}"${variantState.effectiveSku ? ` (SKU: ${variantState.effectiveSku})` : ''}${displayFinish ? ` — ${displayFinish}` : ''} priced at ${formatINR(effectivePrice)}. Could you share more details?`
  );

  // Build expandable detail sections from strictly real populated data
  const materialRows = [
    { label: 'Material Composition', value: product.material },
    { label: 'Base Metal', value: product.baseMetal || '' },
    { label: 'Finish / Plating', value: product.finishType || '' },
    { label: 'Stone Type', value: product.stoneType || '' },
    { label: 'Colour Tone', value: product.color || '' },
    { label: 'Closure / Backing', value: product.closureType || '' },
  ].filter((r) => Boolean(r.value?.trim()));

  const dimensionRows = [
    { label: 'SKU', value: variantState.effectiveSku || '' },
    { label: 'Pair Weight', value: variantState.effectiveWeightGrams > 0 ? `${variantState.effectiveWeightGrams} g` : '' },
    { label: 'Drop Length', value: variantState.effectiveDropLengthMm > 0 ? `${variantState.effectiveDropLengthMm} mm (${(variantState.effectiveDropLengthMm / 10).toFixed(1)} cm)` : '' },
    { label: 'Width', value: typeof product.widthMm === 'number' && product.widthMm > 0 ? `${product.widthMm} mm` : '' },
    { label: 'Category', value: product.category },
    { label: 'Country of Origin', value: product.countryOfOrigin || '' },
    { label: 'Occasions', value: product.occasions || '' },
  ].filter((r) => Boolean(r.value?.trim()));

  const renderDiscoveryRow = (title: string, items: Product[], subtitle?: string) => {
    if (!onSelectProduct || items.length === 0) return null;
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
              className="group text-left space-y-2"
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/70 backdrop-blur-[2px] p-0 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-modal-title"
      onClick={onClose}
    >
      <div
        ref={scrollContainerRef}
        className="relative w-full max-w-6xl h-full sm:h-auto sm:max-h-[92vh] overflow-y-auto bg-[#F8F6F1] border-0 sm:border border-[#DDD8CF]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="sticky top-0 z-20 flex items-center justify-between px-4 py-3 bg-[#F8F6F1]/95 backdrop-blur-sm border-b border-[#DDD8CF]">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#5A554E] truncate pr-3">
            {product.category}
            {variantState.effectiveSku ? ` · ${variantState.effectiveSku}` : ''}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="Copy product link"
              className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center bg-[#FFFFFF] text-[#141311] border border-[#DDD8CF] hover:border-[#8A6D3B] transition-colors cursor-pointer"
              title="Copy product link"
            >
              {copied ? <Check className="w-4 h-4 text-[#2B5D3A]" /> : <Share2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onToggleWishlist(product.id)}
              aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
              aria-pressed={wishlisted}
              className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center bg-[#FFFFFF] text-[#141311] border border-[#DDD8CF] hover:border-[#8A6D3B] transition-colors cursor-pointer"
            >
              <Heart className={`w-4 h-4 ${wishlisted ? 'fill-[#5C1D24] text-[#5C1D24]' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close product details"
              className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center bg-[#FFFFFF] text-[#141311] border border-[#DDD8CF] hover:bg-[#EFEDE7] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main 2-column PDP layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left Multi-Image Gallery + Zoom */}
          <div className="lg:col-span-6 bg-[#EFEDE7] flex flex-col border-b lg:border-b-0 lg:border-r border-[#DDD8CF]">
            <div
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className="relative aspect-[4/5] w-full overflow-hidden select-none touch-pan-y"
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
                    `${product.name} — ${IMAGE_TYPE_LABELS[activeMedia.type]}`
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
                {IMAGE_TYPE_LABELS[activeMedia.type]}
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
                    Tap / Pinch to Zoom
                  </>
                )}
              </button>
            </div>

            {galleryMeta.length > 1 && (
              <div className="p-3 bg-[#F8F6F1] border-t border-[#DDD8CF] flex gap-2.5 overflow-x-auto">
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
                        active ? 'opacity-100' : 'opacity-65 hover:opacity-100'
                      }`}
                      aria-label={`View ${IMAGE_TYPE_LABELS[media.type]}`}
                    >
                      <div
                        className={`w-16 h-20 overflow-hidden border transition-colors ${
                          active ? 'border-[#141311]' : 'border-[#DDD8CF]'
                        }`}
                      >
                        <ResilientImage
                          src={media.url}
                          alt={IMAGE_TYPE_LABELS[media.type]}
                          loading="lazy"
                          decoding="async"
                          fallbackLabel=""
                          className="w-full h-full object-cover object-top"
                        />
                      </div>
                      <span className="text-[10px] tracking-[0.04em] text-[#5A554E] max-w-[64px] truncate">
                        {IMAGE_TYPE_LABELS[media.type]}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Purchase & Specification Column */}
          <div className="lg:col-span-6 p-6 sm:p-8 lg:p-10 space-y-6">
            <div>
              <h2
                id="pdp-modal-title"
                className="font-serif text-3xl sm:text-4xl text-[#141311] leading-[1.1] mb-2"
              >
                {product.name}
              </h2>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5A554E] mb-3">
                <span>{product.shortNote}</span>
                {reviewCount > 0 && (
                  <a
                    href="#pdp-customer-reviews"
                    className="inline-flex items-center gap-1 text-[#141311] font-medium hover:text-[#8A6D3B] transition-colors"
                  >
                    <Star className="w-3.5 h-3.5 fill-[#8A6D3B] text-[#8A6D3B]" />
                    <span className="tabular-nums">{averageRating.toFixed(1)}</span>
                    <span className="text-[#5A554E] font-normal tabular-nums">
                      ({reviewCount} {reviewCount === 1 ? 'review' : 'reviews'})
                    </span>
                  </a>
                )}
              </div>

              {/* Transparent Live Pricing */}
              <div className="flex flex-wrap items-baseline gap-2.5 tabular-nums mb-1.5">
                <span className="text-2xl font-medium text-[#141311]">
                  {formatINR(effectivePrice)}
                </span>
                {effectiveCompareAt && effectiveCompareAt > effectivePrice && (
                  <>
                    <span className="text-sm text-[#767067] line-through">
                      MRP {formatINR(effectiveCompareAt)}
                    </span>
                    <span className="text-xs font-medium text-[#5C1D24]">
                      Save {savingsPct}% ({formatINR(effectiveCompareAt - effectivePrice)})
                    </span>
                  </>
                )}
              </div>
              <p className="text-[11px] text-[#5A554E]">
                Inclusive of applicable taxes · Shipping:{' '}
                {estimatedShipping === 0
                  ? 'Free delivery'
                  : `${formatINR(estimatedShipping)} (free at ${formatINR(FREE_SHIPPING_THRESHOLD)}+)`}
              </p>
            </div>

            <p className="text-sm text-[#5A554E] leading-[1.75]">{product.description}</p>

            {/* Availability & Flexible Variant Selectors */}
            <div ref={variantSectionRef} className="space-y-4 pt-4 border-t border-[#DDD8CF]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#141311] font-medium">Availability</span>
                <span
                  className={
                    needsSelection
                      ? 'text-[#5A554E]'
                      : isUnavailableCombo
                        ? 'text-[#8C2D2D] font-medium'
                        : isSoldOut
                          ? 'text-[#8C2D2D] font-medium'
                          : stockQty <= 3
                            ? 'text-[#5C1D24] font-medium'
                            : 'text-[#2B5D3A] font-medium'
                  }
                >
                  {needsSelection
                    ? `Select ${variantState.missingOptionNames.join(' & ')}`
                    : isUnavailableCombo
                      ? 'Combination unavailable'
                      : isSoldOut
                        ? 'Out of Stock'
                        : stockQty <= 3
                          ? `Only ${stockQty} left`
                          : 'In Stock · Ready to dispatch'}
                </span>
              </div>

              {/* Dynamic Option Groups — ONLY rendered when real choices (>1 value) exist */}
              {variantState.visibleOptionGroups.map((group) => {
                const currentVal = selectedAttributes[group.id] || '';
                const currentObj = group.values.find((v) => v.value === currentVal);
                const isSizeGroup = group.type === 'size';

                return (
                  <div key={group.id} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-xs tracking-[0.04em] font-medium text-[#141311]">
                        {group.name}:{' '}
                        <span className="font-normal text-[#5A554E]">
                          {currentObj
                            ? `${currentObj.label}${currentObj.measurement ? ` (${currentObj.measurement})` : ''}`
                            : 'Choose an option'}
                        </span>
                      </span>
                      {isSizeGroup && showSizeGuide && (
                        <button
                          type="button"
                          onClick={() => setSizeGuideOpen(true)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8A6D3B] underline underline-offset-4 hover:text-[#141311] transition-colors cursor-pointer shrink-0"
                        >
                          <Ruler className="w-3 h-3" strokeWidth={1.6} />
                          Size Guide
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {group.values.map((opt) => {
                        const active = currentVal === opt.value;
                        const status = getOptionValueStatus(
                          product,
                          group.id,
                          opt.value,
                          selectedAttributes
                        );
                        const soldOutOpt = !status.inStock && status.exists && !status.disabled;
                        const disabledOpt = status.disabled;

                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={disabledOpt}
                            onClick={() => handleSelectOption(group.id, opt.value)}
                            aria-pressed={active}
                            aria-label={`${group.name}: ${opt.label}${opt.measurement ? ` (${opt.measurement})` : ''}${soldOutOpt ? ' — Sold out' : disabledOpt ? ' — Unavailable' : ''}`}
                            className={`relative min-h-[40px] flex items-center gap-2 px-3.5 py-2 text-xs border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              active
                                ? 'border-[#141311] bg-[#141311] text-[#F8F6F1]'
                                : soldOutOpt
                                  ? 'border-[#DDD8CF] bg-[#EFEDE7]/70 text-[#767067] line-through hover:border-[#8A6D3B]'
                                  : 'border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] hover:border-[#8A6D3B]'
                            }`}
                          >
                            {opt.swatchHex && (
                              <span
                                className={`w-3.5 h-3.5 rounded-full border shrink-0 ${
                                  active ? 'border-[#F8F6F1]/50' : 'border-black/20'
                                }`}
                                style={{ backgroundColor: opt.swatchHex }}
                                aria-hidden="true"
                              />
                            )}
                            <span>{opt.label}</span>
                            {opt.measurement && (
                              <span
                                className={`text-[10px] tabular-nums ${
                                  active ? 'text-[#DFD2BE]' : 'text-[#767067]'
                                }`}
                              >
                                {opt.measurement}
                              </span>
                            )}
                            {soldOutOpt && (
                              <span className="no-underline text-[9px] uppercase tracking-[0.06em] text-[#8C2D2D] ml-0.5">
                                Sold out
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Standalone Size Guide link when dimensions exist without a size selector */}
              {!variantState.visibleOptionGroups.some((g) => g.type === 'size') && showSizeGuide && (
                <div className="flex items-center justify-between text-xs text-[#5A554E]">
                  <span className="tabular-nums">
                    Dimensions: {variantState.effectiveDropLengthMm} mm drop
                    {product.widthMm ? ` × ${product.widthMm} mm` : ''} · {variantState.effectiveWeightGrams} g
                  </span>
                  <button
                    type="button"
                    onClick={() => setSizeGuideOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8A6D3B] underline underline-offset-4 hover:text-[#141311] transition-colors cursor-pointer shrink-0"
                  >
                    <Ruler className="w-3 h-3" strokeWidth={1.6} />
                    Size Guide
                  </button>
                </div>
              )}

              {selectionWarning && (
                <p className="text-xs text-[#8C2D2D] font-medium" role="alert">
                  {selectionWarning}
                </p>
              )}

              {/* Quantity Selector */}
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs tracking-[0.04em] font-medium text-[#141311]">
                  Quantity
                </span>
                <div className="inline-flex items-center border border-[#DDD8CF] bg-[#FFFFFF]">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    disabled={isSoldOut || isUnavailableCombo}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-9 text-center text-sm font-medium tabular-nums">
                    {isSoldOut || isUnavailableCombo ? 0 : clampedQty}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    disabled={isSoldOut || isUnavailableCombo || clampedQty >= maxSelectable}
                    onClick={() => setQuantity((q) => Math.min(maxSelectable, q + 1))}
                    className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Purchase CTAs */}
            <div className="space-y-3 pt-1">
              {onTryLive && isProductTryOnEligible(product) && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onTryLive(product);
                  }}
                  className="w-full min-h-[44px] py-3 px-5 bg-[#5C1D24] text-[#F8F6F1] text-xs tracking-[0.12em] uppercase font-medium hover:bg-[#49151B] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-[#DFD2BE]" aria-hidden="true" />
                  Try On With Camera
                </button>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isSoldOut || isUnavailableCombo}
                  onClick={handleAddClick}
                  className="min-h-[46px] py-3 px-5 border border-[#141311] text-[#141311] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#EFEDE7] transition-colors whitespace-nowrap disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSoldOut || isUnavailableCombo
                    ? 'Unavailable'
                    : justAdded
                      ? 'Added to Bag ✓'
                      : 'Add to Bag'}
                </button>
                <button
                  type="button"
                  disabled={isSoldOut || isUnavailableCombo}
                  onClick={handleBuyNowClick}
                  className="min-h-[46px] py-3 px-5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSoldOut || isUnavailableCombo ? 'Sold Out' : 'Buy Now'}
                </button>
              </div>

              {/* Payment Trust Strip directly beneath purchase buttons */}
              <PaymentTrustStrip
                variant="pdp"
                enabledMethods={enabledPaymentMethods}
              />

              <div className="pt-2">
                <PaymentMethodsBanner enabledMethods={enabledPaymentMethods} />
              </div>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[42px] py-2.5 px-4 border border-[#DDD8CF] bg-[#FFFFFF] text-[#5A554E] hover:text-[#141311] hover:border-[#8A6D3B] text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#8A6D3B]" aria-hidden="true" />
                Ask our stylist on WhatsApp
              </a>
            </div>

            {/* Delivery Estimator & Return Summary */}
            <form
              onSubmit={handleCheckPin}
              className="pt-4 border-t border-[#DDD8CF] space-y-2.5"
            >
              <label
                htmlFor="pdp-pin-check"
                className="flex items-center gap-1.5 text-xs font-medium text-[#141311]"
              >
                <Truck className="w-3.5 h-3.5 text-[#8A6D3B]" aria-hidden="true" />
                Delivery estimate &amp; serviceability
              </label>
              <div className="flex gap-2">
                <input
                  id="pdp-pin-check"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit PIN"
                  className="flex-1 min-h-[42px] px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] tabular-nums focus:border-[#8A6D3B] focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 py-2 border border-[#141311] text-[11px] uppercase tracking-[0.06em] font-medium text-[#141311] hover:bg-[#EFEDE7] transition-colors cursor-pointer"
                >
                  Check
                </button>
              </div>
              {pinNote && <p className="text-xs text-[#5A554E] leading-relaxed">{pinNote}</p>}
              <div className="text-[11px] text-[#5A554E] space-y-1 pt-1 leading-relaxed">
                <p>
                  • Dispatch in 1–2 business days · Free delivery above {formatINR(FREE_SHIPPING_THRESHOLD)} ({formatINR(STANDARD_SHIPPING_FEE)} below)
                </p>
                <p>
                  • Optional keepsake gift box (+{formatINR(GIFT_PACK_FEE)}) available at checkout
                </p>
                <p>
                  • 48-hour transit-damage replacement with uncut unboxing video (unworn items only)
                </p>
              </div>
            </form>

            {/* Expandable Product Details Accordion (strictly actual data) */}
            <div className="pt-2 border-t border-[#DDD8CF] divide-y divide-[#DDD8CF]">
              <details open className="group py-3">
                <summary className="flex items-center justify-between cursor-pointer list-none text-xs uppercase tracking-[0.14em] text-[#141311] font-medium">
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

              <details className="group py-3">
                <summary className="flex items-center justify-between cursor-pointer list-none text-xs uppercase tracking-[0.14em] text-[#141311] font-medium">
                  <span>Dimensions, Weight &amp; SKU</span>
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

              <details className="group py-3">
                <summary className="flex items-center justify-between cursor-pointer list-none text-xs uppercase tracking-[0.14em] text-[#141311] font-medium">
                  <span>Care Instructions</span>
                  <ChevronDown className="w-4 h-4 text-[#8A6D3B] transition-transform group-open:rotate-180" />
                </summary>
                <p className="pt-3 text-xs text-[#5A554E] leading-relaxed">{product.careNote}</p>
              </details>

              {product.packageContents && product.packageContents.trim() && (
                <details className="group py-3">
                  <summary className="flex items-center justify-between cursor-pointer list-none text-xs uppercase tracking-[0.14em] text-[#141311] font-medium">
                    <span>Package Contents</span>
                    <ChevronDown className="w-4 h-4 text-[#8A6D3B] transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="pt-3 text-xs text-[#5A554E] leading-relaxed">
                    {product.packageContents}
                  </p>
                </details>
              )}

              {(product.designInspiration || product.stylingNotes) && (
                <details className="group py-3">
                  <summary className="flex items-center justify-between cursor-pointer list-none text-xs uppercase tracking-[0.14em] text-[#141311] font-medium">
                    <span>Craft Story &amp; Styling</span>
                    <ChevronDown className="w-4 h-4 text-[#8A6D3B] transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="pt-3 space-y-3 text-xs text-[#5A554E] leading-relaxed">
                    {product.designInspiration && (
                      <div>
                        <p className="text-[#141311] font-medium mb-1">Design Inspiration</p>
                        <p>{product.designInspiration}</p>
                      </div>
                    )}
                    {product.stylingNotes && (
                      <div>
                        <p className="text-[#141311] font-medium mb-1">Styling Suggestions</p>
                        <p>{product.stylingNotes}</p>
                      </div>
                    )}
                  </div>
                </details>
              )}
            </div>

            {onOpenPolicy && (
              <TrustConversionStrip compact onOpenPolicy={onOpenPolicy} />
            )}
          </div>
        </div>

        {/* Genuine Customer Reviews for This Product */}
        <div
          id="pdp-customer-reviews"
          className="border-t border-[#DDD8CF] bg-[#F8F6F1] px-6 sm:px-8 lg:px-10 py-8 space-y-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h3 className="font-serif text-xl sm:text-2xl text-[#141311]">
                Customer Reviews
              </h3>
              {reviewsLoaded && reviewCount > 0 && (
                <p className="text-xs text-[#5A554E] mt-1 inline-flex items-center gap-1.5">
                  <span className="font-medium text-[#141311] tabular-nums">
                    {averageRating.toFixed(1)} / 5
                  </span>
                  <span>from {reviewCount} genuine {reviewCount === 1 ? 'review' : 'reviews'}</span>
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                const el = document.getElementById('reviews');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
              className="text-xs font-medium text-[#141311] underline underline-offset-4 decoration-[#8A6D3B]/60 hover:text-[#8A6D3B] cursor-pointer"
            >
              Write or browse all reviews
            </button>
          </div>

          {!reviewsLoaded ? (
            <p className="text-xs text-[#767067]">Loading customer reviews…</p>
          ) : reviewCount === 0 ? (
            <p className="text-xs text-[#5A554E]">
              No reviews yet for this design. Verified buyers can share their experience after delivery.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {productReviews.slice(0, 6).map((rev) => (
                <div
                  key={rev.id}
                  className="bg-[#FFFFFF] border border-[#DDD8CF] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#141311]">
                      {rev.authorName}
                      {rev.verifiedBuyer && (
                        <span className="ml-1.5 text-[10px] text-[#2B5D3A] font-normal">
                          · Verified buyer
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-0.5" aria-label={`${rev.rating} out of 5 stars`}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          className={`w-3 h-3 ${
                            n <= rev.rating
                              ? 'fill-[#8A6D3B] text-[#8A6D3B]'
                              : 'text-[#DDD8CF]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-[#5A554E] leading-relaxed">{rev.comment}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Product Discovery Sections (100% real catalog data) */}
        {(related.similar.length > 0 ||
          related.paired.length > 0 ||
          related.youMayAlsoLike.length > 0 ||
          related.recent.length > 0) && (
          <div className="border-t border-[#DDD8CF] bg-[#FFFFFF] px-6 sm:px-8 lg:px-10 py-10 space-y-10 pb-24 md:pb-10">
            {related.paired.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-serif text-xl sm:text-2xl text-[#141311]">
                    Frequently Paired Together
                  </h3>
                  <span className="text-[11px] text-[#5A554E]">Complete the festive edit</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {related.paired.map((pair) => (
                    <div
                      key={pair.id}
                      className="flex items-center gap-3.5 p-3 bg-[#F8F6F1] border border-[#DDD8CF]"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectProduct?.(pair)}
                        className="w-16 h-20 shrink-0 bg-[#EFEDE7] overflow-hidden cursor-pointer"
                      >
                        <ResilientImage
                          src={pair.image}
                          alt={pair.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => onSelectProduct?.(pair)}
                          className="font-serif text-base text-[#141311] truncate block hover:text-[#8A6D3B] text-left w-full cursor-pointer"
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

            {renderDiscoveryRow('Similar Designs', related.similar, `More in ${product.category}`)}
            {renderDiscoveryRow('You May Also Like', related.youMayAlsoLike)}
            {renderDiscoveryRow('Recently Viewed', related.recent)}
          </div>
        )}

        {/* Compact Sticky Mobile Buy Bar (< md only, ≤64px height) */}
        <div className="md:hidden sticky bottom-0 z-20 bg-[#F8F6F1]/98 backdrop-blur-sm border-t border-[#DDD8CF] px-4 py-2 flex items-center justify-between gap-3 h-[60px]">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#141311] truncate">
              {displayFinish || product.name}
            </p>
            <p className="text-xs text-[#5A554E] tabular-nums font-medium">
              {formatINR(effectivePrice)}
            </p>
          </div>
          <button
            type="button"
            disabled={isSoldOut || isUnavailableCombo}
            onClick={handleAddClick}
            className="min-h-[40px] px-4 bg-[#141311] text-[#F8F6F1] text-[11px] uppercase tracking-[0.08em] font-medium whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
          >
            {isSoldOut || isUnavailableCombo
              ? 'Sold Out'
              : needsSelection
                ? 'Choose Option'
                : justAdded
                  ? 'Added ✓'
                  : 'Add to Bag'}
          </button>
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
    </div>
  );
}

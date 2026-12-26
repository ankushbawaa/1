import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import { buildWhatsAppUrl } from '../data/products';
import { findBuiltinByPin } from '../data/indiaLocations';
import {
  FREE_SHIPPING_THRESHOLD,
  GIFT_PACK_FEE,
  IMAGE_TYPE_LABELS,
  Product,
  STANDARD_SHIPPING_FEE,
  formatINR,
  getProductGalleryMeta,
  getSavingsPercent,
  isProductTryOnEligible,
} from '../types';
import { ResilientImage } from './ResilientImage';

interface ProductDetailModalProps {
  product: Product | null;
  allProducts?: Product[];
  recentlyViewedIds?: string[];
  contactPhone: string;
  wishlisted: boolean;
  onToggleWishlist: (productId: string) => void;
  onSelectProduct?: (product: Product) => void;
  onClose: () => void;
  onAddToBag: (product: Product, finish: string, quantity: number) => void;
  onBookNow: (product: Product, finish: string, quantity: number) => void;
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
  wishlisted,
  onToggleWishlist,
  onSelectProduct,
  onClose,
  onAddToBag,
  onBookNow,
  onTryLive,
}: ProductDetailModalProps) {
  const [selectedFinish, setSelectedFinish] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [zoomScale, setZoomScale] = useState(1);
  const [pinInput, setPinInput] = useState('');
  const [pinNote, setPinNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef(1);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const galleryMeta = useMemo(
    () => (product ? getProductGalleryMeta(product) : []),
    [product]
  );

  useEffect(() => {
    if (product) {
      setSelectedFinish(product.finishes[0]?.label || 'Classic Gold');
      setQuantity(1);
      setActiveImageIdx(0);
      setZoomScale(1);
      setPinNote('');
      setCopied(false);
      setJustAdded(false);
      scrollContainerRef.current?.scrollTo({ top: 0 });
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomScale > 1) setZoomScale(1);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, zoomScale, onClose]);

  const related = useMemo(() => {
    if (!product || allProducts.length <= 1) {
      return { similar: [], youMayAlsoLike: [], paired: [], recent: [] };
    }
    const others = allProducts.filter((p) => p.id !== product.id);
    const similar = others
      .filter((p) => p.category === product.category)
      .slice(0, 3);
    const similarIds = new Set(similar.map((p) => p.id));
    const youMayAlsoLike = others
      .filter((p) => !similarIds.has(p.id))
      .slice(0, 4);
    const paired = others
      .filter((p) => p.category !== product.category)
      .slice(0, 2);
    const recent = recentlyViewedIds
      .filter((id) => id !== product.id)
      .map((id) => allProducts.find((p) => p.id === id))
      .filter((p): p is Product => Boolean(p))
      .slice(0, 4);
    return { similar, youMayAlsoLike, paired, recent };
  }, [product, allProducts, recentlyViewedIds]);

  if (!product) return null;

  const activeMedia = galleryMeta[activeImageIdx] || {
    url: product.image,
    type: 'main' as const,
    alt: product.imageAlt,
  };
  const stockQty = product.stockQty ?? 12;
  const isSoldOut = stockQty <= 0;
  const maxSelectable = Math.max(1, Math.min(10, stockQty));
  const savingsPct = getSavingsPercent(product);
  const lineSubtotal = product.price * quantity;
  const estimatedShipping =
    lineSubtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;

  const specRows: { label: string; value: string }[] = [
    { label: 'SKU', value: product.sku || '' },
    { label: 'Category', value: product.category },
    { label: 'Weight (per pair)', value: `${product.weightGrams} g` },
    { label: 'Drop Length', value: `${product.dropLengthMm} mm` },
    {
      label: 'Width',
      value: typeof product.widthMm === 'number' && product.widthMm > 0 ? `${product.widthMm} mm` : '',
    },
    { label: 'Base Metal', value: product.baseMetal || '' },
    { label: 'Finish / Plating', value: product.finishType || '' },
    { label: 'Stone Work', value: product.stoneType || '' },
    { label: 'Colour Tone', value: product.color || '' },
    { label: 'Closure / Backing', value: product.closureType || '' },
    { label: 'Material Composition', value: product.material },
    { label: 'Country of Origin', value: product.countryOfOrigin || '' },
    { label: 'Occasion', value: product.occasions || '' },
  ].filter((row) => Boolean(row.value?.trim()));

  const hasExtendedSpecs = Boolean(
    product.baseMetal || product.stoneType || product.closureType || product.widthMm
  );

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

  const handleAddClick = () => {
    if (isSoldOut) return;
    onAddToBag(product, selectedFinish, quantity);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 2200);
  };

  const whatsappUrl = buildWhatsAppUrl(
    contactPhone,
    `Hello Bawa & Co., I'm interested in "${product.name}"${product.sku ? ` (SKU: ${product.sku})` : ''} (${selectedFinish}) priced at ${formatINR(product.price)}. Could you share more details?`
  );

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
        {/* Top right floating controls */}
        <div className="sticky top-0 z-20 flex items-center justify-between px-4 py-3 bg-[#F8F6F1]/95 backdrop-blur-sm border-b border-[#DDD8CF]">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#5A554E] truncate pr-3">
            {product.category}
            {product.sku ? ` · ${product.sku}` : ''}
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="Copy product link"
              className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center bg-[#FFFFFF] text-[#141311] border border-[#DDD8CF] hover:border-[#8A6D3B] transition-colors"
              title="Copy product link"
            >
              {copied ? (
                <Check className="w-4 h-4 text-[#2B5D3A]" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onToggleWishlist(product.id)}
              aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
              aria-pressed={wishlisted}
              className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center bg-[#FFFFFF] text-[#141311] border border-[#DDD8CF] hover:border-[#8A6D3B] transition-colors"
            >
              <Heart
                className={`w-4 h-4 ${wishlisted ? 'fill-[#5C1D24] text-[#5C1D24]' : ''}`}
              />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close product details"
              className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center bg-[#FFFFFF] text-[#141311] border border-[#DDD8CF] hover:bg-[#EFEDE7] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main 2-column PDP layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left Multi-Image Gallery + Pinch-to-Zoom */}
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
                className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#F8F6F1]/92 border border-[#DDD8CF] text-[10px] uppercase tracking-[0.12em] text-[#141311]"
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
                      className={`shrink-0 flex flex-col items-center gap-1 ${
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
              <p className="text-xs text-[#5A554E] mb-4">{product.shortNote}</p>

              {/* Transparent Pricing */}
              <div className="flex flex-wrap items-baseline gap-2.5 tabular-nums mb-1.5">
                <span className="text-2xl font-medium text-[#141311]">
                  {formatINR(product.price)}
                </span>
                {product.compareAtPrice && product.compareAtPrice > product.price && (
                  <>
                    <span className="text-sm text-[#767067] line-through">
                      MRP {formatINR(product.compareAtPrice)}
                    </span>
                    <span className="text-xs font-medium text-[#5C1D24]">
                      Save {savingsPct}% ({formatINR(product.compareAtPrice - product.price)})
                    </span>
                  </>
                )}
              </div>
              <p className="text-[11px] text-[#5A554E]">
                Inclusive of applicable taxes · Shipping:{' '}
                {estimatedShipping === 0
                  ? 'Free insured delivery'
                  : `${formatINR(estimatedShipping)} (free at ${formatINR(FREE_SHIPPING_THRESHOLD)}+)`}
              </p>
            </div>

            <p className="text-sm text-[#5A554E] leading-[1.75]">{product.description}</p>

            {/* Availability & Finish */}
            <div className="space-y-4 pt-4 border-t border-[#DDD8CF]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#141311] font-medium">Availability</span>
                <span
                  className={
                    isSoldOut
                      ? 'text-[#8C2D2D] font-medium'
                      : stockQty <= 3
                      ? 'text-[#5C1D24] font-medium'
                      : 'text-[#2B5D3A] font-medium'
                  }
                >
                  {isSoldOut
                    ? 'Out of Stock'
                    : stockQty <= 3
                    ? `Only ${stockQty} left in studio`
                    : 'In Stock · Ready to dispatch'}
                </span>
              </div>

              <div>
                <span className="block text-xs tracking-[0.04em] font-medium text-[#141311] mb-2">
                  Finish:{' '}
                  <span className="font-normal text-[#5A554E]">{selectedFinish}</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {product.finishes.map((finish) => {
                    const active = selectedFinish === finish.label;
                    return (
                      <button
                        key={finish.label}
                        type="button"
                        onClick={() => setSelectedFinish(finish.label)}
                        className={`min-h-[40px] flex items-center gap-2 px-3.5 py-2 text-xs border transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'border-[#141311] bg-[#141311] text-[#F8F6F1]'
                            : 'border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] hover:border-[#8A6D3B]'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                          style={{ backgroundColor: finish.swatchHex }}
                          aria-hidden="true"
                        />
                        <span>{finish.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quantity Selector */}
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs tracking-[0.04em] font-medium text-[#141311]">
                  Quantity
                </span>
                <div className="inline-flex items-center border border-[#DDD8CF] bg-[#FFFFFF]">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    disabled={isSoldOut}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] transition-colors disabled:opacity-40"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-9 text-center text-sm font-medium tabular-nums">
                    {isSoldOut ? 0 : quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    disabled={isSoldOut || quantity >= maxSelectable}
                    onClick={() => setQuantity((q) => Math.min(maxSelectable, q + 1))}
                    className="w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] transition-colors disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Purchase CTAs */}
            <div className="space-y-2.5 pt-1">
              {onTryLive && isProductTryOnEligible(product) && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onTryLive(product);
                  }}
                  className="w-full min-h-[44px] py-3 px-5 bg-[#5C1D24] text-[#F8F6F1] text-xs tracking-[0.12em] uppercase font-medium hover:bg-[#49151B] transition-colors flex items-center justify-center gap-2"
                >
                  <Camera className="w-4 h-4 text-[#DFD2BE]" aria-hidden="true" />
                  Try On With Camera
                </button>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isSoldOut}
                  onClick={handleAddClick}
                  className="min-h-[46px] py-3 px-5 border border-[#141311] text-[#141311] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#EFEDE7] transition-colors whitespace-nowrap disabled:opacity-40"
                >
                  {isSoldOut ? 'Unavailable' : justAdded ? 'Added to Bag ✓' : 'Add to Bag'}
                </button>
                <button
                  type="button"
                  disabled={isSoldOut}
                  onClick={() => {
                    onBookNow(product, selectedFinish, quantity);
                    onClose();
                  }}
                  className="min-h-[46px] py-3 px-5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap disabled:opacity-40"
                >
                  {isSoldOut ? 'Sold Out' : 'Buy Now'}
                </button>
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

            {/* Delivery PIN Estimator & Policies */}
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
                  onChange={(e) =>
                    setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="Enter 6-digit PIN"
                  className="flex-1 min-h-[42px] px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] tabular-nums focus:border-[#8A6D3B] focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 py-2 border border-[#141311] text-[11px] uppercase tracking-[0.06em] font-medium text-[#141311] hover:bg-[#EFEDE7] transition-colors"
                >
                  Check
                </button>
              </div>
              {pinNote && <p className="text-xs text-[#5A554E] leading-relaxed">{pinNote}</p>}
              <div className="text-[11px] text-[#5A554E] space-y-1 pt-1 leading-relaxed">
                <p>
                  • Dispatch in 1–2 business days · Optional keepsake box (+{formatINR(GIFT_PACK_FEE)})
                </p>
                <p>
                  • 48-hour transit-damage replacement with uncut unboxing video (unworn items only)
                </p>
                <p className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#8A6D3B] shrink-0" aria-hidden="true" />
                  Server-verified Razorpay UPI/Card/Netbanking &amp; Cash on Delivery
                </p>
              </div>
            </form>

            {/* Structured Product Specifications (strictly populated values only) */}
            <div className="pt-4 border-t border-[#DDD8CF] space-y-3">
              <h3 className="text-xs uppercase tracking-[0.14em] text-[#8A6D3B] font-medium">
                Specifications &amp; Care
              </h3>
              <dl className="divide-y divide-[#DDD8CF]/70 text-xs">
                {specRows.map((row) => (
                  <div key={row.label} className="py-2 flex justify-between gap-4">
                    <dt className="text-[#141311] font-medium shrink-0">{row.label}</dt>
                    <dd className="text-[#5A554E] text-right">{row.value}</dd>
                  </div>
                ))}
                <div className="py-2 flex justify-between gap-4">
                  <dt className="text-[#141311] font-medium shrink-0">Care Instructions</dt>
                  <dd className="text-[#5A554E] text-right">{product.careNote}</dd>
                </div>
              </dl>
              {!hasExtendedSpecs && (
                <p className="text-[11px] text-[#767067] italic">
                  Additional atelier measurements (closure type, base metal &amp; width) coming soon.
                </p>
              )}
            </div>

            {/* Design Inspiration & Styling Notes (only when populated) */}
            {(product.designInspiration || product.stylingNotes) && (
              <div className="pt-4 border-t border-[#DDD8CF] space-y-3 text-xs text-[#5A554E] leading-relaxed">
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
            )}
          </div>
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
                        className="w-16 h-20 shrink-0 bg-[#EFEDE7] overflow-hidden"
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
                          className="font-serif text-base text-[#141311] truncate block hover:text-[#8A6D3B] text-left w-full"
                        >
                          {pair.name}
                        </button>
                        <p className="text-xs text-[#5A554E] tabular-nums mb-2">
                          {formatINR(pair.price)} · {pair.weightGrams}g
                        </p>
                        <button
                          type="button"
                          disabled={(pair.stockQty ?? 12) <= 0}
                          onClick={() =>
                            onAddToBag(
                              pair,
                              pair.finishes[0]?.label || 'Classic Gold',
                              1
                            )
                          }
                          className="text-xs font-medium text-[#141311] underline underline-offset-4 hover:text-[#8A6D3B] disabled:opacity-40"
                        >
                          + Add to Bag
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {renderDiscoveryRow(
              'Similar Designs',
              related.similar,
              `More in ${product.category}`
            )}
            {renderDiscoveryRow('You May Also Like', related.youMayAlsoLike)}
            {renderDiscoveryRow('Recently Viewed', related.recent)}
          </div>
        )}

        {/* Compact Sticky Mobile Buy Bar (< md only, ≤12% viewport height) */}
        <div className="md:hidden sticky bottom-0 z-20 bg-[#F8F6F1]/98 backdrop-blur-sm border-t border-[#DDD8CF] px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#141311] truncate">{product.name}</p>
            <p className="text-xs text-[#5A554E] tabular-nums font-medium">
              {formatINR(product.price)}
            </p>
          </div>
          <button
            type="button"
            disabled={isSoldOut}
            onClick={handleAddClick}
            className="min-h-[44px] px-5 bg-[#141311] text-[#F8F6F1] text-xs uppercase tracking-[0.08em] font-medium whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            {isSoldOut ? 'Sold Out' : justAdded ? 'Added ✓' : 'Add to Bag'}
          </button>
        </div>
      </div>
    </div>
  );
}

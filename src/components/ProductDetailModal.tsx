import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  Share2,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import { buildWhatsAppUrl } from '../data/products';
import { findBuiltinByPin } from '../data/indiaLocations';
import {
  Product,
  formatINR,
  getProductGallery,
  getSavingsPercent,
  isProductTryOnEligible,
} from '../types';
import { ResilientImage } from './ResilientImage';

interface ProductDetailModalProps {
  product: Product | null;
  contactPhone: string;
  wishlisted: boolean;
  onToggleWishlist: (productId: string) => void;
  onClose: () => void;
  onAddToBag: (product: Product, finish: string, quantity: number) => void;
  onBookNow: (product: Product, finish: string, quantity: number) => void;
  onTryLive?: (product: Product) => void;
}

const METRO_PREFIXES = new Set(['110', '400', '560', '600', '500', '700', '411', '380', '160', '143', '302']);

export function ProductDetailModal({
  product,
  contactPhone,
  wishlisted,
  onToggleWishlist,
  onClose,
  onAddToBag,
  onBookNow,
  onTryLive,
}: ProductDetailModalProps) {
  const [selectedFinish, setSelectedFinish] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinNote, setPinNote] = useState('');
  const [copied, setCopied] = useState(false);

  const gallery = useMemo(() => (product ? getProductGallery(product) : []), [product]);

  useEffect(() => {
    if (product) {
      setSelectedFinish(product.finishes[0]?.label || 'Classic Gold');
      setQuantity(1);
      setActiveImageIdx(0);
      setZoomed(false);
      setPinNote('');
      setCopied(false);
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomed) setZoomed(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, zoomed, onClose]);

  if (!product) return null;

  const activeImage = gallery[activeImageIdx] || product.image;
  const stockQty = product.stockQty ?? 12;
  const isSoldOut = stockQty <= 0;
  const maxSelectable = Math.max(1, Math.min(10, stockQty));
  const savingsPct = getSavingsPercent(product);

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
      setPinNote(`Deliverable to ${matches[0].city}, ${matches[0].state} in est. ${windowLabel}.`);
    } else {
      setPinNote(`Serviceable across India (PIN ${digits}) · Est. delivery ${windowLabel}.`);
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
    `Hello Bawa & Co., I'm interested in "${product.name}" (${selectedFinish}) priced at ${formatINR(product.price)}. Could you share more details?`
  );

  const getThumbCaption = (idx: number) => {
    if (idx === 0) return 'Studio view';
    if (idx === 1) return 'On-ear scale';
    return 'Packaging';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/65 backdrop-blur-[2px] p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl max-h-[92vh] overflow-y-auto bg-[#F8F6F1] border border-[#DDD8CF] grid grid-cols-1 md:grid-cols-2"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top right action controls */}
        <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label="Copy share link"
            className="w-9 h-9 flex items-center justify-center bg-[#F8F6F1]/90 text-[#141311] border border-[#DDD8CF] hover:border-[#8A6D3B] transition-colors"
            title="Copy product link"
          >
            {copied ? <Check className="w-4 h-4 text-[#2B5D3A]" /> : <Share2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => onToggleWishlist(product.id)}
            aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
            aria-pressed={wishlisted}
            className="w-9 h-9 flex items-center justify-center bg-[#F8F6F1]/90 text-[#141311] border border-[#DDD8CF] hover:border-[#8A6D3B] transition-colors"
          >
            <Heart
              className={`w-4 h-4 ${wishlisted ? 'fill-[#8A6D3B] text-[#8A6D3B]' : ''}`}
            />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="w-9 h-9 flex items-center justify-center bg-[#F8F6F1]/90 text-[#141311] border border-[#DDD8CF] hover:bg-[#EFEDE7] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Left Multi-Image Gallery + Zoom */}
        <div className="bg-[#EFEDE7] flex flex-col">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            aria-label={zoomed ? 'Exit image zoom' : 'Zoom product image'}
            className="relative flex-1 min-h-[360px] md:min-h-[480px] w-full overflow-hidden group cursor-zoom-in"
          >
            <ResilientImage
              src={activeImage}
              alt={`${product.name} — ${getThumbCaption(activeImageIdx)}`}
              fallbackLabel={product.name}
              className={`w-full h-full object-cover transition-transform duration-500 ${
                zoomed ? 'scale-150 cursor-zoom-out' : 'group-hover:scale-[1.03]'
              }`}
            />
            <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#F8F6F1]/90 border border-[#DDD8CF] text-[10px] uppercase tracking-[0.12em] text-[#141311]">
              <ZoomIn className="w-3 h-3" aria-hidden="true" />
              {zoomed ? 'Reset' : 'Zoom'}
            </span>
          </button>

          {gallery.length > 1 && (
            <div className="p-3 bg-[#F8F6F1] border-t border-[#DDD8CF] flex gap-2.5 overflow-x-auto">
              {gallery.map((src, idx) => {
                const active = idx === activeImageIdx;
                return (
                  <button
                    key={`${src}-${idx}`}
                    type="button"
                    onClick={() => {
                      setActiveImageIdx(idx);
                      setZoomed(false);
                    }}
                    className={`w-16 h-20 shrink-0 overflow-hidden border transition-colors ${
                      active ? 'border-[#141311]' : 'border-[#DDD8CF] opacity-70 hover:opacity-100'
                    }`}
                    aria-label={`View ${getThumbCaption(idx)}`}
                  >
                    <ResilientImage
                      src={src}
                      alt={getThumbCaption(idx)}
                      fallbackLabel=""
                      className="w-full h-full object-cover object-top"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Contiguous Purchase Module */}
        <div className="p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-[#5A554E] mb-3 pr-24">
              <span>{product.category}</span>
              <span aria-hidden="true">·</span>
              <span>{product.weightGrams}g</span>
              <span aria-hidden="true">·</span>
              <span>{product.dropLengthMm}mm drop</span>
            </div>

            <h2
              id="pdp-modal-title"
              className="font-serif text-3xl sm:text-4xl text-[#141311] leading-[1.1] mb-3"
            >
              {product.name}
            </h2>

            <div className="flex flex-wrap items-baseline gap-2.5 mb-5 tabular-nums">
              <span className="text-2xl font-medium text-[#141311]">
                {formatINR(product.price)}
              </span>
              {product.compareAtPrice && product.compareAtPrice > product.price && (
                <>
                  <span className="text-sm text-[#767067] line-through">
                    {formatINR(product.compareAtPrice)}
                  </span>
                  <span className="text-xs font-medium text-[#8A6D3B]">
                    Save {savingsPct}%
                  </span>
                </>
              )}
              <span className="text-xs text-[#5A554E]">Inclusive of taxes</span>
            </div>

            <p className="text-sm text-[#5A554E] leading-relaxed mb-5">
              {product.description}
            </p>

            <div className="border-t border-b border-[#DDD8CF] py-3.5 space-y-2 text-xs text-[#5A554E] mb-5">
              <div className="flex justify-between gap-4">
                <span className="text-[#141311] font-medium shrink-0">Craftsmanship</span>
                <span className="text-right">{product.material}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#141311] font-medium shrink-0">Availability</span>
                <span className={isSoldOut ? 'text-[#8C2D2D] font-medium' : 'text-[#2B5D3A] font-medium'}>
                  {isSoldOut ? 'Sold Out' : stockQty <= 3 ? `Only ${stockQty} left` : 'In Stock · Ready to dispatch'}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#141311] font-medium shrink-0">Care</span>
                <span className="text-right">{product.careNote}</span>
              </div>
            </div>

            {/* Finish Selector */}
            <div className="mb-5">
              <span className="block text-xs tracking-[0.04em] font-medium text-[#141311] mb-2">
                Finish: <span className="font-normal text-[#5A554E]">{selectedFinish}</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {product.finishes.map((finish) => {
                  const active = selectedFinish === finish.label;
                  return (
                    <button
                      key={finish.label}
                      type="button"
                      onClick={() => setSelectedFinish(finish.label)}
                      className={`flex items-center gap-2 px-3.5 py-2 text-xs border transition-colors whitespace-nowrap shrink-0 ${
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

            {/* Quantity Stepper */}
            <div className="flex items-center justify-between gap-4 mb-5">
              <span className="text-xs tracking-[0.04em] font-medium text-[#141311]">
                Quantity
              </span>
              <div className="inline-flex items-center border border-[#DDD8CF] bg-[#FFFFFF]">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={isSoldOut}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] transition-colors disabled:opacity-40"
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
                  className="w-9 h-9 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] transition-colors disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Delivery PIN Estimator */}
            <form onSubmit={handleCheckPin} className="pt-4 border-t border-[#DDD8CF] space-y-2">
              <label htmlFor="pdp-pin-check" className="flex items-center gap-1.5 text-xs font-medium text-[#141311]">
                <Truck className="w-3.5 h-3.5 text-[#8A6D3B]" aria-hidden="true" />
                Check estimated delivery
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
                  className="flex-1 px-3 py-2 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] tabular-nums focus:border-[#8A6D3B] focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-2 border border-[#141311] text-[11px] uppercase tracking-[0.06em] font-medium text-[#141311] hover:bg-[#EFEDE7] transition-colors"
                >
                  Check
                </button>
              </div>
              {pinNote && <p className="text-xs text-[#5A554E]">{pinNote}</p>}
            </form>
          </div>

          <div className="space-y-3 pt-2">
            {onTryLive && isProductTryOnEligible(product) && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onTryLive(product);
                }}
                className="w-full py-3 px-5 bg-[#5C1D24] text-[#F8F6F1] text-xs tracking-[0.12em] uppercase font-medium hover:bg-[#49151B] transition-colors flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4 text-[#DFD2BE]" aria-hidden="true" />
                TRY IT LIVE
              </button>
            )}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={isSoldOut}
                onClick={() => {
                  onAddToBag(product, selectedFinish, quantity);
                  onClose();
                }}
                className="flex-1 py-3 px-5 border border-[#141311] text-[#141311] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#EFEDE7] transition-colors whitespace-nowrap disabled:opacity-40"
              >
                {isSoldOut ? 'Unavailable' : 'Add to Bag'}
              </button>
              <button
                type="button"
                disabled={isSoldOut}
                onClick={() => {
                  onBookNow(product, selectedFinish, quantity);
                  onClose();
                }}
                className="flex-1 py-3 px-5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap disabled:opacity-40"
              >
                {isSoldOut ? 'Sold Out' : 'Book This Pair'}
              </button>
            </div>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 border border-[#DDD8CF] bg-[#FFFFFF] text-[#5A554E] hover:text-[#141311] hover:border-[#8A6D3B] text-xs flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#8A6D3B]" aria-hidden="true" />
              Ask our stylist on WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

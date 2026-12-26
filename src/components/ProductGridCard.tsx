import { Camera, Eye, Heart } from 'lucide-react';
import {
  Product,
  formatINR,
  getSavingsPercent,
  isProductTryOnEligible,
} from '../types';
import { getProductPriceRange, hasExplicitProductVariants } from '../lib/variants';
import { ResilientImage } from './ResilientImage';

interface ProductGridCardProps {
  product: Product;
  chosenFinish: string;
  badgeNote?: string;
  wishlisted?: boolean;
  onToggleWishlist?: (productId: string) => void;
  onSelectFinish: (productId: string, finishLabel: string) => void;
  onOpenDetail: (product: Product) => void;
  onAddToBag: (product: Product, finish: string, quantity: number) => void;
  onBookNow: (product: Product, finish: string, quantity: number) => void;
  onTryLive?: (product: Product) => void;
}

export function ProductGridCard({
  product,
  chosenFinish,
  badgeNote,
  wishlisted = false,
  onToggleWishlist,
  onSelectFinish,
  onOpenDetail,
  onAddToBag,
  onBookNow,
  onTryLive,
}: ProductGridCardProps) {
  const displayTag = badgeNote || product.tag;
  const hoverImage = product.galleryImages?.[0];
  const savingsPct = getSavingsPercent(product);
  const hasVariants = hasExplicitProductVariants(product);
  const priceRange = getProductPriceRange(product);
  const totalVariantStock = hasVariants
    ? (product.variants || [])
        .filter((v) => v.available !== false)
        .reduce((sum, v) => sum + Math.max(0, v.stockQty), 0)
    : undefined;
  const stockQty = hasVariants ? (totalVariantStock ?? 0) : (product.stockQty ?? 12);
  const isSoldOut = stockQty <= 0;
  const isLowStock = stockQty > 0 && stockQty <= 3;
  const primaryAlt = product.imageAlt?.trim() || `${product.name} — ${product.category} jhumka`;
  const hasMultipleOptions =
    hasVariants &&
    (product.variantOptions || []).filter((g) => g.values.length > 1).length > 1;

  return (
    <article className="group h-full flex flex-col">
      {/* Gallery plate image — swaps subtly to on-ear scale portrait on hover */}
      <div className="relative mb-4">
        <button
          type="button"
          onClick={() => onOpenDetail(product)}
          className="relative block w-full aspect-[4/5] bg-[#EFEDE7] overflow-hidden text-left"
          aria-label={`View details for ${product.name}`}
        >
          <ResilientImage
            src={product.image}
            alt={primaryAlt}
            loading="lazy"
            decoding="async"
            fallbackLabel={product.name}
            className={`w-full h-full object-cover transition-all duration-700 ease-out ${
              hoverImage
                ? 'group-hover:opacity-0 group-hover:scale-[1.03]'
                : 'group-hover:scale-[1.035]'
            }`}
          />
          {hoverImage && (
            <ResilientImage
              src={hoverImage}
              alt={`${product.name} worn view`}
              loading="lazy"
              decoding="async"
              fallbackLabel={product.name}
              className="absolute inset-0 w-full h-full object-cover object-top opacity-0 transition-opacity duration-700 ease-out group-hover:opacity-100"
            />
          )}
          <span className="hidden sm:inline-flex items-center gap-1.5 absolute bottom-3 right-3 px-2.5 py-1.5 bg-[#F8F6F1]/92 border border-[#DDD8CF] text-[10px] uppercase tracking-[0.12em] text-[#141311] opacity-0 group-hover:opacity-100 transition-opacity duration-300">
            <Eye className="w-3 h-3" aria-hidden="true" />
            Quick View
          </span>
        </button>

        {onToggleWishlist && (
          <button
            type="button"
            onClick={() => onToggleWishlist(product.id)}
            aria-label={
              wishlisted
                ? `Remove ${product.name} from wishlist`
                : `Save ${product.name} to wishlist`
            }
            aria-pressed={wishlisted}
            className="absolute top-3 right-3 w-11 h-11 sm:w-9 sm:h-9 flex items-center justify-center bg-[#F8F6F1]/92 border border-[#DDD8CF] text-[#141311] hover:border-[#8A6D3B] transition-colors"
          >
            <Heart
              className={`w-4 h-4 ${
                wishlisted ? 'fill-[#5C1D24] text-[#5C1D24]' : 'text-[#141311]'
              }`}
              aria-hidden="true"
            />
          </button>
        )}

        {onTryLive && isProductTryOnEligible(product) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTryLive(product);
            }}
            aria-label={`Try ${product.name} live with camera`}
            className="absolute top-3 left-3 px-2.5 min-h-[36px] sm:h-8 flex items-center gap-1.5 bg-[#5C1D24]/92 text-[#F8F6F1] border border-[#DFD2BE]/40 text-[10px] uppercase tracking-[0.1em] font-medium hover:bg-[#49151B] transition-colors"
          >
            <Camera className="w-3 h-3" aria-hidden="true" />
            <span>Try Live</span>
          </button>
        )}

        {isSoldOut && (
          <span className="absolute bottom-3 left-3 px-2.5 py-1 bg-[#141311] text-[#F8F6F1] text-[10px] uppercase tracking-[0.14em] font-medium">
            Sold Out
          </span>
        )}
      </div>

      {/* Quiet unboxed editorial caption */}
      <div className="flex-1 flex flex-col">
        <div className="flex items-center justify-between gap-2 text-[11px] tracking-[0.06em] text-[#5A554E] mb-1.5">
          <span>
            {product.category}
            <span aria-hidden="true" className="mx-1.5">
              ·
            </span>
            {product.weightGrams}g
          </span>
          {isLowStock ? (
            <span className="text-[#5C1D24] font-medium whitespace-nowrap">
              {stockQty} left
            </span>
          ) : savingsPct > 0 ? (
            <span className="text-[#8A6D3B] font-medium whitespace-nowrap">
              Save {savingsPct}%
            </span>
          ) : (
            displayTag && (
              <span className="text-[#8A6D3B] font-medium whitespace-nowrap">
                {displayTag}
              </span>
            )
          )}
        </div>

        <h3 className="font-serif text-[21px] text-[#141311] leading-snug mb-1">
          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="text-left hover:underline underline-offset-4 decoration-[#8A6D3B]"
          >
            {product.name}
          </button>
        </h3>

        <p className="text-[13px] text-[#5A554E] leading-relaxed mb-4 line-clamp-2">
          {product.shortNote}
        </p>

        <div className="mt-auto space-y-3.5 pt-3 border-t border-[#DDD8CF]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {product.finishes.map((finish) => {
                const isActive = chosenFinish === finish.label;
                return (
                  <button
                    key={finish.label}
                    type="button"
                    title={finish.label}
                    aria-label={`Select ${finish.label} finish for ${product.name}`}
                    onClick={() => onSelectFinish(product.id, finish.label)}
                    className={`w-5 h-5 sm:w-4 sm:h-4 rounded-full border p-[2px] transition-colors shrink-0 ${
                      isActive
                        ? 'border-[#141311]'
                        : 'border-transparent hover:border-[#8A6D3B]'
                    }`}
                  >
                    <span
                      className="block w-full h-full rounded-full border border-black/15"
                      style={{ backgroundColor: finish.swatchHex }}
                    />
                  </button>
                );
              })}
              <span className="text-xs text-[#5A554E] truncate">
                {chosenFinish}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 shrink-0 tabular-nums">
              {!priceRange.varies && product.compareAtPrice && product.compareAtPrice > product.price && (
                <span className="text-xs text-[#767067] line-through">
                  {formatINR(product.compareAtPrice)}
                </span>
              )}
              <span className="text-[15px] font-medium text-[#141311]">
                {priceRange.varies ? `From ${formatINR(priceRange.min)}` : formatINR(priceRange.min)}
              </span>
            </div>
          </div>

          {hasMultipleOptions ? (
            <button
              type="button"
              onClick={() => onOpenDetail(product)}
              className="w-full min-h-[44px] sm:min-h-[40px] py-2.5 px-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.06em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap"
            >
              {isSoldOut ? 'View Details (Sold Out)' : 'Select Options'}
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isSoldOut}
                onClick={() => onAddToBag(product, chosenFinish, 1)}
                className="min-h-[44px] sm:min-h-[40px] py-2.5 px-3 border border-[#141311] text-[#141311] text-xs tracking-[0.04em] font-medium hover:bg-[#EFEDE7] transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSoldOut ? 'Unavailable' : 'Add to Bag'}
              </button>
              <button
                type="button"
                disabled={isSoldOut}
                onClick={() => onBookNow(product, chosenFinish, 1)}
                className="min-h-[44px] sm:min-h-[40px] py-2.5 px-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.04em] font-medium hover:bg-[#262420] transition-colors whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSoldOut ? 'Sold Out' : 'Buy Now'}
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

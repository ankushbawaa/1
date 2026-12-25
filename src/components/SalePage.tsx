import { useMemo } from 'react';
import { ArrowRight, Gift, Truck } from 'lucide-react';
import {
  FREE_SHIPPING_THRESHOLD,
  GIFT_PACK_FEE,
  Product,
  STANDARD_SHIPPING_FEE,
  formatINR,
} from '../types';
import { ProductGridCard } from './ProductGridCard';
import { ScrollReveal } from './ScrollReveal';

interface SalePageProps {
  products: Product[];
  activeFinishes: Record<string, string>;
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
  onSelectFinish: (productId: string, finishLabel: string) => void;
  onOpenDetail: (product: Product) => void;
  onAddToBag: (product: Product, finish: string, quantity: number) => void;
  onBookNow: (product: Product, finish: string, quantity: number) => void;
  onTryLive?: (product: Product) => void;
  onNavigateBestSellers: () => void;
  onNavigateOrder: () => void;
}

export function SalePage({
  products,
  activeFinishes,
  wishlistIds,
  onToggleWishlist,
  onSelectFinish,
  onOpenDetail,
  onAddToBag,
  onBookNow,
  onTryLive,
  onNavigateBestSellers,
  onNavigateOrder,
}: SalePageProps) {
  const saleProducts = useMemo(() => {
    const markedDown = products.filter(
      (p) => Boolean(p.compareAtPrice && p.compareAtPrice > p.price)
    );
    const tagged = products.filter((p) => {
      const t = (p.tag || '').toLowerCase();
      return (
        (t.includes('sale') ||
          t.includes('offer') ||
          t.includes('festive') ||
          t.includes('limited')) &&
        !markedDown.some((m) => m.id === p.id)
      );
    });
    const combined = [...markedDown, ...tagged];
    return combined.length > 0 ? combined : products.filter((p) => p.price <= 2800);
  }, [products]);

  return (
    <section className="min-h-[calc(100vh-4rem)] bg-[#F8F6F1]">
      <div className="bg-[#141311] text-[#F8F6F1] px-6 lg:px-10 py-16 lg:py-24 overflow-hidden">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-8 hero-enter-left">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#C8B99E] mb-3.5">
              Seasonal Edit
            </p>
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[56px] leading-[1.06] mb-4">
              The Sale &amp; Value Edit
            </h1>
            <p className="text-sm sm:text-[15px] text-[#D7D2C8] max-w-xl leading-relaxed">
              Small-batch pairs and limited-run finishes offered at direct-from-atelier privileges — transparent savings with zero hidden markups.
            </p>
          </div>
          <div className="lg:col-span-4 flex lg:justify-end hero-enter-right">
            <button
              type="button"
              onClick={onNavigateOrder}
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#F8F6F1] text-[#141311] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#EFEDE7] transition-colors whitespace-nowrap"
            >
              Proceed to Checkout
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="border-b border-[#DDD8CF] bg-[#FFFFFF] px-6 lg:px-10 py-7">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8 md:divide-x md:divide-[#DDD8CF]">
          <ScrollReveal direction="left">
            <div className="flex items-start gap-4">
              <Truck className="w-4 h-4 text-[#8A6D3B] shrink-0 mt-1" aria-hidden="true" />
              <div>
                <p className="font-serif text-xl text-[#141311]">
                  Free Insured Delivery over {formatINR(FREE_SHIPPING_THRESHOLD)}
                </p>
                <p className="text-xs text-[#5A554E] mt-1">
                  Orders below {formatINR(FREE_SHIPPING_THRESHOLD)} ship across India for a flat {formatINR(STANDARD_SHIPPING_FEE)}.
                </p>
              </div>
            </div>
          </ScrollReveal>
          <ScrollReveal direction="right" delayMs={80} className="md:pl-8">
            <div className="flex items-start gap-4">
              <Gift className="w-4 h-4 text-[#8A6D3B] shrink-0 mt-1" aria-hidden="true" />
              <div>
                <p className="font-serif text-xl text-[#141311]">
                  Optional Heirloom Gift Pack (+{formatINR(GIFT_PACK_FEE)})
                </p>
                <p className="text-xs text-[#5A554E] mt-1">
                  Cushioned keepsake presentation with ribbon wrap, selectable at checkout.
                </p>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 lg:px-10 py-16 lg:py-24">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-14">
          {saleProducts.map((product, idx) => {
            const chosenFinish =
              activeFinishes[product.id] || product.finishes[0]?.label || 'Classic Gold';
            const col = idx % 3;
            const direction = col === 0 ? 'left' : col === 2 ? 'right' : 'up';
            return (
              <ScrollReveal
                key={product.id}
                direction={direction}
                delayMs={col * 80}
                className="h-full"
              >
                <ProductGridCard
                  product={product}
                  chosenFinish={chosenFinish}
                  wishlisted={wishlistIds.includes(product.id)}
                  onToggleWishlist={onToggleWishlist}
                  badgeNote={product.tag || 'Atelier Privilege'}
                  onSelectFinish={onSelectFinish}
                  onOpenDetail={onOpenDetail}
                  onAddToBag={onAddToBag}
                  onBookNow={onBookNow}
                  onTryLive={onTryLive}
                />
              </ScrollReveal>
            );
          })}
        </div>

        <div className="mt-20 pt-10 border-t border-[#DDD8CF] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-sm text-[#5A554E]">
            Every listed price matches the exact server-verified checkout total.
          </p>
          <button
            type="button"
            onClick={onNavigateBestSellers}
            className="inline-flex items-center gap-2 text-xs tracking-[0.06em] uppercase font-medium text-[#141311] underline underline-offset-4 hover:text-[#8A6D3B] transition-colors whitespace-nowrap"
          >
            Browse Best Sellers
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

import { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { Product } from '../types';
import { ProductGridCard } from './ProductGridCard';
import { ScrollReveal } from './ScrollReveal';

interface BestSellersPageProps {
  products: Product[];
  activeFinishes: Record<string, string>;
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
  onSelectFinish: (productId: string, finishLabel: string) => void;
  onOpenDetail: (product: Product) => void;
  onAddToBag: (product: Product, finish: string, quantity: number) => void;
  onBookNow: (product: Product, finish: string, quantity: number) => void;
  onTryLive?: (product: Product) => void;
  onNavigateHome: () => void;
  onNavigateSale: () => void;
}

export function BestSellersPage({
  products,
  activeFinishes,
  wishlistIds,
  onToggleWishlist,
  onSelectFinish,
  onOpenDetail,
  onAddToBag,
  onBookNow,
  onTryLive,
  onNavigateHome,
  onNavigateSale,
}: BestSellersPageProps) {
  const bestSellers = useMemo(() => {
    const tagged = products.filter((p) => {
      const t = (p.tag || '').toLowerCase();
      return (
        t.includes('best') ||
        t.includes('signature') ||
        t.includes('popular') ||
        t.includes('most loved')
      );
    });
    if (tagged.length >= 3) return tagged;
    const seen = new Set(tagged.map((p) => p.id));
    const extras = products
      .filter((p) => !seen.has(p.id))
      .slice(0, Math.max(0, 4 - tagged.length));
    return [...tagged, ...extras];
  }, [products]);

  return (
    <section className="min-h-[calc(100vh-4rem)] py-16 lg:py-24 px-6 lg:px-10 bg-[#F8F6F1]">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-10 mb-14 border-b border-[#DDD8CF]">
          <ScrollReveal direction="left" className="max-w-2xl">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-3">
              Signature Archive
            </p>
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[56px] text-[#141311] leading-[1.06] mb-4">
              Best Sellers
            </h1>
            <p className="text-sm sm:text-[15px] text-[#5A554E] leading-relaxed max-w-xl">
              Our most-requested handcrafted jhumkas — chosen for balanced dome weight, hand-set stone work, and enduring festive composure across every celebration.
            </p>
          </ScrollReveal>
          <ScrollReveal direction="right" delayMs={80} className="shrink-0">
            <button
              type="button"
              onClick={onNavigateSale}
              className="inline-flex items-center gap-2 px-5 py-2.5 border border-[#141311] text-xs tracking-[0.06em] uppercase font-medium text-[#141311] hover:bg-[#EFEDE7] transition-colors whitespace-nowrap"
            >
              View Sale Edit
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </ScrollReveal>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-14">
          {bestSellers.map((product, idx) => {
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
            Explore every silhouette in the Maison Aurelle collection.
          </p>
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            Full Collection
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

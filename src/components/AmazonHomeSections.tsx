import { useRef } from 'react';
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react';
import { Product, formatINR } from '../types';
import { ProductGridCard } from './ProductGridCard';
import { ResilientImage } from './ResilientImage';
import { CURATED_COLLECTIONS, EDITORIAL_HERO_SRC } from '../data/products';

interface AmazonHomeSectionsProps {
  products: Product[];
  activeFinishes: Record<string, string>;
  wishlistIds: string[];
  recentlyViewedIds: string[];
  onToggleWishlist: (productId: string) => void;
  onSelectFinish: (productId: string, finishLabel: string) => void;
  onOpenDetail: (product: Product) => void;
  onAddToBag: (product: Product, finish: string, quantity: number) => void;
  onBookNow: (product: Product, finish: string, quantity: number) => void;
  onTryLive?: (product: Product) => void;
  onSelectCategory: (category: string, search?: string) => void;
  onNavigatePage: (page: string) => void;
}

interface PromoCard {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  image: string;
  categoryFilter?: string;
  searchKeyword?: string;
}

const PROMO_CARDS: PromoCard[] = [
  {
    id: 'heritage',
    title: 'The Heritage Collection',
    subtitle: 'Antique temple gold & jadau polki masterpieces',
    badge: 'Royal Heirloom',
    image: 'https://images.unsplash.com/photo-1617038260897-41a1f14a8ca0?q=80&w=1000&auto=format&fit=crop',
    categoryFilter: 'Antique Gold',
  },
  {
    id: 'festive',
    title: 'Festive Elegance Edit',
    subtitle: 'Exquisite meenakari & pearl-drop jhumkas for celebrations',
    badge: 'Wedding & Festive',
    image: 'https://images.unsplash.com/photo-1535632066927-ab7c9ab60908?q=80&w=1000&auto=format&fit=crop',
    categoryFilter: 'Bridal Kundan',
  },
  {
    id: 'royal_jhumka',
    title: 'The Royal Jhumka Edit',
    subtitle: 'Hand-wired cascading bells in gold and silver finish',
    badge: 'Signature Craft',
    image: 'https://images.unsplash.com/photo-1630019852942-f89202989a59?q=80&w=1000&auto=format&fit=crop',
    categoryFilter: 'Bridal Kundan',
  },
  {
    id: 'handcrafted',
    title: 'Handcrafted With Love',
    subtitle: 'Meticulously crafted by master artisans in small batches',
    badge: 'Atelier Artisan',
    image: 'EDITORIAL_ATELIER_SRC',
    searchKeyword: 'Handcrafted',
  },
  {
    id: 'new_arrivals',
    title: 'New Season Arrivals',
    subtitle: 'Be the first to wear our latest limited-run statement drops',
    badge: 'Fresh Drop',
    image: 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?q=80&w=1000&auto=format&fit=crop',
    searchKeyword: 'New',
  },
];

export function AmazonHomeSections({
  products,
  activeFinishes,
  wishlistIds,
  recentlyViewedIds,
  onToggleWishlist,
  onSelectFinish,
  onOpenDetail,
  onAddToBag,
  onBookNow,
  onTryLive,
  onSelectCategory,
  onNavigatePage,
}: AmazonHomeSectionsProps) {
  const scrollContainerRef = useRef<Record<string, HTMLDivElement | null>>({});

  const scrollStrip = (key: string, direction: 'left' | 'right') => {
    const el = scrollContainerRef.current[key];
    if (!el) return;
    const scrollAmount = direction === 'left' ? -420 : 420;
    el.scrollBy({ left: scrollAmount, behavior: 'smooth' });
  };

  const trendingProducts = products.filter((p) => p.featured || p.weightGrams >= 25).slice(0, 10);
  const bestsellerProducts = products.filter((p) => (p.tag || '').toLowerCase().includes('bestseller') || p.price > 1200).slice(0, 10);
  const newArrivalsProducts = products.slice(0, 10);
  const under299Products = products.filter((p) => p.price <= 299).slice(0, 10);
  const under499Products = products.filter((p) => p.price <= 499).slice(0, 10);
  const festiveProducts = products.filter((p) => p.category === 'Bridal Kundan' || p.category === 'Antique Gold').slice(0, 10);
  const heritageProducts = products.filter((p) => p.category === 'Bridal Kundan' || p.category === 'Pearl Drop').slice(0, 10);
  const customerFavourites = products.slice().reverse().slice(0, 10);
  const recentlyViewedProducts = products.filter((p) => recentlyViewedIds.includes(p.id));
  const recommendedProducts = products.filter((p) => p.category === 'Pearl Drop' || p.category === 'Meenakari').slice(0, 10);

  const renderProductStrip = (
    key: string,
    title: string,
    subtitle: string,
    items: Product[],
    viewAllAction?: () => void
  ) => {
    if (items.length === 0) return null;

    return (
      <section className="border-b border-[#DDD8CF] bg-[#FFFFFF] py-10 px-4 sm:px-8 lg:px-12">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-end justify-between mb-6">
            <div>
              <p className="text-[11px] uppercase tracking-[0.16em] text-[#8A6D3B] mb-1">
                {subtitle}
              </p>
              <h2 className="font-serif text-2xl sm:text-3xl text-[#141311] leading-tight">
                {title}
              </h2>
            </div>
            <div className="flex items-center gap-3">
              {viewAllAction && (
                <button
                  type="button"
                  onClick={viewAllAction}
                  className="text-xs uppercase tracking-[0.08em] font-medium text-[#141311] hover:text-[#8A6D3B] underline underline-offset-4 decoration-[#8A6D3B]/40 transition-colors whitespace-nowrap"
                >
                  View All ({items.length})
                </button>
              )}
              <div className="hidden sm:flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollStrip(key, 'left')}
                  aria-label={`Scroll ${title} left`}
                  className="w-9 h-9 flex items-center justify-center border border-[#DDD8CF] bg-[#F8F6F1] text-[#141311] hover:bg-[#EFEDE7] transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollStrip(key, 'right')}
                  aria-label={`Scroll ${title} right`}
                  className="w-9 h-9 flex items-center justify-center border border-[#DDD8CF] bg-[#F8F6F1] text-[#141311] hover:bg-[#EFEDE7] transition-colors"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div
            ref={(node) => {
              scrollContainerRef.current[key] = node;
            }}
            className="flex items-stretch gap-5 overflow-x-auto pb-4 pt-1 snap-x scrollbar-none"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {items.map((product) => {
              const chosenFinish = activeFinishes[product.id] || product.finishes[0]?.label || '';
              const wishlisted = wishlistIds.includes(product.id);
              return (
                <div key={product.id} className="w-[260px] sm:w-[290px] shrink-0 snap-start">
                  <div className="h-full border border-[#DDD8CF] bg-[#F8F6F1] p-3.5 hover:border-[#8A6D3B] transition-colors">
                    <ProductGridCard
                      product={product}
                      chosenFinish={chosenFinish}
                      wishlisted={wishlisted}
                      onToggleWishlist={onToggleWishlist}
                      onSelectFinish={onSelectFinish}
                      onOpenDetail={onOpenDetail}
                      onAddToBag={onAddToBag}
                      onBookNow={onBookNow}
                      onTryLive={onTryLive}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-0">
      {/* 1. Amazon-Style Promotional Banner Carousel / Cards */}
      <section className="bg-[#F8F6F1] border-b border-[#DDD8CF] py-8 px-4 sm:px-8 lg:px-12">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-between mb-5">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-[#8A6D3B] mb-1">
                Curated Editorial Spotlights
              </p>
              <h2 className="font-serif text-2xl sm:text-3xl text-[#141311]">
                Featured Campaigns &amp; Collections
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {PROMO_CARDS.map((card, idx) => (
              <div
                key={card.id}
                className={`relative group overflow-hidden border border-[#DDD8CF] bg-[#FFFFFF] ${
                  idx === 0 ? 'md:col-span-2 lg:col-span-2 min-h-[340px]' : 'min-h-[300px]'
                } flex flex-col justify-end p-6 sm:p-8`}
              >
                <div className="absolute inset-0 z-0 overflow-hidden">
                  <ResilientImage
                    src={card.image === 'EDITORIAL_ATELIER_SRC' ? EDITORIAL_HERO_SRC : card.image}
                    alt={card.title}
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#141311]/85 via-[#141311]/30 to-transparent" />
                </div>

                <div className="relative z-10">
                  <span className="inline-block px-2.5 py-1 bg-[#8A6D3B] text-[#F8F6F1] text-[10px] uppercase tracking-[0.14em] font-medium mb-3">
                    {card.badge}
                  </span>
                  <h3 className="font-serif text-2xl sm:text-3xl text-[#F8F6F1] leading-tight mb-2">
                    {card.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#F8F6F1]/85 max-w-md mb-5 leading-relaxed">
                    {card.subtitle}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (card.categoryFilter) {
                        onSelectCategory(card.categoryFilter);
                      } else if (card.searchKeyword) {
                        onSelectCategory('All', card.searchKeyword);
                      }
                      const el = document.getElementById('collection');
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="min-h-[42px] px-6 py-2.5 bg-[#F8F6F1] text-[#141311] text-xs uppercase tracking-[0.1em] font-medium hover:bg-[#8A6D3B] hover:text-[#F8F6F1] transition-colors whitespace-nowrap"
                  >
                    Shop Now
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Shop by Category Tiles */}
      <section className="bg-[#FFFFFF] border-b border-[#DDD8CF] py-16 px-4 sm:px-8 lg:px-12">
        <div className="max-w-7xl mx-auto">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-2">
              Traditional Craft Families
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#141311] mb-3">
              Shop by Category
            </h2>
            <p className="text-sm text-[#5A554E] leading-relaxed">
              Explore authentic handcrafted Indian artificial jewellery categorised by regional artistry and material fineness.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-6">
            {CURATED_COLLECTIONS.map((col) => (
              <button
                key={col.id}
                type="button"
                onClick={() => {
                  onSelectCategory(col.filterCategory, col.searchKeyword);
                  const el = document.getElementById('collection');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
                className="group block text-center bg-[#F8F6F1] border border-[#DDD8CF] p-4 hover:border-[#8A6D3B] transition-colors"
              >
                <div className="aspect-square bg-[#EFEDE7] overflow-hidden rounded-full mb-3 max-w-[120px] mx-auto border border-[#DDD8CF]">
                  <ResilientImage
                    src={col.image}
                    alt={col.title}
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                  />
                </div>
                <h3 className="font-serif text-base text-[#141311] group-hover:text-[#8A6D3B] transition-colors mb-1">
                  {col.title}
                </h3>
                <p className="text-[11px] text-[#5A554E] line-clamp-1">{col.subtitle}</p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Amazon-Style Discovery Strips */}
      {renderProductStrip('trending', 'Trending Now in Indian Jewellery', 'Curated Popularity', trendingProducts, () => {
        onSelectCategory('All');
        const el = document.getElementById('collection');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      })}

      {renderProductStrip('bestsellers', 'Signature Bestsellers', 'Most Loved Worldwide', bestsellerProducts, () => {
        onNavigatePage('bestsellers');
      })}

      {renderProductStrip('new_arrivals', 'New Arrivals & Fresh Drops', 'Atelier Fresh', newArrivalsProducts, () => {
        onSelectCategory('All', 'New');
        const el = document.getElementById('collection');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      })}

      {renderProductStrip('under299', 'Affordable Elegance Under ₹299', 'Value Edit', under299Products, () => {
        onSelectCategory('All', '299');
        const el = document.getElementById('collection');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      })}

      {renderProductStrip('under499', 'Exquisite Choices Under ₹499', 'Special Value', under499Products, () => {
        onSelectCategory('All', '499');
        const el = document.getElementById('collection');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      })}

      {renderProductStrip('festive', 'Festive & Wedding Edit', 'Celebration Ready', festiveProducts, () => {
        onSelectCategory('Bridal Kundan');
        const el = document.getElementById('collection');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      })}

      {renderProductStrip('heritage_strip', 'Royal Heritage Collection', 'Temple & Polki Kundan', heritageProducts, () => {
        onSelectCategory('Antique Gold');
        const el = document.getElementById('collection');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      })}

      {recentlyViewedProducts.length > 0 &&
        renderProductStrip('recently_viewed', 'Recently Viewed Products', 'Your Browsing History', recentlyViewedProducts)}

      {renderProductStrip('recommended', 'Recommended For You', 'Tailored Selection', recommendedProducts, () => {
        onSelectCategory('Pearl Drop');
        const el = document.getElementById('collection');
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      })}

      {/* Brand Story Section */}
      <section className="bg-[#141311] text-[#F8F6F1] py-20 lg:py-28 px-6 sm:px-8 lg:px-12 text-center">
        <div className="max-w-3xl mx-auto">
          <Sparkles className="w-8 h-8 text-[#8A6D3B] mx-auto mb-6" />
          <p className="text-xs uppercase tracking-[0.25em] text-[#8A6D3B] mb-4">
            The Maison Aurelle Philosophy
          </p>
          <h2 className="font-serif text-3xl sm:text-5xl text-[#F8F6F1] leading-tight mb-8">
            &ldquo;Tradition Is Not Meant To Be Forgotten. It Is Meant To Be Lived.&rdquo;
          </h2>
          <p className="text-sm sm:text-base text-[#D0CBC1] leading-relaxed mb-10 max-w-2xl mx-auto">
            Bawa &amp; Co. brings back the timeless beauty of traditional Indian craftsmanship through handcrafted jhumkas, celebrating human artistry, cultural heritage, and lifelong memories. Every piece is wired by hand in small artisan batches with uncompromising attention to detail.
          </p>
          <button
            type="button"
            onClick={() => onNavigatePage('about')}
            className="min-h-[46px] inline-flex items-center px-8 py-3 bg-[#8A6D3B] text-[#F8F6F1] text-xs uppercase tracking-[0.12em] font-medium hover:bg-[#9B7D48] transition-colors whitespace-nowrap"
          >
            Read Our Full Story
          </button>
        </div>
      </section>
    </div>
  );
}

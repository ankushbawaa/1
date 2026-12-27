import { useMemo } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { CURATED_COLLECTIONS, CuratedCollectionItem } from '../data/products';
import { Product, ProductCategory } from '../types';
import { ProductGridCard } from './ProductGridCard';
import { ScrollReveal } from './ScrollReveal';

export function categoryToSlug(category: ProductCategory): string {
  switch (category) {
    case 'Bridal Kundan':
      return 'polki-kundan';
    case 'Antique Gold':
      return 'temple-gold';
    case 'Meenakari':
      return 'meenakari';
    case 'Pearl Drop':
      return 'pearl-drops';
    case 'Oxidized Silver':
      return 'oxidized-silver';
    default:
      return 'all';
  }
}

export function slugToCategory(slug: string): ProductCategory {
  const clean = slug.trim().toLowerCase();
  if (clean === 'polki-kundan' || clean === 'bridal-kundan' || clean === 'kundan' || clean === 'polki') {
    return 'Bridal Kundan';
  }
  if (clean === 'temple-gold' || clean === 'antique-gold' || clean === 'temple') {
    return 'Antique Gold';
  }
  if (clean === 'meenakari' || clean === 'rose-meenakari') {
    return 'Meenakari';
  }
  if (clean === 'pearl-drops' || clean === 'pearl-drop' || clean === 'pearls') {
    return 'Pearl Drop';
  }
  if (clean === 'oxidized-silver' || clean === 'everyday' || clean === 'silver') {
    return 'Oxidized Silver';
  }
  return 'All';
}

interface CollectionPageProps {
  slug: string;
  products: Product[];
  activeFinishes: Record<string, string>;
  wishlistIds: string[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectCollection: (slug: string) => void;
  onToggleWishlist: (productId: string) => void;
  onSelectFinish: (productId: string, finishLabel: string) => void;
  onOpenDetail: (product: Product) => void;
  onAddToBag: (product: Product, finish: string, quantity: number) => void;
  onBookNow: (product: Product, finish: string, quantity: number) => void;
  onTryLive?: (product: Product) => void;
  onNavigateHome: () => void;
  onNavigateBestSellers: () => void;
  onNavigateSale: () => void;
}

const COLLECTION_COPY: Record<
  ProductCategory,
  { eyebrow: string; title: string; description: string }
> = {
  All: {
    eyebrow: 'Bawa & Co. Archive',
    title: 'All Handcrafted Creations',
    description:
      'Small-batch jhumkas shaped by women artisans in Gujarat and finished with care in Hoshiarpur, Punjab.',
  },
  'Bridal Kundan': {
    eyebrow: 'Royal Heirloom',
    title: 'Polki Kundan',
    description:
      'Uncut kundan settings paired with hand-wired freshwater pearl drops for weddings, shagun evenings, and heirloom gifting.',
  },
  'Antique Gold': {
    eyebrow: 'Sculpted Heritage',
    title: 'Antique Temple Gold',
    description:
      'Rich antique matte brass silhouettes finished with quiet ghungroo rims and classic cabochon accents.',
  },
  Meenakari: {
    eyebrow: 'Hand-Painted Colour',
    title: 'Rose Meenakari',
    description:
      'Floral enamel work painted delicately in blush, ruby, and pastel hues for daytime celebrations and festive suits.',
  },
  'Pearl Drop': {
    eyebrow: 'Graceful Movement',
    title: 'Pearl Drops',
    description:
      'Featherlight crescent chandbalis and bell domes dressed in champagne seed-pearl clusters.',
  },
  'Oxidized Silver': {
    eyebrow: 'Everyday Poise',
    title: 'Oxidized Silver',
    description:
      'Effortless antique silver tones crafted for daily kurtas, cotton sarees, and understated gatherings.',
  },
};

const SPECIAL_SLUG_COPY: Record<
  string,
  { eyebrow: string; title: string; description: string }
> = {
  jhumkas: {
    eyebrow: 'Signature Craft',
    title: 'Handmade Jhumkas',
    description:
      'Personalized, weight-balanced bell domes handcrafted by our 100% women-led artisan collectives.',
  },
  'new-arrivals': {
    eyebrow: 'Atelier Fresh',
    title: 'New Arrivals',
    description:
      'Freshly finished limited-run drops arriving from Gujarat workshops to our Hoshiarpur studio.',
  },
  'festive-edit': {
    eyebrow: 'Wedding & Celebration',
    title: 'Festive Edit',
    description:
      'Polki kundan, antique temple gold, and luminous pearl drops curated for sangeets, shagun, and family gatherings.',
  },
};

export function CollectionPage({
  slug,
  products,
  activeFinishes,
  wishlistIds,
  searchQuery,
  onSearchChange,
  onSelectCollection,
  onToggleWishlist,
  onSelectFinish,
  onOpenDetail,
  onAddToBag,
  onBookNow,
  onTryLive,
  onNavigateHome,
  onNavigateBestSellers,
  onNavigateSale,
}: CollectionPageProps) {
  const normalizedSlug = slug.trim().toLowerCase();
  const activeCategory = slugToCategory(normalizedSlug);
  const copy = SPECIAL_SLUG_COPY[normalizedSlug] || COLLECTION_COPY[activeCategory];

  const matchingProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      let catOk = true;
      if (normalizedSlug === 'festive-edit') {
        catOk =
          p.category === 'Bridal Kundan' ||
          p.category === 'Antique Gold' ||
          p.category === 'Pearl Drop';
      } else if (normalizedSlug === 'new-arrivals') {
        catOk = true;
      } else if (normalizedSlug === 'jhumkas') {
        catOk =
          p.name.toLowerCase().includes('jhumka') ||
          p.category === 'Bridal Kundan' ||
          p.category === 'Antique Gold' ||
          p.category === 'Meenakari';
      } else {
        catOk = activeCategory === 'All' || p.category === activeCategory;
      }
      if (!catOk) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.material.toLowerCase().includes(q) ||
        p.shortNote.toLowerCase().includes(q)
      );
    });
  }, [products, activeCategory, normalizedSlug, searchQuery]);

  const otherCollections: CuratedCollectionItem[] = CURATED_COLLECTIONS.filter(
    (c) => c.filterCategory !== activeCategory
  );

  return (
    <section className="min-h-[calc(100vh-4.5rem)] bg-[#F8F6F1] text-[#141311]">
      {/* Editorial Collection Header */}
      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 pt-12 pb-10 lg:pt-16 lg:pb-14 border-b border-[#DDD8CF]">
        <button
          type="button"
          onClick={onNavigateHome}
          className="inline-flex items-center gap-2 text-xs text-[#5A554E] hover:text-[#141311] transition-colors mb-8"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Home
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-8 space-y-3">
            <p className="text-xs tracking-[0.14em] text-[#8A6D3B]">{copy.eyebrow}</p>
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[54px] leading-[1.06] text-[#141311]">
              {copy.title}
            </h1>
            <p className="text-sm sm:text-[15px] text-[#5A554E] leading-[1.7] max-w-xl">
              {copy.description}
            </p>
          </div>

          <div className="lg:col-span-4 flex flex-col sm:flex-row lg:justify-end gap-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search in collection…"
              aria-label="Search pieces in this collection"
              className="w-full sm:w-56 pb-2 bg-transparent border-b border-[#DDD8CF] text-xs text-[#141311] placeholder:text-[#767067] focus:border-[#141311] focus:outline-none"
            />
          </div>
        </div>

        {/* Dedicated collection switcher links */}
        <div
          className="flex items-center gap-6 overflow-x-auto pt-8 mt-6 scrollbar-none"
          style={{ scrollbarWidth: 'none' }}
        >
          {CURATED_COLLECTIONS.map((col) => {
            const colSlug = categoryToSlug(col.filterCategory);
            const active = col.filterCategory === activeCategory;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => onSelectCollection(colSlug)}
                className={`pb-1.5 text-xs tracking-[0.04em] whitespace-nowrap shrink-0 border-b transition-colors ${
                  active
                    ? 'text-[#141311] font-medium border-[#8A6D3B]'
                    : 'text-[#5A554E] border-transparent hover:text-[#141311]'
                }`}
              >
                {col.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* Product Grid */}
      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 py-14 lg:py-20">
        <div className="flex items-center justify-between gap-4 mb-10 text-xs text-[#5A554E]">
          <span className="tabular-nums">
            {matchingProducts.length}{' '}
            {matchingProducts.length === 1 ? 'creation' : 'creations'}
          </span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={onNavigateBestSellers}
              className="hover:text-[#141311] transition-colors whitespace-nowrap"
            >
              Best Sellers
            </button>
            <button
              type="button"
              onClick={onNavigateSale}
              className="hover:text-[#141311] transition-colors whitespace-nowrap"
            >
              Sale Edit
            </button>
          </div>
        </div>

        {matchingProducts.length === 0 ? (
          <div className="py-20 text-center space-y-4">
            <p className="font-serif text-2xl text-[#141311]">
              No pieces match your search in {copy.title}.
            </p>
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                onSelectCollection('all');
              }}
              className="inline-flex items-center gap-1.5 text-xs text-[#141311] border-b border-[#141311] pb-0.5 hover:text-[#8A6D3B] hover:border-[#8A6D3B] transition-colors"
            >
              View all creations
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-14">
            {matchingProducts.map((product, idx) => {
              const chosenFinish =
                activeFinishes[product.id] ||
                product.finishes[0]?.label ||
                'Classic Gold';
              const col = idx % 3;
              const direction = col === 0 ? 'left' : col === 2 ? 'right' : 'up';
              return (
                <ScrollReveal
                  key={product.id}
                  direction={direction}
                  delayMs={col * 60}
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
        )}
      </div>

      {/* Continue Exploring Other Collections */}
      <div className="border-t border-[#DDD8CF] bg-[#FFFFFF] py-16 lg:py-24 px-6 sm:px-8 lg:px-12">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-end justify-between gap-4 mb-10">
            <h2 className="font-serif text-2xl sm:text-3xl text-[#141311]">
              Explore other collections
            </h2>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6">
            {otherCollections.map((col) => (
              <button
                key={col.id}
                type="button"
                onClick={() => onSelectCollection(categoryToSlug(col.filterCategory))}
                className="group text-left space-y-3"
              >
                <div className="aspect-[4/5] bg-[#EFEDE7] overflow-hidden">
                  <img
                    src={col.image}
                    alt={col.title}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-serif text-base text-[#141311] group-hover:text-[#8A6D3B] transition-colors">
                    {col.title}
                  </span>
                  <ArrowRight
                    className="w-3.5 h-3.5 text-[#8A6D3B] opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                    aria-hidden="true"
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

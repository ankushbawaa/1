import { useEffect, useState } from 'react';
import { ArrowRight, BadgeCheck, BookOpen, Star, X } from 'lucide-react';
import {
  CURATED_COLLECTIONS,
  EDITORIAL_ATELIER_SRC,
  EDITORIAL_HERO_SRC,
  LOOKBOOK_ENTRIES,
  PACKAGING_BOX_SRC,
} from '../data/products';
import { Product } from '../types';
import { categoryToSlug } from './CollectionPage';
import { ProductGridCard } from './ProductGridCard';
import { ResilientImage } from './ResilientImage';
import { FrontPageReviewsSummary } from './ReviewsSection';
import { ScrollReveal } from './ScrollReveal';

interface JournalArticle {
  id: string;
  category: string;
  readTime: string;
  title: string;
  excerpt: string;
  image: string;
  imageAlt: string;
  collectionSlug: string;
  collectionLabel: string;
  paragraphs: string[];
}

const JOURNAL_ARTICLES: JournalArticle[] = [
  {
    id: 'women-led-craft',
    category: 'Craft & Heritage',
    readTime: '4 min read',
    title: 'Hands That Shape the Bell: Inside Our 100% Women-Led Atelier',
    excerpt:
      'How every customizable Bawa & Co. jhumka moves from hand-cast brass domes to pearl wirework through the steady skill of women artisans.',
    image: EDITORIAL_ATELIER_SRC,
    imageAlt: 'Women artisan hands crafting handmade gold jhumka domes and pearl clusters',
    collectionSlug: 'jhumkas',
    collectionLabel: 'Explore Handmade Jhumkas',
    paragraphs: [
      'Before a Bawa & Co. pair reaches a velvet keepsake box in Hoshiarpur, it passes through dozens of careful hand operations — shaping the hollow bell dome, balancing drop weight so ears stay effortless through a long wedding evening, and wiring tiny seed pearls one loop at a time.',
      'Our strongest point of pride is the people behind those steps: 100% of our artisan manpower comes from the women sector. Women empowerment is not a seasonal campaign for us — it is the living backbone of every small-batch release we put our family name on.',
      'Because every pair is made by hand rather than mass-moulded on a factory line, patrons can request thoughtful customizations — adjusting pearl hue, drop finish, or ghungroo weight to harmonize naturally with bridal lehengas, Phulkari suits, or quiet everyday kurtas.',
    ],
  },
  {
    id: 'styling-punjabi-weddings',
    category: 'Styling Guide',
    readTime: '3 min read',
    title: 'Pairing Polki Kundan & Temple Gold for Punjabi Celebrations',
    excerpt:
      'Practical balance notes for matching statement heirloom drops with silk dupattas, open necklines, and day-to-night shagun looks.',
    image: '/src/assets/images/model_kundan_onear_1797998623711.jpg',
    imageAlt: 'Portrait wearing Maharani Polki Kundan jhumkas in natural daylight',
    collectionSlug: 'polki-kundan',
    collectionLabel: 'Explore Polki Kundan',
    paragraphs: [
      'For sunlit Anand Karaj ceremonies and morning vows, lighter Polki Kundan silhouettes with champagne pearl borders catch natural daylight gently without competing with intricate Zardozi or Phulkari embroidery.',
      'When stepping into a sangeet or evening reception, antique matte temple gold frames the jawline softly under warm indoor lamps. Pair bolder domes with a pulled-back bun or side-swept waves and keep the neckline calm so the craftsmanship holds focus.',
      'Remember our studio rule from Hoshiarpur: if a pair makes you pause and feel lighter on your feet, it is the right match for your moment — never pick heaviness just for photographs.',
    ],
  },
  {
    id: 'caring-for-heirlooms',
    category: 'Care Ritual',
    readTime: '3 min read',
    title: 'Caring for Hand-Painted Meenakari & Freshwater Pearl Drops',
    excerpt:
      'Simple storage habits from our Hoshiarpur studio to protect blush enamel, antique gold plating, and luminous pearls season after season.',
    image: PACKAGING_BOX_SRC,
    imageAlt: 'Bawa & Co. velvet pouch and rigid keepsake jewellery box',
    collectionSlug: 'meenakari',
    collectionLabel: 'Explore Rose Meenakari',
    paragraphs: [
      'Hand-painted meenakari enamel and seed-pearl fringes thrive on gentle rituals. Always wear your jhumkas last — after perfume, hairspray, and skincare have completely settled on the skin.',
      'After an event, wipe each piece lightly with a dry, soft cotton cloth to lift moisture and store each pair individually inside its cushioned velvet pouch so delicate pearl wires never tangle against neighbouring metals.',
      'Kept dry inside your rigid keepsake box away from direct bathroom humidity, antique brass and hand-enamelled hues retain their warm heirloom glow through years of family celebrations.',
    ],
  },
];

interface LuxuryHomePageProps {
  products: Product[];
  activeFinishes: Record<string, string>;
  wishlistIds: string[];
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  reviewsSummary: FrontPageReviewsSummary;
  showAllReviews: boolean;
  onToggleAllReviews: () => void;
  onOpenWriteReview: () => void;
  onOpenCollection: (slug: string) => void;
  onOpenDetail: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  onSelectFinish: (productId: string, finishLabel: string) => void;
  onAddToBag: (product: Product, finish: string, quantity: number) => void;
  onBookNow: (product: Product, finish: string, quantity: number) => void;
  onTryLive?: (product: Product) => void;
  onNavigateBestSellers: () => void;
  onNavigateSale: () => void;
  onNavigateAbout: () => void;
}

export function LuxuryHomePage({
  products,
  activeFinishes,
  wishlistIds,
  heroTitle,
  heroSubtitle,
  reviewsSummary,
  showAllReviews,
  onToggleAllReviews,
  onOpenWriteReview,
  onOpenCollection,
  onOpenDetail,
  onToggleWishlist,
  onSelectFinish,
  onAddToBag,
  onBookNow,
  onTryLive,
  onNavigateBestSellers,
  onNavigateSale,
  onNavigateAbout,
}: LuxuryHomePageProps) {
  const [activeArticle, setActiveArticle] = useState<JournalArticle | null>(null);

  useEffect(() => {
    if (!activeArticle) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveArticle(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeArticle]);

  const featuredIcons = products.slice(0, 3);
  const visibleReviews =
    showAllReviews && reviewsSummary.allReviews.length > 0
      ? reviewsSummary.allReviews
      : reviewsSummary.highlights.slice(0, 3);

  return (
    <div className="bg-[#F8F6F1] text-[#141311]">
      {/* 1. Editorial Campaign Hero */}
      <section className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 pt-10 pb-16 lg:pt-14 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <div className="lg:col-span-5 space-y-6 hero-enter-left">
            <p className="text-xs tracking-[0.16em] text-[#8A6D3B]">
              Hoshiarpur, Punjab
            </p>
            <h1 className="font-serif text-[2.45rem] sm:text-5xl lg:text-[3.65rem] leading-[1.06] tracking-[-0.015em] text-[#141311]">
              {heroTitle}
            </h1>
            <p className="text-[15px] text-[#5A554E] leading-[1.75] max-w-md">
              {heroSubtitle ||
                'Personalized, customizable handmade jhumkas shaped by women artisans for celebrations and quiet everyday grace.'}
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-6">
              <button
                type="button"
                onClick={() => onOpenCollection('all')}
                className="min-h-[46px] px-7 py-3 bg-[#141311] text-[#F8F6F1] text-xs uppercase tracking-[0.12em] font-medium hover:bg-[#8A6D3B] transition-colors whitespace-nowrap"
              >
                Explore Collections
              </button>
              <button
                type="button"
                onClick={onNavigateAbout}
                className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.1em] text-[#141311] border-b border-[#141311]/40 pb-1 hover:text-[#8A6D3B] hover:border-[#8A6D3B] transition-colors whitespace-nowrap"
              >
                Our Story
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 hero-enter-right">
            <button
              type="button"
              onClick={() => onOpenCollection('polki-kundan')}
              className="group block w-full text-left overflow-hidden bg-[#EFEDE7]"
              aria-label="Explore Polki Kundan collection"
            >
              <div className="aspect-[4/3] lg:aspect-[16/11] overflow-hidden">
                <ResilientImage
                  src={EDITORIAL_HERO_SRC}
                  alt="Handcrafted Bawa & Co. gold and pearl jhumka jewellery editorial showcase"
                  fallbackLabel="Bawa & Co. Maison Aurelle"
                  className="w-full h-full object-cover transition-transform duration-1000 ease-out group-hover:scale-[1.03]"
                />
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Signature Collections — Dedicated Page Entry Cards */}
      <section className="bg-[#FFFFFF] border-t border-[#DDD8CF]/75 py-20 lg:py-28 px-6 sm:px-8 lg:px-12">
        <div className="max-w-7xl mx-auto">
          <ScrollReveal direction="up" className="max-w-xl mb-14 lg:mb-16 space-y-3">
            <p className="text-xs tracking-[0.16em] text-[#8A6D3B]">
              Signature Collections
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl lg:text-[42px] text-[#141311] leading-[1.12]">
              Crafted across distinct heirloom families
            </h2>
            <p className="text-sm sm:text-[15px] text-[#5A554E] leading-[1.7]">
              Select any collection to browse its full archive on a dedicated gallery page.
            </p>
          </ScrollReveal>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-14">
            {CURATED_COLLECTIONS.map((col, idx) => {
              const colSlug = categoryToSlug(col.filterCategory);
              const direction = idx % 3 === 0 ? 'left' : idx % 3 === 2 ? 'right' : 'up';
              return (
                <ScrollReveal key={col.id} direction={direction} delayMs={(idx % 3) * 70}>
                  <button
                    type="button"
                    onClick={() => onOpenCollection(colSlug)}
                    className="group block w-full text-left space-y-4"
                  >
                    <div className="aspect-[4/5] bg-[#EFEDE7] overflow-hidden">
                      <ResilientImage
                        src={col.image}
                        alt={`${col.title} collection by Bawa & Co.`}
                        fallbackLabel={col.title}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                      />
                    </div>
                    <div className="flex items-start justify-between gap-4 pt-1">
                      <div className="space-y-1">
                        <h3 className="font-serif text-2xl text-[#141311] group-hover:text-[#8A6D3B] transition-colors">
                          {col.title}
                        </h3>
                        <p className="text-xs sm:text-[13px] text-[#5A554E] leading-relaxed">
                          {col.subtitle}
                        </p>
                      </div>
                      <ArrowRight
                        className="w-4 h-4 text-[#8A6D3B] mt-2 shrink-0 transition-transform duration-300 group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Featured Icons — 3 Curated Creations */}
      {featuredIcons.length > 0 && (
        <section className="bg-[#F8F6F1] border-t border-[#DDD8CF]/75 py-20 lg:py-28 px-6 sm:px-8 lg:px-12">
          <div className="max-w-7xl mx-auto">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-14">
              <div className="space-y-2 max-w-xl">
                <p className="text-xs tracking-[0.16em] text-[#8A6D3B]">
                  Featured Selection
                </p>
                <h2 className="font-serif text-3xl sm:text-4xl text-[#141311] leading-[1.12]">
                  House favourites
                </h2>
              </div>
              <div className="flex items-center gap-7 text-xs uppercase tracking-[0.1em]">
                <button
                  type="button"
                  onClick={onNavigateBestSellers}
                  className="text-[#141311] border-b border-[#141311]/35 pb-1 hover:text-[#8A6D3B] hover:border-[#8A6D3B] transition-colors whitespace-nowrap"
                >
                  Best Sellers
                </button>
                <button
                  type="button"
                  onClick={onNavigateSale}
                  className="text-[#5A554E] border-b border-transparent pb-1 hover:text-[#141311] hover:border-[#8A6D3B] transition-colors whitespace-nowrap"
                >
                  Sale Edit
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
              {featuredIcons.map((product, idx) => {
                const chosenFinish =
                  activeFinishes[product.id] ||
                  product.finishes[0]?.label ||
                  'Classic Gold';
                return (
                  <ScrollReveal
                    key={product.id}
                    direction={idx === 0 ? 'left' : idx === 2 ? 'right' : 'up'}
                    delayMs={idx * 70}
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
          </div>
        </section>
      )}

      {/* 4. Noir Obsidian Heritage & Women-Led Craft Band */}
      <section className="bg-[#141311] text-[#F8F6F1] py-20 lg:py-28 px-6 sm:px-8 lg:px-12">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          <ScrollReveal direction="left" className="lg:col-span-6">
            <div className="aspect-[4/3] overflow-hidden bg-[#23201C]">
              <ResilientImage
                src={EDITORIAL_ATELIER_SRC}
                alt="Artisan hands crafting gold jhumka domes and pearl clusters"
                fallbackLabel="Maison Aurelle Atelier"
                loading="lazy"
                className="w-full h-full object-cover"
              />
            </div>
          </ScrollReveal>

          <ScrollReveal
            direction="right"
            delayMs={90}
            className="lg:col-span-6 space-y-6 lg:pl-4"
          >
            <p className="text-xs tracking-[0.16em] text-[#C8B99E]">
              Hoshiarpur &amp; Gujarat
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl lg:text-[42px] leading-[1.12] text-[#F8F6F1]">
              Crafted entirely by women hands, made for real moments.
            </h2>
            <blockquote className="font-serif italic text-lg text-[#E5DEC9] leading-relaxed">
              &ldquo;Har joda hathan di mehnat, parivar di parampara te apnapan da nishaan hai.&rdquo;
            </blockquote>
            <p className="text-sm sm:text-[15px] text-[#C8C3B8] leading-[1.8] max-w-lg">
              Every Bawa &amp; Co. pair is handmade in small batches and can be personalized to match your wardrobe — powered by 100% women-sector artisan manpower.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onNavigateAbout}
                className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.12em] text-[#F8F6F1] border-b border-[#C8B99E]/70 pb-1 hover:text-[#C8B99E] transition-colors whitespace-nowrap"
              >
                Read Our Story
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* 5. Worn in Natural Light — Quiet Lookbook */}
      <section className="bg-[#F8F6F1] py-20 lg:py-28 px-6 sm:px-8 lg:px-12">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-14">
            <div className="space-y-2">
              <p className="text-xs tracking-[0.16em] text-[#8A6D3B]">Lookbook</p>
              <h2 className="font-serif text-3xl sm:text-4xl text-[#141311] leading-[1.12]">
                Worn in natural light
              </h2>
            </div>
            <p className="text-xs sm:text-[13px] text-[#5A554E] max-w-xs leading-relaxed">
              Select a portrait to view drop length, weight, and finish options.
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
            {LOOKBOOK_ENTRIES.map((look, idx) => {
              const linked = products.find((p) => p.id === look.productId);
              return (
                <ScrollReveal
                  key={look.id}
                  direction="up"
                  delayMs={idx * 65}
                  className={idx % 2 === 1 ? 'lg:mt-8' : ''}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (linked) onOpenDetail(linked);
                    }}
                    className="group block w-full text-left space-y-3"
                  >
                    <div className="aspect-[3/4] bg-[#EFEDE7] overflow-hidden">
                      <ResilientImage
                        src={look.image}
                        alt={look.subtitle}
                        fallbackLabel={look.title}
                        loading="lazy"
                        className="w-full h-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                      />
                    </div>
                    <div>
                      <p className="font-serif text-lg text-[#141311] group-hover:text-[#8A6D3B] transition-colors">
                        {look.title}
                      </p>
                      <p className="text-xs text-[#5A554E] mt-0.5">{look.subtitle}</p>
                    </div>
                  </button>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. Journal & Articles */}
      <section
        id="articles"
        className="scroll-mt-20 bg-[#FFFFFF] border-t border-[#DDD8CF]/75 py-20 lg:py-28 px-6 sm:px-8 lg:px-12"
      >
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-14">
            <div className="space-y-2 max-w-xl">
              <p className="text-xs tracking-[0.16em] text-[#8A6D3B]">
                The Bawa &amp; Co. Journal
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl text-[#141311] leading-[1.12]">
                Articles on craft, heritage &amp; styling
              </h2>
            </div>
            <p className="text-xs sm:text-[13px] text-[#5A554E] max-w-xs leading-relaxed">
              Stories from our Hoshiarpur studio and women artisan workshops across India.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-x-8 gap-y-12">
            {JOURNAL_ARTICLES.map((article, idx) => (
              <ScrollReveal
                key={article.id}
                direction={idx === 0 ? 'left' : idx === 2 ? 'right' : 'up'}
                delayMs={idx * 70}
              >
                <article className="group h-full flex flex-col justify-between gap-5">
                  <button
                    type="button"
                    onClick={() => setActiveArticle(article)}
                    className="block w-full text-left space-y-4"
                  >
                    <div className="aspect-[4/3] bg-[#EFEDE7] overflow-hidden">
                      <ResilientImage
                        src={article.image}
                        alt={article.imageAlt}
                        fallbackLabel={article.title}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
                      />
                    </div>
                    <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.12em] text-[#8A6D3B]">
                      <span>{article.category}</span>
                      <span aria-hidden="true" className="text-[#DDD8CF]">·</span>
                      <span className="text-[#5A554E]">{article.readTime}</span>
                    </div>
                    <h3 className="font-serif text-2xl text-[#141311] leading-snug group-hover:text-[#8A6D3B] transition-colors">
                      {article.title}
                    </h3>
                    <p className="text-sm text-[#5A554E] leading-[1.7]">
                      {article.excerpt}
                    </p>
                  </button>
                  <div className="pt-1 border-t border-[#DDD8CF]/75">
                    <button
                      type="button"
                      onClick={() => setActiveArticle(article)}
                      className="inline-flex items-center gap-2 pt-3 text-xs uppercase tracking-[0.1em] text-[#141311] hover:text-[#8A6D3B] transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      Read Article
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Patron Stories — Open Editorial Reviews */}
      <section
        id="reviews"
        className="scroll-mt-20 bg-[#F8F6F1] border-t border-[#DDD8CF]/75 py-20 lg:py-28 px-6 sm:px-8 lg:px-12"
      >
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
            <div className="space-y-2 max-w-xl">
              <p className="text-xs tracking-[0.16em] text-[#8A6D3B]">
                Customer Stories
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl text-[#141311] leading-[1.12]">
                Voices from our patrons
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-6 shrink-0">
              {reviewsSummary.totalCount > 0 && !reviewsSummary.isSampleShowcase && (
                <div className="flex items-center gap-2.5 text-sm text-[#141311] tabular-nums">
                  <span className="font-serif text-3xl leading-none">
                    {reviewsSummary.averageRating.toFixed(1)}
                  </span>
                  <span className="text-xs text-[#5A554E]">
                    ({reviewsSummary.totalCount}{' '}
                    {reviewsSummary.totalCount === 1 ? 'review' : 'reviews'})
                  </span>
                </div>
              )}
              {(reviewsSummary.allReviews.length > 3 || showAllReviews) && (
                <button
                  type="button"
                  onClick={onToggleAllReviews}
                  className="text-xs uppercase tracking-[0.1em] text-[#141311] border-b border-[#141311]/40 pb-1 hover:text-[#8A6D3B] hover:border-[#8A6D3B] transition-colors whitespace-nowrap"
                >
                  {showAllReviews ? 'Show Fewer' : 'Read All Reviews'}
                </button>
              )}
              <button
                type="button"
                onClick={onOpenWriteReview}
                className="min-h-[42px] px-5 py-2.5 border border-[#141311] text-[#141311] text-xs uppercase tracking-[0.1em] hover:bg-[#141311] hover:text-[#F8F6F1] transition-colors whitespace-nowrap"
              >
                Write a Review
              </button>
            </div>
          </div>

          {visibleReviews.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-x-10 gap-y-12">
              {visibleReviews.map((item) => (
                <article
                  key={`home-rev-${item.id}`}
                  className="border-t border-[#DDD8CF] pt-6 flex flex-col justify-between gap-6"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="flex items-center gap-0.5"
                        aria-label={`${item.rating} out of 5 stars`}
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`w-3.5 h-3.5 ${
                              n <= Math.round(item.rating)
                                ? 'fill-[#C8A86B] text-[#C8A86B]'
                                : 'text-[#DDD8CF]'
                            }`}
                          />
                        ))}
                      </div>
                      {item.verifiedBuyer && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#2B5D3A]">
                          <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Verified
                        </span>
                      )}
                    </div>
                    {item.title && (
                      <h3 className="font-serif text-xl text-[#141311] leading-snug">
                        {item.title}
                      </h3>
                    )}
                    <p
                      className={`text-sm text-[#5A554E] leading-[1.75] ${
                        showAllReviews ? '' : 'line-clamp-4'
                      }`}
                    >
                      &ldquo;{item.comment}&rdquo;
                    </p>
                  </div>
                  <div className="text-xs text-[#5A554E] flex items-center justify-between gap-2">
                    <span className="font-medium text-[#141311] truncate">
                      {item.authorName}
                      {item.city ? ` · ${item.city}` : ''}
                    </span>
                    <span className="truncate max-w-[140px]">{item.productName}</span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#5A554E] py-6">
              {reviewsSummary.loading
                ? 'Loading customer stories…'
                : 'Verified buyer stories appear here as orders arrive across India.'}
            </p>
          )}
        </div>
      </section>

      {/* In-Page Article Reader Modal */}
      {activeArticle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="article-reader-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#141311]/70 backdrop-blur-xs"
          onClick={() => setActiveArticle(null)}
        >
          <div
            className="relative w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-[#F8F6F1] border border-[#DDD8CF] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 bg-[#F8F6F1]/95 backdrop-blur-sm border-b border-[#DDD8CF]">
              <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.12em] text-[#8A6D3B]">
                <span>{activeArticle.category}</span>
                <span aria-hidden="true" className="text-[#DDD8CF]">·</span>
                <span className="text-[#5A554E]">{activeArticle.readTime}</span>
              </div>
              <button
                type="button"
                aria-label="Close article"
                onClick={() => setActiveArticle(null)}
                className="w-9 h-9 flex items-center justify-center border border-[#DDD8CF] bg-[#FFFFFF] text-[#141311] hover:border-[#8A6D3B] hover:text-[#8A6D3B] transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="aspect-[16/9] bg-[#EFEDE7] overflow-hidden">
              <ResilientImage
                src={activeArticle.image}
                alt={activeArticle.imageAlt}
                fallbackLabel={activeArticle.title}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="px-6 sm:px-10 py-8 sm:py-10 space-y-6">
              <h2
                id="article-reader-title"
                className="font-serif text-3xl sm:text-4xl text-[#141311] leading-[1.15]"
              >
                {activeArticle.title}
              </h2>
              <div className="space-y-4 text-[15px] text-[#3F3B36] leading-[1.85]">
                {activeArticle.paragraphs.map((para, i) => (
                  <p key={i}>{para}</p>
                ))}
              </div>
              <div className="pt-6 border-t border-[#DDD8CF] flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs text-[#5A554E]">
                  Bawa &amp; Co. · Hoshiarpur, Punjab
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const slug = activeArticle.collectionSlug;
                    setActiveArticle(null);
                    onOpenCollection(slug);
                  }}
                  className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs uppercase tracking-[0.1em] font-medium hover:bg-[#8A6D3B] transition-colors whitespace-nowrap"
                >
                  {activeArticle.collectionLabel}
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

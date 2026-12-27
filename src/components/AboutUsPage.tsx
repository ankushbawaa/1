import {
  ArrowRight,
  BadgeCheck,
  ExternalLink,
  Instagram,
  Leaf,
  Linkedin,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
} from 'lucide-react';
import {
  BOUTIQUE_BG_SRC,
  BOUTIQUE_LOGO_SRC,
  EDITORIAL_ATELIER_SRC,
  INSTAGRAM_URL,
  LINKEDIN_URL,
  PACKAGING_BOX_SRC,
  buildWhatsAppUrl,
} from '../data/products';
import { StoreSettings } from '../types';
import { ResilientImage } from './ResilientImage';
import { ScrollReveal } from './ScrollReveal';

const FOUNDER_PORTRAIT_SRC = '/assets/aistudio/image_5d51495e.png';
const MALAY_PORTRAIT_SRC = '/assets/aistudio/Malay_Rajpoot_26b1dcf8.jpg';
const FOUNDER_LINKEDIN_URL = 'https://www.linkedin.com/in/ankush-kumar-bawa-10b1593b9/';
const MALAY_LINKEDIN_URL = 'https://www.linkedin.com/in/malay-rajpoot-1405b323b/';

interface AboutUsPageProps {
  storeSettings: StoreSettings;
  onNavigateBestSellers: () => void;
  onNavigateOrder: () => void;
}

const VISION_AND_VALUES = [
  {
    title: 'Our Mission',
    body: 'is to preserve authentic Indian handcraft and turn ethnic attire into lasting personal memories. We manufacture and distribute limited-edition, hand-finished jhumkas directly to patrons across India — uniting heritage Karigari, accessible value, thoughtful outfit pairing, and attentive post-purchase care that keeps tradition alive in a rushed digital age.',
  },
  {
    title: 'Our Vision',
    body: 'is to grow from Hoshiarpur into a pan-India house of heritage craft. Beginning with direct-to-consumer excellence at bawaco.in and our flagship Hoshiarpur boutique, Bawa & Co. anchors the foundational vision of Bawa and Group of Companies — progressing toward formal group incorporation on 24 December 2027 and expanding into curated B2B retail partnerships nationwide.',
  },
  {
    title: 'Pure handcraft',
    body: 'lies at the heart of the name Bawa. Rooted in a traditional late-1990s Hindu family reverence for pure, clean handwork, our jhumkas are shaped by human Karigari in Gujarat and Punjab rather than impersonal factory assembly lines.',
  },
  {
    title: 'Celebrating moments',
    body: 'defines how every pair is conceived. A Bawa & Co. jhumka is never an afterthought — each limited-edition silhouette is balanced to complement your suits, sarees, and celebrations, crafted for expressive women who put heritage and individuality first.',
  },
  {
    title: 'Honest exclusivity',
    body: 'keeps small-batch craft accessible without sacrificing dignity. We avoid bulk manufacturing so every design remains rare and distinct, while pricing heirlooms transparently for young collectors, college stylists, and lifelong patrons alike.',
  },
  {
    title: 'Lasting relationships',
    body: 'guide every interaction long after checkout — from pre-purchase wardrobe styling and insured BlueDart delivery to 30-day care check-ins and celebratory birthday notes.',
  },
];

export function AboutUsPage({
  storeSettings,
  onNavigateBestSellers,
  onNavigateOrder,
}: AboutUsPageProps) {
  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#F8F6F1]">
      {/* Architectural Noir Story Header */}
      <section className="bg-[#141311] text-[#F8F6F1] px-6 lg:px-10 py-16 lg:py-24 overflow-hidden">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6 hero-enter-left">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-full overflow-hidden border border-[#8A6D3B]/65 bg-[#F8F6F1] shrink-0">
                <ResilientImage
                  src={BOUTIQUE_LOGO_SRC}
                  alt="Bawa & Co. Maison Aurelle emblem"
                  fallbackLabel="B&C"
                  className="w-full h-full object-cover scale-[1.06]"
                />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.22em] text-[#C8B99E]">
                  About Bawa &amp; Co. — Maison Aurelle
                </p>
                <p className="text-[11px] text-[#A89E8E] mt-1 tabular-nums">
                  Hoshiarpur, Punjab 146001 · Operations in Gujarat · Pan-India
                </p>
              </div>
            </div>

            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[54px] leading-[1.08]">
              Not just jewellery. Moments crafted by hand.
            </h1>

            <p className="text-sm sm:text-[15px] text-[#D7D2C8] leading-relaxed max-w-xl">
              Born from a traditional Hindu family heritage rooted in the late 1990s, the name <span className="text-[#F8F6F1]">Bawa</span> stands for pure, clean, honest handcraft. At Maison Aurelle, we craft limited-edition handmade Indian jhumkas designed to belong with your ethnic wardrobe — honouring human artistry and enduring tradition ahead of mass-produced sameness.
            </p>

            <div className="pt-2 flex flex-wrap gap-3.5">
              <button
                type="button"
                onClick={onNavigateBestSellers}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#F8F6F1] text-[#141311] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#EFEDE7] transition-colors whitespace-nowrap"
              >
                Explore Best Sellers
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onNavigateOrder}
                className="min-h-[44px] inline-flex items-center justify-center px-6 py-3 border border-[#D7D2C8]/60 text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap"
              >
                Book an Order
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 hero-enter-right">
            <div className="aspect-[16/10] overflow-hidden bg-[#262420] border border-[#262420]">
              <ResilientImage
                src={EDITORIAL_ATELIER_SRC}
                alt="Handcrafted gold jhumkas, uncut polki stones, and freshwater pearls at the Bawa & Co. bench"
                fallbackLabel="Bawa & Co. Atelier"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Origin, Heritage & Outfit-First Philosophy */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 py-20 lg:py-28 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center overflow-x-clip">
        <ScrollReveal direction="left" className="lg:col-span-6">
          <div className="aspect-[4/3] overflow-hidden bg-[#EFEDE7]">
            <ResilientImage
              src={BOUTIQUE_BG_SRC}
              alt="Bawa & Co. Maison Aurelle salon interior"
              fallbackLabel="Maison Aurelle Salon"
              className="w-full h-full object-cover"
            />
          </div>
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#767067] mt-3 tabular-nums">
            Maison Aurelle — Hoshiarpur Boutique &amp; Private Salon (146001)
          </p>
        </ScrollReveal>

        <ScrollReveal direction="right" delayMs={80} className="lg:col-span-6 space-y-6">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B]">
            Heritage &amp; Philosophy
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-[42px] text-[#141311] leading-[1.12]">
            Designed for the dress you love, and the woman who owns the room.
          </h2>
          <p className="text-sm sm:text-[15px] text-[#5A554E] leading-relaxed">
            A Bawa &amp; Co. jhumka is never meant to resemble something picked off a crowded street stall. We design limited-edition silhouettes for expressive, confident women who celebrate Indian ethnic wear — pairing delicately balanced domes, uncut polki, rose meenakari, and pearl drops directly to the drape of your suit, saree, or lehenga.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-7 pt-6 border-t border-[#DDD8CF]">
            <div>
              <h3 className="font-serif text-lg text-[#141311]">Limited-Edition Karigari</h3>
              <p className="text-xs text-[#5A554E] mt-1.5 leading-relaxed">
                Small-batch handwork that preserves the ethnic soul of the jhumka and keeps each design rare.
              </p>
            </div>
            <div>
              <h3 className="font-serif text-lg text-[#141311]">Wardrobe Pairing</h3>
              <p className="text-xs text-[#5A554E] mt-1.5 leading-relaxed">
                Curated proportions and finishes meant to anchor specific outfits and cherished family milestones.
              </p>
            </div>
            <div>
              <h3 className="font-serif text-lg text-[#141311]">Verified Checkout</h3>
              <p className="text-xs text-[#5A554E] mt-1.5 leading-relaxed">
                Direct website ordering at bawaco.in with server-verified Razorpay Checkout or Cash on Delivery.
              </p>
            </div>
            <div>
              <h3 className="font-serif text-lg text-[#141311]">Insured Pan-India Dispatch</h3>
              <p className="text-xs text-[#5A554E] mt-1.5 leading-relaxed">
                Reliable BlueDart delivery &amp; AWB tracking — complimentary from ₹1,000, flat ₹100 under ₹1,000.
              </p>
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* Our Vision, Mission & Values — Editorial House Manifesto */}
      <section className="bg-[#FFFFFF] border-y border-[#DDD8CF] px-6 lg:px-10 py-20 lg:py-28">
        <div className="max-w-7xl mx-auto">
          <ScrollReveal direction="up" className="max-w-3xl mb-16 lg:mb-20 space-y-4">
            <h2 className="text-[11px] font-sans uppercase tracking-[0.22em] text-[#8A6D3B] font-normal">
              Mission, Vision &amp; Values
            </h2>
            <p className="text-base sm:text-[17px] text-[#3F3B36] leading-[1.85] font-normal">
              At Bawa &amp; Co. — Maison Aurelle, six guiding principles stand at the heart of everything we create. Our mission, vision, pure handcraft, celebration of personal moments, honest exclusivity, and lasting patron relationships shape our mindset across Hoshiarpur, Gujarat, and every parcel we dispatch across India.
            </p>
          </ScrollReveal>

          <div className="space-y-12 lg:space-y-14">
            {VISION_AND_VALUES.map((item, idx) => (
              <ScrollReveal
                key={item.title}
                direction="up"
                delayMs={idx * 40}
                className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-12 items-start border-t border-[#DDD8CF]/75 pt-10 lg:pt-12"
              >
                <div className="lg:col-span-5">
                  <h3 className="font-serif text-3xl sm:text-4xl lg:text-[42px] font-semibold text-[#141311] leading-[1.12] tracking-[-0.015em]">
                    {item.title}
                  </h3>
                </div>
                <div className="lg:col-span-7 pt-1">
                  <p className="text-sm sm:text-[15.5px] text-[#4A4640] leading-[1.85] tabular-nums max-w-2xl">
                    {item.body}
                  </p>
                </div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* Geographic Roots & Operations */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 py-16 lg:py-24 overflow-x-clip">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          <ScrollReveal direction="left" className="lg:col-span-5 space-y-4">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B]">
              Presence &amp; Operations
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl text-[#141311] leading-[1.15]">
              Rooted in Punjab, crafted with Gujarat artisans, delivered nationwide.
            </h2>
            <p className="text-sm text-[#5A554E] leading-[1.8]">
              Bawa &amp; Co. operates as a privately held, family-stewarded manufacturer and distributor — unifying traditional regional craftsmanship with structured Pan-India logistics.
            </p>
          </ScrollReveal>

          <ScrollReveal
            direction="right"
            delayMs={80}
            className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-6"
          >
            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 space-y-2.5">
              <div className="flex items-center gap-2 text-[#8A6D3B]">
                <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="text-[11px] uppercase tracking-[0.16em]">Headquarters</span>
              </div>
              <h3 className="font-serif text-xl text-[#141311]">Hoshiarpur, Punjab</h3>
              <p className="text-xs text-[#5A554E] leading-relaxed tabular-nums">
                Registered base in Hoshiarpur (PIN 146001), where our flagship showroom and family-led store management anchor client fittings and dispatch.
              </p>
            </div>

            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 space-y-2.5">
              <div className="flex items-center gap-2 text-[#8A6D3B]">
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="text-[11px] uppercase tracking-[0.16em]">Craft Operations</span>
              </div>
              <h3 className="font-serif text-xl text-[#141311]">Gujarat Studio</h3>
              <p className="text-xs text-[#5A554E] leading-relaxed">
                Functional artisan workshops and finishing operations in Gujarat upholding traditional hand-setting, kundan work, and detailed metal artistry.
              </p>
            </div>

            <div className="bg-[#FFFFFF] border border-[#DDD8CF] p-6 space-y-2.5">
              <div className="flex items-center gap-2 text-[#8A6D3B]">
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="text-[11px] uppercase tracking-[0.16em]">Distribution</span>
              </div>
              <h3 className="font-serif text-xl text-[#141311]">Pan-India &amp; B2B</h3>
              <p className="text-xs text-[#5A554E] leading-relaxed">
                Direct-to-consumer Pan-India delivery via BlueDart across major cities and towns today, expanding into curated online B2B retail partnerships.
              </p>
            </div>
          </ScrollReveal>
        </div>

        {/* Essential Udyam MSME Registration Details */}
        <ScrollReveal
          direction="up"
          delayMs={100}
          className="mt-10 lg:mt-12 bg-[#FFFFFF] border border-[#DDD8CF] p-7 sm:p-9"
        >
          <div className="pb-5 border-b border-[#DDD8CF] space-y-1.5">
            <div className="flex items-center gap-2 text-[#8A6D3B]">
              <BadgeCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="text-[11px] uppercase tracking-[0.2em]">
                Ministry of MSME · Govt. of India
              </span>
            </div>
            <h3 className="font-serif text-2xl text-[#141311]">
              Udyam Registered Enterprise
            </h3>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-5 pt-6 text-xs">
            <div className="space-y-1">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-[#767067]">
                Registration Number
              </dt>
              <dd className="font-mono text-sm text-[#141311] font-medium tabular-nums">
                UDYAM-PB-09-0079645
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-[#767067]">
                Enterprise Name
              </dt>
              <dd className="text-sm text-[#141311] font-medium">
                Bawa &amp; Co.
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-[#767067]">
                Classification
              </dt>
              <dd className="text-sm text-[#141311]">
                Micro Enterprise · Retail E-Commerce
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-[#767067]">
                Registered Date &amp; Place
              </dt>
              <dd className="text-sm text-[#141311] tabular-nums">
                27 Dec 2026 · Hoshiarpur, Punjab
              </dd>
            </div>
          </dl>
        </ScrollReveal>
      </section>

      {/* Leadership & Stewardship */}
      <section className="bg-[#FFFFFF] border-y border-[#DDD8CF] px-6 lg:px-10 py-20 lg:py-28 overflow-x-clip">
        <div className="max-w-7xl mx-auto space-y-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
            <ScrollReveal direction="left" className="lg:col-span-5">
              <div className="max-w-sm mx-auto lg:max-w-none">
                <div className="aspect-[4/5] overflow-hidden bg-[#FFFFFF] border border-[#DDD8CF]">
                  <ResilientImage
                    src={FOUNDER_PORTRAIT_SRC}
                    alt="Ankush Kumar Bawa, Founder of Bawa & Co."
                    fallbackLabel="Ankush Kumar Bawa"
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div className="flex items-center justify-between pt-3 border-b border-[#DDD8CF] pb-3 text-[11px] tracking-[0.12em] uppercase text-[#5A554E]">
                  <span>Ankush Kumar Bawa</span>
                  <span className="text-[#8A6D3B]">Founder · Strategy &amp; Finance</span>
                </div>
              </div>
            </ScrollReveal>

            <ScrollReveal direction="right" delayMs={80} className="lg:col-span-7 space-y-6">
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B]">
                Leadership &amp; Stewardship
              </p>
              <div>
                <h2 className="font-serif text-3xl sm:text-4xl lg:text-[44px] text-[#141311] leading-[1.1]">
                  Ankush Kumar Bawa
                </h2>
                <p className="text-xs sm:text-sm tracking-[0.06em] uppercase text-[#5A554E] mt-2">
                  MBA, IIM Jammu · BBA (Finance), PU Chandigarh · CFA Level I Cleared · Operations &amp; Distribution
                </p>
              </div>

              <div className="space-y-4 text-sm sm:text-[15px] text-[#5A554E] leading-[1.8] max-w-2xl">
                <p>
                  Holding an MBA from IIM Jammu, a BBA in Finance from Panjab University (PU Chandigarh), and having cleared CFA Level I, Ankush guides Bawa &amp; Co. across business operations, financial discipline, sourcing, and distribution — pairing institutional rigor with a lifelong reverence for Indian heritage craft.
                </p>
                <p>
                  Alongside dedicated family stewardship managing store operations in Hoshiarpur, his focus remains clear: keep artisan work genuine, price heirloom designs honestly for discerning women across India, and grow sustainably from direct D2C craft into the broader Bawa and Group of Companies vision.
                </p>
              </div>

              <blockquote className="border-l border-[#8A6D3B] pl-5 py-1 font-serif italic text-xl sm:text-2xl text-[#141311] leading-snug max-w-xl">
                “Good design and sound fundamentals belong together — thoughtful craft, fair livelihoods, and pieces you reach for years from now.”
              </blockquote>

              <div className="pt-2 flex flex-wrap items-center gap-6">
                <a
                  href={FOUNDER_LINKEDIN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap"
                >
                  <Linkedin className="w-3.5 h-3.5" aria-hidden="true" />
                  Connect with Ankush on LinkedIn
                  <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />
                </a>
              </div>
            </ScrollReveal>
          </div>

          {/* Malay Rajpoot — Full Editorial Leadership Profile Matching Ankush */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center pt-16 border-t border-[#DDD8CF]">
            <ScrollReveal
              direction="right"
              delayMs={80}
              className="lg:col-span-5 lg:order-2"
            >
              <div className="max-w-sm mx-auto lg:max-w-none">
                <div className="aspect-[4/5] overflow-hidden bg-[#FFFFFF] border border-[#DDD8CF]">
                  <ResilientImage
                    src={MALAY_PORTRAIT_SRC}
                    alt="Malay Rajpoot, Technology and Digital Architecture Lead at Bawa & Co."
                    fallbackLabel="Malay Rajpoot"
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div className="flex items-center justify-between pt-3 border-b border-[#DDD8CF] pb-3 text-[11px] tracking-[0.12em] uppercase text-[#5A554E]">
                  <span>Malay Rajpoot</span>
                  <span className="text-[#8A6D3B]">Technology &amp; Digital Growth</span>
                </div>
              </div>
            </ScrollReveal>

            <ScrollReveal
              direction="left"
              className="lg:col-span-7 lg:order-1 space-y-6"
            >
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B]">
                Technology &amp; Digital Reach
              </p>
              <div>
                <h2 className="font-serif text-3xl sm:text-4xl lg:text-[44px] text-[#141311] leading-[1.1]">
                  Malay Rajpoot
                </h2>
                <p className="text-xs sm:text-sm tracking-[0.06em] uppercase text-[#5A554E] mt-2">
                  B.Tech, VIT Vellore · MBA, IIM Jammu · Platform Architecture &amp; Growth
                </p>
              </div>

              <div className="space-y-4 text-sm sm:text-[15px] text-[#5A554E] leading-[1.8] max-w-2xl">
                <p>
                  Trained in engineering at VIT Vellore (B.Tech) and management at IIM Jammu (MBA), Malay leads technology, digital security, and online infrastructure at Bawa &amp; Co. — translating traditional studio craft into a dependable Pan-India storefront.
                </p>
                <p>
                  From verified Razorpay checkout and live order tracking to scalable architecture across bawaco.in, his mandate is to ensure authentic Indian jhumkas reach discerning collectors across every city and town effortlessly.
                </p>
              </div>

              <blockquote className="border-l border-[#8A6D3B] pl-5 py-1 font-serif italic text-xl sm:text-2xl text-[#141311] leading-snug max-w-xl">
                “Technology should never overshadow tradition — it should quietly carry artisan craft into every home across the country.”
              </blockquote>

              <div className="pt-2 flex flex-wrap items-center gap-6">
                <a
                  href={MALAY_LINKEDIN_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap"
                >
                  <Linkedin className="w-3.5 h-3.5" aria-hidden="true" />
                  Connect with Malay on LinkedIn
                  <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />
                </a>
              </div>
            </ScrollReveal>
          </div>

          {/* Family Atelier Stewardship Note */}
          <ScrollReveal
            direction="up"
            className="bg-[#F8F6F1] border border-[#DDD8CF] p-7 sm:p-9 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
          >
            <div className="space-y-2 max-w-2xl">
              <p className="text-[11px] uppercase tracking-[0.16em] text-[#8A6D3B]">
                Hoshiarpur Flagship &amp; Client Hospitality · Est. Roots 1990s
              </p>
              <h3 className="font-serif text-2xl text-[#141311]">
                Family Atelier Stewardship
              </h3>
              <p className="text-xs sm:text-sm text-[#5A554E] leading-[1.75]">
                Anchored by hands-on family leadership in Hoshiarpur alongside Ankush and Malay, every store interaction and patron relationship remains personal — from bespoke bridal consultations and piece inspection to 30-day care follow-ups and celebratory birthday touches.
              </p>
            </div>
            <span className="text-[11px] uppercase tracking-[0.14em] text-[#5A554E] shrink-0 tabular-nums">
              Hoshiarpur · PIN 146001
            </span>
          </ScrollReveal>
        </div>
      </section>

      {/* Women Empowerment & Eco-Friendly Craft */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 py-20 lg:py-28 overflow-x-clip">
        <ScrollReveal direction="left" className="max-w-2xl mb-14 lg:mb-16">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-2.5">
            Craft With Conscience
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-[42px] text-[#141311] leading-[1.12]">
            Empowering women’s hands, respecting the earth they create on.
          </h2>
        </ScrollReveal>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start">
          {/* Two clean editorial hairline columns */}
          <ScrollReveal direction="left" className="lg:col-span-7 space-y-12">
            <div className="border-t border-[#DDD8CF] pt-7">
              <div className="flex items-center gap-2.5 text-[#8A6D3B] mb-3">
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span className="text-[11px] uppercase tracking-[0.18em]">
                  01 · Women Empowerment
                </span>
              </div>
              <h3 className="font-serif text-2xl sm:text-3xl text-[#141311] mb-3">
                100% women-sector manpower behind every customizable handmade jhumka.
              </h3>
              <p className="text-sm sm:text-[15px] text-[#5A554E] leading-[1.8] mb-5">
                Our defining competitive advantage is simple and deeply human: we create personalized, customizable, handmade jhumkas where 100% of our artisan manpower comes from the women sector. Women empowerment is not a side initiative — it is our core motive. From stringing delicate seed-pearl clusters and balancing ghungroo rims to customising bead colours, hand-painting floral meenakari motifs, and final quality checks, women artisans shape the soul of every Bawa &amp; Co. pair.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 pt-4 border-t border-[#DDD8CF]/70 text-xs text-[#5A554E] leading-relaxed">
                <p>
                  <span className="block font-medium text-[#141311] mb-0.5">
                    Fair, Direct Recognition
                  </span>
                  Equitable per-piece compensation that values skilled handwork instead of rushing factory output.
                </p>
                <p>
                  <span className="block font-medium text-[#141311] mb-0.5">
                    Flexible Home &amp; Studio Work
                  </span>
                  Batch schedules designed so women artisans can earn independently alongside family commitments.
                </p>
              </div>
            </div>

            <div className="border-t border-[#DDD8CF] pt-7">
              <div className="flex items-center gap-2.5 text-[#8A6D3B] mb-3">
                <Leaf className="w-4 h-4" aria-hidden="true" />
                <span className="text-[11px] uppercase tracking-[0.18em]">
                  02 · Eco-Friendly Practice
                </span>
              </div>
              <h3 className="font-serif text-2xl sm:text-3xl text-[#141311] mb-3">
                Restrained production, lasting materials, mindful packaging.
              </h3>
              <p className="text-sm sm:text-[15px] text-[#5A554E] leading-[1.8] mb-5">
                Luxury should never rely on excess. Every step — from how many pairs we cast to the pouch resting in your drawer — is kept intentionally light on resources.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 pt-4 border-t border-[#DDD8CF]/70 text-xs text-[#5A554E] leading-relaxed">
                <p>
                  <span className="block font-medium text-[#141311] mb-0.5">
                    Small-Batch, Low Waste
                  </span>
                  We craft in limited runs instead of mass-producing seasonal surplus that ends up discarded.
                </p>
                <p>
                  <span className="block font-medium text-[#141311] mb-0.5">
                    Reusable Keepsake Packaging
                  </span>
                  Durable suede pouches and recyclable paper boxes reduce single-use plastic in every parcel.
                </p>
                <p>
                  <span className="block font-medium text-[#141311] mb-0.5">
                    Built to Be Re-Worn
                  </span>
                  Heirloom-grade brass bases and careful plating meant for years of celebrations, not one evening.
                </p>
                <p>
                  <span className="block font-medium text-[#141311] mb-0.5">
                    Conscious Care Guidance
                  </span>
                  Simple storage rituals and ongoing after-sales support included with every order.
                </p>
              </div>
            </div>
          </ScrollReveal>

          <ScrollReveal direction="right" delayMs={100} className="lg:col-span-5 lg:sticky lg:top-24">
            <div className="aspect-[3/4] overflow-hidden bg-[#EFEDE7] border border-[#DDD8CF]">
              <ResilientImage
                src={PACKAGING_BOX_SRC}
                alt="Bawa & Co. reusable velvet keepsake box and soft suede pouch packaging"
                fallbackLabel="Keepsake Packaging"
                className="w-full h-full object-cover"
              />
            </div>
            <p className="text-[11px] uppercase tracking-[0.16em] text-[#767067] mt-3">
              Designed to be kept, reused, and gifted with intention.
            </p>
          </ScrollReveal>
        </div>
      </section>

      {/* Contact Atelier Strip */}
      <section className="border-t border-[#DDD8CF] bg-[#FFFFFF] px-6 lg:px-10 py-14 lg:py-16">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-8">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-2">
              Private Inquiries
            </p>
            <h2 className="font-serif text-3xl text-[#141311]">
              Outfit styling, bridal appointments, or order assistance.
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-4 text-sm text-[#141311]">
            <a
              href={buildWhatsAppUrl(
                storeSettings.contactPhone,
                'Hello Bawa & Co., I would like assistance choosing a pair of jhumkas for my outfit.'
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              WhatsApp Concierge
            </a>
            <a
              href={`tel:${storeSettings.contactPhone.replace(/\s+/g, '')}`}
              className="min-h-[44px] inline-flex items-center gap-2 hover:text-[#8A6D3B] transition-colors tabular-nums"
            >
              <Phone className="w-4 h-4 text-[#8A6D3B]" aria-hidden="true" />
              {storeSettings.contactPhone}
            </a>
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center gap-2 hover:text-[#8A6D3B] transition-colors"
            >
              <Instagram className="w-4 h-4 text-[#8A6D3B]" aria-hidden="true" />
              @bawaandco
            </a>
            <a
              href={LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] inline-flex items-center gap-2 hover:text-[#8A6D3B] transition-colors"
            >
              <Linkedin className="w-4 h-4 text-[#8A6D3B]" aria-hidden="true" />
              LinkedIn
            </a>
          </div>
        </div>
        <p className="max-w-7xl mx-auto mt-6 pt-5 border-t border-[#DDD8CF]/70 text-xs text-[#5A554E] tabular-nums">
          Udyam Reg: UDYAM-PB-09-0079645 · Hoshiarpur HQ (146001) · Studio Dispatch: Monday to Saturday, 10:00 AM – 7:00 PM IST · Insured BlueDart Pan-India Shipping within 1–2 business days.
        </p>
      </section>
    </div>
  );
}

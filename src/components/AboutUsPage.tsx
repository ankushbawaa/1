import { ArrowRight, ExternalLink, Instagram, Leaf, Linkedin, MessageCircle, Phone, Sparkles } from 'lucide-react';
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
const FOUNDER_LINKEDIN_URL = 'https://www.linkedin.com/in/ankush-kumar-bawa-10b1593b9/';

interface AboutUsPageProps {
  storeSettings: StoreSettings;
  onNavigateBestSellers: () => void;
  onNavigateOrder: () => void;
}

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
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#C8B99E]">
                The House of Bawa &amp; Co.
              </p>
            </div>

            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[54px] leading-[1.08]">
              Quiet craftsmanship, shaped to endure beyond the season.
            </h1>

            <p className="text-sm sm:text-[15px] text-[#D7D2C8] leading-relaxed max-w-xl">
              Maison Aurelle by Bawa &amp; Co. is dedicated to the heritage silhouette of the Indian jhumka. Each pair is produced in restrained small batches — balancing architectural goldsmithing with featherlight wearability for weddings, family gatherings, and considered gifting.
            </p>

            <div className="pt-2 flex flex-wrap gap-3.5">
              <button
                type="button"
                onClick={onNavigateBestSellers}
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#F8F6F1] text-[#141311] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#EFEDE7] transition-colors whitespace-nowrap"
              >
                Explore Best Sellers
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onNavigateOrder}
                className="px-6 py-3 border border-[#D7D2C8]/60 text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap"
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

      {/* Salon Photo + Craft Standards */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 py-20 lg:py-28 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
        <ScrollReveal direction="left" className="lg:col-span-6">
          <div className="aspect-[4/3] overflow-hidden bg-[#EFEDE7]">
            <ResilientImage
              src={BOUTIQUE_BG_SRC}
              alt="Bawa & Co. Maison Aurelle salon interior"
              fallbackLabel="Maison Aurelle Salon"
              className="w-full h-full object-cover"
            />
          </div>
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#767067] mt-3">
            Maison Aurelle — Private Salon
          </p>
        </ScrollReveal>

        <ScrollReveal direction="right" delayMs={80} className="lg:col-span-6 space-y-6">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B]">
            Our Philosophy
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-[42px] text-[#141311] leading-[1.12]">
            Designed like heirlooms, worn without effort.
          </h2>
          <p className="text-sm sm:text-[15px] text-[#5A554E] leading-relaxed">
            Whether uncut polki kundan, hand-painted Jaipur rose meenakari, antique temple brass, or vintage oxidized silver, we inspect every dome balance, clasp tension, and pearl drop by hand before a pair leaves our table.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-7 pt-6 border-t border-[#DDD8CF]">
            <div>
              <h3 className="font-serif text-lg text-[#141311]">Small-Batch Finishing</h3>
              <p className="text-xs text-[#5A554E] mt-1.5 leading-relaxed">
                Hand-wired pearls and fired enamel work without mass-produced shortcuts.
              </p>
            </div>
            <div>
              <h3 className="font-serif text-lg text-[#141311]">Keepsake Packaging</h3>
              <p className="text-xs text-[#5A554E] mt-1.5 leading-relaxed">
                Protective suede pouches included; optional ribbon gift boxes (+₹100).
              </p>
            </div>
            <div>
              <h3 className="font-serif text-lg text-[#141311]">Verified Checkout</h3>
              <p className="text-xs text-[#5A554E] mt-1.5 leading-relaxed">
                Server-verified Razorpay Checkout or Cash on Delivery across India.
              </p>
            </div>
            <div>
              <h3 className="font-serif text-lg text-[#141311]">Insured Dispatch</h3>
              <p className="text-xs text-[#5A554E] mt-1.5 leading-relaxed">
                Complimentary shipping at ₹1,000 and above; flat ₹100 under ₹1,000.
              </p>
            </div>
          </div>
        </ScrollReveal>
      </section>

      {/* Founder Profile — Ankush Kumar Bawa */}
      <section className="bg-[#FFFFFF] border-y border-[#DDD8CF] px-6 lg:px-10 py-20 lg:py-28">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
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
                <span className="text-[#8A6D3B]">Founder</span>
              </div>
            </div>
          </ScrollReveal>

          <ScrollReveal direction="right" delayMs={80} className="lg:col-span-7 space-y-6">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B]">
              Meet the Founder
            </p>
            <div>
              <h2 className="font-serif text-3xl sm:text-4xl lg:text-[44px] text-[#141311] leading-[1.1]">
                Ankush Kumar Bawa
              </h2>
              <p className="text-xs sm:text-sm tracking-[0.06em] uppercase text-[#5A554E] mt-2">
                MBA, IIM Jammu · Finance Enthusiast &amp; Fashion Curator
              </p>
            </div>

            <div className="space-y-4 text-sm sm:text-[15px] text-[#5A554E] leading-[1.8] max-w-2xl">
              <p>
                Trained in management at IIM Jammu and driven by a deep enthusiasm for finance, Ankush founded Bawa &amp; Co. at the intersection of analytical clarity and a lifelong curiosity for Indian fashion and lifestyle.
              </p>
              <p>
                Where fast-moving accessories often sacrifice comfort, honesty in pricing, and human craft, his focus is disciplined and enduring: partner closely with skilled artisans, eliminate unnecessary markups and waste, and present every pair of handcrafted jhumkas with the poise of a true heritage house.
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
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap"
              >
                <Linkedin className="w-3.5 h-3.5" aria-hidden="true" />
                Connect with Ankush on LinkedIn
                <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />
              </a>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Women Empowerment & Eco-Friendly Craft */}
      <section className="max-w-7xl mx-auto px-6 lg:px-10 py-20 lg:py-28">
        <ScrollReveal direction="left" className="max-w-2xl mb-14 lg:mb-16">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-2.5">
            Craft With Conscience
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-[42px] text-[#141311] leading-[1.12]">
            Empowering women hands, respecting the earth they create on.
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
                Dignified livelihoods in every hand-wired pearl.
              </h3>
              <p className="text-sm sm:text-[15px] text-[#5A554E] leading-[1.8] mb-5">
                Traditional jhumka artistry survives largely because of the patience and precision of women artisans. From stringing delicate seed-pearl clusters and balancing ghungroo rims to hand-painting floral meenakari motifs and final quality checks, women shape the soul of every Bawa &amp; Co. pair.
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
                  Simple storage rituals included with every order to preserve sheen without harsh chemical cleaners.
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
              Bridal appointments, gifting, or order assistance.
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm text-[#141311]">
            <a
              href={buildWhatsAppUrl(
                storeSettings.contactPhone,
                'Hello Bawa & Co., I would like assistance choosing a pair of jhumkas.'
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.06em] font-medium hover:bg-[#262420] transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              WhatsApp Concierge
            </a>
            <a
              href={`tel:${storeSettings.contactPhone.replace(/\s+/g, '')}`}
              className="inline-flex items-center gap-2 hover:text-[#8A6D3B] transition-colors tabular-nums"
            >
              <Phone className="w-4 h-4 text-[#8A6D3B]" aria-hidden="true" />
              {storeSettings.contactPhone}
            </a>
            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 hover:text-[#8A6D3B] transition-colors"
            >
              <Instagram className="w-4 h-4 text-[#8A6D3B]" aria-hidden="true" />
              @bawaandco
            </a>
            <a
              href={LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 hover:text-[#8A6D3B] transition-colors"
            >
              <Linkedin className="w-4 h-4 text-[#8A6D3B]" aria-hidden="true" />
              LinkedIn
            </a>
          </div>
        </div>
        <p className="max-w-7xl mx-auto mt-6 pt-5 border-t border-[#DDD8CF]/70 text-xs text-[#5A554E]">
          Studio Dispatch: Monday to Saturday, 10:00 AM – 7:00 PM IST · Orders leave in velvet keepsake packaging within 1–2 business days.
        </p>
      </section>
    </div>
  );
}

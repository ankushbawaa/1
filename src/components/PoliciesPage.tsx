import { ArrowLeft, MessageCircle } from 'lucide-react';
import { buildWhatsAppUrl } from '../data/products';
import {
  FREE_SHIPPING_THRESHOLD,
  GIFT_PACK_FEE,
  PolicyTab,
  STANDARD_SHIPPING_FEE,
  StoreSettings,
  formatINR,
} from '../types';

interface PoliciesPageProps {
  activeTab: PolicyTab;
  storeSettings: StoreSettings;
  onSelectTab: (tab: PolicyTab) => void;
  onBackHome: () => void;
}

const POLICY_TABS: { id: PolicyTab; label: string }[] = [
  { id: 'shipping', label: 'Shipping & Delivery' },
  { id: 'returns', label: 'Returns & Exchanges' },
  { id: 'care', label: 'Care & Warranty' },
  { id: 'faqs', label: 'FAQs' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'terms', label: 'Terms & Conditions' },
];

export function PoliciesPage({
  activeTab,
  storeSettings,
  onSelectTab,
  onBackHome,
}: PoliciesPageProps) {
  const whatsappHref = buildWhatsAppUrl(
    storeSettings.contactPhone,
    'Hello Bawa & Co., I have a question about your store policies.'
  );

  return (
    <section className="min-h-[calc(100vh-4rem)] py-14 lg:py-24 px-6 lg:px-10 bg-[#F8F6F1]">
      <div className="max-w-5xl mx-auto">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-xs tracking-[0.06em] uppercase font-medium text-[#5A554E] hover:text-[#141311] transition-colors mb-8"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Store
        </button>

        <div className="pb-8 mb-10 border-b border-[#DDD8CF]">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#8A6D3B] mb-3">
            Client Care &amp; House Policies
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl text-[#141311] leading-[1.08]">
            Policies &amp; Assurances
          </h1>
        </div>

        {/* Underline tab bar */}
        <div
          role="tablist"
          aria-label="Store policy sections"
          className="flex flex-wrap gap-x-7 gap-y-3 border-b border-[#DDD8CF] pb-4 mb-10"
        >
          {POLICY_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(tab.id)}
                className={`text-xs tracking-[0.06em] uppercase pb-2 border-b transition-colors whitespace-nowrap ${
                  active
                    ? 'text-[#141311] font-medium border-[#8A6D3B]'
                    : 'text-[#5A554E] border-transparent hover:text-[#141311]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <article className="bg-[#FFFFFF] border border-[#DDD8CF] p-7 sm:p-10 lg:p-12 space-y-6 text-sm text-[#5A554E] leading-[1.8]">
          {activeTab === 'shipping' && (
            <>
              <h2 className="font-serif text-3xl text-[#141311]">Shipping &amp; Insured Delivery</h2>
              <p>
                Every Bawa &amp; Co. pair is inspected by hand, placed inside protective cushioned packaging, and dispatched with insured Pan-India courier partners including Delhivery, Blue Dart, and India Post.
              </p>
              <div className="border-t border-b border-[#DDD8CF] py-5 space-y-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-[#141311] font-medium">Orders {formatINR(FREE_SHIPPING_THRESHOLD)} and above</span>
                  <span className="text-[#8A6D3B] font-medium">Complimentary (Free)</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-[#141311] font-medium">Orders under {formatINR(FREE_SHIPPING_THRESHOLD)}</span>
                  <span className="tabular-nums">{formatINR(STANDARD_SHIPPING_FEE)} flat</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-[#141311] font-medium">Optional Heirloom Gift Pack</span>
                  <span className="tabular-nums">+{formatINR(GIFT_PACK_FEE)}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-[#141311] font-medium">Dispatch Window</span>
                  <span>1–2 business days</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-[#141311] font-medium">Estimated Delivery</span>
                  <span>2–4 days (Metros) · 4–7 days (Rest of India)</span>
                </div>
              </div>
              <p>
                Once your parcel leaves our atelier, your courier Air Waybill (AWB) number is updated on the Track Order page so you can follow delivery by Order ID or AWB number.
              </p>
            </>
          )}

          {activeTab === 'returns' && (
            <>
              <h2 className="font-serif text-3xl text-[#141311]">Returns &amp; Exchanges</h2>
              <p>
                For hygiene and jewellery safety, worn earrings cannot be returned. However, if your order arrives damaged in transit, missing a component, or incorrect, we happily arrange a replacement or refund.
              </p>
              <ul className="list-disc pl-5 space-y-2.5">
                <li>
                  <strong className="text-[#141311]">48-Hour Reporting Window:</strong> Contact us within 48 hours of delivery with your Order ID (<span className="font-mono">BC-XXXXXX</span>).
                </li>
                <li>
                  <strong className="text-[#141311]">Unboxing Video:</strong> A short, uncut unboxing clip helps us verify transit damage immediately and approve free replacement dispatch.
                </li>
                <li>
                  <strong className="text-[#141311]">Unused Condition:</strong> Returned items must remain unworn with original pouches, gift boxes, and tags intact.
                </li>
                <li>
                  <strong className="text-[#141311]">Refund Timing:</strong> Approved prepaid Razorpay refunds are initiated within 3–5 business days to the original payment method.
                </li>
              </ul>
            </>
          )}

          {activeTab === 'care' && (
            <>
              <h2 className="font-serif text-3xl text-[#141311]">Jewellery Care &amp; Warranty</h2>
              <p>
                Our jhumkas combine gold-plated brass, hand-fired meenakari enamel, uncut polki kundan, freshwater pearls, and oxidized silver finishes. Mindful care keeps their lustre intact for years.
              </p>
              <ul className="list-disc pl-5 space-y-2.5">
                <li>Wear your jewellery after applying perfumes, hairsprays, lotions, or cosmetics.</li>
                <li>Wipe gently with a dry, soft microfiber cloth after every occasion to remove skin oils.</li>
                <li>Store each pair flat inside its individual suede pouch or airtight zip bag, away from humidity and direct sunlight.</li>
                <li>Do not soak meenakari enamel, freshwater pearls, or kundan settings in water or chemical cleaners.</li>
              </ul>
              <p>
                <strong className="text-[#141311]">Atelier Replating Assistance:</strong> Need a stone re-secured or pearl drop re-wired? Reach out via WhatsApp with photos and we will quote modest repair support.
              </p>
            </>
          )}

          {activeTab === 'faqs' && (
            <>
              <h2 className="font-serif text-3xl text-[#141311]">Frequently Asked Questions</h2>
              <div className="divide-y divide-[#DDD8CF]">
                {[
                  {
                    q: 'Are Bawa & Co. jhumkas lightweight for long wear?',
                    a: 'Each product page lists the exact weight per pair in grams and drop length in millimetres. Our everyday oxidized and meenakari designs start around 18–19g, while bridal kundan statement pairs range from 26–32g.',
                  },
                  {
                    q: 'Do I need to create an account to place an order?',
                    a: 'No. Guest Checkout is fully supported without signing in. You can also sign in with Google if you wish to view saved order history across devices.',
                  },
                  {
                    q: 'What payment methods are accepted?',
                    a: 'We accept UPI, Credit/Debit Cards, and Netbanking via server-verified Razorpay checkout, as well as Cash on Delivery across serviceable PIN codes.',
                  },
                  {
                    q: 'How much is shipping?',
                    a: `Insured Pan-India delivery is complimentary on orders of ${formatINR(FREE_SHIPPING_THRESHOLD)} and above. Orders below ${formatINR(FREE_SHIPPING_THRESHOLD)} carry a flat ${formatINR(STANDARD_SHIPPING_FEE)} shipping fee. Optional keepsake gift packaging is available for +${formatINR(GIFT_PACK_FEE)}.`,
                  },
                  {
                    q: 'Can I return earrings if I change my mind?',
                    a: 'For hygiene reasons, worn earrings cannot be returned. If a parcel arrives damaged in transit, missing a component, or incorrect, message us within 48 hours of delivery with your Order ID and an uncut unboxing video for a replacement or refund.',
                  },
                  {
                    q: 'How do I track my parcel?',
                    a: 'Visit the Track Order page and enter your Order ID (e.g. BC-123456) or courier AWB number. Guest tracking shows live dispatch status without exposing personal details.',
                  },
                  {
                    q: 'How do Bawa & Co. loyalty & birthday rewards work?',
                    a: 'When you opt in to promotional WhatsApp or email communications and share your date of birth, you may receive one-time personalised codes such as a 10% thank-you reward after 30 days or a 20% birthday reward valid on one product. You can opt out anytime.',
                  },
                ].map((item) => (
                  <div key={item.q} className="py-4 first:pt-0 space-y-1.5">
                    <h3 className="font-serif text-lg text-[#141311]">{item.q}</h3>
                    <p className="text-sm text-[#5A554E] leading-relaxed">{item.a}</p>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'privacy' && (
            <>
              <h2 className="font-serif text-3xl text-[#141311]">Privacy Policy</h2>
              <p>
                Bawa &amp; Co. respects your personal information. Details collected during checkout—such as your full name, phone number, email address, and shipping address—are used strictly to fulfil your order, coordinate courier delivery, and provide support.
              </p>
              <ul className="list-disc pl-5 space-y-2.5">
                <li>We never sell, rent, or trade customer contact details to third parties.</li>
                <li>Online card, UPI, and netbanking payments are processed exclusively through Razorpay&apos;s encrypted gateway—Bawa &amp; Co. never stores card numbers, CVVs, or UPI PINs.</li>
                <li>Public guest order tracking exposes only non-personal dispatch status (Order ID, city, status, and courier AWB)—never your name, phone, or street address.</li>
                <li>Newsletter subscribers can request removal anytime by messaging our atelier.</li>
              </ul>
            </>
          )}

          {activeTab === 'terms' && (
            <>
              <h2 className="font-serif text-3xl text-[#141311]">Terms &amp; Conditions</h2>
              <p>
                By placing an order on Bawa &amp; Co. — Maison Aurelle, you agree to the terms below governing handcrafted small-batch jewellery purchases across India.
              </p>
              <ul className="list-disc pl-5 space-y-2.5">
                <li>
                  <strong className="text-[#141311]">Handcrafted Variation:</strong> Because our stones, enamel, and pearl drops are finished by hand, slight organic variations in patina or stone tone are natural hallmarks of craftsmanship.
                </li>
                <li>
                  <strong className="text-[#141311]">Pricing &amp; Taxes:</strong> All prices are listed in Indian Rupees (INR) and are inclusive of applicable taxes. Shipping and optional gift wrap are clearly itemized before payment.
                </li>
                <li>
                  <strong className="text-[#141311]">Order Confirmation:</strong> Orders are confirmed once payment is verified via Razorpay or acknowledged for Cash on Delivery. We reserve the right to cancel unserviceable or out-of-stock orders with a full refund.
                </li>
                <li>
                  <strong className="text-[#141311]">Intellectual Property:</strong> Product photography, designs, copy, and branding remain the property of Bawa &amp; Co.
                </li>
              </ul>
            </>
          )}

          <div className="pt-6 border-t border-[#DDD8CF] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-[#5A554E]">
              Need assistance with an order or custom bridal inquiry?
            </p>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.06em] uppercase font-medium hover:bg-[#262420] transition-colors whitespace-nowrap self-start sm:self-auto"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Message on WhatsApp
            </a>
          </div>
        </article>
      </div>
    </section>
  );
}

import React from 'react';
import { ShieldCheck, Truck, RotateCcw, MessageCircle } from 'lucide-react';
import type { PolicyTab } from '../types';

interface TrustConversionStripProps {
  onOpenPolicy: (tab: PolicyTab) => void;
  compact?: boolean;
  className?: string;
}

export function TrustConversionStrip({
  onOpenPolicy,
  compact = false,
  className = '',
}: TrustConversionStripProps) {
  const items: {
    icon: React.FC<{ className?: string; strokeWidth?: number }>;
    title: string;
    detail: string;
    linkLabel: string;
    action: () => void;
  }[] = [
    {
      icon: ShieldCheck,
      title: 'Protected Checkout',
      detail: 'Payments processed through Razorpay checkout with server-side order verification.',
      linkLabel: 'View payment FAQs',
      action: () => onOpenPolicy('faqs'),
    },
    {
      icon: Truck,
      title: 'Tracked India Shipping',
      detail: 'Free delivery above ₹1,000; ₹100 flat shipping below. Dispatched in cushioned velvet boxes.',
      linkLabel: 'Shipping policy',
      action: () => onOpenPolicy('shipping'),
    },
    {
      icon: RotateCcw,
      title: 'Returns & Exchanges',
      detail: 'Clear eligibility terms for damaged or incorrect deliveries backed by unboxing review.',
      linkLabel: 'Return policy',
      action: () => onOpenPolicy('returns'),
    },
    {
      icon: MessageCircle,
      title: 'Atelier Support',
      detail: 'Direct WhatsApp and email assistance for sizing, finish queries, and order updates.',
      linkLabel: 'Contact details',
      action: () => {
        const el = document.getElementById('footer-contact');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.location.hash = 'footer-contact';
        }
      },
    },
  ];

  return (
    <section
      className={`${
        compact
          ? 'border-t border-[#DDD8CF] pt-6 mt-6'
          : 'border-t border-b border-[#DDD8CF] bg-[#F2EEE6]/60'
      } ${className}`}
      aria-label="Store commitments and policies"
    >
      <div
        className={
          compact
            ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5'
            : 'max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-14 py-10 sm:py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-7 lg:gap-8'
        }
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="flex items-start gap-3">
              <Icon
                className="w-4 h-4 text-[#8A6D3B] shrink-0 mt-0.5"
                strokeWidth={1.6}
              />
              <div className="space-y-1 min-w-0">
                <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#141311]">
                  {item.title}
                </h3>
                <p className="text-xs text-[#5A554E] leading-relaxed">
                  {item.detail}
                </p>
                <button
                  type="button"
                  onClick={item.action}
                  className="text-xs font-medium text-[#141311] underline underline-offset-4 decoration-[#8A6D3B]/60 hover:text-[#8A6D3B] transition-colors cursor-pointer pt-0.5"
                >
                  {item.linkLabel}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

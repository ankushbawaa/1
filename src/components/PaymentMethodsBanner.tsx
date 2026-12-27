import React from 'react';
import { ShieldCheck } from 'lucide-react';
import type { RazorpayPaymentMethodKey } from '../types';

interface PaymentMethodsBannerProps {
  enabledMethods?: RazorpayPaymentMethodKey[];
  className?: string;
}

function RazorpayLogoMark() {
  return (
    <span className="inline-flex items-center gap-1.5 align-middle" aria-label="Razorpay">
      <svg
        width="15"
        height="18"
        viewBox="0 0 12 14"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d="M7.35 0.5L4.1 8.4H7.2L6.05 13.5L11.2 4.65H7.65L9.1 0.5H7.35Z" fill="#072654" className="pm-razorpay-dark" />
        <path d="M4.35 5.25L0.8 13.5H4.2L6.3 8.4H3.65L4.35 5.25Z" fill="#3395FF" />
      </svg>
      <span className="font-serif italic font-bold tracking-tight text-[#072654] pm-navy text-lg sm:text-xl">
        Razorpay
      </span>
    </span>
  );
}

export function PaymentMethodsBanner({
  enabledMethods = [],
  className = '',
}: PaymentMethodsBannerProps) {
  // All requested payment methods matching the design asset precisely
  const items = [
    { key: 'upi', label: 'UPI', render: (
      <span className="inline-flex flex-col items-center justify-center font-sans font-extrabold tracking-tight text-[#222222] pm-ink text-sm select-none">
        <span className="flex items-center tracking-tighter">
          <span>UPI</span>
          <span className="flex flex-col ml-0.5 scale-90">
            <span className="w-1.5 h-1.5 bg-[#ED752E] rounded-full inline-block mb-0.5" />
            <span className="w-1.5 h-1.5 bg-[#0F7B3F] rounded-full inline-block" />
          </span>
        </span>
        <span className="text-[7px] font-medium tracking-[0.1em] text-[#555555] pm-muted uppercase mt-0.5">
          Unified Payments
        </span>
      </span>
    )},
    { key: 'visa', label: 'Visa', render: (
      <span className="font-sans font-black italic tracking-tight text-[#1A1F71] pm-navy text-lg select-none">
        VISA
      </span>
    )},
    { key: 'mastercard', label: 'Mastercard', render: (
      <span className="inline-flex items-center select-none">
        <span className="relative w-5 h-5 rounded-full bg-[#EB001B]" />
        <span className="relative -ml-2.5 w-5 h-5 rounded-full bg-[#F79E1B]/90 mix-blend-multiply pm-mc-yellow" />
        <span className="ml-1 font-sans font-bold text-[10px] text-[#222222] pm-ink tracking-tighter">
          mastercard
        </span>
      </span>
    )},
    { key: 'rupay', label: 'RuPay', render: (
      <span className="inline-flex items-center font-sans font-extrabold italic text-[#1E3A6D] pm-navy text-sm select-none">
        RuPay
        <span className="flex flex-col ml-1 scale-85">
          <span className="w-1.5 h-1.5 bg-[#E87722] rounded-full inline-block mb-0.5" />
          <span className="w-1.5 h-1.5 bg-[#0B7A3E] rounded-full inline-block" />
        </span>
      </span>
    )},
    { key: 'amex', label: 'American Express', render: (
      <span className="inline-flex items-center justify-center px-2 py-1 bg-[#002663] text-white font-sans font-bold text-[9px] tracking-[0.14em] uppercase rounded-[2px] shadow-sm select-none">
        AMERICAN<br />EXPRESS
      </span>
    )},
    { key: 'gpay', label: 'Google Pay', render: (
      <span className="inline-flex items-center gap-1 font-sans font-medium text-xs text-[#3C4043] pm-ink select-none">
        <span className="font-bold text-sm">
          <span className="text-[#4285F4]">G</span>
          <span className="text-[#EA4335]">p</span>
          <span className="text-[#FBBC05]">a</span>
          <span className="text-[#4285F4]">y</span>
        </span>
      </span>
    )},
    { key: 'phonepe', label: 'PhonePe', render: (
      <span className="inline-flex items-center gap-1 select-none">
        <span className="w-5 h-5 rounded-full bg-[#5f259f] text-white flex items-center justify-center font-bold text-[10px]">
          पे
        </span>
        <span className="font-sans font-bold text-xs text-[#5f259f] pm-purple tracking-tight">
          PhonePe
        </span>
      </span>
    )},
    { key: 'paytm', label: 'Paytm', render: (
      <span className="font-sans font-black text-[#00b9f1] text-xs tracking-tighter select-none">
        pay<span className="text-[#002e6e] pm-navy">tm</span>
      </span>
    )},
    { key: 'amazon', label: 'Amazon Pay', render: (
      <span className="inline-flex flex-col items-start leading-none font-sans font-bold text-xs text-[#111111] pm-ink select-none">
        <span>amazon pay</span>
        <svg width="42" height="10" viewBox="0 0 60 14" fill="none" className="mt-0.5">
          <path
            d="M3 8C12 13 32 13 54 7"
            stroke="#FF9900"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path d="M48 4L55 7L47 10" fill="#FF9900" />
        </svg>
      </span>
    )},
    { key: 'netbanking', label: 'Net Banking', render: (
      <span className="inline-flex flex-col items-center justify-center font-sans font-bold text-[10px] tracking-tight text-[#141311] select-none">
        <span className="uppercase tracking-[0.12em] text-[#072654] pm-navy">Net Banking</span>
        <span className="text-[8px] font-normal text-[#5A554E]">All Indian Banks</span>
      </span>
    )},
    { key: 'debit', label: 'Debit Cards', render: (
      <span className="inline-flex flex-col items-center justify-center font-sans font-bold text-[10px] tracking-tight text-[#141311] select-none">
        <span className="uppercase tracking-[0.12em] text-[#072654] pm-navy">Debit Cards</span>
        <span className="text-[8px] font-normal text-[#5A554E]">Instant OTP Verification</span>
      </span>
    )},
    { key: 'credit', label: 'Credit Cards', render: (
      <span className="inline-flex flex-col items-center justify-center font-sans font-bold text-[10px] tracking-tight text-[#141311] select-none">
        <span className="uppercase tracking-[0.12em] text-[#072654] pm-navy">Credit Cards</span>
        <span className="text-[8px] font-normal text-[#5A554E]">EMI &amp; Rewards</span>
      </span>
    )},
  ];

  return (
    <div
      className={`w-full max-w-[1320px] mx-auto px-4 py-6 ${className}`}
      data-testid="payment-methods-banner"
    >
      <div className="relative bg-[#FCFAF6] border border-[#D9CDB8] rounded-xl p-6 sm:p-8 shadow-[0_2px_12px_rgba(20,19,17,0.03)] space-y-6">
        {/* Top Centered Heading */}
        <div className="text-center space-y-1">
          <h3 className="font-serif text-sm sm:text-base font-semibold uppercase tracking-[0.18em] text-[#141311]">
            SECURE PAYMENTS — POWERED BY RAZORPAY
          </h3>
          <div className="inline-flex items-center justify-center gap-2 pt-1">
            <RazorpayLogoMark />
          </div>
        </div>

        {/* Horizontal dividing line matching design */}
        <div className="relative flex items-center justify-center">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-[#D9CDB8]/70" />
          </div>
        </div>

        {/* Logo grid / row with subtle vertical separators */}
        <div
          className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12 items-center justify-items-center gap-y-6 gap-x-2 py-2"
          aria-label="Accepted payment methods"
        >
          {items.map((item, idx) => (
            <div
              key={item.key}
              className={`flex items-center justify-center w-full px-2 py-1 ${
                idx > 0 && idx % 4 !== 0 ? 'lg:border-l lg:border-[#D9CDB8]/60' : ''
              }`}
            >
              <div className="h-9 flex items-center justify-center opacity-90 hover:opacity-100 transition-opacity">
                {item.render}
              </div>
            </div>
          ))}
        </div>

        {/* Horizontal dividing line */}
        <div className="relative flex items-center justify-center">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-[#D9CDB8]/70" />
          </div>
          <div className="relative bg-[#FCFAF6] px-4">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#141311] bg-[#F4EFE6] border border-[#D9CDB8] px-3.5 py-1 rounded-full">
              <ShieldCheck className="w-3.5 h-3.5 text-[#8A6D3B]" strokeWidth={2} />
              100% Secure &amp; Encrypted Payments
            </span>
          </div>
        </div>

        {/* Bottom security assurance subtitle */}
        <p className="text-center text-[11px] text-[#767067] tracking-wide">
          All transactions are processed securely through Razorpay PCI-DSS Level 1 compliant gateway. We do not store your full card or banking details.
        </p>
      </div>
    </div>
  );
}

import React from 'react';
import { Lock } from 'lucide-react';
import type { RazorpayPaymentMethodKey } from '../types';

interface PaymentTrustStripProps {
  /** Strictly only verified methods enabled by the admin to match Razorpay Dashboard. */
  enabledMethods?: RazorpayPaymentMethodKey[];
  variant?: 'pdp' | 'cart' | 'checkout';
  className?: string;
}

function RazorpayMark() {
  return (
    <span className="inline-flex items-center gap-1 align-middle" aria-label="Razorpay">
      <svg
        width="12"
        height="14"
        viewBox="0 0 12 14"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d="M7.35 0.5L4.1 8.4H7.2L6.05 13.5L11.2 4.65H7.65L9.1 0.5H7.35Z" fill="#072654" />
        <path d="M4.35 5.25L0.8 13.5H4.2L6.3 8.4H3.65L4.35 5.25Z" fill="#3395FF" />
      </svg>
      <span className="font-semibold tracking-tight text-[#072654]">Razorpay</span>
    </span>
  );
}

function PaymentMethodLogo({ method }: { method: RazorpayPaymentMethodKey }) {
  const frameClass =
    'inline-flex items-center justify-center h-6 px-2 bg-[#FFFFFF] border border-[#DDD8CF] rounded-[2px] shrink-0';

  switch (method as string) {
    case 'upi':
      return (
        <span className={frameClass} title="UPI" aria-label="UPI">
          <svg
            width="30"
            height="12"
            viewBox="0 0 42 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <text
              x="0"
              y="12.5"
              fill="#3F4248"
              fontFamily="Inter, Arial, sans-serif"
              fontSize="12"
              fontWeight="700"
              letterSpacing="0.04em"
            >
              UPI
            </text>
            <path d="M29 12.5L33 3.5L35 12.5H29Z" fill="#ED752E" />
            <path d="M33.5 12.5L37.5 3.5L39.5 12.5H33.5Z" fill="#0F7B3F" />
          </svg>
        </span>
      );
    case 'visa':
      return (
        <span className={frameClass} title="Visa" aria-label="Visa">
          <svg
            width="28"
            height="10"
            viewBox="0 0 38 14"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <text
              x="1"
              y="11.5"
              fill="#1A1F71"
              fontFamily="Inter, Arial, sans-serif"
              fontSize="12.5"
              fontWeight="800"
              fontStyle="italic"
              letterSpacing="-0.02em"
            >
              VISA
            </text>
          </svg>
        </span>
      );
    case 'mastercard':
      return (
        <span className={frameClass} title="Mastercard" aria-label="Mastercard">
          <svg
            width="24"
            height="14"
            viewBox="0 0 28 18"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <circle cx="10.5" cy="9" r="6.5" fill="#EB001B" />
            <circle cx="17.5" cy="9" r="6.5" fill="#F79E1B" fillOpacity="0.92" />
            <path
              d="M14 3.55C15.53 4.74 16.5 6.74 16.5 9C16.5 11.26 15.53 13.26 14 14.45C12.47 13.26 11.5 11.26 11.5 9C11.5 6.74 12.47 4.74 14 3.55Z"
              fill="#FF5F00"
            />
          </svg>
        </span>
      );
    case 'rupay':
      return (
        <span className={frameClass} title="RuPay" aria-label="RuPay">
          <svg
            width="36"
            height="12"
            viewBox="0 0 50 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <text
              x="0"
              y="12"
              fill="#1E3A6D"
              fontFamily="Inter, Arial, sans-serif"
              fontSize="11.5"
              fontWeight="700"
              fontStyle="italic"
            >
              RuPay
            </text>
            <path d="M40 12.5L43.5 3.5L45.5 12.5H40Z" fill="#E87722" />
            <path d="M44 12.5L47.5 3.5L49.5 12.5H44Z" fill="#0B7A3E" />
          </svg>
        </span>
      );
    case 'wallets':
      return (
        <span
          className={`${frameClass} text-[10px] font-medium tracking-[0.04em] text-[#3F3B36]`}
          title="Wallets"
        >
          Wallets
        </span>
      );
    case 'netbanking':
      return (
        <span
          className={`${frameClass} text-[10px] font-medium tracking-[0.04em] text-[#3F3B36]`}
          title="Netbanking"
        >
          Netbanking
        </span>
      );
    case 'cards':
      return (
        <span
          className={`${frameClass} text-[10px] font-medium tracking-[0.04em] text-[#3F3B36]`}
          title="Cards"
        >
          Cards
        </span>
      );
    default:
      return null;
  }
}

export function PaymentTrustStrip({
  enabledMethods = [],
  variant = 'pdp',
  className = '',
}: PaymentTrustStripProps) {
  const uniqueMethods = Array.from(new Set(enabledMethods));
  const paddingClass =
    variant === 'cart' ? 'pt-2.5' : variant === 'checkout' ? 'pt-3' : 'pt-3';

  return (
    <div
      className={`${paddingClass} border-t border-[#E6E0D6] space-y-2 ${className}`}
      data-testid={`payment-trust-strip-${variant}`}
    >
      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-1.5 gap-y-1 text-[11px] text-[#5A554E] leading-tight">
        <Lock className="w-3 h-3 text-[#8A6D3B] shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <span>Secure payments powered by</span>
        <RazorpayMark />
        <span aria-hidden="true">.</span>
      </div>

      {uniqueMethods.length > 0 && (
        <div
          className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5"
          aria-label="Accepted payment methods"
        >
          {uniqueMethods.map((method) => (
            <PaymentMethodLogo key={method} method={method} />
          ))}
        </div>
      )}
    </div>
  );
}

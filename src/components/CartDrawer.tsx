import { useEffect } from 'react';
import { Heart, Minus, Plus, Trash2, X } from 'lucide-react';
import {
  CartItem,
  FREE_SHIPPING_THRESHOLD,
  GIFT_PACK_FEE,
  Product,
  RazorpayPaymentMethodKey,
  STANDARD_SHIPPING_FEE,
  formatINR,
} from '../types';
import { getCartItemKey } from '../lib/variants';
import { ResilientImage } from './ResilientImage';
import { PaymentTrustStrip } from './PaymentTrustStrip';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  products?: Product[];
  enabledPaymentMethods?: RazorpayPaymentMethodKey[];
  onClose: () => void;
  onUpdateQty: (itemKey: string, delta: number) => void;
  onRemoveItem: (itemKey: string) => void;
  onSaveForLater?: (item: CartItem) => void;
  onBuyThisOnly?: (item: CartItem) => void;
  onProceedToBooking: () => void;
}

export function CartDrawer({
  open,
  items,
  products = [],
  enabledPaymentMethods = [],
  onClose,
  onUpdateQty,
  onRemoveItem,
  onSaveForLater,
  onBuyThisOnly,
  onProceedToBooking,
}: CartDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const shippingFee =
    items.length === 0 || subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  const total = subtotal + shippingFee;
  const remainingForFree = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);
  const progressPct = Math.min(100, Math.round((subtotal / FREE_SHIPPING_THRESHOLD) * 100));

  const getMaxQty = (item: CartItem): number => {
    const prod = products.find((p) => p.id === item.productId);
    if (prod && item.variantId && Array.isArray(prod.variants)) {
      const variant = prod.variants.find((v) => v.id === item.variantId);
      if (variant) {
        return Math.max(1, Math.min(10, variant.stockQty));
      }
    }
    if (typeof item.stockQty === 'number') {
      return Math.max(1, Math.min(10, item.stockQty));
    }
    if (!prod || typeof prod.stockQty !== 'number') return 10;
    return Math.max(1, Math.min(10, prod.stockQty));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141311]/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-[#F8F6F1] border-l border-[#DDD8CF] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-[#DDD8CF]">
          <h2 className="font-serif text-2xl text-[#141311]">
            Your Bag ({items.reduce((sum, i) => sum + i.quantity, 0)})
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shopping bag"
            className="w-11 h-11 sm:w-10 sm:h-10 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {items.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-serif text-2xl text-[#141311] mb-2">
                Your bag is empty
              </p>
              <p className="text-sm text-[#5A554E] mb-6 leading-relaxed">
                Select any handcrafted jhumka pair from our collection to begin your order.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-6 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors"
              >
                Explore Collection
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#DDD8CF]">
              {items.map((item) => {
                const itemKey = getCartItemKey(item);
                const maxQty = getMaxQty(item);
                const atStockCap = item.quantity >= maxQty;
                const displayVariant = item.variantLabel || item.finish;
                return (
                  <div
                    key={itemKey}
                    className="py-5 first:pt-0 flex gap-4"
                  >
                    <div className="w-20 h-24 shrink-0 bg-[#EFEDE7] overflow-hidden border border-[#DDD8CF]">
                      <ResilientImage
                        src={item.image}
                        alt={item.productName}
                        loading="lazy"
                        decoding="async"
                        fallbackLabel={item.productName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-serif text-lg text-[#141311] leading-snug">
                          {item.productName}
                        </h3>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(itemKey)}
                          aria-label={`Remove ${item.productName}`}
                          className="p-1.5 text-[#767067] hover:text-[#5C1D24] transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-xs text-[#5A554E] mt-0.5 tabular-nums">
                        {displayVariant} · {formatINR(item.unitPrice)} each
                      </p>
                      {item.variantSku && (
                        <p className="text-[10px] font-mono text-[#767067] mt-0.5 tracking-[0.02em]">
                          SKU: {item.variantSku}
                        </p>
                      )}

                      <div className="flex items-center justify-between mt-3">
                        <div className="inline-flex items-center border border-[#DDD8CF] bg-[#FFFFFF]">
                          <button
                            type="button"
                            aria-label={`Decrease quantity for ${item.productName}`}
                            onClick={() => onUpdateQty(itemKey, -1)}
                            className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center hover:bg-[#EFEDE7] transition-colors"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-8 text-center text-xs font-medium tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={atStockCap}
                            aria-label={`Increase quantity for ${item.productName}`}
                            onClick={() => onUpdateQty(itemKey, 1)}
                            className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center hover:bg-[#EFEDE7] transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="text-sm font-medium text-[#141311] tabular-nums">
                          {formatINR(item.unitPrice * item.quantity)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2">
                        {onBuyThisOnly && items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onBuyThisOnly(item)}
                            className="text-[11px] font-medium text-[#8A6D3B] hover:text-[#141311] underline underline-offset-4 transition-colors"
                          >
                            Buy this only
                          </button>
                        )}
                        {onSaveForLater && (
                          <button
                            type="button"
                            onClick={() => onSaveForLater(item)}
                            className="inline-flex items-center gap-1 text-[11px] text-[#5A554E] hover:text-[#5C1D24] underline underline-offset-4 transition-colors"
                          >
                            <Heart className="w-3 h-3" aria-hidden="true" />
                            Save for later
                          </button>
                        )}
                        {atStockCap && (
                          <span className="text-[10px] text-[#8A6D3B] ml-auto">
                            Max available ({maxQty})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-[#DDD8CF] bg-[#FFFFFF] px-6 py-5 space-y-4">
            <div className="space-y-1.5">
              <p className="text-xs text-[#5A554E]">
                {remainingForFree > 0
                  ? `Add ${formatINR(remainingForFree)} more for complimentary delivery.`
                  : 'Complimentary Pan-India delivery applied.'}
              </p>
              <div className="h-[2px] w-full bg-[#EFEDE7] overflow-hidden">
                <div
                  className="h-full bg-[#8A6D3B] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#5A554E]">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#5A554E]">
                <span>Shipping</span>
                <span className="tabular-nums">
                  {shippingFee === 0 ? 'Free' : formatINR(shippingFee)}
                </span>
              </div>
              <div className="flex justify-between text-base font-medium text-[#141311] pt-2 border-t border-[#DDD8CF]">
                <span>Estimated Total</span>
                <span className="tabular-nums">{formatINR(total)}</span>
              </div>
              <p className="text-[11px] text-[#5A554E] pt-1 leading-relaxed">
                Taxes included where applicable. Optional keepsake gift pack (+{formatINR(GIFT_PACK_FEE)}) &amp; promo / birthday codes are applied at checkout.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onProceedToBooking();
              }}
              className="w-full min-h-[46px] py-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors"
            >
              Proceed to Checkout
            </button>

            <PaymentTrustStrip
              variant="cart"
              enabledMethods={enabledPaymentMethods}
            />
          </div>
        )}
      </div>
    </div>
  );
}

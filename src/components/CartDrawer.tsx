import { useEffect } from 'react';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import {
  CartItem,
  FREE_SHIPPING_THRESHOLD,
  STANDARD_SHIPPING_FEE,
  formatINR,
} from '../types';
import { ResilientImage } from './ResilientImage';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  onClose: () => void;
  onUpdateQty: (productId: string, finish: string, delta: number) => void;
  onRemoveItem: (productId: string, finish: string) => void;
  onProceedToBooking: () => void;
}

export function CartDrawer({
  open,
  items,
  onClose,
  onUpdateQty,
  onRemoveItem,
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
            className="w-10 h-10 flex items-center justify-center text-[#141311] hover:bg-[#EFEDE7] transition-colors"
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
                Select any jhumka pair from the collection to begin your order booking.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors"
              >
                Explore Collection
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#DDD8CF]">
              {items.map((item) => (
                <div
                  key={`${item.productId}-${item.finish}`}
                  className="py-5 first:pt-0 flex gap-4"
                >
                  <div className="w-20 h-24 shrink-0 bg-[#EFEDE7] overflow-hidden">
                    <ResilientImage
                      src={item.image}
                      alt={item.productName}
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
                        onClick={() => onRemoveItem(item.productId, item.finish)}
                        aria-label={`Remove ${item.productName}`}
                        className="p-1 text-[#767067] hover:text-[#141311] transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-[#5A554E] mt-0.5 mb-3">
                      {item.finish}
                    </p>
                    <div className="flex items-center justify-between">
                      <div className="inline-flex items-center border border-[#DDD8CF] bg-[#FFFFFF]">
                        <button
                          type="button"
                          aria-label={`Decrease quantity for ${item.productName}`}
                          onClick={() => onUpdateQty(item.productId, item.finish, -1)}
                          className="w-8 h-8 flex items-center justify-center hover:bg-[#EFEDE7] transition-colors"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-8 text-center text-xs font-medium tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity for ${item.productName}`}
                          onClick={() => onUpdateQty(item.productId, item.finish, 1)}
                          className="w-8 h-8 flex items-center justify-center hover:bg-[#EFEDE7] transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="text-sm font-medium text-[#141311] tabular-nums">
                        {formatINR(item.unitPrice * item.quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-[#DDD8CF] bg-[#FFFFFF] px-6 py-5 space-y-4">
            <p className="text-xs text-[#5A554E]">
              {remainingForFree > 0
                ? `Add ${formatINR(remainingForFree)} more for complimentary insured delivery.`
                : 'Complimentary insured delivery applied.'}
            </p>
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-[#5A554E]">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#5A554E]">
                <span>Insured Shipping</span>
                <span className="tabular-nums">
                  {shippingFee === 0 ? 'Free' : formatINR(shippingFee)}
                </span>
              </div>
              <div className="flex justify-between text-base font-medium text-[#141311] pt-2 border-t border-[#DDD8CF]">
                <span>Total</span>
                <span className="tabular-nums">{formatINR(total)}</span>
              </div>
              <p className="text-[11px] text-[#5A554E] pt-1">
                Optional gift pack (+₹100) can be added during order booking.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onProceedToBooking();
              }}
              className="w-full py-3 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#262420] transition-colors"
            >
              Proceed to Order Booking
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

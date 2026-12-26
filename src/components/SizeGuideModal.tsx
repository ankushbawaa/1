import React from 'react';
import { X, Ruler } from 'lucide-react';
import type { Product } from '../types';

interface SizeGuideModalProps {
  product: Product;
  effectiveDropLengthMm: number;
  effectiveWeightGrams: number;
  onClose: () => void;
}

const SCALE_GUIDE = [
  { label: 'Petite', range: '25 – 38 mm', cm: '2.5 – 3.8 cm', fit: 'Subtle daily & office wear' },
  { label: 'Classic', range: '39 – 55 mm', cm: '3.9 – 5.5 cm', fit: 'Balanced festive proportion' },
  { label: 'Statement', range: '56 – 70 mm', cm: '5.6 – 7.0 cm', fit: 'Celebration & evening drape' },
  { label: 'Bridal', range: '71 mm +', cm: '7.1 cm +', fit: 'Grand heirloom silhouette' },
];

export function SizeGuideModal({
  product,
  effectiveDropLengthMm,
  effectiveWeightGrams,
  onClose,
}: SizeGuideModalProps) {
  const sizeGroup = (product.variantOptions || []).find((g) => g && g.type === 'size');
  const hasMeasurements = Boolean(sizeGroup?.values && sizeGroup.values.some((v) => v && v.measurement));

  const activeBand =
    effectiveDropLengthMm <= 38
      ? 'Petite'
      : effectiveDropLengthMm <= 55
        ? 'Classic'
        : effectiveDropLengthMm <= 70
          ? 'Statement'
          : 'Bridal';

  const dropCm = (effectiveDropLengthMm / 10).toFixed(1);
  const widthCm =
    typeof product.widthMm === 'number' && product.widthMm > 0
      ? (product.widthMm / 10).toFixed(1)
      : null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#141311]/65 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Size & proportion guide for ${product.name}`}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-[#F8F6F1] border border-[#DDD8CF] max-h-[88vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#DDD8CF]">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#8A6D3B] mb-1">
              <Ruler className="w-3.5 h-3.5" strokeWidth={1.6} />
              Size &amp; Proportion Guide
            </p>
            <h3 className="font-serif text-2xl text-[#141311] leading-snug">
              {product.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#5A554E] hover:text-[#141311] transition-colors cursor-pointer"
            aria-label="Close size guide"
          >
            <X className="w-5 h-5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-6">
          {/* Actual piece specs */}
          <div className="grid grid-cols-3 gap-3 border border-[#DDD8CF] bg-[#FFFFFF] p-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#7A746A]">
                Drop Length
              </p>
              <p className="text-sm font-medium text-[#141311] tabular-nums mt-0.5">
                {effectiveDropLengthMm > 0 ? `${effectiveDropLengthMm} mm (${dropCm} cm)` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#7A746A]">
                Bell Width
              </p>
              <p className="text-sm font-medium text-[#141311] tabular-nums mt-0.5">
                {product.widthMm && product.widthMm > 0 ? `${product.widthMm} mm (${widthCm} cm)` : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#7A746A]">
                Pair Weight
              </p>
              <p className="text-sm font-medium text-[#141311] tabular-nums mt-0.5">
                {effectiveWeightGrams > 0 ? `${effectiveWeightGrams} g` : '—'}
              </p>
            </div>
          </div>

          {/* Product-specific size options if configured */}
          {sizeGroup && sizeGroup.values.length > 0 && hasMeasurements && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-medium uppercase tracking-[0.12em] text-[#141311]">
                Available {sizeGroup.name} Options
              </h4>
              <div className="border-t border-[#DDD8CF] divide-y divide-[#DDD8CF]">
                {sizeGroup.values.map((val) => (
                  <div
                    key={val.value}
                    className="flex items-center justify-between py-2.5 text-sm"
                  >
                    <span className="font-medium text-[#141311]">{val.label}</span>
                    <span className="text-[#5A554E] tabular-nums">
                      {val.measurement || 'Standard proportion'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Jhumka Drop Proportion Guide */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-medium uppercase tracking-[0.12em] text-[#141311]">
              How Our Drop Lengths Sit
            </h4>
            <div className="border-t border-[#DDD8CF] divide-y divide-[#DDD8CF]">
              {SCALE_GUIDE.map((row) => {
                const isCurrent = effectiveDropLengthMm > 0 && row.label === activeBand;
                return (
                  <div
                    key={row.label}
                    className={`flex items-baseline justify-between gap-4 py-2.5 px-2 text-xs sm:text-sm ${
                      isCurrent ? 'bg-[#FFFFFF] border-l-2 border-[#8A6D3B]' : ''
                    }`}
                  >
                    <div>
                      <span className="font-medium text-[#141311]">{row.label}</span>
                      {isCurrent && (
                        <span className="ml-2 text-[10px] uppercase tracking-[0.1em] text-[#8A6D3B] font-medium">
                          This piece
                        </span>
                      )}
                      <p className="text-[11px] text-[#7A746A] mt-0.5">{row.fit}</p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p className="text-[#141311] font-medium">{row.range}</p>
                      <p className="text-[11px] text-[#7A746A]">{row.cm}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {product.sizeGuideNote && (
            <div className="border-t border-[#DDD8CF] pt-4">
              <p className="text-xs font-medium text-[#141311] mb-1">Fit Note</p>
              <p className="text-xs text-[#5A554E] leading-relaxed">{product.sizeGuideNote}</p>
            </div>
          )}

          <p className="text-[11px] text-[#7A746A] leading-relaxed">
            Measurements are taken from the top of the stud/hook to the lowest bead or pearl drop.
            Hand-finished pieces may vary by 1–2 mm.
          </p>
        </div>
      </div>
    </div>
  );
}

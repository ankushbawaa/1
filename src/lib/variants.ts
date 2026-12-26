import type {
  Product,
  ProductVariant,
  ProductVariantOptionGroup,
  ProductVariantOptionValue,
} from '../types';

export interface ResolvedVariantState {
  hasExplicitVariants: boolean;
  optionGroups: ProductVariantOptionGroup[];
  /** Groups that actually offer a choice (> 1 value) OR have meaningful measurements/swatches */
  visibleOptionGroups: ProductVariantOptionGroup[];
  requiresSelection: boolean;
  missingOptionNames: string[];
  selectedVariant: ProductVariant | null;
  effectivePrice: number;
  effectiveCompareAtPrice: number | undefined;
  effectiveStockQty: number | undefined;
  effectiveSku: string | undefined;
  effectiveImage: string;
  effectiveWeightGrams: number;
  effectiveDropLengthMm: number;
  isAvailable: boolean;
  isSoldOut: boolean;
  variantLabel: string;
}

/** Generate a clean URL/ID-safe slug key for attributes and variants */
export function slugifyOptionKey(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'option'
  );
}

/** Produce a unique cart key combining product ID and chosen variant (or legacy finish). */
export function getCartItemKey(item: {
  productId: string;
  variantId?: string;
  finish: string;
}): string {
  if (item.variantId && item.variantId.trim()) {
    return `${item.productId}::v::${item.variantId.trim()}`;
  }
  return `${item.productId}::f::${item.finish.trim()}`;
}

/**
 * Format human-readable variant summary (e.g. "Antique Gold · Medium (55 mm)").
 * Falls back to empty string when no attributes exist.
 */
export function formatVariantLabel(
  optionGroups: ProductVariantOptionGroup[],
  attributes: Record<string, string> | undefined
): string {
  if (!attributes) return '';
  const parts: string[] = [];
  for (const group of optionGroups) {
    const val = attributes[group.id];
    if (!val) continue;
    const matched = group.values.find((v) => v.value === val);
    parts.push(matched?.label || val);
  }
  // Include any extra keys not in optionGroups defensively
  for (const [k, v] of Object.entries(attributes)) {
    if (!optionGroups.some((g) => g.id === k) && v) {
      parts.push(v);
    }
  }
  return parts.join(' · ');
}

/**
 * Normalize legacy `product.finishes` into an option group ONLY when the product
 * has no explicit `variantOptions` / `variants`. Never invents options that don't exist.
 */
export function getProductOptionGroups(product: Product): ProductVariantOptionGroup[] {
  if (Array.isArray(product.variantOptions) && product.variantOptions.length > 0) {
    return product.variantOptions.filter((g) => g && g.id && Array.isArray(g.values) && g.values.length > 0);
  }
  if (Array.isArray(product.finishes) && product.finishes.length > 0) {
    return [
      {
        id: 'finish',
        name: 'Finish',
        type: 'finish',
        values: product.finishes.map((f) => ({
          value: f.label,
          label: f.label,
          swatchHex: f.swatchHex,
        })),
      },
    ];
  }
  return [];
}

/** Check if a product has explicit structured variants configured. */
export function hasExplicitProductVariants(product: Product): boolean {
  return (
    Array.isArray(product.variantOptions) &&
    product.variantOptions.length > 0 &&
    Array.isArray(product.variants) &&
    product.variants.length > 0
  );
}

/** Find an exact matching variant given selected attributes map. */
export function findMatchingVariant(
  product: Product,
  selectedAttributes: Record<string, string>
): ProductVariant | null {
  if (!hasExplicitProductVariants(product)) return null;
  const groups = getProductOptionGroups(product);
  const variants = Array.isArray(product.variants) ? product.variants : [];

  return (
    variants.find((variant) =>
      variant?.attributes &&
      groups.every((group) => {
        const chosen = selectedAttributes[group.id];
        if (!chosen) return false;
        return variant.attributes[group.id] === chosen;
      })
    ) || null
  );
}

/**
 * Determine whether a candidate option value is selectable and whether it has stock,
 * given the other currently chosen attributes.
 */
export function getOptionValueStatus(
  product: Product,
  groupId: string,
  value: string,
  selectedAttributes: Record<string, string>
): { exists: boolean; inStock: boolean; disabled: boolean } {
  if (!hasExplicitProductVariants(product)) {
    // Legacy finish-only product: inherits product-level stock
    const baseStock = typeof product.stockQty === 'number' ? product.stockQty : undefined;
    const inStock = baseStock === undefined ? true : baseStock > 0;
    return { exists: true, inStock, disabled: false };
  }

  const variants = Array.isArray(product.variants) ? product.variants : [];
  const compatible = variants.filter((variant) => {
    if (!variant || !variant.attributes || variant.attributes[groupId] !== value) return false;
    return Object.entries(selectedAttributes).every(([otherKey, otherVal]) => {
      if (otherKey === groupId || !otherVal) return true;
      return variant.attributes[otherKey] === otherVal;
    });
  });

  if (compatible.length === 0) {
    // Check if value exists in ANY combination (even incompatible with current selection)
    const existsAnywhere = variants.some((v) => v?.attributes && v.attributes[groupId] === value);
    return { exists: existsAnywhere, inStock: false, disabled: true };
  }

  const hasAvailableInStock = compatible.some(
    (v) => v.available !== false && v.stockQty > 0
  );
  return {
    exists: true,
    inStock: hasAvailableInStock,
    disabled: false,
  };
}

/** Compute sensible default attribute selection on product open (only auto-select single/first in-stock option). */
export function getInitialSelectedAttributes(product: Product): Record<string, string> {
  const groups = getProductOptionGroups(product);
  const initial: Record<string, string> = {};

  if (!hasExplicitProductVariants(product)) {
    // Legacy single-option finishes: pre-select first finish
    if (groups.length === 1 && groups[0].values && groups[0].values.length > 0) {
      initial[groups[0].id] = groups[0].values[0].value;
    }
    return initial;
  }

  const variants = Array.isArray(product.variants) ? product.variants : [];
  const firstInStock = variants.find((v) => v && v.available !== false && v.stockQty > 0);
  const fallback = firstInStock || variants[0];

  for (const group of groups) {
    if (group.values && group.values.length === 1) {
      // Only one possible value — never force a redundant click
      initial[group.id] = group.values[0].value;
    } else if (fallback?.attributes?.[group.id]) {
      // Pre-select a valid in-stock combination so users see accurate live price & imagery immediately
      initial[group.id] = fallback.attributes[group.id];
    }
  }
  return initial;
}

/** Derive complete price, stock, SKU, image, and availability state for the selected options. */
export function resolveProductVariantState(
  product: Product,
  selectedAttributes: Record<string, string>
): ResolvedVariantState {
  const hasExplicit = hasExplicitProductVariants(product);
  const optionGroups = getProductOptionGroups(product);

  // Only show interactive selectors for options that actually offer real choices (>1 value)
  const visibleOptionGroups = optionGroups.filter((g) => g.values.length > 1);

  const missingOptionNames: string[] = [];
  for (const group of optionGroups) {
    if (group.values.length === 1) continue;
    if (!selectedAttributes[group.id]) {
      missingOptionNames.push(group.name);
    }
  }

  // Merge single-value defaults seamlessly
  const effectiveAttrs: Record<string, string> = { ...selectedAttributes };
  for (const group of optionGroups) {
    if (group.values.length === 1 && !effectiveAttrs[group.id]) {
      effectiveAttrs[group.id] = group.values[0].value;
    }
  }

  const matched = hasExplicit ? findMatchingVariant(product, effectiveAttrs) : null;

  // Resolve option-value-level image override if variant has no dedicated imageUrl
  let optionImage: string | undefined;
  for (const group of optionGroups) {
    const val = effectiveAttrs[group.id];
    const optObj: ProductVariantOptionValue | undefined = group.values.find((v) => v.value === val);
    if (optObj?.imageUrl) {
      optionImage = optObj.imageUrl;
      break;
    }
  }

  const effectivePrice =
    matched && typeof matched.price === 'number' && matched.price > 0
      ? matched.price
      : product.price;

  const rawCompareAt =
    matched && typeof matched.compareAtPrice === 'number' && matched.compareAtPrice > 0
      ? matched.compareAtPrice
      : product.compareAtPrice;
  const effectiveCompareAtPrice =
    typeof rawCompareAt === 'number' && rawCompareAt > effectivePrice ? rawCompareAt : undefined;

  const effectiveStockQty = matched
    ? matched.stockQty
    : typeof product.stockQty === 'number'
      ? product.stockQty
      : undefined;

  const effectiveSku = matched?.sku || product.sku;
  const effectiveImage = matched?.imageUrl || optionImage || product.image;
  const effectiveWeightGrams =
    matched && typeof matched.weightGrams === 'number' && matched.weightGrams > 0
      ? matched.weightGrams
      : product.weightGrams;
  const effectiveDropLengthMm =
    matched && typeof matched.dropLengthMm === 'number' && matched.dropLengthMm > 0
      ? matched.dropLengthMm
      : product.dropLengthMm;

  const isAvailable = hasExplicit
    ? Boolean(matched && matched.available !== false)
    : true;
  const isSoldOut = hasExplicit
    ? matched
      ? matched.available === false || matched.stockQty <= 0
      : missingOptionNames.length === 0
    : typeof product.stockQty === 'number' && product.stockQty <= 0;

  const variantLabel = formatVariantLabel(optionGroups, effectiveAttrs);

  return {
    hasExplicitVariants: hasExplicit,
    optionGroups,
    visibleOptionGroups,
    requiresSelection: missingOptionNames.length > 0,
    missingOptionNames,
    selectedVariant: matched,
    effectivePrice,
    effectiveCompareAtPrice,
    effectiveStockQty,
    effectiveSku,
    effectiveImage,
    effectiveWeightGrams,
    effectiveDropLengthMm,
    isAvailable,
    isSoldOut,
    variantLabel,
  };
}

/**
 * Compute price range for a product card if explicit variants have differing prices.
 * Returns { min, max, varies }.
 */
export function getProductPriceRange(product: Product): {
  min: number;
  max: number;
  varies: boolean;
} {
  if (!hasExplicitProductVariants(product)) {
    return { min: product.price, max: product.price, varies: false };
  }
  const activePrices = (product.variants || [])
    .filter((v) => v.available !== false)
    .map((v) => (typeof v.price === 'number' && v.price > 0 ? v.price : product.price));
  if (activePrices.length === 0) {
    return { min: product.price, max: product.price, varies: false };
  }
  const min = Math.min(...activePrices);
  const max = Math.max(...activePrices);
  return { min, max, varies: max > min };
}

/** Build all Cartesian product combinations for Admin "Generate Combinations" button. */
export function generateVariantCombinations(
  optionGroups: ProductVariantOptionGroup[],
  existingVariants: ProductVariant[] = [],
  baseSku: string = 'BC'
): ProductVariant[] {
  const validGroups = optionGroups.filter((g) => g.values.length > 0);
  if (validGroups.length === 0) return [];

  let combos: Record<string, string>[] = [{}];
  for (const group of validGroups) {
    const next: Record<string, string>[] = [];
    for (const prefix of combos) {
      for (const val of group.values) {
        next.push({ ...prefix, [group.id]: val.value });
      }
    }
    combos = next;
  }

  const keyFor = (attrs: Record<string, string>) =>
    validGroups.map((g) => `${g.id}=${attrs[g.id] || ''}`).join('|');

  const existingByKey = new Map<string, ProductVariant>();
  for (const v of existingVariants) {
    existingByKey.set(keyFor(v.attributes), v);
  }

  const prefixSku = (baseSku || 'BC').replace(/[^A-Z0-9-]/gi, '').toUpperCase().slice(0, 14) || 'BC';

  return combos.slice(0, 30).map((attrs, idx) => {
    const existing = existingByKey.get(keyFor(attrs));
    if (existing) return existing;

    const idParts = validGroups.map((g) => slugifyOptionKey(attrs[g.id] || '').slice(0, 10));
    const skuParts = validGroups.map((g) =>
      (attrs[g.id] || '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .toUpperCase()
        .slice(0, 4)
    );
    const id = `v-${idParts.join('-')}-${idx + 1}`.slice(0, 48);
    const sku = `${prefixSku}-${skuParts.join('-')}`.slice(0, 32);

    return {
      id,
      sku,
      attributes: attrs,
      stockQty: 5,
      available: true,
    };
  });
}

/** Check if a product has any measurement/size option or dimensions relevant for a Size Guide. */
export function hasSizeGuideContent(product: Product): boolean {
  if (!product) return false;
  const hasSizeGroup = (product.variantOptions || []).some((g) => g && g.type === 'size');
  const hasDimensions =
    (typeof product.dropLengthMm === 'number' && product.dropLengthMm > 0) ||
    (typeof product.widthMm === 'number' && product.widthMm > 0);
  return hasSizeGroup || hasDimensions || Boolean(product.sizeGuideNote?.trim());
}

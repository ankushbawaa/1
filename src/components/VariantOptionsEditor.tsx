import React, { useState } from 'react';
import { Plus, Trash2, Sparkles } from 'lucide-react';
import type {
  ProductVariant,
  ProductVariantOptionGroup,
  ProductVariantOptionType,
  ProductVariantOptionValue,
} from '../types';
import { generateVariantCombinations, slugifyOptionKey } from '../lib/variants';

interface VariantOptionsEditorProps {
  optionGroups: ProductVariantOptionGroup[];
  variants: ProductVariant[];
  baseSku: string;
  basePrice: number;
  availableImages: string[];
  onChangeGroups: (groups: ProductVariantOptionGroup[]) => void;
  onChangeVariants: (variants: ProductVariant[]) => void;
}

const OPTION_TYPE_LABELS: Record<ProductVariantOptionType, string> = {
  color: 'Colour (swatch)',
  size: 'Size (with measurement)',
  finish: 'Jewellery Finish',
  stone: 'Stone / Bead Colour',
  design: 'Design Style',
  custom: 'Custom Attribute',
};

const SWATCH_TYPES = new Set<ProductVariantOptionType>(['color', 'finish', 'stone']);

export function VariantOptionsEditor({
  optionGroups,
  variants,
  baseSku,
  basePrice,
  availableImages,
  onChangeGroups,
  onChangeVariants,
}: VariantOptionsEditorProps) {
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupType, setNewGroupType] = useState<ProductVariantOptionType>('color');
  const [valueDrafts, setValueDrafts] = useState<
    Record<string, { label: string; swatchHex: string; measurement: string }>
  >({});

  const addOptionGroup = () => {
    const cleanName = newGroupName.trim();
    if (!cleanName || optionGroups.length >= 4) return;
    let id = slugifyOptionKey(cleanName);
    if (optionGroups.some((g) => g.id === id)) {
      id = `${id}-${optionGroups.length + 1}`;
    }
    const next: ProductVariantOptionGroup = {
      id,
      name: cleanName.slice(0, 40),
      type: newGroupType,
      values: [],
    };
    onChangeGroups([...optionGroups, next]);
    setNewGroupName('');
  };

  const removeOptionGroup = (groupId: string) => {
    const nextGroups = optionGroups.filter((g) => g.id !== groupId);
    onChangeGroups(nextGroups);
    // Strip removed attribute key from variants
    const nextVariants = variants.map((v) => {
      const attrs = { ...v.attributes };
      delete attrs[groupId];
      return { ...v, attributes: attrs };
    });
    onChangeVariants(nextGroups.length === 0 ? [] : nextVariants);
  };

  const getDraft = (groupId: string) =>
    valueDrafts[groupId] || { label: '', swatchHex: '#8A6D3B', measurement: '' };

  const setDraft = (
    groupId: string,
    patch: Partial<{ label: string; swatchHex: string; measurement: string }>
  ) => {
    setValueDrafts((prev) => ({
      ...prev,
      [groupId]: { ...getDraft(groupId), ...patch },
    }));
  };

  const addOptionValue = (group: ProductVariantOptionGroup) => {
    const draft = getDraft(group.id);
    const label = draft.label.trim().slice(0, 40);
    if (!label || group.values.length >= 12) return;
    const value = label;
    if (group.values.some((v) => v.value.toLowerCase() === value.toLowerCase())) return;

    const newVal: ProductVariantOptionValue = {
      value,
      label,
      ...(SWATCH_TYPES.has(group.type) && /^#[0-9a-fA-F]{6}$/.test(draft.swatchHex)
        ? { swatchHex: draft.swatchHex }
        : {}),
      ...(group.type === 'size' && draft.measurement.trim()
        ? { measurement: draft.measurement.trim().slice(0, 32) }
        : {}),
    };

    onChangeGroups(
      optionGroups.map((g) =>
        g.id === group.id ? { ...g, values: [...g.values, newVal] } : g
      )
    );
    setDraft(group.id, { label: '', measurement: '' });
  };

  const removeOptionValue = (groupId: string, val: string) => {
    onChangeGroups(
      optionGroups.map((g) =>
        g.id === groupId ? { ...g, values: g.values.filter((x) => x.value !== val) } : g
      )
    );
    onChangeVariants(variants.filter((v) => v.attributes[groupId] !== val));
  };

  const handleGenerate = () => {
    const generated = generateVariantCombinations(optionGroups, variants, baseSku || 'BC');
    onChangeVariants(generated);
  };

  const updateVariant = (idx: number, patch: Partial<ProductVariant>) => {
    onChangeVariants(
      variants.map((v, i) => (i === idx ? { ...v, ...patch } : v))
    );
  };

  const removeVariant = (idx: number) => {
    onChangeVariants(variants.filter((_, i) => i !== idx));
  };

  return (
    <div className="border-t border-[#DDD8CF] pt-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#141311]">
            Product Variants &amp; Options (Optional)
          </h4>
          <p className="text-[11px] text-[#5A554E] mt-0.5 leading-relaxed">
            Add only real options this piece offers (e.g., Colour, Size, Finish, Stone). Leave empty for single-option designs using the basic Finish swatches above.
          </p>
        </div>
      </div>

      {/* Add Option Group */}
      <div className="flex flex-wrap gap-2 items-end bg-[#F8F6F1] border border-[#DDD8CF] p-3">
        <div className="flex-1 min-w-[140px]">
          <label className="block text-[11px] font-medium text-[#141311] mb-1">
            Option Name
          </label>
          <input
            type="text"
            value={newGroupName}
            maxLength={40}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="e.g., Colour, Size, Stone"
            className="w-full px-3 py-1.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
          />
        </div>
        <div className="min-w-[160px]">
          <label className="block text-[11px] font-medium text-[#141311] mb-1">
            Display Type
          </label>
          <select
            value={newGroupType}
            onChange={(e) => setNewGroupType(e.target.value as ProductVariantOptionType)}
            className="w-full px-3 py-1.5 bg-[#FFFFFF] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
          >
            {(Object.keys(OPTION_TYPE_LABELS) as ProductVariantOptionType[]).map((key) => (
              <option key={key} value={key}>
                {OPTION_TYPE_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={addOptionGroup}
          disabled={!newGroupName.trim() || optionGroups.length >= 4}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#141311] text-[#F8F6F1] text-xs font-medium hover:bg-[#262420] disabled:opacity-40 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Option
        </button>
      </div>

      {/* Existing Option Groups */}
      {optionGroups.map((group) => {
        const draft = getDraft(group.id);
        const showSwatch = SWATCH_TYPES.has(group.type);
        const showMeasurement = group.type === 'size';

        return (
          <div
            key={group.id}
            className="border border-[#DDD8CF] bg-[#FFFFFF] p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#141311]">
                  {group.name}{' '}
                  <span className="font-normal text-[#767067]">
                    · {OPTION_TYPE_LABELS[group.type]}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => removeOptionGroup(group.id)}
                className="text-[11px] text-[#8C2D2D] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Remove
              </button>
            </div>

            {group.values.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {group.values.map((val) => (
                  <span
                    key={val.value}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311]"
                  >
                    {val.swatchHex && (
                      <span
                        className="w-3 h-3 rounded-full border border-black/15"
                        style={{ backgroundColor: val.swatchHex }}
                      />
                    )}
                    <span>{val.label}</span>
                    {val.measurement && (
                      <span className="text-[10px] text-[#767067] tabular-nums">
                        ({val.measurement})
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeOptionValue(group.id, val.value)}
                      className="text-[#767067] hover:text-[#8C2D2D] ml-0.5 cursor-pointer"
                      aria-label={`Remove ${val.label}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 items-center">
              <input
                type="text"
                value={draft.label}
                maxLength={40}
                onChange={(e) => setDraft(group.id, { label: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addOptionValue(group);
                  }
                }}
                placeholder={`Add ${group.name.toLowerCase()} value…`}
                className="flex-1 min-w-[130px] px-2.5 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
              />
              {showSwatch && (
                <input
                  type="color"
                  value={draft.swatchHex}
                  onChange={(e) => setDraft(group.id, { swatchHex: e.target.value })}
                  title="Pick swatch colour"
                  className="w-8 h-7 p-0 border border-[#DDD8CF] bg-[#FFFFFF] cursor-pointer"
                />
              )}
              {showMeasurement && (
                <input
                  type="text"
                  value={draft.measurement}
                  maxLength={32}
                  onChange={(e) => setDraft(group.id, { measurement: e.target.value })}
                  placeholder="e.g., 55 mm drop"
                  className="w-32 px-2.5 py-1.5 bg-[#F8F6F1] border border-[#DDD8CF] text-xs text-[#141311] focus:border-[#8A6D3B] focus:outline-none"
                />
              )}
              <button
                type="button"
                onClick={() => addOptionValue(group)}
                disabled={!draft.label.trim() || group.values.length >= 12}
                className="px-3 py-1.5 border border-[#141311] text-[11px] font-medium text-[#141311] hover:bg-[#EFEDE7] disabled:opacity-40 cursor-pointer"
              >
                + Value
              </button>
            </div>
          </div>
        );
      })}

      {/* Generate Combinations Matrix */}
      {optionGroups.some((g) => g.values.length > 0) && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#141311]">
              Variant Combinations ({variants.length} / 30 max)
            </p>
            <button
              type="button"
              onClick={handleGenerate}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-[#8A6D3B] text-[#8A6D3B] hover:bg-[#8A6D3B] hover:text-[#F8F6F1] text-xs font-medium transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Generate Combinations
            </button>
          </div>

          {variants.length > 0 && (
            <div className="overflow-x-auto border border-[#DDD8CF] bg-[#FFFFFF]">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-[#F8F6F1] border-b border-[#DDD8CF] text-[#5A554E] uppercase tracking-[0.06em]">
                  <tr>
                    <th className="px-2.5 py-2 font-medium">Variant</th>
                    <th className="px-2.5 py-2 font-medium">SKU</th>
                    <th className="px-2.5 py-2 font-medium">Price ₹</th>
                    <th className="px-2.5 py-2 font-medium">MRP ₹</th>
                    <th className="px-2.5 py-2 font-medium">Stock</th>
                    <th className="px-2.5 py-2 font-medium">Image</th>
                    <th className="px-2.5 py-2 font-medium">On</th>
                    <th className="px-2.5 py-2 font-medium" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DDD8CF]/70">
                  {variants.map((variant, idx) => {
                    const comboLabel = optionGroups
                      .map((g) => variant.attributes[g.id])
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <tr key={variant.id}>
                        <td className="px-2.5 py-2 font-medium text-[#141311] whitespace-nowrap">
                          {comboLabel || variant.id}
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            maxLength={32}
                            value={variant.sku}
                            onChange={(e) =>
                              updateVariant(idx, { sku: e.target.value.slice(0, 32) })
                            }
                            className="w-28 px-2 py-1 bg-[#F8F6F1] border border-[#DDD8CF] font-mono text-[11px]"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            min={1}
                            placeholder={String(basePrice)}
                            value={variant.price ?? ''}
                            onChange={(e) =>
                              updateVariant(idx, {
                                price: e.target.value === '' ? undefined : Math.max(1, Number(e.target.value)),
                              })
                            }
                            className="w-20 px-2 py-1 bg-[#F8F6F1] border border-[#DDD8CF] tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            min={0}
                            placeholder="—"
                            value={variant.compareAtPrice ?? ''}
                            onChange={(e) =>
                              updateVariant(idx, {
                                compareAtPrice:
                                  e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                              })
                            }
                            className="w-20 px-2 py-1 bg-[#F8F6F1] border border-[#DDD8CF] tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            type="number"
                            min={0}
                            max={9999}
                            value={variant.stockQty}
                            onChange={(e) =>
                              updateVariant(idx, {
                                stockQty: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                              })
                            }
                            className="w-16 px-2 py-1 bg-[#F8F6F1] border border-[#DDD8CF] tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={variant.imageUrl || ''}
                            onChange={(e) =>
                              updateVariant(idx, {
                                imageUrl: e.target.value || undefined,
                              })
                            }
                            className="w-28 px-1.5 py-1 bg-[#F8F6F1] border border-[#DDD8CF] text-[10px]"
                          >
                            <option value="">Default</option>
                            {availableImages.map((imgUrl, i) => (
                              <option key={imgUrl} value={imgUrl}>
                                Photo {i + 1}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={variant.available !== false}
                            onChange={(e) =>
                              updateVariant(idx, { available: e.target.checked })
                            }
                            aria-label={`Toggle availability for ${comboLabel}`}
                            className="accent-[#141311] cursor-pointer"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <button
                            type="button"
                            onClick={() => removeVariant(idx)}
                            className="text-[#8C2D2D] hover:opacity-75 cursor-pointer"
                            aria-label={`Remove variant ${comboLabel}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

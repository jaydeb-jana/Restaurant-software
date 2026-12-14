import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  createVariantDraft,
  MAX_PRICE_VARIANTS,
  type VariantPriceDraft,
} from '../../lib/menu-variants';

interface MultiPriceVariantEditorProps {
  enabled: boolean;
  specialOfferEnabled?: boolean;
  drafts: VariantPriceDraft[];
  onToggle: (checked: boolean) => void;
  onChangeDrafts: (next: VariantPriceDraft[]) => void;
}

export function MultiPriceVariantEditor({
  enabled,
  specialOfferEnabled = false,
  drafts,
  onToggle,
  onChangeDrafts,
}: MultiPriceVariantEditorProps) {
  function handleUpdateRow(
    id: string,
    field: 'name' | 'price' | 'offerPrice',
    value: string
  ) {
    onChangeDrafts(
      drafts.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  }

  function handleAddRow() {
    if (drafts.length >= MAX_PRICE_VARIANTS) return;
    onChangeDrafts([...drafts, createVariantDraft('', '', '')]);
  }

  function handleRemoveRow(id: string) {
    if (drafts.length <= 1) {
      onChangeDrafts([createVariantDraft('', '', '')]);
      return;
    }
    onChangeDrafts(drafts.filter((row) => row.id !== id));
  }

  const configuredCount = drafts.filter(
    (d) => d.name.trim() !== '' && Number(d.price) > 0
  ).length;

  const gridCols = specialOfferEnabled
    ? 'grid-cols-[minmax(0,1fr)_82px_82px_34px] sm:grid-cols-[minmax(0,1fr)_100px_100px_36px]'
    : 'grid-cols-[minmax(0,1fr)_104px_36px] sm:grid-cols-[minmax(0,1fr)_120px_36px]';

  return (
    <div className="space-y-3">
      {/* Native Checkbox Toggle right below Base Price */}
      <label
        htmlFor="dish-multi-price-toggle"
        className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors select-none ${
          enabled
            ? 'border-amber-700/50 bg-amber-50/50 dark:bg-amber-950/20 dark:border-amber-700/50'
            : 'border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-900/40 hover:border-stone-300 dark:hover:border-stone-600'
        }`}
      >
        <input
          id="dish-multi-price-toggle"
          type="checkbox"
          checked={enabled}
          onChange={(e) => onToggle(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-stone-300 dark:border-stone-600 accent-amber-700 shrink-0 cursor-pointer"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
              Multiple Prices / Portions
            </span>
            {enabled && configuredCount > 0 && (
              <span className="text-[11px] font-medium font-mono-num text-amber-800 dark:text-amber-300 shrink-0">
                {configuredCount} {configuredCount === 1 ? 'option' : 'options'}
              </span>
            )}
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
            Add prices by weight, plate, or size (e.g. 1 Kg Biryani ₹450, 2 Kg Biryani ₹850).
          </p>
        </div>
      </label>

      {/* Expandable Dynamic Price Rows */}
      {enabled && (
        <div
          data-testid="multi-price-editor-panel"
          className="p-3.5 rounded-xl border border-stone-200 dark:border-stone-700/90 bg-stone-50/70 dark:bg-stone-900/50 space-y-3"
        >
          {/* Column Labels */}
          <div className={`grid ${gridCols} gap-2 px-0.5`}>
            <span className="text-[11px] font-medium text-stone-600 dark:text-stone-400">
              Portion / Size
            </span>
            <span className="text-[11px] font-medium text-stone-600 dark:text-stone-400">
              Price (₹)
            </span>
            {specialOfferEnabled && (
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                Offer (₹)
              </span>
            )}
            <span className="sr-only">Action</span>
          </div>

          {/* Rows */}
          <div className="space-y-2">
            {drafts.map((row, idx) => (
              <div key={row.id} className={`grid ${gridCols} gap-2 items-center`}>
                <input
                  type="text"
                  value={row.name}
                  onChange={(e) => handleUpdateRow(row.id, 'name', e.target.value)}
                  placeholder={
                    idx === 0
                      ? 'e.g. 1 Kg Biryani'
                      : idx === 1
                      ? 'e.g. 2 Kg Biryani'
                      : 'e.g. Half Plate'
                  }
                  aria-label={`Portion name ${idx + 1}`}
                  maxLength={80}
                  className="w-full min-w-0 px-2.5 sm:px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 placeholder:text-stone-400"
                />

                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs font-mono-num text-stone-400"
                  >
                    ₹
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={1}
                    step="any"
                    value={row.price}
                    onChange={(e) => handleUpdateRow(row.id, 'price', e.target.value)}
                    placeholder={idx === 0 ? '450' : idx === 1 ? '850' : '250'}
                    aria-label={`Price in rupees for option ${idx + 1}`}
                    className="w-full pl-5 pr-2 py-2 text-sm font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 placeholder:text-stone-400"
                  />
                </div>

                {specialOfferEnabled && (
                  <div className="relative">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs font-mono-num text-emerald-600 dark:text-emerald-400"
                    >
                      ₹
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={1}
                      step="any"
                      value={row.offerPrice || ''}
                      onChange={(e) => handleUpdateRow(row.id, 'offerPrice', e.target.value)}
                      placeholder="Offer"
                      aria-label={`Offer price in rupees for option ${idx + 1}`}
                      className="w-full pl-5 pr-2 py-2 text-sm font-mono-num rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-stone-900 text-emerald-800 dark:text-emerald-300 placeholder:text-stone-400"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleRemoveRow(row.id)}
                  aria-label={`Remove price option ${idx + 1}`}
                  title="Remove price option"
                  className="h-9 w-8 sm:w-9 inline-flex items-center justify-center rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-500 hover:text-red-700 hover:border-red-300 dark:hover:text-red-400 dark:hover:border-red-900/70 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Add Another Price Button */}
          {drafts.length < MAX_PRICE_VARIANTS && (
            <button
              type="button"
              onClick={handleAddRow}
              className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-amber-700/50 bg-white dark:bg-stone-900 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Another Price
            </button>
          )}
        </div>
      )}
    </div>
  );
}

import React from 'react';
import { Tag } from 'lucide-react';
import { resolveOfferPricing } from '../../lib/menu-variants';
import { formatInr, roundInr } from '../../lib/restaurant-engine';

interface SpecialOfferEditorProps {
  enabled: boolean;
  multiPriceEnabled: boolean;
  basePriceInr: number;
  offerPrice: string;
  onToggle: (checked: boolean) => void;
  onChangeOfferPrice: (value: string) => void;
}

export function SpecialOfferEditor({
  enabled,
  multiPriceEnabled,
  basePriceInr,
  offerPrice,
  onToggle,
  onChangeOfferPrice,
}: SpecialOfferEditorProps) {
  const numericOffer = offerPrice.trim() !== '' ? Number(offerPrice) : NaN;
  const hasValidBase = Number.isFinite(basePriceInr) && basePriceInr > 0;
  const offerPreview =
    enabled && !multiPriceEnabled && hasValidBase && Number.isFinite(numericOffer) && numericOffer > 0
      ? resolveOfferPricing(basePriceInr, numericOffer)
      : null;

  const isOfferTooHigh =
    enabled &&
    !multiPriceEnabled &&
    hasValidBase &&
    offerPrice.trim() !== '' &&
    Number.isFinite(numericOffer) &&
    numericOffer >= roundInr(basePriceInr);

  return (
    <div className="space-y-3">
      {/* Native Checkbox Toggle */}
      <label
        htmlFor="dish-special-offer-toggle"
        className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors select-none ${
          enabled
            ? 'border-emerald-700/50 bg-emerald-50/60 dark:bg-emerald-950/25 dark:border-emerald-700/50'
            : 'border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-900/40 hover:border-stone-300 dark:hover:border-stone-600'
        }`}
      >
        <input
          id="dish-special-offer-toggle"
          type="checkbox"
          checked={enabled}
          onChange={(e) => onToggle(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-stone-300 dark:border-stone-600 accent-emerald-700 shrink-0 cursor-pointer"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-stone-100">
              <Tag className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              Special Offer
            </span>
            {offerPreview?.hasOffer && (
              <span className="text-[11px] font-semibold font-mono-num text-emerald-700 dark:text-emerald-400 shrink-0">
                {offerPreview.discountPercent}% OFF
              </span>
            )}
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 leading-relaxed">
            {multiPriceEnabled
              ? 'Cross out original portion prices and enter discounted Offer Prices in the rows below.'
              : 'Cross out the original Base Price and highlight a lower Offer Price to customers.'}
          </p>
        </div>
      </label>

      {/* Single-Price Offer Input & Live Strikethrough Preview */}
      {enabled && !multiPriceEnabled && (
        <div
          data-testid="special-offer-panel"
          className="p-3.5 rounded-xl border border-emerald-700/30 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/15 space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label
                htmlFor="dish-offer-price"
                className="block text-[11px] font-semibold text-stone-700 dark:text-stone-300 mb-1"
              >
                Offer Price (₹)
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono-num text-stone-400"
                >
                  ₹
                </span>
                <input
                  id="dish-offer-price"
                  type="number"
                  inputMode="decimal"
                  min={1}
                  step="any"
                  value={offerPrice}
                  onChange={(e) => onChangeOfferPrice(e.target.value)}
                  placeholder={hasValidBase ? String(Math.max(1, Math.round(basePriceInr * 0.8))) : '249'}
                  aria-label="Special Offer Price in rupees"
                  className="w-full pl-6 pr-3 py-2 text-sm font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 placeholder:text-stone-400"
                />
              </div>
            </div>

            {/* Live Price Preview */}
            <div className="px-3 py-2 rounded-lg bg-white dark:bg-stone-900/80 border border-stone-200/80 dark:border-stone-700/80 min-h-[38px] flex items-center justify-between gap-2">
              {offerPreview?.hasOffer ? (
                <>
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="font-mono-num text-xs text-stone-400 line-through">
                      {formatInr(offerPreview.originalPriceInr)}
                    </span>
                    <span className="font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      {formatInr(offerPreview.sellingPriceInr)}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                    Save {formatInr(offerPreview.originalPriceInr - offerPreview.sellingPriceInr)}
                  </span>
                </>
              ) : isOfferTooHigh ? (
                <span className="text-[11px] font-medium text-red-700 dark:text-red-400">
                  Must be below {formatInr(basePriceInr)}
                </span>
              ) : (
                <span className="text-[11px] text-stone-500 dark:text-stone-400">
                  Original price will show crossed out
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

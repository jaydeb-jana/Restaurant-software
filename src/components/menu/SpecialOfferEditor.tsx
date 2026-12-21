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
    <div className="transition-colors">
      <button
        id="dish-special-offer-toggle"
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={() => onToggle(!enabled)}
        className="w-full min-h-[56px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-600"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
              enabled
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400'
            }`}
          >
            <Tag className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold text-stone-900 dark:text-stone-100 truncate">
                Special Offer
              </span>
              {offerPreview?.hasOffer && (
                <span className="text-[11px] font-semibold font-mono-num text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                  · {offerPreview.discountPercent}% OFF
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
              {multiPriceEnabled
                ? 'Offer prices per portion below'
                : 'Cross out price & show offer'}
            </p>
          </div>
        </div>

        {/* Sleek Switch Control */}
        <span
          aria-hidden="true"
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            enabled ? 'bg-emerald-600' : 'bg-stone-200 dark:bg-stone-700'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
              enabled ? 'translate-x-[18px]' : 'translate-x-[2px]'
            }`}
          />
        </span>
      </button>

      {/* Single-Price Offer Input & Live Strikethrough Preview */}
      {enabled && !multiPriceEnabled && (
        <div
          data-testid="special-offer-panel"
          className="px-3.5 py-3 border-t border-stone-100 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/35"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
            <div>
              <label
                htmlFor="dish-offer-price"
                className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1"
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
            <div className="px-3 py-2 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-700/80 min-h-[38px] flex items-center justify-between gap-2">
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

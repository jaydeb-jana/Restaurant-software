import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, ExternalLink, UtensilsCrossed, X } from 'lucide-react';
import {
  buildRestaurantWebsitePath,
  getDietaryLabel,
  getReadableTextOnHex,
  sanitizeBrandHex,
  type PublicRestaurantSitePayload,
  type PublicSiteMenuItem,
} from '../../lib/restaurant-website';
import {
  formatAddonPriceLabel,
  resolveVariantSellingPricing,
} from '../../lib/menu-variants';
import { formatInr } from '../../lib/restaurant-engine';

interface WebsiteDishModalProps {
  dish: PublicSiteMenuItem | null;
  site: PublicRestaurantSitePayload;
  onClose: () => void;
}

export function WebsiteDishModal({ dish, site, onClose }: WebsiteDishModalProps) {
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setSelectedVariantIdx(0);
    setImgFailed(false);
  }, [dish?.id]);

  useEffect(() => {
    if (!dish) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dish, onClose]);

  if (!dish) return null;

  const { restaurant } = site;
  const accent = sanitizeBrandHex(restaurant.brandColor);
  const accentText = getReadableTextOnHex(accent);
  const activeVariant =
    dish.variants.length > 0 ? dish.variants[selectedVariantIdx] ?? dish.variants[0] : null;
  const activePricing = resolveVariantSellingPricing(
    dish.priceInr,
    activeVariant,
    dish.offerPriceInr
  );

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="website-dish-modal-title"
      data-testid="website-dish-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-[#0F0E0C]/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto bg-[#FAF8F4] text-stone-900 rounded-t-2xl sm:rounded-2xl shadow-2xl border border-stone-200/80 opacity-100"
      >
        {/* Top Photography Header */}
        <div className="relative aspect-[16/10] w-full bg-[#EAE5DC] overflow-hidden">
          {dish.imageUrl && !imgFailed ? (
            <img
              src={dish.imageUrl}
              alt={dish.name}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-stone-400 gap-2">
              <UtensilsCrossed className="w-8 h-8" />
              <span className="font-editorial text-lg text-stone-600">{dish.name}</span>
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/25 pointer-events-none" />
          <button
            type="button"
            data-testid="website-dish-modal-close"
            onClick={onClose}
            aria-label="Close dish details"
            className="absolute top-3.5 right-3.5 w-11 h-11 rounded-full bg-[#141210]/80 hover:bg-[#141210] text-white flex items-center justify-center backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Dish Details Body */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
              <span className="font-medium text-stone-700">{dish.categoryName}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  dish.dietaryType === 'veg' || dish.dietaryType === 'vegan'
                    ? 'text-emerald-700 font-semibold'
                    : 'text-red-700 font-semibold'
                }
              >
                {getDietaryLabel(dish.dietaryType)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono-num">
                <Clock className="w-3.5 h-3.5 text-stone-400" />
                {dish.prepTimeMins} min
              </span>
              {dish.isBestseller && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-stone-900">House Signature</span>
                </>
              )}
            </div>

            <div className="flex items-start justify-between gap-4">
              <h2
                id="website-dish-modal-title"
                className="font-editorial text-2xl sm:text-3xl font-semibold text-stone-950 leading-tight"
              >
                {dish.name}
              </h2>
              <div className="text-right shrink-0">
                <div className="inline-flex items-baseline gap-2">
                  {activePricing.hasOffer && (
                    <span className="font-mono-num text-sm sm:text-base text-stone-400 line-through">
                      {formatInr(activePricing.originalPriceInr)}
                    </span>
                  )}
                  <span
                    data-testid="website-dish-modal-price"
                    className={`font-mono-num text-xl sm:text-2xl font-semibold ${
                      activePricing.hasOffer ? 'text-emerald-700' : 'text-stone-950'
                    }`}
                  >
                    {formatInr(activePricing.sellingPriceInr)}
                  </span>
                </div>
                {activePricing.hasOffer && activePricing.discountPercent > 0 && (
                  <div className="text-[11px] font-bold text-emerald-700">
                    Special Offer · {activePricing.discountPercent}% OFF
                  </div>
                )}
              </div>
            </div>

            {dish.description && (
              <p className="text-sm sm:text-base text-stone-600 leading-relaxed pt-1">
                {dish.description}
              </p>
            )}
          </div>

          {/* Interactive Portion / Variant Selector */}
          {dish.variants.length > 0 && (
            <div className="space-y-2.5 pt-4 border-t border-stone-200/80">
              <div className="text-xs font-semibold text-stone-700">Available Portions</div>
              <div className="flex flex-wrap gap-2">
                {dish.variants.map((variant, idx) => {
                  const isSelected = idx === selectedVariantIdx;
                  const vPricing = resolveVariantSellingPricing(dish.priceInr, variant);
                  return (
                    <button
                      key={`${variant.name}-${idx}`}
                      type="button"
                      onClick={() => setSelectedVariantIdx(idx)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                        isSelected
                          ? 'bg-stone-950 text-white border-stone-950'
                          : 'bg-white text-stone-800 border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      <span>{variant.name}</span>
                      {vPricing.hasOffer && (
                        <span className="ml-1.5 font-mono-num line-through opacity-55">
                          {formatInr(vPricing.originalPriceInr)}
                        </span>
                      )}
                      <span className="ml-1.5 font-mono-num opacity-90">
                        {formatInr(vPricing.sellingPriceInr)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Available Add-ons */}
          {Array.isArray(dish.addons) && dish.addons.length > 0 && (
            <div className="space-y-2 pt-4 border-t border-stone-200/80">
              <div className="text-xs font-semibold text-stone-700">Available Add-ons</div>
              <div className="flex flex-wrap gap-2">
                {dish.addons.map((addon, idx) => {
                  const isFree = !addon.price || addon.price <= 0;
                  return (
                    <span
                      key={`${addon.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-stone-200 text-xs text-stone-800"
                    >
                      <span className="font-medium">{addon.name}</span>
                      <span
                        className={`font-mono-num font-semibold ${
                          isFree ? 'text-emerald-700' : 'text-stone-500'
                        }`}
                      >
                        {formatAddonPriceLabel(addon.price)}
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {dish.allergens.length > 0 && (
            <div className="text-xs text-stone-500 pt-2">
              <span className="font-semibold text-stone-700">Allergens:</span>{' '}
              {dish.allergens.join(' · ')}
            </div>
          )}

          {/* Action Footer */}
          <div className="pt-5 border-t border-stone-200/80 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {restaurant.primaryQrToken && (
              <Link
                to={`/qr/${encodeURIComponent(restaurant.primaryQrToken)}`}
                onClick={onClose}
                className="flex-1 min-h-[46px] px-5 py-3 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity hover:opacity-90 whitespace-nowrap"
                style={{ backgroundColor: accent, color: accentText }}
              >
                <span>Order on Digital Menu</span>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </Link>
            )}
            <Link
              to={buildRestaurantWebsitePath(restaurant.slug, 'contact')}
              onClick={onClose}
              className={`flex-1 min-h-[46px] px-5 py-3 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                restaurant.primaryQrToken
                  ? 'border border-stone-300 bg-white hover:bg-stone-100 text-stone-900'
                  : 'hover:opacity-90'
              }`}
              style={
                !restaurant.primaryQrToken
                  ? { backgroundColor: accent, color: accentText }
                  : undefined
              }
            >
              <span>Contact Restaurant</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

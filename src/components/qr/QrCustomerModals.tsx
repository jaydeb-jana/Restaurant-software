import React, { useEffect, useRef, useState } from 'react';
import {
  ShoppingBag,
  Plus,
  Minus,
  Receipt,
  RotateCcw,
  LogOut,
  UtensilsCrossed,
  CheckCircle2,
  Clock,
  Sparkles,
  User,
  Mail,
  Phone,
  Pencil,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  Camera,
  Lock,
  MessageSquareWarning,
  ShieldAlert,
  Trash2,
  Send,
  IndianRupee,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Tag,
  StickyNote,
  X,
  CreditCard,
  Banknote,
} from 'lucide-react';
import { CustomSelect } from '../ui/CustomSelect';
import {
  calculateCouponDiscount,
  formatInr,
  type OrderPricingBreakdown,
} from '../../lib/restaurant-engine';
import { resolveVariantSellingPricing } from '../../lib/menu-variants';
import {
  CUSTOMER_COMPLAINT_CATEGORIES,
  canConfirmAccountDeletion,
  computeQrWalletCheckoutSplit,
  formatCompactRupeeBalance,
  normalizeCustomerNameInput,
  normalizeCustomerPhoneInput,
  validateCustomerComplaintInput,
  type CustomerComplaintCategory,
} from '../../lib/qr-customer-auth';
import { compressProfileAvatarFile } from '../../lib/image-upload';
import { normalizeAreaTableNumberInput } from '../../lib/qr-area-helpers';
import { ModalDialog, SkeletonBlock } from '../ui/Primitives';
import type { CouponRecord, MenuItem, OrderRecord } from '../../types/restaurant';

export interface QrCartLineView {
  key: string;
  item: MenuItem;
  variantName: string;
  variantDeltaInr: number;
  addons: Array<{ name: string; price: number }>;
  quantity: number;
  specialInstructions: string;
}

export interface QrGoogleProfileView {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
}

export interface QrCustomerComplaintRecord {
  id: number;
  orderId: number | null;
  category: string;
  subject: string;
  description: string;
  status: string;
  resolutionNote: string;
  createdAt: string;
}

export interface QrCustomerWalletTransaction {
  id: number;
  orderId: number | null;
  type: 'credit' | 'debit' | 'refund' | 'cashback' | string;
  amountInr: number;
  balanceAfterInr: number;
  description: string;
  performedByName: string;
  createdAt: string;
}

export interface QrCustomerHistoryResponse {
  customer: {
    id: number;
    fullName: string;
    email: string;
    phone: string;
    avatarUrl: string;
    hasCustomAvatar?: boolean;
    walletBalanceInr?: number;
    totalOrders: number;
    totalSpentInr: number;
    createdAt: string;
  };
  activeOrder: OrderRecord | null;
  orders: OrderRecord[];
  complaints?: QrCustomerComplaintRecord[];
  walletTransactions?: QrCustomerWalletTransaction[];
}

export type QrAccountModalView =
  | 'account'
  | 'edit'
  | 'orders'
  | 'complaints'
  | 'privacy'
  | 'delete-confirm';

export function GoogleMark({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.18 7.18 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function formatOrderTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function QrCheckoutModal({
  open,
  onClose,
  tableNumber,
  isAreaQr = false,
  areaName = '',
  zoneTables = [],
  areaTableNumber = '',
  onAreaTableNumberChange,
  areaTableError = '',
  restaurantName,
  cart,
  cartCount,
  pricing,
  serviceChargeLabel = 'Service Charge',
  isGoogleSignedIn,
  googleUser,
  googleSigningIn,
  googleAuthError,
  onGoogleSignIn,
  onDecrementLine,
  onIncrementLine,
  couponCode,
  onCouponCodeChange,
  availableCoupons = [],
  orderNotes,
  onOrderNotesChange,
  walletBalanceInr = 0,
  useWalletBalance = false,
  onUseWalletBalanceChange,
  walletAmountRaw = '',
  onWalletAmountRawChange,
  placing,
  paymentMode = 'online',
  onPaymentModeChange,
  onlinePaymentLabel = 'Online UPI',
  onlinePaymentSubtitle = 'UPI, Cards & instant confirm',
  onPlaceOrder,
  onOpenHistory,
  historyCount,
}: {
  open: boolean;
  onClose: () => void;
  tableNumber: string;
  isAreaQr?: boolean;
  areaName?: string;
  zoneTables?: Array<{ id: number; tableNumber: string; capacity?: number }>;
  areaTableNumber?: string;
  onAreaTableNumberChange?: (v: string) => void;
  areaTableError?: string;
  restaurantName: string;
  cart: QrCartLineView[];
  cartCount: number;
  pricing: OrderPricingBreakdown;
  serviceChargeLabel?: string;
  isGoogleSignedIn: boolean;
  googleUser: QrGoogleProfileView | null;
  googleSigningIn: boolean;
  googleAuthError: string;
  onGoogleSignIn: () => void;
  onDecrementLine: (key: string) => void;
  onIncrementLine: (key: string) => void;
  couponCode: string;
  onCouponCodeChange: (v: string) => void;
  availableCoupons?: CouponRecord[];
  orderNotes: string;
  onOrderNotesChange: (v: string) => void;
  walletBalanceInr?: number;
  useWalletBalance?: boolean;
  onUseWalletBalanceChange?: (next: boolean) => void;
  walletAmountRaw?: string;
  onWalletAmountRawChange?: (v: string) => void;
  placing: boolean;
  paymentMode?: 'online' | 'pay_later';
  onPaymentModeChange?: (mode: 'online' | 'pay_later') => void;
  onlinePaymentLabel?: string;
  onlinePaymentSubtitle?: string;
  onPlaceOrder: (e: React.FormEvent) => void;
  onOpenHistory: () => void;
  historyCount: number;
}) {
  const [promoInputOpen, setPromoInputOpen] = useState(false);
  const [promoDraft, setPromoDraft] = useState('');
  const [promoError, setPromoError] = useState('');
  const [noteInputOpen, setNoteInputOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      setPromoInputOpen(false);
      setPromoDraft('');
      setPromoError('');
      setNoteInputOpen(false);
    }
  }, [open]);

  const areaTableValidation = isAreaQr
    ? normalizeAreaTableNumberInput(areaTableNumber)
    : { valid: true, tableNumber };
  const canProceedWithTable = !isAreaQr || areaTableValidation.valid;
  const effectiveTable = isAreaQr
    ? areaTableValidation.valid
      ? areaTableValidation.tableNumber
      : ''
    : tableNumber;
  const modalTitle = effectiveTable
    ? `Your Table ${effectiveTable} Order`
    : areaName
      ? `Your ${areaName} Order`
      : 'Your Table Order';
  const locationContextLabel = effectiveTable
    ? `Table ${effectiveTable}${areaName ? ` · ${areaName}` : ''}`
    : areaName || 'Your Table';

  const walletSplit = computeQrWalletCheckoutSplit({
    orderTotalInr: pricing.totalInr,
    walletBalanceInr,
    useWallet: useWalletBalance,
    requestedAmountRaw: walletAmountRaw,
  });

  function handleApplyPromoDraft() {
    const code = promoDraft.trim().toUpperCase();
    if (!code) {
      setPromoError('Please enter a promo code first.');
      return;
    }
    const matched = availableCoupons.find((c) => c.code.toUpperCase() === code);
    if (!matched) {
      setPromoError(`Promo code "${code}" is not valid.`);
      return;
    }
    const check = calculateCouponDiscount(pricing.subtotalInr, {
      discountType: matched.discountType,
      discountValue: matched.discountValue,
      minOrderInr: matched.minOrderInr,
      maxOrderInr: matched.maxOrderInr ?? null,
      maxDiscountInr: matched.maxDiscountInr,
      isActive: matched.isActive,
      usageLimit: matched.usageLimit,
      usageCount: matched.usageCount,
      perUserLimit: matched.perUserLimit ?? 0,
      rewardMode: matched.rewardMode ?? 'direct_discount',
      expiresAt: matched.expiresAt,
    });
    if (!check.valid) {
      setPromoError(check.reason || 'This promo code cannot be applied to your order.');
      return;
    }
    setPromoError('');
    setPromoDraft('');
    setPromoInputOpen(false);
    onCouponCodeChange(code);
  }

  const appliedCashbackInr = Number(pricing.couponCashbackInr || 0);
  const appliedPromoActive =
    Boolean(couponCode.trim()) && (pricing.totalDiscountInr > 0 || appliedCashbackInr > 0);
  const showNoteArea = noteInputOpen || orderNotes.trim().length > 0;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={modalTitle}
      subtitle={restaurantName}
    >
      {cart.length === 0 ? (
        <div className="py-10 text-center space-y-3">
          <ShoppingBag className="w-8 h-8 text-stone-300 dark:text-stone-600 mx-auto" />
          <div>
            <p className="text-sm font-semibold text-stone-700 dark:text-stone-300">
              Your cart is empty
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
              Add dishes from the menu to place your table order.
            </p>
          </div>
          {isGoogleSignedIn && historyCount > 0 && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenHistory();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>View Order History ({historyCount})</span>
            </button>
          )}
        </div>
      ) : !isGoogleSignedIn ? (
        /* Google-Only One-Tap Account Chooser Gate — Zero Manual Entry */
        <div data-testid="qr-google-gate" className="space-y-5">
          {/* Compact Saved Cart Preview */}
          <div className="rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                {cartCount} {cartCount === 1 ? 'dish' : 'dishes'} ready for {locationContextLabel}
              </div>
              <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate mt-0.5">
                {cart.map((l) => `${l.quantity}× ${l.item.name}`).join(', ')}
              </div>
            </div>
            <div className="font-mono-num text-sm font-bold text-stone-900 dark:text-stone-100 shrink-0">
              {formatInr(pricing.totalInr)}
            </div>
          </div>

          {isAreaQr && onAreaTableNumberChange && (
            <div
              data-testid="qr-checkout-area-table-box"
              className="rounded-xl border border-amber-200/90 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="qr-gate-area-table"
                  className="block text-xs font-bold text-stone-900 dark:text-stone-100"
                >
                  Table Number <span className="text-red-600">*</span>
                </label>
                {areaName && (
                  <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-400">
                    Area: {areaName}
                  </span>
                )}
              </div>
              <input
                id="qr-gate-area-table"
                data-testid="qr-checkout-area-table-input"
                type="text"
                required
                maxLength={16}
                value={areaTableNumber}
                onChange={(e) => onAreaTableNumberChange(e.target.value)}
                placeholder="Enter table number"
                className="w-full h-10 px-3 text-sm font-mono-num rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
              />
              {!canProceedWithTable && (
                <p
                  data-testid="qr-area-table-required-msg"
                  className={`text-xs font-medium ${
                    areaTableNumber.trim().length > 0 || areaTableError
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-amber-800 dark:text-amber-400'
                  }`}
                >
                  {areaTableError ||
                    (areaTableNumber.trim().length > 0
                      ? areaTableValidation.error
                      : 'Enter your table number to proceed.')}
                </p>
              )}
            </div>
          )}

          <div className="text-center space-y-2 pt-1">
            <div className="w-11 h-11 rounded-2xl bg-amber-700/10 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
              <Sparkles className="w-5 h-5" />
            </div>
            <h4 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              Sign in with Google to Confirm Order
            </h4>
            <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto leading-relaxed">
              Select your Gmail account in one tap — no forms or typing needed. Your order history
              will be saved automatically for every visit.
            </p>
          </div>

          {googleAuthError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 text-center"
            >
              {googleAuthError}
            </div>
          )}

          <button
            type="button"
            disabled={googleSigningIn || !canProceedWithTable}
            onClick={onGoogleSignIn}
            data-testid="qr-continue-google-btn"
            className="w-full min-h-[48px] px-4 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 active:scale-[0.99] text-stone-900 dark:text-stone-100 text-sm font-semibold flex items-center justify-center gap-3 shadow-xs transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <GoogleMark className="w-5 h-5 shrink-0" />
            <span>
              {googleSigningIn ? 'Opening Google Accounts...' : 'Continue with Google'}
            </span>
          </button>

          <p className="text-[11px] text-center text-stone-400 dark:text-stone-500">
            Returning guest? Pick the same Gmail account to restore your past orders instantly.
          </p>
        </div>
      ) : (
        /* Verified Google Customer Checkout — Zero Manual Identity Inputs */
        <form onSubmit={onPlaceOrder} className="space-y-4">
          {googleUser && (
            <div
              data-testid="qr-verified-google-card"
              className="rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 px-3.5 py-2.5 flex items-center gap-2.5"
            >
              {googleUser.photoURL ? (
                <img
                  src={googleUser.photoURL}
                  alt={googleUser.displayName}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-amber-700 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                  {(googleUser.displayName || googleUser.email).charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate flex items-center gap-1.5">
                  <span className="truncate">{googleUser.displayName}</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                </div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                  {googleUser.email}
                </div>
              </div>
            </div>
          )}

          {/* Itemized Cart */}
          <div className="divide-y divide-stone-100 dark:divide-stone-800 max-h-56 overflow-y-auto no-scrollbar">
            {cart.map((line) => {
              const matchedVariant = line.variantName
                ? (line.item.variantsJson || []).find((v) => v.name === line.variantName)
                : (line.item.variantsJson || [])[0];
              const baseSelling = resolveVariantSellingPricing(
                line.item.effectivePriceInr ?? line.item.priceInr,
                matchedVariant || null,
                line.item.offerPriceInr
              ).sellingPriceInr;
              const lineUnitPrice =
                baseSelling + line.addons.reduce((s, a) => s + a.price, 0);
              return (
                <div key={line.key} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {line.item.name}
                    </div>
                    {(line.variantName || line.addons.length > 0 || line.specialInstructions) && (
                      <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 line-clamp-1">
                        {[
                          line.variantName,
                          ...line.addons.map((a) => a.name),
                          line.specialInstructions,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    )}
                    <div className="font-mono-num text-xs font-semibold text-stone-700 dark:text-stone-300 mt-0.5">
                      {formatInr(lineUnitPrice * line.quantity)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Remove one ${line.item.name}`}
                      onClick={() => onDecrementLine(line.key)}
                      className="w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-700 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono-num text-xs font-bold w-6 text-center">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`Add one more ${line.item.name}`}
                      onClick={() => onIncrementLine(line.key)}
                      className="w-8 h-8 rounded-lg border border-stone-200 dark:border-stone-700 flex items-center justify-center hover:bg-stone-100 dark:hover:bg-stone-800"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Required Table Number Input for Area QR Orders */}
          {isAreaQr && onAreaTableNumberChange && (
            <div
              data-testid="qr-checkout-area-table-box"
              className="rounded-xl border border-amber-200/90 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="qr-checkout-area-table"
                  className="text-xs font-bold text-stone-900 dark:text-stone-100"
                >
                  Table Number <span className="text-red-600">*</span>
                </label>
                {areaName && (
                  <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-400">
                    Area: {areaName}
                  </span>
                )}
              </div>
              <input
                id="qr-checkout-area-table"
                data-testid="qr-checkout-area-table-input"
                type="text"
                required
                maxLength={16}
                value={areaTableNumber}
                onChange={(e) => onAreaTableNumberChange(e.target.value)}
                placeholder="Enter table number"
                className="w-full h-10 px-3 text-sm font-mono-num rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
              />
              {!canProceedWithTable && (
                <p
                  role="alert"
                  data-testid="qr-area-table-required-msg"
                  className={`text-xs font-medium ${
                    areaTableNumber.trim().length > 0 || areaTableError
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-amber-800 dark:text-amber-400'
                  }`}
                >
                  {areaTableError ||
                    (areaTableNumber.trim().length > 0
                      ? areaTableValidation.error
                      : 'Enter your table number to proceed.')}
                </p>
              )}
            </div>
          )}

          {/* 1. Promo Code (Ask First -> Open Input Box Only When User Says Yes) */}
          <div className="space-y-2.5 pt-2.5 border-t border-stone-200 dark:border-stone-800">
            {appliedPromoActive ? (
              <div
                data-testid="qr-promo-applied-row"
                className="min-h-[44px] rounded-xl border border-emerald-200/90 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/25 px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Tag className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200 truncate">
                      {couponCode} applied
                    </div>
                    <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono-num">
                      {appliedCashbackInr > 0
                        ? `${formatInr(appliedCashbackInr)} cashback to your wallet`
                        : `You save ${formatInr(pricing.totalDiscountInr)}`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="qr-promo-remove-btn"
                  onClick={() => {
                    onCouponCodeChange('');
                    setPromoDraft('');
                    setPromoError('');
                    setPromoInputOpen(false);
                  }}
                  className="min-h-[34px] px-2.5 rounded-lg text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-white/80 dark:hover:bg-stone-800 transition-colors shrink-0"
                >
                  Remove
                </button>
              </div>
            ) : !promoInputOpen ? (
              <button
                type="button"
                data-testid="qr-promo-question-row"
                onClick={() => {
                  setPromoError('');
                  setPromoDraft(couponCode);
                  setPromoInputOpen(true);
                }}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-900/60 hover:border-amber-700/60 flex items-center justify-between gap-2 text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200">
                  <Tag className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>Have a promo code?</span>
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 whitespace-nowrap shrink-0">
                  <span>Yes, apply</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </span>
              </button>
            ) : (
              <div
                data-testid="qr-promo-input-box"
                className="rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-900/60 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="qr-promo-code-input"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-stone-200"
                  >
                    <Tag className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                    <span>Enter Promo Code</span>
                  </label>
                  <button
                    type="button"
                    aria-label="Close promo code input"
                    onClick={() => {
                      setPromoInputOpen(false);
                      setPromoError('');
                    }}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-500 hover:bg-stone-200/70 dark:hover:bg-stone-800"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="qr-promo-code-input"
                    data-testid="qr-promo-code-input"
                    type="text"
                    value={promoDraft}
                    onChange={(e) => {
                      setPromoDraft(e.target.value.toUpperCase());
                      if (promoError) setPromoError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleApplyPromoDraft();
                      }
                    }}
                    placeholder="Type promo code"
                    className="flex-1 min-w-0 h-10 px-3 text-xs font-mono-num uppercase rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
                  />
                  <button
                    type="button"
                    data-testid="qr-promo-apply-btn"
                    onClick={handleApplyPromoDraft}
                    className="h-10 px-4 rounded-lg bg-stone-900 dark:bg-amber-700 hover:bg-stone-800 dark:hover:bg-amber-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >
                    Apply
                  </button>
                </div>
                {promoError && (
                  <p
                    role="alert"
                    data-testid="qr-promo-error"
                    className="text-xs font-medium text-red-700 dark:text-red-400"
                  >
                    {promoError}
                  </p>
                )}
              </div>
            )}

            {/* 2. Extra Note for Kitchen / Table */}
            {!showNoteArea ? (
              <button
                type="button"
                data-testid="qr-extra-note-toggle"
                onClick={() => setNoteInputOpen(true)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-900/60 hover:border-stone-300 dark:hover:border-stone-600 flex items-center justify-between gap-2 text-left transition-colors"
              >
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200">
                  <StickyNote className="w-4 h-4 text-stone-500 dark:text-stone-400 shrink-0" />
                  <span>Add extra note (optional)</span>
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-300 whitespace-nowrap shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </span>
              </button>
            ) : (
              <div
                data-testid="qr-extra-note-box"
                className="rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-900/60 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="qr-extra-note-input"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-stone-200"
                  >
                    <StickyNote className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                    <span>Extra Note for Kitchen / Table</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      onOrderNotesChange('');
                      setNoteInputOpen(false);
                    }}
                    className="text-[11px] font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
                  >
                    {orderNotes.trim() ? 'Clear' : 'Close'}
                  </button>
                </div>
                <textarea
                  id="qr-extra-note-input"
                  data-testid="qr-extra-note-input"
                  rows={2}
                  maxLength={400}
                  value={orderNotes}
                  onChange={(e) => onOrderNotesChange(e.target.value)}
                  placeholder="Add extra instructions, spice preference, allergies, or table request..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 resize-none"
                />
              </div>
            )}

            {/* 3. Pay with Account Wallet Balance */}
            {onUseWalletBalanceChange && (
              <div
                data-testid="qr-wallet-deduct-card"
                className={`rounded-xl border transition-colors ${
                  useWalletBalance && walletBalanceInr > 0
                    ? 'border-amber-700/60 bg-amber-50/50 dark:bg-amber-950/20'
                    : 'border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-900/60'
                }`}
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={useWalletBalance && walletBalanceInr > 0}
                  disabled={walletBalanceInr <= 0}
                  data-testid="qr-use-wallet-toggle"
                  onClick={() => {
                    const next = !useWalletBalance;
                    onUseWalletBalanceChange(next);
                    if (!next && onWalletAmountRawChange) {
                      onWalletAmountRawChange('');
                    }
                  }}
                  className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left disabled:opacity-65 disabled:cursor-not-allowed"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-amber-700/10 text-amber-800 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Wallet className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                        Use Wallet Balance
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400 font-mono-num">
                        {walletBalanceInr > 0
                          ? `Available: ${formatInr(walletBalanceInr)}`
                          : '₹0 available in wallet'}
                      </div>
                    </div>
                  </div>

                  {walletBalanceInr > 0 && (
                    <span
                      aria-hidden="true"
                      className={`w-10 h-6 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                        useWalletBalance
                          ? 'bg-amber-700 justify-end'
                          : 'bg-stone-300 dark:bg-stone-700 justify-start'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                    </span>
                  )}
                </button>

                {useWalletBalance && walletBalanceInr > 0 && onWalletAmountRawChange && (
                  <div
                    data-testid="qr-wallet-amount-row"
                    className="px-3.5 pb-3 pt-2 border-t border-amber-200/70 dark:border-amber-900/40 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="qr-wallet-amount-input"
                        className="text-[11px] font-semibold text-stone-600 dark:text-stone-300"
                      >
                        Amount to deduct (₹)
                      </label>
                      <button
                        type="button"
                        data-testid="qr-wallet-use-max-btn"
                        onClick={() => onWalletAmountRawChange('')}
                        className="text-[11px] font-semibold text-amber-800 dark:text-amber-400 hover:underline"
                      >
                        Use Max ({formatInr(walletSplit.maxUsableInr)})
                      </button>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-stone-500 pointer-events-none">
                        ₹
                      </span>
                      <input
                        id="qr-wallet-amount-input"
                        data-testid="qr-wallet-amount-input"
                        type="number"
                        inputMode="decimal"
                        min="1"
                        max={walletSplit.maxUsableInr}
                        step="0.01"
                        value={walletAmountRaw}
                        onChange={(e) => onWalletAmountRawChange(e.target.value)}
                        placeholder={formatCompactRupeeBalance(walletSplit.maxUsableInr)}
                        className="w-full h-9 pl-7 pr-3 text-xs font-mono-num rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
                      />
                    </div>
                    {!walletSplit.valid && walletSplit.error && (
                      <p
                        role="alert"
                        data-testid="qr-wallet-error"
                        className="text-[11px] font-medium text-red-700 dark:text-red-400"
                      >
                        {walletSplit.error}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pricing Breakdown */}
          <div className="space-y-1.5 text-xs pt-2.5 border-t border-stone-200 dark:border-stone-800">
            <div className="flex justify-between text-stone-600 dark:text-stone-400">
              <span>Subtotal</span>
              <span className="font-mono-num tabular-nums">{formatInr(pricing.subtotalInr)}</span>
            </div>
            {pricing.totalDiscountInr > 0 && (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-medium">
                <span>Promo Savings ({couponCode})</span>
                <span className="font-mono-num tabular-nums">
                  −{formatInr(pricing.totalDiscountInr)}
                </span>
              </div>
            )}
            {appliedCashbackInr > 0 && (
              <div className="flex justify-between text-sky-700 dark:text-sky-400 font-medium">
                <span>Wallet Cashback ({couponCode})</span>
                <span className="font-mono-num tabular-nums">
                  +{formatInr(appliedCashbackInr)}
                </span>
              </div>
            )}
            {pricing.taxInclusive ? (
              <>
                {pricing.serviceChargeInr > 0 && (
                  <div className="flex justify-between text-stone-600 dark:text-stone-400">
                    <span>{serviceChargeLabel}</span>
                    <span className="font-mono-num tabular-nums">
                      {formatInr(pricing.serviceChargeInr)}
                    </span>
                  </div>
                )}
                {pricing.taxInr > 0 && (
                  <div className="flex justify-between text-stone-500 dark:text-stone-400">
                    <span>Included GST</span>
                    <span className="font-mono-num tabular-nums">
                      {formatInr(pricing.taxInr)}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="flex justify-between text-stone-600 dark:text-stone-400">
                <span>
                  {pricing.serviceChargeInr > 0 ? `${serviceChargeLabel} & GST` : 'GST / Tax'}
                </span>
                <span className="font-mono-num tabular-nums">
                  {formatInr(pricing.serviceChargeInr + pricing.taxInr)}
                </span>
              </div>
            )}
            {walletSplit.appliedWalletInr > 0 && (
              <>
                <div className="flex justify-between text-stone-600 dark:text-stone-400 pt-1 border-t border-stone-100 dark:border-stone-800/80">
                  <span>Order Total</span>
                  <span className="font-mono-num tabular-nums">{formatInr(pricing.totalInr)}</span>
                </div>
                <div
                  data-testid="qr-pricing-wallet-row"
                  className="flex justify-between text-emerald-700 dark:text-emerald-400 font-semibold"
                >
                  <span>Wallet Balance Used</span>
                  <span className="font-mono-num tabular-nums">
                    −{formatInr(walletSplit.appliedWalletInr)}
                  </span>
                </div>
              </>
            )}
            <div className="flex justify-between text-base font-bold text-stone-900 dark:text-stone-100 pt-2.5 border-t border-stone-200 dark:border-stone-800">
              <span>{walletSplit.appliedWalletInr > 0 ? 'Remaining Payable' : 'Total Payable'}</span>
              <span data-testid="qr-pricing-final-payable" className="font-mono-num tabular-nums">
                {walletSplit.fullyPaidByWallet
                  ? '₹0 (Paid via Wallet)'
                  : formatInr(walletSplit.remainingPayableInr)}
              </span>
            </div>
          </div>

          {/* Payment Method Selector */}
          {!walletSplit.fullyPaidByWallet && onPaymentModeChange && (
            <div className="space-y-2 pt-2 border-t border-stone-200 dark:border-stone-800">
              <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Payment Method
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="qr-pay-mode-online"
                  onClick={() => onPaymentModeChange('online')}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all ${
                    paymentMode === 'online'
                      ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-600/20'
                      : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900/50 hover:border-stone-300 dark:hover:border-stone-600'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      paymentMode === 'online'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                        Pay Online
                      </span>
                      <span
                        className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                          paymentMode === 'online'
                            ? 'border-emerald-600 bg-emerald-600 shadow-[inset_0_0_0_2px_white]'
                            : 'border-stone-300 dark:border-stone-600'
                        }`}
                      />
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate">
                      {onlinePaymentLabel} · {onlinePaymentSubtitle}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="qr-pay-mode-later"
                  onClick={() => onPaymentModeChange('pay_later')}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-all ${
                    paymentMode === 'pay_later'
                      ? 'border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 ring-1 ring-amber-700/20'
                      : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900/50 hover:border-stone-300 dark:hover:border-stone-600'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      paymentMode === 'pay_later'
                        ? 'bg-amber-700 text-white'
                        : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    <Banknote className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                        Pay at Table
                      </span>
                      <span
                        className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                          paymentMode === 'pay_later'
                            ? 'border-amber-700 bg-amber-700 shadow-[inset_0_0_0_2px_white]'
                            : 'border-stone-300 dark:border-stone-600'
                        }`}
                      />
                    </div>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 truncate">
                      Pay waiter or counter later
                    </p>
                  </div>
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={placing || !canProceedWithTable || !walletSplit.valid}
            data-testid="qr-confirm-order-btn"
            className={`w-full min-h-[48px] py-3.5 rounded-xl text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              !walletSplit.fullyPaidByWallet && paymentMode === 'online'
                ? 'bg-emerald-600 hover:bg-emerald-700'
                : 'bg-amber-700 hover:bg-amber-800'
            }`}
          >
            {!walletSplit.fullyPaidByWallet && paymentMode === 'online' && !placing && (
              <Lock className="w-4 h-4 shrink-0" />
            )}
            <span>
              {placing
                ? 'Sending to Kitchen...'
                : walletSplit.fullyPaidByWallet
                  ? 'Confirm Order · Paid via Wallet'
                  : paymentMode === 'online'
                    ? `Pay ${formatInr(walletSplit.remainingPayableInr)} Online & Order`
                    : `Confirm Order · ${formatInr(walletSplit.remainingPayableInr)}`}
            </span>
          </button>
        </form>
      )}
    </ModalDialog>
  );
}

export function QrAccountModal({
  open,
  view,
  onChangeView,
  onClose,
  restaurantName,
  cartCount,
  isGoogleSignedIn,
  googleUser,
  googleSigningIn,
  googleAuthError,
  onGoogleSignIn,
  onSignOut,
  historyLoading,
  historyData,
  onSaveProfile,
  onSubmitComplaint,
  onDeleteAccount,
  onOpenCart,
  onBrowseMenu,
  onReorder,
}: {
  open: boolean;
  view: QrAccountModalView;
  onChangeView: (next: QrAccountModalView) => void;
  onClose: () => void;
  restaurantName: string;
  cartCount: number;
  isGoogleSignedIn: boolean;
  googleUser: QrGoogleProfileView | null;
  googleSigningIn: boolean;
  googleAuthError: string;
  onGoogleSignIn: () => void;
  onSignOut: () => void;
  historyLoading: boolean;
  historyData?: QrCustomerHistoryResponse;
  onSaveProfile: (payload: {
    fullName: string;
    phone: string;
    avatarUrl?: string;
  }) => Promise<boolean>;
  onSubmitComplaint: (payload: {
    category: CustomerComplaintCategory;
    subject: string;
    description: string;
    orderId: number | null;
  }) => Promise<boolean>;
  onDeleteAccount: (payload: {
    understandDataLoss: boolean;
    grantPermission: boolean;
    confirmText: string;
  }) => Promise<boolean>;
  onOpenCart: () => void;
  onBrowseMenu: () => void;
  onReorder: (order: OrderRecord) => void;
}) {
  const orders = historyData?.orders || [];
  const complaints = historyData?.complaints || [];
  const savedName = historyData?.customer?.fullName || googleUser?.displayName || '';
  const savedPhone = historyData?.customer?.phone || '';
  const savedEmail = historyData?.customer?.email || googleUser?.email || '';
  const effectiveAvatar = historyData?.customer?.avatarUrl || googleUser?.photoURL || '';
  const hasCustomAvatar = Boolean(historyData?.customer?.hasCustomAvatar);

  // Edit Profile state (full-width stacked inputs, photo upload, locked email)
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [nameDraft, setNameDraft] = useState(savedName);
  const [phoneDraft, setPhoneDraft] = useState(savedPhone);
  const [avatarDraft, setAvatarDraft] = useState<string | undefined>(undefined);
  const [avatarProcessing, setAvatarProcessing] = useState(false);
  const [editError, setEditError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Complaints form state
  const [complaintCategory, setComplaintCategory] =
    useState<CustomerComplaintCategory>('Food Quality');
  const [complaintOrderId, setComplaintOrderId] = useState<string>('');
  const [complaintSubject, setComplaintSubject] = useState('');
  const [complaintDescription, setComplaintDescription] = useState('');
  const [complaintError, setComplaintError] = useState('');
  const [submittingComplaint, setSubmittingComplaint] = useState(false);

  // Hidden privacy disclosure + full-permission delete state
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [understandDataLoss, setUnderstandDataLoss] = useState(false);
  const [grantPermission, setGrantPermission] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    if (view === 'edit') {
      setNameDraft(savedName);
      setPhoneDraft(savedPhone);
      setAvatarDraft(undefined);
      setEditError('');
    }
    if (view === 'privacy') {
      setAdvancedOpen(false);
    }
    if (view === 'delete-confirm') {
      setUnderstandDataLoss(false);
      setGrantPermission(false);
      setDeleteConfirmText('');
      setDeleteError('');
    }
  }, [view, savedName, savedPhone, open]);

  useEffect(() => {
    if (!open) {
      setEditError('');
      setComplaintError('');
      setDeleteError('');
      setAdvancedOpen(false);
    }
  }, [open]);

  const previewAvatar =
    avatarDraft !== undefined ? avatarDraft || googleUser?.photoURL || '' : effectiveAvatar;

  async function handleAvatarFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setEditError('');
    setAvatarProcessing(true);
    try {
      const compressed = await compressProfileAvatarFile(file);
      setAvatarDraft(compressed);
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Could not process the selected photo.');
    } finally {
      setAvatarProcessing(false);
    }
  }

  async function handleEditProfileSubmit(e: React.FormEvent) {
    e.preventDefault();
    setEditError('');

    const nameCheck = normalizeCustomerNameInput(nameDraft);
    if (!nameCheck.valid) {
      setEditError(nameCheck.error || 'Please enter a valid name.');
      return;
    }

    const phoneCheck = normalizeCustomerPhoneInput(phoneDraft);
    if (!phoneCheck.valid) {
      setEditError(phoneCheck.error || 'Please enter a valid WhatsApp number.');
      return;
    }

    setSavingProfile(true);
    try {
      const ok = await onSaveProfile({
        fullName: nameCheck.name,
        phone: phoneCheck.phone,
        ...(avatarDraft !== undefined ? { avatarUrl: avatarDraft } : {}),
      });
      if (ok) {
        setAvatarDraft(undefined);
        onChangeView('account');
      }
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleComplaintSubmit(e: React.FormEvent) {
    e.preventDefault();
    setComplaintError('');
    const check = validateCustomerComplaintInput({
      category: complaintCategory,
      subject: complaintSubject,
      description: complaintDescription,
    });
    if (!check.valid || !check.category || !check.subject || !check.description) {
      setComplaintError(check.error || 'Please fill out all complaint details.');
      return;
    }

    setSubmittingComplaint(true);
    try {
      const parsedOrderId = complaintOrderId ? Number(complaintOrderId) : null;
      const ok = await onSubmitComplaint({
        category: check.category,
        subject: check.subject,
        description: check.description,
        orderId: parsedOrderId && Number.isFinite(parsedOrderId) ? parsedOrderId : null,
      });
      if (ok) {
        setComplaintSubject('');
        setComplaintDescription('');
        setComplaintOrderId('');
      }
    } finally {
      setSubmittingComplaint(false);
    }
  }

  const canDeleteNow = canConfirmAccountDeletion({
    understandDataLoss,
    grantPermission,
    confirmText: deleteConfirmText,
  });

  async function handleConfirmDeleteSubmit(e: React.FormEvent) {
    e.preventDefault();
    setDeleteError('');
    if (!canDeleteNow) {
      setDeleteError('Please check both permission boxes and type DELETE to proceed.');
      return;
    }
    setDeletingAccount(true);
    try {
      const ok = await onDeleteAccount({
        understandDataLoss,
        grantPermission,
        confirmText: deleteConfirmText.trim(),
      });
      if (!ok) {
        setDeleteError('Could not delete account right now. Please try again.');
      }
    } finally {
      setDeletingAccount(false);
    }
  }

  const modalTitle = !isGoogleSignedIn
    ? 'Your Account'
    : view === 'edit'
    ? 'Edit Profile'
    : view === 'orders'
    ? 'Order History'
    : view === 'complaints'
    ? 'Complaints'
    : view === 'privacy'
    ? 'Account Privacy'
    : view === 'delete-confirm'
    ? 'Delete Account'
    : 'Account Details';

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={modalTitle}
      subtitle={restaurantName}
      maxWidth={view === 'orders' || view === 'complaints' ? 'max-w-xl' : 'max-w-md'}
    >
      {!isGoogleSignedIn ? (
        <div data-testid="qr-account-google-gate" className="py-5 space-y-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-700/10 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
            <User className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h4 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              Sign in with Google
            </h4>
            <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto leading-relaxed">
              Select your Gmail account in one tap to view your account details and saved orders at{' '}
              {restaurantName}.
            </p>
          </div>
          {googleAuthError && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
              {googleAuthError}
            </div>
          )}
          <button
            type="button"
            disabled={googleSigningIn}
            onClick={onGoogleSignIn}
            className="w-full min-h-[48px] px-4 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-900 dark:text-stone-100 text-sm font-semibold flex items-center justify-center gap-3 shadow-xs transition-all disabled:opacity-60"
          >
            <GoogleMark className="w-5 h-5 shrink-0" />
            <span>
              {googleSigningIn ? 'Opening Google Accounts...' : 'Continue with Google'}
            </span>
          </button>
        </div>
      ) : view === 'account' ? (
        /* Clean Account Details View: Profile Header + Details + Shortcuts (Order History, Complaints, Cart, Switch) + Log Out */
        <div data-testid="qr-account-details-panel" className="space-y-5">
          {/* Profile Identity Header */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              {effectiveAvatar ? (
                <img
                  src={effectiveAvatar}
                  alt={savedName}
                  referrerPolicy="no-referrer"
                  className="w-13 h-13 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                />
              ) : (
                <div className="w-13 h-13 rounded-full bg-amber-700 text-white font-display font-bold text-base flex items-center justify-center shrink-0">
                  {(savedName || savedEmail || 'G').charAt(0).toUpperCase()}
                </div>
              )}

              <div className="min-w-0">
                <div className="font-display text-base font-bold text-stone-900 dark:text-stone-100 truncate">
                  {savedName || 'Guest'}
                </div>
                <div className="text-xs text-amber-800 dark:text-amber-300 inline-flex items-center gap-1 mt-0.5 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{restaurantName ? `${restaurantName} Member` : 'Customer Account'}</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onChangeView('edit')}
              data-testid="qr-edit-profile-btn"
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 shrink-0 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              <span>Edit</span>
            </button>
          </div>

          {/* Account Details Card (Name, Mobile Number, Locked Email Address) */}
          <div className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 divide-y divide-stone-200/80 dark:divide-stone-800">
            <div className="px-4 py-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 flex items-center justify-center text-stone-500 shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                  Name
                </div>
                <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {savedName || 'Guest'}
                </div>
              </div>
            </div>

            <div className="px-4 py-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 flex items-center justify-center text-stone-500 shrink-0">
                <Phone className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                  WhatsApp Number
                </div>
                <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate font-mono-num">
                  {savedPhone || (
                    <span className="font-sans font-normal text-stone-400 dark:text-stone-500">
                      Not added
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="px-4 py-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 flex items-center justify-center text-stone-500 shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                  <span>Email Address</span>
                  <Lock className="w-3 h-3 text-stone-400" aria-hidden="true" />
                </div>
                <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {savedEmail}
                </div>
              </div>
            </div>
          </div>

          {/* Quick Shortcuts (Browse Menu, Complaints, View Cart, Order History) */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
              Quick Shortcuts
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBrowseMenu();
                }}
                data-testid="qr-shortcut-menu"
                className="flex items-center justify-between gap-2 p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171D24] hover:border-amber-700/60 hover:bg-amber-50/40 dark:hover:bg-stone-800/80 text-left transition-colors"
              >
                <div className="min-w-0">
                  <UtensilsCrossed className="w-4 h-4 text-amber-700 dark:text-amber-400 mb-1.5" />
                  <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                    Browse Menu
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400">
                    All dishes
                  </div>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onChangeView('complaints')}
                data-testid="qr-shortcut-complaints"
                className="flex items-center justify-between gap-2 p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171D24] hover:border-amber-700/60 hover:bg-amber-50/40 dark:hover:bg-stone-800/80 text-left transition-colors"
              >
                <div className="min-w-0">
                  <MessageSquareWarning className="w-4 h-4 text-amber-700 dark:text-amber-400 mb-1.5" />
                  <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                    Complaints
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400">
                    {complaints.length > 0
                      ? `${complaints.length} submitted`
                      : 'Report issue'}
                  </div>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCart();
                }}
                data-testid="qr-shortcut-cart"
                className="flex items-center justify-between gap-2 p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171D24] hover:border-amber-700/60 hover:bg-amber-50/40 dark:hover:bg-stone-800/80 text-left transition-colors"
              >
                <div className="min-w-0">
                  <ShoppingBag className="w-4 h-4 text-amber-700 dark:text-amber-400 mb-1.5" />
                  <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                    View Cart
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 font-mono-num">
                    {cartCount > 0 ? `${cartCount} in cart` : 'Empty'}
                  </div>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onChangeView('orders')}
                data-testid="qr-shortcut-orders"
                className="flex items-center justify-between gap-2 p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#171D24] hover:border-amber-700/60 hover:bg-amber-50/40 dark:hover:bg-stone-800/80 text-left transition-colors"
              >
                <div className="min-w-0">
                  <Receipt className="w-4 h-4 text-amber-700 dark:text-amber-400 mb-1.5" />
                  <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                    Order History
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400 font-mono-num">
                    {orders.length} {orders.length === 1 ? 'order' : 'orders'}
                  </div>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              </button>
            </div>
          </div>

          {/* Prominent Log Out Button */}
          <button
            type="button"
            onClick={onSignOut}
            data-testid="qr-logout-btn"
            className="w-full min-h-[44px] px-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/60 dark:bg-red-950/20 hover:bg-red-100/70 dark:hover:bg-red-950/40 text-red-700 dark:text-red-400 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Log Out</span>
          </button>
        </div>
      ) : view === 'edit' ? (
        /* Spacious Edit Profile Sub-View: Update Photo, Name, Mobile Number (Email Locked) */
        <div data-testid="qr-edit-profile-panel" className="space-y-5">
          <button
            type="button"
            onClick={() => onChangeView('account')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Account</span>
          </button>

          <form onSubmit={handleEditProfileSubmit} className="space-y-4">
            {/* Profile Photo Uploader */}
            <div className="flex flex-col items-center gap-3 py-2">
              <div className="relative">
                {previewAvatar ? (
                  <img
                    src={previewAvatar}
                    alt={nameDraft || 'Profile'}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-full object-cover border-2 border-stone-200 dark:border-stone-700 shadow-xs"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-amber-700 text-white font-display font-bold text-2xl flex items-center justify-center">
                    {(nameDraft || savedEmail || 'G').charAt(0).toUpperCase()}
                  </div>
                )}
                <button
                  type="button"
                  disabled={avatarProcessing}
                  onClick={() => avatarInputRef.current?.click()}
                  aria-label="Upload new profile photo"
                  className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-amber-700 hover:bg-amber-800 text-white border-2 border-white dark:border-[#171D24] flex items-center justify-center shadow-xs transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>

              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarFileSelected}
                className="hidden"
              />

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={avatarProcessing}
                  onClick={() => avatarInputRef.current?.click()}
                  className="px-3.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 transition-colors"
                >
                  {avatarProcessing ? 'Processing photo...' : 'Change Photo'}
                </button>
                {(hasCustomAvatar || (avatarDraft && avatarDraft.length > 0)) && (
                  <button
                    type="button"
                    onClick={() => setAvatarDraft('')}
                    className="text-xs font-medium text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                  >
                    Use Google Photo
                  </button>
                )}
              </div>
            </div>

            {/* Spacious Full-Width Stacked Inputs */}
            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="qr-edit-name"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="qr-edit-name"
                  type="text"
                  required
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full h-11 px-3.5 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="qr-edit-phone"
                  className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
                >
                  WhatsApp Number
                </label>
                <input
                  id="qr-edit-phone"
                  type="tel"
                  value={phoneDraft}
                  onChange={(e) => setPhoneDraft(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full h-11 px-3.5 text-sm font-mono-num rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 transition-colors"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                    Email Address
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-stone-400 dark:text-stone-500">
                    <Lock className="w-3 h-3" />
                    <span>Cannot be changed</span>
                  </span>
                </div>
                <div className="w-full h-11 px-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-100/80 dark:bg-stone-900/50 text-sm text-stone-500 dark:text-stone-400 flex items-center truncate select-none">
                  <span className="truncate">{savedEmail}</span>
                </div>
              </div>
            </div>

            {editError && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
              >
                {editError}
              </div>
            )}

            <div className="pt-1">
              <button
                type="submit"
                disabled={savingProfile || avatarProcessing}
                data-testid="qr-save-profile-btn"
                className="w-full min-h-[46px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {savingProfile ? 'Saving Changes...' : 'Save Changes'}
              </button>
            </div>
          </form>

          {/* Quietly hidden privacy entry — intentionally tucked away at the bottom of Edit Profile */}
          <div className="pt-4 border-t border-stone-100 dark:border-stone-800/80 flex justify-center">
            <button
              type="button"
              onClick={() => onChangeView('privacy')}
              data-testid="qr-privacy-link"
              className="text-[11px] text-stone-400 dark:text-stone-500 hover:text-stone-600 dark:hover:text-stone-300 transition-colors"
            >
              Account &amp; data privacy
            </button>
          </div>
        </div>
      ) : view === 'privacy' ? (
        /* Second Hidden Layer: Account Privacy -> Collapsed Advanced Disclosure -> Delete Account */
        <div data-testid="qr-privacy-panel" className="space-y-4">
          <button
            type="button"
            onClick={() => onChangeView('edit')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Edit Profile</span>
          </button>

          <div className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-4 space-y-2 text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
            <div className="font-semibold text-stone-900 dark:text-stone-100">
              How your guest profile is stored
            </div>
            <p>
              Your verified Google email ({savedEmail}), custom profile details, and table order
              history are saved solely for {restaurantName} so returning visits stay fast and
              personalized.
            </p>
          </div>

          {/* Collapsed Advanced Section — Delete Account stays hidden until deliberately expanded */}
          <div className="rounded-xl border border-stone-200/80 dark:border-stone-800 overflow-hidden">
            <button
              type="button"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((prev) => !prev)}
              data-testid="qr-privacy-advanced-toggle"
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-medium text-stone-500 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-900/60 transition-colors"
            >
              <span>Advanced account options</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {advancedOpen && (
              <div className="px-4 pb-4 pt-2 border-t border-stone-100 dark:border-stone-800 space-y-3">
                <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                  If you no longer wish to keep your saved dining profile at {restaurantName}, you
                  can request permanent account removal below.
                </p>
                <button
                  type="button"
                  onClick={() => onChangeView('delete-confirm')}
                  data-testid="qr-open-delete-confirm-btn"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Account</span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : view === 'delete-confirm' ? (
        /* Explicit Full-Permission Account Deletion Gate */
        <form
          onSubmit={handleConfirmDeleteSubmit}
          data-testid="qr-delete-confirm-panel"
          className="space-y-4"
        >
          <button
            type="button"
            onClick={() => onChangeView('privacy')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Cancel &amp; Go Back</span>
          </button>

          <div className="rounded-xl bg-red-50/80 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-red-800 dark:text-red-300">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Full Permission Required</span>
            </div>
            <p className="text-xs text-red-700/90 dark:text-red-300/90 leading-relaxed">
              Deleting your account at <span className="font-semibold">{restaurantName}</span> is
              permanent and cannot be undone. Your saved name, WhatsApp number, uploaded profile
              photo, submitted complaints, and linked customer profile will be erased, and you will
              be signed out immediately.
            </p>
          </div>

          <div className="space-y-2.5">
            <label className="flex items-start gap-3 p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/60 cursor-pointer">
              <input
                type="checkbox"
                checked={understandDataLoss}
                onChange={(e) => setUnderstandDataLoss(e.target.checked)}
                data-testid="qr-delete-check-understand"
                className="mt-0.5 accent-red-600 w-4 h-4 shrink-0"
              />
              <span className="text-xs text-stone-700 dark:text-stone-200 leading-relaxed">
                I understand that my saved profile details, photo, and complaints at {restaurantName}{' '}
                will be permanently deleted.
              </span>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/60 cursor-pointer">
              <input
                type="checkbox"
                checked={grantPermission}
                onChange={(e) => setGrantPermission(e.target.checked)}
                data-testid="qr-delete-check-permission"
                className="mt-0.5 accent-red-600 w-4 h-4 shrink-0"
              />
              <span className="text-xs text-stone-700 dark:text-stone-200 leading-relaxed">
                I give full permission to permanently delete my account and log me out right now.
              </span>
            </label>
          </div>

          <div>
            <label
              htmlFor="qr-delete-type-confirm"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5"
            >
              Type <span className="font-mono-num text-red-700 dark:text-red-400">DELETE</span> to
              confirm
            </label>
            <input
              id="qr-delete-type-confirm"
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              autoComplete="off"
              className="w-full h-11 px-3.5 text-sm font-mono-num rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
            />
          </div>

          {deleteError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {deleteError}
            </div>
          )}

          <button
            type="submit"
            disabled={!canDeleteNow || deletingAccount}
            data-testid="qr-confirm-delete-btn"
            className="w-full min-h-[46px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" />
            <span>{deletingAccount ? 'Deleting Account...' : 'Permanently Delete Account'}</span>
          </button>
        </form>
      ) : view === 'complaints' ? (
        /* Dedicated Complaints Sub-View: File New Complaint + Track Submitted Complaints */
        <div data-testid="qr-complaints-panel" className="space-y-5">
          <button
            type="button"
            onClick={() => onChangeView('account')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Account</span>
          </button>

          <form
            onSubmit={handleComplaintSubmit}
            className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-4 space-y-3.5"
          >
            <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
              Submit a Complaint
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="qr-complaint-cat"
                  className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1"
                >
                  Issue Category
                </label>
                <CustomSelect
                  id="qr-complaint-cat"
                  ariaLabel="Issue Category"
                  size="sm"
                  value={complaintCategory}
                  onChange={(val) => setComplaintCategory(val as CustomerComplaintCategory)}
                  triggerClassName="h-10 rounded-xl border-stone-300 dark:border-stone-700 font-medium"
                  options={CUSTOMER_COMPLAINT_CATEGORIES.map((cat) => ({
                    value: cat,
                    label: cat,
                  }))}
                />
              </div>

              <div>
                <label
                  htmlFor="qr-complaint-order"
                  className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1"
                >
                  Related Order (Optional)
                </label>
                <CustomSelect
                  id="qr-complaint-order"
                  ariaLabel="Related Order"
                  size="sm"
                  value={complaintOrderId}
                  onChange={(val) => setComplaintOrderId(val)}
                  triggerClassName="h-10 rounded-xl border-stone-300 dark:border-stone-700 font-medium"
                  options={[
                    { value: '', label: 'General dining experience' },
                    ...orders.map((ord) => ({
                      value: String(ord.id),
                      label: `${ord.orderNumber} · ${formatInr(ord.totalInr)}`,
                    })),
                  ]}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="qr-complaint-subject"
                className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1"
              >
                Subject
              </label>
              <input
                id="qr-complaint-subject"
                type="text"
                required
                value={complaintSubject}
                onChange={(e) => setComplaintSubject(e.target.value)}
                placeholder="e.g. Dish arrived cold or wrong item served"
                className="w-full h-10 px-3.5 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
              />
            </div>

            <div>
              <label
                htmlFor="qr-complaint-desc"
                className="block text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1"
              >
                Describe what happened
              </label>
              <textarea
                id="qr-complaint-desc"
                rows={3}
                required
                value={complaintDescription}
                onChange={(e) => setComplaintDescription(e.target.value)}
                placeholder="Share details so the restaurant manager can resolve it quickly..."
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700 resize-none"
              />
            </div>

            {complaintError && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
              >
                {complaintError}
              </div>
            )}

            <button
              type="submit"
              disabled={submittingComplaint}
              data-testid="qr-submit-complaint-btn"
              className="w-full min-h-[44px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submittingComplaint ? 'Submitting...' : 'Submit Complaint'}</span>
            </button>
          </form>

          {/* Submitted Complaints List */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
              Your Complaints ({complaints.length})
            </div>

            {complaints.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-200 dark:border-stone-800 py-6 px-4 text-center text-xs text-stone-500 dark:text-stone-400">
                No complaints submitted yet. If anything goes wrong with your order or table
                service, report it above and our manager will be notified right away.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[34vh] overflow-y-auto pr-1">
                {complaints.map((c) => (
                  <article
                    key={c.id}
                    className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#171D24] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                          {c.subject}
                        </div>
                        <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                          {c.category} · {formatOrderTimestamp(c.createdAt)}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold capitalize shrink-0 ${
                          c.status === 'resolved'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {c.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                      {c.description}
                    </p>
                    {c.resolutionNote && (
                      <div className="pt-2 border-t border-stone-100 dark:border-stone-800 text-xs text-emerald-700 dark:text-emerald-400">
                        Manager response: {c.resolutionNote}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Dedicated Order History Sub-View (opened via "Order History" shortcut) */
        <div data-testid="qr-order-history-panel" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onChangeView('account')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Account</span>
            </button>

            {historyData?.customer && (
              <span className="text-xs text-stone-500 dark:text-stone-400 font-mono-num">
                {historyData.customer.totalOrders} orders ·{' '}
                {formatInr(historyData.customer.totalSpentInr)}
              </span>
            )}
          </div>

          {historyLoading ? (
            <SkeletonBlock rows={3} />
          ) : orders.length === 0 ? (
            <div className="py-10 text-center">
              <Receipt className="w-7 h-7 text-stone-300 dark:text-stone-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-stone-700 dark:text-stone-300">
                No past orders yet
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-xs mx-auto">
                Your table orders at {restaurantName} will be saved here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
              {orders.map((ord) => (
                <article
                  key={ord.id}
                  data-testid={`qr-history-order-${ord.id}`}
                  className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#171D24] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono-num text-xs font-bold text-stone-900 dark:text-stone-100">
                          {ord.orderNumber}
                        </span>
                        <span className="text-xs text-stone-400" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs font-semibold capitalize text-amber-700 dark:text-amber-400">
                          {ord.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 flex items-center gap-1.5">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span>{formatOrderTimestamp(ord.createdAt)}</span>
                        {ord.tableNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Table {ord.tableNumber}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="font-mono-num text-sm font-bold text-stone-900 dark:text-stone-100 shrink-0">
                      {formatInr(ord.totalInr)}
                    </div>
                  </div>

                  {ord.items && ord.items.length > 0 && (
                    <ul className="space-y-1.5 pt-2 border-t border-stone-100 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-300">
                      {ord.items.map((it) => (
                        <li key={it.id} className="flex items-baseline justify-between gap-2">
                          <span className="truncate">
                            <span className="font-mono-num font-semibold text-stone-800 dark:text-stone-200">
                              {it.quantity}×
                            </span>{' '}
                            {it.itemName}
                            {it.variantName ? ` (${it.variantName})` : ''}
                          </span>
                          <span className="font-mono-num text-stone-500 dark:text-stone-400 shrink-0">
                            {formatInr(it.lineTotalInr)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => onReorder(ord)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 dark:bg-amber-700 hover:bg-stone-800 dark:hover:bg-amber-600 text-white text-xs font-semibold transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reorder Dishes</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </ModalDialog>
  );
}

export function QrWalletModal({
  open,
  onClose,
  restaurantName,
  isGoogleSignedIn,
  historyLoading,
  historyData,
  cartCount,
  cartTotalInr,
  googleSigningIn,
  onGoogleSignIn,
  onOpenCart,
  onOpenOrderHistory,
}: {
  open: boolean;
  onClose: () => void;
  restaurantName: string;
  isGoogleSignedIn: boolean;
  historyLoading: boolean;
  historyData?: QrCustomerHistoryResponse;
  cartCount: number;
  cartTotalInr: number;
  googleSigningIn: boolean;
  onGoogleSignIn: () => void;
  onOpenCart: () => void;
  onOpenOrderHistory: () => void;
}) {
  const walletBalanceInr = isGoogleSignedIn
    ? Number(historyData?.customer?.walletBalanceInr || 0)
    : 0;
  const transactions = historyData?.walletTransactions || [];
  const totalOrders = historyData?.customer?.totalOrders ?? (historyData?.orders?.length || 0);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Account Wallet"
      subtitle={restaurantName}
      maxWidth="max-w-lg"
    >
      <div data-testid="qr-wallet-modal" className="space-y-4">
        {/* Prominent Account Wallet Balance Card */}
        <div className="rounded-2xl border border-amber-200/80 dark:border-amber-900/60 bg-gradient-to-br from-amber-50 via-white to-stone-50 dark:from-[#1B1813] dark:via-[#171D24] dark:to-[#171D24] p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400">
                Available Balance
              </div>
              <div
                data-testid="qr-wallet-balance-amount"
                className="font-mono-num text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-100 mt-1 tracking-tight"
              >
                {formatInr(walletBalanceInr)}
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1.5">
                {isGoogleSignedIn
                  ? `Linked to ${historyData?.customer?.email || 'your verified account'}`
                  : 'Sign in with Google to view your personal account balance'}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-amber-700 text-white flex items-center justify-center shrink-0 shadow-xs">
              <IndianRupee className="w-5 h-5" />
            </div>
          </div>
        </div>

        {!isGoogleSignedIn ? (
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-5 text-center space-y-3">
            <div className="space-y-1">
              <div className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Check your wallet balance &amp; transactions
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Sign in with Google to view your available ₹ balance, cashback rewards, and refund
                credits at {restaurantName}.
              </p>
            </div>
            <button
              type="button"
              disabled={googleSigningIn}
              onClick={onGoogleSignIn}
              className="w-full min-h-[44px] px-4 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-900 dark:text-stone-100 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <GoogleMark className="w-4 h-4" />
              <span>{googleSigningIn ? 'Signing in...' : 'Continue with Google'}</span>
            </button>
          </div>
        ) : historyLoading ? (
          <SkeletonBlock rows={3} />
        ) : (
          <>
            {/* Wallet Transaction Ledger */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Recent Transactions
                </span>
                <span className="text-[11px] font-mono-num text-stone-400 dark:text-stone-500">
                  {transactions.length} {transactions.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>

              {transactions.length === 0 ? (
                <div className="rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 px-4 py-6 text-center space-y-1.5">
                  <Wallet className="w-6 h-6 text-stone-400 mx-auto" />
                  <div className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                    No wallet transactions yet
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 max-w-xs mx-auto leading-relaxed">
                    Any wallet top-ups, cashback rewards, or order refunds added by{' '}
                    {restaurantName} will appear here automatically.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-stone-100 dark:divide-stone-800 rounded-2xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-[#171D24] max-h-64 overflow-y-auto">
                  {transactions.map((tx) => {
                    const isDebit = tx.type === 'debit';
                    const typeLabel =
                      tx.type === 'cashback'
                        ? 'Cashback'
                        : tx.type === 'refund'
                          ? 'Refund'
                          : isDebit
                            ? 'Debit'
                            : 'Credit';

                    return (
                      <li
                        key={tx.id}
                        className="px-3.5 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                              isDebit
                                ? 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                                : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {isDebit ? (
                              <ArrowUpRight className="w-4 h-4" />
                            ) : (
                              <ArrowDownLeft className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                              {tx.description}
                            </div>
                            <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                              {typeLabel} ·{' '}
                              {new Date(tx.createdAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div
                            className={`font-mono-num text-xs font-bold ${
                              isDebit
                                ? 'text-stone-800 dark:text-stone-200'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {isDebit ? '−' : '+'}
                            {formatInr(tx.amountInr)}
                          </div>
                          <div className="font-mono-num text-[10px] text-stone-400 dark:text-stone-500 mt-0.5">
                            Bal {formatInr(tx.balanceAfterInr)}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Quick Navigation Actions */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrderHistory();
                }}
                className="min-h-[42px] px-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#171D24] hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Receipt className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <span>Orders ({totalOrders})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCart();
                }}
                className="min-h-[42px] px-3.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>
                  {cartCount > 0 ? `Cart · ${formatInr(cartTotalInr)}` : 'View Cart'}
                </span>
              </button>
            </div>
          </>
        )}
      </div>
    </ModalDialog>
  );
}



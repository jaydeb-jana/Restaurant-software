import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Banknote, QrCode, Check, Pencil, ShieldCheck, Smartphone, RotateCcw } from 'lucide-react';
import { ModalDialog } from '../ui/Primitives';
import { formatInr, roundInr } from '../../lib/restaurant-engine';
import { computePaymentSettlement } from '../../lib/orders-helpers';
import { buildUpiPaymentUri, isValidUpiId, normalizeUpiId } from '../../lib/upi-qr';
import type { OrderRecord, Tenant } from '../../types/restaurant';

interface CollectPaymentModalProps {
  order: OrderRecord | null;
  tenant?: Tenant;
  submitting: boolean;
  savingUpiId: boolean;
  canApplyDiscount?: boolean;
  onClose: () => void;
  onSaveUpiId: (upiId: string) => Promise<void> | void;
  onConfirmPayment: (payload: {
    orderId: number;
    method: 'cash' | 'upi';
    amountInr: number;
    referenceNo?: string;
    completeOrder: boolean;
    settleWithDiscount?: boolean;
  }) => void;
}

function formatTableLabel(tableNumber: string): string {
  const cleaned = tableNumber.trim();
  return /^table\b/i.test(cleaned) ? cleaned : `Table ${cleaned}`;
}

export function CollectPaymentModal({
  order,
  tenant,
  submitting,
  savingUpiId,
  canApplyDiscount = true,
  onClose,
  onSaveUpiId,
  onConfirmPayment,
}: CollectPaymentModalProps) {
  const savedUpiId = normalizeUpiId(tenant?.socialLinksJson?.upiId);

  // Cash is selected first by default
  const [method, setMethod] = useState<'cash' | 'upi'>('cash');
  const [amountDraft, setAmountDraft] = useState('');
  const [settleWithDiscount, setSettleWithDiscount] = useState(canApplyDiscount);
  const [utrRef, setUtrRef] = useState('');
  const [editingUpi, setEditingUpi] = useState(false);
  const [upiDraft, setUpiDraft] = useState(savedUpiId);
  const [upiError, setUpiError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const effectiveSettleWithDiscount = canApplyDiscount && settleWithDiscount;

  const balanceDueInr = useMemo(() => {
    if (!order) return 0;
    return roundInr(Math.max(0, order.balanceDueInr > 0 ? order.balanceDueInr : order.totalInr));
  }, [order]);

  useEffect(() => {
    if (!order) return;
    const due = roundInr(Math.max(0, order.balanceDueInr > 0 ? order.balanceDueInr : order.totalInr));
    setMethod('cash');
    setAmountDraft(String(due));
    setSettleWithDiscount(canApplyDiscount);
    setUtrRef('');
    setUpiDraft(savedUpiId);
    setEditingUpi(!isValidUpiId(savedUpiId));
    setUpiError('');
  }, [order, savedUpiId, canApplyDiscount]);

  const parsedEnteredAmount = amountDraft.trim() === '' ? Number.NaN : Number(amountDraft);
  const settlement = useMemo(
    () =>
      computePaymentSettlement({
        balanceDueInr,
        enteredAmountInr: parsedEnteredAmount,
        settleWithDiscount: effectiveSettleWithDiscount,
      }),
    [balanceDueInr, parsedEnteredAmount, effectiveSettleWithDiscount]
  );

  const hasReducedAmount =
    settlement.valid && balanceDueInr > 0 && settlement.payableInr < balanceDueInr - 0.01;
  const activeCollectAmount = settlement.valid ? settlement.payableInr : balanceDueInr;

  const activeUpiId = isValidUpiId(savedUpiId) ? savedUpiId : '';

  const upiUri = useMemo(() => {
    if (!order || method !== 'upi' || !activeUpiId || !settlement.valid) return null;
    return buildUpiPaymentUri({
      upiId: activeUpiId,
      merchantName: tenant?.name || 'Restaurant',
      amountInr: settlement.payableInr,
      orderNumber: order.orderNumber,
    });
  }, [order, method, activeUpiId, tenant?.name, settlement.valid, settlement.payableInr]);

  useEffect(() => {
    let active = true;
    if (!upiUri) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(upiUri, {
      width: 340,
      margin: 2,
      color: { dark: '#1C1917', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [upiUri]);

  if (!order) return null;

  async function handleSaveUpi(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = normalizeUpiId(upiDraft);
    if (!isValidUpiId(cleaned)) {
      setUpiError('Enter a valid UPI ID (e.g. restaurant@okaxis or 9876543210@ybl).');
      return;
    }
    setUpiError('');
    await onSaveUpiId(cleaned);
    setEditingUpi(false);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!order || !settlement.valid || settlement.payableInr <= 0) return;
    onConfirmPayment({
      orderId: order.id,
      method,
      amountInr: settlement.payableInr,
      referenceNo: method === 'upi' ? utrRef.trim() || undefined : undefined,
      completeOrder: false,
      settleWithDiscount: hasReducedAmount ? effectiveSettleWithDiscount : false,
    });
  }

  return (
    <ModalDialog
      open={Boolean(order)}
      onClose={onClose}
      title={`Collect Payment · #${order.orderNumber}`}
      subtitle={`${order.customerName || 'Walk-in Guest'}${
        order.tableNumber ? ` · ${formatTableLabel(order.tableNumber)}` : ''
      }`}
      maxWidth="max-w-md"
    >
      <div className="space-y-3.5">
        {/* Payment Method Switcher: Cash FIRST (Default), UPI QR SECOND */}
        <div>
          <span className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1.5">
            Payment Method
          </span>
          <div
            className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800"
            role="radiogroup"
            aria-label="Select payment method"
          >
            <button
              type="button"
              role="radio"
              aria-checked={method === 'cash'}
              data-testid="pay-method-cash"
              onClick={() => setMethod('cash')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${
                method === 'cash'
                  ? 'bg-emerald-600 text-white shadow-sm ring-1 ring-emerald-700/30'
                  : 'text-stone-600 dark:text-stone-400 hover:bg-white/70 dark:hover:bg-stone-800/60 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Banknote className="w-4 h-4" />
              <span>Cash</span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={method === 'upi'}
              data-testid="pay-method-upi"
              onClick={() => setMethod('upi')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all ${
                method === 'upi'
                  ? 'bg-amber-700 text-white shadow-sm ring-1 ring-amber-800/30'
                  : 'text-stone-600 dark:text-stone-400 hover:bg-white/70 dark:hover:bg-stone-800/60 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>UPI QR</span>
            </button>
          </div>
        </div>

        {/* Editable Collectable Amount Card */}
        <div
          data-testid="collect-amount-box"
          className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="collect-payment-amount-input"
              className="text-xs font-semibold text-stone-700 dark:text-stone-300"
            >
              Amount to Collect (₹)
            </label>
            <div className="flex items-center gap-2 text-[11px] text-stone-500 dark:text-stone-400">
              <span>
                Bill Due:{' '}
                <strong className="font-mono-num text-stone-800 dark:text-stone-200">
                  {formatInr(balanceDueInr)}
                </strong>
              </span>
              {hasReducedAmount && (
                <button
                  type="button"
                  onClick={() => setAmountDraft(String(balanceDueInr))}
                  className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400 hover:underline font-semibold"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Full</span>
                </button>
              )}
            </div>
          </div>

          <div className="relative flex items-center">
            <span className="absolute left-3 text-base font-bold font-mono-num text-stone-500 dark:text-stone-400 pointer-events-none">
              ₹
            </span>
            <input
              id="collect-payment-amount-input"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              max={balanceDueInr}
              value={amountDraft}
              onChange={(e) => setAmountDraft(e.target.value)}
              data-testid="payment-amount-input"
              className={`w-full pl-8 pr-3 py-2.5 rounded-lg border bg-white dark:bg-[#181F26] text-lg font-extrabold font-mono-num tracking-tight focus:outline-none ${
                !settlement.valid
                  ? 'border-red-400 dark:border-red-700 text-red-700 dark:text-red-400 focus:border-red-500'
                  : method === 'cash'
                  ? 'border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 focus:border-emerald-600'
                  : 'border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-300 focus:border-amber-600'
              }`}
            />
          </div>

          {!settlement.valid && settlement.error && (
            <p
              data-testid="payment-amount-error"
              className="text-[11.5px] font-medium text-red-600 dark:text-red-400"
            >
              {settlement.error}
            </p>
          )}

          {hasReducedAmount && (
            <div
              data-testid="reduced-payment-settlement-box"
              className="rounded-lg border border-amber-200/90 dark:border-amber-900/60 bg-amber-50/85 dark:bg-amber-950/35 px-3 py-2 space-y-1.5"
            >
              {canApplyDiscount ? (
                <>
                  <label className="flex items-start gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={settleWithDiscount}
                      onChange={(e) => setSettleWithDiscount(e.target.checked)}
                      data-testid="settle-discount-checkbox"
                      className="mt-0.5 rounded border-amber-400 text-amber-700 focus:ring-amber-600"
                    />
                    <span className="text-[11.5px] font-semibold text-amber-950 dark:text-amber-200 leading-snug">
                      Settle full bill with{' '}
                      <span className="font-mono-num">
                        {formatInr(roundInr(balanceDueInr - settlement.payableInr))}
                      </span>{' '}
                      discount (Mark Paid)
                    </span>
                  </label>
                  <div className="pl-5 text-[11px] text-amber-900/80 dark:text-amber-300/80">
                    {settleWithDiscount ? (
                      <>
                        Collects <strong>{formatInr(settlement.payableInr)}</strong>, records{' '}
                        <strong>{formatInr(settlement.discountAdjustmentInr)}</strong> counter discount
                        &amp; closes bill as <strong>Paid</strong>.
                      </>
                    ) : (
                      <>
                        Records partial payment of <strong>{formatInr(settlement.payableInr)}</strong> ·{' '}
                        <strong>{formatInr(settlement.remainingBalanceInr)}</strong> stays unpaid.
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div className="text-[11px] text-amber-900/90 dark:text-amber-300/90 leading-snug">
                  Records partial payment of <strong>{formatInr(settlement.payableInr)}</strong> ·{' '}
                  <strong>{formatInr(settlement.remainingBalanceInr)}</strong> stays unpaid.
                  <span className="block text-[10.5px] text-amber-800/75 dark:text-amber-300/70 mt-0.5">
                    Discounted bill settlement requires the Discounts, voids &amp; refunds permission.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Beautiful Tactile Cash Panel (Default View) */}
        {method === 'cash' && (
          <div
            data-testid="cash-payment-card"
            className="rounded-2xl border-2 border-emerald-200/90 dark:border-emerald-900/70 bg-emerald-50/55 dark:bg-emerald-950/20 p-4 space-y-3 shadow-[0_2px_10px_rgba(5,150,105,0.06)]"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
                  <Banknote className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-stone-900 dark:text-stone-100 leading-tight">
                    Cash Collection
                  </div>
                  <div className="text-[11.5px] text-emerald-900/75 dark:text-emerald-300/80 mt-0.5">
                    {order.paidInr > 0
                      ? `Paid ${formatInr(order.paidInr)} of ${formatInr(order.totalInr)}`
                      : hasReducedAmount && effectiveSettleWithDiscount
                      ? `Discounted settlement · Bill ${formatInr(balanceDueInr)}`
                      : 'Collect cash at table or counter'}
                  </div>
                </div>
              </div>
              <div
                data-testid="cash-collect-summary-amount"
                className="text-xl font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400 tracking-tight shrink-0"
              >
                {formatInr(activeCollectAmount)}
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-900/80 dark:text-emerald-300/80 px-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Instant cash receipt — no reference number required</span>
            </div>
          </div>
        )}

        {/* Highlighted Large Dynamic UPI QR Showcase (Only when UPI QR is selected) */}
        {method === 'upi' && (
          <div
            data-testid="upi-qr-section"
            className="rounded-2xl border-2 border-amber-300/90 dark:border-amber-800/80 bg-amber-50/55 dark:bg-amber-950/20 p-3.5 sm:p-4 space-y-3 shadow-[0_3px_14px_rgba(180,83,9,0.08)]"
          >
            {editingUpi || !activeUpiId ? (
              <form onSubmit={handleSaveUpi} className="space-y-2.5">
                <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                  Set Restaurant UPI ID for Dynamic QR
                </div>
                <p className="text-[11px] text-stone-600 dark:text-stone-400">
                  Save your restaurant UPI ID once. Every order will generate a large highlighted QR
                  code synced to the payable amount.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={upiDraft}
                    onChange={(e) => {
                      setUpiDraft(e.target.value);
                      setUpiError('');
                    }}
                    placeholder="e.g. dadaboudi@okaxis"
                    data-testid="restaurant-upi-id-input"
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-600"
                  />
                  <button
                    type="submit"
                    disabled={savingUpiId}
                    data-testid="save-upi-id-btn"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shrink-0 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savingUpiId ? 'Saving...' : 'Save'}</span>
                  </button>
                </div>
                {upiError && (
                  <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                    {upiError}
                  </p>
                )}
              </form>
            ) : (
              <div className="flex flex-col items-center text-center space-y-2.5">
                {/* Dynamic Payable Strip */}
                <div
                  data-testid="upi-payable-amount"
                  className="w-full rounded-xl bg-white dark:bg-[#181F26] border border-amber-200/90 dark:border-amber-900/60 px-3.5 py-2 flex items-center justify-between gap-2 shadow-2xs"
                >
                  <span className="text-[11px] font-semibold text-amber-900 dark:text-amber-300">
                    Scan &amp; Pay Amount
                  </span>
                  <span className="text-lg font-extrabold font-mono-num text-amber-800 dark:text-amber-400">
                    {formatInr(activeCollectAmount)}
                  </span>
                </div>

                {/* Large Highlighted QR Standee Frame */}
                <div className="relative p-3 rounded-2xl bg-white border-2 border-amber-400/90 shadow-[0_6px_22px_rgba(180,83,9,0.14)]">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-1 -left-1 w-4 h-4 border-t-[3px] border-l-[3px] border-amber-600 rounded-tl-lg"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-1 -right-1 w-4 h-4 border-t-[3px] border-r-[3px] border-amber-600 rounded-tr-lg"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-1 -left-1 w-4 h-4 border-b-[3px] border-l-[3px] border-amber-600 rounded-bl-lg"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-1 -right-1 w-4 h-4 border-b-[3px] border-r-[3px] border-amber-600 rounded-br-lg"
                  />

                  {qrDataUrl && settlement.valid ? (
                    <img
                      src={qrDataUrl}
                      alt={`UPI QR Code for ${formatInr(settlement.payableInr)}`}
                      data-testid="upi-qr-image"
                      className="w-52 h-52 sm:w-56 sm:h-56 object-contain"
                    />
                  ) : (
                    <div className="w-52 h-52 sm:w-56 sm:h-56 rounded-xl bg-stone-100 flex items-center justify-center text-xs text-stone-400">
                      {settlement.valid ? 'Generating QR...' : 'Enter valid amount'}
                    </div>
                  )}
                </div>

                {/* UPI Handle + Supported Apps */}
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-950/80 dark:text-amber-200/80">
                    <Smartphone className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                    <span>GPay · PhonePe · Paytm · BHIM · Any UPI App</span>
                  </div>
                  <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono-num text-stone-700 dark:text-stone-300">
                    <span>{activeUpiId}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setUpiDraft(activeUpiId);
                        setEditingUpi(true);
                      }}
                      aria-label="Change UPI ID"
                      className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400 hover:underline font-sans font-semibold"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Change</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Submit Payment Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          {/* UTR field shown ONLY for UPI, completely hidden for Cash */}
          {method === 'upi' && (
            <label className="block">
              <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                UTR / Transaction Reference (Optional)
              </span>
              <input
                type="text"
                value={utrRef}
                onChange={(e) => setUtrRef(e.target.value)}
                placeholder="e.g. 837363627277272"
                data-testid="upi-utr-input"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-600"
              />
            </label>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !settlement.valid}
              data-testid="confirm-payment-submit-btn"
              className={`px-4 py-2.5 rounded-lg disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-colors ${
                method === 'cash'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-amber-700 hover:bg-amber-800'
              }`}
            >
              {submitting
                ? 'Recording...'
                : method === 'cash'
                ? `Confirm Cash (${formatInr(activeCollectAmount)})`
                : `Confirm UPI (${formatInr(activeCollectAmount)})`}
            </button>
          </div>
        </form>
      </div>
    </ModalDialog>
  );
}

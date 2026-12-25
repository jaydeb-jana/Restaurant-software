import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CreditCard,
  Info,
  Loader2,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import { ModalDialog } from '../ui/Primitives';
import type { DefaultPaymentGateway } from '../../lib/payment-gateways';

export interface PaymentPreviewSuccessPayload {
  provider: DefaultPaymentGateway;
  providerLabel: string;
  method: string;
  amountInr: number;
  referenceId: string;
  orderRef: string;
  paidAtIso: string;
}

interface PaymentPreviewModalProps {
  open: boolean;
  onClose: () => void;
  provider: DefaultPaymentGateway;
  restaurantName: string;
  defaultAmountInr?: number;
  pay0Label?: string;
  pay0BaseUrl?: string;
  onConfirmed: (result: PaymentPreviewSuccessPayload) => void;
  onCancelled?: (providerLabel: string) => void;
}

const AMOUNT_PRESETS = [1, 99, 249, 499];

function makeRefId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const tail = String(Date.now()).slice(-5);
  return `${prefix}-${tail}-${rand}`;
}

export function PaymentPreviewModal({
  open,
  onClose,
  provider,
  restaurantName,
  defaultAmountInr = 249,
  pay0Label = 'Instant UPI Pay',
  pay0BaseUrl = 'https://pro.pay0.shop',
  onConfirmed,
  onCancelled,
}: PaymentPreviewModalProps) {
  const [step, setStep] = useState<'confirm' | 'processing' | 'success'>('confirm');
  const [amountInput, setAmountInput] = useState(String(defaultAmountInr));
  const [selectedMethod, setSelectedMethod] = useState('UPI');
  const [orderRef, setOrderRef] = useState('');
  const [receipt, setReceipt] = useState<PaymentPreviewSuccessPayload | null>(null);

  const isRazorpay = provider === 'razorpay';
  const isPay0 = provider === 'pay0';

  const providerLabel = isRazorpay
    ? 'Razorpay'
    : isPay0
    ? pay0Label || 'Pay0 UPI Gateway'
    : 'Manual UPI';

  const methods = isRazorpay
    ? [
        { id: 'UPI', label: 'UPI / QR', icon: Smartphone },
        { id: 'Card', label: 'Card', icon: CreditCard },
        { id: 'Netbanking', label: 'Wallet / Bank', icon: Wallet },
      ]
    : isPay0
    ? [
        { id: 'PhonePe', label: 'PhonePe', icon: Smartphone },
        { id: 'GPay', label: 'Google Pay', icon: Smartphone },
        { id: 'Paytm', label: 'Paytm / QR', icon: Smartphone },
      ]
    : [{ id: 'UPI QR', label: 'Direct UPI QR', icon: Smartphone }];

  useEffect(() => {
    if (!open) return;
    setStep('confirm');
    setAmountInput(String(defaultAmountInr));
    setSelectedMethod(isRazorpay ? 'UPI' : isPay0 ? 'PhonePe' : 'UPI QR');
    setOrderRef(makeRefId('ORD'));
    setReceipt(null);
  }, [open, provider, defaultAmountInr, isRazorpay, isPay0]);

  const parsedAmount = Number(amountInput);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount >= 1 ? parsedAmount : 0;

  function handleCancel() {
    if (step === 'confirm') {
      onCancelled?.(providerLabel);
    }
    onClose();
  }

  function handleConfirmOk() {
    if (!validAmount || step !== 'confirm') return;
    setStep('processing');
    window.setTimeout(() => {
      const result: PaymentPreviewSuccessPayload = {
        provider,
        providerLabel,
        method: selectedMethod,
        amountInr: validAmount,
        referenceId: makeRefId(isRazorpay ? 'RZP-SIM' : isPay0 ? 'PAY0-SIM' : 'UPI-SIM'),
        orderRef: orderRef || makeRefId('ORD'),
        paidAtIso: new Date().toISOString(),
      };
      setReceipt(result);
      setStep('success');
      onConfirmed(result);
    }, 420);
  }

  const accentHeader = isRazorpay
    ? 'from-blue-600 to-indigo-700'
    : isPay0
    ? 'from-emerald-600 to-teal-700'
    : 'from-amber-600 to-amber-800';

  const confirmBtnClass = isRazorpay
    ? 'bg-blue-600 hover:bg-blue-700'
    : isPay0
    ? 'bg-emerald-600 hover:bg-emerald-700'
    : 'bg-amber-700 hover:bg-amber-800';

  return (
    <ModalDialog
      open={open}
      onClose={handleCancel}
      title={step === 'success' ? 'Payment Successful' : 'Payment Checkout Preview'}
      subtitle={
        step === 'success'
          ? 'Simulated confirmation completed successfully.'
          : `${providerLabel} · No real money will be charged`
      }
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        {/* Branded Checkout Card */}
        <div
          className={`rounded-2xl bg-gradient-to-br ${accentHeader} text-white p-4 shadow-sm`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur-sm flex items-center justify-center shrink-0">
                {isRazorpay ? (
                  <CreditCard className="w-5 h-5" />
                ) : (
                  <Smartphone className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs text-white/80 truncate">{restaurantName || 'Your Restaurant'}</p>
                <p className="text-sm font-bold truncate">{providerLabel}</p>
              </div>
            </div>
            <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded-md bg-white/20 text-white shrink-0">
              Preview Mode
            </span>
          </div>

          <div className="mt-4 pt-3 border-t border-white/20 flex items-end justify-between gap-2">
            <div>
              <p className="text-[11px] text-white/75">Test Order Ref</p>
              <p className="text-xs font-mono-num font-semibold">{orderRef}</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-white/75">Payable Amount</p>
              <p className="text-2xl font-bold font-mono-num leading-none mt-0.5">
                ₹{validAmount > 0 ? validAmount.toLocaleString('en-IN') : '0'}
              </p>
            </div>
          </div>
        </div>

        {step === 'confirm' && (
          <>
            {/* Clear Preview Disclaimer */}
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
              <Info className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Real payment gateway is not connected yet. Press <strong>OK</strong> below to
                confirm and treat this payment as <strong>Successful</strong> for testing.
              </p>
            </div>

            {/* Amount Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="preview-pay-amount"
                  className="text-xs font-semibold text-stone-700 dark:text-stone-300"
                >
                  Sample Amount (₹)
                </label>
                <div className="flex items-center gap-1.5">
                  {AMOUNT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountInput(String(preset))}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold font-mono-num border transition-colors ${
                        Number(amountInput) === preset
                          ? 'border-stone-900 dark:border-stone-100 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900'
                          : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
                      }`}
                    >
                      ₹{preset}
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="preview-pay-amount"
                type="number"
                min={1}
                step={1}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-700"
              />
            </div>

            {/* Method Selector */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Payment Method
              </p>
              <div
                className={`grid gap-2 ${
                  methods.length === 1 ? 'grid-cols-1' : 'grid-cols-3'
                }`}
              >
                {methods.map((m) => {
                  const Icon = m.icon;
                  const active = selectedMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMethod(m.id)}
                      className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border text-center transition-all ${
                        active
                          ? 'border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                          : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/50 text-stone-600 dark:text-stone-400 hover:border-stone-300 dark:hover:border-stone-700'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-[11px] font-semibold leading-tight">{m.label}</span>
                    </button>
                  );
                })}
              </div>
              {isPay0 && (
                <p className="text-[11px] text-stone-500 dark:text-stone-400 font-mono-num truncate">
                  Gateway target: {pay0BaseUrl}
                </p>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-stone-100 dark:border-stone-800">
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
              >
                <X className="w-4 h-4" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                disabled={validAmount < 1}
                onClick={handleConfirmOk}
                data-testid="payment-preview-ok-btn"
                className={`inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-xl ${confirmBtnClass} disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition-colors`}
              >
                <Check className="w-4 h-4" />
                <span>OK · Mark Successful</span>
              </button>
            </div>
          </>
        )}

        {step === 'processing' && (
          <div className="py-10 flex flex-col items-center justify-center text-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <div>
              <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Confirming payment...
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Simulating {providerLabel} confirmation
              </p>
            </div>
          </div>
        )}

        {step === 'success' && receipt && (
          <div className="space-y-4">
            <div className="flex flex-col items-center text-center pt-1 pb-2">
              <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-sm">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="mt-3 text-lg font-bold text-stone-900 dark:text-stone-100">
                Payment Successful
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Simulated confirmation completed · No real charge made
              </p>
            </div>

            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/40 divide-y divide-stone-200/70 dark:divide-stone-800 text-xs">
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-stone-500 dark:text-stone-400">Gateway</span>
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  {receipt.providerLabel}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-stone-500 dark:text-stone-400">Method</span>
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  {receipt.method}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-stone-500 dark:text-stone-400">Amount</span>
                <span className="font-bold font-mono-num text-emerald-700 dark:text-emerald-400">
                  ₹{receipt.amountInr.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5 gap-3">
                <span className="text-stone-500 dark:text-stone-400 shrink-0">Reference ID</span>
                <span className="font-mono-num font-medium text-stone-800 dark:text-stone-200 truncate">
                  {receipt.referenceId}
                </span>
              </div>
              <div className="flex items-center justify-between px-3.5 py-2.5">
                <span className="text-stone-500 dark:text-stone-400">Mode</span>
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Preview Confirmed</span>
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              data-testid="payment-preview-done-btn"
              className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:hover:bg-white text-white dark:text-stone-900 text-sm font-semibold transition-colors"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}

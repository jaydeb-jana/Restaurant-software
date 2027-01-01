import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Banknote,
  QrCode,
  Check,
  Pencil,
  ShieldCheck,
  Smartphone,
  RotateCcw,
  Layers,
  Clock,
  UserCheck,
  ChevronLeft,
} from 'lucide-react';
import { ModalDialog } from '../ui/Primitives';
import { formatInr, roundInr } from '../../lib/restaurant-engine';
import {
  ORDER_STATUS_META,
  computePaymentSettlement,
  formatOrderTypeDisplay,
} from '../../lib/orders-helpers';
import { buildUpiPaymentUri, isValidUpiId, normalizeUpiId } from '../../lib/upi-qr';
import type { OrderItem, OrderRecord, Tenant } from '../../types/restaurant';

interface CollectPaymentModalProps {
  order: OrderRecord | null;
  relatedOrders?: OrderRecord[];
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
  onConfirmCombinedPayment?: (payload: {
    orderIds: number[];
    method: 'cash' | 'upi';
    amountInr: number;
    referenceNo?: string;
    settleWithDiscount?: boolean;
  }) => void;
}

interface BreakdownPart {
  label: string;
  value: string;
  tone: 'muted' | 'discount' | 'paid';
}

interface PreparedBill {
  id: number;
  orderNumber: string;
  dueInr: number;
  paidInr: number;
  statusLabel: string | null;
  statusBadgeClass: string;
  fullTime: string;
  bookedBy: string;
  orderTypeLabel: string;
  tableLabel: string;
  activeItems: Array<{
    id: number;
    quantity: number;
    itemName: string;
    variantName: string;
    addonsText: string;
    specialInstructions: string;
    lineTotalFormatted: string;
  }>;
  breakdownParts: BreakdownPart[];
  notes: string;
}

function formatTableLabel(tableNumber: string): string {
  const cleaned = tableNumber.trim();
  return /^table\b/i.test(cleaned) ? cleaned : `Table ${cleaned}`;
}

function formatOrderDateTimeFull(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getOrderBookedByLabel(ord: OrderRecord): string {
  const history = Array.isArray(ord.statusHistory) ? ord.statusHistory : [];
  const created =
    history.find((h) => !h.fromStatus || h.fromStatus === '') ||
    (history.length > 0 ? history[history.length - 1] : null);
  const rawName = (created?.changedByName || '').trim();
  const note = (created?.note || '').toLowerCase();

  if (note.includes('qr menu') || ord.orderType === 'qr_table') {
    return rawName && !/^(system|guest|customer|walk-in|auto)/i.test(rawName)
      ? `${rawName} (QR)`
      : 'Guest (QR Menu)';
  }
  if (rawName && !/^(auto[- ]?accept|auto filter|online payment|system)/i.test(rawName)) {
    return rawName;
  }
  if (ord.orderType === 'online') return 'Online Customer';
  if (ord.customerName?.trim()) return ord.customerName.trim();
  return 'Staff / POS';
}

function getActiveOrderItems(ord: OrderRecord): OrderItem[] {
  return Array.isArray(ord.items)
    ? ord.items.filter((i) => i.kitchenStatus !== 'cancelled')
    : [];
}

function getOrderDue(ord: OrderRecord): number {
  return roundInr(Math.max(0, ord.balanceDueInr > 0 ? ord.balanceDueInr : ord.totalInr));
}

function getBillBreakdownParts(ord: OrderRecord): BreakdownPart[] {
  const parts: BreakdownPart[] = [];
  const subtotal = roundInr(Math.max(0, ord.subtotalInr || 0));
  const discount = roundInr(Math.max(0, ord.discountInr || 0));
  const tax = roundInr(Math.max(0, ord.taxInr || 0));
  const service = roundInr(Math.max(0, ord.serviceChargeInr || 0));
  const delivery = roundInr(Math.max(0, ord.deliveryChargeInr || 0));
  const total = roundInr(Math.max(0, ord.totalInr || 0));
  const paid = roundInr(Math.max(0, ord.paidInr || 0));

  const hasExtras = discount > 0 || tax > 0 || service > 0 || delivery > 0 || paid > 0;
  if (!hasExtras && Math.abs(subtotal - total) < 0.01) return parts;

  if (subtotal > 0) parts.push({ label: 'Subtotal', value: formatInr(subtotal), tone: 'muted' });
  if (discount > 0) parts.push({ label: 'Discount', value: `-${formatInr(discount)}`, tone: 'discount' });
  if (service > 0) parts.push({ label: 'Service', value: formatInr(service), tone: 'muted' });
  if (delivery > 0) parts.push({ label: 'Delivery', value: formatInr(delivery), tone: 'muted' });
  if (tax > 0) {
    const sumWithoutTax = roundInr(subtotal - discount + service + delivery);
    const isInclusive =
      Math.abs(sumWithoutTax - total) <= 1 && Math.abs(sumWithoutTax + tax - total) > 1;
    parts.push({
      label: isInclusive ? 'Incl. Tax' : 'Tax',
      value: formatInr(tax),
      tone: 'muted',
    });
  }
  if (paid > 0) {
    parts.push({ label: 'Paid', value: formatInr(paid), tone: 'paid' });
  }
  return parts;
}

function buildPreparedBill(ord: OrderRecord): PreparedBill {
  const statusMeta = ORDER_STATUS_META[ord.status];
  return {
    id: ord.id,
    orderNumber: ord.orderNumber,
    dueInr: getOrderDue(ord),
    paidInr: Math.max(0, ord.paidInr || 0),
    statusLabel: statusMeta?.label || null,
    statusBadgeClass: statusMeta?.badgeClass || '',
    fullTime: formatOrderDateTimeFull(ord.createdAt),
    bookedBy: getOrderBookedByLabel(ord),
    orderTypeLabel: formatOrderTypeDisplay(ord.orderType),
    tableLabel: ord.tableNumber ? formatTableLabel(ord.tableNumber) : '',
    activeItems: getActiveOrderItems(ord).map((item) => ({
      id: item.id,
      quantity: item.quantity,
      itemName: item.itemName,
      variantName: item.variantName || '',
      addonsText:
        Array.isArray(item.addonsJson) && item.addonsJson.length > 0
          ? item.addonsJson.map((a) => `+ ${a.name} (${formatInr(a.price)})`).join(', ')
          : '',
      specialInstructions: item.specialInstructions || '',
      lineTotalFormatted: formatInr(item.lineTotalInr),
    })),
    breakdownParts: getBillBreakdownParts(ord),
    notes: ord.notes?.trim() || '',
  };
}

interface BillSelectionCardProps {
  bill: PreparedBill;
  checked: boolean;
  disabled: boolean;
  onToggle: (billId: number) => void;
}

const BillSelectionCard = React.memo(function BillSelectionCard({
  bill,
  checked,
  disabled,
  onToggle,
}: BillSelectionCardProps) {
  const handleToggle = useCallback(() => {
    if (!disabled) onToggle(bill.id);
  }, [bill.id, disabled, onToggle]);

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-disabled={disabled}
      onClick={handleToggle}
      className={`w-full text-left block rounded-2xl border overflow-hidden transition-colors duration-100 [content-visibility:auto] [contain-intrinsic-size:auto_180px] ${
        checked
          ? 'bg-white dark:bg-[#181F26] border-amber-500/70 dark:border-amber-600/75'
          : 'bg-stone-50/75 dark:bg-stone-900/40 border-stone-200/85 dark:border-stone-800 opacity-75'
      } ${disabled ? 'cursor-default' : 'cursor-pointer active:opacity-90'}`}
    >
      {/* Card Header: Custom Checkbox + Order ID + Status + Amount */}
      <div className="px-3.5 pt-3 pb-2.5 flex items-start gap-3">
        <span
          aria-hidden="true"
          className={`mt-0.5 w-5 h-5 rounded-[6px] inline-flex items-center justify-center border-[1.5px] shrink-0 transition-colors duration-75 ${
            checked
              ? 'bg-amber-700 dark:bg-amber-600 border-amber-700 dark:border-amber-600 text-white'
              : 'bg-white dark:bg-stone-900 border-stone-300 dark:border-stone-600'
          } ${disabled ? 'opacity-70' : ''}`}
        >
          <Check
            className={`w-3.5 h-3.5 transition-[transform,opacity] duration-100 ${
              checked ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
            }`}
            strokeWidth={3}
          />
        </span>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <span className="text-[13px] font-bold font-mono-num tracking-tight text-stone-900 dark:text-stone-100">
                #{bill.orderNumber}
              </span>
              {bill.statusLabel && (
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold leading-none ${bill.statusBadgeClass}`}
                >
                  {bill.statusLabel}
                </span>
              )}
            </div>
            <div className="text-right shrink-0">
              <div className="text-[15px] font-extrabold font-mono-num text-stone-900 dark:text-stone-100 tracking-tight leading-tight">
                {formatInr(bill.dueInr)}
              </div>
              {bill.paidInr > 0 && (
                <div className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Balance due
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-stone-500 dark:text-stone-400">
            {bill.fullTime && (
              <span className="inline-flex items-center gap-1 font-mono-num text-stone-600 dark:text-stone-300">
                <Clock className="w-3 h-3 text-stone-400 dark:text-stone-500 shrink-0" />
                <span>{bill.fullTime}</span>
              </span>
            )}
            <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">·</span>
            <span className="inline-flex items-center gap-1">
              <UserCheck className="w-3 h-3 text-stone-400 dark:text-stone-500 shrink-0" />
              <span>
                Booked by{' '}
                <strong className="font-semibold text-stone-800 dark:text-stone-200">
                  {bill.bookedBy}
                </strong>
              </span>
            </span>
            <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">·</span>
            <span className="text-stone-600 dark:text-stone-400">
              {bill.orderTypeLabel}
              {bill.tableLabel ? ` · ${bill.tableLabel}` : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Highlighted Dishes Box (Matches OrdersView Outside Design) */}
      {bill.activeItems.length > 0 && (
        <div className="mx-3.5 mb-3 rounded-xl overflow-hidden bg-stone-50/90 dark:bg-stone-900/65 border border-stone-200/80 dark:border-stone-800">
          <div className="px-3 py-2 divide-y divide-stone-200/65 dark:divide-stone-800/80">
            {bill.activeItems.map((item) => (
              <div
                key={item.id}
                className="py-1.5 first:pt-0.5 last:pb-0.5 flex items-start justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <span className="inline-flex items-center justify-center min-w-[26px] px-1.5 py-0.5 rounded-md text-[11.5px] font-bold font-mono-num shrink-0 border bg-amber-50 dark:bg-amber-950/55 border-amber-200/90 dark:border-amber-800/60 text-amber-800 dark:text-amber-300">
                      {item.quantity}×
                    </span>
                    <span className="text-[13px] font-semibold leading-snug text-stone-900 dark:text-stone-100 break-words pt-0.5">
                      {item.itemName}
                      {item.variantName ? (
                        <span className="font-normal text-[11.5px] text-stone-500 dark:text-stone-400">
                          {' '}({item.variantName})
                        </span>
                      ) : null}
                    </span>
                  </div>
                  {item.addonsText && (
                    <div className="pl-[34px] mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                      {item.addonsText}
                    </div>
                  )}
                  {item.specialInstructions && (
                    <div className="pl-[34px] mt-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                      Note: {item.specialInstructions}
                    </div>
                  )}
                </div>
                <span className="text-xs font-semibold font-mono-num text-stone-700 dark:text-stone-300 shrink-0 pt-0.5">
                  {item.lineTotalFormatted}
                </span>
              </div>
            ))}
          </div>

          {(bill.breakdownParts.length > 0 || bill.notes) && (
            <div className="border-t border-stone-200/75 dark:border-stone-800 bg-stone-100/75 dark:bg-stone-950/45 px-3 py-1.5 space-y-0.5">
              {bill.breakdownParts.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-num">
                  {bill.breakdownParts.map((part, idx) => (
                    <React.Fragment key={part.label}>
                      {idx > 0 && (
                        <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                          ·
                        </span>
                      )}
                      <span
                        className={
                          part.tone === 'paid'
                            ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            : part.tone === 'discount'
                            ? 'text-amber-800 dark:text-amber-300 font-semibold'
                            : 'text-stone-600 dark:text-stone-400'
                        }
                      >
                        {part.label} {part.value}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              )}
              {bill.notes && (
                <div className="text-[11px] text-amber-800 dark:text-amber-300/90 break-words">
                  Order note: {bill.notes}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </button>
  );
});

export function CollectPaymentModal({
  order,
  relatedOrders = [],
  tenant,
  submitting,
  savingUpiId,
  canApplyDiscount = true,
  onClose,
  onSaveUpiId,
  onConfirmPayment,
  onConfirmCombinedPayment,
}: CollectPaymentModalProps) {
  const manualBillingUseUpiQr = tenant?.socialLinksJson?.manualBillingUseUpiQr !== false;
  const savedUpiId = normalizeUpiId(tenant?.socialLinksJson?.upiId);

  const [method, setMethod] = useState<'cash' | 'upi'>('cash');
  const [amountDraft, setAmountDraft] = useState('');
  const [settleWithDiscount, setSettleWithDiscount] = useState(canApplyDiscount);
  const [utrRef, setUtrRef] = useState('');
  const [editingUpi, setEditingUpi] = useState(false);
  const [upiDraft, setUpiDraft] = useState(savedUpiId);
  const [upiError, setUpiError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const selectedIdsRef = useRef<number[]>([]);
  selectedIdsRef.current = selectedIds;

  const effectiveSettleWithDiscount = canApplyDiscount && settleWithDiscount;

  const availableOrders = useMemo(() => {
    if (!order) return [];
    const byId = new Map<number, OrderRecord>();
    byId.set(order.id, order);
    for (const rel of relatedOrders) {
      if (rel && !byId.has(rel.id)) byId.set(rel.id, rel);
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [order, relatedOrders]);

  // Pre-compute expensive formatting (toLocaleString, items, breakdown) ONCE per modal open
  const preparedBills = useMemo(
    () => availableOrders.map(buildPreparedBill),
    [availableOrders]
  );

  const dueById = useMemo(() => {
    const map = new Map<number, number>();
    for (const bill of preparedBills) {
      map.set(bill.id, bill.dueInr);
    }
    return map;
  }, [preparedBills]);

  const hasRelatedOrders = availableOrders.length > 1;

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedOrders = useMemo(() => {
    if (!order) return [];
    if (selectedIds.length === 0) return [order];
    const filtered = availableOrders.filter((o) => selectedIdSet.has(o.id));
    return filtered.length > 0 ? filtered : [order];
  }, [order, availableOrders, selectedIds.length, selectedIdSet]);

  const isCombinedSelection = selectedOrders.length > 1;

  const balanceDueInr = useMemo(() => {
    return roundInr(selectedOrders.reduce((sum, ord) => sum + (dueById.get(ord.id) ?? 0), 0));
  }, [selectedOrders, dueById]);

  const totalAlreadyPaidInr = useMemo(() => {
    return roundInr(selectedOrders.reduce((sum, ord) => sum + Math.max(0, ord.paidInr || 0), 0));
  }, [selectedOrders]);

  // Reset modal state whenever opened for a new order — auto-select ALL related open bills
  // so clicking "Pay All (N)" opens with all N bills ready to settle together
  useEffect(() => {
    if (!order) return;
    const allIds = availableOrders.map((o) => o.id);
    const combinedDue = roundInr(availableOrders.reduce((sum, o) => sum + getOrderDue(o), 0));
    selectedIdsRef.current = allIds;
    setSelectedIds(allIds);
    setMethod('cash');
    setAmountDraft(String(combinedDue));
    setSettleWithDiscount(canApplyDiscount);
    setUtrRef('');
    setUpiDraft(savedUpiId);
    setEditingUpi(!isValidUpiId(savedUpiId));
    setUpiError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id, savedUpiId, canApplyDiscount]);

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

  const activeUpiId = manualBillingUseUpiQr && isValidUpiId(savedUpiId) ? savedUpiId : '';

  const upiOrderLabel = isCombinedSelection
    ? `${selectedOrders.length}BILLS-${selectedOrders[0].orderNumber}`
    : order?.orderNumber || '';

  const upiUri = useMemo(() => {
    if (!order || method !== 'upi' || !manualBillingUseUpiQr || !activeUpiId || !settlement.valid) return null;
    return buildUpiPaymentUri({
      upiId: activeUpiId,
      merchantName: tenant?.name || 'Restaurant',
      amountInr: settlement.payableInr,
      orderNumber: upiOrderLabel,
    });
  }, [order, method, manualBillingUseUpiQr, activeUpiId, tenant?.name, settlement.valid, settlement.payableInr, upiOrderLabel]);

  // Debounce QR rendering so typing amounts never stalls mobile UI
  useEffect(() => {
    let active = true;
    if (!upiUri) {
      setQrDataUrl('');
      return;
    }
    const timer = window.setTimeout(() => {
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
    }, 100);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [upiUri]);

  const applySelection = useCallback(
    (nextIds: number[]) => {
      if (!order) return;
      const safeIds = nextIds.length > 0 ? nextIds : [order.id];
      const nextDue = roundInr(safeIds.reduce((sum, id) => sum + (dueById.get(id) ?? 0), 0));
      selectedIdsRef.current = safeIds;
      setSelectedIds(safeIds);
      setAmountDraft(String(nextDue));
    },
    [order, dueById]
  );

  const toggleOrderSelection = useCallback(
    (targetId: number) => {
      const prev = selectedIdsRef.current;
      const exists = prev.includes(targetId);
      if (exists && prev.length <= 1) return;
      const next = exists ? prev.filter((id) => id !== targetId) : [...prev, targetId];
      const nextDue = roundInr(next.reduce((sum, id) => sum + (dueById.get(id) ?? 0), 0));
      selectedIdsRef.current = next;
      setSelectedIds(next);
      setAmountDraft(String(nextDue));
    },
    [dueById]
  );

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

    if (isCombinedSelection && onConfirmCombinedPayment) {
      onConfirmCombinedPayment({
        orderIds: selectedOrders.map((o) => o.id),
        method,
        amountInr: settlement.payableInr,
        referenceNo: method === 'upi' ? utrRef.trim() || undefined : undefined,
        settleWithDiscount: hasReducedAmount ? effectiveSettleWithDiscount : false,
      });
      return;
    }

    const singleOrder = selectedOrders[0] || order;
    onConfirmPayment({
      orderId: singleOrder.id,
      method,
      amountInr: settlement.payableInr,
      referenceNo: method === 'upi' ? utrRef.trim() || undefined : undefined,
      completeOrder: false,
      settleWithDiscount: hasReducedAmount ? effectiveSettleWithDiscount : false,
    });
  }

  const stickyCheckoutFooter = (
    <form onSubmit={handleSubmit} className="space-y-2.5">
      {/* Row 1: Compact Payment Switcher + Editable Amount side-by-side */}
      <div className="flex items-stretch gap-2">
        <div
          className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shrink-0"
          role="radiogroup"
          aria-label="Select payment method"
        >
          <button
            type="button"
            role="radio"
            aria-checked={method === 'cash'}
            data-testid="pay-method-cash"
            onClick={() => setMethod('cash')}
            className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors duration-100 ${
              method === 'cash'
                ? 'bg-emerald-600 text-white'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <Banknote className="w-3.5 h-3.5 shrink-0" />
            <span>Cash</span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={method === 'upi'}
            data-testid="pay-method-upi"
            onClick={() => setMethod('upi')}
            className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors duration-100 ${
              method === 'upi'
                ? 'bg-amber-700 text-white'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <QrCode className="w-3.5 h-3.5 shrink-0" />
            <span>UPI QR</span>
          </button>
        </div>

        <div data-testid="collect-amount-box" className="relative flex-1 min-w-0 flex items-center">
          <span className="absolute left-2.5 text-sm font-bold font-mono-num text-stone-500 dark:text-stone-400 pointer-events-none">
            ₹
          </span>
          <input
            id="collect-payment-amount-input"
            aria-label="Amount to collect in rupees"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            max={balanceDueInr}
            value={amountDraft}
            onChange={(e) => setAmountDraft(e.target.value)}
            data-testid="payment-amount-input"
            className={`w-full h-full pl-7 pr-2.5 py-2 rounded-xl border bg-white dark:bg-[#181F26] text-base font-extrabold font-mono-num tracking-tight focus:outline-none ${
              !settlement.valid
                ? 'border-red-400 dark:border-red-700 text-red-700 dark:text-red-400 focus:border-red-500'
                : method === 'cash'
                ? 'border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 focus:border-emerald-600'
                : 'border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-300 focus:border-amber-600'
            }`}
          />
          {hasReducedAmount && (
            <button
              type="button"
              onClick={() => setAmountDraft(String(balanceDueInr))}
              title="Reset to full bill due"
              className="absolute right-1.5 inline-flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/60 text-[10px] font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Full</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline validation error */}
      {!settlement.valid && settlement.error && (
        <p
          data-testid="payment-amount-error"
          className="text-[11px] font-medium text-red-600 dark:text-red-400 leading-tight"
        >
          {settlement.error}
        </p>
      )}

      {/* Sleek modern toggle row for reduced-amount settlement */}
      {hasReducedAmount && (
        <div
          key={`discount-${method}`}
          data-testid="reduced-payment-settlement-box"
          className="relative z-10 rounded-xl border border-stone-200/85 dark:border-stone-800 bg-stone-50/95 dark:bg-stone-900/75 px-3 py-2"
        >
          {canApplyDiscount ? (
            <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-stone-900 dark:text-stone-100 leading-tight">
                  {settleWithDiscount ? 'Settle with discount' : 'Keep as partial payment'}
                </div>
                <div className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400 mt-0.5 leading-tight">
                  {settleWithDiscount ? (
                    <>
                      Waive <span className="font-semibold text-emerald-700 dark:text-emerald-400">{formatInr(roundInr(balanceDueInr - settlement.payableInr))}</span> &amp; mark paid
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-amber-700 dark:text-amber-400">{formatInr(settlement.remainingBalanceInr)}</span> remains unpaid
                    </>
                  )}
                </div>
              </div>
              <span className="relative inline-flex items-center shrink-0">
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={settleWithDiscount}
                  checked={settleWithDiscount}
                  onChange={() => setSettleWithDiscount((prev) => !prev)}
                  data-testid="settle-discount-checkbox"
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`w-9 h-5 rounded-full transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-emerald-600 ${
                    settleWithDiscount
                      ? 'bg-emerald-600'
                      : 'bg-stone-300 dark:bg-stone-700'
                  }`}
                />
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute left-0.5 top-0.5 w-4 h-4 rounded-full bg-white shadow-xs transition-transform duration-150 ${
                    settleWithDiscount ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </label>
          ) : (
            <div className="flex items-center justify-between gap-2 text-[11px] text-stone-600 dark:text-stone-400 leading-snug">
              <span className="font-medium text-stone-800 dark:text-stone-200">Partial payment</span>
              <span className="font-mono-num">
                {formatInr(settlement.remainingBalanceInr)} stays due
              </span>
            </div>
          )}
        </div>
      )}

      {/* Row 2: Instant Confirm Action Bar (Always reachable without scrolling!) */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={submitting}
          className="px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 shrink-0"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting || !settlement.valid}
          data-testid="confirm-payment-submit-btn"
          className={`flex-1 min-w-0 py-2.5 px-3.5 rounded-xl disabled:opacity-50 text-white text-xs sm:text-[13px] font-bold transition-colors duration-100 truncate ${
            method === 'cash'
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-amber-700 hover:bg-amber-800'
          }`}
        >
          {submitting
            ? 'Recording...'
            : method === 'cash'
            ? isCombinedSelection
              ? `Confirm Cash · ${selectedOrders.length} Bills (${formatInr(activeCollectAmount)})`
              : `Confirm Cash (${formatInr(activeCollectAmount)})`
            : isCombinedSelection
            ? `Confirm UPI · ${selectedOrders.length} Bills (${formatInr(activeCollectAmount)})`
            : `Confirm UPI (${formatInr(activeCollectAmount)})`}
        </button>
      </div>
    </form>
  );

  return (
    <ModalDialog
      open={Boolean(order)}
      onClose={onClose}
      title={
        isCombinedSelection
          ? `Collect Combined Payment · ${selectedOrders.length} Bills`
          : `Collect Payment · #${(selectedOrders[0] || order).orderNumber}`
      }
      subtitle={`${order.customerName || 'Walk-in Guest'}${
        order.tableNumber ? ` · ${formatTableLabel(order.tableNumber)}` : ''
      }${isCombinedSelection ? ` · ${selectedOrders.length} open bills selected` : ''}`}
      maxWidth="max-w-lg"
      footer={stickyCheckoutFooter}
    >
      <div className="space-y-3">
        {/* Combined Open Bills List (Shown during Cash mode — instant toggling, zero lag) */}
        {hasRelatedOrders && method === 'cash' && (
          <div data-testid="combined-bills-panel" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/60 text-amber-700 dark:text-amber-400 shrink-0">
                  <Layers className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0 flex flex-wrap items-baseline gap-x-1.5">
                  <span className="text-[13px] font-bold text-stone-900 dark:text-stone-100">
                    Open Bills
                  </span>
                  <span className="text-xs text-stone-500 dark:text-stone-400 font-mono-num">
                    {selectedOrders.length} of {preparedBills.length} selected
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selectedOrders.length < preparedBills.length ? (
                  <button
                    type="button"
                    onClick={() => applySelection(availableOrders.map((o) => o.id))}
                    className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/60 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950 transition-colors whitespace-nowrap"
                  >
                    Select all ({preparedBills.length})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => applySelection([order.id])}
                    className="px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-stone-800/80 border border-stone-200/80 dark:border-stone-700 text-[11px] font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white transition-colors whitespace-nowrap"
                  >
                    Only #{order.orderNumber}
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              {preparedBills.map((bill) => {
                const checked = selectedIdSet.has(bill.id);
                const isOnlySelected = checked && selectedIds.length <= 1;
                return (
                  <BillSelectionCard
                    key={bill.id}
                    bill={bill}
                    checked={checked}
                    disabled={isOnlySelected}
                    onToggle={toggleOrderSelection}
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* Single-Order Cash Summary Card (Only when there are no related open bills) */}
        {!hasRelatedOrders && method === 'cash' && (
          <div
            data-testid="cash-payment-card"
            className="rounded-2xl border border-emerald-200/90 dark:border-emerald-900/70 bg-emerald-50/55 dark:bg-emerald-950/20 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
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

        {/* Dynamic UPI QR Showcase (Immediately visible at the top without scrolling!) */}
        {method === 'upi' && (
          <div className="space-y-3">
            {hasRelatedOrders && (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setMethod('cash')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Back to {preparedBills.length} open bills</span>
                </button>
                <span className="text-[11px] font-mono-num text-stone-500 dark:text-stone-400">
                  {selectedOrders.length} selected
                  {totalAlreadyPaidInr > 0 ? ` · ${formatInr(totalAlreadyPaidInr)} paid` : ''}
                </span>
              </div>
            )}

            <div
              data-testid="upi-qr-section"
              className="rounded-2xl border border-amber-300/90 dark:border-amber-800/80 bg-amber-50/55 dark:bg-amber-950/20 p-3.5 sm:p-4 space-y-3"
            >
              {!manualBillingUseUpiQr ? (
                <div className="space-y-1.5 py-1">
                  <div className="text-xs font-bold text-stone-900 dark:text-stone-100">
                    Manual UPI QR is turned off
                  </div>
                  <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                    In Settings → Billing &amp; ordering, &ldquo;Use this UPI ID QR code for manual billing&rdquo; is unchecked. Collect via your Payment Gateway, or enter an optional UTR/reference below to record this manual UPI payment.
                  </p>
                </div>
              ) : editingUpi || !activeUpiId ? (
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
                  <div
                    data-testid="upi-payable-amount"
                    className="w-full rounded-xl bg-white dark:bg-[#181F26] border border-amber-200/90 dark:border-amber-900/60 px-3.5 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-[11px] font-semibold text-amber-900 dark:text-amber-300">
                      Scan &amp; Pay Amount
                    </span>
                    <span className="text-lg font-extrabold font-mono-num text-amber-800 dark:text-amber-400">
                      {formatInr(activeCollectAmount)}
                    </span>
                  </div>

                  <div className="relative p-3 rounded-2xl bg-white border-2 border-amber-400/90 shadow-sm">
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
                        className="w-48 h-48 sm:w-52 sm:h-52 object-contain"
                      />
                    ) : (
                      <div className="w-48 h-48 sm:w-52 sm:h-52 rounded-xl bg-stone-100 flex items-center justify-center text-xs text-stone-400">
                        {settlement.valid ? 'Generating QR...' : 'Enter valid amount'}
                      </div>
                    )}
                  </div>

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
          </div>
        )}
      </div>
    </ModalDialog>
  );
}

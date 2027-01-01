import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Minus, Trash2, Search, Save } from 'lucide-react';
import { ModalDialog } from '../ui/Primitives';
import { CustomSelect, type CustomSelectOption } from '../ui/CustomSelect';
import { formatInr, roundInr } from '../../lib/restaurant-engine';
import {
  ACTIONABLE_ORDER_STATUS_OPTIONS,
  computeEditedOrderTotals,
  type OrderStatusKey,
} from '../../lib/orders-helpers';
import type { DiningTable, MenuItem, OrderRecord } from '../../types/restaurant';

export interface OrderEditPayload {
  customerName: string;
  customerPhone: string;
  orderType: OrderRecord['orderType'];
  tableId: number | null;
  priority: OrderRecord['priority'];
  status: OrderStatusKey;
  deliveryAddress: string;
  deliveryInstructions: string;
  notes: string;
  discountInr: number;
  deliveryChargeInr: number;
  serviceChargeInr: number;
  items: Array<{
    menuItemId: number | null;
    itemName: string;
    variantName: string;
    addonsJson: Array<{ name: string; price: number }>;
    quantity: number;
    unitPriceInr: number;
    specialInstructions: string;
    kitchenStatus: 'queued' | 'preparing' | 'ready' | 'picked_up' | 'served' | 'cancelled';
  }>;
}

interface DraftOrderLine {
  uid: string;
  menuItemId: number | null;
  itemName: string;
  variantName: string;
  addonsJson: Array<{ name: string; price: number }>;
  quantity: number;
  unitPriceInr: number;
  specialInstructions: string;
  kitchenStatus: 'queued' | 'preparing' | 'ready' | 'picked_up' | 'served' | 'cancelled';
}

interface OrderEditModalProps {
  order: OrderRecord | null;
  tables: DiningTable[];
  menuItems: MenuItem[];
  taxRatePercent: number;
  taxInclusive?: boolean;
  saving: boolean;
  onClose: () => void;
  onSave: (orderId: number, payload: OrderEditPayload) => Promise<void> | void;
}

const ORDER_TYPE_EDIT_OPTIONS: CustomSelectOption[] = [
  { value: 'dine_in', label: 'Dine-In' },
  { value: 'qr_table', label: 'QR Table' },
  { value: 'takeaway', label: 'Takeaway' },
  { value: 'delivery', label: 'Delivery' },
  { value: 'waiter', label: 'Waiter' },
  { value: 'online', label: 'Online' },
];

const PRIORITY_OPTIONS: CustomSelectOption[] = [
  { value: 'normal', label: 'Normal Priority' },
  { value: 'high', label: 'High Priority' },
  { value: 'vip', label: 'VIP Guest' },
];

export function OrderEditModal({
  order,
  tables,
  menuItems,
  taxRatePercent,
  taxInclusive = false,
  saving,
  onClose,
  onSave,
}: OrderEditModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderType, setOrderType] = useState<OrderRecord['orderType']>('dine_in');
  const [tableIdStr, setTableIdStr] = useState('none');
  const [priority, setPriority] = useState<OrderRecord['priority']>('normal');
  const [status, setStatus] = useState<OrderStatusKey>('new');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [notes, setNotes] = useState('');
  const [discountStr, setDiscountStr] = useState('0');
  const [deliveryChargeStr, setDeliveryChargeStr] = useState('0');
  const [serviceChargeStr, setServiceChargeStr] = useState('0');
  const [lines, setLines] = useState<DraftOrderLine[]>([]);
  const [menuSearch, setMenuSearch] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!order) return;
    setCustomerName(order.customerName || '');
    setCustomerPhone(order.customerPhone || '');
    setOrderType(order.orderType);
    setTableIdStr(order.tableId ? String(order.tableId) : 'none');
    setPriority(order.priority || 'normal');
    setStatus(order.status);
    setDeliveryAddress(order.deliveryAddress || '');
    setDeliveryInstructions(order.deliveryInstructions || '');
    setNotes(order.notes || '');
    setDiscountStr(String(order.discountInr || 0));
    setDeliveryChargeStr(String(order.deliveryChargeInr || 0));
    setServiceChargeStr(String(order.serviceChargeInr || 0));
    setLines(
      (order.items || []).map((item, idx) => ({
        uid: `existing-${item.id}-${idx}`,
        menuItemId: item.menuItemId ?? null,
        itemName: item.itemName,
        variantName: item.variantName || '',
        addonsJson: Array.isArray(item.addonsJson) ? item.addonsJson : [],
        quantity: item.quantity,
        unitPriceInr: item.unitPriceInr,
        specialInstructions: item.specialInstructions || '',
        kitchenStatus: item.kitchenStatus || 'queued',
      }))
    );
    setMenuSearch('');
    setFormError('');
  }, [order]);

  const tableOptions: CustomSelectOption[] = useMemo(() => {
    const base: CustomSelectOption[] = [{ value: 'none', label: 'No Table Assigned' }];
    for (const t of tables) {
      base.push({
        value: String(t.id),
        label: `Table ${t.tableNumber} (${t.zone})`,
        description: `${t.capacity} seats · ${t.status.replace(/_/g, ' ')}`,
      });
    }
    return base;
  }, [tables]);

  const statusOptions: CustomSelectOption[] = useMemo(
    () => ACTIONABLE_ORDER_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
    []
  );

  const filteredMenuDishes = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    const visible = menuItems.filter((m) => m.availabilityStatus !== 'hidden');
    if (!q) return visible.slice(0, 6);
    return visible
      .filter((m) => m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q))
      .slice(0, 8);
  }, [menuItems, menuSearch]);

  const totals = useMemo(
    () =>
      computeEditedOrderTotals({
        items: lines,
        discountInr: Number(discountStr) || 0,
        deliveryChargeInr: Number(deliveryChargeStr) || 0,
        serviceChargeInr: Number(serviceChargeStr) || 0,
        taxRatePercent,
        taxInclusive,
        paidInr: order?.paidInr || 0,
      }),
    [lines, discountStr, deliveryChargeStr, serviceChargeStr, taxRatePercent, taxInclusive, order?.paidInr]
  );

  if (!order) return null;

  function addDishToOrder(dish: MenuItem) {
    const effectivePrice =
      dish.effectivePriceInr !== undefined && dish.effectivePriceInr !== null
        ? dish.effectivePriceInr
        : dish.offerPriceInr && dish.offerPriceInr > 0 && dish.offerPriceInr < dish.priceInr
        ? dish.offerPriceInr
        : dish.priceInr;

    setLines((prev) => {
      const existingIdx = prev.findIndex(
        (l) =>
          l.menuItemId === dish.id &&
          !l.variantName &&
          l.addonsJson.length === 0 &&
          !l.specialInstructions &&
          l.kitchenStatus !== 'cancelled'
      );
      if (existingIdx >= 0) {
        return prev.map((l, i) => (i === existingIdx ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          uid: `added-${dish.id}-${Date.now()}`,
          menuItemId: dish.id,
          itemName: dish.name,
          variantName: '',
          addonsJson: [],
          quantity: 1,
          unitPriceInr: roundInr(effectivePrice),
          specialInstructions: '',
          kitchenStatus: 'queued',
        },
      ];
    });
    setFormError('');
  }

  function updateLineQty(uid: string, delta: number) {
    setLines((prev) =>
      prev
        .map((l) => (l.uid === uid ? { ...l, quantity: Math.max(0, l.quantity + delta) } : l))
        .filter((l) => l.quantity > 0)
    );
  }

  function updateLineField(uid: string, patch: Partial<DraftOrderLine>) {
    setLines((prev) => prev.map((l) => (l.uid === uid ? { ...l, ...patch } : l)));
  }

  function removeLine(uid: string) {
    setLines((prev) => prev.filter((l) => l.uid !== uid));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;
    if (!customerName.trim()) {
      setFormError('Customer name is required.');
      return;
    }
    if (lines.length === 0) {
      setFormError('An order must have at least one dish. Add a dish or cancel/delete the order.');
      return;
    }

    setFormError('');
    await onSave(order.id, {
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      orderType,
      tableId: tableIdStr === 'none' ? null : Number(tableIdStr),
      priority,
      status,
      deliveryAddress: deliveryAddress.trim(),
      deliveryInstructions: deliveryInstructions.trim(),
      notes: notes.trim(),
      discountInr: Math.max(0, Number(discountStr) || 0),
      deliveryChargeInr: Math.max(0, Number(deliveryChargeStr) || 0),
      serviceChargeInr: Math.max(0, Number(serviceChargeStr) || 0),
      items: lines.map((l) => ({
        menuItemId: l.menuItemId,
        itemName: l.itemName,
        variantName: l.variantName,
        addonsJson: l.addonsJson,
        quantity: l.quantity,
        unitPriceInr: roundInr(Math.max(0, Number(l.unitPriceInr) || 0)),
        specialInstructions: l.specialInstructions.trim(),
        kitchenStatus: l.kitchenStatus,
      })),
    });
  }

  return (
    <ModalDialog
      open={Boolean(order)}
      onClose={onClose}
      title={`Edit Order ${order.orderNumber}`}
      subtitle="Modify guest details, table assignment, order items, status, or charges. Taxes and totals recalculate automatically."
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        {formError && (
          <div className="px-3.5 py-2.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs font-medium text-red-700 dark:text-red-300">
            {formError}
          </div>
        )}

        {/* Guest & Order Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Guest Name *
            </span>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Aarav Sharma"
              required
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Phone Number
            </span>
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-600/30 focus:border-amber-600"
            />
          </label>

          <div>
            <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Order Status
            </span>
            <CustomSelect
              value={status}
              onChange={(val) => setStatus(val as OrderStatusKey)}
              options={statusOptions}
              ariaLabel="Edit order status"
              testId="edit-order-status-select"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Order Type
            </span>
            <CustomSelect
              value={orderType}
              onChange={(val) => setOrderType(val as OrderRecord['orderType'])}
              options={ORDER_TYPE_EDIT_OPTIONS}
              ariaLabel="Edit order type"
              testId="edit-order-type-select"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Assigned Table
            </span>
            <CustomSelect
              value={tableIdStr}
              onChange={setTableIdStr}
              options={tableOptions}
              ariaLabel="Assign table"
              testId="edit-order-table-select"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Priority
            </span>
            <CustomSelect
              value={priority}
              onChange={(val) => setPriority(val as OrderRecord['priority'])}
              options={PRIORITY_OPTIONS}
              ariaLabel="Edit order priority"
              testId="edit-order-priority-select"
            />
          </div>
        </div>

        {/* Order Items Editor */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              Order Items ({lines.reduce((s, l) => s + l.quantity, 0)} qty)
            </h4>
          </div>

          {/* Existing Items List */}
          <div className="border border-stone-200 dark:border-stone-800 rounded-xl divide-y divide-stone-100 dark:divide-stone-800">
            {lines.length === 0 ? (
              <div className="p-4 text-center text-xs text-stone-500 dark:text-stone-400">
                No items left. Add at least one dish below before saving.
              </div>
            ) : (
              lines.map((line) => {
                const addonsUnit = line.addonsJson.reduce((s, a) => s + (Number(a.price) || 0), 0);
                const lineTotal = roundInr((line.unitPriceInr + addonsUnit) * line.quantity);
                return (
                  <div key={line.uid} className="p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
                          {line.itemName}
                          {line.variantName && (
                            <span className="ml-1.5 text-xs text-stone-500">({line.variantName})</span>
                          )}
                        </div>
                        <div className="text-xs text-stone-500 dark:text-stone-400 font-mono-num">
                          {formatInr(line.unitPriceInr)} each
                          {addonsUnit > 0 ? ` + ${formatInr(addonsUnit)} add-ons` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="inline-flex items-center rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900">
                          <button
                            type="button"
                            onClick={() => updateLineQty(line.uid, -1)}
                            aria-label={`Decrease quantity of ${line.itemName}`}
                            className="p-1.5 text-stone-600 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 rounded-l-lg"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2.5 text-xs font-bold font-mono-num text-stone-900 dark:text-stone-100">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateLineQty(line.uid, 1)}
                            aria-label={`Increase quantity of ${line.itemName}`}
                            className="p-1.5 text-stone-600 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 rounded-r-lg"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <span className="w-20 text-right text-sm font-semibold font-mono-num text-stone-900 dark:text-stone-100">
                          {formatInr(lineTotal)}
                        </span>

                        <button
                          type="button"
                          onClick={() => removeLine(line.uid)}
                          aria-label={`Remove ${line.itemName}`}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={line.specialInstructions}
                      onChange={(e) =>
                        updateLineField(line.uid, { specialInstructions: e.target.value })
                      }
                      placeholder="Kitchen instruction (e.g. less spicy, no onion)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 text-xs text-stone-700 dark:text-stone-200 focus:outline-none focus:border-amber-600"
                    />
                  </div>
                );
              })
            )}
          </div>

          {/* Quick Add Dish from Live Menu */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 p-3.5 space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Search menu catalog to add dishes..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-600"
              />
            </div>
            {filteredMenuDishes.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {filteredMenuDishes.map((dish) => {
                  const price =
                    dish.effectivePriceInr ??
                    (dish.offerPriceInr && dish.offerPriceInr < dish.priceInr
                      ? dish.offerPriceInr
                      : dish.priceInr);
                  return (
                    <button
                      key={dish.id}
                      type="button"
                      onClick={() => addDishToOrder(dish)}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-[#181F26] border border-stone-200/80 dark:border-stone-800 hover:border-amber-600 dark:hover:border-amber-500 text-left transition-colors"
                    >
                      <span className="text-xs font-medium text-stone-800 dark:text-stone-200 truncate">
                        {dish.name}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold font-mono-num text-amber-700 dark:text-amber-400 shrink-0">
                        {formatInr(price)}
                        <Plus className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-stone-500 dark:text-stone-400 text-center py-2">
                No matching menu dishes found.
              </div>
            )}
          </div>
        </div>

        {/* Charges & Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block">
            <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              Discount (₹)
            </span>
            <input
              type="number"
              min="0"
              step="1"
              value={discountStr}
              onChange={(e) => setDiscountStr(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-600"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              Delivery Charge (₹)
            </span>
            <input
              type="number"
              min="0"
              step="1"
              value={deliveryChargeStr}
              onChange={(e) => setDeliveryChargeStr(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-600"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
              Service Charge (₹)
            </span>
            <input
              type="number"
              min="0"
              step="1"
              value={serviceChargeStr}
              onChange={(e) => setServiceChargeStr(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm font-mono-num text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-600"
            />
          </label>
        </div>

        {(orderType === 'delivery' || deliveryAddress) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Delivery Address
              </span>
              <input
                type="text"
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Street, building, landmark"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-600"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Delivery Instructions
              </span>
              <input
                type="text"
                value={deliveryInstructions}
                onChange={(e) => setDeliveryInstructions(e.target.value)}
                placeholder="Ring bell, leave at gate"
                className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-600"
              />
            </label>
          </div>
        )}

        <label className="block">
          <span className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
            Order Notes
          </span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Special requests, allergy alerts, or billing notes..."
            className="w-full px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-600 resize-none"
          />
        </label>

        {/* Live Recalculated Total Preview */}
        <div className="rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200 dark:border-stone-800 p-4 space-y-1.5 text-xs">
          <div className="flex justify-between text-stone-600 dark:text-stone-400">
            <span>Subtotal</span>
            <span className="font-mono-num font-medium">{formatInr(totals.subtotalInr)}</span>
          </div>
          {totals.discountInr > 0 && (
            <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
              <span>Discount</span>
              <span className="font-mono-num font-medium">-{formatInr(totals.discountInr)}</span>
            </div>
          )}
          <div className="flex justify-between text-stone-600 dark:text-stone-400">
            <span>
              {taxInclusive ? `Includes GST (${taxRatePercent}%)` : `GST (${taxRatePercent}%)`}
            </span>
            <span className="font-mono-num font-medium">
              {taxInclusive ? formatInr(totals.taxInr) : `+${formatInr(totals.taxInr)}`}
            </span>
          </div>
          {(totals.deliveryChargeInr > 0 || totals.serviceChargeInr > 0) && (
            <div className="flex justify-between text-stone-600 dark:text-stone-400">
              <span>Delivery & Service Charges</span>
              <span className="font-mono-num font-medium">
                {formatInr(totals.deliveryChargeInr + totals.serviceChargeInr)}
              </span>
            </div>
          )}
          <div className="pt-2 mt-1 border-t border-stone-200 dark:border-stone-700 flex items-center justify-between text-sm font-bold text-stone-900 dark:text-stone-100">
            <span>Updated Grand Total</span>
            <span className="font-mono-num text-base">{formatInr(totals.totalInr)}</span>
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="sticky -bottom-6 -mx-6 px-6 py-3.5 bg-white/95 dark:bg-[#181F26]/95 backdrop-blur-sm border-t border-stone-200 dark:border-stone-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            data-testid="save-order-edit-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

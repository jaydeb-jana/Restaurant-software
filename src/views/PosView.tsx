import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Minus,
  Printer,
  PauseCircle,
  PlayCircle,
  ArrowRightLeft,
  CreditCard,
  Search,
  RotateCcw,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  formatAddonPriceLabel,
  resolveDishCardPricing,
  resolveVariantSellingPricing,
} from '../lib/menu-variants';
import { calculateOrderTotals, formatInr } from '../lib/restaurant-engine';
import { canCollectOrderPayment, formatPaymentStatusLabel } from '../lib/orders-helpers';
import { useAppStore } from '../store/useAppStore';
import {
  DataPanel,
  DietaryMark,
  DishImage,
  EmptyState,
  ModalDialog,
  PageHeader,
} from '../components/ui/Primitives';
import { SkeletonCardGrid, SkeletonTable } from '../components/ui/Skeletons';
import { CustomSelect } from '../components/ui/CustomSelect';
import {
  PaymentPreviewModal,
  type PaymentPreviewSuccessPayload,
} from '../components/integrations/PaymentPreviewModal';
import {
  mapGatewayMethodToPaymentMethod,
  resolveActiveOnlineGateway,
} from '../lib/payment-gateways';
import { userHasPermission } from '../lib/team-roles';
import type {
  Branch,
  CouponRecord,
  CustomerRecord,
  DiningTable,
  MenuCategory,
  MenuItem,
  OrderRecord,
  Tenant,
} from '../types/restaurant';

interface CartLine {
  key: string;
  menuItem: MenuItem;
  variantName: string;
  variantDeltaInr: number;
  addons: Array<{ name: string; price: number }>;
  quantity: number;
  specialInstructions: string;
}

export function PosView({
  tenant,
  branches,
  userRole = 'owner',
  userPermissions,
}: {
  tenant?: Tenant;
  branches: Branch[];
  userRole?: string;
  userPermissions?: string[] | null;
}) {
  const navigate = useNavigate();
  const { tab: routeTab } = useParams<{ tab?: string }>();
  const queryClient = useQueryClient();
  const { activeTenantId, activeBranchId, addToast } = useAppStore();
  const effectiveBranchId = activeBranchId || branches[0]?.id || 1;
  const canCollectPayment = userHasPermission(userRole, userPermissions, 'payments:collect');
  const canRefund = userHasPermission(userRole, userPermissions, 'payments:refund');

  const tab: 'terminal' | 'active_orders' =
    routeTab === 'orders' || routeTab === 'active_orders' ? 'active_orders' : 'terminal';

  function setTab(next: 'terminal' | 'active_orders') {
    if (next === tab) return;
    navigate(next === 'active_orders' ? '/pos/orders' : '/pos');
  }
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<number | 'all'>('all');
  const [menuSearch, setMenuSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [couponCode, setCouponCode] = useState('');
  const [loyaltyPts, setLoyaltyPts] = useState(0);
  const [manualDiscount, setManualDiscount] = useState(0);
  const [orderNotes, setOrderNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<
    'online' | 'upi' | 'cash' | 'card' | 'pay_later'
  >('upi');
  const [onlinePayModalOpen, setOnlinePayModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const activeGatewayMeta = useMemo(
    () => resolveActiveOnlineGateway(tenant?.socialLinksJson),
    [tenant?.socialLinksJson]
  );

  // Modals
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [selVariant, setSelVariant] = useState('');
  const [selAddons, setSelAddons] = useState<string[]>([]);
  const [selNotes, setSelNotes] = useState('');

  const [receiptOrder, setReceiptOrder] = useState<OrderRecord | null>(null);
  const [settleOrder, setSettleOrder] = useState<OrderRecord | null>(null);
  const [settleMethod, setSettleMethod] = useState<'upi' | 'cash' | 'card'>('upi');
  const [settleAmount, setSettleAmount] = useState('');
  const [transferOrder, setTransferOrder] = useState<OrderRecord | null>(null);
  const [transferTargetTableId, setTransferTargetTableId] = useState<number | ''>('');

  const { data: menuData, isLoading: menuLoading } = useQuery<{
    categories: MenuCategory[];
    items: MenuItem[];
  }>({
    queryKey: ['menu', activeTenantId],
    queryFn: () => apiFetch('/api/menu'),
  });

  const { data: tables = [] } = useQuery<DiningTable[]>({
    queryKey: ['tables', activeTenantId, effectiveBranchId],
    queryFn: () => apiFetch(`/api/tables?branchId=${effectiveBranchId}`),
  });

  const { data: ordersList = [], isLoading: ordersLoading } = useQuery<OrderRecord[]>({
    queryKey: ['orders', activeTenantId, activeBranchId],
    queryFn: () =>
      apiFetch(`/api/orders${activeBranchId ? `?branchId=${activeBranchId}` : ''}`),
  });

  const { data: crmData } = useQuery<{
    customers: CustomerRecord[];
    coupons: CouponRecord[];
  }>({
    queryKey: ['crm', activeTenantId],
    queryFn: () => apiFetch('/api/crm'),
  });

  const selectedCustomer = useMemo(
    () => (crmData?.customers || []).find((c) => c.id === selectedCustomerId) || null,
    [crmData?.customers, selectedCustomerId]
  );

  const matchedCoupon = useMemo(() => {
    const code = couponCode.trim().toUpperCase();
    if (!code) return null;
    return (crmData?.coupons || []).find((c) => c.code === code) || null;
  }, [crmData?.coupons, couponCode]);

  const activeCategories = useMemo(
    () => (menuData?.categories || []).filter((c) => c.isActive !== false),
    [menuData?.categories]
  );

  const filteredMenu = useMemo(() => {
    const activeCatIds = new Set(activeCategories.map((c) => c.id));
    return (menuData?.items || []).filter((item) => {
      if (item.availabilityStatus === 'hidden') return false;
      if (!activeCatIds.has(item.categoryId)) return false;
      if (categoryFilter !== 'all' && item.categoryId !== categoryFilter) return false;
      if (menuSearch.trim() && !item.name.toLowerCase().includes(menuSearch.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [menuData?.items, activeCategories, categoryFilter, menuSearch]);

  const effectivePrice = (item: MenuItem) => {
    const override = item.branchPricesJson?.[String(effectiveBranchId)];
    return typeof override === 'number' ? override : item.priceInr;
  };

  const resolveCartLineBase = (line: CartLine) => {
    const matchedVariant = line.variantName
      ? (line.menuItem.variantsJson || []).find((v) => v.name === line.variantName)
      : (line.menuItem.variantsJson || [])[0];
    return resolveVariantSellingPricing(
      effectivePrice(line.menuItem),
      matchedVariant || null,
      line.menuItem.offerPriceInr
    ).sellingPriceInr;
  };

  const pricing = useMemo(() => {
    return calculateOrderTotals({
      items: cart.map((c) => ({
        unitPriceInr: resolveCartLineBase(c),
        variantDeltaInr: 0,
        addonsTotalInr: c.addons.reduce((s, a) => s + a.price, 0),
        quantity: c.quantity,
      })),
      orderType,
      taxRatePercent: tenant?.taxRatePercent ?? 5,
      taxInclusive: Boolean(tenant?.socialLinksJson?.taxInclusive),
      serviceChargePercent: tenant?.serviceChargePercent ?? 5,
      deliveryChargeInr: tenant?.deliveryChargeInr ?? 45,
      coupon: matchedCoupon
        ? {
            discountType: matchedCoupon.discountType,
            discountValue: matchedCoupon.discountValue,
            minOrderInr: matchedCoupon.minOrderInr,
            maxOrderInr: matchedCoupon.maxOrderInr ?? null,
            maxDiscountInr: matchedCoupon.maxDiscountInr,
            isActive: matchedCoupon.isActive,
            usageLimit: matchedCoupon.usageLimit,
            usageCount: matchedCoupon.usageCount,
            perUserLimit: matchedCoupon.perUserLimit ?? 0,
            rewardMode: matchedCoupon.rewardMode ?? 'direct_discount',
            expiresAt: matchedCoupon.expiresAt,
          }
        : null,
      loyaltyPointsToRedeem: 0,
      loyaltyRedeemValueInr: tenant?.loyaltyRedeemValueInr ?? 1,
      manualDiscountInr: manualDiscount,
    });
  }, [cart, orderType, tenant, matchedCoupon, selectedCustomer, loyaltyPts, manualDiscount, effectiveBranchId]);

  function openCustomize(item: MenuItem) {
    if (item.availabilityStatus !== 'available') {
      addToast({ type: 'error', title: `${item.name} is currently unavailable` });
      return;
    }
    if ((item.variantsJson || []).length <= 1 && (item.addonsJson || []).length === 0) {
      addToCart(item, item.variantsJson?.[0]?.name || '', item.variantsJson?.[0]?.priceDelta || 0, [], '');
      return;
    }
    setCustomizingItem(item);
    setSelVariant(item.variantsJson?.[0]?.name || '');
    setSelAddons([]);
    setSelNotes('');
  }

  function addToCart(
    item: MenuItem,
    variantName: string,
    variantDeltaInr: number,
    addons: Array<{ name: string; price: number }>,
    specialInstructions: string
  ) {
    const key = `${item.id}|${variantName}|${addons.map((a) => a.name).sort().join(',')}|${specialInstructions}`;
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        { key, menuItem: item, variantName, variantDeltaInr, addons, quantity: 1, specialInstructions },
      ];
    });
    setCustomizingItem(null);
  }

  function updateQty(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  }

  async function createPosOrderOnServer(
    holdOrder: boolean,
    onlinePaymentResult?: PaymentPreviewSuccessPayload
  ) {
    setSubmitting(true);
    try {
      const paymentPayload = holdOrder
        ? undefined
        : onlinePaymentResult
        ? {
            method: mapGatewayMethodToPaymentMethod(onlinePaymentResult.method),
            amountInr: pricing.totalInr,
            referenceNo: onlinePaymentResult.referenceId,
          }
        : paymentMethod !== 'pay_later' && paymentMethod !== 'online'
        ? { method: paymentMethod, amountInr: pricing.totalInr }
        : undefined;

      const created = await apiFetch<OrderRecord>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          branchId: effectiveBranchId,
          orderType,
          tableId: orderType === 'dine_in' ? selectedTableId : null,
          customerId: selectedCustomerId,
          customerName: customerName.trim() || selectedCustomer?.fullName || 'Walk-in Guest',
          customerPhone: customerPhone.trim() || selectedCustomer?.phone || '',
          deliveryAddress: deliveryAddress.trim(),
          couponCode: couponCode.trim() || undefined,
          loyaltyPointsToRedeem: 0,
          manualDiscountInr: manualDiscount,
          notes: orderNotes.trim(),
          holdOrder,
          payment: paymentPayload,
          items: cart.map((c) => ({
            menuItemId: c.menuItem.id,
            variantName: c.variantName,
            addonNames: c.addons.map((a) => a.name),
            quantity: c.quantity,
            specialInstructions: c.specialInstructions,
          })),
        }),
      });

      setCart([]);
      setCouponCode('');
      setLoyaltyPts(0);
      setManualDiscount(0);
      setOrderNotes('');
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      addToast({
        type: 'success',
        title: holdOrder
          ? `Order ${created.orderNumber} placed on hold`
          : `Order ${created.orderNumber} sent to kitchen`,
        description: onlinePaymentResult
          ? `Paid ${formatInr(created.totalInr)} online (${onlinePaymentResult.providerLabel})`
          : `Total ${formatInr(created.totalInr)}`,
      });
      if (!holdOrder && !onlinePaymentResult) {
        setReceiptOrder(created);
      }
      return created;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitOrder(holdOrder = false) {
    if (cart.length === 0) {
      addToast({ type: 'error', title: 'Add at least one menu item to place an order' });
      return;
    }
    if (orderType === 'dine_in' && !selectedTableId) {
      addToast({ type: 'error', title: 'Select a dining table for dine-in orders' });
      return;
    }
    if (orderType === 'delivery' && !deliveryAddress.trim()) {
      addToast({ type: 'error', title: 'Delivery address is required for delivery orders' });
      return;
    }

    if (!holdOrder && paymentMethod === 'online') {
      setOnlinePayModalOpen(true);
      return;
    }

    try {
      await createPosOrderOnServer(holdOrder);
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Could not create order',
        description: err instanceof Error ? err.message : 'Please verify order details.',
      });
    }
  }

  async function handleCollectPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!settleOrder) return;
    const amt = Number(settleAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      addToast({ type: 'error', title: 'Enter a valid payment amount' });
      return;
    }
    try {
      const updated = await apiFetch<OrderRecord>(`/api/orders/${settleOrder.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          method: settleMethod,
          amountInr: amt,
          completeOrder: false,
        }),
      });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      setSettleOrder(null);
      setReceiptOrder(updated);
      addToast({
        type: 'success',
        title: `Payment of ${formatInr(amt)} recorded`,
        description:
          updated.balanceDueInr <= 0
            ? `Order marked Paid · status remains ${updated.status}.`
            : `Balance remaining: ${formatInr(updated.balanceDueInr)}`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Payment failed',
        description: err instanceof Error ? err.message : '',
      });
    }
  }

  async function handleResumeOrder(orderId: number) {
    try {
      await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'new', note: 'Resumed from POS hold' }),
      });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      addToast({ type: 'success', title: 'Held order sent to kitchen' });
    } catch (err: unknown) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'Failed to resume' });
    }
  }

  async function handleTransferTable(e: React.FormEvent) {
    e.preventDefault();
    if (!transferOrder || !transferTargetTableId) return;
    try {
      await apiFetch(`/api/orders/${transferOrder.id}/transfer-table`, {
        method: 'POST',
        body: JSON.stringify({ targetTableId: Number(transferTargetTableId) }),
      });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['tables'] });
      setTransferOrder(null);
      addToast({ type: 'success', title: 'Order transferred to new table' });
    } catch (err: unknown) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'Transfer failed' });
    }
  }

  async function handleRefund(ord: OrderRecord) {
    try {
      await apiFetch(`/api/orders/${ord.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cashier authorized refund via POS' }),
      });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      addToast({ type: 'info', title: `Refund processed for ${ord.orderNumber}` });
    } catch (err: unknown) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'Refund denied' });
    }
  }

  const activeOrdersCount = ordersList.filter((o) =>
    ['new', 'accepted', 'preparing', 'ready', 'served', 'held'].includes(o.status)
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Point of Sale (POS)"
        description="Fast dine-in, takeaway, and delivery billing with split payments, table transfers, and GST invoicing."
        actions={
          <div className="flex items-center p-1 bg-stone-200/70 dark:bg-stone-800 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('terminal')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'terminal'
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Billing Terminal
            </button>
            <button
              type="button"
              onClick={() => setTab('active_orders')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'active_orders'
                  ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              Active & Held Orders ({activeOrdersCount})
            </button>
          </div>
        }
      />

      {tab === 'terminal' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Menu Catalog Picker */}
          <div className="xl:col-span-7 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder="Search dishes..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] focus:outline-none focus:ring-2 focus:ring-amber-700/30"
                />
              </div>
              <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    categoryFilter === 'all'
                      ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                      : 'bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                  }`}
                >
                  All Items
                </button>
                {activeCategories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategoryFilter(c.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      categoryFilter === c.id
                        ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                        : 'bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            {menuLoading ? (
              <SkeletonCardGrid count={6} variant="media" columnsClass="grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredMenu.map((item) => {
                  const unavailable = item.availabilityStatus !== 'available';
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={unavailable}
                      onClick={() => openCustomize(item)}
                      className={`text-left bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden transition-transform hover:-translate-y-0.5 flex flex-col ${
                        unavailable ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                      }`}
                    >
                      <DishImage src={item.imageUrl} alt={item.name} className="w-full h-32" />
                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <DietaryMark type={item.dietaryType} />
                            {unavailable && (
                              <span className="text-[11px] font-semibold text-red-700 dark:text-red-400">
                                {item.availabilityStatus.replace(/_/g, ' ')}
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                            {item.name}
                          </h3>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                          {(() => {
                            const cardPricing = resolveDishCardPricing(
                              effectivePrice(item),
                              item.variantsJson,
                              item.offerPriceInr
                            );
                            return (
                              <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
                                {cardPricing.hasOffer && cardPricing.originalDisplay && (
                                  <span className="font-mono-num text-[11px] text-stone-400 line-through">
                                    {cardPricing.originalDisplay}
                                  </span>
                                )}
                                <span
                                  className={`font-mono-num text-sm font-bold truncate ${
                                    cardPricing.hasOffer
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-stone-900 dark:text-stone-100'
                                  }`}
                                >
                                  {cardPricing.sellingDisplay}
                                </span>
                                {cardPricing.hasOffer && cardPricing.maxDiscountPercent > 0 && (
                                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                                    {cardPricing.maxDiscountPercent}% OFF
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                          <span className="text-xs font-medium text-amber-700 dark:text-amber-400 shrink-0">
                            {unavailable
                              ? 'Unavailable'
                              : (item.variantsJson || []).length > 1
                              ? `${item.variantsJson.length} prices`
                              : '+ Add'}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right 5 cols: Active Ticket & Settlement */}
          <DataPanel
            title="Current Ticket"
            subtitle={`GST ${tenant?.taxRatePercent ?? 5}%${tenant?.socialLinksJson?.taxInclusive ? ' (Included)' : ''} · Service Charge ${tenant?.serviceChargePercent ?? 5}%`}
            className="xl:col-span-5 xl:sticky xl:top-20"
          >
            <div className="space-y-4">
              {/* Order Type Segmented Control */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 dark:bg-stone-900 rounded-lg">
                {(
                  [
                    { id: 'dine_in', label: 'Dine-In' },
                    { id: 'takeaway', label: 'Takeaway' },
                    { id: 'delivery', label: 'Delivery' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setOrderType(t.id)}
                    className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                      orderType === t.id
                        ? 'bg-white dark:bg-[#181F26] text-stone-900 dark:text-stone-100 shadow-sm'
                        : 'text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Table & Customer Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {orderType === 'dine_in' && (
                  <div>
                    <label htmlFor="pos-table" className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                      Dining Table
                    </label>
                    <CustomSelect
                      id="pos-table"
                      ariaLabel="Dining Table"
                      size="sm"
                      value={selectedTableId ? String(selectedTableId) : ''}
                      onChange={(val) => setSelectedTableId(val ? Number(val) : null)}
                      placeholder="Select Table..."
                      options={[
                        { value: '', label: 'Select Table...' },
                        ...tables.map((tbl) => ({
                          value: String(tbl.id),
                          label: `${tbl.tableNumber} (${tbl.zone} · ${tbl.status.replace(/_/g, ' ')})`,
                        })),
                      ]}
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="pos-customer" className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    CRM Customer (Optional)
                  </label>
                  <CustomSelect
                    id="pos-customer"
                    ariaLabel="CRM Customer"
                    size="sm"
                    value={selectedCustomerId ? String(selectedCustomerId) : ''}
                    onChange={(val) => {
                      const id = val ? Number(val) : null;
                      setSelectedCustomerId(id);
                      const found = (crmData?.customers || []).find((c) => c.id === id);
                      if (found) {
                        setCustomerName(found.fullName);
                        setCustomerPhone(found.phone);
                      }
                    }}
                    placeholder="Walk-in Guest"
                    options={[
                      { value: '', label: 'Walk-in Guest' },
                      ...(crmData?.customers || []).map((c) => ({
                        value: String(c.id),
                        label: c.phone ? `${c.fullName} · ${c.phone}` : c.fullName,
                      })),
                    ]}
                  />
                </div>

                <div>
                  <label htmlFor="pos-guest-name" className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Guest Name
                  </label>
                  <input
                    id="pos-guest-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Walk-in Guest"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label htmlFor="pos-guest-phone" className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Phone
                  </label>
                  <input
                    id="pos-guest-phone"
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                </div>
              </div>

              {orderType === 'delivery' && (
                <div>
                  <label htmlFor="pos-delivery-addr" className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                    Delivery Address
                  </label>
                  <input
                    id="pos-delivery-addr"
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Flat / Street / Landmark"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                </div>
              )}

              {/* Cart Items */}
              <div className="border-t border-b border-stone-200 dark:border-stone-800 py-3 max-h-60 overflow-y-auto divide-y divide-stone-100 dark:divide-stone-800">
                {cart.length === 0 ? (
                  <p className="text-xs text-stone-500 text-center py-6">
                    Tap items from the menu to start building a ticket.
                  </p>
                ) : (
                  cart.map((line) => {
                    const unit =
                      resolveCartLineBase(line) +
                      line.addons.reduce((s, a) => s + a.price, 0);
                    return (
                      <div key={line.key} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-stone-900 dark:text-stone-100">
                            {line.menuItem.name}
                          </div>
                          <div className="text-xs text-stone-500">
                            {line.variantName}
                            {line.addons.length > 0 && ` · +${line.addons.map((a) => a.name).join(', ')}`}
                          </div>
                          {line.specialInstructions && (
                            <div className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                              Note: {line.specialInstructions}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="flex items-center border border-stone-200 dark:border-stone-700 rounded-md">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${line.menuItem.name}`}
                              onClick={() => updateQty(line.key, -1)}
                              className="p-1 text-stone-600 hover:bg-stone-100 dark:hover:bg-stone-800"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-2 text-xs font-mono-num font-semibold">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${line.menuItem.name}`}
                              onClick={() => updateQty(line.key, 1)}
                              className="p-1 text-stone-600 hover:bg-stone-100 dark:hover:bg-stone-800"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="font-mono-num text-xs font-semibold w-16 text-right">
                            {formatInr(unit * line.quantity)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Coupon, Discount & Notes */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="pos-coupon" className="block text-[11px] font-medium text-stone-500 mb-1">
                    Coupon Code
                  </label>
                  <input
                    id="pos-coupon"
                    type="text"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    placeholder="WELCOME15 / FLAT100"
                    className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                </div>
                <div>
                  <label htmlFor="pos-discount" className="block text-[11px] font-medium text-stone-500 mb-1">
                    Manual Discount (₹)
                  </label>
                  <input
                    id="pos-discount"
                    type="number"
                    min={0}
                    value={manualDiscount}
                    onChange={(e) => setManualDiscount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                  />
                </div>
              </div>

              <input
                type="text"
                value={orderNotes}
                onChange={(e) => setOrderNotes(e.target.value)}
                placeholder="Kitchen / billing notes..."
                className="w-full px-3 py-2 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
              />

              {/* Pricing Breakdown */}
              <div className="space-y-1.5 text-xs pt-2 border-t border-stone-200 dark:border-stone-800">
                <div className="flex justify-between text-stone-600 dark:text-stone-400">
                  <span>Subtotal</span>
                  <span className="font-mono-num">{formatInr(pricing.subtotalInr)}</span>
                </div>
                {pricing.totalDiscountInr > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Discount {matchedCoupon ? `(${matchedCoupon.code})` : ''}</span>
                    <span className="font-mono-num">−{formatInr(pricing.totalDiscountInr)}</span>
                  </div>
                )}
                {(pricing.couponCashbackInr || 0) > 0 && (
                  <div className="flex justify-between text-sky-700 dark:text-sky-400 font-medium">
                    <span>Wallet Cashback {matchedCoupon ? `(${matchedCoupon.code})` : ''}</span>
                    <span className="font-mono-num">+{formatInr(pricing.couponCashbackInr || 0)}</span>
                  </div>
                )}
                {pricing.serviceChargeInr > 0 && (
                  <div className="flex justify-between text-stone-600 dark:text-stone-400">
                    <span>Service Charge ({tenant?.serviceChargePercent ?? 5}%)</span>
                    <span className="font-mono-num">{formatInr(pricing.serviceChargeInr)}</span>
                  </div>
                )}
                {pricing.deliveryChargeInr > 0 && (
                  <div className="flex justify-between text-stone-600 dark:text-stone-400">
                    <span>Delivery Charge</span>
                    <span className="font-mono-num">{formatInr(pricing.deliveryChargeInr)}</span>
                  </div>
                )}
                <div className="flex justify-between text-stone-600 dark:text-stone-400">
                  <span>
                    {tenant?.socialLinksJson?.taxInclusive ? 'Included GST' : 'GST'} ({tenant?.taxRatePercent ?? 5}%)
                  </span>
                  <span className="font-mono-num">{formatInr(pricing.taxInr)}</span>
                </div>
                <div className="flex justify-between text-base font-bold text-stone-900 dark:text-stone-100 pt-2 border-t border-stone-200 dark:border-stone-800">
                  <span>Payable Total</span>
                  <span className="font-mono-num">{formatInr(pricing.totalInr)}</span>
                </div>
              </div>

              {/* Settlement Method */}
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {(
                  [
                    { id: 'online', label: 'Online' },
                    { id: 'upi', label: 'UPI' },
                    { id: 'cash', label: 'Cash' },
                    { id: 'card', label: 'Card' },
                    { id: 'pay_later', label: 'Later' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={`pos-pay-method-${m.id}`}
                    onClick={() => setPaymentMethod(m.id)}
                    className={`py-2 px-1 rounded-lg text-xs font-semibold border transition-colors ${
                      paymentMethod === m.id
                        ? m.id === 'online'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-amber-700 bg-amber-700 text-white'
                        : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800/70'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {paymentMethod === 'online' && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center justify-between gap-2 px-0.5">
                  <span className="truncate">Gateway: {activeGatewayMeta.label}</span>
                  <span className="text-stone-400 shrink-0">Preview Mode</span>
                </p>
              )}

              {/* Submit Buttons */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={submitting || cart.length === 0}
                  onClick={() => handleSubmitOrder(true)}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40"
                >
                  <PauseCircle className="w-3.5 h-3.5" />
                  Hold
                </button>
                <button
                  type="button"
                  disabled={submitting || cart.length === 0}
                  onClick={() => handleSubmitOrder(false)}
                  data-testid="pos-submit-order-btn"
                  className={`col-span-2 py-2.5 px-4 rounded-lg text-white text-xs font-semibold transition-colors disabled:opacity-40 ${
                    paymentMethod === 'online'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-amber-700 hover:bg-amber-800'
                  }`}
                >
                  {submitting
                    ? 'Submitting...'
                    : paymentMethod === 'pay_later'
                    ? 'Send KOT to Kitchen'
                    : paymentMethod === 'online'
                    ? `Pay ${formatInr(pricing.totalInr)} Online & Send KOT`
                    : `Charge ${formatInr(pricing.totalInr)} & Send KOT`}
                </button>
              </div>
            </div>
          </DataPanel>
        </div>
      ) : (
        /* Active, Held & Completed Orders Management */
        <DataPanel
          title="Order Register & Settlement"
          subtitle="Collect split/full payments, resume held tickets, transfer tables, print GST receipts, or issue refunds"
          noPadding
        >
          {ordersLoading ? (
            <div className="p-5">
              <SkeletonTable rows={5} bare />
            </div>
          ) : ordersList.length === 0 ? (
            <EmptyState
              title="No orders yet"
              description="Switch to the Billing Terminal or scan a Table QR Code to create your first order."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 text-xs text-stone-500">
                    <th className="py-3 px-5 font-medium">Order #</th>
                    <th className="py-3 px-4 font-medium">Guest / Table</th>
                    <th className="py-3 px-4 font-medium">Items</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Total / Due</th>
                    <th className="py-3 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800 text-sm">
                  {ordersList.map((ord) => (
                    <tr key={ord.id} className="hover:bg-stone-50 dark:hover:bg-stone-900/40">
                      <td className="py-3.5 px-5 align-top">
                        <div className="font-mono-num font-semibold">{ord.orderNumber}</div>
                        <div className="text-xs text-stone-500 capitalize">
                          {ord.orderType.replace(/_/g, ' ')}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="font-medium">{ord.customerName}</div>
                        <div className="text-xs text-stone-500">
                          {ord.tableNumber ? `Table ${ord.tableNumber}` : ord.customerPhone || 'Counter'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top text-xs text-stone-600 dark:text-stone-400 max-w-xs">
                        {ord.items.map((i) => `${i.quantity}x ${i.itemName}`).join(', ')}
                      </td>
                      <td className="py-3.5 px-4 align-top text-xs">
                        <div className="font-semibold capitalize">{ord.status.replace(/_/g, ' ')}</div>
                        <div
                          className={
                            ord.paymentStatus === 'paid'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : ord.paymentStatus === 'refunded'
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {formatPaymentStatusLabel(ord.paymentStatus)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top text-right font-mono-num">
                        <div className="font-semibold">{formatInr(ord.totalInr)}</div>
                        {ord.balanceDueInr > 0 && ord.status !== 'cancelled' && (
                          <div className="text-xs text-amber-700 dark:text-amber-400">
                            Due {formatInr(ord.balanceDueInr)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-5 align-top text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {ord.status === 'held' && (
                            <button
                              type="button"
                              onClick={() => handleResumeOrder(ord.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-700 text-white text-xs font-medium hover:bg-amber-800"
                            >
                              <PlayCircle className="w-3.5 h-3.5" />
                              Resume
                            </button>
                          )}
                          {canCollectPayment && canCollectOrderPayment(ord) && (
                            <button
                              type="button"
                              onClick={() => {
                                setSettleOrder(ord);
                                setSettleAmount(String(ord.balanceDueInr));
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              Settle Bill
                            </button>
                          )}
                          {ord.tableId && ord.status !== 'completed' && ord.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={() => {
                                setTransferOrder(ord);
                                setTransferTargetTableId('');
                              }}
                              title="Transfer Table"
                              aria-label={`Transfer table for ${ord.orderNumber}`}
                              className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setReceiptOrder(ord)}
                            title="Print GST Invoice"
                            aria-label={`View receipt for ${ord.orderNumber}`}
                            className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {canRefund && ord.paymentStatus === 'paid' && (
                            <button
                              type="button"
                              onClick={() => handleRefund(ord)}
                              title="Refund Order"
                              aria-label={`Refund ${ord.orderNumber}`}
                              className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DataPanel>
      )}

      {/* Dish Customization Modal */}
      <ModalDialog
        open={Boolean(customizingItem)}
        onClose={() => setCustomizingItem(null)}
        title={customizingItem?.name || 'Customize Item'}
        subtitle={customizingItem?.description}
      >
        {customizingItem && (() => {
          const itemBase = effectivePrice(customizingItem);
          const selectedVariantObj = (customizingItem.variantsJson || []).find(
            (v) => v.name === selVariant
          );
          const selectedAddonsObjs = (customizingItem.addonsJson || []).filter((a) =>
            selAddons.includes(a.name)
          );
          const previewBase = resolveVariantSellingPricing(
            itemBase,
            selectedVariantObj || null,
            customizingItem.offerPriceInr
          ).sellingPriceInr;
          const previewUnitPrice =
            previewBase + selectedAddonsObjs.reduce((s, a) => s + a.price, 0);

          return (
            <div className="space-y-4">
              {(customizingItem.variantsJson || []).length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
                    Portion / Size
                  </div>
                  <div className="space-y-2">
                    {customizingItem.variantsJson.map((v) => {
                      const optionPricing = resolveVariantSellingPricing(itemBase, v);
                      return (
                        <label
                          key={v.name}
                          className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-colors ${
                            selVariant === v.name
                              ? 'border-amber-700 bg-amber-50/50 dark:bg-amber-950/20'
                              : 'border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          <span className="flex items-center gap-2 text-sm">
                            <input
                              type="radio"
                              name="variant"
                              checked={selVariant === v.name}
                              onChange={() => setSelVariant(v.name)}
                              className="accent-amber-700"
                            />
                            <span className="font-medium">{v.name}</span>
                          </span>
                          <span className="inline-flex items-baseline gap-1.5 font-mono-num text-xs font-semibold">
                            {optionPricing.hasOffer && (
                              <span className="text-stone-400 line-through font-normal">
                                {formatInr(optionPricing.originalPriceInr)}
                              </span>
                            )}
                            <span
                              className={
                                optionPricing.hasOffer
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-stone-900 dark:text-stone-100'
                              }
                            >
                              {formatInr(optionPricing.sellingPriceInr)}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {(customizingItem.addonsJson || []).length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-stone-700 dark:text-stone-300 mb-2">
                    Optional Add-Ons
                  </div>
                  <div className="space-y-2">
                    {customizingItem.addonsJson.map((a) => {
                      const isFree = !a.price || a.price <= 0;
                      return (
                        <label
                          key={a.name}
                          className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-colors ${
                            selAddons.includes(a.name)
                              ? 'border-amber-700 bg-amber-50/50 dark:bg-amber-950/20'
                              : 'border-stone-200 dark:border-stone-700'
                          }`}
                        >
                          <span className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={selAddons.includes(a.name)}
                              onChange={(e) =>
                                setSelAddons((prev) =>
                                  e.target.checked ? [...prev, a.name] : prev.filter((x) => x !== a.name)
                                )
                              }
                              className="accent-amber-700"
                            />
                            {a.name}
                          </span>
                          <span
                            className={`font-mono-num text-xs font-semibold ${
                              isFree
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-stone-700 dark:text-stone-300'
                            }`}
                          >
                            {formatAddonPriceLabel(a.price)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="pos-item-notes" className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1">
                  Special Preparation Instructions
                </label>
                <input
                  id="pos-item-notes"
                  type="text"
                  value={selNotes}
                  onChange={(e) => setSelNotes(e.target.value)}
                  placeholder="e.g. Less spicy, Jain prep, extra lemon"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  addToCart(
                    customizingItem,
                    selectedVariantObj?.name || '',
                    selectedVariantObj?.priceDelta || 0,
                    selectedAddonsObjs,
                    selNotes
                  );
                }}
                className="w-full py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold"
              >
                Add to Ticket · {formatInr(previewUnitPrice)}
              </button>
            </div>
          );
        })()}
      </ModalDialog>

      {/* Collect Payment / Split Settlement Modal */}
      <ModalDialog
        open={Boolean(settleOrder)}
        onClose={() => setSettleOrder(null)}
        title={`Settle ${settleOrder?.orderNumber || ''}`}
        subtitle={`Balance due: ${formatInr(settleOrder?.balanceDueInr || 0)} · Partial payments supported for bill splitting`}
      >
        {settleOrder && (
          <form onSubmit={handleCollectPayment} className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(['upi', 'cash', 'card'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSettleMethod(m)}
                  className={`py-2.5 rounded-lg text-xs font-semibold uppercase border ${
                    settleMethod === m
                      ? 'bg-amber-700 text-white border-amber-700'
                      : 'border-stone-200 dark:border-stone-700'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <div>
              <label htmlFor="settle-amount" className="block text-xs font-medium mb-1">
                Amount Received (₹)
              </label>
              <input
                id="settle-amount"
                type="number"
                step="0.01"
                required
                value={settleAmount}
                onChange={(e) => setSettleAmount(e.target.value)}
                className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold"
            >
              Confirm Settlement & Close Table
            </button>
          </form>
        )}
      </ModalDialog>

      {/* Transfer Table Modal */}
      <ModalDialog
        open={Boolean(transferOrder)}
        onClose={() => setTransferOrder(null)}
        title={`Transfer ${transferOrder?.orderNumber || ''}`}
        subtitle="Move active order to another dining table (previous table will auto-queue for cleaning)"
      >
        <form onSubmit={handleTransferTable} className="space-y-4">
          <CustomSelect
            ariaLabel="Destination dining table"
            value={transferTargetTableId === '' ? '' : String(transferTargetTableId)}
            onChange={(val) => setTransferTargetTableId(val ? Number(val) : '')}
            placeholder="Select destination table..."
            options={tables
              .filter((t) => t.id !== transferOrder?.tableId)
              .map((t) => ({
                value: String(t.id),
                label: `${t.tableNumber} (${t.zone} · ${t.status.replace(/_/g, ' ')})`,
              }))}
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold"
          >
            Confirm Table Transfer
          </button>
        </form>
      </ModalDialog>

      {/* Printable GST Tax Invoice Modal */}
      <ModalDialog
        open={Boolean(receiptOrder)}
        onClose={() => setReceiptOrder(null)}
        title="Tax Invoice / Receipt"
        subtitle={receiptOrder?.orderNumber}
      >
        {receiptOrder && (
          <div className="space-y-4 text-sm">
            <div className="text-center border-b border-dashed border-stone-300 dark:border-stone-700 pb-4">
              {tenant?.logoUrl && (
                <img
                  src={tenant.logoUrl}
                  alt={tenant.name}
                  className="w-12 h-12 rounded-lg object-contain mx-auto mb-2 bg-white border border-stone-200 p-1"
                />
              )}
              <div className="font-display font-bold text-lg">{tenant?.name}</div>
              <div className="text-xs text-stone-500 mt-0.5">{tenant?.address}</div>
              {tenant?.gstin && (
                <div className="text-xs font-mono-num text-stone-500 mt-0.5">
                  GSTIN: {tenant.gstin}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>Invoice: <span className="font-mono-num font-semibold">{receiptOrder.orderNumber}</span></div>
              <div className="text-right">Date: {new Date(receiptOrder.createdAt).toLocaleString('en-IN')}</div>
              <div>Guest: {receiptOrder.customerName}</div>
              <div className="text-right capitalize">
                {receiptOrder.tableNumber ? `Table ${receiptOrder.tableNumber}` : receiptOrder.orderType.replace(/_/g, ' ')}
              </div>
            </div>
            <div className="border-t border-b border-dashed border-stone-300 dark:border-stone-700 py-3 space-y-2">
              {receiptOrder.items.map((item) => (
                <div key={item.id} className="flex justify-between text-xs">
                  <span>
                    {item.quantity} × {item.itemName} {item.variantName ? `(${item.variantName})` : ''}
                  </span>
                  <span className="font-mono-num">{formatInr(item.lineTotalInr)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono-num">{formatInr(receiptOrder.subtotalInr)}</span>
              </div>
              {receiptOrder.discountInr > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono-num">−{formatInr(receiptOrder.discountInr)}</span>
                </div>
              )}
              {receiptOrder.serviceChargeInr > 0 && (
                <div className="flex justify-between">
                  <span>Service Charge</span>
                  <span className="font-mono-num">{formatInr(receiptOrder.serviceChargeInr)}</span>
                </div>
              )}
              {receiptOrder.deliveryChargeInr > 0 && (
                <div className="flex justify-between">
                  <span>Delivery Charge</span>
                  <span className="font-mono-num">{formatInr(receiptOrder.deliveryChargeInr)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>
                  {tenant?.socialLinksJson?.taxInclusive ? 'Included CGST + SGST' : 'CGST + SGST'}
                </span>
                <span className="font-mono-num">{formatInr(receiptOrder.taxInr)}</span>
              </div>
              <div className="flex justify-between text-base font-bold pt-2 border-t border-stone-200 dark:border-stone-700">
                <span>Grand Total</span>
                <span className="font-mono-num">{formatInr(receiptOrder.totalInr)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-stone-500 pt-1">
                <span>Payment Status</span>
                <span className="font-semibold capitalize text-emerald-700 dark:text-emerald-400">
                  {formatPaymentStatusLabel(receiptOrder.paymentStatus)}
                  {receiptOrder.payments?.[0]?.referenceNo
                    ? ` · ${receiptOrder.payments[0].referenceNo}`
                    : ''}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Invoice
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Reusable Online Payment Gateway Popup (Preview Mode until live keys are connected) */}
      <PaymentPreviewModal
        open={onlinePayModalOpen}
        onClose={() => setOnlinePayModalOpen(false)}
        provider={activeGatewayMeta.provider}
        restaurantName={tenant?.name || 'Your Restaurant'}
        pay0Label={activeGatewayMeta.label}
        pay0BaseUrl={activeGatewayMeta.pay0BaseUrl}
        lockAmount
        defaultAmountInr={pricing.totalInr}
        orderSummaryText={`${cart.reduce((s, c) => s + c.quantity, 0)} items · ${orderType.replace(
          /_/g,
          ' '
        )}`}
        confirmLabel="OK · Pay & Send KOT"
        doneLabel="Done"
        onConfirmed={async (result) => {
          const created = await createPosOrderOnServer(false, result);
          return {
            orderNumber: created.orderNumber,
            note: `Paid ${formatInr(created.totalInr)} online (${result.providerLabel}) · Sent to kitchen.`,
          };
        }}
      />
    </div>
  );
}

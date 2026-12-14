import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Check, Flame, BellRing, Ban } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import {
  DataPanel,
  EmptyState,
  PageHeader,
  SkeletonBlock,
} from '../components/ui/Primitives';
import type { MenuItem, OrderRecord } from '../types/restaurant';

function elapsedMinutes(iso: string, nowMs: number) {
  return Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 60000));
}

export function KdsView() {
  const queryClient = useQueryClient();
  const { activeTenantId, activeBranchId, addToast } = useAppStore();
  const [nowMs, setNowMs] = useState(Date.now());
  const [showStockDrawer, setShowStockDrawer] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const { data: ordersList = [], isLoading } = useQuery<OrderRecord[]>({
    queryKey: ['orders', activeTenantId, activeBranchId],
    queryFn: () =>
      apiFetch(`/api/orders${activeBranchId ? `?branchId=${activeBranchId}` : ''}`),
  });

  const { data: menuData } = useQuery<{ items: MenuItem[] }>({
    queryKey: ['menu', activeTenantId],
    queryFn: () => apiFetch('/api/menu'),
    enabled: showStockDrawer,
  });

  async function advanceOrder(orderId: number, status: string) {
    try {
      await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      addToast({
        type: 'success',
        title: `Ticket moved to ${status.replace(/_/g, ' ')}`,
      });
    } catch (err: unknown) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'Update failed' });
    }
  }

  async function updateItemStatus(orderId: number, itemId: number, kitchenStatus: string) {
    try {
      await apiFetch(`/api/orders/${orderId}/items/${itemId}`, {
        method: 'PATCH',
        body: JSON.stringify({ kitchenStatus }),
      });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    } catch (err: unknown) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'Update failed' });
    }
  }

  async function toggleDishAvailability(item: MenuItem) {
    const next = item.availabilityStatus === 'available' ? 'out_of_stock' : 'available';
    try {
      await apiFetch(`/api/menu/items/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ availabilityStatus: next }),
      });
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      addToast({
        type: 'info',
        title: `${item.name} marked ${next.replace(/_/g, ' ')}`,
        description: 'Live customer QR menus updated automatically.',
      });
    } catch (err: unknown) {
      addToast({ type: 'error', title: err instanceof Error ? err.message : 'Failed to toggle stock' });
    }
  }

  const queuedTickets = ordersList.filter((o) => o.status === 'new' || o.status === 'accepted');
  const preparingTickets = ordersList.filter((o) => o.status === 'preparing');
  const readyTickets = ordersList.filter((o) => o.status === 'ready');

  const columns = [
    {
      key: 'queued',
      title: 'Incoming Queue',
      subtitle: 'New & accepted KOTs',
      tickets: queuedTickets,
      actionLabel: 'Start Cooking',
      nextStatus: 'preparing',
      accentClass: 'text-amber-700 dark:text-amber-400',
    },
    {
      key: 'preparing',
      title: 'On The Line',
      subtitle: 'Currently cooking & deducting recipe stock',
      tickets: preparingTickets,
      actionLabel: 'Mark Ready at Pass',
      nextStatus: 'ready',
      accentClass: 'text-stone-900 dark:text-stone-100',
    },
    {
      key: 'ready',
      title: 'Ready to Serve',
      subtitle: 'Waiters & riders alerted in real time',
      tickets: readyTickets,
      actionLabel: 'Mark Handed Off',
      nextStatus: 'served',
      accentClass: 'text-emerald-700 dark:text-emerald-400',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kitchen Display System (KDS)"
        description="Live station preparation queues synchronized via Socket.IO with POS, Waiters, and Customer QR tracking."
        actions={
          <button
            type="button"
            onClick={() => setShowStockDrawer(!showStockDrawer)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#181F26] text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
          >
            <Ban className="w-3.5 h-3.5 text-red-600" />
            {showStockDrawer ? 'Hide Quick 86 Controls' : 'Live Dish Availability (86)'}
          </button>
        }
      />

      {/* Quick Kitchen 86 / Out-of-Stock Strip */}
      {showStockDrawer && menuData && (
        <DataPanel
          title="Instant Kitchen Availability Control"
          subtitle="Toggle any dish Out of Stock to immediately block new Customer QR & POS orders"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {menuData.items.map((item) => {
              const isAvail = item.availabilityStatus === 'available';
              return (
                <div
                  key={item.id}
                  className="p-3 rounded-lg border border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{item.name}</div>
                    <div
                      className={`text-[11px] ${
                        isAvail
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400 font-medium'
                      }`}
                    >
                      {item.availabilityStatus.replace(/_/g, ' ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleDishAvailability(item)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium shrink-0 ${
                      isAvail
                        ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100'
                        : 'bg-emerald-700 text-white hover:bg-emerald-800'
                    }`}
                  >
                    {isAvail ? 'Mark Out' : 'Restock'}
                  </button>
                </div>
              );
            })}
          </div>
        </DataPanel>
      )}

      {isLoading ? (
        <SkeletonBlock rows={6} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {columns.map((col) => (
            <section
              key={col.key}
              className="bg-white dark:bg-[#181F26] border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
                <div>
                  <h2 className={`text-base font-semibold ${col.accentClass}`}>
                    {col.title}
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">{col.subtitle}</p>
                </div>
                <span className="font-mono-num text-lg font-bold text-stone-900 dark:text-stone-100">
                  {col.tickets.length}
                </span>
              </div>

              <div className="p-4 space-y-4">
                {col.tickets.length === 0 ? (
                  <EmptyState
                    title="Queue Clear"
                    description="New kitchen tickets will appear here automatically."
                  />
                ) : (
                  col.tickets.map((ticket) => {
                    const mins = elapsedMinutes(ticket.createdAt, nowMs);
                    const isDelayed = mins >= 18 && ticket.status !== 'ready';
                    return (
                      <article
                        key={ticket.id}
                        className={`rounded-xl border p-4 space-y-3 ${
                          isDelayed
                            ? 'border-red-300 dark:border-red-800 bg-red-50/40 dark:bg-red-950/20'
                            : 'border-stone-200 dark:border-stone-800 bg-[#F8F7F4] dark:bg-stone-900/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono-num text-sm font-bold text-stone-900 dark:text-stone-100">
                              {ticket.orderNumber}
                            </div>
                            <div className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                              {ticket.tableNumber
                                ? `Table ${ticket.tableNumber}`
                                : ticket.orderType
                                    .replace(/_/g, ' ')
                                    .replace(/\b\w/g, (ch) => ch.toUpperCase())}{' '}
                              · {ticket.customerName}
                              {ticket.priority !== 'normal' && (
                                <span className="font-semibold text-red-700 dark:text-red-400">
                                  {' '}
                                  · {ticket.priority.toUpperCase()}
                                </span>
                              )}
                            </div>
                          </div>
                          <div
                            className={`inline-flex items-center gap-1 font-mono-num text-xs font-semibold shrink-0 ${
                              isDelayed
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-stone-600 dark:text-stone-400'
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5" />
                            {mins}m{isDelayed ? ' DELAY' : ''}
                          </div>
                        </div>

                        {ticket.notes && (
                          <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 rounded-lg">
                            Order Note: {ticket.notes}
                          </div>
                        )}

                        <ul className="divide-y divide-stone-200/70 dark:divide-stone-800">
                          {ticket.items.map((item) => (
                            <li
                              key={item.id}
                              className="py-2 flex items-start justify-between gap-2 text-sm"
                            >
                              <div className="min-w-0">
                                <div
                                  className={`font-medium ${
                                    item.kitchenStatus === 'ready' || item.kitchenStatus === 'served'
                                      ? 'line-through text-stone-400'
                                      : 'text-stone-900 dark:text-stone-100'
                                  }`}
                                >
                                  <span className="font-mono-num font-bold mr-1.5">
                                    {item.quantity}×
                                  </span>
                                  {item.itemName}
                                </div>
                                {item.variantName && (
                                  <div className="text-xs text-stone-500">{item.variantName}</div>
                                )}
                                {Array.isArray(item.addonsJson) && item.addonsJson.length > 0 && (
                                  <div className="text-xs text-amber-800 dark:text-amber-300 font-medium">
                                    + {item.addonsJson.map((a) => a.name).join(', ')}
                                  </div>
                                )}
                                {item.specialInstructions && (
                                  <div className="text-xs text-red-700 dark:text-red-400 font-medium">
                                    Instruction: {item.specialInstructions}
                                  </div>
                                )}
                              </div>
                              {item.kitchenStatus !== 'ready' && item.kitchenStatus !== 'served' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateItemStatus(
                                      ticket.id,
                                      item.id,
                                      item.kitchenStatus === 'queued' ? 'preparing' : 'ready'
                                    )
                                  }
                                  className="px-2 py-1 text-[11px] font-medium rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#181F26] hover:bg-stone-100 dark:hover:bg-stone-800 shrink-0"
                                >
                                  {item.kitchenStatus === 'queued' ? 'Fire' : 'Ready'}
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>

                        <button
                          type="button"
                          onClick={() => advanceOrder(ticket.id, col.nextStatus)}
                          className={`w-full py-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                            col.key === 'queued'
                              ? 'bg-amber-700 hover:bg-amber-800 text-white'
                              : col.key === 'preparing'
                              ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                              : 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:bg-stone-800'
                          }`}
                        >
                          {col.key === 'queued' && <Flame className="w-3.5 h-3.5" />}
                          {col.key === 'preparing' && <BellRing className="w-3.5 h-3.5" />}
                          {col.key === 'ready' && <Check className="w-3.5 h-3.5" />}
                          {col.actionLabel}
                        </button>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

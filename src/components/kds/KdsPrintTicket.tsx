import { formatKdsSeatingLocation, formatOrderTypeLabel } from '../../lib/kds-helpers';
import type { OrderRecord, Tenant } from '../../types/restaurant';

interface KdsPrintTicketProps {
  ticket: OrderRecord | null;
  stage?: 'incoming' | 'preparing' | 'ready';
  tenant?: Tenant;
}

export function KdsPrintTicket({
  ticket,
  stage = 'incoming',
  tenant,
}: KdsPrintTicketProps) {
  if (!ticket) return null;

  const formattedTime = (() => {
    try {
      return new Date(ticket.createdAt).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return ticket.createdAt;
    }
  })();

  const activeItems = (Array.isArray(ticket.items) ? ticket.items : []).filter(
    (i) => i.kitchenStatus !== 'cancelled'
  );
  const totalQty = activeItems.reduce(
    (sum, item) => sum + Math.max(1, Number(item.quantity) || 1),
    0
  );

  const stageLabel =
    stage === 'incoming'
      ? 'QUEUE'
      : stage === 'preparing'
      ? 'PREPARING'
      : 'READY AT PASS';

  const seatingLocation = formatKdsSeatingLocation(ticket);

  return (
    <div
      data-testid="kds-print-ticket"
      data-order-number={ticket.orderNumber}
      className="print-only text-black bg-white p-6 max-w-[360px] mx-auto font-mono text-xs leading-relaxed"
    >
      {/* KOT Header */}
      <div className="text-center border-b border-dashed border-black pb-3 mb-3">
        <div className="text-sm font-bold uppercase tracking-wide">
          {tenant?.name || 'RestoCraft Restaurant'}
        </div>
        <div className="text-base font-extrabold uppercase tracking-wider mt-0.5">
          KITCHEN TICKET (KOT)
        </div>
        <div className="text-[11px] font-bold uppercase mt-0.5">
          {stageLabel}
          {ticket.priority && ticket.priority !== 'normal'
            ? ` · ${ticket.priority.toUpperCase()}`
            : ''}
        </div>
      </div>

      {/* Order + Seating Location + Customer Details (Printed Only) */}
      <div className="space-y-1 border-b border-dashed border-black pb-3 mb-3">
        <div className="flex justify-between">
          <span>Order:</span>
          <span className="font-bold">#{ticket.orderNumber}</span>
        </div>
        <div className="flex justify-between">
          <span>Time:</span>
          <span>{formattedTime}</span>
        </div>
        <div className="flex justify-between">
          <span>Service:</span>
          <span>{formatOrderTypeLabel(ticket.orderType)}</span>
        </div>

        <div
          data-testid="kds-print-location"
          className="mt-2 pt-2 border-t border-black/30 space-y-1"
        >
          <div className="flex justify-between gap-2">
            <span className="font-semibold shrink-0">Location / Seat:</span>
            <span className="font-bold text-right">{seatingLocation || 'Counter'}</span>
          </div>
          {ticket.deliveryAddress && ticket.tableNumber && (
            <div className="flex justify-between gap-2">
              <span className="shrink-0">Address:</span>
              <span className="text-right">{ticket.deliveryAddress}</span>
            </div>
          )}
          <div
            data-testid="kds-print-customer"
            className="flex justify-between gap-2"
          >
            <span className="font-semibold shrink-0">Customer:</span>
            <span className="font-bold text-right">
              {ticket.customerName || 'Walk-in Guest'}
            </span>
          </div>
          {ticket.customerPhone && (
            <div className="flex justify-between gap-2">
              <span className="shrink-0">Phone:</span>
              <span className="text-right">{ticket.customerPhone}</span>
            </div>
          )}
        </div>
      </div>

      {/* Ticket-Level Kitchen Note */}
      {(ticket.notes || ticket.deliveryInstructions) && (
        <div className="border border-black p-2 mb-3 text-[11px]">
          <div className="font-bold uppercase">Kitchen Note:</div>
          <div>{ticket.notes || ticket.deliveryInstructions}</div>
        </div>
      )}

      {/* Dish Checklist */}
      <div className="border-b border-dashed border-black pb-3 mb-3">
        <div className="flex justify-between font-bold pb-1 border-b border-black/30 mb-1.5">
          <span>Dish</span>
          <span>Qty</span>
        </div>
        <div className="space-y-2">
          {activeItems.map((item) => (
            <div key={item.id} className="space-y-0.5">
              <div className="flex justify-between gap-2 font-bold text-[13px]">
                <span>{item.itemName}</span>
                <span className="shrink-0">{item.quantity}x</span>
              </div>
              {item.variantName && (
                <div className="pl-2 text-[11px]">Portion: {item.variantName}</div>
              )}
              {Array.isArray(item.addonsJson) && item.addonsJson.length > 0 && (
                <div className="pl-2 text-[11px]">
                  + {item.addonsJson.map((a) => a.name).join(', ')}
                </div>
              )}
              {item.specialInstructions && (
                <div className="pl-2 text-[11px] font-bold">
                  Mod: {item.specialInstructions}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Summary Footer */}
      <div className="flex justify-between font-bold text-xs">
        <span>TOTAL DISHES</span>
        <span>{totalQty}</span>
      </div>
    </div>
  );
}

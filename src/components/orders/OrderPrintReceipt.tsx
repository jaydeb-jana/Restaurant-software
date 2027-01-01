import { useMemo } from 'react';
import { deriveOrderTaxMeta, formatInr } from '../../lib/restaurant-engine';
import {
  formatOrderTypeDisplay,
  formatPaymentStatusLabel,
  getInvoicePayableQrAmount,
} from '../../lib/orders-helpers';
import {
  buildUpiPaymentUri,
  buildUpiQrSvgData,
  isValidUpiId,
  normalizeUpiId,
} from '../../lib/upi-qr';
import type { OrderRecord, Tenant } from '../../types/restaurant';

interface OrderPrintReceiptProps {
  order: OrderRecord | null;
  tenant?: Tenant;
}

export function OrderPrintReceipt({ order, tenant }: OrderPrintReceiptProps) {
  const payableQrAmount = useMemo(() => getInvoicePayableQrAmount(order), [order]);
  const manualBillingUseUpiQr = tenant?.socialLinksJson?.manualBillingUseUpiQr !== false;
  const savedUpiId = normalizeUpiId(tenant?.socialLinksJson?.upiId);
  const hasValidUpi = manualBillingUseUpiQr && isValidUpiId(savedUpiId);

  const upiUri = useMemo(() => {
    if (!order || payableQrAmount <= 0 || !hasValidUpi) return null;
    return buildUpiPaymentUri({
      upiId: savedUpiId,
      merchantName: tenant?.name || 'RestoCraft Restaurant',
      amountInr: payableQrAmount,
      orderNumber: order.orderNumber,
    });
  }, [order, payableQrAmount, hasValidUpi, savedUpiId, tenant?.name]);

  const upiQrSvg = useMemo(() => buildUpiQrSvgData(upiUri, 2), [upiUri]);

  if (!order) return null;

  const formattedDate = (() => {
    try {
      return new Date(order.createdAt).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return order.createdAt;
    }
  })();

  const primaryPayment =
    Array.isArray(order.payments) && order.payments.length > 0
      ? order.payments[order.payments.length - 1]
      : null;

  const taxMeta = deriveOrderTaxMeta(order, tenant?.socialLinksJson?.taxInclusive);

  return (
    <div
      data-testid="order-print-receipt"
      data-order-number={order.orderNumber}
      data-order-status={order.status}
      className="print-only text-black bg-white p-6 max-w-[360px] mx-auto font-mono text-xs leading-relaxed"
    >
      <div className="text-center border-b border-dashed border-black pb-3 mb-3">
        <div className="text-base font-bold uppercase tracking-wide">
          {tenant?.name || 'RestoCraft Restaurant'}
        </div>
        {tenant?.address && <div className="text-[11px] mt-0.5">{tenant.address}</div>}
        {tenant?.phone && <div className="text-[11px]">Ph: {tenant.phone}</div>}
        {tenant?.gstin && <div className="text-[11px] font-semibold">GSTIN: {tenant.gstin}</div>}
      </div>

      <div className="space-y-0.5 border-b border-dashed border-black pb-3 mb-3">
        <div className="flex justify-between">
          <span>Order:</span>
          <span className="font-bold">#{order.orderNumber}</span>
        </div>
        <div className="flex justify-between">
          <span>Date:</span>
          <span>{formattedDate}</span>
        </div>
        <div className="flex justify-between">
          <span>Service:</span>
          <span>
            {formatOrderTypeDisplay(order.orderType)}
            {order.tableNumber ? ` (Table ${order.tableNumber})` : ''}
          </span>
        </div>
        <div className="flex justify-between">
          <span>Guest:</span>
          <span>{order.customerName || 'Walk-in Guest'}</span>
        </div>
        {order.customerPhone && (
          <div className="flex justify-between">
            <span>Phone:</span>
            <span>{order.customerPhone}</span>
          </div>
        )}
      </div>

      <div className="border-b border-dashed border-black pb-3 mb-3">
        <div className="flex justify-between font-bold pb-1 border-b border-black/30 mb-1.5">
          <span>Item</span>
          <span>Amount</span>
        </div>
        <div className="space-y-1.5">
          {(order.items || [])
            .filter((i) => i.kitchenStatus !== 'cancelled')
            .map((item) => (
              <div key={item.id}>
                <div className="flex justify-between gap-2">
                  <span>
                    {item.quantity}x {item.itemName}
                    {item.variantName ? ` (${item.variantName})` : ''}
                  </span>
                  <span className="shrink-0">{formatInr(item.lineTotalInr)}</span>
                </div>
                {Array.isArray(item.addonsJson) && item.addonsJson.length > 0 && (
                  <div className="pl-3 text-[10px] text-neutral-700">
                    + {item.addonsJson.map((a) => `${a.name} (${formatInr(a.price)})`).join(', ')}
                  </div>
                )}
              </div>
            ))}
        </div>
      </div>

      <div className="space-y-1 border-b border-dashed border-black pb-3 mb-3">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{formatInr(order.subtotalInr)}</span>
        </div>
        {order.discountInr > 0 && (
          <div className="flex justify-between">
            <span>Discount</span>
            <span>-{formatInr(order.discountInr)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>
            {taxMeta.isInclusive
              ? `Includes GST${taxMeta.effectiveRatePercent > 0 ? ` (${taxMeta.effectiveRatePercent}%)` : ''}`
              : `GST / Tax${taxMeta.effectiveRatePercent > 0 ? ` (${taxMeta.effectiveRatePercent}%)` : ''}`}
          </span>
          <span>
            {taxMeta.isInclusive || order.taxInr <= 0
              ? formatInr(order.taxInr)
              : `+${formatInr(order.taxInr)}`}
          </span>
        </div>
        {order.deliveryChargeInr > 0 && (
          <div className="flex justify-between">
            <span>Delivery Charge</span>
            <span>{formatInr(order.deliveryChargeInr)}</span>
          </div>
        )}
        {order.serviceChargeInr > 0 && (
          <div className="flex justify-between">
            <span>{tenant?.socialLinksJson?.serviceChargeLabel?.trim() || 'Service Charge'}</span>
            <span>{formatInr(order.serviceChargeInr)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-black/30">
          <span>GRAND TOTAL</span>
          <span>{formatInr(order.totalInr)}</span>
        </div>
      </div>

      <div className="text-center text-[11px] space-y-1">
        <div>
          Payment: <strong className="uppercase">{primaryPayment?.method || 'Pay Later'}</strong> ·{' '}
          <span>{formatPaymentStatusLabel(order.paymentStatus)}</span>
        </div>
        {primaryPayment?.referenceNo && <div>Ref / UTR: {primaryPayment.referenceNo}</div>}

        {upiQrSvg && upiUri && payableQrAmount > 0 && (
          <div
            data-testid="print-receipt-upi-qr"
            data-upi-uri={upiUri}
            data-payable-inr={String(payableQrAmount)}
            className="mt-3 pt-3 border-t border-dashed border-black flex flex-col items-center text-center"
          >
            <div className="text-[11px] font-bold uppercase tracking-wider">
              Scan &amp; Pay via UPI
            </div>
            <div className="text-sm font-extrabold mt-0.5">
              Pay {formatInr(payableQrAmount)}
            </div>
            <div className="mt-1.5 inline-block bg-white p-1.5 border border-black">
              <svg
                width={136}
                height={136}
                viewBox={`0 0 ${upiQrSvg.viewBoxSize} ${upiQrSvg.viewBoxSize}`}
                role="img"
                aria-label={`UPI Payment QR Code for ${formatInr(payableQrAmount)}`}
                shapeRendering="crispEdges"
              >
                <rect
                  width={upiQrSvg.viewBoxSize}
                  height={upiQrSvg.viewBoxSize}
                  fill="#ffffff"
                />
                <path d={upiQrSvg.pathData} fill="#000000" />
              </svg>
            </div>
            <div className="mt-1.5 text-[10px] font-semibold">UPI: {savedUpiId}</div>
            <div className="text-[10px] text-neutral-700">GPay · PhonePe · Paytm · BHIM</div>
          </div>
        )}

        <div className="pt-2 font-semibold">Thank you for dining with us!</div>
      </div>
    </div>
  );
}

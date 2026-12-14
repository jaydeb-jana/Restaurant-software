import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  IndianRupee,
  Lock,
  MessageSquareWarning,
  ReceiptText,
  SlidersHorizontal,
  Star,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatInr } from '../../lib/restaurant-engine';
import {
  isSafeCustomerAvatarUrl,
  matchesSelectedCustomer,
  previewWalletBalanceAfter,
  type ComplaintStatusValue,
  type OwnerComplaintItem,
} from '../../lib/customer-directory';
import { useAppStore } from '../../store/useAppStore';
import { ModalDialog } from '../ui/Primitives';
import type { CustomerRecord } from '../../types/restaurant';

export interface CrmOrderSummary {
  id: number;
  orderNumber: string;
  customerId: number | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  orderType: string;
  status: string;
  paymentStatus: string;
  totalInr: number;
  tableLabel: string;
  zoneName: string;
  createdAt: string;
  items: Array<{
    id: number;
    itemName: string;
    variantName: string;
    quantity: number;
    lineTotalInr: number;
  }>;
}

export interface CrmWalletTxSummary {
  id: number;
  customerId: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  orderId: number | null;
  type: 'credit' | 'debit' | 'refund' | 'cashback' | string;
  amountInr: number;
  balanceAfterInr: number;
  description: string;
  performedByName: string;
  createdAt: string;
}

export interface CrmFeedbackSummary {
  id: number;
  customerId?: number | null;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  orderId?: number | null;
  orderNumber?: string;
  rating: number;
  foodRating: number;
  serviceRating: number;
  comment: string;
  createdAt: string;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

/* -------------------------------------------------------------------------- */
/* 1. VIEW DETAILS ONLY MODAL (Strictly Read-Only User Details — Nothing Else)*/
/* -------------------------------------------------------------------------- */
export function UserDetailsOnlyModal({
  customer,
  onClose,
}: {
  customer: CustomerRecord | null;
  onClose: () => void;
}) {
  const safeAvatar =
    customer && isSafeCustomerAvatarUrl(customer.avatarUrl) ? customer.avatarUrl : '';

  return (
    <ModalDialog
      open={Boolean(customer)}
      onClose={onClose}
      title="User Details"
      subtitle={customer ? `User ID #${customer.id}` : undefined}
      maxWidth="max-w-lg"
    >
      {customer && (
        <div data-testid="user-details-only-modal" className="space-y-5">
          {/* Identity Header */}
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-stone-200/80 dark:border-stone-800">
            <div className="flex items-center gap-3.5 min-w-0">
              {safeAvatar ? (
                <img
                  src={safeAvatar}
                  alt={customer.fullName}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-stone-900 dark:bg-amber-700 text-white font-display font-bold text-lg flex items-center justify-center shrink-0">
                  {(customer.fullName || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-display text-lg font-bold text-stone-900 dark:text-stone-100 truncate">
                  {customer.fullName}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  {customer.isGoogleVerified ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Google Verified
                    </span>
                  ) : (
                    <span>Guest Profile</span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-amber-700 dark:text-amber-400">
                    {customer.membershipTier} Member
                  </span>
                </div>
              </div>
            </div>

            <div
              data-testid="readonly-profile-notice"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 dark:text-stone-400 shrink-0"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>View only</span>
            </div>
          </div>

          {/* Read-Only Structured Dossier Rows (No nested boxes, zero edit controls) */}
          <dl
            data-testid="user-details-readonly-list"
            className="divide-y divide-stone-100 dark:divide-stone-800/80 text-sm"
          >
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs font-medium text-stone-500 dark:text-stone-400">Full Name</dt>
              <dd className="font-semibold text-stone-900 dark:text-stone-100 text-right truncate">
                {customer.fullName}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs font-medium text-stone-500 dark:text-stone-400">
                WhatsApp Number
              </dt>
              <dd className="font-mono-num tabular-nums font-semibold text-stone-900 dark:text-stone-100 text-right">
                {customer.phone || 'Not provided'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs font-medium text-stone-500 dark:text-stone-400">
                Email Address
              </dt>
              <dd className="font-medium text-stone-900 dark:text-stone-100 text-right truncate max-w-[260px]">
                {customer.email || 'Not provided'}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs font-medium text-stone-500 dark:text-stone-400">Joined On</dt>
              <dd className="font-mono-num tabular-nums text-xs font-semibold text-stone-700 dark:text-stone-300 text-right">
                {formatDateTime(customer.createdAt)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs font-medium text-stone-500 dark:text-stone-400">
                Wallet Balance
              </dt>
              <dd className="font-mono-num tabular-nums font-bold text-amber-800 dark:text-amber-400 text-right">
                {formatInr(customer.walletBalanceInr || 0)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs font-medium text-stone-500 dark:text-stone-400">
                Total Orders
              </dt>
              <dd className="font-mono-num tabular-nums font-semibold text-stone-900 dark:text-stone-100 text-right">
                {customer.orderCount}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs font-medium text-stone-500 dark:text-stone-400">
                Lifetime Spend
              </dt>
              <dd className="font-mono-num tabular-nums font-semibold text-stone-900 dark:text-stone-100 text-right">
                {formatInr(customer.totalSpentInr)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs font-medium text-stone-500 dark:text-stone-400">
                Loyalty Points
              </dt>
              <dd className="font-mono-num tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 text-right">
                {customer.loyaltyPoints} pts
              </dd>
            </div>
            {customer.birthday && (
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-xs font-medium text-stone-500 dark:text-stone-400">Birthday</dt>
                <dd className="font-mono-num tabular-nums text-xs font-semibold text-stone-800 dark:text-stone-200 text-right">
                  {customer.birthday}
                </dd>
              </div>
            )}
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-xs font-medium text-stone-500 dark:text-stone-400">Preferences</dt>
              <dd className="text-xs font-medium text-stone-700 dark:text-stone-300 text-right max-w-[260px]">
                {customer.preferences || 'No dietary notes'}
              </dd>
            </div>
          </dl>

          <p className="text-[11px] text-stone-400 dark:text-stone-500 pt-1">
            Personal details are locked for shop owners. Only the user can edit their own profile.
          </p>
        </div>
      )}
    </ModalDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. UPDATE BALANCE ONLY MODAL (Strictly Wallet Adjustment — Nothing Else)   */
/* -------------------------------------------------------------------------- */
const QUICK_WALLET_AMOUNTS = [100, 250, 500, 1000];

export function UpdateWalletBalanceModal({
  customer,
  onClose,
}: {
  customer: CustomerRecord | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [walletType, setWalletType] = useState<'credit' | 'cashback' | 'refund' | 'debit'>('credit');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (customer) {
      setWalletType('credit');
      setAmount('');
      setNote('');
    }
  }, [customer]);

  const currentBalance = Number(customer?.walletBalanceInr || 0);
  const preview = previewWalletBalanceAfter({
    currentBalanceInr: currentBalance,
    type: walletType,
    rawAmount: amount,
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customer || !preview.valid) return;

    setSubmitting(true);
    try {
      const result = await apiFetch<{ customer: CustomerRecord }>(
        `/api/crm/customers/${customer.id}/wallet`,
        {
          method: 'POST',
          body: JSON.stringify({
            type: walletType,
            amountInr: Number(amount),
            description:
              note.trim() ||
              (walletType === 'debit'
                ? 'Wallet deduction at counter'
                : walletType === 'refund'
                  ? 'Order refund to wallet'
                  : walletType === 'cashback'
                    ? 'Cashback reward'
                    : 'Wallet top-up'),
          }),
        }
      );

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['crm'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);

      addToast({
        type: 'success',
        title: `${result.customer.fullName}'s balance updated to ${formatInr(
          result.customer.walletBalanceInr || 0
        )}`,
      });
      onClose();
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Could not update wallet balance',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={Boolean(customer)}
      onClose={onClose}
      title="Update Wallet Balance"
      subtitle={customer ? `${customer.fullName}${customer.phone ? ` · ${customer.phone}` : ''}` : undefined}
      maxWidth="max-w-md"
    >
      {customer && (
        <form
          onSubmit={handleSubmit}
          data-testid="update-balance-only-modal"
          className="space-y-5"
        >
          {/* Current Balance Display (New Balance removed as requested) */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 px-4 py-3.5">
            <div className="flex items-center gap-2 text-xs font-medium text-stone-500 dark:text-stone-400">
              <Wallet className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>Current Balance</span>
            </div>
            <div
              data-testid="wallet-modal-current-balance"
              className="font-mono-num tabular-nums text-xl font-bold text-stone-900 dark:text-stone-100"
            >
              {formatInr(currentBalance)}
            </div>
          </div>

          {/* Transaction Type Segmented Control */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Action
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'credit', label: 'Add Money (+₹)' },
                  { id: 'debit', label: 'Deduct (−₹)' },
                  { id: 'cashback', label: 'Cashback (+₹)' },
                  { id: 'refund', label: 'Refund (+₹)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`wallet-type-btn-${opt.id}`}
                  onClick={() => setWalletType(opt.id)}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    walletType === opt.id
                      ? opt.id === 'debit'
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-stone-900 dark:bg-amber-700 text-white border-stone-900 dark:border-amber-700'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Amount Input + Quick Preset Buttons */}
          <div className="space-y-2">
            <label
              htmlFor="wallet-only-amount"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
            >
              Amount (₹)
            </label>
            <div className="relative">
              <IndianRupee className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="wallet-only-amount"
                data-testid="wallet-only-amount-input"
                type="number"
                step="0.01"
                min="1"
                max="100000"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full h-11 pl-9 pr-3.5 text-base font-mono-num tabular-nums font-semibold rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
              />
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {QUICK_WALLET_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className="py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 hover:border-amber-700 hover:text-amber-800 dark:hover:text-amber-400 text-xs font-mono-num tabular-nums font-semibold text-stone-700 dark:text-stone-300 transition-colors"
                >
                  ₹{preset}
                </button>
              ))}
            </div>
            {preview.error && (
              <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-400">
                {preview.error}
              </p>
            )}
          </div>

          {/* Required Reason Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="wallet-only-note"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
            >
              Reason / Note
            </label>
            <input
              id="wallet-only-note"
              data-testid="wallet-only-note-input"
              type="text"
              required
              minLength={2}
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Enter note for this balance update"
              className="w-full h-10 px-3.5 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !preview.valid || note.trim().length < 2}
            data-testid="wallet-only-submit-btn"
            className={`w-full h-11 rounded-xl text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              walletType === 'debit'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-amber-700 hover:bg-amber-800'
            }`}
          >
            <Wallet className="w-4 h-4 shrink-0" />
            <span>
              {submitting
                ? 'Updating Balance...'
                : walletType === 'debit'
                  ? `Deduct ${preview.valid ? formatInr(Number(amount)) : ''}`.trim()
                  : `Update Balance ${preview.valid ? `(+${formatInr(Number(amount))})` : ''}`.trim()}
            </span>
          </button>
        </form>
      )}
    </ModalDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. DIRECT COMPLAINT CONTROL MODAL                                          */
/* -------------------------------------------------------------------------- */
export function ComplaintControlModal({
  complaint,
  onClose,
}: {
  complaint: (OwnerComplaintItem & { orderNumber?: string }) | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { addToast } = useAppStore();

  const [status, setStatus] = useState<ComplaintStatusValue>('open');
  const [resolutionNote, setResolutionNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (complaint) {
      const normalizedStatus: ComplaintStatusValue =
        complaint.status === 'resolved'
          ? 'resolved'
          : complaint.status === 'in_progress'
            ? 'in_progress'
            : 'open';
      setStatus(normalizedStatus);
      setResolutionNote(complaint.resolutionNote || '');
    }
  }, [complaint]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!complaint) return;

    setSaving(true);
    try {
      await apiFetch(`/api/crm/complaints/${complaint.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          resolutionNote: resolutionNote.trim(),
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['crm'] });
      addToast({
        type: 'success',
        title: `Complaint #${complaint.id} marked as ${status.replace('_', ' ')}`,
      });
      onClose();
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: err instanceof Error ? err.message : 'Failed to update complaint',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      open={Boolean(complaint)}
      onClose={onClose}
      title={complaint ? complaint.subject : 'Manage Complaint'}
      subtitle={
        complaint
          ? `Complaint #${complaint.id} · ${complaint.category}${
              complaint.orderNumber ? ` · ${complaint.orderNumber}` : ''
            }`
          : undefined
      }
      maxWidth="max-w-lg"
    >
      {complaint && (
        <form
          onSubmit={handleSave}
          data-testid="complaint-control-modal"
          className="space-y-5"
        >
          {/* Customer & Message Summary */}
          <div className="space-y-3 pb-4 border-b border-stone-200/80 dark:border-stone-800">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-900 dark:text-stone-100">
                  {complaint.customerName}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  {[complaint.customerPhone, complaint.customerEmail].filter(Boolean).join(' · ') ||
                    'No contact details'}
                </div>
              </div>
              <div className="text-[11px] font-mono-num text-stone-400 shrink-0">
                {formatDateTime(complaint.createdAt)}
              </div>
            </div>

            <div className="rounded-xl bg-stone-50 dark:bg-stone-900/70 border border-stone-200/80 dark:border-stone-800 p-3.5 text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
              {complaint.description}
            </div>
          </div>

          {/* Direct Status Control */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
              Complaint Status
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'open', label: 'Open' },
                  { id: 'in_progress', label: 'In Progress' },
                  { id: 'resolved', label: 'Resolved' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`complaint-status-btn-${opt.id}`}
                  onClick={() => setStatus(opt.id)}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                    status === opt.id
                      ? opt.id === 'resolved'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : opt.id === 'in_progress'
                          ? 'bg-amber-700 text-white border-amber-700'
                          : 'bg-red-600 text-white border-red-600'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Owner Response / Resolution Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="complaint-resolution-note"
              className="block text-xs font-semibold text-stone-700 dark:text-stone-300"
            >
              Resolution Note / Reply to Customer
            </label>
            <textarea
              id="complaint-resolution-note"
              data-testid="complaint-resolution-note"
              rows={3}
              maxLength={500}
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder="Write action taken or reply visible to the customer..."
              className="w-full p-3 text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-700/20 focus:border-amber-700"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            data-testid="complaint-save-btn"
            className="w-full h-11 rounded-xl bg-stone-900 dark:bg-amber-700 hover:bg-stone-800 dark:hover:bg-amber-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <MessageSquareWarning className="w-4 h-4 shrink-0" />
            <span>{saving ? 'Saving Update...' : 'Save Complaint Update'}</span>
          </button>
        </form>
      )}
    </ModalDialog>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. PER-USER ACTIVITY MODAL (Everything This Specific User Has Done)        */
/* -------------------------------------------------------------------------- */
type UserActivityTab = 'orders' | 'complaints' | 'wallet' | 'feedback';

function formatTableLabelSafe(tableLabel: string, zoneName: string): string {
  const formattedTable = tableLabel
    ? /^table\b/i.test(tableLabel.trim())
      ? tableLabel.trim()
      : `Table ${tableLabel.trim()}`
    : '';
  return [formattedTable, zoneName].filter(Boolean).join(' · ');
}

export function UserActivityModal({
  customer,
  orders,
  complaints,
  walletTransactions,
  feedback,
  onManageComplaint,
  onClose,
}: {
  customer: CustomerRecord | null;
  orders: CrmOrderSummary[];
  complaints: Array<OwnerComplaintItem & { orderNumber?: string }>;
  walletTransactions: CrmWalletTxSummary[];
  feedback: CrmFeedbackSummary[];
  onManageComplaint: (cmp: OwnerComplaintItem & { orderNumber?: string }) => void;
  onClose: () => void;
}) {
  const [section, setSection] = useState<UserActivityTab>('orders');

  const userOrders = customer
    ? orders.filter((o) => matchesSelectedCustomer(o, customer))
    : [];
  const userComplaints = customer
    ? complaints.filter((c) => matchesSelectedCustomer(c, customer))
    : [];
  const userWalletTx = customer
    ? walletTransactions.filter((t) => matchesSelectedCustomer(t, customer))
    : [];
  const userFeedback = customer
    ? feedback.filter((f) => matchesSelectedCustomer(f, customer))
    : [];

  useEffect(() => {
    if (!customer) return;
    if (userOrders.length > 0) setSection('orders');
    else if (userComplaints.length > 0) setSection('complaints');
    else if (userWalletTx.length > 0) setSection('wallet');
    else if (userFeedback.length > 0) setSection('feedback');
    else setSection('orders');
  }, [customer?.id]);

  const safeAvatar =
    customer && isSafeCustomerAvatarUrl(customer.avatarUrl) ? customer.avatarUrl : '';

  const sectionTabs: Array<{
    id: UserActivityTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'orders',
      label: 'Orders',
      count: userOrders.length,
      icon: <ReceiptText className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'complaints',
      label: 'Complaints',
      count: userComplaints.length,
      icon: <MessageSquareWarning className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'wallet',
      label: 'Wallet',
      count: userWalletTx.length,
      icon: <Wallet className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'feedback',
      label: 'Feedback',
      count: userFeedback.length,
      icon: <Star className="w-3.5 h-3.5 shrink-0" />,
    },
  ];

  return (
    <ModalDialog
      open={Boolean(customer)}
      onClose={onClose}
      title="User Activity"
      subtitle={customer ? `Complete history for ${customer.fullName}` : undefined}
      maxWidth="max-w-2xl"
    >
      {customer && (
        <div data-testid="user-activity-modal" className="space-y-4">
          {/* User Identity Strip */}
          <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-stone-200/80 dark:border-stone-800">
            <div className="flex items-center gap-3 min-w-0">
              {safeAvatar ? (
                <img
                  src={safeAvatar}
                  alt={customer.fullName}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-stone-900 dark:bg-amber-700 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                  {(customer.fullName || 'U').charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="font-semibold text-sm text-stone-900 dark:text-stone-100 truncate">
                  {customer.fullName}
                </div>
                <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                  {[customer.phone, customer.email].filter(Boolean).join(' · ') || 'Guest profile'}
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] text-stone-500">Wallet</div>
              <div className="font-mono-num tabular-nums text-sm font-bold text-amber-800 dark:text-amber-400">
                {formatInr(customer.walletBalanceInr || 0)}
              </div>
            </div>
          </div>

          {/* 2x2 Mobile / 4-col Desktop Activity Section Selector (Zero Cutoff) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {sectionTabs.map((t) => {
              const active = section === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`user-activity-tab-${t.id}`}
                  onClick={() => setSection(t.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-stone-900 dark:bg-amber-700 text-white border-stone-900 dark:border-amber-700'
                      : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-stone-400'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    {t.icon}
                    <span className="truncate">{t.label}</span>
                  </span>
                  <span
                    className={`font-mono-num tabular-nums text-[11px] px-1.5 py-0.5 rounded-md ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Activity List Body */}
          <div className="max-h-[50vh] overflow-y-auto space-y-2.5 pr-0.5">
            {section === 'orders' &&
              (userOrders.length === 0 ? (
                <p className="text-sm text-stone-500 text-center py-8">
                  {customer.fullName} has not placed any orders yet.
                </p>
              ) : (
                userOrders.map((order) => (
                  <div
                    key={order.id}
                    className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap text-xs">
                          <span className="font-mono-num font-bold text-stone-900 dark:text-stone-100">
                            {order.orderNumber}
                          </span>
                          <span className="capitalize font-semibold text-amber-700 dark:text-amber-400">
                            {order.status.replace(/_/g, ' ')}
                          </span>
                          {formatTableLabelSafe(order.tableLabel, order.zoneName) && (
                            <span className="text-stone-500">
                              · {formatTableLabelSafe(order.tableLabel, order.zoneName)}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-stone-600 dark:text-stone-300 mt-1">
                          {order.items.length > 0
                            ? order.items.map((i) => `${i.quantity}× ${i.itemName}`).join(', ')
                            : 'No items listed'}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono-num tabular-nums text-sm font-bold text-stone-900 dark:text-stone-100">
                          {formatInr(order.totalInr)}
                        </div>
                        <div className="text-[11px] text-stone-400 capitalize">
                          {order.paymentStatus}
                        </div>
                      </div>
                    </div>
                    <div className="text-[11px] text-stone-400">
                      {formatDateTime(order.createdAt)}
                    </div>
                  </div>
                ))
              ))}

            {section === 'complaints' &&
              (userComplaints.length === 0 ? (
                <p className="text-sm text-stone-500 text-center py-8">
                  {customer.fullName} has not submitted any complaints.
                </p>
              ) : (
                userComplaints.map((cmp) => (
                  <div
                    key={cmp.id}
                    className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap text-xs">
                          <span
                            className={`font-semibold ${
                              cmp.status === 'resolved'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : cmp.status === 'in_progress'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {cmp.status === 'in_progress'
                              ? 'In Progress'
                              : cmp.status === 'resolved'
                                ? 'Resolved'
                                : 'Open'}
                          </span>
                          <span className="text-stone-400">·</span>
                          <span className="font-medium text-stone-700 dark:text-stone-300">
                            {cmp.category}
                          </span>
                          {cmp.orderNumber && (
                            <span className="font-mono-num text-stone-500">
                              · {cmp.orderNumber}
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-sm text-stone-900 dark:text-stone-100 mt-1">
                          {cmp.subject}
                        </div>
                        <p className="text-xs text-stone-600 dark:text-stone-300 mt-0.5 leading-relaxed">
                          {cmp.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onManageComplaint(cmp);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900 dark:bg-amber-700 text-white text-xs font-semibold shrink-0"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        <span>Manage</span>
                      </button>
                    </div>
                    {cmp.resolutionNote && (
                      <div className="text-xs text-emerald-800 dark:text-emerald-300 pt-2 border-t border-stone-100 dark:border-stone-800">
                        <span className="font-semibold">Reply: </span>
                        {cmp.resolutionNote}
                      </div>
                    )}
                    <div className="text-[11px] text-stone-400">
                      {formatDateTime(cmp.createdAt)}
                    </div>
                  </div>
                ))
              ))}

            {section === 'wallet' &&
              (userWalletTx.length === 0 ? (
                <p className="text-sm text-stone-500 text-center py-8">
                  No wallet transactions recorded for {customer.fullName} yet.
                </p>
              ) : (
                userWalletTx.map((tx) => {
                  const isDebit = tx.type === 'debit';
                  return (
                    <div
                      key={tx.id}
                      className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isDebit
                              ? 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-400'
                              : 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400'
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
                            {tx.description || tx.type}
                          </div>
                          <div className="text-[11px] text-stone-500 truncate">
                            <span className="capitalize">{tx.type}</span>
                            {tx.performedByName ? ` · By ${tx.performedByName}` : ''} ·{' '}
                            {formatDateTime(tx.createdAt)}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`font-mono-num tabular-nums text-sm font-bold ${
                            isDebit
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {isDebit ? '−' : '+'}
                          {formatInr(tx.amountInr)}
                        </div>
                        <div className="text-[11px] font-mono-num text-stone-400">
                          Bal {formatInr(tx.balanceAfterInr)}
                        </div>
                      </div>
                    </div>
                  );
                })
              ))}

            {section === 'feedback' &&
              (userFeedback.length === 0 ? (
                <p className="text-sm text-stone-500 text-center py-8">
                  {customer.fullName} has not submitted any feedback yet.
                </p>
              ) : (
                userFeedback.map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-xl border border-stone-200/80 dark:border-stone-800 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-mono-num text-xs font-bold text-amber-600">
                        <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                        {fb.rating}.0 / 5
                      </span>
                      <span className="text-[11px] text-stone-400">
                        {fb.orderNumber ? `${fb.orderNumber} · ` : ''}
                        {formatDateTime(fb.createdAt)}
                      </span>
                    </div>
                    {fb.comment && (
                      <p className="text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
                        {fb.comment}
                      </p>
                    )}
                    <div className="text-xs text-stone-500">
                      Food {fb.foodRating}/5 · Service {fb.serviceRating}/5
                    </div>
                  </div>
                ))
              ))}
          </div>
        </div>
      )}
    </ModalDialog>
  );
}


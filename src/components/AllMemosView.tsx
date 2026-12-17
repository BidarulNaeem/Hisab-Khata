import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Edit3,
  Eye,
  History,
  Plus,
  Printer,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { getStatusLabel, getT } from '../i18n/translations';
import {
  cancelMemoAtomic,
  correctMemoAtomic,
  createId,
  fetchMemoAuditLogs,
  fetchMemoItems,
} from '../services/firestoreService';
import type {
  AppLanguage,
  BusinessProfile,
  Customer,
  Memo,
  MemoAuditLog,
  MemoLineItem,
  Payment,
  PaymentStatus,
} from '../types';
import { formatDisplayDate } from '../utils/dhakaTime';
import { calculateMemoTotals, calculateRowTotal, formatMoney, roundMoney } from '../utils/money';
import { MemoInstallmentModal } from './MemoInstallmentModal';

interface AllMemosViewProps {
  uid: string;
  profile: BusinessProfile;
  customers: Customer[];
  memos: Memo[];
  payments: Payment[];
  initialFilter?: 'all' | 'due_partial';
  lang: AppLanguage;
  onDataChanged: () => Promise<void>;
  onOpenPreview: (memo: Memo, items: MemoLineItem[], format: 'a4' | 'thermal', autoDownload?: boolean) => void;
  onOpenPaymentReceipt: (payment: Payment) => void;
  onOpenCustomerLedger: (customerId: string) => void;
}

export const AllMemosView: React.FC<AllMemosViewProps> = ({
  uid,
  profile,
  customers,
  memos,
  payments,
  initialFilter = 'all',
  lang,
  onDataChanged,
  onOpenPreview,
  onOpenPaymentReceipt,
  onOpenCustomerLedger,
}) => {
  const t = getT(lang);
  const isBn = lang === 'bn';
  const currency = profile.defaultCurrency || '৳';

  const [search, setSearch] = useState('');
  const [quickTab, setQuickTab] = useState<'all' | 'due_partial' | 'paid'>(initialFilter);
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | 'all'>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [loadingMemoId, setLoadingMemoId] = useState<string | null>(null);
  const [installmentMemoId, setInstallmentMemoId] = useState<string | null>(null);

  useEffect(() => {
    setQuickTab(initialFilter);
    setStatusFilter('all');
  }, [initialFilter]);

  // Correction Modal
  const [editingMemo, setEditingMemo] = useState<Memo | null>(null);
  const [editItems, setEditItems] = useState<MemoLineItem[]>([]);
  const [editDiscount, setEditDiscount] = useState(0);
  const [editGst, setEditGst] = useState(0);
  const [editCharges, setEditCharges] = useState(0);
  const [editNotes, setEditNotes] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editLogs, setEditLogs] = useState<MemoAuditLog[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  // Cancel Modal
  const [cancelTarget, setCancelTarget] = useState<Memo | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const customerById = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of customers) {
      map.set(c.id, c);
    }
    return map;
  }, [customers]);

  const installmentCountByMemo = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of payments) {
      if (p.isReversed) continue;
      for (const a of p.allocations ?? []) {
        if (a.allocatedAmount > 0) {
          map.set(a.memoId, (map.get(a.memoId) ?? 0) + 1);
        }
      }
    }
    return map;
  }, [payments]);

  const duePartialSummary = useMemo(() => {
    const list = memos.filter((m) => !m.isCancelled && m.remainingDue > 0);
    const totalDue = roundMoney(list.reduce((s, m) => s + Number(m.remainingDue || 0), 0));
    return { count: list.length, totalDue };
  }, [memos]);

  const paidCount = useMemo(
    () => memos.filter((m) => !m.isCancelled && m.remainingDue === 0).length,
    [memos],
  );

  const installmentMemo = useMemo(
    () => (installmentMemoId ? memos.find((m) => m.id === installmentMemoId) || null : null),
    [memos, installmentMemoId],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memos.filter((m) => {
      if (quickTab === 'due_partial' && (m.isCancelled || m.remainingDue <= 0)) return false;
      if (quickTab === 'paid' && (m.isCancelled || m.remainingDue > 0)) return false;
      if (statusFilter !== 'all' && m.paymentStatus !== statusFilter) return false;
      if (dateFilter && m.memoDate !== dateFilter) return false;
      if (!q) return true;
      return (
        m.memoNumber.toLowerCase().includes(q) ||
        m.customerName.toLowerCase().includes(q) ||
        m.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [memos, quickTab, search, statusFilter, dateFilter]);

  const handleOpenMemo = async (memo: Memo, format: 'a4' | 'thermal', autoDownload = false) => {
    setLoadingMemoId(memo.id);
    try {
      const items = await fetchMemoItems(uid, memo.id);
      onOpenPreview(memo, items, format, autoDownload);
    } finally {
      setLoadingMemoId(null);
    }
  };

  const openCorrection = async (memo: Memo) => {
    setLoadingMemoId(memo.id);
    try {
      const [items, logs] = await Promise.all([
        fetchMemoItems(uid, memo.id),
        fetchMemoAuditLogs(uid, memo.id),
      ]);
      setEditingMemo(memo);
      setEditItems(items.length > 0 ? items : [{ id: createId('r'), name: '', quantity: 1, unitPrice: 0, total: 0 }]);
      setEditDiscount(memo.discountPercent);
      setEditGst(memo.gstPercent);
      setEditCharges(memo.additionalCharges);
      setEditNotes(memo.notes);
      setEditReason('');
      setEditLogs(logs);
      setEditError('');
    } finally {
      setLoadingMemoId(null);
    }
  };

  const editCalc = useMemo(
    () =>
      calculateMemoTotals({
        items: editItems,
        discountPercent: editDiscount,
        gstPercent: editGst,
        additionalCharges: editCharges,
        amountReceived: editingMemo?.amountReceived ?? 0,
      }),
    [editItems, editDiscount, editGst, editCharges, editingMemo],
  );

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMemo || savingEdit) return;
    if (!editReason.trim()) {
      setEditError('Please provide an audit reason for this memo correction.');
      return;
    }
    setSavingEdit(true);
    setEditError('');
    try {
      await correctMemoAtomic(uid, {
        memoId: editingMemo.id,
        items: editItems,
        discountPercent: editDiscount,
        gstPercent: editGst,
        additionalCharges: editCharges,
        notes: editNotes,
        reason: editReason.trim(),
      });
      setEditingMemo(null);
      await onDataChanged();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to save memo correction.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || cancelling) return;
    setCancelling(true);
    try {
      await cancelMemoAtomic(uid, cancelTarget.id, cancelReason.trim() || 'Cancelled by owner');
      setCancelTarget(null);
      setCancelReason('');
      await onDataChanged();
    } finally {
      setCancelling(false);
    }
  };

  const statusTone = (status: PaymentStatus) => {
    switch (status) {
      case 'paid':
        return 'text-emerald-700';
      case 'overpaid':
        return 'text-blue-700';
      case 'partially_paid':
        return 'text-amber-700';
      case 'unpaid':
        return 'text-rose-700';
      case 'cancelled':
        return 'text-slate-400 line-through';
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {t.nav.all_memos} ({memos.length})
          </h1>
          {duePartialSummary.count > 0 && (
            <p className="text-xs text-slate-500 mt-0.5">
              {isBn
                ? `বাকি ও আংশিক মেমো: ${duePartialSummary.count}টি · মোট আদায়যোগ্য বাকি: `
                : `Due & Partial Memos: ${duePartialSummary.count} · Total Receivable: `}
              <strong className="font-mono-nums text-rose-700">
                {formatMoney(duePartialSummary.totalDue, currency)}
              </strong>
            </p>
          )}
        </div>
      </div>

      {/* Quick Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setQuickTab('all');
            setStatusFilter('all');
          }}
          className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
            quickTab === 'all'
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          {isBn ? `সব মেমো (${memos.length})` : `All Memos (${memos.length})`}
        </button>
        <button
          type="button"
          onClick={() => {
            setQuickTab('due_partial');
            setStatusFilter('all');
          }}
          className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer flex items-center gap-1.5 ${
            quickTab === 'due_partial'
              ? 'bg-rose-600 text-white border-rose-600'
              : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          <span>
            {isBn
              ? `বাকি ও আংশিক (${duePartialSummary.count}) · ${formatMoney(duePartialSummary.totalDue, currency)}`
              : `Due / Partial (${duePartialSummary.count}) · ${formatMoney(duePartialSummary.totalDue, currency)}`}
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            setQuickTab('paid');
            setStatusFilter('all');
          }}
          className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
            quickTab === 'paid'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
          }`}
        >
          {isBn ? `পরিশোধিত (${paidCount})` : `Fully Paid (${paidCount})`}
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-6 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isBn
                ? 'মেমো নম্বর, ক্রেতার নাম বা মোবাইল দিয়ে খুঁজুন...'
                : 'Search by INV-#, customer name, or phone...'
            }
            className="w-full min-h-[42px] pl-9 pr-3 bg-white border border-slate-200 rounded-xl text-sm"
          />
        </div>
        <div className="sm:col-span-3">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full min-h-[42px] px-3 bg-white border border-slate-200 rounded-xl text-sm font-mono-nums"
          />
        </div>
        <div className="sm:col-span-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as PaymentStatus | 'all')}
            className="w-full min-h-[42px] px-3 bg-white border border-slate-200 rounded-xl text-sm"
          >
            <option value="all">{isBn ? 'সকল অবস্থা' : 'All Statuses'}</option>
            <option value="paid">{t.status.paid}</option>
            <option value="partially_paid">{t.status.partially_paid}</option>
            <option value="unpaid">{t.status.unpaid}</option>
            <option value="overpaid">{t.status.overpaid}</option>
            <option value="cancelled">{t.status.cancelled}</option>
          </select>
        </div>
      </div>

      {/* Memos Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">{t.common.noResults}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Memo #</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Received</th>
                  <th className="py-3 px-4 text-right">Due</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => {
                  const instCount = installmentCountByMemo.get(m.id) ?? 0;
                  const cust = customerById.get(m.customerId);
                  const hasOtherDue = cust && cust.outstandingDue > m.remainingDue;
                  return (
                    <tr key={m.id} className={m.isCancelled ? 'bg-slate-50/80 opacity-65' : 'hover:bg-slate-50/70'}>
                      <td className="py-3 px-4 font-mono-nums font-semibold text-slate-900 whitespace-nowrap">
                        {m.memoNumber}
                        {m.revision > 1 && (
                          <span className="ml-1.5 text-[11px] text-slate-400">v{m.revision}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {formatDisplayDate(m.memoDate)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{m.customerName}</div>
                        <div className="text-xs text-slate-500 font-mono-nums">{m.customerPhone}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-nums font-medium text-slate-900">
                        {formatMoney(m.grandTotal, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-nums text-emerald-700">
                        <div>{formatMoney(m.netPaid, currency)}</div>
                        {instCount > 0 && (
                          <div className="text-[10px] text-slate-500 font-sans">
                            {isBn ? `${instCount} বার জমা` : `${instCount} ${instCount === 1 ? 'pmt' : 'pmts'}`}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-nums font-semibold text-rose-700">
                        <div>{formatMoney(m.remainingDue, currency)}</div>
                        {hasOtherDue && (
                          <button
                            type="button"
                            onClick={() => onOpenCustomerLedger(m.customerId)}
                            className="text-[10px] font-sans font-semibold text-blue-700 hover:underline cursor-pointer"
                            title={isBn ? 'ক্রেতার সর্বমোট বাকি দেখুন' : 'View combined customer due'}
                          >
                            {isBn ? 'মোট বাকি:' : 'Total:'} {formatMoney(cust.outstandingDue, currency)}
                          </button>
                        )}
                      </td>
                      <td className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${statusTone(m.paymentStatus)}`}>
                        {getStatusLabel(m.paymentStatus, lang)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!m.isCancelled && m.remainingDue > 0 ? (
                            <button
                              type="button"
                              onClick={() => setInstallmentMemoId(m.id)}
                              title={isBn ? 'বাকি / কিস্তি জমা নিন' : 'Collect Due / Installment'}
                              className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer mr-1"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              <span>{isBn ? 'জমা / কিস্তি' : 'Collect'}</span>
                            </button>
                          ) : (
                            !m.isCancelled && (
                              <button
                                type="button"
                                onClick={() => setInstallmentMemoId(m.id)}
                                title={isBn ? 'কিস্তির হিসাব দেখুন' : 'Installment History'}
                                className="px-2 py-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 text-xs font-medium rounded-lg inline-flex items-center gap-1 cursor-pointer"
                              >
                                <History className="w-3.5 h-3.5" />
                                <span className="hidden xl:inline">{isBn ? 'হিসাব' : 'Ledger'}</span>
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            disabled={loadingMemoId === m.id}
                            onClick={() => handleOpenMemo(m, 'a4', false)}
                            title="View / Print A4"
                            className="p-2 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={loadingMemoId === m.id}
                            onClick={() => handleOpenMemo(m, 'a4', true)}
                            title="Download PDF"
                            className="p-2 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {!m.isCancelled && (
                            <>
                              <button
                                type="button"
                                disabled={loadingMemoId === m.id}
                                onClick={() => openCorrection(m)}
                                title="Authorized Correction"
                                className="p-2 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelTarget(m);
                                  setCancelReason('');
                                }}
                                title="Cancel Memo"
                                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Authorized Memo Correction Modal */}
      {editingMemo && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCorrection}
            className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 p-5 max-h-[90vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Authorized Correction · {editingMemo.memoNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  Preserves immutable audit record &amp; recalculates customer balance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMemo(null)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {editError}
              </div>
            )}

            <div className="space-y-2 max-h-60 overflow-y-auto border border-slate-200 rounded-xl p-2">
              {editItems.map((it, idx) => (
                <div key={it.id} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    value={it.name}
                    onChange={(e) => {
                      const next = [...editItems];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setEditItems(next);
                    }}
                    placeholder="Product"
                    className="col-span-5 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg"
                  />
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={it.quantity}
                    onChange={(e) => {
                      const q = Math.max(0, Number(e.target.value) || 0);
                      const next = [...editItems];
                      next[idx] = { ...next[idx], quantity: q, total: calculateRowTotal(q, next[idx].unitPrice) };
                      setEditItems(next);
                    }}
                    className="col-span-2 px-2 py-1.5 text-sm text-right font-mono-nums border border-slate-200 rounded-lg"
                  />
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={it.unitPrice}
                    onChange={(e) => {
                      const p = Math.max(0, Number(e.target.value) || 0);
                      const next = [...editItems];
                      next[idx] = { ...next[idx], unitPrice: p, total: calculateRowTotal(next[idx].quantity, p) };
                      setEditItems(next);
                    }}
                    className="col-span-2 px-2 py-1.5 text-sm text-right font-mono-nums border border-slate-200 rounded-lg"
                  />
                  <div className="col-span-2 text-right font-mono-nums text-xs font-semibold">
                    {formatMoney(it.total, currency)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))}
                    className="col-span-1 p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setEditItems((prev) => [
                    ...prev,
                    { id: createId('r'), name: '', quantity: 1, unitPrice: 0, total: 0 },
                  ])
                }
                className="text-xs font-medium text-blue-600 hover:underline flex items-center gap-1 pt-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Discount %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  value={editDiscount}
                  onChange={(e) => setEditDiscount(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                  className="w-full px-2.5 py-1.5 font-mono-nums border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">GST %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  value={editGst}
                  onChange={(e) => setEditGst(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                  className="w-full px-2.5 py-1.5 font-mono-nums border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Extra Charges</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={editCharges}
                  onChange={(e) => setEditCharges(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 font-mono-nums border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl flex items-center justify-between text-sm">
              <span>New Grand Total: <strong className="font-mono-nums">{formatMoney(editCalc.grandTotal, currency)}</strong></span>
              <span>New Due: <strong className="font-mono-nums text-rose-700">{formatMoney(editCalc.remainingDue, currency)}</strong></span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Correction Reason (Required for Audit Log) *
              </label>
              <input
                type="text"
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="e.g., Quantity adjusted per customer verification"
                className="w-full min-h-[40px] px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            {editLogs.length > 0 && (
              <div className="border-t border-slate-200 pt-3">
                <div className="text-xs font-semibold text-slate-700 mb-1.5">Audit Trail</div>
                <div className="space-y-1 max-h-28 overflow-y-auto text-xs text-slate-600">
                  {editLogs.map((log) => (
                    <div key={log.id} className="flex justify-between gap-2">
                      <span>{log.action}: {log.reason}</span>
                      <span className="font-mono-nums text-slate-400 shrink-0">{log.businessDateTime}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMemo(null)}
                className="px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                {t.memo.cancel}
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
              >
                {savingEdit ? 'Saving...' : 'Save Correction'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel Memo Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmCancel}
            className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">
              Cancel {cancelTarget.memoNumber}
            </h3>
            <p className="text-xs text-slate-600">
              Serial number {cancelTarget.memoNumber} will be preserved and never reused. Customer ledger and transaction history will be adjusted automatically.
            </p>
            <input
              type="text"
              required
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Cancellation reason..."
              className="w-full min-h-[40px] px-3 text-sm border border-slate-200 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                {t.memo.cancel}
              </button>
              <button
                type="submit"
                disabled={cancelling}
                className="px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                {cancelling ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Memo Due / Installment Reconciliation Modal */}
      {installmentMemo && (
        <MemoInstallmentModal
          uid={uid}
          profile={profile}
          memo={installmentMemo}
          payments={payments}
          lang={lang}
          onClose={() => setInstallmentMemoId(null)}
          onDataChanged={onDataChanged}
          onOpenMemoPreview={(m, items, fmt) => {
            setInstallmentMemoId(null);
            onOpenPreview(m, items, fmt, false);
          }}
          onOpenPaymentReceipt={onOpenPaymentReceipt}
        />
      )}
    </div>
  );
};

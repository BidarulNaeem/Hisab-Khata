import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Printer, Search, Wallet, X } from 'lucide-react';
import { getMethodLabel, getStatusLabel, getT, getTrxTypeLabel } from '../i18n/translations';
import { collectPaymentAtomic, createId } from '../services/firestoreService';
import type {
  AppLanguage,
  BusinessProfile,
  Customer,
  Memo,
  Payment,
  PaymentMethod,
  TransactionRecord,
} from '../types';
import { formatDisplayDate, getDhakaTodayISO } from '../utils/dhakaTime';
import { formatMoney, roundMoney } from '../utils/money';

interface CustomerAccountsViewProps {
  uid: string;
  profile: BusinessProfile;
  customers: Customer[];
  memos: Memo[];
  transactions: TransactionRecord[];
  initialCustomerId: string | null;
  lang: AppLanguage;
  onDataChanged: () => Promise<void>;
  onOpenMemo: (memo: Memo) => void;
  onOpenPaymentReceipt: (payment: Payment) => void;
}

export const CustomerAccountsView: React.FC<CustomerAccountsViewProps> = ({
  uid,
  profile,
  customers,
  memos,
  transactions,
  initialCustomerId,
  lang,
  onDataChanged,
  onOpenMemo,
  onOpenPaymentReceipt,
}) => {
  const t = getT(lang);
  const currency = profile.defaultCurrency || '৳';
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialCustomerId || customers[0]?.id || '');

  useEffect(() => {
    if (initialCustomerId) {
      setSelectedId(initialCustomerId);
    } else if (!selectedId && customers.length > 0) {
      setSelectedId(customers[0].id);
    }
  }, [initialCustomerId, customers, selectedId]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q),
    );
  }, [customers, search]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedId) || null,
    [customers, selectedId],
  );

  const customerMemos = useMemo(
    () => memos.filter((m) => m.customerId === selectedId),
    [memos, selectedId],
  );

  const openDueMemos = useMemo(
    () =>
      customerMemos
        .filter((m) => !m.isCancelled && m.remainingDue > 0)
        .sort((a, b) => a.seqNumber - b.seqNumber),
    [customerMemos],
  );

  const customerTransactions = useMemo(
    () => transactions.filter((trx) => trx.customerId === selectedId),
    [transactions, selectedId],
  );

  // Payment Collection Modal State
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payDate, setPayDate] = useState(() => getDhakaTodayISO());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [allocMap, setAllocMap] = useState<Record<string, number>>({});
  const [idempotencyKey, setIdempotencyKey] = useState(() => createId('idemp'));
  const [submitting, setSubmitting] = useState(false);
  const [payError, setPayError] = useState('');
  const [lastPayment, setLastPayment] = useState<Payment | null>(null);

  const autoAllocateFifo = (amount: number, dueList: Memo[]) => {
    let rem = Math.max(0, amount);
    const next: Record<string, number> = {};
    for (const m of dueList) {
      if (rem <= 0) break;
      const alloc = roundMoney(Math.min(rem, m.remainingDue));
      if (alloc > 0) {
        next[m.id] = alloc;
        rem = roundMoney(rem - alloc);
      }
    }
    setAllocMap(next);
  };

  const openPayModal = () => {
    if (!selectedCustomer) return;
    const defaultAmt = selectedCustomer.outstandingDue > 0 ? selectedCustomer.outstandingDue : 0;
    setPayAmount(defaultAmt);
    setPayDate(getDhakaTodayISO());
    setPayMethod('cash');
    setPayReference('');
    setPayNotes('');
    setPayError('');
    setIdempotencyKey(createId('idemp'));
    autoAllocateFifo(defaultAmt, openDueMemos);
    setPayModalOpen(true);
  };

  const handlePayAmountChange = (val: number) => {
    const clean = Math.max(0, val);
    setPayAmount(clean);
    autoAllocateFifo(clean, openDueMemos);
  };

  const handleCollectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || submitting) return;
    if (payAmount <= 0) {
      setPayError('Please enter a payment amount greater than zero.');
      return;
    }

    setSubmitting(true);
    setPayError('');
    try {
      const allocations = Object.entries(allocMap)
        .filter(([, amt]) => amt > 0)
        .map(([memoId, amount]) => ({ memoId, amount }));

      const { payment } = await collectPaymentAtomic(uid, {
        idempotencyKey,
        customerId: selectedCustomer.id,
        paymentDate: payDate,
        amountTendered: payAmount,
        paymentMethod: payMethod,
        reference: payReference,
        notes: payNotes,
        allocations,
      });

      setLastPayment(payment);
      setPayModalOpen(false);
      await onDataChanged();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Failed to record payment. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          {t.nav.customer_accounts}
        </h1>
      </div>

      {lastPayment && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-emerald-900">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>
              Payment <strong>{lastPayment.paymentNumber}</strong> ({formatMoney(lastPayment.netAmount, currency)}) recorded.
              {lastPayment.changeAmount > 0 && ` Change: ${formatMoney(lastPayment.changeAmount, currency)}`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenPaymentReceipt(lastPayment)}
            className="min-h-[38px] px-3 py-1.5 bg-emerald-700 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Payment Receipt</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Customer List */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-3 border-b border-slate-200">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or phone..."
                className="w-full min-h-[40px] pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
          <div className="max-h-[420px] lg:max-h-[650px] overflow-y-auto divide-y divide-slate-100">
            {filteredCustomers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">{t.common.noResults}</div>
            ) : (
              filteredCustomers.map((c) => {
                const active = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active ? 'bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className={`text-sm font-medium truncate ${active ? 'text-blue-800' : 'text-slate-900'}`}>
                        {c.name}
                      </div>
                      <div className="text-xs text-slate-500 font-mono-nums">{c.phone}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-xs font-mono-nums font-semibold ${
                          c.outstandingDue > 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatMoney(c.outstandingDue, currency)}
                      </div>
                      <div className="text-[11px] text-slate-400">{c.memoCount} memos</div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Customer Ledger Detail */}
        <div className="lg:col-span-8 space-y-4">
          {!selectedCustomer ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Select a customer to view their account ledger, invoices, and due balance.
            </div>
          ) : (
            <>
              {/* Account Header & Summary */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{selectedCustomer.name}</h2>
                    <p className="text-xs text-slate-500 font-mono-nums mt-0.5">
                      {selectedCustomer.phone}
                      {selectedCustomer.address ? ` · ${selectedCustomer.address}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openPayModal}
                    className="min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Wallet className="w-4 h-4" />
                    <span>Receive Payment</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-4">
                  <div>
                    <div className="text-xs text-slate-500">Total Sales</div>
                    <div className="text-base sm:text-xl font-bold font-mono-nums text-slate-900 mt-0.5">
                      {formatMoney(selectedCustomer.totalSales, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Total Payments</div>
                    <div className="text-base sm:text-xl font-bold font-mono-nums text-emerald-700 mt-0.5">
                      {formatMoney(selectedCustomer.totalPaid, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Current Due</div>
                    <div className="text-base sm:text-xl font-bold font-mono-nums text-rose-700 mt-0.5">
                      {formatMoney(selectedCustomer.outstandingDue, currency)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Customer Previous Memos */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Invoices / Memos ({customerMemos.length})
                  </h3>
                </div>
                {customerMemos.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No memos for this customer.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-4">Memo #</th>
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-4 text-right">Total</th>
                          <th className="py-2.5 px-4 text-right">Paid</th>
                          <th className="py-2.5 px-4 text-right">Due</th>
                          <th className="py-2.5 px-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {customerMemos.map((m) => (
                          <tr
                            key={m.id}
                            onClick={() => onOpenMemo(m)}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="py-2.5 px-4 font-mono-nums font-medium text-blue-700">
                              {m.memoNumber}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                              {formatDisplayDate(m.memoDate)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono-nums">
                              {formatMoney(m.grandTotal, currency)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono-nums text-emerald-700">
                              {formatMoney(m.netPaid, currency)}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono-nums font-semibold text-rose-700">
                              {formatMoney(m.remainingDue, currency)}
                            </td>
                            <td className="py-2.5 px-4 text-xs font-medium text-slate-700">
                              {getStatusLabel(m.paymentStatus, lang)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Customer Transaction Ledger */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Transaction History ({customerTransactions.length})
                  </h3>
                </div>
                {customerTransactions.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No transactions yet.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-4">Serial</th>
                          <th className="py-2.5 px-4">Date</th>
                          <th className="py-2.5 px-4">Type</th>
                          <th className="py-2.5 px-4">Ref / Notes</th>
                          <th className="py-2.5 px-4 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {customerTransactions.map((trx) => (
                          <tr key={trx.id}>
                            <td className="py-2.5 px-4 font-mono-nums text-xs text-slate-700">
                              {trx.transactionNumber}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                              {formatDisplayDate(trx.transactionDate)}
                            </td>
                            <td className="py-2.5 px-4 text-xs font-medium text-slate-800">
                              {getTrxTypeLabel(trx.transactionType, lang)}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-600">
                              {trx.relatedMemoNumber ? `${trx.relatedMemoNumber} · ` : ''}
                              {trx.notes}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-right font-mono-nums font-semibold ${
                                trx.amount < 0 ? 'text-rose-700' : 'text-slate-900'
                              }`}
                            >
                              {formatMoney(trx.amount, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Record Payment Modal (with Multi-Invoice Allocation) */}
      {payModalOpen && selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4">
          <form
            onSubmit={handleCollectPayment}
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 p-5 max-h-[90vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Record Customer Payment</h3>
                <p className="text-xs text-slate-500">
                  {selectedCustomer.name} · Current Due:{' '}
                  <strong className="font-mono-nums text-rose-700">
                    {formatMoney(selectedCustomer.outstandingDue, currency)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {payError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {payError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Amount Received ({currency}) *
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={payAmount === 0 ? '' : payAmount}
                  onChange={(e) => handlePayAmountChange(Number(e.target.value) || 0)}
                  className="w-full min-h-[42px] px-3 text-base font-bold font-mono-nums border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Payment Date</label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 text-sm font-mono-nums border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Payment Method</label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {(['cash', 'bkash', 'nagad', 'bank_transfer', 'other'] as PaymentMethod[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMethod(m)}
                    className={`min-h-[36px] px-2 text-xs font-medium rounded-lg border cursor-pointer truncate ${
                      payMethod === m
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {getMethodLabel(m, lang)}
                  </button>
                ))}
              </div>
            </div>

            {openDueMemos.length > 0 && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Allocate to Outstanding Invoices</span>
                  <button
                    type="button"
                    onClick={() => autoAllocateFifo(payAmount, openDueMemos)}
                    className="text-blue-600 hover:underline font-medium cursor-pointer"
                  >
                    Auto-Allocate
                  </button>
                </div>
                <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                  {openDueMemos.map((m) => (
                    <div key={m.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <div className="font-mono-nums font-semibold text-slate-900">{m.memoNumber}</div>
                        <div className="text-slate-500">
                          {formatDisplayDate(m.memoDate)} · Due {formatMoney(m.remainingDue, currency)}
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        max={m.remainingDue}
                        step="any"
                        value={allocMap[m.id] || ''}
                        onChange={(e) =>
                          setAllocMap((prev) => ({
                            ...prev,
                            [m.id]: Math.min(m.remainingDue, Math.max(0, Number(e.target.value) || 0)),
                          }))
                        }
                        placeholder="0"
                        className="w-28 min-h-[34px] px-2 text-right font-mono-nums border border-slate-200 rounded-md"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Reference / TrxID</label>
                <input
                  type="text"
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                  className="w-full min-h-[40px] px-3 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full min-h-[40px] px-3 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                className="min-h-[42px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                {t.memo.cancel}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[42px] px-5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

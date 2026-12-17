import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Eye, History, Printer, Search, Wallet, X } from 'lucide-react';
import { getMethodLabel, getStatusLabel, getT, getTrxTypeLabel } from '../i18n/translations';
import { collectPaymentAtomic, createId } from '../services/firestoreService';
import type {
  AppLanguage,
  BusinessProfile,
  Customer,
  Memo,
  MemoLineItem,
  Payment,
  PaymentMethod,
  TransactionRecord,
} from '../types';
import { formatDisplayDate, getDhakaTodayISO } from '../utils/dhakaTime';
import { formatMoney, roundMoney } from '../utils/money';
import { MemoInstallmentModal } from './MemoInstallmentModal';

interface CustomerAccountsViewProps {
  uid: string;
  profile: BusinessProfile;
  customers: Customer[];
  memos: Memo[];
  payments: Payment[];
  transactions: TransactionRecord[];
  initialCustomerId: string | null;
  lang: AppLanguage;
  onDataChanged: () => Promise<void>;
  onOpenMemo: (memo: Memo) => void;
  onOpenMemoPreview: (memo: Memo, items: MemoLineItem[], format: 'a4' | 'thermal') => void;
  onOpenPaymentReceipt: (payment: Payment) => void;
  onOpenCustomerStatement: (customer: Customer, memos: Memo[], payments: Payment[]) => void;
}

export const CustomerAccountsView: React.FC<CustomerAccountsViewProps> = ({
  uid,
  profile,
  customers,
  memos,
  payments,
  transactions,
  initialCustomerId,
  lang,
  onDataChanged,
  onOpenMemo,
  onOpenMemoPreview,
  onOpenPaymentReceipt,
  onOpenCustomerStatement,
}) => {
  const t = getT(lang);
  const isBn = lang === 'bn';
  const currency = profile.defaultCurrency || '৳';
  const [search, setSearch] = useState('');
  const [onlyDueCustomers, setOnlyDueCustomers] = useState(false);
  const [selectedId, setSelectedId] = useState<string>(initialCustomerId || customers[0]?.id || '');
  const [installmentMemoId, setInstallmentMemoId] = useState<string | null>(null);

  useEffect(() => {
    if (initialCustomerId) {
      setSelectedId(initialCustomerId);
    } else if (!selectedId && customers.length > 0) {
      setSelectedId(customers[0].id);
    }
  }, [initialCustomerId, customers, selectedId]);

  const dueCustomerCount = useMemo(
    () => customers.filter((c) => c.outstandingDue > 0).length,
    [customers],
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (onlyDueCustomers && c.outstandingDue <= 0) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q);
    });
  }, [customers, search, onlyDueCustomers]);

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

  const customerPayments = useMemo(
    () => payments.filter((p) => p.customerId === selectedId),
    [payments, selectedId],
  );

  const installmentCountByMemo = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of customerPayments) {
      if (p.isReversed) continue;
      for (const a of p.allocations ?? []) {
        if (a.allocatedAmount > 0) {
          map.set(a.memoId, (map.get(a.memoId) ?? 0) + 1);
        }
      }
    }
    return map;
  }, [customerPayments]);

  const reconciliation = useMemo(() => {
    const activeMemos = customerMemos.filter((m) => !m.isCancelled);
    const memoDueSum = roundMoney(activeMemos.reduce((s, m) => s + Number(m.remainingDue || 0), 0));
    const activePaySum = roundMoney(
      customerPayments.filter((p) => !p.isReversed).reduce((s, p) => s + Number(p.netAmount || 0), 0),
    );
    const matched =
      selectedCustomer != null &&
      Math.abs(roundMoney(memoDueSum - selectedCustomer.outstandingDue)) < 0.01;
    return { memoDueSum, activePaySum, matched };
  }, [customerMemos, customerPayments, selectedCustomer]);

  const installmentMemo = useMemo(
    () => (installmentMemoId ? memos.find((m) => m.id === installmentMemoId) || null : null),
    [memos, installmentMemoId],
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
          <div className="p-3 border-b border-slate-200 space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isBn ? 'ক্রেতার নাম বা মোবাইল...' : 'Search name or phone...'}
                className="w-full min-h-[40px] pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setOnlyDueCustomers(false)}
                className={`py-1.5 px-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                  !onlyDueCustomers
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                {isBn ? `সবাই (${customers.length})` : `All (${customers.length})`}
              </button>
              <button
                type="button"
                onClick={() => setOnlyDueCustomers(true)}
                className={`py-1.5 px-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                  onlyDueCustomers
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white text-rose-700 border-rose-200'
                }`}
              >
                {isBn ? `বাকি (${dueCustomerCount})` : `Due Only (${dueCustomerCount})`}
              </button>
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
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCustomerStatement(selectedCustomer, customerMemos, customerPayments)
                      }
                      className="min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-medium rounded-lg flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Printer className="w-4 h-4" />
                      <span>{isBn ? 'বাকির স্টেটমেন্ট' : 'Due Statement'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={openPayModal}
                      className="min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-medium rounded-lg flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Wallet className="w-4 h-4" />
                      <span>{isBn ? 'টাকা জমা নিন' : 'Receive Payment'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-4">
                  <div>
                    <div className="text-xs text-slate-500">{isBn ? 'মোট বিক্রি' : 'Total Sales'}</div>
                    <div className="text-base sm:text-xl font-bold font-mono-nums text-slate-900 mt-0.5">
                      {formatMoney(selectedCustomer.totalSales, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{isBn ? 'মোট পরিশোধ' : 'Total Payments'}</div>
                    <div className="text-base sm:text-xl font-bold font-mono-nums text-emerald-700 mt-0.5">
                      {formatMoney(selectedCustomer.totalPaid, currency)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">{isBn ? 'বর্তমান বাকি' : 'Current Due'}</div>
                    <div className="text-base sm:text-xl font-bold font-mono-nums text-rose-700 mt-0.5">
                      {formatMoney(selectedCustomer.outstandingDue, currency)}
                    </div>
                  </div>
                </div>

                {/* Ledger Reconciliation Strip */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600">
                    {isBn
                      ? `বাকি মেমো: ${openDueMemos.length}টি · মেমোর মোট বকেয়া: `
                      : `Open Due Memos: ${openDueMemos.length} · Sum of Memo Dues: `}
                    <strong className="font-mono-nums text-slate-900">
                      {formatMoney(reconciliation.memoDueSum, currency)}
                    </strong>
                  </span>
                  <span
                    className={`font-semibold ${
                      reconciliation.matched ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {reconciliation.matched
                      ? isBn
                        ? '✓ মেমো ও ক্রেতার হিসাব ১০০% মিলেছে'
                        : '✓ Memo & Customer Ledger Balanced'
                      : isBn
                        ? 'সমন্বয় যাচাই করুন'
                        : 'Check Ledger Balance'}
                  </span>
                </div>

                {/* Combined Multi-Memo Due Calculation Formula */}
                {openDueMemos.length > 0 && (
                  <div className="mt-3 p-3 rounded-xl bg-rose-50/60 border border-rose-200/80 text-xs space-y-1.5">
                    <div className="font-semibold text-rose-900">
                      {isBn
                        ? `একত্রিত বাকি হিসাব (${openDueMemos.length}টি মেমো মিলে):`
                        : `Combined Open Due Breakdown (${openDueMemos.length} ${openDueMemos.length === 1 ? 'memo' : 'memos'}):`}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono-nums text-slate-800">
                      {openDueMemos.map((om, idx) => (
                        <React.Fragment key={om.id}>
                          {idx > 0 && <span className="text-slate-400 font-bold">+</span>}
                          <button
                            type="button"
                            onClick={() => setInstallmentMemoId(om.id)}
                            className="px-2 py-0.5 bg-white border border-rose-200 hover:border-rose-400 rounded-md text-slate-900 cursor-pointer"
                            title={isBn ? 'কিস্তি জমা নিন' : 'Collect on this memo'}
                          >
                            {om.memoNumber}: <strong className="text-rose-700">{formatMoney(om.remainingDue, currency)}</strong>
                          </button>
                        </React.Fragment>
                      ))}
                      <span className="text-slate-500 font-bold">=</span>
                      <span className="px-2.5 py-0.5 bg-rose-700 text-white rounded-md font-bold">
                        {formatMoney(reconciliation.memoDueSum, currency)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Customer Previous Memos */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {isBn
                      ? `মেমো তালিকা ও কিস্তির হিসাব (${customerMemos.length})`
                      : `Invoices / Memos (${customerMemos.length})`}
                  </h3>
                  {openDueMemos.length > 0 && (
                    <span className="text-xs font-medium text-rose-700">
                      {isBn
                        ? `${openDueMemos.length}টি মেমোতে বাকি আছে`
                        : `${openDueMemos.length} with due`}
                    </span>
                  )}
                </div>
                {customerMemos.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No memos for this customer.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-4">{isBn ? 'মেমো #' : 'Memo #'}</th>
                          <th className="py-2.5 px-4">{t.common.date}</th>
                          <th className="py-2.5 px-4 text-right">{isBn ? 'মোট' : 'Total'}</th>
                          <th className="py-2.5 px-4 text-right">{isBn ? 'জমা' : 'Paid'}</th>
                          <th className="py-2.5 px-4 text-right">{isBn ? 'বাকি' : 'Due'}</th>
                          <th className="py-2.5 px-4">{isBn ? 'অবস্থা' : 'Status'}</th>
                          <th className="py-2.5 px-4 text-right">{t.common.actions}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {customerMemos.map((m) => {
                          const instCount = installmentCountByMemo.get(m.id) ?? 0;
                          return (
                            <tr key={m.id} className="hover:bg-slate-50">
                              <td className="py-2.5 px-4 font-mono-nums font-medium text-blue-700 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => onOpenMemo(m)}
                                  className="hover:underline cursor-pointer"
                                >
                                  {m.memoNumber}
                                </button>
                              </td>
                              <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                                {formatDisplayDate(m.memoDate)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono-nums">
                                {formatMoney(m.grandTotal, currency)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono-nums text-emerald-700">
                                <div>{formatMoney(m.netPaid, currency)}</div>
                                {instCount > 0 && (
                                  <div className="text-[10px] text-slate-500 font-sans">
                                    {isBn ? `${instCount} বার জমা` : `${instCount} pmts`}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono-nums font-semibold text-rose-700">
                                {formatMoney(m.remainingDue, currency)}
                              </td>
                              <td className="py-2.5 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                                {getStatusLabel(m.paymentStatus, lang)}
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  {!m.isCancelled && m.remainingDue > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => setInstallmentMemoId(m.id)}
                                      className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Wallet className="w-3 h-3" />
                                      <span>{isBn ? 'কিস্তি জমা' : 'Collect'}</span>
                                    </button>
                                  ) : (
                                    !m.isCancelled && (
                                      <button
                                        type="button"
                                        onClick={() => setInstallmentMemoId(m.id)}
                                        className="px-2 py-1 text-slate-600 hover:text-blue-700 hover:bg-blue-50 text-xs font-medium rounded-md inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <History className="w-3 h-3" />
                                        <span>{isBn ? 'হিসাব' : 'Ledger'}</span>
                                      </button>
                                    )
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => onOpenMemo(m)}
                                    title={isBn ? 'মেমো দেখুন' : 'Preview Memo'}
                                    className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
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

              {/* Customer Payment Installments */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {isBn
                      ? `কিস্তি ও পেমেন্ট হিস্ট্রি (${customerPayments.length})`
                      : `Payment Installments (${customerPayments.length})`}
                  </h3>
                </div>
                {customerPayments.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    {isBn ? 'এখনো কোনো পেমেন্ট রেকর্ড নেই।' : 'No payment records yet.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-4">{isBn ? 'রিসিট #' : 'Receipt #'}</th>
                          <th className="py-2.5 px-4">{t.common.date}</th>
                          <th className="py-2.5 px-4">{isBn ? 'মাধ্যম / নোট' : 'Method / Note'}</th>
                          <th className="py-2.5 px-4">{isBn ? 'মেমো সমন্বয়' : 'Applied to Memos'}</th>
                          <th className="py-2.5 px-4 text-right">{isBn ? 'জমা' : 'Collected'}</th>
                          <th className="py-2.5 px-4 text-right">{isBn ? 'রিসিট' : 'Print'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {customerPayments.map((p) => (
                          <tr key={p.id} className={p.isReversed ? 'opacity-55 bg-slate-50' : ''}>
                            <td className="py-2.5 px-4 font-mono-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                              {p.paymentNumber}
                              {p.isReversed && (
                                <span className="ml-1.5 text-rose-600">({isBn ? 'বাতিল' : 'Reversed'})</span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                              {formatDisplayDate(p.paymentDate)}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-700">
                              <div>{getMethodLabel(p.paymentMethod, lang)}</div>
                              {(p.reference || p.notes) && (
                                <div className="text-[11px] text-slate-500">
                                  {p.reference ? `Ref: ${p.reference} · ` : ''}
                                  {p.notes}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-xs font-mono-nums text-slate-600">
                              {p.allocations.length > 0
                                ? p.allocations
                                    .map((a) => `${a.memoNumber} (${formatMoney(a.allocatedAmount, currency)})`)
                                    .join(', ')
                                : isBn
                                  ? 'সাধারণ হিসাব'
                                  : 'General Account'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono-nums font-semibold text-emerald-700 whitespace-nowrap">
                              {formatMoney(p.netAmount, currency)}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => onOpenPaymentReceipt(p)}
                                className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-md cursor-pointer"
                                title={isBn ? 'রিসিট দেখুন' : 'View Receipt'}
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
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
                  {openDueMemos.map((m) => {
                    const allocated = roundMoney(allocMap[m.id] || 0);
                    const afterDue = roundMoney(Math.max(0, m.remainingDue - allocated));
                    return (
                      <div key={m.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-mono-nums font-semibold text-slate-900">{m.memoNumber}</div>
                          <div className="text-slate-500">
                            {formatDisplayDate(m.memoDate)} ·{' '}
                            {isBn ? 'বাকি' : 'Due'} {formatMoney(m.remainingDue, currency)}
                            {allocated > 0 && (
                              <span className="ml-1 text-emerald-700 font-medium">
                                → {isBn ? 'বাকি থাকবে' : 'After'}: {formatMoney(afterDue, currency)}
                              </span>
                            )}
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
                    );
                  })}
                </div>
              </div>
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
              <div className="flex justify-between text-slate-600">
                <span>{isBn ? 'বর্তমান মোট বাকি:' : 'Current Total Due:'}</span>
                <span className="font-mono-nums font-semibold">
                  {formatMoney(selectedCustomer.outstandingDue, currency)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-slate-900">
                <span>{isBn ? 'জমার পর অবশিষ্ট বাকি:' : 'Remaining Due After Payment:'}</span>
                <span className="font-mono-nums text-rose-700">
                  {formatMoney(
                    roundMoney(Math.max(0, selectedCustomer.outstandingDue - Math.max(0, payAmount))),
                    currency,
                  )}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {isBn ? 'রেফারেন্স / TrxID' : 'Reference / TrxID'}
                </label>
                <input
                  type="text"
                  value={payReference}
                  onChange={(e) => setPayReference(e.target.value)}
                  className="w-full min-h-[40px] px-3 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {isBn ? 'নোট' : 'Notes'}
                </label>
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
                {submitting
                  ? isBn
                    ? 'সংরক্ষণ হচ্ছে...'
                    : 'Saving...'
                  : isBn
                    ? 'পেমেন্ট নিশ্চিত করুন'
                    : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Single-Memo Installment Collection & Reconciliation Modal */}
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
            onOpenMemoPreview(m, items, fmt);
          }}
          onOpenPaymentReceipt={onOpenPaymentReceipt}
        />
      )}
    </div>
  );
};

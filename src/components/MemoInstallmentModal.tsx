import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  History,
  Printer,
  Wallet,
  X,
} from 'lucide-react';
import { getMethodLabel, getStatusLabel, getT } from '../i18n/translations';
import { collectPaymentAtomic, createId, fetchMemoItems } from '../services/firestoreService';
import type {
  AppLanguage,
  BusinessProfile,
  Memo,
  MemoLineItem,
  Payment,
  PaymentMethod,
} from '../types';
import { formatDisplayDate, getDhakaTodayISO } from '../utils/dhakaTime';
import { formatMoney, roundMoney } from '../utils/money';

interface MemoInstallmentModalProps {
  uid: string;
  profile: BusinessProfile;
  memo: Memo;
  payments: Payment[];
  lang: AppLanguage;
  onClose: () => void;
  onDataChanged: () => Promise<void>;
  onOpenMemoPreview: (memo: Memo, items: MemoLineItem[], format: 'a4' | 'thermal') => void;
  onOpenPaymentReceipt: (payment: Payment) => void;
}

export interface MemoInstallmentRow {
  payment: Payment;
  installmentNumber: number;
  allocatedAmount: number;
  cumulativePaid: number;
  runningRemaining: number;
}

export function getMemoInstallmentHistory(memo: Memo, payments: Payment[]): {
  rows: MemoInstallmentRow[];
  reversedRows: { payment: Payment; allocatedAmount: number }[];
  totalAllocatedActive: number;
} {
  const matched = payments
    .filter((p) => p.allocations?.some((a) => a.memoId === memo.id))
    .sort((a, b) => a.seqNumber - b.seqNumber);

  const rows: MemoInstallmentRow[] = [];
  const reversedRows: { payment: Payment; allocatedAmount: number }[] = [];
  let runningPaid = 0;

  for (const p of matched) {
    const alloc = p.allocations.find((a) => a.memoId === memo.id);
    const allocatedAmount = roundMoney(alloc?.allocatedAmount ?? 0);
    if (allocatedAmount <= 0) continue;

    if (p.isReversed) {
      reversedRows.push({ payment: p, allocatedAmount });
      continue;
    }

    runningPaid = roundMoney(runningPaid + allocatedAmount);
    rows.push({
      payment: p,
      installmentNumber: rows.length + 1,
      allocatedAmount,
      cumulativePaid: runningPaid,
      runningRemaining: roundMoney(Math.max(0, memo.grandTotal - runningPaid)),
    });
  }

  return { rows, reversedRows, totalAllocatedActive: runningPaid };
}

export const MemoInstallmentModal: React.FC<MemoInstallmentModalProps> = ({
  uid,
  profile,
  memo,
  payments,
  lang,
  onClose,
  onDataChanged,
  onOpenMemoPreview,
  onOpenPaymentReceipt,
}) => {
  const t = getT(lang);
  const isBn = lang === 'bn';
  const currency = profile.defaultCurrency || '৳';

  const { rows: installmentRows, reversedRows, totalAllocatedActive } = useMemo(
    () => getMemoInstallmentHistory(memo, payments),
    [memo, payments],
  );

  const nextInstallmentNo = installmentRows.length + 1;

  const [payAmount, setPayAmount] = useState<number>(memo.remainingDue > 0 ? memo.remainingDue : 0);
  const [payDate, setPayDate] = useState(() => getDhakaTodayISO());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payReference, setPayReference] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => createId('idemp'));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [justPaid, setJustPaid] = useState<Payment | null>(null);
  const [openingPreview, setOpeningPreview] = useState(false);

  // Sync defaults when memo updates (e.g. after recording one installment and keeping modal open)
  useEffect(() => {
    setPayAmount(memo.remainingDue > 0 ? memo.remainingDue : 0);
    setPayReference('');
    setPayNotes('');
    setIdempotencyKey(createId('idemp'));
    setError('');
  }, [memo.id, memo.remainingDue, memo.netPaid]);

  const appliedNow = roundMoney(Math.min(Math.max(0, payAmount), memo.remainingDue));
  const changeNow = roundMoney(Math.max(0, Math.max(0, payAmount) - memo.remainingDue));
  const projectedPaid = roundMoney(memo.netPaid + appliedNow);
  const projectedDue = roundMoney(Math.max(0, memo.remainingDue - appliedNow));
  const paidPercent =
    memo.grandTotal > 0 ? Math.min(100, Math.round((memo.netPaid / memo.grandTotal) * 100)) : 100;

  const isBalanced =
    installmentRows.length === 0 ||
    Math.abs(roundMoney(totalAllocatedActive - memo.netPaid)) < 0.01;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || memo.isCancelled || memo.remainingDue <= 0) return;

    if (payAmount <= 0) {
      setError(isBn ? 'অনুগ্রহ করে শূন্যের বেশি টাকা লিখুন।' : 'Please enter an amount greater than zero.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const defaultNote = isBn
        ? `${memo.memoNumber} - ${nextInstallmentNo}ম কিস্তি`
        : `${memo.memoNumber} - Installment #${nextInstallmentNo}`;

      const { payment } = await collectPaymentAtomic(uid, {
        idempotencyKey,
        customerId: memo.customerId,
        paymentDate: payDate,
        amountTendered: payAmount,
        paymentMethod: payMethod,
        reference: payReference,
        notes: payNotes.trim() || defaultNote,
        allocations: [{ memoId: memo.id, amount: memo.remainingDue }],
        targetMemoOnly: true,
      });

      setJustPaid(payment);
      await onDataChanged();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isBn
            ? 'পেমেন্ট সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।'
            : 'Failed to record installment payment.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenUpdatedMemo = async () => {
    if (openingPreview) return;
    setOpeningPreview(true);
    try {
      const items = await fetchMemoItems(uid, memo.id);
      onOpenMemoPreview(memo, items, 'a4');
    } finally {
      setOpeningPreview(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-2xl bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-slate-900 font-mono-nums">
                {memo.memoNumber}
              </h3>
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                  memo.paymentStatus === 'paid' || memo.paymentStatus === 'overpaid'
                    ? 'bg-emerald-100 text-emerald-800'
                    : memo.paymentStatus === 'partially_paid'
                      ? 'bg-amber-100 text-amber-800'
                      : memo.paymentStatus === 'cancelled'
                        ? 'bg-slate-200 text-slate-600'
                        : 'bg-rose-100 text-rose-800'
                }`}
              >
                {getStatusLabel(memo.paymentStatus, lang)}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              {memo.customerName}
              {memo.customerPhone ? ` · ${memo.customerPhone}` : ''} ·{' '}
              <span className="font-mono-nums">{formatDisplayDate(memo.memoDate)}</span>
              {memo.dueDate ? (
                <span className="text-rose-700 font-medium">
                  {' '}
                  · {isBn ? 'শেষ তারিখ' : 'Due Date'}: {formatDisplayDate(memo.dueDate)}
                </span>
              ) : null}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleOpenUpdatedMemo}
              disabled={openingPreview}
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{isBn ? 'মেমো প্রিভিউ' : 'View Memo'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Reconciliation Summary Strip */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <div className="text-[11px] font-medium text-slate-500">
                  {isBn ? 'মেমোর মোট বিল' : 'Grand Total'}
                </div>
                <div className="text-base sm:text-lg font-bold font-mono-nums text-slate-900 mt-0.5">
                  {formatMoney(memo.grandTotal, currency)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500">
                  {isBn ? `মোট জমা (${installmentRows.length} কিস্তি)` : `Total Paid (${installmentRows.length} inst.)`}
                </div>
                <div className="text-base sm:text-lg font-bold font-mono-nums text-emerald-700 mt-0.5">
                  {formatMoney(memo.netPaid, currency)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-slate-500">
                  {isBn ? 'অবশিষ্ট বাকি' : 'Remaining Due'}
                </div>
                <div
                  className={`text-base sm:text-lg font-bold font-mono-nums mt-0.5 ${
                    memo.remainingDue > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {formatMoney(memo.remainingDue, currency)}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                <span>
                  {isBn
                    ? `পরিশোধের অগ্রগতি: ${paidPercent}%`
                    : `Payment Progress: ${paidPercent}%`}
                </span>
                <span className={isBalanced ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                  {isBalanced
                    ? isBn
                      ? '✓ কিস্তির হিসাব মিলেছে'
                      : '✓ Installment ledger reconciled'
                    : isBn
                      ? 'হিসাব সমন্বয় প্রয়োজন'
                      : 'Check allocation diff'}
                </span>
              </div>
              <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  style={{ width: `${paidPercent}%` }}
                  className={`h-full transition-all ${
                    memo.remainingDue === 0 ? 'bg-emerald-600' : 'bg-blue-600'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Success Notification for Just-Recorded Installment */}
          {justPaid && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs sm:text-sm text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    {isBn
                      ? `কিস্তি ${justPaid.paymentNumber} (${formatMoney(justPaid.netAmount, currency)}) সফলভাবে জমা হয়েছে!`
                      : `Installment ${justPaid.paymentNumber} (${formatMoney(justPaid.netAmount, currency)}) recorded!`}
                  </div>
                  <div className="text-xs text-emerald-800 mt-0.5">
                    {isBn
                      ? `বর্তমান অবশিষ্ট বাকি: ${formatMoney(memo.remainingDue, currency)}`
                      : `Updated Remaining Due: ${formatMoney(memo.remainingDue, currency)}`}
                    {justPaid.changeAmount > 0 &&
                      ` · ${isBn ? 'ফেরত/ভাঙতি' : 'Change'}: ${formatMoney(justPaid.changeAmount, currency)}`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenPaymentReceipt(justPaid)}
                  className="min-h-[34px] px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isBn ? 'জমার রিসিট' : 'Receipt'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenUpdatedMemo}
                  className="min-h-[34px] px-3 py-1.5 bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isBn ? 'মেমো প্রিন্ট' : 'Updated Memo'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Installment History Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <History className="w-3.5 h-3.5 text-blue-600" />
                <span>
                  {isBn
                    ? `কিস্তি ও জমার হিসাব (${installmentRows.length})`
                    : `Installment & Reconciliation History (${installmentRows.length})`}
                </span>
              </div>
              <span className="text-[11px] font-mono-nums text-slate-500">
                {isBn ? 'শুরু থেকে ধারাবাহিক' : 'Chronological'}
              </span>
            </div>

            {installmentRows.length === 0 && reversedRows.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-500">
                {isBn
                  ? 'এই মেমোতে এখনো কোনো টাকা জমা হয়নি। নিচ থেকে ১ম কিস্তি বা সম্পূর্ণ টাকা জমা নিন।'
                  : 'No payments recorded yet on this memo. Record the first installment below.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/60 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2 px-3">{isBn ? 'কিস্তি' : 'Inst.'}</th>
                      <th className="py-2 px-3">{isBn ? 'তারিখ ও রিসিট' : 'Date & Receipt'}</th>
                      <th className="py-2 px-3">{isBn ? 'মাধ্যম / নোট' : 'Method / Note'}</th>
                      <th className="py-2 px-3 text-right">{isBn ? 'জমা' : 'Paid'}</th>
                      <th className="py-2 px-3 text-right">{isBn ? 'জমার পর বাকি' : 'Bal. After'}</th>
                      <th className="py-2 px-3 text-right">{isBn ? 'রিসিট' : 'Print'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {installmentRows.map((row) => (
                      <tr key={row.payment.id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap">
                          #{row.installmentNumber}
                          <div className="text-[10px] font-normal text-slate-400">
                            {row.payment.sourceType === 'memo_initial'
                              ? isBn
                                ? 'মেমো তৈরি সময়'
                                : 'At Memo'
                              : isBn
                                ? 'কিস্তি আদায়'
                                : 'Installment'}
                          </div>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <div className="font-mono-nums font-semibold text-slate-900">
                            {row.payment.paymentNumber}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-nums">
                            {formatDisplayDate(row.payment.paymentDate)}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-slate-700 max-w-[180px]">
                          <div className="font-medium">{getMethodLabel(row.payment.paymentMethod, lang)}</div>
                          {(row.payment.reference || row.payment.notes) && (
                            <div className="text-[11px] text-slate-500 truncate">
                              {row.payment.reference ? `Ref: ${row.payment.reference}` : row.payment.notes}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-nums font-semibold text-emerald-700 whitespace-nowrap">
                          +{formatMoney(row.allocatedAmount, currency)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-nums font-semibold text-rose-700 whitespace-nowrap">
                          {formatMoney(row.runningRemaining, currency)}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenPaymentReceipt(row.payment)}
                            title={isBn ? 'পেমেন্ট রিসিট' : 'Payment Receipt'}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-md cursor-pointer inline-flex items-center"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {reversedRows.map((rev) => (
                      <tr key={rev.payment.id} className="bg-slate-50 opacity-60 line-through">
                        <td className="py-2 px-3 text-slate-400">—</td>
                        <td className="py-2 px-3 font-mono-nums">
                          {rev.payment.paymentNumber} ({isBn ? 'বাতিল' : 'Reversed'})
                        </td>
                        <td className="py-2 px-3">{getMethodLabel(rev.payment.paymentMethod, lang)}</td>
                        <td className="py-2 px-3 text-right font-mono-nums">
                          {formatMoney(rev.allocatedAmount, currency)}
                        </td>
                        <td className="py-2 px-3 text-right">—</td>
                        <td className="py-2 px-3" />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Record New Installment / Collect Remaining Due */}
          {!memo.isCancelled && memo.remainingDue > 0 ? (
            <form
              onSubmit={handleSubmit}
              className="border border-blue-200 bg-blue-50/35 rounded-xl p-4 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-blue-600" />
                  <h4 className="text-sm font-bold text-slate-900">
                    {isBn
                      ? `নতুন কিস্তি / বাকি জমা নিন (${nextInstallmentNo}ম জমা)`
                      : `Collect Installment #${nextInstallmentNo}`}
                  </h4>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPayAmount(memo.remainingDue)}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-md cursor-pointer"
                  >
                    {isBn
                      ? `পুরো বাকি (${formatMoney(memo.remainingDue, currency)})`
                      : `Full Due (${formatMoney(memo.remainingDue, currency)})`}
                  </button>
                  {memo.remainingDue >= 2 && (
                    <button
                      type="button"
                      onClick={() => setPayAmount(roundMoney(memo.remainingDue / 2))}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-md cursor-pointer"
                    >
                      {isBn ? 'অর্ধেক (৫০%)' : 'Half (50%)'}
                    </button>
                  )}
                </div>
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {isBn ? `এই কিস্তিতে প্রাপ্ত টাকা (${currency}) *` : `Amount Received (${currency}) *`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={payAmount === 0 ? '' : payAmount}
                    onChange={(e) => setPayAmount(Math.max(0, Number(e.target.value) || 0))}
                    placeholder={String(memo.remainingDue)}
                    className="w-full min-h-[42px] px-3 text-base font-bold font-mono-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {isBn ? 'জমা দেওয়ার তারিখ' : 'Payment Date'}
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full min-h-[42px] px-3 text-sm font-mono-nums bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  {isBn ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {(['cash', 'bkash', 'nagad', 'bank_transfer', 'other'] as PaymentMethod[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPayMethod(m)}
                      className={`min-h-[36px] px-2 text-xs font-medium rounded-lg border cursor-pointer truncate ${
                        payMethod === m
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {getMethodLabel(m, lang)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {isBn ? 'রেফারেন্স / TrxID (ঐচ্ছিক)' : 'Reference / TrxID (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={payReference}
                    onChange={(e) => setPayReference(e.target.value)}
                    placeholder={isBn ? 'যেমন: bKash TrxID' : 'e.g., bKash TrxID'}
                    className="w-full min-h-[40px] px-3 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {isBn ? 'নোট / কিস্তির বিবরণ' : 'Installment Note'}
                  </label>
                  <input
                    type="text"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder={isBn ? `${nextInstallmentNo}ম কিস্তি` : `Installment #${nextInstallmentNo}`}
                    className="w-full min-h-[40px] px-3 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              {/* Live Before -> After Reconciliation Preview */}
              <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>{isBn ? 'এই জমার পর মোট পরিশোধিত হবে:' : 'New Total Paid After This:'}</span>
                  <span className="font-mono-nums font-semibold text-emerald-700">
                    {formatMoney(memo.netPaid, currency)} + {formatMoney(appliedNow, currency)} ={' '}
                    {formatMoney(projectedPaid, currency)}
                  </span>
                </div>
                <div className="flex justify-between font-bold">
                  <span className="text-slate-800">
                    {isBn ? 'জমার পর অবশিষ্ট বাকি থাকবে:' : 'Remaining Due After Payment:'}
                  </span>
                  <span
                    className={`font-mono-nums ${
                      projectedDue === 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatMoney(projectedDue, currency)}{' '}
                    {projectedDue === 0
                      ? isBn
                        ? '(সম্পূর্ণ পরিশোধিত)'
                        : '(Fully Paid)'
                      : isBn
                        ? '(আংশিক বাকি)'
                        : '(Partially Paid)'}
                  </span>
                </div>
                {changeNow > 0 && (
                  <div className="flex justify-between text-blue-700 font-semibold">
                    <span>{isBn ? 'ক্রেতাকে ফেরত / ভাঙতি:' : 'Change to Return:'}</span>
                    <span className="font-mono-nums">{formatMoney(changeNow, currency)}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                >
                  {t.common.close}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[40px] px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {submitting
                    ? isBn
                      ? 'হিসাব আপডেট হচ্ছে...'
                      : 'Updating Ledger...'
                    : isBn
                      ? 'কিস্তি জমা করুন'
                      : 'Record Installment'}
                </button>
              </div>
            </form>
          ) : (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm text-emerald-900 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {memo.isCancelled
                    ? isBn
                      ? 'এই মেমোটি বাতিল করা হয়েছে।'
                      : 'This memo has been cancelled.'
                    : isBn
                      ? 'এই মেমোর সমস্ত বকেয়া পরিশোধ হয়ে গেছে এবং হিসাব মিলেছে।'
                      : 'This memo is fully settled with zero remaining due.'}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 bg-white border border-emerald-300 text-emerald-800 text-xs font-semibold rounded-lg cursor-pointer shrink-0"
              >
                {t.common.close}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

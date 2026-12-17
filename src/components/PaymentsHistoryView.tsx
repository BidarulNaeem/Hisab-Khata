import React, { useMemo, useState } from 'react';
import { Printer, RotateCcw, Search } from 'lucide-react';
import { getMethodLabel, getT } from '../i18n/translations';
import { reversePaymentAtomic } from '../services/firestoreService';
import type { AppLanguage, BusinessProfile, Payment, PaymentMethod } from '../types';
import { formatDisplayDate } from '../utils/dhakaTime';
import { formatMoney } from '../utils/money';

interface PaymentsHistoryViewProps {
  uid: string;
  profile: BusinessProfile;
  payments: Payment[];
  lang: AppLanguage;
  onDataChanged: () => Promise<void>;
  onOpenPaymentReceipt: (payment: Payment) => void;
}

export const PaymentsHistoryView: React.FC<PaymentsHistoryViewProps> = ({
  uid,
  profile,
  payments,
  lang,
  onDataChanged,
  onOpenPaymentReceipt,
}) => {
  const t = getT(lang);
  const currency = profile.defaultCurrency || '৳';
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<PaymentMethod | 'all'>('all');
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter !== 'all' && p.paymentMethod !== methodFilter) return false;
      if (!q) return true;
      return (
        p.paymentNumber.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.customerPhone.toLowerCase().includes(q) ||
        (p.reference || '').toLowerCase().includes(q)
      );
    });
  }, [payments, search, methodFilter]);

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingId || busy) return;
    setBusy(true);
    try {
      await reversePaymentAtomic(uid, reversingId, reverseReason || 'Payment reversed by owner');
      setReversingId(null);
      setReverseReason('');
      await onDataChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          {t.nav.payments} ({payments.length})
        </h1>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by PAY-#, customer, phone, or TrxID..."
            className="w-full min-h-[42px] pl-9 pr-3 bg-white border border-slate-200 rounded-xl text-sm"
          />
        </div>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value as PaymentMethod | 'all')}
          className="min-h-[42px] px-3 bg-white border border-slate-200 rounded-xl text-sm"
        >
          <option value="all">All Methods</option>
          <option value="cash">{getMethodLabel('cash', lang)}</option>
          <option value="bkash">{getMethodLabel('bkash', lang)}</option>
          <option value="nagad">{getMethodLabel('nagad', lang)}</option>
          <option value="bank_transfer">{getMethodLabel('bank_transfer', lang)}</option>
          <option value="other">{getMethodLabel('other', lang)}</option>
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">{t.common.noResults}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Receipt #</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Allocations</th>
                  <th className="py-3 px-4 text-right">Net Collected</th>
                  <th className="py-3 px-4 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className={p.isReversed ? 'opacity-60 bg-slate-50' : 'hover:bg-slate-50/70'}>
                    <td className="py-3 px-4 font-mono-nums font-medium text-slate-900 whitespace-nowrap">
                      {p.paymentNumber}
                      {p.isReversed && <span className="ml-2 text-xs text-rose-600">(Reversed)</span>}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {formatDisplayDate(p.paymentDate)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{p.customerName}</div>
                      <div className="text-xs text-slate-500 font-mono-nums">{p.customerPhone}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {getMethodLabel(p.paymentMethod, lang)}
                      {p.reference && <div className="text-slate-400 font-mono-nums">{p.reference}</div>}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 font-mono-nums">
                      {p.allocations.length > 0
                        ? p.allocations.map((a) => a.memoNumber).join(', ')
                        : 'General Account'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-nums font-semibold text-emerald-700">
                      {formatMoney(p.netAmount, currency)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenPaymentReceipt(p)}
                          className="px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Receipt</span>
                        </button>
                        {!p.isReversed && (
                          <button
                            type="button"
                            onClick={() => setReversingId(p.id)}
                            title="Reverse Payment"
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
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
      </div>

      {reversingId && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleReverse}
            className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">Reverse Payment</h3>
            <p className="text-xs text-slate-600">
              Payment history is never silently deleted. This creates an immutable reversal transaction and restores the customer due balance.
            </p>
            <input
              type="text"
              required
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="Reason for reversal..."
              className="w-full min-h-[40px] px-3 text-sm border border-slate-200 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReversingId(null)}
                className="px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                {t.memo.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                {busy ? 'Reversing...' : 'Confirm Reversal'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

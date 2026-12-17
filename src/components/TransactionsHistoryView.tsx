import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Search } from 'lucide-react';
import { getMethodLabel, getT, getTrxTypeLabel } from '../i18n/translations';
import type { AppLanguage, BusinessProfile, TransactionRecord, TransactionType } from '../types';
import { formatDisplayDate } from '../utils/dhakaTime';
import { formatMoney } from '../utils/money';

interface TransactionsHistoryViewProps {
  profile: BusinessProfile;
  transactions: TransactionRecord[];
  lang: AppLanguage;
}

export const TransactionsHistoryView: React.FC<TransactionsHistoryViewProps> = ({
  profile,
  transactions,
  lang,
}) => {
  const t = getT(lang);
  const currency = profile.defaultCurrency || '৳';

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TransactionType | 'all'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [ascending, setAscending] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = transactions.filter((trx) => {
      if (typeFilter !== 'all' && trx.transactionType !== typeFilter) return false;
      if (fromDate && trx.transactionDate < fromDate) return false;
      if (toDate && trx.transactionDate > toDate) return false;
      if (!q) return true;
      return (
        trx.transactionNumber.toLowerCase().includes(q) ||
        trx.customerName.toLowerCase().includes(q) ||
        trx.customerPhone.toLowerCase().includes(q) ||
        (trx.relatedMemoNumber || '').toLowerCase().includes(q) ||
        (trx.notes || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const cmpDate = a.transactionDate.localeCompare(b.transactionDate);
      const cmp = cmpDate !== 0 ? cmpDate : a.seqNumber - b.seqNumber;
      return ascending ? cmp : -cmp;
    });
  }, [transactions, search, typeFilter, fromDate, toDate, ascending]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          {t.nav.transactions} ({transactions.length})
        </h1>
        <button
          type="button"
          onClick={() => setAscending((v) => !v)}
          className="min-h-[38px] px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          <span>{ascending ? 'Oldest First' : 'Newest First'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-4 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search TRX-#, INV-#, customer..."
            className="w-full min-h-[42px] pl-9 pr-3 bg-white border border-slate-200 rounded-xl text-sm"
          />
        </div>
        <div className="sm:col-span-3">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TransactionType | 'all')}
            className="w-full min-h-[42px] px-3 bg-white border border-slate-200 rounded-xl text-sm"
          >
            <option value="all">All Event Types</option>
            <option value="new_sale">{t.trxTypes.new_sale}</option>
            <option value="customer_payment">{t.trxTypes.customer_payment}</option>
            <option value="previous_due_payment">{t.trxTypes.previous_due_payment}</option>
            <option value="invoice_correction">{t.trxTypes.invoice_correction}</option>
            <option value="payment_reversal">{t.trxTypes.payment_reversal}</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            aria-label="From Date"
            className="w-full min-h-[42px] px-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono-nums"
          />
        </div>
        <div className="sm:col-span-2">
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            aria-label="To Date"
            className="w-full min-h-[42px] px-2.5 bg-white border border-slate-200 rounded-xl text-xs font-mono-nums"
          />
        </div>
        {(fromDate || toDate || typeFilter !== 'all' || search) && (
          <div className="sm:col-span-1">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setTypeFilter('all');
                setFromDate('');
                setToDate('');
              }}
              className="w-full min-h-[42px] px-2 text-xs font-medium text-blue-600 bg-blue-50 rounded-xl cursor-pointer"
            >
              Reset
            </button>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">{t.common.noResults}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">TRX Serial</th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Related Memo</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((trx) => (
                  <tr key={trx.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-nums font-semibold text-slate-900 whitespace-nowrap">
                      {trx.transactionNumber}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono-nums text-slate-600 whitespace-nowrap">
                      <div>{formatDisplayDate(trx.transactionDate)}</div>
                      <div className="text-[11px] text-slate-400">{trx.businessDateTime.slice(11)}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{trx.customerName}</div>
                      <div className="text-xs text-slate-500 font-mono-nums">{trx.customerPhone}</div>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                      {getTrxTypeLabel(trx.transactionType, lang)}
                    </td>
                    <td className="py-3 px-4 font-mono-nums text-xs text-blue-700 whitespace-nowrap">
                      {trx.relatedMemoNumber || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {getMethodLabel(trx.paymentMethod, lang)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-nums font-semibold whitespace-nowrap ${
                        trx.amount < 0 ? 'text-rose-700' : 'text-slate-900'
                      }`}
                    >
                      {formatMoney(trx.amount, currency)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                      {trx.notes || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

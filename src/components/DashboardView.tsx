import React, { useMemo } from 'react';
import { getStatusLabel, getT, getTrxTypeLabel } from '../i18n/translations';
import type {
  AppLanguage,
  BusinessProfile,
  Customer,
  Memo,
  NavSection,
  Payment,
  TransactionRecord,
} from '../types';
import { addDaysToISO, formatDisplayDate, getDhakaTodayISO } from '../utils/dhakaTime';
import { formatMoney, roundMoney } from '../utils/money';

interface DashboardViewProps {
  profile: BusinessProfile;
  customers: Customer[];
  memos: Memo[];
  payments: Payment[];
  transactions: TransactionRecord[];
  lang: AppLanguage;
  onNavigate: (section: NavSection) => void;
  onOpenMemo: (memo: Memo) => void;
  onOpenCustomerLedger: (customerId: string) => void;
  onOpenDueMemos?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  customers,
  memos,
  payments,
  transactions,
  lang,
  onNavigate,
  onOpenMemo,
  onOpenCustomerLedger,
  onOpenDueMemos,
}) => {
  const t = getT(lang);
  const currency = profile.defaultCurrency || '৳';
  const todayISO = getDhakaTodayISO();

  const metrics = useMemo(() => {
    const activeMemos = memos.filter((m) => !m.isCancelled);
    const cancelledMemoIds = new Set(memos.filter((m) => m.isCancelled).map((m) => m.id));
    const inactivePaymentIds = new Set<string>();

    const effectivePayments = payments
      .map((p) => {
        if (p.isReversed) {
          inactivePaymentIds.add(p.id);
          return null;
        }
        const allocs = p.allocations ?? [];
        if (allocs.length === 0) {
          return { payment: p, effectiveAmount: Number(p.netAmount || 0) };
        }
        const cancelledAllocated = allocs
          .filter((a) => cancelledMemoIds.has(a.memoId))
          .reduce((s, a) => s + Number(a.allocatedAmount || 0), 0);
        const effectiveAmount = roundMoney(Math.max(0, Number(p.netAmount || 0) - cancelledAllocated));
        if (effectiveAmount <= 0) {
          inactivePaymentIds.add(p.id);
          return null;
        }
        return { payment: p, effectiveAmount };
      })
      .filter((entry): entry is { payment: Payment; effectiveAmount: number } => entry !== null);

    // IMPORTANT ACCOUNTING RULE:
    // Sales calculated from active memos only (grandTotal)
    // Cash collections calculated from active payments only (effective netAmount) - never double-counted
    // Outstanding balances calculated separately from active customer/memo dues
    const totalSales = roundMoney(activeMemos.reduce((acc, m) => acc + Number(m.grandTotal || 0), 0));
    const totalReceived = roundMoney(
      effectivePayments.reduce((acc, entry) => acc + entry.effectiveAmount, 0),
    );
    const totalOutstandingDue = roundMoney(
      customers.reduce((acc, c) => acc + Number(c.outstandingDue || 0), 0),
    );

    const todaysMemos = activeMemos.filter((m) => m.memoDate === todayISO);
    const todaysSales = roundMoney(todaysMemos.reduce((acc, m) => acc + Number(m.grandTotal || 0), 0));
    const todaysNewDue = roundMoney(todaysMemos.reduce((acc, m) => acc + Number(m.remainingDue || 0), 0));

    const todaysCollections = roundMoney(
      effectivePayments
        .filter((entry) => entry.payment.paymentDate === todayISO)
        .reduce((acc, entry) => acc + entry.effectiveAmount, 0),
    );

    // 14-day series for charts
    const days: string[] = [];
    for (let i = 13; i >= 0; i--) {
      days.push(addDaysToISO(todayISO, -i));
    }

    const salesSeries = days.map((d) => ({
      date: d,
      label: d.slice(8, 10),
      value: roundMoney(
        activeMemos.filter((m) => m.memoDate === d).reduce((s, m) => s + m.grandTotal, 0),
      ),
    }));

    const collectionSeries = days.map((d) => ({
      date: d,
      label: d.slice(8, 10),
      value: roundMoney(
        effectivePayments
          .filter((entry) => entry.payment.paymentDate === d)
          .reduce((s, entry) => s + entry.effectiveAmount, 0),
      ),
    }));

    const paidCount = activeMemos.filter((m) => m.paymentStatus === 'paid' || m.paymentStatus === 'overpaid').length;
    const partialCount = activeMemos.filter((m) => m.paymentStatus === 'partially_paid').length;
    const unpaidCount = activeMemos.filter((m) => m.paymentStatus === 'unpaid').length;

    return {
      activeMemos,
      cancelledMemoIds,
      inactivePaymentIds,
      totalSales,
      totalReceived,
      totalOutstandingDue,
      totalMemos: activeMemos.length,
      totalCustomers: customers.length,
      todaysSales,
      todaysCollections,
      todaysNewDue,
      salesSeries,
      collectionSeries,
      paidCount,
      partialCount,
      unpaidCount,
    };
  }, [customers, memos, payments, todayISO]);

  const topDueCustomers = useMemo(
    () =>
      [...customers]
        .filter((c) => c.outstandingDue > 0)
        .sort((a, b) => b.outstandingDue - a.outstandingDue)
        .slice(0, 6),
    [customers],
  );

  const recentMemos = useMemo(() => metrics.activeMemos.slice(0, 6), [metrics.activeMemos]);
  const recentTransactions = useMemo(
    () =>
      transactions
        .filter((trx) => {
          if (trx.transactionType === 'payment_reversal') return false;
          if (trx.relatedMemoId && metrics.cancelledMemoIds.has(trx.relatedMemoId)) return false;
          if (trx.relatedPaymentId && metrics.inactivePaymentIds.has(trx.relatedPaymentId)) return false;
          return true;
        })
        .slice(0, 6),
    [transactions, metrics.cancelledMemoIds, metrics.inactivePaymentIds],
  );

  const maxSalesBar = Math.max(1, ...metrics.salesSeries.map((s) => s.value));
  const maxCollBar = Math.max(1, ...metrics.collectionSeries.map((s) => s.value));
  const collectionPct =
    metrics.totalSales > 0 ? Math.min(100, Math.round((metrics.totalReceived / metrics.totalSales) * 100)) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {t.dashboard.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t.dashboard.subtitle}</p>
        </div>
      </div>

      {/* 8 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t.dashboard.totalSales}</div>
          <div className="text-xl sm:text-2xl font-bold text-slate-900 font-mono-nums mt-1.5">
            {formatMoney(metrics.totalSales, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t.dashboard.totalReceived}</div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-700 font-mono-nums mt-1.5">
            {formatMoney(metrics.totalReceived, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t.dashboard.totalOutstandingDue}</div>
          <div className="text-xl sm:text-2xl font-bold text-rose-700 font-mono-nums mt-1.5">
            {formatMoney(metrics.totalOutstandingDue, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">
            {t.dashboard.totalMemos} · {t.dashboard.totalCustomers}
          </div>
          <div className="text-xl sm:text-2xl font-bold text-slate-900 font-mono-nums mt-1.5">
            {metrics.totalMemos} <span className="text-slate-400 font-normal text-base">/</span>{' '}
            {metrics.totalCustomers}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t.dashboard.todaysSales}</div>
          <div className="text-lg sm:text-xl font-bold text-blue-700 font-mono-nums mt-1.5">
            {formatMoney(metrics.todaysSales, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t.dashboard.todaysCollections}</div>
          <div className="text-lg sm:text-xl font-bold text-emerald-700 font-mono-nums mt-1.5">
            {formatMoney(metrics.todaysCollections, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t.dashboard.todaysNewDue}</div>
          <div className="text-lg sm:text-xl font-bold text-amber-700 font-mono-nums mt-1.5">
            {formatMoney(metrics.todaysNewDue, currency)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">{t.dashboard.collectedRatio}</div>
          <div className="text-lg sm:text-xl font-bold text-slate-900 font-mono-nums mt-1.5">
            {collectionPct}%
          </div>
        </div>
      </div>

      {/* Charts Row: Sales Overview, Collection Overview, Outstanding Due Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Sales Overview Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">{t.dashboard.salesOverview}</h2>
            <span className="text-xs text-slate-500 font-mono-nums">
              {formatMoney(metrics.salesSeries.reduce((s, d) => s + d.value, 0), currency)}
            </span>
          </div>
          <div className="h-36 flex items-end gap-1.5 pt-2">
            {metrics.salesSeries.map((bar) => {
              const heightPct = Math.max(4, Math.round((bar.value / maxSalesBar) * 100));
              return (
                <div key={bar.date} className="flex-1 flex flex-col items-center gap-1 group">
                  <div className="w-full h-28 flex items-end">
                    <div
                      title={`${bar.date}: ${formatMoney(bar.value, currency)}`}
                      style={{ height: `${bar.value > 0 ? heightPct : 3}%` }}
                      className={`w-full rounded-t-sm transition-colors ${
                        bar.value > 0 ? 'bg-blue-600 group-hover:bg-blue-700' : 'bg-slate-100'
                      }`}
                    />
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono-nums">{bar.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Collection Overview Chart */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900">{t.dashboard.collectionOverview}</h2>
            <span className="text-xs text-emerald-700 font-mono-nums">
              {formatMoney(metrics.collectionSeries.reduce((s, d) => s + d.value, 0), currency)}
            </span>
          </div>
          <div className="h-36 flex items-end gap-1.5 pt-2">
            {metrics.collectionSeries.map((bar) => {
              const heightPct = Math.max(4, Math.round((bar.value / maxCollBar) * 100));
              return (
                <div key={bar.date} className="flex-1 flex flex-col items-center gap-1 group">
                  <div className="w-full h-28 flex items-end">
                    <div
                      title={`${bar.date}: ${formatMoney(bar.value, currency)}`}
                      style={{ height: `${bar.value > 0 ? heightPct : 3}%` }}
                      className={`w-full rounded-t-sm transition-colors ${
                        bar.value > 0 ? 'bg-emerald-600 group-hover:bg-emerald-700' : 'bg-slate-100'
                      }`}
                    />
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono-nums">{bar.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Outstanding Due Overview */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 mb-3">{t.dashboard.dueOverview}</h2>
            <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex mb-4">
              {metrics.totalSales > 0 ? (
                <>
                  <div
                    style={{ width: `${collectionPct}%` }}
                    className="bg-emerald-600 h-full"
                    title={`Collected: ${collectionPct}%`}
                  />
                  <div
                    style={{ width: `${100 - collectionPct}%` }}
                    className="bg-rose-500 h-full"
                    title={`Due: ${100 - collectionPct}%`}
                  />
                </>
              ) : (
                <div className="w-full bg-slate-200 h-full" />
              )}
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>{t.status.paid}</span>
                <span className="font-mono-nums font-semibold text-slate-900">{metrics.paidCount}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>{t.status.partially_paid}</span>
                <span className="font-mono-nums font-semibold text-amber-700">{metrics.partialCount}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>{t.status.unpaid}</span>
                <span className="font-mono-nums font-semibold text-rose-700">{metrics.unpaidCount}</span>
              </div>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-2">
            {(metrics.partialCount > 0 || metrics.unpaidCount > 0) && onOpenDueMemos && (
              <button
                type="button"
                onClick={onOpenDueMemos}
                className="w-full py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer"
              >
                {lang === 'bn'
                  ? `বাকি ও আংশিক মেমো আদায় (${metrics.partialCount + metrics.unpaidCount})`
                  : `Collect Due Memos (${metrics.partialCount + metrics.unpaidCount})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="w-full py-2 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-lg border border-blue-200 transition-colors cursor-pointer"
            >
              {t.nav.reports}
            </button>
          </div>
        </div>
      </div>

      {/* Lists Row: Top Due Customers, Recent Memos, Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Top Customers by Outstanding Due */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">{t.dashboard.topDueCustomers}</h2>
            <button
              type="button"
              onClick={() => onNavigate('customer_accounts')}
              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
            >
              {t.common.view}
            </button>
          </div>
          {topDueCustomers.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">{t.dashboard.noDataYet}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {topDueCustomers.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenCustomerLedger(c.id)}
                  className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 rounded-md px-1 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{c.name}</div>
                    <div className="text-xs text-slate-500 font-mono-nums">{c.phone}</div>
                  </div>
                  <div className="text-sm font-semibold text-rose-700 font-mono-nums shrink-0">
                    {formatMoney(c.outstandingDue, currency)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Recent Memos */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">{t.dashboard.recentMemos}</h2>
            <button
              type="button"
              onClick={() => onNavigate('all_memos')}
              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
            >
              {t.common.view}
            </button>
          </div>
          {recentMemos.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">{t.dashboard.noDataYet}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentMemos.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onOpenMemo(m)}
                  className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 rounded-md px-1 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {m.memoNumber} · {m.customerName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatDisplayDate(m.memoDate)} · {getStatusLabel(m.paymentStatus, lang)}
                    </div>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 font-mono-nums shrink-0">
                    {formatMoney(m.grandTotal, currency)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Recent Transactions */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">{t.dashboard.recentTransactions}</h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
            >
              {t.common.view}
            </button>
          </div>
          {recentTransactions.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">{t.dashboard.noDataYet}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentTransactions.map((trx) => (
                <div key={trx.id} className="py-2.5 flex items-center justify-between gap-2 px-1">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {getTrxTypeLabel(trx.transactionType, lang)} · {trx.customerName}
                    </div>
                    <div className="text-xs text-slate-500 font-mono-nums">
                      {trx.transactionNumber} · {formatDisplayDate(trx.transactionDate)}
                    </div>
                  </div>
                  <div
                    className={`text-sm font-semibold font-mono-nums shrink-0 ${
                      trx.amount < 0 ? 'text-rose-700' : 'text-slate-900'
                    }`}
                  >
                    {formatMoney(trx.amount, currency)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

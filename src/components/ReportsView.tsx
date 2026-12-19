import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { getStatusLabel, getT } from '../i18n/translations';
import type { AppLanguage, BusinessProfile, Customer, Memo, Payment } from '../types';
import {
  formatDisplayDate,
  getDhakaTodayISO,
  getReportDateRange,
  type ReportPeriodType,
} from '../utils/dhakaTime';
import { exportFinancialReportToExcel, type ReportSummaryPayload } from '../utils/excelExport';
import { formatMoney, roundMoney } from '../utils/money';
import { exportDomElementToPdf } from '../utils/pdfGenerator';

interface ReportsViewProps {
  profile: BusinessProfile;
  customers: Customer[];
  memos: Memo[];
  payments: Payment[];
  lang: AppLanguage;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  profile,
  customers,
  memos,
  payments,
  lang,
}) => {
  const t = getT(lang);
  const currency = profile.defaultCurrency || '৳';
  const todayISO = getDhakaTodayISO();

  const [period, setPeriod] = useState<ReportPeriodType>('weekly');
  const [dailyDate, setDailyDate] = useState(todayISO);
  const [weeklyRefDate, setWeeklyRefDate] = useState(todayISO);
  const [monthYear, setMonthYear] = useState(todayISO.slice(0, 7));
  const [year, setYear] = useState(todayISO.slice(0, 4));
  const [customFrom, setCustomFrom] = useState(todayISO.slice(0, 8) + '01');
  const [customTo, setCustomTo] = useState(todayISO);
  const [exportingPdf, setExportingPdf] = useState(false);

  const printableRef = useRef<HTMLDivElement | null>(null);

  const range = useMemo(
    () =>
      getReportDateRange({
        period,
        dailyDate,
        weeklyRefDate,
        monthYear,
        year,
        customFrom,
        customTo,
      }),
    [period, dailyDate, weeklyRefDate, monthYear, year, customFrom, customTo],
  );

  const report: ReportSummaryPayload = useMemo(() => {
    const cancelledMemoIds = new Set(memos.filter((m) => m.isCancelled).map((m) => m.id));
    const periodMemos = memos.filter(
      (m) => !m.isCancelled && m.memoDate >= range.from && m.memoDate <= range.to,
    );
    const periodPayments = payments
      .filter((p) => !p.isReversed && p.paymentDate >= range.from && p.paymentDate <= range.to)
      .map((p) => {
        const allocs = p.allocations ?? [];
        if (allocs.length === 0) return p;
        const cancelledAllocated = allocs
          .filter((a) => cancelledMemoIds.has(a.memoId))
          .reduce((s, a) => s + Number(a.allocatedAmount || 0), 0);
        if (cancelledAllocated <= 0) return p;
        const netAmount = roundMoney(Math.max(0, Number(p.netAmount || 0) - cancelledAllocated));
        if (netAmount <= 0) return null;
        return { ...p, netAmount };
      })
      .filter((p): p is Payment => p !== null);

    const totalSales = roundMoney(periodMemos.reduce((s, m) => s + m.grandTotal, 0));
    const totalReceived = roundMoney(periodPayments.reduce((s, p) => s + p.netAmount, 0));
    const newOutstandingDue = roundMoney(periodMemos.reduce((s, m) => s + m.remainingDue, 0));
    const allTimeOutstandingDue = roundMoney(
      customers.reduce((s, c) => s + Number(c.outstandingDue || 0), 0),
    );

    const paidMemos = periodMemos.filter(
      (m) => m.paymentStatus === 'paid' || m.paymentStatus === 'overpaid',
    ).length;
    const partialMemos = periodMemos.filter((m) => m.paymentStatus === 'partially_paid').length;
    const unpaidMemos = periodMemos.filter((m) => m.paymentStatus === 'unpaid').length;

    return {
      periodLabel: range.label,
      from: range.from,
      to: range.to,
      totalSales,
      totalReceived,
      newOutstandingDue,
      paymentsCollectedCount: periodPayments.length,
      allTimeOutstandingDue,
      totalMemos: periodMemos.length,
      paidMemos,
      partialMemos,
      unpaidMemos,
      memos: periodMemos,
      payments: periodPayments,
    };
  }, [memos, payments, customers, range]);

  const availableYears = useMemo(() => {
    const curYear = Number(todayISO.slice(0, 4));
    const years = new Set<string>([String(curYear), String(curYear - 1), String(curYear - 2)]);
    memos.forEach((m) => years.add(m.memoDate.slice(0, 4)));
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [memos, todayISO]);

  const handleDownloadPdf = async () => {
    if (!printableRef.current || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportDomElementToPdf(
        printableRef.current,
        `${profile.businessName.replace(/[^a-zA-Z0-9]+/g, '_')}_Report_${range.from}_${range.to}.pdf`,
      );
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {t.nav.reports}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Bangladesh Timezone (Asia/Dhaka) · Business Week: Saturday to Friday
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={exportingPdf}
            className="min-h-[40px] px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>{exportingPdf ? 'Generating PDF...' : 'PDF Report'}</span>
          </button>
          <button
            type="button"
            onClick={() => exportFinancialReportToExcel(profile, report)}
            className="min-h-[40px] px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-medium rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>{t.common.print}</span>
          </button>
        </div>
      </div>

      {/* Period Filter Bar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {(['daily', 'weekly', 'monthly', 'yearly', 'custom'] as ReportPeriodType[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer capitalize ${
                period === p
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {p === 'weekly' ? 'Weekly (Sat–Fri)' : p}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm">
          {period === 'daily' && (
            <input
              type="date"
              value={dailyDate}
              onChange={(e) => setDailyDate(e.target.value)}
              className="min-h-[40px] px-3 border border-slate-200 rounded-lg font-mono-nums"
            />
          )}
          {period === 'weekly' && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-600">Any day in week:</span>
              <input
                type="date"
                value={weeklyRefDate}
                onChange={(e) => setWeeklyRefDate(e.target.value)}
                className="min-h-[40px] px-3 border border-slate-200 rounded-lg font-mono-nums"
              />
            </div>
          )}
          {period === 'monthly' && (
            <input
              type="month"
              value={monthYear}
              onChange={(e) => setMonthYear(e.target.value)}
              className="min-h-[40px] px-3 border border-slate-200 rounded-lg font-mono-nums"
            />
          )}
          {period === 'yearly' && (
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="min-h-[40px] px-3 border border-slate-200 rounded-lg font-mono-nums"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
          {period === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="min-h-[40px] px-3 border border-slate-200 rounded-lg font-mono-nums"
              />
              <span className="text-xs text-slate-500">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="min-h-[40px] px-3 border border-slate-200 rounded-lg font-mono-nums"
              />
            </div>
          )}
          <span className="text-xs text-slate-500 font-medium">{range.label}</span>
        </div>
      </div>

      {/* Printable Report Surface */}
      <div ref={printableRef} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6">
        <div className="border-b border-slate-200 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{profile.businessName}</h2>
            <p className="text-xs text-slate-600">Financial Report · {range.label}</p>
          </div>
          <div className="text-xs font-mono-nums text-slate-500">
            Period: {formatDisplayDate(range.from)} — {formatDisplayDate(range.to)}
          </div>
        </div>

        {/* Period Metrics vs All-Time Accumulated Due */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="p-3.5 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">Total Sales (Period)</div>
            <div className="text-lg font-bold font-mono-nums text-slate-900 mt-1">
              {formatMoney(report.totalSales, currency)}
            </div>
          </div>
          <div className="p-3.5 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">Total Received (Period)</div>
            <div className="text-lg font-bold font-mono-nums text-emerald-700 mt-1">
              {formatMoney(report.totalReceived, currency)}
            </div>
          </div>
          <div className="p-3.5 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">New Due (Period)</div>
            <div className="text-lg font-bold font-mono-nums text-amber-700 mt-1">
              {formatMoney(report.newOutstandingDue, currency)}
            </div>
          </div>
          <div className="p-3.5 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">Payments Collected</div>
            <div className="text-lg font-bold font-mono-nums text-slate-900 mt-1">
              {report.paymentsCollectedCount}
            </div>
          </div>
          <div className="p-3.5 border border-rose-200 bg-rose-50/40 rounded-lg col-span-2 sm:col-span-1">
            <div className="text-xs text-rose-800 font-medium">Accumulated Total Due (All-Time)</div>
            <div className="text-lg font-bold font-mono-nums text-rose-700 mt-1">
              {formatMoney(report.allTimeOutstandingDue, currency)}
            </div>
          </div>
        </div>

        {/* Memo Breakdown */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-y border-slate-200 py-3">
          <div>
            Total Memos: <strong className="font-mono-nums text-slate-900">{report.totalMemos}</strong>
          </div>
          <div>
            Paid Memos: <strong className="font-mono-nums text-emerald-700">{report.paidMemos}</strong>
          </div>
          <div>
            Partially Paid: <strong className="font-mono-nums text-amber-700">{report.partialMemos}</strong>
          </div>
          <div>
            Unpaid Memos: <strong className="font-mono-nums text-rose-700">{report.unpaidMemos}</strong>
          </div>
        </div>

        {/* Period Memos Table */}
        <div>
          <h3 className="text-sm font-semibold text-slate-900 mb-2">
            Memos in Selected Period ({report.memos.length})
          </h3>
          {report.memos.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No memos recorded in this date range.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                    <th className="py-2 px-3">Memo #</th>
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Customer</th>
                    <th className="py-2 px-3 text-right">Total</th>
                    <th className="py-2 px-3 text-right">Net Paid</th>
                    <th className="py-2 px-3 text-right">New Due</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.memos.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2 px-3 font-mono-nums font-medium">{m.memoNumber}</td>
                      <td className="py-2 px-3 font-mono-nums">{m.memoDate}</td>
                      <td className="py-2 px-3">{m.customerName}</td>
                      <td className="py-2 px-3 text-right font-mono-nums">
                        {formatMoney(m.grandTotal, currency)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-nums text-emerald-700">
                        {formatMoney(m.netPaid, currency)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-nums text-rose-700">
                        {formatMoney(m.remainingDue, currency)}
                      </td>
                      <td className="py-2 px-3">{getStatusLabel(m.paymentStatus, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

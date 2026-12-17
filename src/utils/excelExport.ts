import * as XLSX from 'xlsx';
import type { BusinessProfile, Memo, Payment } from '../types';

export interface ReportSummaryPayload {
  periodLabel: string;
  from: string;
  to: string;
  totalSales: number;
  totalReceived: number;
  newOutstandingDue: number;
  paymentsCollectedCount: number;
  allTimeOutstandingDue: number;
  totalMemos: number;
  paidMemos: number;
  partialMemos: number;
  unpaidMemos: number;
  memos: Memo[];
  payments: Payment[];
}

export function exportFinancialReportToExcel(
  profile: BusinessProfile,
  report: ReportSummaryPayload,
): void {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    ['Business Name', profile.businessName],
    ['Report Period', report.periodLabel],
    ['From Date (Asia/Dhaka)', report.from],
    ['To Date (Asia/Dhaka)', report.to],
    [''],
    ['Metric', `Amount / Count (${profile.defaultCurrency})`],
    ['Total Sales (Period)', report.totalSales],
    ['Total Received / Payments Collected (Period)', report.totalReceived],
    ['New Outstanding Due Created (Period)', report.newOutstandingDue],
    ['Total Accumulated Outstanding Due (All-Time)', report.allTimeOutstandingDue],
    ['Payments Collected Count (Period)', report.paymentsCollectedCount],
    ['Total Active Memos (Period)', report.totalMemos],
    ['Paid Memos (Period)', report.paidMemos],
    ['Partially Paid Memos (Period)', report.partialMemos],
    ['Unpaid Memos (Period)', report.unpaidMemos],
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

  const memoRows = [
    ['Memo Number', 'Date', 'Customer Name', 'Phone', 'Grand Total', 'Net Paid', 'Remaining Due', 'Status'],
    ...report.memos.map((m) => [
      m.memoNumber,
      m.memoDate,
      m.customerName,
      m.customerPhone,
      m.grandTotal,
      m.netPaid,
      m.remainingDue,
      m.paymentStatus,
    ]),
  ];
  const memoSheet = XLSX.utils.aoa_to_sheet(memoRows);
  XLSX.utils.book_append_sheet(wb, memoSheet, 'Memos');

  const paymentRows = [
    ['Payment Number', 'Date', 'Customer Name', 'Phone', 'Method', 'Amount Tendered', 'Net Collected', 'Change', 'Notes'],
    ...report.payments.map((p) => [
      p.paymentNumber,
      p.paymentDate,
      p.customerName,
      p.customerPhone,
      p.paymentMethod,
      p.amountTendered,
      p.netAmount,
      p.changeAmount,
      p.notes,
    ]),
  ];
  const paymentSheet = XLSX.utils.aoa_to_sheet(paymentRows);
  XLSX.utils.book_append_sheet(wb, paymentSheet, 'Payments');

  const safeName = `${profile.businessName.replace(/[^a-zA-Z0-9]+/g, '_')}_Report_${report.from}_to_${report.to}.xlsx`;
  XLSX.writeFile(wb, safeName);
}

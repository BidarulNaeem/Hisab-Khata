import React, { useMemo } from 'react';
import { getMethodLabel, getStatusLabel } from '../i18n/translations';
import type { AppLanguage, BusinessProfile, Customer, Memo, MemoLineItem, Payment } from '../types';
import { formatDisplayDate, getDhakaTodayISO } from '../utils/dhakaTime';
import { formatMoney, roundMoney } from '../utils/money';

const FIRST_PAGE_ROWS = 15;
const SUBSEQUENT_PAGE_ROWS = 24;
const LAST_PAGE_MAX_ROWS_WITH_SUMMARY = 17;

export interface InvoicePageSlice {
  pageNumber: number;
  startIndex: number;
  rows: MemoLineItem[];
  isFirst: boolean;
  isLast: boolean;
  showSummary: boolean;
}

export function paginateInvoiceItems(items: MemoLineItem[]): InvoicePageSlice[] {
  if (items.length === 0) {
    return [{ pageNumber: 1, startIndex: 0, rows: [], isFirst: true, isLast: true, showSummary: true }];
  }

  if (items.length <= FIRST_PAGE_ROWS) {
    return [
      {
        pageNumber: 1,
        startIndex: 0,
        rows: items,
        isFirst: true,
        isLast: true,
        showSummary: true,
      },
    ];
  }

  const slices: InvoicePageSlice[] = [];
  slices.push({
    pageNumber: 1,
    startIndex: 0,
    rows: items.slice(0, FIRST_PAGE_ROWS),
    isFirst: true,
    isLast: false,
    showSummary: false,
  });
  let cursor = FIRST_PAGE_ROWS;

  while (cursor < items.length) {
    const remaining = items.length - cursor;
    if (remaining <= LAST_PAGE_MAX_ROWS_WITH_SUMMARY) {
      slices.push({
        pageNumber: slices.length + 1,
        startIndex: cursor,
        rows: items.slice(cursor),
        isFirst: false,
        isLast: true,
        showSummary: true,
      });
      cursor = items.length;
    } else if (remaining <= SUBSEQUENT_PAGE_ROWS) {
      slices.push({
        pageNumber: slices.length + 1,
        startIndex: cursor,
        rows: items.slice(cursor),
        isFirst: false,
        isLast: false,
        showSummary: false,
      });
      slices.push({
        pageNumber: slices.length + 2,
        startIndex: items.length,
        rows: [],
        isFirst: false,
        isLast: true,
        showSummary: true,
      });
      cursor = items.length;
    } else {
      slices.push({
        pageNumber: slices.length + 1,
        startIndex: cursor,
        rows: items.slice(cursor, cursor + SUBSEQUENT_PAGE_ROWS),
        isFirst: false,
        isLast: false,
        showSummary: false,
      });
      cursor += SUBSEQUENT_PAGE_ROWS;
    }
  }

  return slices;
}

interface A4InvoicePagesProps {
  profile: BusinessProfile;
  memo: Memo;
  items: MemoLineItem[];
  memoPayments?: Payment[];
  otherMemosDue?: number;
  lang: AppLanguage;
  pageRefs: React.MutableRefObject<(HTMLDivElement | null)[]>;
}

export const A4InvoicePages: React.FC<A4InvoicePagesProps> = ({
  profile,
  memo,
  items,
  memoPayments = [],
  otherMemosDue = 0,
  lang,
  pageRefs,
}) => {
  const currency = profile.defaultCurrency || '৳';
  const pages = useMemo(() => paginateInvoiceItems(items), [items]);
  const totalPages = pages.length;
  const cleanOtherDue = roundMoney(Math.max(0, otherMemosDue));
  const combinedTotalDue = roundMoney(memo.remainingDue + cleanOtherDue);

  const installmentRows = useMemo(() => {
    const active = memoPayments
      .filter((p) => !p.isReversed && p.allocations?.some((a) => a.memoId === memo.id))
      .sort((a, b) => a.seqNumber - b.seqNumber);
    let runningPaid = 0;
    return active.map((p, idx) => {
      const alloc = p.allocations.find((a) => a.memoId === memo.id);
      const amt = roundMoney(alloc?.allocatedAmount ?? 0);
      runningPaid = roundMoney(runningPaid + amt);
      return {
        index: idx + 1,
        payment: p,
        allocatedAmount: amt,
        runningRemaining: roundMoney(Math.max(0, memo.grandTotal - runningPaid)),
      };
    });
  }, [memoPayments, memo.id, memo.grandTotal]);

  const showInstallmentBreakdown =
    installmentRows.length > 1 ||
    installmentRows.some((r) => r.payment.sourceType === 'due_collection');

  return (
    <div className="flex flex-col items-center gap-6">
      {pages.map((page, pageIdx) => (
        <div
          key={page.pageNumber}
          ref={(el) => {
            pageRefs.current[pageIdx] = el;
          }}
          style={{ width: '794px', minHeight: '1123px', backgroundColor: '#ffffff', color: '#000000' }}
          className="p-10 shadow-md flex flex-col justify-between text-black"
        >
          <div>
            {page.isFirst ? (
              <>
                <div className="flex items-start justify-between border-b-2 border-black pb-5 mb-5">
                  <div className="flex items-start gap-4">
                    {profile.logoDataUrl && (
                      <img
                        src={profile.logoDataUrl}
                        alt={profile.businessName}
                        className="max-w-[140px] h-16 object-contain shrink-0"
                      />
                    )}
                    <div>
                      <h1 className="text-2xl font-bold tracking-tight text-black">
                        {profile.businessName}
                      </h1>
                      {profile.address && (
                        <p className="text-xs text-neutral-700 mt-1 max-w-sm">{profile.address}</p>
                      )}
                      <p className="text-xs text-neutral-700 mt-0.5 font-mono-nums">
                        {profile.phone && `Tel: ${profile.phone}`}
                        {profile.phone && profile.email && ' · '}
                        {profile.email}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-3xl font-bold tracking-wider uppercase text-black">
                      INVOICE
                    </div>
                    <div className="text-sm font-bold font-mono-nums mt-1">
                      {memo.memoNumber}
                    </div>
                    <div className="text-xs text-neutral-700 mt-0.5">
                      Date: <span className="font-mono-nums">{formatDisplayDate(memo.memoDate)}</span>
                    </div>
                    {memo.dueDate && (
                      <div className="text-xs text-neutral-700">
                        Due Date: <span className="font-mono-nums">{formatDisplayDate(memo.dueDate)}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-start justify-between mb-6 text-xs">
                  <div>
                    <div className="font-bold uppercase text-neutral-600 mb-1">Bill To</div>
                    <div className="text-base font-bold text-black">{memo.customerName}</div>
                    {memo.customerPhone && (
                      <div className="font-mono-nums text-neutral-800 mt-0.5">{memo.customerPhone}</div>
                    )}
                    {memo.customerAddress && (
                      <div className="text-neutral-700 mt-0.5 max-w-md">{memo.customerAddress}</div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="font-bold uppercase text-neutral-600 mb-1">Payment Status</div>
                    <div className="text-sm font-bold text-black">
                      {getStatusLabel(memo.paymentStatus, lang)}
                    </div>
                    <div className="text-neutral-700 mt-0.5">
                      Method: {getMethodLabel(memo.paymentMethod, lang)}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between border-b border-neutral-300 pb-3 mb-4 text-xs">
                <div className="font-bold text-black">
                  {profile.businessName} · INVOICE {memo.memoNumber}
                </div>
                <div className="text-neutral-700">
                  {memo.customerName}
                  {memo.customerPhone ? ` (${memo.customerPhone})` : ''} · {formatDisplayDate(memo.memoDate)}
                </div>
              </div>
            )}

            {page.rows.length > 0 && (
              <table className="w-full border-collapse text-xs mb-6">
                <thead>
                  <tr className="border-y-2 border-black bg-neutral-100 text-black font-bold">
                    <th className="py-2.5 px-2 text-left w-10">#</th>
                    <th className="py-2.5 px-2 text-left">Description</th>
                    <th className="py-2.5 px-2 text-right w-24">Quantity</th>
                    <th className="py-2.5 px-2 text-right w-28">Unit Price</th>
                    <th className="py-2.5 px-2 text-right w-32">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((row, idx) => (
                    <tr key={row.id} className="border-b border-neutral-200">
                      <td className="py-2 px-2 font-mono-nums text-neutral-600">
                        {page.startIndex + idx + 1}
                      </td>
                      <td className="py-2 px-2 font-medium text-black">{row.name}</td>
                      <td className="py-2 px-2 text-right font-mono-nums">{row.quantity}</td>
                      <td className="py-2 px-2 text-right font-mono-nums">
                        {formatMoney(row.unitPrice, currency)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono-nums font-semibold">
                        {formatMoney(row.total, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {page.showSummary && (
              <div className="mt-4">
                <div className="flex justify-between items-start gap-8">
                  <div className="flex-1 text-xs text-neutral-700 space-y-2">
                    {memo.notes && (
                      <div>
                        <span className="font-bold text-black">Notes: </span>
                        {memo.notes}
                      </div>
                    )}
                    {profile.termsAndConditions && (
                      <div className="pt-2">
                        <div className="font-bold text-black mb-0.5">Terms &amp; Conditions</div>
                        <p className="text-[11px] leading-relaxed">{profile.termsAndConditions}</p>
                      </div>
                    )}
                  </div>

                  <div className="w-72 text-xs space-y-1.5 border-t border-neutral-300 pt-3">
                    <div className="flex justify-between">
                      <span>Subtotal ({memo.totalQuantity} qty)</span>
                      <span className="font-mono-nums font-semibold">
                        {formatMoney(memo.subtotal, currency)}
                      </span>
                    </div>
                    {memo.discountAmount > 0 && (
                      <div className="flex justify-between">
                        <span>Discount ({memo.discountPercent}%)</span>
                        <span className="font-mono-nums">-{formatMoney(memo.discountAmount, currency)}</span>
                      </div>
                    )}
                    {memo.gstAmount > 0 && (
                      <div className="flex justify-between">
                        <span>GST ({memo.gstPercent}%)</span>
                        <span className="font-mono-nums">+{formatMoney(memo.gstAmount, currency)}</span>
                      </div>
                    )}
                    {memo.additionalCharges > 0 && (
                      <div className="flex justify-between">
                        <span>Additional Charges</span>
                        <span className="font-mono-nums">
                          +{formatMoney(memo.additionalCharges, currency)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-bold border-y-2 border-black py-1.5 my-1">
                      <span>Grand Total</span>
                      <span className="font-mono-nums">{formatMoney(memo.grandTotal, currency)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Received Amount</span>
                      <span className="font-mono-nums font-semibold">
                        {formatMoney(memo.amountReceived, currency)}
                      </span>
                    </div>
                    {memo.changeAmount > 0 && (
                      <div className="flex justify-between">
                        <span>Change Returned</span>
                        <span className="font-mono-nums">{formatMoney(memo.changeAmount, currency)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold text-sm pt-1">
                      <span>Remaining Due</span>
                      <span className="font-mono-nums">{formatMoney(memo.remainingDue, currency)}</span>
                    </div>
                    {cleanOtherDue > 0 && (
                      <div className="mt-2 pt-2 border-t border-dashed border-neutral-400 space-y-1 text-xs">
                        <div className="flex justify-between text-neutral-700">
                          <span>{lang === 'bn' ? 'পূর্বের / অন্যান্য বাকি' : 'Previous / Other Due'}</span>
                          <span className="font-mono-nums">{formatMoney(cleanOtherDue, currency)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-sm text-black">
                          <span>{lang === 'bn' ? 'সর্বমোট বকেয়া' : 'Combined Total Due'}</span>
                          <span className="font-mono-nums">{formatMoney(combinedTotalDue, currency)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {showInstallmentBreakdown && (
                  <div className="mt-5 border border-neutral-300 rounded-md p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-black mb-2">
                      {lang === 'bn'
                        ? `কিস্তি ও পরিশোধের হিসাব (${installmentRows.length} বার)`
                        : `Payment & Installment Reconciliation (${installmentRows.length} installments)`}
                    </div>
                    <table className="w-full border-collapse text-[11px]">
                      <thead>
                        <tr className="border-b border-neutral-400 text-neutral-700 font-bold">
                          <th className="py-1 pr-2 text-left">#</th>
                          <th className="py-1 pr-2 text-left">Receipt</th>
                          <th className="py-1 pr-2 text-left">Date</th>
                          <th className="py-1 pr-2 text-left">Method</th>
                          <th className="py-1 px-2 text-right">Paid</th>
                          <th className="py-1 pl-2 text-right">Balance Due</th>
                        </tr>
                      </thead>
                      <tbody>
                        {installmentRows.map((inst) => (
                          <tr key={inst.payment.id} className="border-b border-neutral-200 last:border-b-0">
                            <td className="py-1 pr-2 font-mono-nums">{inst.index}</td>
                            <td className="py-1 pr-2 font-mono-nums font-semibold">
                              {inst.payment.paymentNumber}
                            </td>
                            <td className="py-1 pr-2 font-mono-nums">
                              {formatDisplayDate(inst.payment.paymentDate)}
                            </td>
                            <td className="py-1 pr-2">
                              {getMethodLabel(inst.payment.paymentMethod, lang)}
                              {inst.payment.reference ? ` (${inst.payment.reference})` : ''}
                            </td>
                            <td className="py-1 px-2 text-right font-mono-nums font-semibold">
                              {formatMoney(inst.allocatedAmount, currency)}
                            </td>
                            <td className="py-1 pl-2 text-right font-mono-nums">
                              {formatMoney(inst.runningRemaining, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="mt-10 pt-6 flex items-end justify-between text-xs">
                  <div className="text-neutral-600">{profile.invoiceFooter}</div>
                  <div className="text-center w-48 border-t border-black pt-1.5">
                    <div className="font-bold text-black">
                      {profile.signatureName || 'Authorized Signature'}
                    </div>
                    <div className="text-[11px] text-neutral-600">Authorized Signature</div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-neutral-200 flex items-center justify-between text-[11px] text-neutral-600">
            <span>{memo.memoNumber} · {profile.businessName}</span>
            <span className="font-mono-nums">
              Page {page.pageNumber} of {totalPages}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};

interface ThermalInvoiceReceiptProps {
  profile: BusinessProfile;
  memo: Memo;
  items: MemoLineItem[];
  memoPayments?: Payment[];
  otherMemosDue?: number;
  lang: AppLanguage;
  receiptRef: React.RefObject<HTMLDivElement | null>;
}

export const ThermalInvoiceReceipt: React.FC<ThermalInvoiceReceiptProps> = ({
  profile,
  memo,
  items,
  memoPayments = [],
  otherMemosDue = 0,
  lang,
  receiptRef,
}) => {
  const currency = profile.defaultCurrency || '৳';
  const cleanOtherDue = roundMoney(Math.max(0, otherMemosDue));
  const combinedTotalDue = roundMoney(memo.remainingDue + cleanOtherDue);
  const installments = useMemo(() => {
    const active = memoPayments
      .filter((p) => !p.isReversed && p.allocations?.some((a) => a.memoId === memo.id))
      .sort((a, b) => a.seqNumber - b.seqNumber);
    return active.map((p) => {
      const alloc = p.allocations.find((a) => a.memoId === memo.id);
      return { payment: p, allocatedAmount: roundMoney(alloc?.allocatedAmount ?? 0) };
    });
  }, [memoPayments, memo.id]);
  const showInstallments =
    installments.length > 1 || installments.some((i) => i.payment.sourceType === 'due_collection');
  return (
    <div
      ref={receiptRef}
      style={{ width: '302px', backgroundColor: '#ffffff', color: '#000000' }}
      className="p-4 shadow-md text-xs font-mono-nums space-y-2.5 text-black"
    >
      <div className="text-center border-b border-dashed border-black pb-2.5">
        {profile.logoDataUrl && (
          <img
            src={profile.logoDataUrl}
            alt={profile.businessName}
            className="max-w-[120px] h-12 object-contain mx-auto mb-1.5"
          />
        )}
        <div className="text-sm font-bold">{profile.businessName}</div>
        {profile.address && <div className="text-[10px]">{profile.address}</div>}
        {profile.phone && <div className="text-[10px]">Tel: {profile.phone}</div>}
      </div>

      <div className="text-[11px] space-y-0.5 border-b border-dashed border-black pb-2">
        <div className="flex justify-between">
          <span>Memo:</span>
          <span className="font-bold">{memo.memoNumber}</span>
        </div>
        <div className="flex justify-between">
          <span>Date:</span>
          <span>{memo.businessDateTime}</span>
        </div>
        <div>Customer: {memo.customerName}</div>
        {memo.customerPhone && <div>Phone: {memo.customerPhone}</div>}
      </div>

      <table className="w-full text-[11px] border-collapse">
        <thead>
          <tr className="border-b border-black">
            <th className="py-1 text-left">Item</th>
            <th className="py-1 text-right">Qty</th>
            <th className="py-1 text-right">Amt</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row) => (
            <tr key={row.id} className="border-b border-neutral-200">
              <td className="py-1 pr-1">{row.name}</td>
              <td className="py-1 text-right whitespace-nowrap">
                {row.quantity}×{row.unitPrice}
              </td>
              <td className="py-1 text-right whitespace-nowrap">{row.total}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border-t border-dashed border-black pt-2 space-y-1 text-[11px]">
        <div className="flex justify-between">
          <span>Subtotal:</span>
          <span>{formatMoney(memo.subtotal, currency)}</span>
        </div>
        {memo.discountAmount > 0 && (
          <div className="flex justify-between">
            <span>Discount:</span>
            <span>-{formatMoney(memo.discountAmount, currency)}</span>
          </div>
        )}
        {memo.gstAmount > 0 && (
          <div className="flex justify-between">
            <span>GST:</span>
            <span>+{formatMoney(memo.gstAmount, currency)}</span>
          </div>
        )}
        {memo.additionalCharges > 0 && (
          <div className="flex justify-between">
            <span>Extra:</span>
            <span>+{formatMoney(memo.additionalCharges, currency)}</span>
          </div>
        )}
        <div className="flex justify-between text-sm font-bold border-y border-black py-1">
          <span>Grand Total:</span>
          <span>{formatMoney(memo.grandTotal, currency)}</span>
        </div>
        <div className="flex justify-between">
          <span>Received:</span>
          <span>{formatMoney(memo.amountReceived, currency)}</span>
        </div>
        {memo.changeAmount > 0 && (
          <div className="flex justify-between">
            <span>Change:</span>
            <span>{formatMoney(memo.changeAmount, currency)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold">
          <span>Remaining Due:</span>
          <span>{formatMoney(memo.remainingDue, currency)}</span>
        </div>
        {cleanOtherDue > 0 && (
          <>
            <div className="flex justify-between">
              <span>Previous Due:</span>
              <span>{formatMoney(cleanOtherDue, currency)}</span>
            </div>
            <div className="flex justify-between font-bold border-t border-dashed border-black pt-1">
              <span>Total Combined Due:</span>
              <span>{formatMoney(combinedTotalDue, currency)}</span>
            </div>
          </>
        )}
        <div className="flex justify-between">
          <span>Status:</span>
          <span>{getStatusLabel(memo.paymentStatus, lang)}</span>
        </div>
      </div>

      {showInstallments && (
        <div className="border-t border-dashed border-black pt-2 space-y-0.5 text-[10px]">
          <div className="font-bold">Installments ({installments.length}):</div>
          {installments.map((inst, idx) => (
            <div key={inst.payment.id} className="flex justify-between">
              <span>
                #{idx + 1} {inst.payment.paymentNumber} ({formatDisplayDate(inst.payment.paymentDate)})
              </span>
              <span>{formatMoney(inst.allocatedAmount, currency)}</span>
            </div>
          ))}
        </div>
      )}

      {profile.invoiceFooter && (
        <div className="text-center text-[10px] pt-2 border-t border-dashed border-black">
          {profile.invoiceFooter}
        </div>
      )}
    </div>
  );
};

interface CustomerDueStatementPagesProps {
  profile: BusinessProfile;
  customer: Customer;
  memos: Memo[];
  payments: Payment[];
  lang: AppLanguage;
  pageRef: React.MutableRefObject<(HTMLDivElement | null)[]>;
}

export const CustomerDueStatementPages: React.FC<CustomerDueStatementPagesProps> = ({
  profile,
  customer,
  memos,
  payments,
  lang,
  pageRef,
}) => {
  const isBn = lang === 'bn';
  const currency = profile.defaultCurrency || '৳';
  const activeMemos = useMemo(
    () => memos.filter((m) => !m.isCancelled).sort((a, b) => a.seqNumber - b.seqNumber),
    [memos],
  );
  const dueMemos = useMemo(() => activeMemos.filter((m) => m.remainingDue > 0), [activeMemos]);
  const activePayments = useMemo(
    () => payments.filter((p) => !p.isReversed).sort((a, b) => a.seqNumber - b.seqNumber),
    [payments],
  );

  return (
    <div className="flex flex-col items-center gap-6">
      <div
        ref={(el) => {
          pageRef.current = [el];
        }}
        style={{ width: '794px', minHeight: '1123px', backgroundColor: '#ffffff', color: '#000000' }}
        className="p-10 shadow-md flex flex-col justify-between text-black"
      >
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between border-b-2 border-black pb-5">
            <div className="flex items-start gap-4">
              {profile.logoDataUrl && (
                <img
                  src={profile.logoDataUrl}
                  alt={profile.businessName}
                  className="max-w-[140px] h-16 object-contain shrink-0"
                />
              )}
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-black">{profile.businessName}</h1>
                {profile.address && <p className="text-xs text-neutral-700 mt-1">{profile.address}</p>}
                <p className="text-xs text-neutral-700 mt-0.5 font-mono-nums">
                  {profile.phone && `Tel: ${profile.phone}`}
                  {profile.phone && profile.email && ' · '}
                  {profile.email}
                </p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xl font-bold uppercase tracking-wide">
                {isBn ? 'ক্রেতার বাকির স্টেটমেন্ট' : 'CUSTOMER DUE STATEMENT'}
              </div>
              <div className="text-xs text-neutral-700 mt-1 font-mono-nums">
                {isBn ? 'তারিখ:' : 'Statement Date:'} {formatDisplayDate(getDhakaTodayISO())}
              </div>
            </div>
          </div>

          {/* Customer Info & Combined Balance */}
          <div className="flex items-start justify-between gap-6 border border-neutral-300 rounded-md p-4">
            <div className="text-xs space-y-1">
              <div className="font-bold uppercase text-neutral-600">
                {isBn ? 'ক্রেতার তথ্য' : 'Customer'}
              </div>
              <div className="text-base font-bold text-black">{customer.name}</div>
              <div className="font-mono-nums text-neutral-800">{customer.phone}</div>
              {customer.address && <div className="text-neutral-700">{customer.address}</div>}
            </div>
            <div className="grid grid-cols-3 gap-5 text-right text-xs">
              <div>
                <div className="text-neutral-600">{isBn ? 'মোট ক্রয়' : 'Total Sales'}</div>
                <div className="text-sm font-bold font-mono-nums mt-0.5">
                  {formatMoney(customer.totalSales, currency)}
                </div>
              </div>
              <div>
                <div className="text-neutral-600">{isBn ? 'মোট পরিশোধ' : 'Total Paid'}</div>
                <div className="text-sm font-bold font-mono-nums mt-0.5">
                  {formatMoney(customer.totalPaid, currency)}
                </div>
              </div>
              <div>
                <div className="text-neutral-600 font-bold">
                  {isBn ? 'সর্বমোট বাকি' : 'Combined Due'}
                </div>
                <div className="text-base font-bold font-mono-nums mt-0.5 underline">
                  {formatMoney(customer.outstandingDue, currency)}
                </div>
              </div>
            </div>
          </div>

          {/* Open Due Memos Breakdown */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wide mb-2">
              {isBn
                ? `বাকি থাকা মেমোগুলোর হিসাব (${dueMemos.length}টি মেমো)`
                : `Open Due Invoices Breakdown (${dueMemos.length})`}
            </div>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-y-2 border-black bg-neutral-100 font-bold">
                  <th className="py-2 px-2 text-left">#</th>
                  <th className="py-2 px-2 text-left">Memo #</th>
                  <th className="py-2 px-2 text-left">Date</th>
                  <th className="py-2 px-2 text-right">Bill Amount</th>
                  <th className="py-2 px-2 text-right">Paid</th>
                  <th className="py-2 px-2 text-right">Due</th>
                </tr>
              </thead>
              <tbody>
                {(dueMemos.length > 0 ? dueMemos : activeMemos).map((m, idx) => (
                  <tr key={m.id} className="border-b border-neutral-200">
                    <td className="py-1.5 px-2 font-mono-nums">{idx + 1}</td>
                    <td className="py-1.5 px-2 font-mono-nums font-semibold">{m.memoNumber}</td>
                    <td className="py-1.5 px-2 font-mono-nums">{formatDisplayDate(m.memoDate)}</td>
                    <td className="py-1.5 px-2 text-right font-mono-nums">
                      {formatMoney(m.grandTotal, currency)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono-nums">
                      {formatMoney(m.netPaid, currency)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono-nums font-bold">
                      {formatMoney(m.remainingDue, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-black font-bold">
                  <td colSpan={3} className="py-2 px-2 text-right">
                    {isBn ? 'সর্বমোট হিসাব:' : 'Combined Totals:'}
                  </td>
                  <td className="py-2 px-2 text-right font-mono-nums">
                    {formatMoney(customer.totalSales, currency)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono-nums">
                    {formatMoney(customer.totalPaid, currency)}
                  </td>
                  <td className="py-2 px-2 text-right font-mono-nums text-sm">
                    {formatMoney(customer.outstandingDue, currency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Payment History */}
          {activePayments.length > 0 && (
            <div>
              <div className="text-xs font-bold uppercase tracking-wide mb-2">
                {isBn
                  ? `পরিশোধিত কিস্তি ও পেমেন্ট হিস্ট্রি (${activePayments.length})`
                  : `Payment & Installment History (${activePayments.length})`}
              </div>
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="border-y border-black bg-neutral-100 font-bold">
                    <th className="py-1.5 px-2 text-left">Receipt #</th>
                    <th className="py-1.5 px-2 text-left">Date</th>
                    <th className="py-1.5 px-2 text-left">Method / Ref</th>
                    <th className="py-1.5 px-2 text-left">Applied Memos</th>
                    <th className="py-1.5 px-2 text-right">Amount Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {activePayments.map((p) => (
                    <tr key={p.id} className="border-b border-neutral-200">
                      <td className="py-1.5 px-2 font-mono-nums font-semibold">{p.paymentNumber}</td>
                      <td className="py-1.5 px-2 font-mono-nums">{formatDisplayDate(p.paymentDate)}</td>
                      <td className="py-1.5 px-2">
                        {getMethodLabel(p.paymentMethod, lang)}
                        {p.reference ? ` (${p.reference})` : ''}
                      </td>
                      <td className="py-1.5 px-2 font-mono-nums">
                        {p.allocations.map((a) => `${a.memoNumber} (${a.allocatedAmount})`).join(', ') || '—'}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono-nums font-semibold">
                        {formatMoney(p.netAmount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="pt-10 border-t border-neutral-300 flex items-end justify-between text-xs">
          <div className="text-neutral-600">{profile.invoiceFooter}</div>
          <div className="text-center w-48 border-t border-black pt-1.5">
            <div className="font-bold">{profile.signatureName || 'Authorized Signature'}</div>
            <div className="text-[11px] text-neutral-600">Authorized Signature</div>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useMemo } from 'react';
import { getMethodLabel, getStatusLabel } from '../i18n/translations';
import type { AppLanguage, BusinessProfile, Memo, MemoLineItem } from '../types';
import { formatDisplayDate } from '../utils/dhakaTime';
import { formatMoney } from '../utils/money';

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
  lang: AppLanguage;
  pageRefs: React.MutableRefObject<(HTMLDivElement | null)[]>;
}

export const A4InvoicePages: React.FC<A4InvoicePagesProps> = ({
  profile,
  memo,
  items,
  lang,
  pageRefs,
}) => {
  const currency = profile.defaultCurrency || '৳';
  const pages = useMemo(() => paginateInvoiceItems(items), [items]);
  const totalPages = pages.length;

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
                  </div>
                </div>

                <div className="mt-14 pt-6 flex items-end justify-between text-xs">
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
  lang: AppLanguage;
  receiptRef: React.RefObject<HTMLDivElement | null>;
}

export const ThermalInvoiceReceipt: React.FC<ThermalInvoiceReceiptProps> = ({
  profile,
  memo,
  items,
  lang,
  receiptRef,
}) => {
  const currency = profile.defaultCurrency || '৳';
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
        <div className="flex justify-between">
          <span>Status:</span>
          <span>{getStatusLabel(memo.paymentStatus, lang)}</span>
        </div>
      </div>

      {profile.invoiceFooter && (
        <div className="text-center text-[10px] pt-2 border-t border-dashed border-black">
          {profile.invoiceFooter}
        </div>
      )}
    </div>
  );
};

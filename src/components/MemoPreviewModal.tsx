import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, ImageDown, Printer, ReceiptText, Wallet, X } from 'lucide-react';
import { getMethodLabel, getT } from '../i18n/translations';
import type { AppLanguage, BusinessProfile, Customer, Memo, MemoLineItem, Payment } from '../types';
import { formatDisplayDate } from '../utils/dhakaTime';
import { formatMoney } from '../utils/money';
import {
  exportPaginatedA4Pdf,
  exportPaginatedA4Png,
  exportThermal80mmPdf,
  exportThermal80mmPng,
} from '../utils/pdfGenerator';
import {
  A4InvoicePages,
  CustomerDueStatementPages,
  paginateInvoiceItems,
  ThermalInvoiceReceipt,
} from './InvoicePagesRenderer';

interface MemoPreviewModalProps {
  profile: BusinessProfile;
  memo: Memo | null;
  items: MemoLineItem[];
  memoPayments?: Payment[];
  otherMemosDue?: number;
  paymentReceipt: Payment | null;
  customerStatement?: {
    customer: Customer;
    memos: Memo[];
    payments: Payment[];
  } | null;
  customer?: Customer | null;
  initialFormat: 'a4' | 'thermal';
  autoDownload?: boolean;
  lang: AppLanguage;
  onCollectDue?: (memo: Memo) => void;
  onClose: () => void;
}

export const MemoPreviewModal: React.FC<MemoPreviewModalProps> = ({
  profile,
  memo,
  items,
  memoPayments = [],
  otherMemosDue = 0,
  paymentReceipt,
  customerStatement = null,
  customer = null,
  initialFormat,
  autoDownload = false,
  lang,
  onCollectDue,
  onClose,
}) => {
  const t = getT(lang);
  const [format, setFormat] = useState<'a4' | 'thermal'>(initialFormat);
  const [downloading, setDownloading] = useState<'pdf' | 'png' | null>(null);
  const a4PageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const thermalRef = useRef<HTMLDivElement | null>(null);
  const currency = profile.defaultCurrency || '৳';

  const pages = useMemo(() => paginateInvoiceItems(items), [items]);
  const totalPages = pages.length;

  useEffect(() => {
    setFormat(initialFormat);
  }, [initialFormat, memo?.id, paymentReceipt?.id, customerStatement?.customer.id]);

  const handleDownloadPdf = async () => {
    if (downloading) return;
    setDownloading('pdf');
    try {
      if (format === 'thermal' && thermalRef.current && !customerStatement) {
        const docName = memo
          ? `${memo.memoNumber}_80mm.pdf`
          : `${paymentReceipt?.paymentNumber || 'Receipt'}_80mm.pdf`;
        await exportThermal80mmPdf(thermalRef.current, docName);
      } else {
        const validPages = a4PageRefs.current.filter((el): el is HTMLDivElement => el !== null);
        const docName = memo
          ? `${memo.memoNumber}_Invoice.pdf`
          : customerStatement
            ? `${customerStatement.customer.name}_Due_Statement.pdf`
            : `${paymentReceipt?.paymentNumber || 'Receipt'}.pdf`;
        await exportPaginatedA4Pdf(validPages, docName);
      }
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadPng = async () => {
    if (downloading) return;
    setDownloading('png');
    try {
      if (format === 'thermal' && thermalRef.current && !customerStatement) {
        const docName = memo
          ? `${memo.memoNumber}_80mm.png`
          : `${paymentReceipt?.paymentNumber || 'Receipt'}_80mm.png`;
        await exportThermal80mmPng(thermalRef.current, docName);
      } else {
        const validPages = a4PageRefs.current.filter((el): el is HTMLDivElement => el !== null);
        const baseName = memo
          ? `${memo.memoNumber}_Invoice`
          : customerStatement
            ? `${customerStatement.customer.name}_Due_Statement`
            : `${paymentReceipt?.paymentNumber || 'Receipt'}`;
        await exportPaginatedA4Png(validPages, baseName);
      }
    } finally {
      setDownloading(null);
    }
  };

  useEffect(() => {
    if (autoDownload && (memo || paymentReceipt || customerStatement)) {
      const timer = window.setTimeout(() => {
        handleDownloadPdf();
      }, 300);
      return () => window.clearTimeout(timer);
    }
  }, [autoDownload, memo?.id, paymentReceipt?.id, customerStatement?.customer.id]);

  if (!memo && !paymentReceipt && !customerStatement) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex flex-col">
      {/* Toolbar */}
      <div className="no-print bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {customerStatement ? (
            <span className="px-3 py-1.5 bg-slate-100 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'ক্রেতার বাকির স্টেটমেন্ট (A4)' : 'Customer Due Statement (A4)'}</span>
            </span>
          ) : (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setFormat('a4')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer ${
                  format === 'a4' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{t.common.a4Invoice}</span>
              </button>
              <button
                type="button"
                onClick={() => setFormat('thermal')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer ${
                  format === 'thermal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                <ReceiptText className="w-3.5 h-3.5" />
                <span>{t.common.thermal80mm}</span>
              </button>
            </div>
          )}
          {format === 'a4' && memo && (
            <span className="text-xs text-slate-500 hidden sm:inline">
              {totalPages} {totalPages === 1 ? 'page' : 'pages'} · {items.length} items
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {memo && !memo.isCancelled && memo.remainingDue > 0 && onCollectDue && (
            <button
              type="button"
              onClick={() => onCollectDue(memo)}
              className="min-h-[38px] px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'বাকি / কিস্তি জমা নিন' : 'Collect Due'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloading !== null}
            className="min-h-[38px] px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{downloading === 'pdf' ? t.memo.generating : t.common.downloadPdf}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={downloading !== null}
            className="min-h-[38px] px-3.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ImageDown className="w-3.5 h-3.5" />
            <span>{downloading === 'png' ? t.memo.generating : t.common.downloadPng}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[38px] px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t.common.print}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Scrollable Preview Surface */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-200/80 flex flex-col items-center gap-6">
        {memo && format === 'a4' && (
          <A4InvoicePages
            profile={profile}
            memo={memo}
            items={items}
            memoPayments={memoPayments}
            otherMemosDue={otherMemosDue}
            lang={lang}
            pageRefs={a4PageRefs}
          />
        )}

        {memo && format === 'thermal' && (
          <ThermalInvoiceReceipt
            profile={profile}
            memo={memo}
            items={items}
            memoPayments={memoPayments}
            otherMemosDue={otherMemosDue}
            lang={lang}
            receiptRef={thermalRef}
          />
        )}

        {customerStatement && (
          <CustomerDueStatementPages
            profile={profile}
            customer={customerStatement.customer}
            memos={customerStatement.memos}
            payments={customerStatement.payments}
            lang={lang}
            pageRef={a4PageRefs}
          />
        )}

        {paymentReceipt && (
          <div
            ref={(el) => {
              if (format === 'a4') a4PageRefs.current = [el];
              else thermalRef.current = el;
            }}
            style={{
              width: format === 'a4' ? '794px' : '302px',
              minHeight: format === 'a4' ? '560px' : 'auto',
              backgroundColor: '#ffffff',
              color: '#000000',
            }}
            className="p-8 shadow-md space-y-5 text-black"
          >
            <div className="flex items-start justify-between border-b-2 border-black pb-4">
              <div className="flex items-start gap-3">
                {profile.logoDataUrl && (
                  <img
                    src={profile.logoDataUrl}
                    alt={profile.businessName}
                    className="max-w-[110px] h-14 object-contain shrink-0"
                  />
                )}
                <div>
                  <h1 className="text-xl font-bold">{profile.businessName}</h1>
                  {profile.address && <p className="text-xs text-neutral-700">{profile.address}</p>}
                  {profile.phone && <p className="text-xs font-mono-nums">Tel: {profile.phone}</p>}
                </div>
              </div>
              <div className="text-right">
                <div className="text-lg font-bold uppercase">Payment Receipt</div>
                <div className="text-sm font-mono-nums font-bold">{paymentReceipt.paymentNumber}</div>
                <div className="text-xs font-mono-nums">{formatDisplayDate(paymentReceipt.paymentDate)}</div>
              </div>
            </div>

            <div className="text-sm space-y-1">
              <div>
                Received From: <strong>{paymentReceipt.customerName}</strong> ({paymentReceipt.customerPhone})
              </div>
              <div>
                Payment Method: <strong>{getMethodLabel(paymentReceipt.paymentMethod, lang)}</strong>
                {paymentReceipt.reference && ` · Ref: ${paymentReceipt.reference}`}
              </div>
              {paymentReceipt.notes && (
                <div className="text-xs text-neutral-700">Note: {paymentReceipt.notes}</div>
              )}
            </div>

            <div className="border-y border-black py-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span>Amount Tendered</span>
                <span className="font-mono-nums font-semibold">
                  {formatMoney(paymentReceipt.amountTendered, currency)}
                </span>
              </div>
              {paymentReceipt.changeAmount > 0 && (
                <div className="flex justify-between">
                  <span>Change Returned</span>
                  <span className="font-mono-nums">{formatMoney(paymentReceipt.changeAmount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold">
                <span>Net Amount Credited</span>
                <span className="font-mono-nums">{formatMoney(paymentReceipt.netAmount, currency)}</span>
              </div>
              {customer && (
                <div className="flex justify-between text-xs pt-1 border-t border-neutral-300">
                  <span>{lang === 'bn' ? 'ক্রেতার বর্তমান মোট বাকি' : 'Customer Current Total Due'}</span>
                  <span className="font-mono-nums font-bold">
                    {formatMoney(customer.outstandingDue, currency)}
                  </span>
                </div>
              )}
            </div>

            {paymentReceipt.allocations.length > 0 && (
              <div className="text-xs">
                <div className="font-bold mb-1">Allocated Against Invoices:</div>
                {paymentReceipt.allocations.map((a) => (
                  <div key={a.memoId} className="flex justify-between font-mono-nums py-0.5">
                    <span>{a.memoNumber}</span>
                    <span>{formatMoney(a.allocatedAmount, currency)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-8 flex justify-between items-end text-xs">
              <span>{profile.invoiceFooter}</span>
              <div className="border-t border-black pt-1 w-40 text-center font-semibold">
                {profile.signatureName || 'Authorized Signature'}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

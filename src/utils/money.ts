import type { MemoLineItem, PaymentStatus } from '../types';

/**
 * Rounds a number accurately to 2 decimal places using integer scaling
 * to prevent floating-point drift (e.g. 0.1 + 0.2 = 0.30000000000000004).
 */
export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function toNonNeg(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return roundMoney(value);
}

export function formatMoney(amount: number, currency = '৳', decimals = 2): string {
  const safe = Number.isFinite(amount) ? roundMoney(amount) : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: safe % 1 === 0 && decimals === 2 ? 0 : decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(safe));
  return safe < 0 ? `-${currency}${formatted}` : `${currency}${formatted}`;
}

export function formatMoneyExact(amount: number, currency = '৳'): string {
  const safe = Number.isFinite(amount) ? roundMoney(amount) : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return safe < 0 ? `-${currency}${formatted}` : `${currency}${formatted}`;
}

export interface MemoCalculationResult {
  totalQuantity: number;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  gstAmount: number;
  grandTotal: number;
  netPaid: number;
  remainingDue: number;
  changeAmount: number;
  paymentStatus: PaymentStatus;
}

export function calculateRowTotal(quantity: number, unitPrice: number): number {
  const q = Number.isFinite(quantity) && quantity >= 0 ? quantity : 0;
  const p = Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0;
  return roundMoney(q * p);
}

export function calculateMemoTotals(params: {
  items: MemoLineItem[];
  discountPercent: number;
  gstPercent: number;
  additionalCharges: number;
  amountReceived: number;
}): MemoCalculationResult {
  let totalQuantity = 0;
  let subtotalPaisa = 0;

  for (let i = 0; i < params.items.length; i++) {
    const item = params.items[i];
    const q = Number.isFinite(item.quantity) && item.quantity >= 0 ? item.quantity : 0;
    const p = Number.isFinite(item.unitPrice) && item.unitPrice >= 0 ? item.unitPrice : 0;
    totalQuantity += q;
    subtotalPaisa += Math.round((q * p + Number.EPSILON) * 100);
  }

  const subtotal = subtotalPaisa / 100;
  const clampedDiscount = Math.min(100, Math.max(0, Number.isFinite(params.discountPercent) ? params.discountPercent : 0));
  const clampedGst = Math.min(100, Math.max(0, Number.isFinite(params.gstPercent) ? params.gstPercent : 0));
  const additionalCharges = toNonNeg(params.additionalCharges);

  const discountAmount = roundMoney((subtotal * clampedDiscount) / 100);
  const taxableAmount = roundMoney(Math.max(0, subtotal - discountAmount));
  const gstAmount = roundMoney((taxableAmount * clampedGst) / 100);
  const grandTotal = roundMoney(Math.max(0, taxableAmount + gstAmount + additionalCharges));

  const received = toNonNeg(params.amountReceived);
  const remainingDue = roundMoney(Math.max(0, grandTotal - received));
  const changeAmount = roundMoney(Math.max(0, received - grandTotal));
  const netPaid = roundMoney(Math.min(received, grandTotal));

  let paymentStatus: PaymentStatus = 'unpaid';
  if (grandTotal === 0 && received === 0) {
    paymentStatus = 'paid';
  } else if (received === 0) {
    paymentStatus = 'unpaid';
  } else if (received > grandTotal) {
    paymentStatus = 'overpaid';
  } else if (remainingDue === 0) {
    paymentStatus = 'paid';
  } else {
    paymentStatus = 'partially_paid';
  }

  return {
    totalQuantity: roundMoney(totalQuantity),
    subtotal,
    discountAmount,
    taxableAmount,
    gstAmount,
    grandTotal,
    netPaid,
    remainingDue,
    changeAmount,
    paymentStatus,
  };
}

export function formatSerial(prefix: string, seq: number): string {
  return `${prefix}${String(seq).padStart(6, '0')}`;
}

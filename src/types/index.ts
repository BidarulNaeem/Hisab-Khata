import type { Timestamp } from 'firebase/firestore';

export type AppLanguage = 'en' | 'bn';

export type NavSection =
  | 'dashboard'
  | 'create_memo'
  | 'all_memos'
  | 'customers'
  | 'customer_accounts'
  | 'payments'
  | 'transactions'
  | 'reports'
  | 'settings';

export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'bank_transfer' | 'other';
export type PaymentStatus = 'paid' | 'partially_paid' | 'unpaid' | 'overpaid' | 'cancelled';
export type TransactionType =
  | 'new_sale'
  | 'customer_payment'
  | 'previous_due_payment'
  | 'invoice_correction'
  | 'payment_reversal';

export interface BusinessProfile {
  ownerId: string;
  businessName: string;
  logoDataUrl: string;
  address: string;
  phone: string;
  email: string;
  signatureName: string;
  invoiceFooter: string;
  termsAndConditions: string;
  defaultCurrency: string;
  defaultDiscountPercent: number;
  defaultGstPercent: number;
  invoicePrefix: string;
  language: AppLanguage;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface BusinessCounters {
  ownerId: string;
  memoSeq: number;
  trxSeq: number;
  paySeq: number;
  updatedAt?: Timestamp | unknown;
}

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  totalSales: number;
  totalPaid: number;
  outstandingDue: number;
  memoCount: number;
  lastActivityAt: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface MemoLineItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface Memo {
  id: string;
  ownerId: string;
  memoNumber: string;
  seqNumber: number;
  idempotencyKey: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  memoDate: string; // YYYY-MM-DD in Asia/Dhaka
  dueDate: string;  // YYYY-MM-DD or ''
  itemCount: number;
  totalQuantity: number;
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  gstPercent: number;
  gstAmount: number;
  additionalCharges: number;
  grandTotal: number;
  amountReceived: number;
  netPaid: number;
  remainingDue: number;
  changeAmount: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  paymentNotes: string;
  notes: string;
  revision: number;
  isCancelled: boolean;
  correctionReason: string;
  businessDateTime: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface MemoItemChunk {
  id?: string;
  ownerId: string;
  memoId: string;
  chunkIndex: number;
  items: MemoLineItem[];
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface MemoAuditLog {
  id: string;
  ownerId: string;
  memoId: string;
  memoNumber: string;
  action: 'created' | 'corrected' | 'cancelled' | 'payment_allocated';
  reason: string;
  previousGrandTotal: number;
  newGrandTotal: number;
  previousRemainingDue: number;
  newRemainingDue: number;
  businessDateTime: string;
  createdAt?: Timestamp | unknown;
}

export interface PaymentAllocation {
  memoId: string;
  memoNumber: string;
  allocatedAmount: number;
}

export interface Payment {
  id: string;
  ownerId: string;
  paymentNumber: string;
  seqNumber: number;
  idempotencyKey: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  paymentDate: string; // YYYY-MM-DD in Asia/Dhaka
  amountTendered: number;
  netAmount: number;
  changeAmount: number;
  paymentMethod: PaymentMethod;
  reference: string;
  notes: string;
  sourceType: 'memo_initial' | 'due_collection' | 'reversal';
  isReversed: boolean;
  reversedPaymentId: string;
  allocations: PaymentAllocation[];
  businessDateTime: string;
  createdAt?: Timestamp | unknown;
  updatedAt?: Timestamp | unknown;
}

export interface TransactionRecord {
  id: string;
  ownerId: string;
  transactionNumber: string;
  seqNumber: number;
  idempotencyKey: string;
  transactionDate: string;
  businessDateTime: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  transactionType: TransactionType;
  relatedMemoId: string;
  relatedMemoNumber: string;
  relatedPaymentId: string;
  amount: number;
  paymentMethod: PaymentMethod | 'none';
  notes: string;
  createdAt?: Timestamp | unknown;
}

export interface MemoDraftData {
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  memoDate: string;
  dueDate: string;
  discountPercent: number;
  gstPercent: number;
  additionalCharges: number;
  amountReceived: number;
  paymentMethod: PaymentMethod;
  paymentNotes: string;
  notes: string;
  items: MemoLineItem[];
  updatedAtMs?: number;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

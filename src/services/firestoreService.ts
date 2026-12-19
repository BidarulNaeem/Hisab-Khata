import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  deleteDoc,
  type DocumentReference,
  type DocumentSnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError } from '../firebase';
import {
  OperationType,
  type BusinessCounters,
  type BusinessProfile,
  type Customer,
  type Memo,
  type MemoAuditLog,
  type MemoDraftData,
  type MemoItemChunk,
  type MemoLineItem,
  type Payment,
  type PaymentAllocation,
  type PaymentMethod,
  type TransactionRecord,
} from '../types';
import { getDhakaDateTimeString, getDhakaTodayISO } from '../utils/dhakaTime';
import { calculateMemoTotals, formatSerial, roundMoney, toNonNeg } from '../utils/money';

const CHUNK_SIZE = 100;

export function createId(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export function sanitizeStr(val: string | undefined | null, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export function defaultBusinessProfile(
  uid: string,
  email?: string | null,
  displayName?: string | null,
  businessNameOverride?: string | null,
): BusinessProfile {
  const cleanOverride = sanitizeStr(businessNameOverride, 120);
  const cleanDisplay = sanitizeStr(displayName, 100);
  return {
    ownerId: uid,
    businessName: cleanOverride || (cleanDisplay ? cleanDisplay : 'My Business'),
    logoDataUrl: '',
    address: '',
    phone: '',
    email: sanitizeStr(email, 120),
    signatureName: cleanDisplay || cleanOverride || 'Authorized Signatory',
    invoiceFooter: 'Thank you for your business!',
    termsAndConditions: 'Goods once sold will not be taken back without valid memo.',
    defaultCurrency: '৳',
    defaultDiscountPercent: 0,
    defaultGstPercent: 0,
    invoicePrefix: 'INV-',
    language: 'en',
  };
}

export async function ensureBusinessProfile(
  uid: string,
  email?: string | null,
  displayName?: string | null,
  businessNameOverride?: string | null,
): Promise<BusinessProfile> {
  const path = `businesses/${uid}`;
  try {
    const ref = doc(db, 'businesses', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as BusinessProfile;
    }
    const initial = defaultBusinessProfile(uid, email, displayName, businessNameOverride);
    await setDoc(ref, {
      ...initial,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const countersRef = doc(db, 'businesses', uid, 'meta', 'counters');
    const countersSnap = await getDoc(countersRef);
    if (!countersSnap.exists()) {
      await setDoc(countersRef, {
        ownerId: uid,
        memoSeq: 0,
        trxSeq: 0,
        paySeq: 0,
        updatedAt: serverTimestamp(),
      });
    }
    return initial;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateBusinessProfile(
  uid: string,
  updates: Omit<BusinessProfile, 'ownerId' | 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = `businesses/${uid}`;
  try {
    const ref = doc(db, 'businesses', uid);
    await updateDoc(ref, {
      businessName: sanitizeStr(updates.businessName, 120) || 'My Business',
      logoDataUrl: (updates.logoDataUrl ?? '').slice(0, 200000),
      address: sanitizeStr(updates.address, 300),
      phone: sanitizeStr(updates.phone, 30),
      email: sanitizeStr(updates.email, 120),
      signatureName: sanitizeStr(updates.signatureName, 100),
      invoiceFooter: sanitizeStr(updates.invoiceFooter, 300),
      termsAndConditions: sanitizeStr(updates.termsAndConditions, 1000),
      defaultCurrency: sanitizeStr(updates.defaultCurrency, 10) || '৳',
      defaultDiscountPercent: Math.min(100, toNonNeg(updates.defaultDiscountPercent)),
      defaultGstPercent: Math.min(100, toNonNeg(updates.defaultGstPercent)),
      invoicePrefix: sanitizeStr(updates.invoicePrefix, 15) || 'INV-',
      language: updates.language === 'bn' ? 'bn' : 'en',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCounters(uid: string): Promise<BusinessCounters> {
  const path = `businesses/${uid}/meta/counters`;
  try {
    const snap = await getDoc(doc(db, 'businesses', uid, 'meta', 'counters'));
    if (snap.exists()) {
      return snap.data() as BusinessCounters;
    }
    return { ownerId: uid, memoSeq: 0, trxSeq: 0, paySeq: 0 };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchAllCustomers(uid: string): Promise<Customer[]> {
  const path = `businesses/${uid}/customers`;
  try {
    const q = query(
      collection(db, 'businesses', uid, 'customers'),
      where('ownerId', '==', uid),
      orderBy('name', 'asc'),
      limit(1000),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllMemos(uid: string, maxDocs = 1000): Promise<Memo[]> {
  const path = `businesses/${uid}/memos`;
  try {
    const q = query(
      collection(db, 'businesses', uid, 'memos'),
      where('ownerId', '==', uid),
      orderBy('seqNumber', 'desc'),
      limit(maxDocs),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Memo, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMemoItems(uid: string, memoId: string): Promise<MemoLineItem[]> {
  const path = `businesses/${uid}/memos/${memoId}/itemChunks`;
  try {
    const q = query(
      collection(db, 'businesses', uid, 'memos', memoId, 'itemChunks'),
      where('ownerId', '==', uid),
      orderBy('chunkIndex', 'asc'),
      limit(200),
    );
    const snap = await getDocs(q);
    const items: MemoLineItem[] = [];
    snap.docs.forEach((d) => {
      const chunk = d.data() as MemoItemChunk;
      if (Array.isArray(chunk.items)) {
        items.push(...chunk.items);
      }
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMemoAuditLogs(uid: string, memoId: string): Promise<MemoAuditLog[]> {
  const path = `businesses/${uid}/memos/${memoId}/auditLogs`;
  try {
    const q = query(
      collection(db, 'businesses', uid, 'memos', memoId, 'auditLogs'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MemoAuditLog, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllPayments(uid: string, maxDocs = 1000): Promise<Payment[]> {
  const path = `businesses/${uid}/payments`;
  try {
    const q = query(
      collection(db, 'businesses', uid, 'payments'),
      where('ownerId', '==', uid),
      orderBy('seqNumber', 'desc'),
      limit(maxDocs),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Payment, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllTransactions(uid: string, maxDocs = 1500): Promise<TransactionRecord[]> {
  const path = `businesses/${uid}/transactions`;
  try {
    const q = query(
      collection(db, 'businesses', uid, 'transactions'),
      where('ownerId', '==', uid),
      orderBy('seqNumber', 'desc'),
      limit(maxDocs),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TransactionRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createOrUpdateCustomer(
  uid: string,
  payload: { id?: string; name: string; phone: string; address: string; notes: string },
): Promise<Customer> {
  const customerId = payload.id || createId('cust');
  const path = `businesses/${uid}/customers/${customerId}`;
  try {
    const ref = doc(db, 'businesses', uid, 'customers', customerId);
    if (payload.id) {
      await updateDoc(ref, {
        name: sanitizeStr(payload.name, 120),
        phone: sanitizeStr(payload.phone, 30),
        address: sanitizeStr(payload.address, 300),
        notes: sanitizeStr(payload.notes, 500),
        updatedAt: serverTimestamp(),
      });
      const snap = await getDoc(ref);
      return { id: snap.id, ...(snap.data() as Omit<Customer, 'id'>) };
    } else {
      const data = {
        ownerId: uid,
        name: sanitizeStr(payload.name, 120),
        phone: sanitizeStr(payload.phone, 30),
        address: sanitizeStr(payload.address, 300),
        notes: sanitizeStr(payload.notes, 500),
        totalSales: 0,
        totalPaid: 0,
        outstandingDue: 0,
        memoCount: 0,
        lastActivityAt: getDhakaDateTimeString(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, data);
      return { id: customerId, ...data };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteEmptyCustomer(uid: string, customerId: string): Promise<void> {
  const path = `businesses/${uid}/customers/${customerId}`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'customers', customerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveDraftToFirestore(uid: string, draft: MemoDraftData): Promise<void> {
  const path = `businesses/${uid}/drafts/active_memo`;
  try {
    const boundedItems = draft.items.slice(0, 150).map((item) => ({
      id: item.id,
      name: sanitizeStr(item.name, 200),
      quantity: toNonNeg(item.quantity),
      unitPrice: toNonNeg(item.unitPrice),
      total: toNonNeg(item.total),
    }));
    await setDoc(doc(db, 'businesses', uid, 'drafts', 'active_memo'), {
      ownerId: uid,
      customerId: sanitizeStr(draft.customerId, 128),
      customerName: sanitizeStr(draft.customerName, 120),
      customerPhone: sanitizeStr(draft.customerPhone, 30),
      customerAddress: sanitizeStr(draft.customerAddress, 300),
      memoDate: sanitizeStr(draft.memoDate, 10),
      dueDate: sanitizeStr(draft.dueDate, 10),
      discountPercent: Math.min(100, toNonNeg(draft.discountPercent)),
      gstPercent: Math.min(100, toNonNeg(draft.gstPercent)),
      additionalCharges: toNonNeg(draft.additionalCharges),
      amountReceived: toNonNeg(draft.amountReceived),
      paymentMethod: draft.paymentMethod,
      paymentNotes: sanitizeStr(draft.paymentNotes, 500),
      notes: sanitizeStr(draft.notes, 500),
      items: boundedItems,
      totalItemCount: draft.items.length,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadDraftFromFirestore(uid: string): Promise<MemoDraftData | null> {
  const path = `businesses/${uid}/drafts/active_memo`;
  try {
    const snap = await getDoc(doc(db, 'businesses', uid, 'drafts', 'active_memo'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      customerId: d.customerId ?? '',
      customerName: d.customerName ?? '',
      customerPhone: d.customerPhone ?? '',
      customerAddress: d.customerAddress ?? '',
      memoDate: d.memoDate || getDhakaTodayISO(),
      dueDate: d.dueDate ?? '',
      discountPercent: Number(d.discountPercent ?? 0),
      gstPercent: Number(d.gstPercent ?? 0),
      additionalCharges: Number(d.additionalCharges ?? 0),
      amountReceived: Number(d.amountReceived ?? 0),
      paymentMethod: (d.paymentMethod as PaymentMethod) || 'cash',
      paymentNotes: d.paymentNotes ?? '',
      notes: d.notes ?? '',
      items: Array.isArray(d.items) ? d.items : [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function clearDraftFromFirestore(uid: string): Promise<void> {
  const path = `businesses/${uid}/drafts/active_memo`;
  try {
    await deleteDoc(doc(db, 'businesses', uid, 'drafts', 'active_memo'));
  } catch {
    // Ignore if already deleted
  }
}

export interface CreateMemoInput {
  idempotencyKey: string;
  invoicePrefix: string;
  existingCustomerId?: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  memoDate: string;
  dueDate: string;
  items: MemoLineItem[];
  discountPercent: number;
  gstPercent: number;
  additionalCharges: number;
  amountReceived: number;
  paymentMethod: PaymentMethod;
  paymentNotes: string;
  notes: string;
}

export async function createMemoAtomic(
  uid: string,
  input: CreateMemoInput,
): Promise<{ memo: Memo; alreadyExisted: boolean }> {
  const path = `businesses/${uid}/memos`;
  const cleanItems = input.items
    .filter((it) => it.name.trim().length > 0 || it.quantity > 0 || it.unitPrice > 0)
    .map((it) => {
      const q = toNonNeg(it.quantity);
      const p = toNonNeg(it.unitPrice);
      return {
        id: it.id || createId('it'),
        name: sanitizeStr(it.name, 200) || 'Item',
        quantity: q,
        unitPrice: p,
        total: roundMoney(q * p),
      };
    });

  if (cleanItems.length === 0) {
    throw new Error('Please add at least one product item.');
  }

  const calc = calculateMemoTotals({
    items: cleanItems,
    discountPercent: input.discountPercent,
    gstPercent: input.gstPercent,
    additionalCharges: input.additionalCharges,
    amountReceived: input.amountReceived,
  });

  try {
    return await runTransaction(db, async (tx) => {
      const idempRef = doc(db, 'businesses', uid, 'idempotency', input.idempotencyKey);
      const countersRef = doc(db, 'businesses', uid, 'meta', 'counters');
      const existingCustRef = input.existingCustomerId
        ? doc(db, 'businesses', uid, 'customers', input.existingCustomerId)
        : null;

      // ALL READS FIRST
      const idempSnap = await tx.get(idempRef);
      if (idempSnap.exists()) {
        const existingMemoId = idempSnap.data().resourceId as string;
        const existingMemoSnap = await tx.get(doc(db, 'businesses', uid, 'memos', existingMemoId));
        if (existingMemoSnap.exists()) {
          return {
            memo: { id: existingMemoSnap.id, ...(existingMemoSnap.data() as Omit<Memo, 'id'>) },
            alreadyExisted: true,
          };
        }
      }

      const countersSnap = await tx.get(countersRef);
      const custSnap = existingCustRef ? await tx.get(existingCustRef) : null;

      const prevCounters = countersSnap.exists()
        ? (countersSnap.data() as BusinessCounters)
        : { ownerId: uid, memoSeq: 0, trxSeq: 0, paySeq: 0 };

      const nextMemoSeq = (prevCounters.memoSeq ?? 0) + 1;
      const saleTrxSeq = (prevCounters.trxSeq ?? 0) + 1;
      const hasInitialPayment = toNonNeg(input.amountReceived) > 0;
      const nextPaySeq = hasInitialPayment ? (prevCounters.paySeq ?? 0) + 1 : prevCounters.paySeq ?? 0;
      const finalTrxSeq = hasInitialPayment ? saleTrxSeq + 1 : saleTrxSeq;

      const memoId = createId('memo');
      const memoNumber = formatSerial(input.invoicePrefix || 'INV-', nextMemoSeq);
      const nowDhaka = getDhakaDateTimeString();
      const memoDate = sanitizeStr(input.memoDate, 10) || getDhakaTodayISO();
      const customerId = custSnap?.exists() ? custSnap.id : createId('cust');
      const custRef = doc(db, 'businesses', uid, 'customers', customerId);

      // Customer ledger update
      const prevSales = custSnap?.exists() ? Number(custSnap.data().totalSales ?? 0) : 0;
      const prevPaid = custSnap?.exists() ? Number(custSnap.data().totalPaid ?? 0) : 0;
      const prevMemoCount = custSnap?.exists() ? Number(custSnap.data().memoCount ?? 0) : 0;

      const newTotalSales = roundMoney(prevSales + calc.grandTotal);
      const newTotalPaid = roundMoney(prevPaid + calc.netPaid);
      const newOutstandingDue = roundMoney(Math.max(0, newTotalSales - newTotalPaid));

      if (custSnap?.exists()) {
        tx.update(custRef, {
          name: sanitizeStr(input.customerName, 120) || custSnap.data().name,
          phone: sanitizeStr(input.customerPhone, 30) || custSnap.data().phone,
          address: sanitizeStr(input.customerAddress, 300) || custSnap.data().address || '',
          totalSales: newTotalSales,
          totalPaid: newTotalPaid,
          outstandingDue: newOutstandingDue,
          memoCount: prevMemoCount + 1,
          lastActivityAt: nowDhaka,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(custRef, {
          ownerId: uid,
          name: sanitizeStr(input.customerName, 120),
          phone: sanitizeStr(input.customerPhone, 30),
          address: sanitizeStr(input.customerAddress, 300),
          notes: '',
          totalSales: newTotalSales,
          totalPaid: newTotalPaid,
          outstandingDue: newOutstandingDue,
          memoCount: 1,
          lastActivityAt: nowDhaka,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Counters update
      if (countersSnap.exists()) {
        tx.update(countersRef, {
          memoSeq: nextMemoSeq,
          trxSeq: finalTrxSeq,
          paySeq: nextPaySeq,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(countersRef, {
          ownerId: uid,
          memoSeq: nextMemoSeq,
          trxSeq: finalTrxSeq,
          paySeq: nextPaySeq,
          updatedAt: serverTimestamp(),
        });
      }

      // Memo document
      const memoPayload = {
        ownerId: uid,
        memoNumber,
        seqNumber: nextMemoSeq,
        idempotencyKey: input.idempotencyKey,
        customerId,
        customerName: sanitizeStr(input.customerName, 120),
        customerPhone: sanitizeStr(input.customerPhone, 30),
        customerAddress: sanitizeStr(input.customerAddress, 300),
        memoDate,
        dueDate: sanitizeStr(input.dueDate, 10),
        itemCount: cleanItems.length,
        totalQuantity: calc.totalQuantity,
        subtotal: calc.subtotal,
        discountPercent: Math.min(100, toNonNeg(input.discountPercent)),
        discountAmount: calc.discountAmount,
        gstPercent: Math.min(100, toNonNeg(input.gstPercent)),
        gstAmount: calc.gstAmount,
        additionalCharges: toNonNeg(input.additionalCharges),
        grandTotal: calc.grandTotal,
        amountReceived: toNonNeg(input.amountReceived),
        netPaid: calc.netPaid,
        remainingDue: calc.remainingDue,
        changeAmount: calc.changeAmount,
        paymentStatus: calc.paymentStatus,
        paymentMethod: input.paymentMethod,
        paymentNotes: sanitizeStr(input.paymentNotes, 500),
        notes: sanitizeStr(input.notes, 500),
        revision: 1,
        isCancelled: false,
        correctionReason: '',
        businessDateTime: nowDhaka,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const memoRef = doc(db, 'businesses', uid, 'memos', memoId);
      tx.set(memoRef, memoPayload);

      // Item chunks (100 items per chunk)
      for (let i = 0; i < cleanItems.length; i += CHUNK_SIZE) {
        const chunkIndex = Math.floor(i / CHUNK_SIZE);
        const chunkItems = cleanItems.slice(i, i + CHUNK_SIZE);
        const chunkRef = doc(db, 'businesses', uid, 'memos', memoId, 'itemChunks', `chunk_${chunkIndex}`);
        tx.set(chunkRef, {
          ownerId: uid,
          memoId,
          chunkIndex,
          items: chunkItems,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Initial audit log
      const auditRef = doc(db, 'businesses', uid, 'memos', memoId, 'auditLogs', createId('aud'));
      tx.set(auditRef, {
        ownerId: uid,
        memoId,
        memoNumber,
        action: 'created',
        reason: 'Initial memo created',
        previousGrandTotal: 0,
        newGrandTotal: calc.grandTotal,
        previousRemainingDue: 0,
        newRemainingDue: calc.remainingDue,
        businessDateTime: nowDhaka,
        createdAt: serverTimestamp(),
      });

      // Sale Transaction record
      const saleTrxId = createId('trx');
      tx.set(doc(db, 'businesses', uid, 'transactions', saleTrxId), {
        ownerId: uid,
        transactionNumber: formatSerial('TRX-', saleTrxSeq),
        seqNumber: saleTrxSeq,
        idempotencyKey: `${input.idempotencyKey}_sale`,
        transactionDate: memoDate,
        businessDateTime: nowDhaka,
        customerId,
        customerName: sanitizeStr(input.customerName, 120),
        customerPhone: sanitizeStr(input.customerPhone, 30),
        transactionType: 'new_sale',
        relatedMemoId: memoId,
        relatedMemoNumber: memoNumber,
        relatedPaymentId: '',
        amount: calc.grandTotal,
        paymentMethod: 'none',
        notes: sanitizeStr(input.notes, 500) || `Sale invoice ${memoNumber}`,
        createdAt: serverTimestamp(),
      });

      // Separate Payment & Payment Transaction record if payment > 0
      if (hasInitialPayment) {
        const payId = createId('pay');
        const payNumber = formatSerial('PAY-', nextPaySeq);
        const amountTendered = toNonNeg(input.amountReceived);
        tx.set(doc(db, 'businesses', uid, 'payments', payId), {
          ownerId: uid,
          paymentNumber: payNumber,
          seqNumber: nextPaySeq,
          idempotencyKey: `${input.idempotencyKey}_pay`,
          customerId,
          customerName: sanitizeStr(input.customerName, 120),
          customerPhone: sanitizeStr(input.customerPhone, 30),
          paymentDate: memoDate,
          amountTendered,
          netAmount: calc.netPaid,
          changeAmount: calc.changeAmount,
          paymentMethod: input.paymentMethod,
          reference: sanitizeStr(input.paymentNotes, 200),
          notes: sanitizeStr(input.paymentNotes, 500) || `Payment with ${memoNumber}`,
          sourceType: 'memo_initial',
          isReversed: false,
          reversedPaymentId: '',
          allocations: [{ memoId, memoNumber, allocatedAmount: calc.netPaid }],
          businessDateTime: nowDhaka,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const payTrxId = createId('trx');
        tx.set(doc(db, 'businesses', uid, 'transactions', payTrxId), {
          ownerId: uid,
          transactionNumber: formatSerial('TRX-', finalTrxSeq),
          seqNumber: finalTrxSeq,
          idempotencyKey: `${input.idempotencyKey}_paytrx`,
          transactionDate: memoDate,
          businessDateTime: nowDhaka,
          customerId,
          customerName: sanitizeStr(input.customerName, 120),
          customerPhone: sanitizeStr(input.customerPhone, 30),
          transactionType: 'customer_payment',
          relatedMemoId: memoId,
          relatedMemoNumber: memoNumber,
          relatedPaymentId: payId,
          amount: calc.netPaid,
          paymentMethod: input.paymentMethod,
          notes: sanitizeStr(input.paymentNotes, 500) || `Initial payment (${payNumber})`,
          createdAt: serverTimestamp(),
        });
      }

      // Idempotency lock
      tx.set(idempRef, {
        ownerId: uid,
        resourceType: 'memo',
        resourceId: memoId,
        createdAt: serverTimestamp(),
      });

      return {
        memo: { id: memoId, ...memoPayload },
        alreadyExisted: false,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface CollectPaymentInput {
  idempotencyKey: string;
  customerId: string;
  paymentDate: string;
  amountTendered: number;
  paymentMethod: PaymentMethod;
  reference: string;
  notes: string;
  allocations: { memoId: string; amount: number }[];
  targetMemoOnly?: boolean;
}

export async function collectPaymentAtomic(
  uid: string,
  input: CollectPaymentInput,
): Promise<{ payment: Payment; alreadyExisted: boolean }> {
  const path = `businesses/${uid}/payments`;
  const amountTendered = toNonNeg(input.amountTendered);
  if (amountTendered <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }

  try {
    return await runTransaction(db, async (tx) => {
      const idempRef = doc(db, 'businesses', uid, 'idempotency', input.idempotencyKey);
      const countersRef = doc(db, 'businesses', uid, 'meta', 'counters');
      const custRef = doc(db, 'businesses', uid, 'customers', input.customerId);

      // READS FIRST
      const idempSnap = await tx.get(idempRef);
      if (idempSnap.exists()) {
        const existingPayId = idempSnap.data().resourceId as string;
        const existingPaySnap = await tx.get(doc(db, 'businesses', uid, 'payments', existingPayId));
        if (existingPaySnap.exists()) {
          return {
            payment: { id: existingPaySnap.id, ...(existingPaySnap.data() as Omit<Payment, 'id'>) },
            alreadyExisted: true,
          };
        }
      }

      const countersSnap = await tx.get(countersRef);
      const custSnap = await tx.get(custRef);
      if (!custSnap.exists()) {
        throw new Error('Customer record not found.');
      }

      const allocMemoSnaps: { ref: DocumentReference; snap: DocumentSnapshot; requested: number }[] = [];
      for (const alloc of input.allocations) {
        if (alloc.amount > 0) {
          const mRef = doc(db, 'businesses', uid, 'memos', alloc.memoId);
          const mSnap = await tx.get(mRef);
          allocMemoSnaps.push({ ref: mRef, snap: mSnap, requested: toNonNeg(alloc.amount) });
        }
      }

      const prevCounters = countersSnap.exists()
        ? (countersSnap.data() as BusinessCounters)
        : { ownerId: uid, memoSeq: 0, trxSeq: 0, paySeq: 0 };

      const nextPaySeq = (prevCounters.paySeq ?? 0) + 1;
      const nextTrxSeq = (prevCounters.trxSeq ?? 0) + 1;
      const payId = createId('pay');
      const payNumber = formatSerial('PAY-', nextPaySeq);
      const nowDhaka = getDhakaDateTimeString();
      const paymentDate = sanitizeStr(input.paymentDate, 10) || getDhakaTodayISO();

      const custData = custSnap.data();
      const currentOutstanding = toNonNeg(Number(custData.outstandingDue ?? 0));

      let eligibleAllocDue = 0;
      for (const entry of allocMemoSnaps) {
        if (!entry.snap.exists()) continue;
        const m = entry.snap.data() as Memo;
        if (!m.isCancelled && m.remainingDue > 0) {
          eligibleAllocDue = roundMoney(eligibleAllocDue + Math.min(entry.requested, m.remainingDue));
        }
      }

      if (input.targetMemoOnly && eligibleAllocDue <= 0) {
        throw new Error('Selected memo has no remaining due balance.');
      }

      const maxCreditable = input.targetMemoOnly
        ? eligibleAllocDue
        : currentOutstanding > 0
          ? currentOutstanding
          : amountTendered;

      const netAmount = maxCreditable > 0 ? roundMoney(Math.min(amountTendered, maxCreditable)) : amountTendered;
      const changeAmount = maxCreditable > 0 ? roundMoney(Math.max(0, amountTendered - maxCreditable)) : 0;

      // Apply invoice allocations
      const finalAllocations: PaymentAllocation[] = [];
      let remainingToAllocate = netAmount;
      for (const entry of allocMemoSnaps) {
        if (!entry.snap.exists() || remainingToAllocate <= 0) continue;
        const m = entry.snap.data() as Memo;
        if (m.isCancelled || m.remainingDue <= 0) continue;
        const applied = roundMoney(Math.min(entry.requested, m.remainingDue, remainingToAllocate));
        if (applied <= 0) continue;

        remainingToAllocate = roundMoney(remainingToAllocate - applied);
        const newReceived = roundMoney(m.amountReceived + applied);
        const newNetPaid = roundMoney(Math.min(m.grandTotal, m.netPaid + applied));
        const newRemainingDue = roundMoney(Math.max(0, m.grandTotal - newNetPaid));
        const newStatus = newRemainingDue === 0 ? (newReceived > m.grandTotal ? 'overpaid' : 'paid') : 'partially_paid';

        tx.update(entry.ref, {
          amountReceived: newReceived,
          netPaid: newNetPaid,
          remainingDue: newRemainingDue,
          changeAmount: roundMoney(Math.max(0, newReceived - m.grandTotal)),
          paymentStatus: newStatus,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'businesses', uid, 'memos', entry.snap.id, 'auditLogs', createId('aud')), {
          ownerId: uid,
          memoId: entry.snap.id,
          memoNumber: m.memoNumber,
          action: 'payment_allocated',
          reason: `Payment ${payNumber} allocated (${applied})`,
          previousGrandTotal: m.grandTotal,
          newGrandTotal: m.grandTotal,
          previousRemainingDue: m.remainingDue,
          newRemainingDue,
          businessDateTime: nowDhaka,
          createdAt: serverTimestamp(),
        });

        finalAllocations.push({
          memoId: entry.snap.id,
          memoNumber: m.memoNumber,
          allocatedAmount: applied,
        });
      }

      // Update customer ledger
      const newTotalPaid = roundMoney(Number(custData.totalPaid ?? 0) + netAmount);
      const newOutstanding = roundMoney(Math.max(0, Number(custData.totalSales ?? 0) - newTotalPaid));
      tx.update(custRef, {
        totalPaid: newTotalPaid,
        outstandingDue: newOutstanding,
        lastActivityAt: nowDhaka,
        updatedAt: serverTimestamp(),
      });

      // Counters
      if (countersSnap.exists()) {
        tx.update(countersRef, {
          paySeq: nextPaySeq,
          trxSeq: nextTrxSeq,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(countersRef, {
          ownerId: uid,
          memoSeq: 0,
          paySeq: nextPaySeq,
          trxSeq: nextTrxSeq,
          updatedAt: serverTimestamp(),
        });
      }

      // Payment doc
      const payPayload = {
        ownerId: uid,
        paymentNumber: payNumber,
        seqNumber: nextPaySeq,
        idempotencyKey: input.idempotencyKey,
        customerId: input.customerId,
        customerName: sanitizeStr(custData.name, 120),
        customerPhone: sanitizeStr(custData.phone, 30),
        paymentDate,
        amountTendered,
        netAmount,
        changeAmount,
        paymentMethod: input.paymentMethod,
        reference: sanitizeStr(input.reference, 200),
        notes: sanitizeStr(input.notes, 500) || `Due collection (${payNumber})`,
        sourceType: 'due_collection' as const,
        isReversed: false,
        reversedPaymentId: '',
        allocations: finalAllocations.slice(0, 50),
        businessDateTime: nowDhaka,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(doc(db, 'businesses', uid, 'payments', payId), payPayload);

      // Transaction doc
      const relatedMemoId = finalAllocations.length === 1 ? finalAllocations[0].memoId : '';
      const relatedMemoNumber = finalAllocations.length === 1 ? finalAllocations[0].memoNumber : '';
      tx.set(doc(db, 'businesses', uid, 'transactions', createId('trx')), {
        ownerId: uid,
        transactionNumber: formatSerial('TRX-', nextTrxSeq),
        seqNumber: nextTrxSeq,
        idempotencyKey: `${input.idempotencyKey}_trx`,
        transactionDate: paymentDate,
        businessDateTime: nowDhaka,
        customerId: input.customerId,
        customerName: sanitizeStr(custData.name, 120),
        customerPhone: sanitizeStr(custData.phone, 30),
        transactionType: 'previous_due_payment',
        relatedMemoId,
        relatedMemoNumber,
        relatedPaymentId: payId,
        amount: netAmount,
        paymentMethod: input.paymentMethod,
        notes: sanitizeStr(input.notes, 500) || `Due collection ${payNumber}`,
        createdAt: serverTimestamp(),
      });

      // Idempotency lock
      tx.set(idempRef, {
        ownerId: uid,
        resourceType: 'payment',
        resourceId: payId,
        createdAt: serverTimestamp(),
      });

      return {
        payment: { id: payId, ...payPayload },
        alreadyExisted: false,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cancelMemoAtomic(
  uid: string,
  memoId: string,
  reason: string,
): Promise<void> {
  const path = `businesses/${uid}/memos/${memoId}`;
  try {
    // Pre-fetch candidate payment IDs linked strictly to this memo
    // (single-field ownerId query satisfies rules without needing a composite index)
    const payQuerySnap = await getDocs(
      query(
        collection(db, 'businesses', uid, 'payments'),
        where('ownerId', '==', uid),
        limit(500),
      ),
    );
    const candidatePaymentIds: string[] = [];
    for (const d of payQuerySnap.docs) {
      const p = d.data() as Payment;
      if (p.isReversed) continue;
      const allocs = p.allocations ?? [];
      if (allocs.length > 0 && allocs.every((a) => a.memoId === memoId)) {
        candidatePaymentIds.push(d.id);
      }
    }

    await runTransaction(db, async (tx) => {
      const memoRef = doc(db, 'businesses', uid, 'memos', memoId);
      const countersRef = doc(db, 'businesses', uid, 'meta', 'counters');

      const memoSnap = await tx.get(memoRef);
      if (!memoSnap.exists()) throw new Error('Memo not found.');
      const memo = memoSnap.data() as Memo;
      if (memo.isCancelled) throw new Error('Memo is already cancelled.');

      const custRef = doc(db, 'businesses', uid, 'customers', memo.customerId);
      const custSnap = await tx.get(custRef);
      const countersSnap = await tx.get(countersRef);

      // Read candidate payments inside transaction before any writes
      const paySnaps: { ref: DocumentReference; snap: DocumentSnapshot }[] = [];
      for (const pid of candidatePaymentIds) {
        const pRef = doc(db, 'businesses', uid, 'payments', pid);
        const pSnap = await tx.get(pRef);
        paySnaps.push({ ref: pRef, snap: pSnap });
      }

      const prevCounters = countersSnap.exists()
        ? (countersSnap.data() as BusinessCounters)
        : { ownerId: uid, memoSeq: 0, trxSeq: 0, paySeq: 0 };

      const corrTrxSeq = (prevCounters.trxSeq ?? 0) + 1;
      const finalTrxSeq = memo.netPaid > 0 ? corrTrxSeq + 1 : corrTrxSeq;
      const nowDhaka = getDhakaDateTimeString();
      const todayISO = getDhakaTodayISO();
      const safeReason = sanitizeStr(reason, 300) || 'Cancelled by owner';

      if (custSnap.exists()) {
        const c = custSnap.data();
        const newTotalSales = roundMoney(Math.max(0, Number(c.totalSales ?? 0) - memo.grandTotal));
        const newTotalPaid = roundMoney(Math.max(0, Number(c.totalPaid ?? 0) - memo.netPaid));
        const newOutstanding = roundMoney(Math.max(0, newTotalSales - newTotalPaid));
        tx.update(custRef, {
          totalSales: newTotalSales,
          totalPaid: newTotalPaid,
          outstandingDue: newOutstanding,
          memoCount: Math.max(0, Number(c.memoCount ?? 1) - 1),
          lastActivityAt: nowDhaka,
          updatedAt: serverTimestamp(),
        });
      }

      for (const entry of paySnaps) {
        if (!entry.snap.exists()) continue;
        const p = entry.snap.data() as Payment;
        if (p.isReversed) continue;
        const allocs = p.allocations ?? [];
        if (allocs.length > 0 && allocs.every((a) => a.memoId === memoId)) {
          tx.update(entry.ref, {
            isReversed: true,
            notes: `${p.notes || ''} [Cancelled ${memo.memoNumber}: ${safeReason}]`.trim().slice(0, 500),
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(countersRef, {
        trxSeq: finalTrxSeq,
        updatedAt: serverTimestamp(),
      });

      tx.update(memoRef, {
        isCancelled: true,
        paymentStatus: 'cancelled',
        remainingDue: 0,
        revision: memo.revision + 1,
        correctionReason: safeReason,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'businesses', uid, 'memos', memoId, 'auditLogs', createId('aud')), {
        ownerId: uid,
        memoId,
        memoNumber: memo.memoNumber,
        action: 'cancelled',
        reason: safeReason,
        previousGrandTotal: memo.grandTotal,
        newGrandTotal: 0,
        previousRemainingDue: memo.remainingDue,
        newRemainingDue: 0,
        businessDateTime: nowDhaka,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'businesses', uid, 'transactions', createId('trx')), {
        ownerId: uid,
        transactionNumber: formatSerial('TRX-', corrTrxSeq),
        seqNumber: corrTrxSeq,
        idempotencyKey: createId('idemp'),
        transactionDate: todayISO,
        businessDateTime: nowDhaka,
        customerId: memo.customerId,
        customerName: memo.customerName,
        customerPhone: memo.customerPhone,
        transactionType: 'invoice_correction',
        relatedMemoId: memoId,
        relatedMemoNumber: memo.memoNumber,
        relatedPaymentId: '',
        amount: -memo.grandTotal,
        paymentMethod: 'none',
        notes: `Cancelled ${memo.memoNumber}: ${sanitizeStr(reason, 200)}`,
        createdAt: serverTimestamp(),
      });

      if (memo.netPaid > 0) {
        tx.set(doc(db, 'businesses', uid, 'transactions', createId('trx')), {
          ownerId: uid,
          transactionNumber: formatSerial('TRX-', finalTrxSeq),
          seqNumber: finalTrxSeq,
          idempotencyKey: createId('idemp'),
          transactionDate: todayISO,
          businessDateTime: nowDhaka,
          customerId: memo.customerId,
          customerName: memo.customerName,
          customerPhone: memo.customerPhone,
          transactionType: 'payment_reversal',
          relatedMemoId: memoId,
          relatedMemoNumber: memo.memoNumber,
          relatedPaymentId: '',
          amount: -memo.netPaid,
          paymentMethod: memo.paymentMethod,
          notes: `Payment reversed on cancellation of ${memo.memoNumber}`,
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function correctMemoAtomic(
  uid: string,
  params: {
    memoId: string;
    items: MemoLineItem[];
    discountPercent: number;
    gstPercent: number;
    additionalCharges: number;
    notes: string;
    reason: string;
  },
): Promise<void> {
  const path = `businesses/${uid}/memos/${params.memoId}`;
  const cleanItems = params.items
    .filter((it) => it.name.trim().length > 0 || it.quantity > 0 || it.unitPrice > 0)
    .map((it) => {
      const q = toNonNeg(it.quantity);
      const p = toNonNeg(it.unitPrice);
      return {
        id: it.id || createId('it'),
        name: sanitizeStr(it.name, 200) || 'Item',
        quantity: q,
        unitPrice: p,
        total: roundMoney(q * p),
      };
    });

  if (cleanItems.length === 0) {
    throw new Error('Corrected memo must have at least one item.');
  }

  try {
    await runTransaction(db, async (tx) => {
      const memoRef = doc(db, 'businesses', uid, 'memos', params.memoId);
      const countersRef = doc(db, 'businesses', uid, 'meta', 'counters');

      const memoSnap = await tx.get(memoRef);
      if (!memoSnap.exists()) throw new Error('Memo not found.');
      const oldMemo = memoSnap.data() as Memo;
      if (oldMemo.isCancelled) throw new Error('Cannot correct a cancelled memo.');

      const custRef = doc(db, 'businesses', uid, 'customers', oldMemo.customerId);
      const custSnap = await tx.get(custRef);
      const countersSnap = await tx.get(countersRef);

      const oldChunkCount = Math.ceil(oldMemo.itemCount / CHUNK_SIZE);
      const newChunkCount = Math.ceil(cleanItems.length / CHUNK_SIZE);
      const maxChunks = Math.max(oldChunkCount, newChunkCount);
      const existingChunks: boolean[] = [];
      for (let c = 0; c < maxChunks; c++) {
        const cSnap = await tx.get(doc(db, 'businesses', uid, 'memos', params.memoId, 'itemChunks', `chunk_${c}`));
        existingChunks.push(cSnap.exists());
      }

      const calc = calculateMemoTotals({
        items: cleanItems,
        discountPercent: params.discountPercent,
        gstPercent: params.gstPercent,
        additionalCharges: params.additionalCharges,
        amountReceived: oldMemo.amountReceived,
      });

      const prevCounters = countersSnap.exists()
        ? (countersSnap.data() as BusinessCounters)
        : { ownerId: uid, memoSeq: 0, trxSeq: 0, paySeq: 0 };
      const nextTrxSeq = (prevCounters.trxSeq ?? 0) + 1;
      const nowDhaka = getDhakaDateTimeString();
      const todayISO = getDhakaTodayISO();

      if (custSnap.exists()) {
        const c = custSnap.data();
        const newTotalSales = roundMoney(Math.max(0, Number(c.totalSales ?? 0) - oldMemo.grandTotal + calc.grandTotal));
        const newTotalPaid = roundMoney(Math.max(0, Number(c.totalPaid ?? 0) - oldMemo.netPaid + calc.netPaid));
        const newOutstanding = roundMoney(Math.max(0, newTotalSales - newTotalPaid));
        tx.update(custRef, {
          totalSales: newTotalSales,
          totalPaid: newTotalPaid,
          outstandingDue: newOutstanding,
          lastActivityAt: nowDhaka,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(countersRef, {
        trxSeq: nextTrxSeq,
        updatedAt: serverTimestamp(),
      });

      tx.update(memoRef, {
        itemCount: cleanItems.length,
        totalQuantity: calc.totalQuantity,
        subtotal: calc.subtotal,
        discountPercent: Math.min(100, toNonNeg(params.discountPercent)),
        discountAmount: calc.discountAmount,
        gstPercent: Math.min(100, toNonNeg(params.gstPercent)),
        gstAmount: calc.gstAmount,
        additionalCharges: toNonNeg(params.additionalCharges),
        grandTotal: calc.grandTotal,
        amountReceived: oldMemo.amountReceived,
        netPaid: calc.netPaid,
        remainingDue: calc.remainingDue,
        changeAmount: calc.changeAmount,
        paymentStatus: calc.paymentStatus,
        notes: sanitizeStr(params.notes, 500),
        revision: oldMemo.revision + 1,
        isCancelled: false,
        correctionReason: sanitizeStr(params.reason, 300) || 'Authorized memo correction',
        updatedAt: serverTimestamp(),
      });

      for (let c = 0; c < newChunkCount; c++) {
        const chunkRef = doc(db, 'businesses', uid, 'memos', params.memoId, 'itemChunks', `chunk_${c}`);
        const chunkItems = cleanItems.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
        if (existingChunks[c]) {
          tx.update(chunkRef, {
            chunkIndex: c,
            items: chunkItems,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(chunkRef, {
            ownerId: uid,
            memoId: params.memoId,
            chunkIndex: c,
            items: chunkItems,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      for (let c = newChunkCount; c < oldChunkCount; c++) {
        if (existingChunks[c]) {
          tx.delete(doc(db, 'businesses', uid, 'memos', params.memoId, 'itemChunks', `chunk_${c}`));
        }
      }

      tx.set(doc(db, 'businesses', uid, 'memos', params.memoId, 'auditLogs', createId('aud')), {
        ownerId: uid,
        memoId: params.memoId,
        memoNumber: oldMemo.memoNumber,
        action: 'corrected',
        reason: sanitizeStr(params.reason, 300) || 'Authorized memo correction',
        previousGrandTotal: oldMemo.grandTotal,
        newGrandTotal: calc.grandTotal,
        previousRemainingDue: oldMemo.remainingDue,
        newRemainingDue: calc.remainingDue,
        businessDateTime: nowDhaka,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'businesses', uid, 'transactions', createId('trx')), {
        ownerId: uid,
        transactionNumber: formatSerial('TRX-', nextTrxSeq),
        seqNumber: nextTrxSeq,
        idempotencyKey: createId('idemp'),
        transactionDate: todayISO,
        businessDateTime: nowDhaka,
        customerId: oldMemo.customerId,
        customerName: oldMemo.customerName,
        customerPhone: oldMemo.customerPhone,
        transactionType: 'invoice_correction',
        relatedMemoId: params.memoId,
        relatedMemoNumber: oldMemo.memoNumber,
        relatedPaymentId: '',
        amount: roundMoney(calc.grandTotal - oldMemo.grandTotal),
        paymentMethod: 'none',
        notes: `Corrected ${oldMemo.memoNumber}: ${sanitizeStr(params.reason, 200)}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reversePaymentAtomic(
  uid: string,
  paymentId: string,
  reason: string,
): Promise<void> {
  const path = `businesses/${uid}/payments/${paymentId}`;
  try {
    await runTransaction(db, async (tx) => {
      const payRef = doc(db, 'businesses', uid, 'payments', paymentId);
      const countersRef = doc(db, 'businesses', uid, 'meta', 'counters');

      const paySnap = await tx.get(payRef);
      if (!paySnap.exists()) throw new Error('Payment not found.');
      const pay = paySnap.data() as Payment;
      if (pay.isReversed) throw new Error('Payment is already reversed.');

      const custRef = doc(db, 'businesses', uid, 'customers', pay.customerId);
      const custSnap = await tx.get(custRef);
      const countersSnap = await tx.get(countersRef);

      const memoReads: { ref: DocumentReference; snap: DocumentSnapshot; allocated: number }[] = [];
      for (const alloc of pay.allocations ?? []) {
        const mRef = doc(db, 'businesses', uid, 'memos', alloc.memoId);
        const mSnap = await tx.get(mRef);
        memoReads.push({ ref: mRef, snap: mSnap, allocated: alloc.allocatedAmount });
      }

      const prevCounters = countersSnap.exists()
        ? (countersSnap.data() as BusinessCounters)
        : { ownerId: uid, memoSeq: 0, trxSeq: 0, paySeq: 0 };
      const nextTrxSeq = (prevCounters.trxSeq ?? 0) + 1;
      const nowDhaka = getDhakaDateTimeString();
      const todayISO = getDhakaTodayISO();

      for (const entry of memoReads) {
        if (!entry.snap.exists()) continue;
        const m = entry.snap.data() as Memo;
        if (m.isCancelled) continue;
        const newNetPaid = roundMoney(Math.max(0, m.netPaid - entry.allocated));
        const newAmountReceived = roundMoney(Math.max(0, m.amountReceived - entry.allocated));
        const newRemainingDue = roundMoney(Math.max(0, m.grandTotal - newNetPaid));
        const newStatus = newNetPaid === 0 ? 'unpaid' : newRemainingDue === 0 ? 'paid' : 'partially_paid';

        tx.update(entry.ref, {
          amountReceived: newAmountReceived,
          netPaid: newNetPaid,
          remainingDue: newRemainingDue,
          changeAmount: roundMoney(Math.max(0, newAmountReceived - m.grandTotal)),
          paymentStatus: newStatus,
          updatedAt: serverTimestamp(),
        });
      }

      if (custSnap.exists()) {
        const c = custSnap.data();
        const newTotalPaid = roundMoney(Math.max(0, Number(c.totalPaid ?? 0) - pay.netAmount));
        const newOutstanding = roundMoney(Math.max(0, Number(c.totalSales ?? 0) - newTotalPaid));
        tx.update(custRef, {
          totalPaid: newTotalPaid,
          outstandingDue: newOutstanding,
          lastActivityAt: nowDhaka,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(countersRef, {
        trxSeq: nextTrxSeq,
        updatedAt: serverTimestamp(),
      });

      tx.update(payRef, {
        isReversed: true,
        notes: `${pay.notes} [Reversed: ${sanitizeStr(reason, 200)}]`.slice(0, 500),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'businesses', uid, 'transactions', createId('trx')), {
        ownerId: uid,
        transactionNumber: formatSerial('TRX-', nextTrxSeq),
        seqNumber: nextTrxSeq,
        idempotencyKey: createId('idemp'),
        transactionDate: todayISO,
        businessDateTime: nowDhaka,
        customerId: pay.customerId,
        customerName: pay.customerName,
        customerPhone: pay.customerPhone,
        transactionType: 'payment_reversal',
        relatedMemoId: '',
        relatedMemoNumber: '',
        relatedPaymentId: paymentId,
        amount: -pay.netAmount,
        paymentMethod: pay.paymentMethod,
        notes: `Reversed ${pay.paymentNumber}: ${sanitizeStr(reason, 200)}`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

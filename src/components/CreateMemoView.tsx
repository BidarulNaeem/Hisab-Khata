import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  ImageDown,
  ImagePlus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { getMethodLabel, getStatusLabel, getT } from '../i18n/translations';
import {
  clearDraftFromFirestore,
  createId,
  createMemoAtomic,
  loadDraftFromFirestore,
  saveDraftToFirestore,
  updateBusinessProfile,
} from '../services/firestoreService';
import type {
  AppLanguage,
  BusinessProfile,
  Customer,
  Memo,
  MemoDraftData,
  MemoLineItem,
  PaymentMethod,
} from '../types';
import { getDhakaDateTimeString, getDhakaTodayISO } from '../utils/dhakaTime';
import { compressLogoToDataUrl } from '../utils/logoImage';
import {
  calculateMemoTotals,
  calculateRowTotal,
  formatMoney,
  formatSerial,
  roundMoney,
} from '../utils/money';
import { exportPaginatedA4Pdf, exportPaginatedA4Png } from '../utils/pdfGenerator';
import { A4InvoicePages } from './InvoicePagesRenderer';

interface CreateMemoViewProps {
  uid: string;
  profile: BusinessProfile;
  customers: Customer[];
  memos: Memo[];
  nextMemoSeq: number;
  lang: AppLanguage;
  onMemoCreated: (memo: Memo, items: MemoLineItem[]) => void;
  onOpenPreview: (
    memo: Memo,
    items: MemoLineItem[],
    format: 'a4' | 'thermal',
    autoDownload?: boolean,
    otherMemosDue?: number,
  ) => void;
  onProfileUpdated: (updated: BusinessProfile) => void;
  onOpenCustomerLedger?: (customerId: string) => void;
}

function createEmptyRow(): MemoLineItem {
  return {
    id: createId('row'),
    name: '',
    quantity: 1,
    unitPrice: 0,
    total: 0,
  };
}

interface ProductRowProps {
  index: number;
  item: MemoLineItem;
  currency: string;
  lang: AppLanguage;
  nameRef: (el: HTMLInputElement | null) => void;
  qtyRef: (el: HTMLInputElement | null) => void;
  rateRef: (el: HTMLInputElement | null) => void;
  onChange: (index: number, field: 'name' | 'quantity' | 'unitPrice', value: string) => void;
  onKeyDown: (index: number, field: 'name' | 'quantity' | 'unitPrice', e: React.KeyboardEvent<HTMLInputElement>) => void;
  onRequestDelete: (index: number) => void;
}

const ProductRowItem = React.memo<ProductRowProps>(({
  index,
  item,
  currency,
  lang,
  nameRef,
  qtyRef,
  rateRef,
  onChange,
  onKeyDown,
  onRequestDelete,
}) => {
  const t = getT(lang);
  const longPressTimer = useRef<number | null>(null);

  const handleTouchStart = () => {
    longPressTimer.current = window.setTimeout(() => {
      onRequestDelete(index);
    }, 500);
  };

  const cancelLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={cancelLongPress}
      onTouchMove={cancelLongPress}
      className="grid grid-cols-12 gap-2 items-center py-2 px-2 sm:px-3 border-b border-slate-100 hover:bg-slate-50/70 transition-colors"
    >
      <div className="col-span-12 sm:col-span-5 flex items-center gap-2">
        <span className="text-xs text-slate-400 font-mono-nums w-6 shrink-0 text-right">
          {index + 1}.
        </span>
        <input
          ref={nameRef}
          type="text"
          value={item.name}
          onChange={(e) => onChange(index, 'name', e.target.value)}
          onKeyDown={(e) => onKeyDown(index, 'name', e)}
          placeholder={t.memo.productName}
          className="w-full min-h-[40px] px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
        />
      </div>

      <div className="col-span-4 sm:col-span-2">
        <input
          ref={qtyRef}
          type="number"
          min="0"
          step="any"
          value={item.quantity === 0 ? '' : item.quantity}
          onChange={(e) => onChange(index, 'quantity', e.target.value)}
          onKeyDown={(e) => onKeyDown(index, 'quantity', e)}
          placeholder={t.memo.qty}
          aria-label={`${t.memo.qty} ${index + 1}`}
          className="w-full min-h-[40px] px-2 py-1.5 text-sm text-right font-mono-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
        />
      </div>

      <div className="col-span-4 sm:col-span-2">
        <input
          ref={rateRef}
          type="number"
          min="0"
          step="any"
          value={item.unitPrice === 0 ? '' : item.unitPrice}
          onChange={(e) => onChange(index, 'unitPrice', e.target.value)}
          onKeyDown={(e) => onKeyDown(index, 'unitPrice', e)}
          placeholder={t.memo.rate}
          aria-label={`${t.memo.rate} ${index + 1}`}
          className="w-full min-h-[40px] px-2 py-1.5 text-sm text-right font-mono-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
        />
      </div>

      <div className="col-span-3 sm:col-span-2 text-right font-mono-nums text-sm font-semibold text-slate-900 pr-1 truncate">
        {formatMoney(item.total, currency)}
      </div>

      <div className="col-span-1 flex justify-end">
        <button
          type="button"
          onClick={() => onRequestDelete(index)}
          aria-label={`Delete row ${index + 1}`}
          className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
});
ProductRowItem.displayName = 'ProductRowItem';

export const CreateMemoView: React.FC<CreateMemoViewProps> = ({
  uid,
  profile,
  customers,
  memos,
  nextMemoSeq,
  lang,
  onMemoCreated,
  onOpenPreview,
  onProfileUpdated,
  onOpenCustomerLedger,
}) => {
  const t = getT(lang);
  const isBn = lang === 'bn';
  const currency = profile.defaultCurrency || '৳';
  const localDraftKey = `hisabkhata_draft_${uid}`;

  // Customer & Meta State
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [memoDate, setMemoDate] = useState(() => getDhakaTodayISO());
  const [dueDate, setDueDate] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Unlimited Items State
  const [items, setItems] = useState<MemoLineItem[]>(() => [createEmptyRow()]);
  const [visibleLimit, setVisibleLimit] = useState(120);

  // Financials & Payment State
  const [discountPercent, setDiscountPercent] = useState<number>(profile.defaultDiscountPercent || 0);
  const [gstPercent, setGstPercent] = useState<number>(profile.defaultGstPercent || 0);
  const [additionalCharges, setAdditionalCharges] = useState<number>(0);
  const [amountReceived, setAmountReceived] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [notes, setNotes] = useState('');

  // Submission, Draft & Modal State
  const [idempotencyKey, setIdempotencyKey] = useState(() => createId('idemp'));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [savedResult, setSavedResult] = useState<{ memo: Memo; items: MemoLineItem[] } | null>(null);
  const [draftStatus, setDraftStatus] = useState<string>('');
  const [deleteConfirmIndex, setDeleteConfirmIndex] = useState<number | null>(null);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [exportingType, setExportingType] = useState<'pdf' | 'png' | null>(null);
  const [offscreenExportData, setOffscreenExportData] = useState<{
    memo: Memo;
    items: MemoLineItem[];
    type: 'pdf' | 'png';
  } | null>(null);

  // Quick Business Profile Edit Modal State
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [qpName, setQpName] = useState(profile.businessName);
  const [qpLogo, setQpLogo] = useState(profile.logoDataUrl);
  const [qpPhone, setQpPhone] = useState(profile.phone);
  const [qpAddress, setQpAddress] = useState(profile.address);
  const [qpSaving, setQpSaving] = useState(false);
  const [qpError, setQpError] = useState('');

  const openQuickProfileModal = () => {
    setQpName(profile.businessName);
    setQpLogo(profile.logoDataUrl);
    setQpPhone(profile.phone);
    setQpAddress(profile.address);
    setQpError('');
    setProfileModalOpen(true);
  };

  const handleQuickLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQpError('');
    try {
      const dataUrl = await compressLogoToDataUrl(file);
      setQpLogo(dataUrl);
    } catch (err) {
      setQpError(err instanceof Error ? err.message : 'Failed to process logo image');
    }
  };

  const handleQuickProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qpName.trim() || qpSaving) return;
    setQpSaving(true);
    setQpError('');
    try {
      const updatedFields = {
        businessName: qpName.trim(),
        logoDataUrl: qpLogo,
        address: qpAddress.trim(),
        phone: qpPhone.trim(),
        email: profile.email,
        signatureName: profile.signatureName,
        invoiceFooter: profile.invoiceFooter,
        termsAndConditions: profile.termsAndConditions,
        defaultCurrency: profile.defaultCurrency,
        defaultDiscountPercent: profile.defaultDiscountPercent,
        defaultGstPercent: profile.defaultGstPercent,
        invoicePrefix: profile.invoicePrefix,
        language: profile.language,
      };
      await updateBusinessProfile(uid, updatedFields);
      onProfileUpdated({ ...profile, ...updatedFields });
      setProfileModalOpen(false);
    } catch (err) {
      setQpError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setQpSaving(false);
    }
  };

  // Input refs for keyboard navigation
  const nameInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const qtyInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const rateInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const pendingFocusIndex = useRef<number | null>(null);
  const offscreenPageRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Load saved draft on mount (localStorage first, then Firestore if local empty)
  useEffect(() => {
    let active = true;
    const restore = async () => {
      try {
        const rawLocal = localStorage.getItem(localDraftKey);
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal) as MemoDraftData;
          if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
            setSelectedCustomerId(parsed.customerId || '');
            setCustomerName(parsed.customerName || '');
            setCustomerPhone(parsed.customerPhone || '');
            setCustomerAddress(parsed.customerAddress || '');
            setMemoDate(parsed.memoDate || getDhakaTodayISO());
            setDueDate(parsed.dueDate || '');
            setDiscountPercent(Number(parsed.discountPercent ?? profile.defaultDiscountPercent ?? 0));
            setGstPercent(Number(parsed.gstPercent ?? profile.defaultGstPercent ?? 0));
            setAdditionalCharges(Number(parsed.additionalCharges ?? 0));
            setAmountReceived(Number(parsed.amountReceived ?? 0));
            setPaymentMethod(parsed.paymentMethod || 'cash');
            setPaymentNotes(parsed.paymentNotes || '');
            setNotes(parsed.notes || '');
            setItems(parsed.items);
            setDraftLoaded(true);
            return;
          }
        }
        const remote = await loadDraftFromFirestore(uid);
        if (active && remote && remote.items.length > 0) {
          setSelectedCustomerId(remote.customerId);
          setCustomerName(remote.customerName);
          setCustomerPhone(remote.customerPhone);
          setCustomerAddress(remote.customerAddress);
          setMemoDate(remote.memoDate || getDhakaTodayISO());
          setDueDate(remote.dueDate);
          setDiscountPercent(remote.discountPercent);
          setGstPercent(remote.gstPercent);
          setAdditionalCharges(remote.additionalCharges);
          setAmountReceived(remote.amountReceived);
          setPaymentMethod(remote.paymentMethod);
          setPaymentNotes(remote.paymentNotes);
          setNotes(remote.notes);
          setItems(remote.items);
        }
      } catch {
        // Safe fallback to fresh form
      } finally {
        if (active) setDraftLoaded(true);
      }
    };
    restore();
    return () => {
      active = false;
    };
  }, [uid, localDraftKey, profile.defaultDiscountPercent, profile.defaultGstPercent]);

  // Auto-save draft to localStorage + debounced Firestore sync
  const draftSnapshot: MemoDraftData = useMemo(
    () => ({
      customerId: selectedCustomerId,
      customerName,
      customerPhone,
      customerAddress,
      memoDate,
      dueDate,
      discountPercent,
      gstPercent,
      additionalCharges,
      amountReceived,
      paymentMethod,
      paymentNotes,
      notes,
      items,
      updatedAtMs: Date.now(),
    }),
    [
      selectedCustomerId,
      customerName,
      customerPhone,
      customerAddress,
      memoDate,
      dueDate,
      discountPercent,
      gstPercent,
      additionalCharges,
      amountReceived,
      paymentMethod,
      paymentNotes,
      notes,
      items,
    ],
  );

  const hasMeaningfulContent = useMemo(() => {
    return (
      customerName.trim() !== '' ||
      customerPhone.trim() !== '' ||
      items.some((i) => i.name.trim() !== '' || i.unitPrice > 0)
    );
  }, [customerName, customerPhone, items]);

  useEffect(() => {
    if (!draftLoaded || !hasMeaningfulContent) return;

    const localTimer = window.setTimeout(() => {
      try {
        localStorage.setItem(localDraftKey, JSON.stringify(draftSnapshot));
      } catch {
        // Ignore storage quota errors
      }
    }, 350);

    const cloudTimer = window.setTimeout(() => {
      saveDraftToFirestore(uid, draftSnapshot)
        .then(() => setDraftStatus(t.memo.draftSaved))
        .catch(() => {
          // Silent cloud draft retry on next edit
        });
    }, 2500);

    return () => {
      window.clearTimeout(localTimer);
      window.clearTimeout(cloudTimer);
    };
  }, [draftLoaded, hasMeaningfulContent, draftSnapshot, localDraftKey, uid, t.memo.draftSaved]);

  // Focus newly added row automatically
  useEffect(() => {
    if (pendingFocusIndex.current !== null) {
      const targetIdx = pendingFocusIndex.current;
      pendingFocusIndex.current = null;
      requestAnimationFrame(() => {
        nameInputRefs.current[targetIdx]?.focus();
      });
    }
  }, [items.length]);

  // Customer suggestions by phone or name
  const matchingCustomers = useMemo(() => {
    const qPhone = customerPhone.trim().toLowerCase();
    const qName = customerName.trim().toLowerCase();
    if (!qPhone && !qName) return [];
    return customers
      .filter(
        (c) =>
          (qPhone && c.phone.toLowerCase().includes(qPhone)) ||
          (qName && c.name.toLowerCase().includes(qName)),
      )
      .slice(0, 6);
  }, [customers, customerPhone, customerName]);

  const handlePhoneChange = (val: string) => {
    setCustomerPhone(val);
    setShowSuggestions(true);
    const exact = customers.find((c) => c.phone.trim() === val.trim());
    if (exact) {
      setSelectedCustomerId(exact.id);
      setCustomerName(exact.name);
      setCustomerAddress(exact.address || '');
    } else if (selectedCustomerId) {
      setSelectedCustomerId('');
    }
  };

  const selectCustomer = (c: Customer) => {
    setSelectedCustomerId(c.id);
    setCustomerName(c.name);
    setCustomerPhone(c.phone);
    setCustomerAddress(c.address || '');
    setShowSuggestions(false);
  };

  // Row mutations
  const handleRowChange = useCallback(
    (index: number, field: 'name' | 'quantity' | 'unitPrice', value: string) => {
      setItems((prev) => {
        const next = [...prev];
        const row = { ...next[index] };
        if (field === 'name') {
          row.name = value;
        } else if (field === 'quantity') {
          const parsed = value === '' ? 0 : Math.max(0, Number(value));
          row.quantity = Number.isFinite(parsed) ? parsed : 0;
          row.total = calculateRowTotal(row.quantity, row.unitPrice);
        } else {
          const parsed = value === '' ? 0 : Math.max(0, Number(value));
          row.unitPrice = Number.isFinite(parsed) ? parsed : 0;
          row.total = calculateRowTotal(row.quantity, row.unitPrice);
        }
        next[index] = row;
        return next;
      });
    },
    [],
  );

  const addNewRow = useCallback((focusNew = true) => {
    setItems((prev) => {
      const nextIdx = prev.length;
      if (focusNew) {
        pendingFocusIndex.current = nextIdx;
      }
      if (nextIdx + 1 > visibleLimit) {
        setVisibleLimit((v) => v + 50);
      }
      return [...prev, createEmptyRow()];
    });
  }, [visibleLimit]);

  const handleRowKeyDown = useCallback(
    (index: number, field: 'name' | 'quantity' | 'unitPrice', e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (index === items.length - 1) {
          addNewRow(true);
        } else {
          const map =
            field === 'name'
              ? nameInputRefs.current
              : field === 'quantity'
                ? qtyInputRefs.current
                : rateInputRefs.current;
          map[index + 1]?.focus();
        }
      } else if (e.key === 'ArrowUp' && index > 0) {
        e.preventDefault();
        const map =
          field === 'name'
            ? nameInputRefs.current
            : field === 'quantity'
              ? qtyInputRefs.current
              : rateInputRefs.current;
        map[index - 1]?.focus();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (field === 'name') {
          qtyInputRefs.current[index]?.focus();
        } else if (field === 'quantity') {
          rateInputRefs.current[index]?.focus();
        } else {
          if (index === items.length - 1) {
            addNewRow(true);
          } else {
            nameInputRefs.current[index + 1]?.focus();
          }
        }
      }
    },
    [items.length, addNewRow],
  );

  const executeDeleteRow = (index: number) => {
    setItems((prev) => {
      if (prev.length === 1) {
        return [createEmptyRow()];
      }
      return prev.filter((_, idx) => idx !== index);
    });
    setDeleteConfirmIndex(null);
  };

  const handleRequestDeleteRow = useCallback(
    (index: number) => {
      const target = items[index];
      const hasData = target && (target.name.trim() !== '' || target.unitPrice > 0 || target.quantity !== 1);
      if (hasData) {
        setDeleteConfirmIndex(index);
      } else {
        executeDeleteRow(index);
      }
    },
    [items],
  );

  // Instant financial calculations
  const calc = useMemo(
    () =>
      calculateMemoTotals({
        items,
        discountPercent,
        gstPercent,
        additionalCharges,
        amountReceived,
      }),
    [items, discountPercent, gstPercent, additionalCharges, amountReceived],
  );

  const resetForm = async () => {
    setSelectedCustomerId('');
    setCustomerPhone('');
    setCustomerName('');
    setCustomerAddress('');
    setMemoDate(getDhakaTodayISO());
    setDueDate('');
    setItems([createEmptyRow()]);
    setDiscountPercent(profile.defaultDiscountPercent || 0);
    setGstPercent(profile.defaultGstPercent || 0);
    setAdditionalCharges(0);
    setAmountReceived(0);
    setPaymentMethod('cash');
    setPaymentNotes('');
    setNotes('');
    setSubmitError('');
    setDraftStatus('');
    setIdempotencyKey(createId('idemp'));
    try {
      localStorage.removeItem(localDraftKey);
    } catch {
      // Ignore
    }
    await clearDraftFromFirestore(uid);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError('');

    if (!customerName.trim() || !customerPhone.trim()) {
      setSubmitError('Customer name and phone number are required.');
      return;
    }

    const validItems = items.filter((it) => it.name.trim() !== '' || it.unitPrice > 0);
    if (validItems.length === 0) {
      setSubmitError('Please enter at least one product item.');
      return;
    }

    setSubmitting(true);
    try {
      const { memo } = await createMemoAtomic(uid, {
        idempotencyKey,
        invoicePrefix: profile.invoicePrefix || 'INV-',
        existingCustomerId: selectedCustomerId || undefined,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerAddress: customerAddress.trim(),
        memoDate,
        dueDate,
        items: validItems,
        discountPercent,
        gstPercent,
        additionalCharges,
        amountReceived,
        paymentMethod,
        paymentNotes,
        notes,
      });

      const savedItems = validItems.map((it) => ({
        ...it,
        total: roundMoney(it.quantity * it.unitPrice),
      }));

      setSavedResult({ memo, items: savedItems });
      onMemoCreated(memo, savedItems);
      await resetForm();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save memo. Please retry.';
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const nextMemoPreview = formatSerial(profile.invoicePrefix || 'INV-', nextMemoSeq);
  const displayedItems = items.length > visibleLimit ? items.slice(0, visibleLimit) : items;

  const matchedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId),
    [customers, selectedCustomerId],
  );

  const matchedOpenDueMemos = useMemo(() => {
    if (!matchedCustomer) return [];
    return memos
      .filter((m) => m.customerId === matchedCustomer.id && !m.isCancelled && m.remainingDue > 0)
      .sort((a, b) => a.seqNumber - b.seqNumber);
  }, [memos, matchedCustomer]);

  const previousDue = roundMoney(Math.max(0, matchedCustomer?.outstandingDue ?? 0));
  const combinedTotalDue = roundMoney(previousDue + calc.remainingDue);

  const savedCustomer = useMemo(
    () => (savedResult ? customers.find((c) => c.id === savedResult.memo.customerId) : undefined),
    [customers, savedResult],
  );

  const buildUnsavedMemoPayload = useCallback((): { memo: Memo; items: MemoLineItem[] } | null => {
    const validItems = items
      .filter((it) => it.name.trim() !== '' || it.unitPrice > 0)
      .map((it) => ({
        ...it,
        name: it.name.trim() || (lang === 'bn' ? 'পণ্য' : 'Item'),
        total: roundMoney(it.quantity * it.unitPrice),
      }));

    if (validItems.length === 0) {
      setSubmitError(
        lang === 'bn'
          ? 'ডাউনলোড করার আগে অন্তত একটি পণ্যের নাম বা দাম লিখুন।'
          : 'Please enter at least one product item before downloading.',
      );
      return null;
    }

    const tempCalc = calculateMemoTotals({
      items: validItems,
      discountPercent,
      gstPercent,
      additionalCharges,
      amountReceived,
    });

    const tempMemo: Memo = {
      id: 'unsaved_preview',
      ownerId: uid,
      memoNumber: nextMemoPreview,
      seqNumber: nextMemoSeq,
      idempotencyKey: 'preview',
      customerId: selectedCustomerId || 'walk_in',
      customerName: customerName.trim() || (lang === 'bn' ? 'নগদ ক্রেতা' : 'Cash Customer'),
      customerPhone: customerPhone.trim(),
      customerAddress: customerAddress.trim(),
      memoDate: memoDate || getDhakaTodayISO(),
      dueDate: dueDate || '',
      itemCount: validItems.length,
      totalQuantity: tempCalc.totalQuantity,
      subtotal: tempCalc.subtotal,
      discountPercent,
      discountAmount: tempCalc.discountAmount,
      gstPercent,
      gstAmount: tempCalc.gstAmount,
      additionalCharges,
      grandTotal: tempCalc.grandTotal,
      amountReceived,
      netPaid: tempCalc.netPaid,
      remainingDue: tempCalc.remainingDue,
      changeAmount: tempCalc.changeAmount,
      paymentStatus: tempCalc.paymentStatus,
      paymentMethod,
      paymentNotes,
      notes,
      revision: 1,
      isCancelled: false,
      correctionReason: '',
      businessDateTime: getDhakaDateTimeString(),
    };

    return { memo: tempMemo, items: validItems };
  }, [
    items,
    lang,
    discountPercent,
    gstPercent,
    additionalCharges,
    amountReceived,
    uid,
    nextMemoPreview,
    nextMemoSeq,
    selectedCustomerId,
    customerName,
    customerPhone,
    customerAddress,
    memoDate,
    dueDate,
    paymentMethod,
    paymentNotes,
    notes,
  ]);

  useEffect(() => {
    if (!offscreenExportData) return;
    let cancelled = false;
    const runExport = async () => {
      await new Promise((r) => setTimeout(r, 80));
      if (cancelled) return;
      try {
        const validPages = offscreenPageRefs.current.filter((el): el is HTMLDivElement => el !== null);
        if (offscreenExportData.type === 'pdf') {
          await exportPaginatedA4Pdf(validPages, `${offscreenExportData.memo.memoNumber}_Memo.pdf`);
        } else {
          await exportPaginatedA4Png(validPages, `${offscreenExportData.memo.memoNumber}_Memo`);
        }
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Failed to generate file.');
      } finally {
        if (!cancelled) {
          setExportingType(null);
          setOffscreenExportData(null);
        }
      }
    };
    runExport();
    return () => {
      cancelled = true;
    };
  }, [offscreenExportData]);

  const handleDirectExport = (type: 'pdf' | 'png') => {
    if (exportingType) return;
    setSubmitError('');
    const payload = buildUnsavedMemoPayload();
    if (!payload) return;
    offscreenPageRefs.current = [];
    setExportingType(type);
    setOffscreenExportData({ memo: payload.memo, items: payload.items, type });
  };

  const handleQuickPreview = () => {
    setSubmitError('');
    const payload = buildUnsavedMemoPayload();
    if (!payload) return;
    onOpenPreview(payload.memo, payload.items, 'a4', false, previousDue);
  };

  return (
    <div className="space-y-5">
      {/* Confirmation Banner after confirmed Firestore Save */}
      {savedResult && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-emerald-950">
                {savedResult.memo.memoNumber} {isBn ? 'সংরক্ষণ করা হয়েছে' : 'saved to Cloud Firestore'}
              </div>
              <div className="text-xs text-emerald-800 mt-0.5 font-mono-nums">
                {savedResult.memo.customerName} · {formatMoney(savedResult.memo.grandTotal, currency)} ·{' '}
                {getStatusLabel(savedResult.memo.paymentStatus, lang)}
                {savedCustomer && savedCustomer.outstandingDue > 0 && (
                  <span className="ml-1.5 font-semibold text-rose-700">
                    · {isBn ? 'ক্রেতার সর্বমোট বাকি:' : 'Customer Total Due:'}{' '}
                    {formatMoney(savedCustomer.outstandingDue, currency)}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {savedCustomer && onOpenCustomerLedger && (
              <button
                type="button"
                onClick={() => onOpenCustomerLedger(savedCustomer.id)}
                className="min-h-[40px] px-3 py-1.5 bg-white border border-emerald-300 text-emerald-900 text-xs font-medium rounded-lg hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
              >
                {isBn ? 'ক্রেতার খাতা' : 'Customer Ledger'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenPreview(savedResult.memo, savedResult.items, 'a4')}
              className="min-h-[40px] px-3 py-1.5 bg-white border border-emerald-300 text-emerald-900 text-xs font-medium rounded-lg hover:bg-emerald-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t.common.a4Invoice}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPreview(savedResult.memo, savedResult.items, 'thermal')}
              className="min-h-[40px] px-3 py-1.5 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t.common.thermal80mm}</span>
            </button>
          </div>
        </div>
      )}

      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {t.memo.createTitle}
          </h1>
          <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
            <span className="font-mono-nums font-medium text-slate-700">
              {t.memo.memoNumber}: {nextMemoPreview}
            </span>
            {draftStatus && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-blue-600">{draftStatus}</span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={resetForm}
          className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{t.memo.clearDraft}</span>
        </button>
      </div>

      {/* Business Header Banner (displayed at top of memo & exported files) */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          {profile.logoDataUrl ? (
            <img
              src={profile.logoDataUrl}
              alt={profile.businessName}
              className="max-w-[110px] h-12 object-contain rounded-md border border-slate-200 bg-white p-0.5 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-base sm:text-lg font-bold text-slate-900 truncate">
              {profile.businessName}
            </div>
            <div className="text-xs text-slate-500 truncate">
              {[profile.address, profile.phone ? `Tel: ${profile.phone}` : ''].filter(Boolean).join(' · ') ||
                (isBn ? 'মেমোর উপরে আপনার প্রতিষ্ঠানের নাম ও লোগো সেট করুন' : 'Set your business name, logo & address')}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={openQuickProfileModal}
          className="min-h-[38px] px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span>{isBn ? 'প্রতিষ্ঠানের নাম ও লোগো' : 'Edit Name & Logo'}</span>
        </button>
      </section>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Customer Information Card */}
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900">{t.memo.customerInfo}</h2>
            {matchedCustomer ? (
              <span className="text-xs text-emerald-700 flex items-center gap-1 font-medium">
                <UserCheck className="w-3.5 h-3.5" />
                {t.memo.existingFound} (Due: {formatMoney(matchedCustomer.outstandingDue, currency)})
              </span>
            ) : (
              customerPhone.trim().length > 2 && (
                <span className="text-xs text-blue-600 flex items-center gap-1">
                  <UserPlus className="w-3.5 h-3.5" />
                  {t.memo.newCustomerNotice}
                </span>
              )
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.memo.customerPhone} *
              </label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => handlePhoneChange(e.target.value)}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                placeholder="01XXXXXXXXX"
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              {showSuggestions && matchingCustomers.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-30 max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {matchingCustomers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onMouseDown={() => selectCustomer(c)}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">{c.name}</div>
                        <div className="text-xs text-slate-500 font-mono-nums">{c.phone}</div>
                      </div>
                      {c.outstandingDue > 0 && (
                        <span className="text-xs font-mono-nums text-rose-700 shrink-0">
                          Due {formatMoney(c.outstandingDue, currency)}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.memo.customerName} *
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                placeholder="Md. Karim Uddin"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.memo.memoDate}
              </label>
              <input
                type="date"
                required
                value={memoDate}
                onChange={(e) => setMemoDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.memo.dueDate}
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.memo.customerAddress}
              </label>
              <input
                type="text"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder="Shop / Road / Area, Dhaka"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          </div>

          {/* Previous Due & Combined Balance Alert when customer already owes due */}
          {matchedCustomer && previousDue > 0 && (
            <div className="mt-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs sm:text-sm font-semibold text-amber-950">
                  {isBn
                    ? `এই ক্রেতার পূর্বের বাকি রয়েছে: ${formatMoney(previousDue, currency)}`
                    : `Existing Previous Due: ${formatMoney(previousDue, currency)}`}
                </div>
                {onOpenCustomerLedger && (
                  <button
                    type="button"
                    onClick={() => onOpenCustomerLedger(matchedCustomer.id)}
                    className="px-2.5 py-1 text-xs font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg cursor-pointer"
                  >
                    {isBn ? 'পূর্বের খাতা ও কিস্তি দেখুন' : 'View Customer Ledger'}
                  </button>
                )}
              </div>
              {matchedOpenDueMemos.length > 0 && (
                <div className="text-xs text-amber-900 flex flex-wrap gap-x-3 gap-y-1 font-mono-nums">
                  <span className="font-sans font-medium">
                    {isBn ? 'বাকি থাকা মেমো:' : 'Open Memos:'}
                  </span>
                  {matchedOpenDueMemos.map((om) => (
                    <span key={om.id}>
                      {om.memoNumber} ({formatMoney(om.remainingDue, currency)})
                    </span>
                  ))}
                </div>
              )}
              <div className="pt-1.5 border-t border-amber-200/80 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <span className="text-amber-800">{isBn ? 'পূর্বের বাকি:' : 'Previous Due:'}</span>{' '}
                  <strong className="font-mono-nums text-amber-950">
                    {formatMoney(previousDue, currency)}
                  </strong>
                </div>
                <div>
                  <span className="text-amber-800">{isBn ? 'এই মেমোর বাকি:' : 'This Memo Due:'}</span>{' '}
                  <strong className="font-mono-nums text-rose-700">
                    {formatMoney(calc.remainingDue, currency)}
                  </strong>
                </div>
                <div>
                  <span className="text-amber-800">{isBn ? 'সর্বমোট বাকি হবে:' : 'Combined Due:'}</span>{' '}
                  <strong className="font-mono-nums text-rose-800 underline">
                    {formatMoney(combinedTotalDue, currency)}
                  </strong>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Unlimited Product Rows Section */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:px-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {t.memo.productItems} ({items.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{t.memo.hintKeyboard}</p>
            </div>
            <button
              type="button"
              onClick={() => addNewRow(true)}
              className="min-h-[40px] px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{t.memo.addRow}</span>
            </button>
          </div>

          {/* Column Headings (Desktop) */}
          <div className="hidden sm:grid grid-cols-12 gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
            <div className="col-span-5 pl-8">{t.memo.productName}</div>
            <div className="col-span-2 text-right">{t.memo.qty}</div>
            <div className="col-span-2 text-right">{t.memo.rate}</div>
            <div className="col-span-2 text-right pr-1">{t.memo.amount}</div>
            <div className="col-span-1 text-right"></div>
          </div>

          <div>
            {displayedItems.map((item, idx) => (
              <ProductRowItem
                key={item.id}
                index={idx}
                item={item}
                currency={currency}
                lang={lang}
                nameRef={(el) => {
                  nameInputRefs.current[idx] = el;
                }}
                qtyRef={(el) => {
                  qtyInputRefs.current[idx] = el;
                }}
                rateRef={(el) => {
                  rateInputRefs.current[idx] = el;
                }}
                onChange={handleRowChange}
                onKeyDown={handleRowKeyDown}
                onRequestDelete={handleRequestDeleteRow}
              />
            ))}
          </div>

          {items.length > visibleLimit && (
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                Showing {visibleLimit} of {items.length} rows
              </span>
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 150)}
                className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg font-medium text-blue-600 hover:bg-blue-50 cursor-pointer"
              >
                Load More Rows
              </button>
            </div>
          )}

          <div className="p-3 bg-slate-50/60 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 px-4">
            <span>
              {t.memo.totalQty}: <strong className="font-mono-nums text-slate-900">{calc.totalQuantity}</strong>
            </span>
            <button
              type="button"
              onClick={() => addNewRow(true)}
              className="text-blue-600 hover:underline font-medium cursor-pointer"
            >
              + {t.memo.addRow}
            </button>
          </div>
        </section>

        {/* Totals & Payment Split Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Calculations */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">{t.memo.subtotal} &amp; Adjustments</h2>

            <div className="flex items-center justify-between text-sm py-1">
              <span className="text-slate-600">{t.memo.subtotal}</span>
              <span className="font-mono-nums font-semibold text-slate-900">
                {formatMoney(calc.subtotal, currency)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 items-center">
              <label className="text-xs font-medium text-slate-600 col-span-1">{t.memo.discount}</label>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={discountPercent === 0 ? '' : discountPercent}
                onChange={(e) => setDiscountPercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                placeholder="0"
                className="col-span-1 min-h-[38px] px-2.5 text-sm text-right font-mono-nums border border-slate-200 rounded-lg"
              />
              <div className="text-right text-xs font-mono-nums text-slate-600">
                -{formatMoney(calc.discountAmount, currency)}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 items-center">
              <label className="text-xs font-medium text-slate-600 col-span-1">{t.memo.gst}</label>
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={gstPercent === 0 ? '' : gstPercent}
                onChange={(e) => setGstPercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                placeholder="0"
                className="col-span-1 min-h-[38px] px-2.5 text-sm text-right font-mono-nums border border-slate-200 rounded-lg"
              />
              <div className="text-right text-xs font-mono-nums text-slate-600">
                +{formatMoney(calc.gstAmount, currency)}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 items-center">
              <label className="text-xs font-medium text-slate-600 col-span-1">
                {t.memo.additionalCharges}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={additionalCharges === 0 ? '' : additionalCharges}
                onChange={(e) => setAdditionalCharges(Math.max(0, Number(e.target.value) || 0))}
                placeholder="0"
                className="col-span-1 min-h-[38px] px-2.5 text-sm text-right font-mono-nums border border-slate-200 rounded-lg"
              />
              <div className="text-right text-xs font-mono-nums text-slate-600">
                +{formatMoney(additionalCharges, currency)}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
              <span className="text-base font-bold text-slate-900">{t.memo.grandTotal}</span>
              <span className="text-xl font-bold text-blue-700 font-mono-nums">
                {formatMoney(calc.grandTotal, currency)}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.memo.memoNotes}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional memo remarks"
                className="w-full min-h-[40px] px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </section>

          {/* Payment System */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">{t.memo.paymentDetails}</h2>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setAmountReceived(calc.grandTotal)}
                  className="px-2.5 py-1 text-xs font-medium bg-blue-50 text-blue-700 rounded-md hover:bg-blue-100 cursor-pointer"
                >
                  Full
                </button>
                <button
                  type="button"
                  onClick={() => setAmountReceived(roundMoney(calc.grandTotal / 2))}
                  className="px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 cursor-pointer"
                >
                  50%
                </button>
                <button
                  type="button"
                  onClick={() => setAmountReceived(0)}
                  className="px-2.5 py-1 text-xs font-medium bg-slate-100 text-slate-700 rounded-md hover:bg-slate-200 cursor-pointer"
                >
                  Unpaid
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.memo.amountReceived} ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={amountReceived === 0 ? '' : amountReceived}
                onChange={(e) => setAmountReceived(Math.max(0, Number(e.target.value) || 0))}
                placeholder="0"
                className="w-full min-h-[46px] px-3 text-lg font-bold font-mono-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 py-2.5 px-3 bg-slate-50 rounded-lg border border-slate-200/80 text-xs">
              <div>
                <div className="text-slate-500">{t.memo.remainingDue}</div>
                <div className="text-sm font-bold font-mono-nums text-rose-700 mt-0.5">
                  {formatMoney(calc.remainingDue, currency)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{t.memo.change}</div>
                <div className="text-sm font-bold font-mono-nums text-blue-700 mt-0.5">
                  {formatMoney(calc.changeAmount, currency)}
                </div>
              </div>
              <div>
                <div className="text-slate-500">{t.memo.paymentStatus}</div>
                <div className="text-sm font-bold text-slate-900 mt-0.5">
                  {getStatusLabel(calc.paymentStatus, lang)}
                </div>
              </div>
            </div>

            {matchedCustomer && previousDue > 0 && (
              <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 text-xs space-y-1">
                <div className="flex justify-between text-amber-900">
                  <span>{isBn ? 'পূর্বের বাকি (আগের মেমোসমূহ):' : 'Previous Customer Due:'}</span>
                  <span className="font-mono-nums font-semibold">{formatMoney(previousDue, currency)}</span>
                </div>
                <div className="flex justify-between text-amber-900">
                  <span>{isBn ? 'নতুন মেমোর বাকি:' : 'New Memo Due:'}</span>
                  <span className="font-mono-nums font-semibold">{formatMoney(calc.remainingDue, currency)}</span>
                </div>
                <div className="flex justify-between font-bold text-rose-800 pt-1 border-t border-amber-200">
                  <span>{isBn ? 'ক্রেতার সর্বমোট বকেয়া হবে:' : 'Combined Total Due:'}</span>
                  <span className="font-mono-nums text-sm">{formatMoney(combinedTotalDue, currency)}</span>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                {t.memo.paymentMethod}
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {(['cash', 'bkash', 'nagad', 'bank_transfer', 'other'] as PaymentMethod[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`min-h-[38px] px-2 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer truncate ${
                      paymentMethod === m
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {getMethodLabel(m, lang)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {t.memo.paymentNotes}
              </label>
              <input
                type="text"
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder="bKash TrxID / Bank Ref / Cheque No."
                className="w-full min-h-[40px] px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </section>
        </div>

        {/* Error & Submit Bar */}
        {submitError && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3 text-sm text-rose-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{submitError}</span>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="px-3 py-1.5 bg-rose-700 text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
            >
              {t.common.retry}
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleQuickPreview}
              className="min-h-[46px] px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-4 h-4" />
              <span>{t.memo.previewMemo}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDirectExport('pdf')}
              disabled={exportingType !== null}
              className="min-h-[46px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{exportingType === 'pdf' ? t.memo.generating : t.memo.downloadPdf}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDirectExport('png')}
              disabled={exportingType !== null}
              className="min-h-[46px] px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ImageDown className="w-4 h-4" />
              <span>{exportingType === 'png' ? t.memo.generating : t.memo.downloadPng}</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto min-h-[48px] px-7 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>{submitting ? t.memo.saving : t.memo.saveMemo}</span>
          </button>
        </div>
      </form>

      {/* Offscreen A4 Renderer for instant 1-click PDF/PNG download without saving */}
      {offscreenExportData && (
        <div
          aria-hidden="true"
          className="fixed -left-[10000px] top-0 pointer-events-none opacity-100"
        >
          <A4InvoicePages
            profile={profile}
            memo={offscreenExportData.memo}
            items={offscreenExportData.items}
            otherMemosDue={previousDue}
            lang={lang}
            pageRefs={offscreenPageRefs}
          />
        </div>
      )}

      {/* Quick Business Profile Modal */}
      {profileModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4">
          <form
            onSubmit={handleQuickProfileSave}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {isBn ? 'প্রতিষ্ঠানের নাম ও লোগো' : 'Business Name & Logo'}
              </h3>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {qpError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {qpError}
              </div>
            )}

            <div className="flex items-center gap-4">
              <div className="w-20 h-16 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden p-1 shrink-0">
                {qpLogo ? (
                  <img src={qpLogo} alt="Logo" className="w-full h-full object-contain" />
                ) : (
                  <span className="text-[11px] text-slate-400">{isBn ? 'লোগো নেই' : 'No Logo'}</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="min-h-[38px] px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                  <ImagePlus className="w-4 h-4" />
                  <span>{isBn ? 'লোগো আপলোড' : 'Upload Logo'}</span>
                  <input type="file" accept="image/*" onChange={handleQuickLogoUpload} className="hidden" />
                </label>
                {qpLogo && (
                  <button
                    type="button"
                    onClick={() => setQpLogo('')}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-rose-600 border border-rose-200 rounded-lg cursor-pointer"
                  >
                    {isBn ? 'মুছুন' : 'Remove'}
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {isBn ? 'প্রতিষ্ঠানের নাম *' : 'Business Name *'}
              </label>
              <input
                type="text"
                required
                value={qpName}
                onChange={(e) => setQpName(e.target.value)}
                placeholder={isBn ? 'যেমন: করিম এন্টারপ্রাইজ' : 'e.g., Karim Enterprise'}
                className="w-full min-h-[42px] px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {isBn ? 'মোবাইল নম্বর' : 'Phone Number'}
              </label>
              <input
                type="tel"
                value={qpPhone}
                onChange={(e) => setQpPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full min-h-[42px] px-3 text-sm font-mono-nums border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {isBn ? 'ঠিকানা' : 'Address'}
              </label>
              <input
                type="text"
                value={qpAddress}
                onChange={(e) => setQpAddress(e.target.value)}
                placeholder={isBn ? 'দোকান / মার্কেট / জেলা' : 'Shop / Road / City'}
                className="w-full min-h-[42px] px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="min-h-[40px] px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                {t.memo.cancel}
              </button>
              <button
                type="submit"
                disabled={qpSaving}
                className="min-h-[40px] px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {qpSaving ? (isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Row Confirmation Modal (supports mobile press-and-hold & desktop delete) */}
      {deleteConfirmIndex !== null && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">{t.memo.deleteRow}</h3>
            <p className="text-sm text-slate-600">{t.memo.confirmDeleteRow}</p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmIndex(null)}
                className="min-h-[42px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                {t.memo.cancel}
              </button>
              <button
                type="button"
                onClick={() => executeDeleteRow(deleteConfirmIndex)}
                className="min-h-[42px] px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                {t.memo.deleteRow}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

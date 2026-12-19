import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AlertCircle } from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { CreateMemoView } from './components/CreateMemoView';
import { CustomerAccountsView } from './components/CustomerAccountsView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { MemoInstallmentModal } from './components/MemoInstallmentModal';
import { MemoPreviewModal } from './components/MemoPreviewModal';
import { PaymentsHistoryView } from './components/PaymentsHistoryView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { TransactionsHistoryView } from './components/TransactionsHistoryView';
import { AllMemosView } from './components/AllMemosView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { auth, testConnection } from './firebase';
import {
  defaultBusinessProfile,
  ensureBusinessProfile,
  fetchAllCustomers,
  fetchAllMemos,
  fetchAllPayments,
  fetchAllTransactions,
  fetchCounters,
  fetchMemoItems,
  updateBusinessProfile,
} from './services/firestoreService';
import type {
  AppLanguage,
  BusinessCounters,
  BusinessProfile,
  Customer,
  Memo,
  MemoLineItem,
  NavSection,
  Payment,
  TransactionRecord,
} from './types';

function MainApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [pendingSignupProfile, setPendingSignupProfile] = useState<{
    businessName: string;
    ownerName: string;
  } | null>(null);
  const [lang, setLang] = useState<AppLanguage>('en');
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [selectedLedgerCustomerId, setSelectedLedgerCustomerId] = useState<string | null>(null);
  const [memoInitialFilter, setMemoInitialFilter] = useState<'all' | 'due_partial'>('all');
  const [quickInstallmentMemoId, setQuickInstallmentMemoId] = useState<string | null>(null);

  const [profile, setProfile] = useState<BusinessProfile>(() => defaultBusinessProfile('init'));
  const [counters, setCounters] = useState<BusinessCounters>({
    ownerId: '',
    memoSeq: 0,
    trxSeq: 0,
    paySeq: 0,
  });
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [memos, setMemos] = useState<Memo[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);

  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState('');

  // Preview Modal State
  const [previewMemo, setPreviewMemo] = useState<Memo | null>(null);
  const [previewItems, setPreviewItems] = useState<MemoLineItem[]>([]);
  const [previewOtherMemosDue, setPreviewOtherMemosDue] = useState<number | undefined>(undefined);
  const [previewPayment, setPreviewPayment] = useState<Payment | null>(null);
  const [previewCustomerStatement, setPreviewCustomerStatement] = useState<{
    customer: Customer;
    memos: Memo[];
    payments: Payment[];
  } | null>(null);
  const [previewFormat, setPreviewFormat] = useState<'a4' | 'thermal'>('a4');
  const [previewAutoDownload, setPreviewAutoDownload] = useState(false);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setEmailVerified(Boolean(firebaseUser?.emailVerified));
      if (!firebaseUser) {
        setPendingSignupProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadBusinessData = useCallback(
    async (
      currentUser: User,
      signupInfo?: { businessName: string; ownerName: string } | null,
    ) => {
      setLoadingData(true);
      setDataError('');
      try {
        const prof = await ensureBusinessProfile(
          currentUser.uid,
          currentUser.email,
          signupInfo?.ownerName || currentUser.displayName,
          signupInfo?.businessName || null,
        );
        setProfile(prof);
        if (prof.language === 'bn' || prof.language === 'en') {
          setLang(prof.language);
        }

        const [cCounters, cCustomers, cMemos, cPayments, cTrx] = await Promise.all([
          fetchCounters(currentUser.uid),
          fetchAllCustomers(currentUser.uid),
          fetchAllMemos(currentUser.uid),
          fetchAllPayments(currentUser.uid),
          fetchAllTransactions(currentUser.uid),
        ]);

        setCounters(cCounters);
        setCustomers(cCustomers);
        setMemos(cMemos);
        setPayments(cPayments);
        setTransactions(cTrx);
      } catch (err) {
        let msg = err instanceof Error ? err.message : 'Failed to load business data.';
        try {
          const parsed = JSON.parse(msg);
          if (parsed?.error) msg = parsed.error;
        } catch {
          // Ignore
        }
        setDataError(msg);
      } finally {
        setLoadingData(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (authReady && user && emailVerified) {
      loadBusinessData(user, pendingSignupProfile);
    }
  }, [authReady, user, emailVerified, pendingSignupProfile, loadBusinessData]);

  const handleToggleLang = async (nextLang: AppLanguage) => {
    setLang(nextLang);
    if (user && profile.ownerId === user.uid) {
      const updated = { ...profile, language: nextLang };
      setProfile(updated);
      try {
        await updateBusinessProfile(user.uid, {
          businessName: updated.businessName,
          logoDataUrl: updated.logoDataUrl,
          address: updated.address,
          phone: updated.phone,
          email: updated.email,
          signatureName: updated.signatureName,
          invoiceFooter: updated.invoiceFooter,
          termsAndConditions: updated.termsAndConditions,
          defaultCurrency: updated.defaultCurrency,
          defaultDiscountPercent: updated.defaultDiscountPercent,
          defaultGstPercent: updated.defaultGstPercent,
          invoicePrefix: updated.invoicePrefix,
          language: nextLang,
        });
      } catch {
        // Non-blocking language sync
      }
    }
  };

  const handleOpenMemoById = async (memo: Memo) => {
    if (!user) return;
    const items = await fetchMemoItems(user.uid, memo.id);
    setPreviewPayment(null);
    setPreviewCustomerStatement(null);
    setPreviewOtherMemosDue(undefined);
    setPreviewMemo(memo);
    setPreviewItems(items);
    setPreviewFormat('a4');
    setPreviewAutoDownload(false);
  };

  const handleOpenPreview = (
    memo: Memo,
    items: MemoLineItem[],
    format: 'a4' | 'thermal',
    autoDownload = false,
    otherMemosDue?: number,
  ) => {
    setPreviewPayment(null);
    setPreviewCustomerStatement(null);
    setPreviewOtherMemosDue(otherMemosDue);
    setPreviewMemo(memo);
    setPreviewItems(items);
    setPreviewFormat(format);
    setPreviewAutoDownload(autoDownload);
  };

  const handleOpenPaymentReceipt = (payment: Payment) => {
    setPreviewMemo(null);
    setPreviewItems([]);
    setPreviewOtherMemosDue(undefined);
    setPreviewCustomerStatement(null);
    setPreviewPayment(payment);
    setPreviewFormat('a4');
    setPreviewAutoDownload(false);
  };

  const handleOpenCustomerStatement = (
    customer: Customer,
    custMemos: Memo[],
    custPayments: Payment[],
  ) => {
    setPreviewMemo(null);
    setPreviewItems([]);
    setPreviewOtherMemosDue(undefined);
    setPreviewPayment(null);
    setPreviewCustomerStatement({ customer, memos: custMemos, payments: custPayments });
    setPreviewFormat('a4');
    setPreviewAutoDownload(false);
  };

  const handleOpenCustomerLedger = (customerId: string) => {
    setSelectedLedgerCustomerId(customerId);
    setActiveSection('customer_accounts');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-sm font-medium text-slate-600">Initializing HisabKhata...</div>
      </div>
    );
  }

  if (!user || !emailVerified) {
    return (
      <>
        <AuthGate
          lang={lang}
          onToggleLang={handleToggleLang}
          unverifiedUser={user && !emailVerified ? user : null}
          onPendingProfile={(info) => setPendingSignupProfile(info)}
          onEmailVerified={(verifiedUser) => {
            setUser(verifiedUser);
            setEmailVerified(true);
          }}
        />
        <OfflineIndicator lang={lang} />
      </>
    );
  }

  return (
    <Layout
      activeSection={activeSection}
      onNavigate={(section) => {
        if (section === 'all_memos') {
          setMemoInitialFilter('all');
        }
        setActiveSection(section);
      }}
      profile={profile}
      lang={lang}
      onToggleLang={handleToggleLang}
      onSignOut={() => signOut(auth)}
      onRefresh={() => loadBusinessData(user)}
      refreshing={loadingData}
      userEmail={user.email}
    >
      {dataError && (
        <div className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3 text-sm text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{dataError}</span>
          </div>
          <button
            type="button"
            onClick={() => loadBusinessData(user)}
            className="px-3 py-1.5 bg-rose-700 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loadingData && memos.length === 0 && customers.length === 0 ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-8 w-56 bg-slate-200 rounded-lg" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl" />
            ))}
          </div>
          <div className="h-64 bg-white border border-slate-200 rounded-xl" />
        </div>
      ) : (
        <>
          {activeSection === 'dashboard' && (
            <DashboardView
              profile={profile}
              customers={customers}
              memos={memos}
              payments={payments}
              transactions={transactions}
              lang={lang}
              onNavigate={setActiveSection}
              onOpenMemo={handleOpenMemoById}
              onOpenCustomerLedger={handleOpenCustomerLedger}
              onOpenDueMemos={() => {
                setMemoInitialFilter('due_partial');
                setActiveSection('all_memos');
              }}
            />
          )}

          {activeSection === 'create_memo' && (
            <CreateMemoView
              uid={user.uid}
              profile={profile}
              customers={customers}
              memos={memos}
              nextMemoSeq={(counters.memoSeq ?? 0) + 1}
              lang={lang}
              onMemoCreated={() => {
                loadBusinessData(user);
              }}
              onOpenPreview={handleOpenPreview}
              onProfileUpdated={(updated) => setProfile(updated)}
              onOpenCustomerLedger={handleOpenCustomerLedger}
            />
          )}

          {activeSection === 'all_memos' && (
            <AllMemosView
              uid={user.uid}
              profile={profile}
              customers={customers}
              memos={memos}
              payments={payments}
              initialFilter={memoInitialFilter}
              lang={lang}
              onDataChanged={() => loadBusinessData(user)}
              onOpenPreview={handleOpenPreview}
              onOpenPaymentReceipt={handleOpenPaymentReceipt}
              onOpenCustomerLedger={handleOpenCustomerLedger}
            />
          )}

          {activeSection === 'customers' && (
            <CustomersView
              uid={user.uid}
              profile={profile}
              customers={customers}
              lang={lang}
              onCustomersChanged={() => loadBusinessData(user)}
              onOpenLedger={handleOpenCustomerLedger}
            />
          )}

          {activeSection === 'customer_accounts' && (
            <CustomerAccountsView
              uid={user.uid}
              profile={profile}
              customers={customers}
              memos={memos}
              payments={payments}
              transactions={transactions}
              initialCustomerId={selectedLedgerCustomerId}
              lang={lang}
              onDataChanged={() => loadBusinessData(user)}
              onOpenMemo={handleOpenMemoById}
              onOpenMemoPreview={(memo, items, fmt) => handleOpenPreview(memo, items, fmt, false)}
              onOpenPaymentReceipt={handleOpenPaymentReceipt}
              onOpenCustomerStatement={handleOpenCustomerStatement}
            />
          )}

          {activeSection === 'payments' && (
            <PaymentsHistoryView
              uid={user.uid}
              profile={profile}
              payments={payments}
              lang={lang}
              onDataChanged={() => loadBusinessData(user)}
              onOpenPaymentReceipt={handleOpenPaymentReceipt}
            />
          )}

          {activeSection === 'transactions' && (
            <TransactionsHistoryView
              profile={profile}
              transactions={transactions}
              lang={lang}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView
              profile={profile}
              customers={customers}
              memos={memos}
              payments={payments}
              lang={lang}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              uid={user.uid}
              profile={profile}
              lang={lang}
              onProfileSaved={(updated) => {
                setProfile(updated);
                setLang(updated.language);
              }}
            />
          )}
        </>
      )}

      {(previewMemo || previewPayment || previewCustomerStatement) && (() => {
        const previewCust = previewPayment
          ? customers.find((c) => c.id === previewPayment.customerId) || null
          : previewMemo
            ? customers.find((c) => c.id === previewMemo.customerId) || null
            : null;
        const computedOtherMemosDue =
          previewOtherMemosDue !== undefined
            ? previewOtherMemosDue
            : previewMemo && previewCust && !previewMemo.isCancelled
              ? Math.max(0, previewCust.outstandingDue - previewMemo.remainingDue)
              : 0;
        return (
          <MemoPreviewModal
            profile={profile}
            memo={previewMemo}
            items={previewItems}
            memoPayments={
              previewMemo
                ? payments.filter(
                    (p) => !p.isReversed && p.allocations?.some((a) => a.memoId === previewMemo.id),
                  )
                : []
            }
            otherMemosDue={computedOtherMemosDue}
            paymentReceipt={previewPayment}
            customerStatement={previewCustomerStatement}
            customer={previewCust}
            initialFormat={previewFormat}
            autoDownload={previewAutoDownload}
            lang={lang}
            onCollectDue={(m) => {
              setPreviewMemo(null);
              setPreviewPayment(null);
              setPreviewCustomerStatement(null);
              setQuickInstallmentMemoId(m.id);
            }}
            onClose={() => {
              setPreviewMemo(null);
              setPreviewPayment(null);
              setPreviewCustomerStatement(null);
              setPreviewOtherMemosDue(undefined);
              setPreviewAutoDownload(false);
            }}
          />
        );
      })()}

      {quickInstallmentMemoId && (() => {
        const targetMemo = memos.find((m) => m.id === quickInstallmentMemoId);
        if (!targetMemo) return null;
        return (
          <MemoInstallmentModal
            uid={user.uid}
            profile={profile}
            memo={targetMemo}
            payments={payments}
            lang={lang}
            onClose={() => setQuickInstallmentMemoId(null)}
            onDataChanged={() => loadBusinessData(user)}
            onOpenMemoPreview={(m, items, fmt) => {
              setQuickInstallmentMemoId(null);
              handleOpenPreview(m, items, fmt, false);
            }}
            onOpenPaymentReceipt={(p) => {
              setQuickInstallmentMemoId(null);
              handleOpenPaymentReceipt(p);
            }}
          />
        );
      })()}
      <OfflineIndicator lang={lang} />
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
}

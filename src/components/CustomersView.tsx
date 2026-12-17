import React, { useMemo, useState } from 'react';
import { BookUser, Edit3, Plus, Search, Trash2, Wallet, X } from 'lucide-react';
import { getT } from '../i18n/translations';
import { createOrUpdateCustomer, deleteEmptyCustomer } from '../services/firestoreService';
import type { AppLanguage, BusinessProfile, Customer } from '../types';
import { formatMoney, roundMoney } from '../utils/money';

interface CustomersViewProps {
  uid: string;
  profile: BusinessProfile;
  customers: Customer[];
  lang: AppLanguage;
  onCustomersChanged: () => Promise<void>;
  onOpenLedger: (customerId: string) => void;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  uid,
  profile,
  customers,
  lang,
  onCustomersChanged,
  onOpenLedger,
}) => {
  const t = getT(lang);
  const isBn = lang === 'bn';
  const currency = profile.defaultCurrency || '৳';
  const [search, setSearch] = useState('');
  const [onlyDue, setOnlyDue] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const dueSummary = useMemo(() => {
    const dueList = customers.filter((c) => c.outstandingDue > 0);
    const totalDue = roundMoney(dueList.reduce((s, c) => s + Number(c.outstandingDue || 0), 0));
    return { count: dueList.length, totalDue };
  }, [customers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (onlyDue && c.outstandingDue <= 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q)
      );
    });
  }, [customers, search, onlyDue]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setAddress('');
    setNotes('');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setAddress(c.address || '');
    setNotes(c.notes || '');
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) {
      setError('Name and phone number are required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await createOrUpdateCustomer(uid, {
        id: editing?.id,
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        notes: notes.trim(),
      });
      await onCustomersChanged();
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Customer) => {
    if (c.memoCount > 0 || c.totalSales > 0 || c.totalPaid > 0) return;
    try {
      await deleteEmptyCustomer(uid, c.id);
      await onCustomersChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete customer.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {t.nav.customers} ({customers.length})
          </h1>
          {dueSummary.count > 0 && (
            <p className="text-xs text-slate-500 mt-0.5">
              {isBn
                ? `বাকি থাকা ক্রেতা: ${dueSummary.count} জন · সর্বমোট পাওনা: `
                : `Customers with Due: ${dueSummary.count} · Total Receivable: `}
              <strong className="font-mono-nums text-rose-700">
                {formatMoney(dueSummary.totalDue, currency)}
              </strong>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>{isBn ? 'নতুন ক্রেতা যোগ করুন' : 'Add Customer'}</span>
        </button>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOnlyDue(false)}
          className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl border cursor-pointer ${
            !onlyDue
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          {isBn ? `সব ক্রেতা (${customers.length})` : `All Customers (${customers.length})`}
        </button>
        <button
          type="button"
          onClick={() => setOnlyDue(true)}
          className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-xl border inline-flex items-center gap-1.5 cursor-pointer ${
            onlyDue
              ? 'bg-rose-600 text-white border-rose-600'
              : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          <span>
            {isBn
              ? `বাকি থাকা ক্রেতা (${dueSummary.count}) · ${formatMoney(dueSummary.totalDue, currency)}`
              : `With Due (${dueSummary.count}) · ${formatMoney(dueSummary.totalDue, currency)}`}
          </span>
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            isBn
              ? 'নাম, মোবাইল বা ঠিকানা দিয়ে ক্রেতা খুঁজুন...'
              : 'Search customer by name, phone, or address...'
          }
          className="w-full min-h-[44px] pl-10 pr-4 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
        />
      </div>

      {/* Table / Cards */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">{t.common.noResults}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">{isBn ? 'ক্রেতা' : 'Customer'}</th>
                  <th className="py-3 px-4">{isBn ? 'মোবাইল' : 'Phone'}</th>
                  <th className="py-3 px-4 text-right">{isBn ? 'মেমো' : 'Memos'}</th>
                  <th className="py-3 px-4 text-right">{isBn ? 'মোট বিক্রি' : 'Total Sales'}</th>
                  <th className="py-3 px-4 text-right">{isBn ? 'মোট জমা' : 'Total Paid'}</th>
                  <th className="py-3 px-4 text-right">{isBn ? 'মোট বাকি' : 'Outstanding Due'}</th>
                  <th className="py-3 px-4 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{c.name}</div>
                      {c.address && <div className="text-xs text-slate-500 truncate max-w-xs">{c.address}</div>}
                    </td>
                    <td className="py-3 px-4 font-mono-nums text-slate-700 whitespace-nowrap">{c.phone}</td>
                    <td className="py-3 px-4 text-right font-mono-nums text-slate-700">{c.memoCount}</td>
                    <td className="py-3 px-4 text-right font-mono-nums text-slate-900">
                      {formatMoney(c.totalSales, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-nums text-emerald-700">
                      {formatMoney(c.totalPaid, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-nums font-semibold text-rose-700">
                      {formatMoney(c.outstandingDue, currency)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenLedger(c.id)}
                          className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer ${
                            c.outstandingDue > 0
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                              : 'text-blue-700 hover:bg-blue-50'
                          }`}
                        >
                          <BookUser className="w-3.5 h-3.5" />
                          <span>{isBn ? 'হিসাব / খাতা' : 'Ledger'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          title={t.common.edit}
                          className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {c.memoCount === 0 && c.totalSales === 0 && c.totalPaid === 0 && (
                          <button
                            type="button"
                            onClick={() => handleDelete(c)}
                            title={t.common.delete}
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Customer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editing ? 'Edit Customer' : 'Add New Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Customer Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[42px] px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phone Number *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[42px] px-3 text-sm font-mono-nums border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full min-h-[42px] px-3 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full p-2.5 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[42px] px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                {t.memo.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {saving ? 'Saving...' : t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

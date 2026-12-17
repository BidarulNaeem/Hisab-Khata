import React, { useEffect, useState } from 'react';
import { CheckCircle2, ImagePlus, Save, Trash2 } from 'lucide-react';
import { getT } from '../i18n/translations';
import { updateBusinessProfile } from '../services/firestoreService';
import type { AppLanguage, BusinessProfile } from '../types';
import { compressLogoToDataUrl } from '../utils/logoImage';

interface SettingsViewProps {
  uid: string;
  profile: BusinessProfile;
  lang: AppLanguage;
  onProfileSaved: (updated: BusinessProfile) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  uid,
  profile,
  lang,
  onProfileSaved,
}) => {
  const t = getT(lang);
  const isBn = lang === 'bn';

  const [form, setForm] = useState<Omit<BusinessProfile, 'ownerId' | 'createdAt' | 'updatedAt'>>({
    businessName: profile.businessName,
    logoDataUrl: profile.logoDataUrl,
    address: profile.address,
    phone: profile.phone,
    email: profile.email,
    signatureName: profile.signatureName,
    invoiceFooter: profile.invoiceFooter,
    termsAndConditions: profile.termsAndConditions,
    defaultCurrency: profile.defaultCurrency,
    defaultDiscountPercent: profile.defaultDiscountPercent,
    defaultGstPercent: profile.defaultGstPercent,
    invoicePrefix: profile.invoicePrefix,
    language: profile.language,
  });

  useEffect(() => {
    setForm({
      businessName: profile.businessName,
      logoDataUrl: profile.logoDataUrl,
      address: profile.address,
      phone: profile.phone,
      email: profile.email,
      signatureName: profile.signatureName,
      invoiceFooter: profile.invoiceFooter,
      termsAndConditions: profile.termsAndConditions,
      defaultCurrency: profile.defaultCurrency,
      defaultDiscountPercent: profile.defaultDiscountPercent,
      defaultGstPercent: profile.defaultGstPercent,
      invoicePrefix: profile.invoicePrefix,
      language: profile.language,
    });
  }, [profile]);

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressLogoToDataUrl(file);
      setForm((prev) => ({ ...prev, logoDataUrl: dataUrl }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process logo image');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setSavedMsg('');
    setError('');
    try {
      await updateBusinessProfile(uid, form);
      onProfileSaved({ ...profile, ...form });
      setSavedMsg(
        isBn
          ? 'প্রতিষ্ঠানের নাম, লোগো ও প্রোফাইল তথ্য সফলভাবে সংরক্ষণ করা হয়েছে।'
          : 'Business profile, name, and logo saved to Cloud Firestore.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          {t.nav.settings}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          {isBn
            ? 'আপনার প্রতিষ্ঠানের নাম, লোগো, ঠিকানা ও মেমো সেটিংস পরিবর্তন করুন। এটি প্রতিটি মেমোর উপরে প্রদর্শিত হবে।'
            : 'Customize your business name, logo, address, and invoice defaults. Displayed at the top of every memo.'}
        </p>
      </div>

      {/* Live Memo Header Preview */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div className="text-xs font-semibold text-slate-500 mb-3">
          {isBn ? 'মেমোর উপরের প্রিভিউ' : 'Live Memo Header Preview'}
        </div>
        <div className="border-b-2 border-slate-900 pb-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {form.logoDataUrl ? (
              <img
                src={form.logoDataUrl}
                alt={form.businessName}
                className="max-w-[120px] h-14 object-contain shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-lg bg-slate-100 border border-dashed border-slate-300 flex items-center justify-center text-[11px] text-slate-400 shrink-0">
                Logo
              </div>
            )}
            <div className="min-w-0">
              <div className="text-lg font-bold text-slate-900 truncate">
                {form.businessName || (isBn ? 'প্রতিষ্ঠানের নাম' : 'Business Name')}
              </div>
              {form.address && <div className="text-xs text-slate-600 truncate">{form.address}</div>}
              {(form.phone || form.email) && (
                <div className="text-xs text-slate-600 font-mono-nums truncate">
                  {form.phone && `Tel: ${form.phone}`}
                  {form.phone && form.email && ' · '}
                  {form.email}
                </div>
              )}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-lg font-bold tracking-wider uppercase text-slate-900">INVOICE</div>
            <div className="text-xs font-mono-nums text-slate-500">{form.invoicePrefix}000001</div>
          </div>
        </div>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        {/* Logo Upload */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-slate-200">
          <div className="w-24 h-20 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0 p-1">
            {form.logoDataUrl ? (
              <img
                src={form.logoDataUrl}
                alt="Business Logo"
                className="w-full h-full object-contain"
              />
            ) : (
              <span className="text-xs text-slate-400">{isBn ? 'লোগো নেই' : 'No Logo'}</span>
            )}
          </div>
          <div className="space-y-2">
            <div className="text-sm font-semibold text-slate-900">
              {isBn ? 'প্রতিষ্ঠানের লোগো' : 'Business Logo'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="min-h-[40px] px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                <span>{isBn ? 'লোগো আপলোড করুন' : 'Upload Logo'}</span>
                <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
              </label>
              {form.logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, logoDataUrl: '' }))}
                  className="min-h-[40px] px-3 py-2 text-xs font-medium text-rose-600 border border-rose-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isBn ? 'মুছুন' : 'Remove'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'প্রতিষ্ঠানের নাম *' : 'Business Name *'}
            </label>
            <input
              type="text"
              required
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              className="w-full min-h-[42px] px-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'মোবাইল নম্বর' : 'Phone Number'}
            </label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full min-h-[42px] px-3 text-sm font-mono-nums border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'ইমেইল (ঐচ্ছিক)' : 'Email (Optional)'}
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full min-h-[42px] px-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'স্বাক্ষরকারীর নাম' : 'Signature Name'}
            </label>
            <input
              type="text"
              value={form.signatureName}
              onChange={(e) => setForm({ ...form, signatureName: e.target.value })}
              className="w-full min-h-[42px] px-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'প্রতিষ্ঠানের ঠিকানা' : 'Shop / Business Address'}
            </label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full min-h-[42px] px-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'মুদ্রা (Currency)' : 'Default Currency'}
            </label>
            <input
              type="text"
              required
              value={form.defaultCurrency}
              onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value })}
              className="w-full min-h-[42px] px-3 text-sm font-mono-nums border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'মেমো প্রিফিক্স' : 'Invoice Prefix'}
            </label>
            <input
              type="text"
              required
              value={form.invoicePrefix}
              onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
              className="w-full min-h-[42px] px-3 text-sm font-mono-nums border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'ডিফল্ট ছাড় (%)' : 'Default Discount (%)'}
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="any"
              value={form.defaultDiscountPercent}
              onChange={(e) =>
                setForm({ ...form, defaultDiscountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })
              }
              className="w-full min-h-[42px] px-3 text-sm font-mono-nums border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'ডিফল্ট ভ্যাট / জিএসটি (%)' : 'Default GST / VAT (%)'}
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="any"
              value={form.defaultGstPercent}
              onChange={(e) =>
                setForm({ ...form, defaultGstPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })
              }
              className="w-full min-h-[42px] px-3 text-sm font-mono-nums border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'ডিফল্ট ভাষা' : 'Default Language'}
            </label>
            <select
              value={form.language}
              onChange={(e) => setForm({ ...form, language: e.target.value === 'bn' ? 'bn' : 'en' })}
              className="w-full min-h-[42px] px-3 text-sm border border-slate-200 rounded-lg"
            >
              <option value="en">English</option>
              <option value="bn">বাংলা (Bengali)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'মেমো ফুটার নোট' : 'Invoice Footer Text'}
            </label>
            <input
              type="text"
              value={form.invoiceFooter}
              onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
              className="w-full min-h-[42px] px-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {isBn ? 'শর্তাবলী (Terms & Conditions)' : 'Terms and Conditions'}
            </label>
            <textarea
              rows={3}
              value={form.termsAndConditions}
              onChange={(e) => setForm({ ...form, termsAndConditions: e.target.value })}
              className="w-full p-3 text-sm border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? (isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : t.common.save}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

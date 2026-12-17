import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { BookOpenCheck, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { getT } from '../i18n/translations';
import type { AppLanguage } from '../types';

interface AuthGateProps {
  lang: AppLanguage;
  onToggleLang: (lang: AppLanguage) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ lang, onToggleLang }) => {
  const t = getT(lang);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      setError(msg);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between py-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center">
            <BookOpenCheck className="w-5 h-5" />
          </div>
          <span className="text-lg font-bold text-slate-900 tracking-tight whitespace-nowrap">
            {t.appName}
          </span>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
          <button
            type="button"
            onClick={() => onToggleLang('en')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              lang === 'en' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => onToggleLang('bn')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              lang === 'bn' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            বাংলা
          </button>
        </div>
      </div>

      <main className="max-w-md w-full mx-auto my-auto bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-5">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight mb-2 text-balance">
          {t.auth.title}
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed mb-6">
          {t.auth.subtitle}
        </p>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="w-full min-h-[48px] px-4 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-3 transition-colors cursor-pointer"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
            />
          </svg>
          <span>{loading ? t.auth.signingIn : t.auth.signInGoogle}</span>
        </button>

        <p className="mt-5 text-xs text-slate-500 leading-relaxed">
          {t.auth.isolatedNote}
        </p>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-400 py-2">
        BDT (৳) · Asia/Dhaka · English &amp; বাংলা
      </footer>
    </div>
  );
};

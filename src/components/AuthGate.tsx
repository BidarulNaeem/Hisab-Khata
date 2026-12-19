import React, { useEffect, useRef, useState } from 'react';
import {
  applyActionCode,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import {
  BookOpenCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Store,
  UserRound,
} from 'lucide-react';
import { auth, firebaseProjectId } from '../firebase';
import { getT } from '../i18n/translations';
import type { AppLanguage } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  lang: AppLanguage;
  onToggleLang: (lang: AppLanguage) => void;
  unverifiedUser?: User | null;
  onPendingProfile?: (info: { businessName: string; ownerName: string }) => void;
  onEmailVerified?: (verifiedUser: User) => void;
}

type AuthMode = 'signup' | 'signin' | 'reset';

function mapAuthError(err: unknown, lang: AppLanguage): { message: string; showProviderHelp: boolean } {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';

  if (code === 'auth/operation-not-allowed') {
    return {
      showProviderHelp: true,
      message:
        lang === 'bn'
          ? 'Firebase Console-এ Email/Password লগইন এখনো চালু করা হয়নি। নিচের লিংকে গিয়ে Authentication → Sign-in method → Email/Password → Enable চালু করুন।'
          : 'Email/Password sign-in is not enabled yet in Firebase Console. Open the link below and enable Email/Password under Authentication → Sign-in method.',
    };
  }
  if (code === 'auth/email-already-in-use') {
    return {
      showProviderHelp: false,
      message:
        lang === 'bn'
          ? 'এই ইমেইল দিয়ে আগে থেকেই অ্যাকাউন্ট খোলা আছে। অনুগ্রহ করে সাইন ইন করুন।'
          : 'An account with this email already exists. Please sign in instead.',
    };
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return {
      showProviderHelp: false,
      message:
        lang === 'bn'
          ? 'ইমেইল বা পাসওয়ার্ড সঠিক নয়। আবার চেষ্টা করুন।'
          : 'Invalid email or password. Please check and try again.',
    };
  }
  if (code === 'auth/weak-password') {
    return {
      showProviderHelp: false,
      message:
        lang === 'bn'
          ? 'পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।'
          : 'Password must be at least 6 characters long.',
    };
  }
  if (code === 'auth/invalid-email') {
    return {
      showProviderHelp: false,
      message:
        lang === 'bn'
          ? 'অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা লিখুন।'
          : 'Please enter a valid email address.',
    };
  }
  if (code === 'auth/too-many-requests') {
    return {
      showProviderHelp: false,
      message:
        lang === 'bn'
          ? 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।'
          : 'Too many attempts. Please wait a moment and try again.',
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      showProviderHelp: false,
      message:
        lang === 'bn'
          ? 'ইন্টারনেট সংযোগে সমস্যা হচ্ছে। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'
          : 'Network error. Please check your internet connection and try again.',
    };
  }

  return {
    showProviderHelp: false,
    message:
      err instanceof Error && err.message
        ? err.message
        : lang === 'bn'
          ? 'সাইন ইন / সাইন আপ ব্যর্থ হয়েছে।'
          : 'Authentication failed. Please try again.',
  };
}

async function sendVerificationSafe(user: User): Promise<void> {
  const continueUrl = typeof window !== 'undefined' ? `${window.location.origin}/` : '';
  if (continueUrl) {
    try {
      await sendEmailVerification(user, { url: continueUrl, handleCodeInApp: false });
      return;
    } catch {
      // Fallback if the current preview domain is not yet in Firebase Authorized Domains
    }
  }
  await sendEmailVerification(user);
}

async function sendResetSafe(targetEmail: string): Promise<void> {
  const continueUrl = typeof window !== 'undefined' ? `${window.location.origin}/` : '';
  if (continueUrl) {
    try {
      await sendPasswordResetEmail(auth, targetEmail, { url: continueUrl, handleCodeInApp: false });
      return;
    } catch {
      // Fallback if the current preview domain is not yet in Firebase Authorized Domains
    }
  }
  await sendPasswordResetEmail(auth, targetEmail);
}

export const AuthGate: React.FC<AuthGateProps> = ({
  lang,
  onToggleLang,
  unverifiedUser = null,
  onPendingProfile,
  onEmailVerified,
}) => {
  const t = getT(lang);
  const [mode, setMode] = useState<AuthMode>('signup');
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showProviderHelp, setShowProviderHelp] = useState(false);
  const [notice, setNotice] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // In-app Firebase email action handler (?mode=verifyEmail|resetPassword&oobCode=...)
  const [actionState, setActionState] = useState<
    | null
    | { type: 'verifying' }
    | { type: 'verified' }
    | { type: 'action_error'; message: string }
    | { type: 'reset_form'; oobCode: string; email: string }
  >(null);
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const actionHandledRef = useRef(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((prev) => prev - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (actionHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const actionMode = params.get('mode');
    const oobCode = params.get('oobCode');
    if (!actionMode || !oobCode) return;
    actionHandledRef.current = true;

    const clearUrl = () => {
      window.history.replaceState({}, '', window.location.pathname);
    };

    if (actionMode === 'verifyEmail') {
      setActionState({ type: 'verifying' });
      applyActionCode(auth, oobCode)
        .then(async () => {
          clearUrl();
          if (auth.currentUser) {
            await auth.currentUser.reload();
            if (auth.currentUser.emailVerified) {
              await auth.currentUser.getIdToken(true);
              onEmailVerified?.(auth.currentUser);
              return;
            }
          }
          setActionState({ type: 'verified' });
        })
        .catch(() => {
          clearUrl();
          setActionState({
            type: 'action_error',
            message:
              lang === 'bn'
                ? 'ভেরিফিকেশন লিংকটির মেয়াদ শেষ হয়েছে অথবা আগে থেকেই ব্যবহার করা হয়েছে।'
                : 'This verification link is invalid or has already been used.',
          });
        });
    } else if (actionMode === 'resetPassword') {
      setActionState({ type: 'verifying' });
      verifyPasswordResetCode(auth, oobCode)
        .then((resetEmail) => {
          setActionState({ type: 'reset_form', oobCode, email: resetEmail });
        })
        .catch(() => {
          clearUrl();
          setActionState({
            type: 'action_error',
            message:
              lang === 'bn'
                ? 'পাসওয়ার্ড রিসেট লিংকটির মেয়াদ শেষ হয়ে গেছে। নতুন করে লিংক পাঠান।'
                : 'This password reset link is invalid or has expired. Please request a new one.',
          });
        });
    }
  }, [lang, onEmailVerified]);

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionState?.type !== 'reset_form') return;
    setError('');
    if (newResetPassword.length < 6) {
      setError(
        lang === 'bn'
          ? 'নতুন পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।'
          : 'New password must be at least 6 characters.',
      );
      return;
    }
    if (newResetPassword !== confirmResetPassword) {
      setError(lang === 'bn' ? 'দুটি পাসওয়ার্ড মেলেনি।' : 'Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await confirmPasswordReset(auth, actionState.oobCode, newResetPassword);
      window.history.replaceState({}, '', window.location.pathname);
      setNewResetPassword('');
      setConfirmResetPassword('');
      setActionState(null);
      setMode('signin');
      setNotice(
        lang === 'bn'
          ? 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে। এখন নতুন পাসওয়ার্ড দিয়ে সাইন ইন করুন।'
          : 'Password updated successfully. Please sign in with your new password.',
      );
    } catch (err) {
      const mapped = mapAuthError(err, lang);
      setError(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const providersUrl = firebaseProjectId
    ? `https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`
    : 'https://console.firebase.google.com/';

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setActionState(null);
    setError('');
    setNotice('');
    setShowProviderHelp(false);
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setShowProviderHelp(false);

    const cleanShop = businessName.trim().slice(0, 120);
    const cleanOwner = ownerName.trim().slice(0, 100);
    const cleanEmail = email.trim();

    if (!cleanShop) {
      setError(
        lang === 'bn'
          ? 'অনুগ্রহ করে আপনার দোকান বা প্রতিষ্ঠানের নাম লিখুন।'
          : 'Please enter your shop or business name.',
      );
      return;
    }
    if (!cleanEmail) {
      setError(lang === 'bn' ? 'ইমেইল ঠিকানা লিখুন।' : 'Please enter your email address.');
      return;
    }
    if (password.length < 6) {
      setError(
        lang === 'bn'
          ? 'পাসওয়ার্ড অন্তত ৬ অক্ষরের হতে হবে।'
          : 'Password must be at least 6 characters.',
      );
      return;
    }
    if (password !== confirmPassword) {
      setError(
        lang === 'bn'
          ? 'দুটি পাসওয়ার্ড মেলেনি।'
          : 'Passwords do not match.',
      );
      return;
    }

    setLoading(true);
    try {
      onPendingProfile?.({ businessName: cleanShop, ownerName: cleanOwner });
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      const displayName = cleanOwner || cleanShop;
      await updateProfile(cred.user, { displayName });
      try {
        await sendVerificationSafe(cred.user);
        setNotice(t.auth.verificationSent);
        setResendCooldown(60);
      } catch {
        // User can retry from verification screen
      }
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      onPendingProfile?.({ businessName: '', ownerName: '' });
      const mapped = mapAuthError(err, lang);
      setError(mapped.message);
      setShowProviderHelp(mapped.showProviderHelp);
    } finally {
      setLoading(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setShowProviderHelp(false);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError(
        lang === 'bn'
          ? 'ইমেইল এবং পাসওয়ার্ড দিন।'
          : 'Please enter your email and password.',
      );
      return;
    }

    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      setPassword('');
      if (cred.user.emailVerified) {
        onEmailVerified?.(cred.user);
      }
    } catch (err) {
      const mapped = mapAuthError(err, lang);
      setError(mapped.message);
      setShowProviderHelp(mapped.showProviderHelp);
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setShowProviderHelp(false);

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError(lang === 'bn' ? 'ইমেইল ঠিকানা লিখুন।' : 'Please enter your email address.');
      return;
    }

    setLoading(true);
    try {
      await sendResetSafe(cleanEmail);
      setNotice(t.auth.resetSent);
    } catch (err) {
      const mapped = mapAuthError(err, lang);
      setError(mapped.message);
      setShowProviderHelp(mapped.showProviderHelp);
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!unverifiedUser) return;
    setLoading(true);
    setError('');
    setNotice('');
    try {
      await unverifiedUser.reload();
      if (auth.currentUser?.emailVerified) {
        await auth.currentUser.getIdToken(true);
        onEmailVerified?.(auth.currentUser);
      } else {
        setError(t.auth.notVerifiedYet);
      }
    } catch (err) {
      const mapped = mapAuthError(err, lang);
      setError(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedUser || resendCooldown > 0) return;
    setLoading(true);
    setError('');
    setNotice('');
    try {
      await sendVerificationSafe(unverifiedUser);
      setNotice(t.auth.verificationSent);
      setResendCooldown(60);
    } catch (err) {
      const mapped = mapAuthError(err, lang);
      setError(mapped.message);
    } finally {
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

        <div className="flex items-center gap-2">
          <PWAInstallButton lang={lang} variant="header" />
          <div className="flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-lg">
          <button
            type="button"
            onClick={() => onToggleLang('en')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              lang === 'en' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => onToggleLang('bn')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              lang === 'bn' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            বাংলা
          </button>
        </div>
        </div>
      </div>

      <main className="max-w-md w-full mx-auto my-6 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs">
        {actionState?.type === 'verifying' ? (
          <div className="py-8 text-center space-y-3">
            <RefreshCw className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              {lang === 'bn' ? 'আপনার লিংক যাচাই করা হচ্ছে...' : 'Verifying your link...'}
            </p>
          </div>
        ) : actionState?.type === 'verified' ? (
          <div className="space-y-4">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              {lang === 'bn' ? 'ইমেইল ভেরিফিকেশন সফল!' : 'Email Verified!'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {lang === 'bn'
                ? 'আপনার HisabKhata অ্যাকাউন্ট এখন চালু হয়েছে। প্রবেশ করতে সাইন ইন করুন।'
                : 'Your HisabKhata account is now verified. Sign in to access your business ledger.'}
            </p>
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className="w-full min-h-[44px] px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              {t.auth.signIn}
            </button>
          </div>
        ) : actionState?.type === 'action_error' ? (
          <div className="space-y-4">
            <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <KeyRound className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              {lang === 'bn' ? 'লিংকটি কার্যকর নয়' : 'Link Invalid or Expired'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">{actionState.message}</p>
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className="w-full min-h-[44px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              {t.auth.backToSignIn}
            </button>
          </div>
        ) : actionState?.type === 'reset_form' ? (
          <form onSubmit={handleConfirmPasswordReset} className="space-y-3.5" noValidate>
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2">
              <KeyRound className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              {lang === 'bn' ? 'নতুন পাসওয়ার্ড সেট করুন' : 'Set New Password'}
            </h1>
            <p className="text-xs text-slate-500 break-all">{actionState.email}</p>

            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn' ? 'নতুন পাসওয়ার্ড' : 'New Password'}
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={newResetPassword}
                onChange={(e) => setNewResetPassword(e.target.value)}
                minLength={6}
                placeholder={t.auth.passwordPlaceholder}
                required
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.auth.confirmPassword}
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmResetPassword}
                onChange={(e) => setConfirmResetPassword(e.target.value)}
                minLength={6}
                placeholder={t.auth.confirmPasswordPlaceholder}
                required
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl cursor-pointer"
            >
              {loading
                ? lang === 'bn'
                  ? 'পরিবর্তন হচ্ছে...'
                  : 'Updating...'
                : lang === 'bn'
                  ? 'পাসওয়ার্ড সেভ করুন'
                  : 'Update Password'}
            </button>
          </form>
        ) : unverifiedUser ? (
          <div>
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-4">
              <MailCheck className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight mb-2">
              {t.auth.verifyTitle}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed mb-3">
              {t.auth.verifySubtitle}
            </p>
            <div className="mb-5 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 break-all">
              {unverifiedUser.email}
            </div>

            {notice && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleCheckVerification}
                disabled={loading}
                className="w-full min-h-[44px] px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span>{loading ? t.auth.checkingVerification : t.auth.checkVerification}</span>
              </button>

              <button
                type="button"
                onClick={handleResendVerification}
                disabled={loading || resendCooldown > 0}
                className="w-full min-h-[42px] px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                {resendCooldown > 0
                  ? `${t.auth.resendVerification} (${resendCooldown}s)`
                  : t.auth.resendVerification}
              </button>

              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full min-h-[40px] px-4 py-2 text-slate-600 hover:text-slate-900 text-xs font-medium rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.auth.signOut}</span>
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
              {mode === 'reset' ? <KeyRound className="w-6 h-6" /> : <ShieldCheck className="w-6 h-6" />}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mb-1.5 text-balance">
              {mode === 'reset' ? t.auth.resetTitle : t.auth.title}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed mb-5">
              {mode === 'reset' ? t.auth.resetSubtitle : t.auth.subtitle}
            </p>

            {mode !== 'reset' && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl mb-5">
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.auth.tabSignUp}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className={`min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    mode === 'signin'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.auth.tabSignIn}
                </button>
              </div>
            )}

            {notice && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 space-y-2">
                <p>{error}</p>
                {showProviderHelp && (
                  <a
                    href={providersUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline"
                  >
                    <span>
                      {lang === 'bn'
                        ? 'Firebase Authentication সেটিংস খুলুন'
                        : 'Open Firebase Authentication Settings'}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            {mode === 'signup' && (
              <form onSubmit={handleSignUp} className="space-y-3.5" noValidate>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.auth.businessName} <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Store className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      maxLength={120}
                      placeholder={t.auth.businessNamePlaceholder}
                      required
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.auth.ownerName}
                  </label>
                  <div className="relative">
                    <UserRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      maxLength={100}
                      placeholder={t.auth.ownerNamePlaceholder}
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.auth.email} <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      maxLength={120}
                      placeholder={t.auth.emailPlaceholder}
                      required
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.auth.password} <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="new-password"
                      minLength={6}
                      placeholder={t.auth.passwordPlaceholder}
                      required
                      className="w-full min-h-[42px] pl-9 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.auth.confirmPassword} <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      minLength={6}
                      placeholder={t.auth.confirmPasswordPlaceholder}
                      required
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] mt-1 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  {loading ? t.auth.creatingAccount : t.auth.createAccount}
                </button>

                <p className="text-center text-xs text-slate-600 pt-1">
                  {t.auth.haveAccount}{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className="font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    {t.auth.tabSignIn}
                  </button>
                </p>
              </form>
            )}

            {mode === 'signin' && (
              <form onSubmit={handleSignIn} className="space-y-3.5" noValidate>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.auth.email}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      maxLength={120}
                      placeholder={t.auth.emailPlaceholder}
                      required
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      {t.auth.password}
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-xs font-medium text-blue-600 hover:underline cursor-pointer"
                    >
                      {t.auth.forgotPassword}
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      placeholder={t.auth.passwordPlaceholder}
                      required
                      className="w-full min-h-[42px] pl-9 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] mt-1 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  {loading ? t.auth.signingIn : t.auth.signIn}
                </button>

                <p className="text-center text-xs text-slate-600 pt-1">
                  {t.auth.noAccount}{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="font-semibold text-blue-600 hover:underline cursor-pointer"
                  >
                    {t.auth.tabSignUp}
                  </button>
                </p>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleResetPassword} className="space-y-3.5" noValidate>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t.auth.email}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      maxLength={120}
                      placeholder={t.auth.emailPlaceholder}
                      required
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[46px] px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  {loading ? t.auth.sendingReset : t.auth.sendResetLink}
                </button>

                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="w-full min-h-[38px] text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  {t.auth.backToSignIn}
                </button>
              </form>
            )}
          </div>
        )}

        <p className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500 leading-relaxed text-center">
          {t.auth.isolatedNote}
        </p>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-400 py-2">
        BDT (৳) · Asia/Dhaka · English &amp; বাংলা
      </footer>
    </div>
  );
};

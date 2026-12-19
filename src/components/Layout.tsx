import React, { useState } from 'react';
import {
  LayoutDashboard,
  FilePlus2,
  Files,
  Users,
  BookUser,
  Wallet,
  ArrowLeftRight,
  BarChart3,
  Settings,
  Menu,
  X,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import type { AppLanguage, BusinessProfile, NavSection } from '../types';
import { getT } from '../i18n/translations';
import { PWAInstallButton } from './PWAInstallButton';

interface LayoutProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  profile: BusinessProfile;
  lang: AppLanguage;
  onToggleLang: (lang: AppLanguage) => void;
  onSignOut: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  userEmail?: string | null;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeSection,
  onNavigate,
  profile,
  lang,
  onToggleLang,
  onSignOut,
  onRefresh,
  refreshing,
  userEmail,
  children,
}) => {
  const t = getT(lang);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: { id: NavSection; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'create_memo', label: t.nav.create_memo, icon: FilePlus2 },
    { id: 'all_memos', label: t.nav.all_memos, icon: Files },
    { id: 'customers', label: t.nav.customers, icon: Users },
    { id: 'customer_accounts', label: t.nav.customer_accounts, icon: BookUser },
    { id: 'payments', label: t.nav.payments, icon: Wallet },
    { id: 'transactions', label: t.nav.transactions, icon: ArrowLeftRight },
    { id: 'reports', label: t.nav.reports, icon: BarChart3 },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  const mobileTabs: { id: NavSection; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'create_memo', label: t.nav.create_memo, icon: FilePlus2 },
    { id: 'all_memos', label: t.nav.all_memos, icon: Files },
    { id: 'customer_accounts', label: t.nav.customer_accounts, icon: BookUser },
  ];

  const activeTitle = navItems.find((n) => n.id === activeSection)?.label || t.appName;

  const handleMobileNav = (id: NavSection) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar (240px) */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          title={t.nav.settings}
          className="h-16 px-5 flex items-center gap-3 border-b border-slate-200 shrink-0 text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          {profile.logoDataUrl ? (
            <img
              src={profile.logoDataUrl}
              alt={profile.businessName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-contain border border-slate-200 bg-white shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
              {(profile.businessName || 'H').slice(0, 1).toUpperCase()}
            </div>
          )}
          <span className="font-bold text-slate-900 text-sm truncate">{profile.businessName || t.appName}</span>
        </button>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full min-h-[42px] px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-2.5 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('bn')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                lang === 'bn' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              বাংলা
            </button>
          </div>
          <div className="flex items-center justify-between px-1">
            <span className="text-xs text-slate-500 truncate max-w-[150px]" title={userEmail || ''}>
              {userEmail || ''}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              title={t.auth.signOut}
              className="p-2 text-slate-500 hover:text-red-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Compact Top Bar */}
        <header className="no-print sticky top-0 z-20 h-13 lg:h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-sm lg:text-base font-semibold text-slate-900 truncate">
              {activeTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton lang={lang} variant="header" />
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              title="Refresh data"
              className="min-h-[40px] min-w-[40px] px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-blue-600' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('create_memo')}
              className="min-h-[40px] px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-medium rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>{t.dashboard.newMemoBtn}</span>
            </button>
          </div>
        </header>

        {/* Scrollable Page Viewport */}
        <main className="flex-1 p-4 lg:p-8 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Compact Bottom Tab Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 h-15"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleMobileNav(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors cursor-pointer ${
                active ? 'text-blue-600' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors cursor-pointer ${
            mobileMenuOpen ? 'text-blue-600' : 'text-slate-500'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] font-medium">{t.nav.more}</span>
        </button>
      </nav>

      {/* Mobile More Drawer */}
      {mobileMenuOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end">
          <div className="w-full bg-white rounded-t-2xl p-4 pb-8 max-h-[82vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
              <span className="font-semibold text-slate-900">{profile.businessName || t.appName}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-4">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleMobileNav(item.id)}
                    className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 text-sm font-medium ${
                      active
                        ? 'border-blue-200 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mb-3">
              <PWAInstallButton lang={lang} variant="full" />
            </div>

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-200">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => onToggleLang('en')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                    lang === 'en' ? 'bg-white text-slate-900' : 'text-slate-600'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLang('bn')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                    lang === 'bn' ? 'bg-white text-slate-900' : 'text-slate-600'
                  }`}
                >
                  বাংলা
                </button>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[44px] px-4 py-2 text-xs font-medium text-red-600 border border-red-200 rounded-lg flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>{t.auth.signOut}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

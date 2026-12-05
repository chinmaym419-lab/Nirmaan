import React, { useEffect, useState } from 'react';
import {
  Bell,
  Camera,
  FileText,
  Home,
  IndianRupee,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  Scale,
  Settings,
  Shield,
  Sparkles,
  User,
  Wrench,
  X,
} from 'lucide-react';
import {
  DISCLAIMER_TEXT,
  LANGUAGE_OPTIONS,
  localizeDynamicText,
  t,
  type LanguageCode,
} from '../lib/i18n.ts';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  state: string;
  city: string;
  language: LanguageCode;
  role: 'tenant' | 'admin';
  onboardingDone: boolean;
  firstGoal: 'review' | 'evidence' | 'rent';
  notifyRent3d: boolean;
  notifyRentDue: boolean;
  notifyExpiryDays: number;
}

export interface ReminderItem {
  id: string;
  type: string;
  title: string;
  body: string;
  linkPath: string;
  remindOn: string;
  isRead: boolean;
  isDemo: boolean;
  createdAt: string;
}

export function RiskChip({
  severity,
  lang = 'en',
  count,
}: {
  severity: 'High' | 'Medium' | 'Low' | string;
  lang?: LanguageCode;
  count?: number;
}) {
  const styles =
    severity === 'High'
      ? 'bg-[#C0392B]/10 text-[#C0392B] border-[#C0392B]/30'
      : severity === 'Medium'
        ? 'bg-[#E67E22]/12 text-[#B85D0E] border-[#E67E22]/35'
        : 'bg-[#5B6B7B]/12 text-[#3F4E5E] border-[#5B6B7B]/30';

  const label =
    severity === 'High'
      ? t(lang, 'riskHigh')
      : severity === 'Medium'
        ? t(lang, 'riskMedium')
        : t(lang, 'riskLow');

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-sm font-semibold whitespace-nowrap shrink-0 tabular-nums ${styles}`}
    >
      {count !== undefined ? `${count} ` : ''}
      {label}
    </span>
  );
}

export function LanguageSwitcher({
  language,
  onChange,
  compact = false,
}: {
  language: LanguageCode;
  onChange: (lang: LanguageCode) => void;
  compact?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Choose language"
      className="inline-flex items-center rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-0.5 shrink-0"
    >
      {LANGUAGE_OPTIONS.map((opt) => {
        const active = language === opt.code;
        const shortLabel =
          opt.code === 'en' ? 'EN' : opt.code === 'kn' ? 'ಕ' : 'हि';
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => onChange(opt.code)}
            aria-pressed={active}
            aria-label={opt.nativeLabel}
            title={opt.nativeLabel}
            className={`px-2 sm:px-2.5 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-[#0B2545] text-white'
                : 'text-[#0B2545] hover:bg-white'
            }`}
          >
            {compact ? (
              <>
                <span className="sm:hidden">{shortLabel}</span>
                <span className="hidden sm:inline">{opt.nativeLabel}</span>
              </>
            ) : (
              opt.nativeLabel
            )}
          </button>
        );
      })}
    </div>
  );
}

export function GoogleSignInButton({
  onClick,
  disabled,
  label = 'Sign in with Google',
}: {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="w-full min-h-[44px] flex items-center justify-center gap-3 px-4 py-2.5 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] font-medium text-base hover:bg-[#F3F6F9] transition-colors disabled:opacity-60 cursor-pointer"
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 48 48"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      <span>{label}</span>
    </button>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  busyLabel = 'Working...',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  busyLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B2545]/50 p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-[#D9E2EC] bg-white p-6">
        <h2 id="confirm-modal-title" className="text-xl font-semibold text-[#0B2545]">
          {title}
        </h2>
        <p className="mt-3 text-base text-[#52637A] leading-relaxed">{message}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] font-medium hover:bg-[#F3F6F9] cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`min-h-[44px] px-5 py-2 rounded-lg font-medium text-white cursor-pointer disabled:opacity-60 ${
              destructive
                ? 'bg-[#C0392B] hover:bg-[#A63125]'
                : 'bg-[#0FA3A3] hover:bg-[#0B8282]'
            }`}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function DisclaimerFooter({ language }: { language: LanguageCode }) {
  return (
    <footer className="mt-10 border-t border-[#D9E2EC] bg-white px-4 py-4 text-sm text-[#52637A]">
      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <p>{DISCLAIMER_TEXT[language]}</p>
        <p className="whitespace-nowrap shrink-0 text-[#52637A]">
          {t(language, 'footerPrototype')}
        </p>
      </div>
    </footer>
  );
}

export function AppShell({
  route,
  pageTitle,
  profile,
  language,
  onLanguageChange,
  onNavigate,
  onLogout,
  reminders,
  onMarkReminderRead,
  onMarkAllRead,
  toast,
  onDismissToast,
  children,
}: {
  route: string;
  pageTitle: string;
  profile: UserProfile;
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  reminders: ReminderItem[];
  onMarkReminderRead: (id: string, linkPath: string) => void;
  onMarkAllRead: () => void;
  toast: string | null;
  onDismissToast?: () => void;
  children: React.ReactNode;
}) {
  const [bellOpen, setBellOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!bellOpen && !profileMenuOpen && !moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setBellOpen(false);
        setProfileMenuOpen(false);
        setMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bellOpen, profileMenuOpen, moreOpen]);

  const unreadCount = reminders.filter((r) => !r.isRead).length;

  const navItems = [
    { path: '/dashboard', label: t(language, 'navDashboard'), icon: Home },
    { path: '/agreements', label: t(language, 'navAgreements'), icon: FileText },
    { path: '/negotiation', label: t(language, 'navNegotiation'), icon: MessageSquare },
    { path: '/evidence', label: t(language, 'navEvidence'), icon: Camera },
    { path: '/rent', label: t(language, 'navRent'), icon: IndianRupee },
    { path: '/complaints', label: t(language, 'navComplaints'), icon: Wrench },
    { path: '/ask', label: t(language, 'navAskAi'), icon: Sparkles },
  ];

  const isActive = (path: string) =>
    route === path || (path !== '/dashboard' && route.startsWith(path));

  return (
    <div className="min-h-screen flex bg-[#F3F6F9] text-[#0B2545]">
      {/* Desktop Left Sidebar (240px Navy) */}
      <aside className="hidden md:flex md:flex-col md:w-60 md:fixed md:inset-y-0 bg-[#0B2545] text-white shrink-0 z-30">
        <div className="px-5 py-5 border-b border-white/10">
          <button
            type="button"
            onClick={() => onNavigate('/dashboard')}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <Shield className="w-6 h-6 text-[#0FA3A3] shrink-0" />
            <span className="text-xl font-bold tracking-tight text-white whitespace-nowrap">
              {t(language, 'brandName')}
            </span>
          </button>
          <p className="mt-1 text-sm text-white/75">{t(language, 'brandTag')}</p>
        </div>

        <nav aria-label="Main navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.path);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => onNavigate(item.path)}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-base font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0FA3A3] text-white'
                    : 'text-white/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          {profile.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('/admin/legal')}
              aria-current={isActive('/admin/legal') ? 'page' : undefined}
              className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-base font-medium transition-colors cursor-pointer ${
                isActive('/admin/legal')
                  ? 'bg-[#0FA3A3] text-white'
                  : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Scale className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t(language, 'navLegalAdmin')}</span>
            </button>
          )}
        </nav>

        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={() => onNavigate('/settings')}
            aria-current={isActive('/settings') ? 'page' : undefined}
            className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-base font-medium transition-colors cursor-pointer ${
              isActive('/settings')
                ? 'bg-[#0FA3A3] text-white'
                : 'text-white/85 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Settings className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t(language, 'navSettings')}</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 md:pl-60">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 bg-white border-b border-[#D9E2EC] px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Shield className="w-5 h-5 text-[#0FA3A3] md:hidden shrink-0" />
            <span className="md:hidden text-base font-bold tracking-tight text-[#0B2545] whitespace-nowrap">
              {t(language, 'brandName')}
            </span>
            <p className="hidden md:block text-xl font-semibold text-[#0B2545] truncate">
              {pageTitle}
            </p>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <LanguageSwitcher
              language={language}
              onChange={onLanguageChange}
              compact
            />

            <button
              type="button"
              onClick={() => {
                setBellOpen((v) => !v);
                setProfileMenuOpen(false);
              }}
              aria-label={`${t(language, 'notifications')}${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
              className="relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] hover:bg-[#F3F6F9] cursor-pointer"
            >
              <Bell className="w-5 h-5" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#C0392B] text-white text-xs font-semibold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setBellOpen(false);
                }}
                aria-label={t(language, 'profile')}
                className="min-h-[44px] flex items-center gap-2 px-3 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] hover:bg-[#F3F6F9] cursor-pointer"
              >
                <User className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline text-sm font-medium max-w-[120px] truncate">
                  {profile.fullName.split(' ')[0]}
                </span>
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-[#D9E2EC] bg-white p-2 shadow-sm z-40">
                  <div className="px-3 py-2 border-b border-[#D9E2EC]">
                    <p className="text-sm font-semibold text-[#0B2545] truncate">
                      {profile.fullName}
                    </p>
                    <p className="text-sm text-[#52637A] truncate">{profile.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onNavigate('/settings');
                    }}
                    className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 mt-1 rounded-lg text-sm text-[#0B2545] hover:bg-[#F3F6F9] cursor-pointer"
                  >
                    <Settings className="w-4 h-4" />
                    <span>{t(language, 'navSettings')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[#C0392B] hover:bg-[#F3F6F9] cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{t(language, 'signOut')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Toast banner */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="mx-4 sm:mx-6 mt-4 rounded-xl border border-[#0FA3A3]/40 bg-white px-4 py-3 text-sm font-medium text-[#0B2545] flex items-center justify-between gap-3"
          >
            <span>{localizeDynamicText(language, toast)}</span>
            {onDismissToast && (
              <button
                type="button"
                onClick={onDismissToast}
                aria-label="Dismiss notification"
                className="p-1 rounded-md text-[#52637A] hover:bg-[#F3F6F9] hover:text-[#0B2545] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-8">
          {children}
        </main>

        <div className="pb-16 md:pb-0">
          <DisclaimerFooter language={language} />
        </div>
      </div>

      {/* Right-Side Notification Bell Drawer */}
      {bellOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setBellOpen(false);
          }}
          className="fixed inset-0 z-40 flex justify-end bg-[#0B2545]/30"
        >
          <div
            role="dialog"
            aria-label={t(language, 'notifications')}
            className="w-full max-w-sm bg-white h-full border-l border-[#D9E2EC] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#D9E2EC] flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#0B2545]">
                {t(language, 'notifications')}
              </h2>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-sm font-medium text-[#0FA3A3] hover:underline cursor-pointer"
                  >
                    {t(language, 'markAllRead')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBellOpen(false)}
                  aria-label="Close notifications"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#F3F6F9] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#D9E2EC]">
              {reminders.length === 0 ? (
                <p className="p-6 text-base text-[#52637A]">
                  {t(language, 'noNotifications')}
                </p>
              ) : (
                reminders.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setBellOpen(false);
                      onMarkReminderRead(r.id, r.linkPath);
                    }}
                    className={`w-full text-left px-5 py-4 hover:bg-[#F3F6F9] transition-colors cursor-pointer ${
                      r.isRead ? 'bg-white' : 'bg-[#F3F6F9]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#0B2545]">
                        {localizeDynamicText(language, r.title)}
                      </span>
                      {!r.isRead && (
                        <span className="text-xs font-semibold text-[#0FA3A3] shrink-0">
                          {t(language, 'newBadge')}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-[#52637A] leading-relaxed">
                      {localizeDynamicText(language, r.body)}
                    </p>
                    <p className="mt-1.5 text-sm text-[#52637A] tabular-nums">
                      {r.remindOn}
                      {r.isDemo ? ` · ${t(language, 'demoTag')}` : ''}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom 5-Tab Bar (<768px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#D9E2EC] grid grid-cols-5 h-16"
      >
        {[
          { path: '/dashboard', label: t(language, 'navHome'), icon: Home },
          { path: '/agreements', label: t(language, 'navAgreements'), icon: FileText },
          { path: '/evidence', label: t(language, 'navEvidence'), icon: Camera },
          { path: '/rent', label: t(language, 'navRent'), icon: IndianRupee },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = isActive(tab.path);
          return (
            <button
              key={tab.path}
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onNavigate(tab.path);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] leading-tight font-medium cursor-pointer ${
                active ? 'text-[#0FA3A3]' : 'text-[#52637A]'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          className={`flex flex-col items-center justify-center gap-0.5 px-1 text-[11px] leading-tight font-medium cursor-pointer ${
            moreOpen ? 'text-[#0FA3A3]' : 'text-[#52637A]'
          }`}
        >
          <MoreHorizontal className="w-5 h-5" aria-hidden="true" />
          <span>{t(language, 'navMore')}</span>
        </button>
      </nav>

      {/* Mobile More Menu */}
      {moreOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
          className="md:hidden fixed inset-0 z-40 bg-[#0B2545]/40 flex items-end"
        >
          <div className="w-full bg-white rounded-t-2xl border-t border-[#D9E2EC] p-5 pb-8 space-y-2">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-lg font-semibold text-[#0B2545]">
                {t(language, 'navMore')}
              </h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#F3F6F9]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {[
              { path: '/negotiation', label: t(language, 'navNegotiation'), icon: MessageSquare },
              { path: '/complaints', label: t(language, 'navComplaints'), icon: Wrench },
              { path: '/ask', label: t(language, 'navAskAi'), icon: Sparkles },
              ...(profile.role === 'admin'
                ? [{ path: '/admin/legal', label: t(language, 'navLegalAdmin'), icon: Scale }]
                : []),
              { path: '/settings', label: t(language, 'navSettings'), icon: Settings },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onNavigate(item.path);
                  }}
                  className="w-full min-h-[48px] flex items-center gap-3 px-4 rounded-xl border border-[#D9E2EC] text-base font-medium text-[#0B2545] hover:bg-[#F3F6F9]"
                >
                  <Icon className="w-5 h-5 text-[#0FA3A3]" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

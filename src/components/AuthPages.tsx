import React, { useState } from 'react';
import { Eye, EyeOff, Shield } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { INDIAN_STATES } from '../lib/sampleData.ts';
import { localizeState, t, type LanguageCode } from '../lib/i18n.ts';
import {
  DisclaimerFooter,
  GoogleSignInButton,
  LanguageSwitcher,
  type UserProfile,
} from './SharedUI.tsx';

export function SignUpPage({
  language,
  onLanguageChange,
  onSuccess,
  onGoogleSignIn,
  onNavigate,
}: {
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  onSuccess: (token: string, profile: UserProfile) => void;
  onGoogleSignIn: () => Promise<void>;
  onNavigate: (path: string) => void;
}) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [duplicateEmail, setDuplicateEmail] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (fullName.trim().length < 2) errs.fullName = t(language, 'errFullName');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errs.email = t(language, 'errEmail');
    }
    if (password.length < 8) {
      errs.password = t(language, 'errPasswordMin');
    }
    if (!consentAccepted) {
      errs.consent = t(language, 'errConsent');
    }
    setFieldErrors(errs);
    setServerError(null);
    setDuplicateEmail(false);
    if (Object.keys(errs).length > 0) return;

    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; profile: UserProfile }>(
        '/api/auth/signup',
        {
          method: 'POST',
          body: {
            fullName: fullName.trim(),
            email: email.trim(),
            password,
            consentAccepted: true,
            language,
          },
        },
      );
      onSuccess(data.token, data.profile);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_EXISTS') {
        setDuplicateEmail(true);
        setServerError(t(language, 'errEmailExists'));
      } else {
        setServerError(
          err instanceof Error ? err.message : t(language, 'errCreateAccount'),
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F6F9] flex flex-col">
      <header className="bg-white border-b border-[#D9E2EC] px-4 sm:px-6 h-16 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="flex items-center gap-2 text-lg font-bold text-[#0B2545] cursor-pointer"
        >
          <Shield className="w-5 h-5 text-[#0FA3A3]" />
          <span>{t(language, 'brandName')}</span>
        </button>
        <LanguageSwitcher language={language} onChange={onLanguageChange} compact />
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-xl border border-[#D9E2EC] bg-white p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-[#0B2545]">
            {t(language, 'createYourAccount')}
          </h1>
          <p className="mt-1.5 text-base text-[#52637A]">
            {t(language, 'createAccountSub')}
          </p>

          <div className="mt-5">
            <GoogleSignInButton
              onClick={onGoogleSignIn}
              disabled={loading}
              label={t(language, 'googleSignIn')}
            />
          </div>

          <div className="my-5 flex items-center gap-3 text-sm text-[#52637A]">
            <div className="flex-1 h-px bg-[#D9E2EC]" />
            <span>{t(language, 'orSignUpEmail')}</span>
            <div className="flex-1 h-px bg-[#D9E2EC]" />
          </div>

          {serverError && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-[#C0392B]/30 bg-[#C0392B]/5 p-3.5 text-sm text-[#C0392B]"
            >
              {serverError}{' '}
              {duplicateEmail && (
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="font-semibold underline cursor-pointer"
                >
                  {t(language, 'goToLogin')}
                </button>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label htmlFor="signup-name" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'fullNameLabel')}
              </label>
              <input
                id="signup-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base text-[#0B2545]"
                placeholder={t(language, 'fullNamePlaceholder')}
              />
              {fieldErrors.fullName && (
                <p className="mt-1 text-sm text-[#C0392B]">{fieldErrors.fullName}</p>
              )}
            </div>

            <div>
              <label htmlFor="signup-email" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'emailLabel')}
              </label>
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base text-[#0B2545]"
                placeholder={t(language, 'emailPlaceholder')}
              />
              {fieldErrors.email && (
                <p className="mt-1 text-sm text-[#C0392B]">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label htmlFor="signup-password" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'passwordMinLabel')}
              </label>
              <div className="relative mt-1.5">
                <input
                  id="signup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#D9E2EC] pl-3.5 pr-11 text-base text-[#0B2545]"
                  placeholder={t(language, 'passwordMinPlaceholder')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t(language, 'hidePassword') : t(language, 'showPassword')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-[#52637A] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="mt-1 text-sm text-[#C0392B]">{fieldErrors.password}</p>
              )}
            </div>

            <div>
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-1 h-5 w-5 rounded border-[#D9E2EC] accent-[#0FA3A3]"
                />
                <span className="text-sm text-[#0B2545] leading-relaxed">
                  {t(language, 'consentCheckbox')}
                </span>
              </label>
              {fieldErrors.consent && (
                <p className="mt-1 text-sm text-[#C0392B]">{fieldErrors.consent}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-lg bg-[#0FA3A3] text-white font-semibold text-base hover:bg-[#0B8282] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {loading ? t(language, 'creatingAccount') : t(language, 'createAccountBtn')}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-[#52637A]">
            {t(language, 'alreadyHaveAccount')}{' '}
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="font-semibold text-[#0FA3A3] hover:underline cursor-pointer"
            >
              {t(language, 'logIn')}
            </button>
          </p>
        </div>
      </main>
      <DisclaimerFooter language={language} />
    </div>
  );
}

export function LoginPage({
  language,
  onLanguageChange,
  onSuccess,
  onGoogleSignIn,
  onDemoLogin,
  onNavigate,
}: {
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  onSuccess: (token: string, profile: UserProfile) => void;
  onGoogleSignIn: () => Promise<void>;
  onDemoLogin: () => Promise<void>;
  onNavigate: (path: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Forgot password flow
  const [forgotMode, setForgotMode] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [demoCodeHint, setDemoCodeHint] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; profile: UserProfile }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: { email: email.trim(), password },
        },
      );
      onSuccess(data.token, data.profile);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t(language, 'errLoginFailed'),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async () => {
    setError(null);
    setResetMessage(null);
    try {
      const res = await apiFetch<{ message: string; demoResetCode?: string }>(
        '/api/auth/forgot-password',
        { method: 'POST', body: { email: email.trim() } },
      );
      setResetMessage(res.message);
      if (res.demoResetCode) setDemoCodeHint(res.demoResetCode);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(language, 'errStartReset'));
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: { email: email.trim(), code: resetCode.trim(), newPassword },
      });
      setResetMessage(res.message);
      setForgotMode(false);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t(language, 'errUpdatePassword'));
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F6F9] flex flex-col">
      <header className="bg-white border-b border-[#D9E2EC] px-4 sm:px-6 h-16 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="flex items-center gap-2 text-lg font-bold text-[#0B2545] cursor-pointer"
        >
          <Shield className="w-5 h-5 text-[#0FA3A3]" />
          <span>{t(language, 'brandName')}</span>
        </button>
        <LanguageSwitcher language={language} onChange={onLanguageChange} compact />
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-xl border border-[#D9E2EC] bg-white p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-[#0B2545]">
            {forgotMode ? t(language, 'resetPasswordTitle') : t(language, 'loginTitle')}
          </h1>
          <p className="mt-1.5 text-base text-[#52637A]">
            {forgotMode ? t(language, 'resetPasswordSub') : t(language, 'loginSub')}
          </p>

          {!forgotMode && (
            <>
              <div className="mt-5 space-y-2.5">
                <GoogleSignInButton
                  onClick={onGoogleSignIn}
                  disabled={loading}
                  label={t(language, 'googleSignIn')}
                />
                <button
                  type="button"
                  onClick={onDemoLogin}
                  disabled={loading}
                  className="w-full min-h-[44px] rounded-lg border border-[#0B2545] bg-white text-[#0B2545] font-medium text-base hover:bg-[#F3F6F9] cursor-pointer"
                >
                  {t(language, 'openDemoAccount')}
                </button>
              </div>
              <div className="my-5 flex items-center gap-3 text-sm text-[#52637A]">
                <div className="flex-1 h-px bg-[#D9E2EC]" />
                <span>{t(language, 'orLoginEmail')}</span>
                <div className="flex-1 h-px bg-[#D9E2EC]" />
              </div>
            </>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-[#C0392B]/30 bg-[#C0392B]/5 p-3.5 text-sm text-[#C0392B]"
            >
              {error}
            </div>
          )}

          {resetMessage && (
            <div className="mb-4 rounded-lg border border-[#0FA3A3]/40 bg-[#F3F6F9] p-3.5 text-sm text-[#0B2545]">
              <p>{resetMessage}</p>
              {demoCodeHint && (
                <p className="mt-1 font-mono font-semibold">
                  {t(language, 'demoResetCodeLabel')}: {demoCodeHint}
                </p>
              )}
            </div>
          )}

          {!forgotMode ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-sm font-medium text-[#0B2545]">
                  {t(language, 'emailLabel')}
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
                  placeholder={t(language, 'emailPlaceholder')}
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password" className="block text-sm font-medium text-[#0B2545]">
                    {t(language, 'passwordLabel')}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(true);
                      setError(null);
                    }}
                    className="text-sm font-medium text-[#0FA3A3] hover:underline cursor-pointer"
                  >
                    {t(language, 'forgotPasswordLink')}
                  </button>
                </div>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] rounded-lg bg-[#0FA3A3] text-white font-semibold text-base hover:bg-[#0B8282] cursor-pointer disabled:opacity-60"
              >
                {loading ? t(language, 'loggingIn') : t(language, 'logIn')}
              </button>
            </form>
          ) : (
            <form onSubmit={handleCompleteReset} className="mt-4 space-y-4">
              <div>
                <label htmlFor="reset-email" className="block text-sm font-medium text-[#0B2545]">
                  {t(language, 'registeredEmail')}
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="flex-1 min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
                  />
                  <button
                    type="button"
                    onClick={handleRequestReset}
                    className="min-h-[44px] px-4 rounded-lg border border-[#0B2545] text-sm font-medium text-[#0B2545] hover:bg-[#F3F6F9] whitespace-nowrap cursor-pointer"
                  >
                    {t(language, 'getCodeBtn')}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="reset-code" className="block text-sm font-medium text-[#0B2545]">
                  {t(language, 'resetCodeLabel')}
                </label>
                <input
                  id="reset-code"
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base font-mono"
                />
              </div>

              <div>
                <label htmlFor="reset-newpw" className="block text-sm font-medium text-[#0B2545]">
                  {t(language, 'newPasswordLabel')}
                </label>
                <input
                  id="reset-newpw"
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
                />
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setForgotMode(false)}
                  className="flex-1 min-h-[44px] rounded-lg border border-[#D9E2EC] text-[#0B2545] font-medium cursor-pointer"
                >
                  {t(language, 'back')}
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] rounded-lg bg-[#0FA3A3] text-white font-semibold cursor-pointer"
                >
                  {t(language, 'updatePasswordBtn')}
                </button>
              </div>
            </form>
          )}

          <p className="mt-5 text-center text-sm text-[#52637A]">
            {t(language, 'newToBrand')}{' '}
            <button
              type="button"
              onClick={() => onNavigate('/signup')}
              className="font-semibold text-[#0FA3A3] hover:underline cursor-pointer"
            >
              {t(language, 'createAccountBtn')}
            </button>
          </p>
        </div>
      </main>
      <DisclaimerFooter language={language} />
    </div>
  );
}

export function OnboardingPage({
  profile,
  language,
  onComplete,
}: {
  profile: UserProfile;
  language: LanguageCode;
  onComplete: (updated: UserProfile) => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [state, setState] = useState(profile.state || 'Karnataka');
  const [city, setCity] = useState(profile.city || 'Bengaluru');
  const [firstGoal, setFirstGoal] = useState<'review' | 'evidence' | 'rent'>(
    profile.firstGoal || 'review',
  );
  const [saving, setSaving] = useState(false);

  const finish = async (skip = false) => {
    setSaving(true);
    try {
      const res = await apiFetch<{ profile: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: {
          state,
          city: city.trim() || 'Bengaluru',
          firstGoal,
          onboardingDone: true,
        },
      });
      onComplete(res.profile);
    } catch {
      if (skip) onComplete({ ...profile, onboardingDone: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F6F9] flex flex-col">
      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-xl border border-[#D9E2EC] bg-white p-6 sm:p-8">
          <p className="text-sm font-medium text-[#0FA3A3]">
            {t(language, 'stepOf2', { step: String(step) })}
          </p>

          {step === 1 ? (
            <>
              <h1 className="mt-2 text-2xl font-bold text-[#0B2545]">
                {t(language, 'whereIsHome')}
              </h1>
              <div className="mt-6 space-y-4">
                <div>
                  <label htmlFor="ob-state" className="block text-sm font-medium text-[#0B2545]">
                    {t(language, 'stateUtLabel')}
                  </label>
                  <select
                    id="ob-state"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base bg-white"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {localizeState(language, st)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ob-city" className="block text-sm font-medium text-[#0B2545]">
                    {t(language, 'cityLabel')}
                  </label>
                  <input
                    id="ob-city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
                    placeholder={localizeState(language, 'Bengaluru')}
                  />
                </div>

                <p className="text-sm text-[#52637A] leading-relaxed">
                  {t(language, 'onboardingStateHint')}
                </p>
              </div>

              <div className="mt-8 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => finish(true)}
                  className="min-h-[44px] px-4 text-base font-medium text-[#52637A] hover:text-[#0B2545] cursor-pointer"
                >
                  {t(language, 'skipForNow')}
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="min-h-[44px] px-6 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] cursor-pointer"
                >
                  {t(language, 'continueBtn')}
                </button>
              </div>
            </>
          ) : (
            <>
              <h1 className="mt-2 text-2xl font-bold text-[#0B2545]">
                {t(language, 'whatFirstTitle')}
              </h1>
              <p className="mt-1 text-base text-[#52637A]">
                {t(language, 'whatFirstSub')}
              </p>
              <div className="mt-6 space-y-3">
                {[
                  {
                    id: 'review' as const,
                    title: t(language, 'goalReviewTitle'),
                    desc: t(language, 'goalReviewDesc'),
                  },
                  {
                    id: 'evidence' as const,
                    title: t(language, 'goalEvidenceTitle'),
                    desc: t(language, 'goalEvidenceDesc'),
                  },
                  {
                    id: 'rent' as const,
                    title: t(language, 'goalRentTitle'),
                    desc: t(language, 'goalRentDesc'),
                  },
                ].map((opt) => {
                  const selected = firstGoal === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFirstGoal(opt.id)}
                      className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#0FA3A3] bg-[#0FA3A3]/5'
                          : 'border-[#D9E2EC] bg-white hover:bg-[#F3F6F9]'
                      }`}
                    >
                      <p className="text-base font-semibold text-[#0B2545]">{opt.title}</p>
                      <p className="mt-1 text-sm text-[#52637A]">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>

              <div className="mt-8 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => finish(true)}
                  disabled={saving}
                  className="min-h-[44px] px-4 text-base font-medium text-[#52637A] hover:text-[#0B2545] cursor-pointer"
                >
                  {t(language, 'skipForNow')}
                </button>
                <button
                  type="button"
                  onClick={() => finish(false)}
                  disabled={saving}
                  className="min-h-[44px] px-6 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] cursor-pointer disabled:opacity-60"
                >
                  {saving ? t(language, 'saving') : t(language, 'goToDashboard')}
                </button>
              </div>
            </>
          )}
        </div>
      </main>
      <DisclaimerFooter language={language} />
    </div>
  );
}

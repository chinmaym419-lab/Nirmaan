import React, { useEffect, useState } from 'react';
import {
  apiFetch,
  setAuthToken,
  setDriveAccessToken,
} from './lib/api.ts';
import {
  firebaseSignOut,
  signInWithGoogleDrive,
  subscribeFirebaseAuth,
} from './lib/firebase.ts';
import { t, type LanguageCode } from './lib/i18n.ts';
import {
  AppShell,
  type ReminderItem,
  type UserProfile,
} from './components/SharedUI.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import {
  LoginPage,
  OnboardingPage,
  SignUpPage,
} from './components/AuthPages.tsx';
import { DashboardPage } from './components/DashboardPage.tsx';
import {
  AgreementsListPage,
  UploadAgreementPage,
} from './components/AgreementsPage.tsx';
import { AgreementReportPage } from './components/AgreementReportPage.tsx';
import { NegotiationPage } from './components/NegotiationPage.tsx';
import { AskAiPage } from './components/AskAiPage.tsx';
import { EvidencePage } from './components/EvidencePage.tsx';
import { RentPage } from './components/RentPage.tsx';
import { ComplaintsPage } from './components/ComplaintsPage.tsx';
import {
  AdminLegalPage,
  SettingsPage,
} from './components/AdminAndSettingsPages.tsx';

function getCurrentPath(): string {
  return window.location.pathname || '/';
}

function getQueryParam(key: string): string | null {
  return new URLSearchParams(window.location.search).get(key);
}

export default function App() {
  const [route, setRoute] = useState<string>(getCurrentPath);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [busySample, setBusySample] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const navigate = (path: string) => {
    setToast(null);
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(path.split('?')[0]);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  useEffect(() => {
    const onPop = () => setRoute(getCurrentPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const refreshReminders = async () => {
    try {
      const res = await apiFetch<{ reminders: ReminderItem[] }>('/api/reminders');
      setReminders(res.reminders);
    } catch {
      // ignore when logged out
    }
  };

  // Restore Firebase Google session if active
  useEffect(() => {
    const unsub = subscribeFirebaseAuth(
      async (_user, idToken, driveToken) => {
        setAuthToken(idToken);
        if (driveToken) setDriveAccessToken(driveToken);
        try {
          const res = await apiFetch<{ profile: UserProfile }>('/api/auth/me');
          setProfile(res.profile);
          setLanguage((res.profile.language as LanguageCode) || 'en');
          refreshReminders();
        } catch {
          // ignore
        }
      },
      () => {},
    );
    return () => unsub();
  }, []);

  // Support ?autostart=1 for instant demo dashboard entry
  useEffect(() => {
    if (getQueryParam('autostart') === '1' && !profile) {
      handleDemoLogin(false);
    }
  }, []);

  const handleLanguageChange = async (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    if (profile) {
      setProfile({ ...profile, language: nextLang });
      try {
        await apiFetch('/api/profile', {
          method: 'PATCH',
          body: { language: nextLang },
        });
      } catch {
        // local state already updated
      }
    }
  };

  const handleAuthSuccess = (token: string, nextProfile: UserProfile, isSignup = false) => {
    setAuthToken(token);
    setProfile(nextProfile);
    setLanguage((nextProfile.language as LanguageCode) || language);
    refreshReminders();
    if (isSignup) {
      showToast(t(language, 'toastAccountCreated'));
      navigate('/onboarding');
    } else if (!nextProfile.onboardingDone) {
      navigate('/onboarding');
    } else {
      navigate('/dashboard');
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      const { idToken, driveAccessToken } = await signInWithGoogleDrive();
      setAuthToken(idToken);
      setDriveAccessToken(driveAccessToken);
      const res = await apiFetch<{ profile: UserProfile }>('/api/auth/me');
      setProfile(res.profile);
      const nextLang = (res.profile.language as LanguageCode) || language;
      setLanguage(nextLang);
      await refreshReminders();
      showToast(t(nextLang, 'toastSignedInGoogle'));
      navigate(res.profile.onboardingDone ? '/dashboard' : '/onboarding');
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : t(language, 'toastDriveFailed'),
      );
    }
  };

  const handleConnectDrive = async (): Promise<boolean> => {
    try {
      const { idToken, driveAccessToken } = await signInWithGoogleDrive();
      if (!profile) {
        setAuthToken(idToken);
      }
      setDriveAccessToken(driveAccessToken);
      if (!driveAccessToken) {
        showToast(t(language, 'toastDriveDenied'));
        return false;
      }
      showToast(t(language, 'toastDriveConnected'));
      return true;
    } catch {
      showToast(t(language, 'toastDriveFailed'));
      return false;
    }
  };

  const handleDemoLogin = async (openSampleReport = false) => {
    setBusySample(true);
    try {
      const res = await apiFetch<{
        token: string;
        profile: UserProfile;
        sampleAgreementId: string;
      }>('/api/auth/demo', {
        method: 'POST',
        body: { language },
      });
      setAuthToken(res.token);
      setProfile(res.profile);
      await refreshReminders();
      if (openSampleReport && res.sampleAgreementId) {
        navigate(`/agreements/${res.sampleAgreementId}`);
        showToast(t(language, 'toastSampleReady'));
      } else {
        navigate('/dashboard');
        showToast(t(language, 'toastWelcomeDemo'));
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not load sample agreement.',
      );
    } finally {
      setBusySample(false);
    }
  };

  const handleTrySampleAgreement = async () => {
    if (!profile) {
      await handleDemoLogin(true);
      return;
    }
    setBusySample(true);
    try {
      const res = await apiFetch<{ agreementId: string }>('/api/agreements/sample', {
        method: 'POST',
      });
      await refreshReminders();
      navigate(`/agreements/${res.agreementId}`);
      showToast(t(language, 'toastSampleReady'));
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not load sample agreement.',
      );
    } finally {
      setBusySample(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    try {
      await firebaseSignOut();
    } catch {}
    setAuthToken(null);
    setDriveAccessToken(null);
    setProfile(null);
    setReminders([]);
    navigate('/');
  };

  const handleMarkReminderRead = async (id: string, linkPath: string) => {
    setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, isRead: true } : r)));
    try {
      await apiFetch(`/api/reminders/${id}/read`, { method: 'PATCH' });
    } catch {}
    navigate(linkPath);
  };

  const handleMarkAllRead = async () => {
    setReminders((prev) => prev.map((r) => ({ ...r, isRead: true })));
    try {
      await apiFetch('/api/reminders/read-all', { method: 'POST' });
    } catch {}
  };

  // Public routes
  if (!profile) {
    if (route === '/signup') {
      return (
        <SignUpPage
          language={language}
          onLanguageChange={handleLanguageChange}
          onSuccess={(tok, p) => handleAuthSuccess(tok, p, true)}
          onGoogleSignIn={handleGoogleSignIn}
          onNavigate={navigate}
        />
      );
    }
    if (route === '/login') {
      return (
        <LoginPage
          language={language}
          onLanguageChange={handleLanguageChange}
          onSuccess={(tok, p) => handleAuthSuccess(tok, p, false)}
          onGoogleSignIn={handleGoogleSignIn}
          onDemoLogin={() => handleDemoLogin(false)}
          onNavigate={navigate}
        />
      );
    }
    return (
      <LandingPage
        language={language}
        onLanguageChange={handleLanguageChange}
        onNavigate={navigate}
        onTrySample={handleTrySampleAgreement}
        busySample={busySample}
      />
    );
  }

  // Onboarding (shown once, skippable)
  if (route === '/onboarding' || !profile.onboardingDone) {
    return (
      <OnboardingPage
        profile={profile}
        language={language}
        onComplete={(updated) => {
          setProfile(updated);
          navigate('/dashboard');
        }}
      />
    );
  }

  // Resolve authenticated route + page title
  const agreementReportMatch = route.match(/^\/agreements\/([^/]+)$/);
  const isUploadRoute = route === '/agreements/new';
  let pageTitle = t(language, 'navDashboard');
  let content: React.ReactNode = null;

  if (isUploadRoute) {
    pageTitle = t(language, 'uploadAgreementBtn');
    content = (
      <UploadAgreementPage
        profile={profile}
        language={language}
        onNavigate={navigate}
        onTrySample={handleTrySampleAgreement}
        onConnectDrive={handleConnectDrive}
        onToast={showToast}
      />
    );
  } else if (agreementReportMatch) {
    pageTitle = t(language, 'navAgreementReport');
    content = (
      <AgreementReportPage
        agreementId={agreementReportMatch[1]}
        language={language}
        onNavigate={navigate}
        onConnectDrive={handleConnectDrive}
        onToast={showToast}
      />
    );
  } else if (route === '/agreements') {
    pageTitle = t(language, 'navAgreements');
    content = (
      <AgreementsListPage
        language={language}
        onNavigate={navigate}
        onTrySample={handleTrySampleAgreement}
        busySample={busySample}
        onToast={showToast}
      />
    );
  } else if (route === '/negotiation') {
    pageTitle = t(language, 'navNegotiation');
    content = (
      <NegotiationPage
        language={language}
        initialRiskId={getQueryParam('risk')}
        onNavigate={navigate}
        onToast={showToast}
      />
    );
  } else if (route === '/evidence') {
    pageTitle = t(language, 'navEvidence');
    content = (
      <EvidencePage
        profile={profile}
        language={language}
        onConnectDrive={handleConnectDrive}
        onToast={showToast}
      />
    );
  } else if (route === '/rent') {
    pageTitle = t(language, 'navRent');
    content = (
      <RentPage
        profile={profile}
        language={language}
        onRefreshReminders={refreshReminders}
        onToast={showToast}
      />
    );
  } else if (route === '/complaints') {
    pageTitle = t(language, 'navComplaints');
    content = <ComplaintsPage language={language} onToast={showToast} />;
  } else if (route === '/ask') {
    pageTitle = t(language, 'navAskAi');
    content = (
      <AskAiPage profile={profile} language={language} onToast={showToast} />
    );
  } else if (route === '/admin/legal') {
    pageTitle = t(language, 'navLegalAdmin');
    content = <AdminLegalPage profile={profile} language={language} onToast={showToast} />;
  } else if (route === '/settings') {
    pageTitle = t(language, 'navSettings');
    content = (
      <SettingsPage
        profile={profile}
        language={language}
        onProfileUpdated={(p) => {
          setProfile(p);
          setLanguage((p.language as LanguageCode) || language);
        }}
        onDeletedAccount={() => {
          setAuthToken(null);
          setDriveAccessToken(null);
          setProfile(null);
          setReminders([]);
          navigate('/');
        }}
        onToast={showToast}
      />
    );
  } else {
    pageTitle = t(language, 'navDashboard');
    content = (
      <DashboardPage
        profile={profile}
        language={language}
        onNavigate={navigate}
        onTrySample={handleTrySampleAgreement}
        busySample={busySample}
      />
    );
  }

  return (
    <AppShell
      route={route}
      pageTitle={pageTitle}
      profile={profile}
      language={language}
      onLanguageChange={handleLanguageChange}
      onNavigate={navigate}
      onLogout={handleLogout}
      reminders={reminders}
      onMarkReminderRead={handleMarkReminderRead}
      onMarkAllRead={handleMarkAllRead}
      toast={toast}
      onDismissToast={() => setToast(null)}
    >
      {content}
    </AppShell>
  );
}

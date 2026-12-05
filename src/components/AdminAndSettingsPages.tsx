import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, Scale, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { INDIAN_STATES } from '../lib/sampleData.ts';
import {
  DISCLAIMER_TEXT,
  LANGUAGE_OPTIONS,
  localizeState,
  t,
  type LanguageCode,
} from '../lib/i18n.ts';
import type { UserProfile } from './SharedUI.tsx';

interface LegalEntry {
  id: string;
  jurisdiction: string;
  topic: string;
  title: string;
  summary: string;
  sourceName: string;
  sourceUrl: string | null;
  retrievedOn: string | null;
  verificationStatus: 'needs_verification' | 'verified';
  reviewedBy: string;
}

export function AdminLegalPage({
  profile,
  language,
  onToast,
}: {
  profile: UserProfile;
  language: LanguageCode;
  onToast: (msg: string) => void;
}) {
  const [entries, setEntries] = useState<LegalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await apiFetch<{ entries: LegalEntry[] }>('/api/legal-knowledge');
        setEntries(res.entries);
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Could not load legal knowledge.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (profile.role !== 'admin') {
    return (
      <div className="rounded-xl border border-[#D9E2EC] bg-white p-6">
        <h2 className="text-xl font-bold text-[#0B2545]">
          {t(language, 'adminAccessRequired')}
        </h2>
        <p className="mt-2 text-base text-[#52637A]">
          {t(language, 'adminAccessDesc')}
        </p>
      </div>
    );
  }

  const updateLocal = (id: string, patch: Partial<LegalEntry>) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  };

  const handleSave = async (entry: LegalEntry) => {
    setSavingId(entry.id);
    try {
      const res = await apiFetch<{ entry: LegalEntry }>(`/api/legal-knowledge/${entry.id}`, {
        method: 'PATCH',
        body: {
          title: entry.title,
          summary: entry.summary,
          sourceName: entry.sourceName,
          sourceUrl: entry.sourceUrl || null,
          retrievedOn: entry.retrievedOn || new Date().toISOString().slice(0, 10),
          verificationStatus: entry.verificationStatus,
        },
      });
      updateLocal(entry.id, res.entry);
      onToast(`${t(language, 'saveEntryBtn')}: ${entry.title}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update legal entry.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 text-[#0FA3A3]">
          <Scale className="w-5 h-5" />
          <span className="text-sm font-semibold">{t(language, 'adminLegalTag')}</span>
        </div>
        <h2 className="mt-1 text-2xl font-bold text-[#0B2545]">
          {t(language, 'adminLegalTitle')}
        </h2>
        <p className="mt-1 text-base text-[#52637A]">
          {t(language, 'adminLegalDesc')}
        </p>
      </div>

      {loading ? (
        <div className="h-48 rounded-xl border border-[#D9E2EC] bg-white" />
      ) : (
        <div className="space-y-4">
          {entries.map((entry) => (
            <div key={entry.id} className="rounded-xl border border-[#D9E2EC] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#0FA3A3]">
                    {localizeState(language, entry.jurisdiction)} · {t(language, 'topicLabel')}:{' '}
                    {entry.topic}
                  </p>
                  <h3 className="text-lg font-semibold text-[#0B2545]">{entry.title}</h3>
                </div>
                <select
                  aria-label={`${t(language, 'statusLabel')} ${entry.title}`}
                  value={entry.verificationStatus}
                  onChange={(e) =>
                    updateLocal(entry.id, {
                      verificationStatus: e.target.value as LegalEntry['verificationStatus'],
                    })
                  }
                  className="min-h-[40px] rounded-lg border border-[#D9E2EC] px-3 text-sm font-semibold bg-white"
                >
                  <option value="needs_verification">
                    {t(language, 'statusNeedsVerification')}
                  </option>
                  <option value="verified">{t(language, 'statusVerified')}</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#0B2545]">
                  {t(language, 'verifiedSummaryLabel')}
                </label>
                <textarea
                  rows={3}
                  value={entry.summary}
                  onChange={(e) => updateLocal(entry.id, { summary: e.target.value })}
                  placeholder={t(language, 'verifiedSummaryPlaceholder')}
                  className="mt-1.5 w-full rounded-lg border border-[#D9E2EC] p-3 text-sm"
                />
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-sm font-medium text-[#0B2545]">
                    {t(language, 'sourceNameLabel')}
                  </label>
                  <input
                    type="text"
                    value={entry.sourceName}
                    onChange={(e) => updateLocal(entry.id, { sourceName: e.target.value })}
                    placeholder={t(language, 'sourceNamePlaceholder')}
                    className="mt-1 w-full min-h-[40px] rounded-lg border border-[#D9E2EC] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0B2545]">
                    {t(language, 'sourceUrlLabel')}
                  </label>
                  <input
                    type="text"
                    value={entry.sourceUrl || ''}
                    onChange={(e) => updateLocal(entry.id, { sourceUrl: e.target.value })}
                    placeholder="https://... or /assets/..."
                    className="mt-1 w-full min-h-[40px] rounded-lg border border-[#D9E2EC] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#0B2545]">
                    {t(language, 'retrievedOnLabel')}
                  </label>
                  <input
                    type="date"
                    value={entry.retrievedOn || ''}
                    onChange={(e) => updateLocal(entry.id, { retrievedOn: e.target.value })}
                    className="mt-1 w-full min-h-[40px] rounded-lg border border-[#D9E2EC] px-3 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                {entry.sourceUrl ? (
                  <a
                    href={entry.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm font-semibold text-[#0FA3A3] hover:underline"
                  >
                    <span>{t(language, 'openSourceDoc')}</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                ) : (
                  <span className="text-sm text-[#52637A]">
                    {t(language, 'noSourceAttached')}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => handleSave(entry)}
                  disabled={savingId === entry.id}
                  className="min-h-[42px] px-5 rounded-lg bg-[#0B2545] text-white text-sm font-semibold hover:bg-[#163A63] cursor-pointer disabled:opacity-60"
                >
                  {savingId === entry.id ? t(language, 'saving') : t(language, 'saveEntryBtn')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SettingsPage({
  profile,
  language,
  onProfileUpdated,
  onDeletedAccount,
  onToast,
}: {
  profile: UserProfile;
  language: LanguageCode;
  onProfileUpdated: (p: UserProfile) => void;
  onDeletedAccount: () => void;
  onToast: (msg: string) => void;
}) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [state, setState] = useState(profile.state);
  const [city, setCity] = useState(profile.city);
  const [selectedLang, setSelectedLang] = useState<LanguageCode>(language);
  const [saving, setSaving] = useState(false);

  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setSelectedLang(language);
  }, [language]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ profile: UserProfile }>('/api/profile', {
        method: 'PATCH',
        body: { fullName, state, city, language: selectedLang },
      });
      onProfileUpdated(res.profile);
      onToast(t(selectedLang, 'toastSettingsSaved'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadData = async () => {
    try {
      const data = await apiFetch('/api/profile/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `NELE_AI_My_Data_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      onToast(t(language, 'toastDataExported'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not export data.');
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteText !== 'DELETE') return;
    setDeleting(true);
    try {
      await apiFetch('/api/profile', {
        method: 'DELETE',
        body: { confirmation: 'DELETE' },
      });
      onDeletedAccount();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete account.');
      setDeleting(false);
    }
  };

  const plannedItems = [
    t(language, 'plannedItem1'),
    t(language, 'plannedItem2'),
    t(language, 'plannedItem3'),
    t(language, 'plannedItem4'),
    t(language, 'plannedItem5'),
    t(language, 'plannedItem6'),
    t(language, 'plannedItem7'),
  ];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-[#0B2545]">
          {t(language, 'navSettings')}
        </h2>
        <p className="mt-1 text-base text-[#52637A]">
          {t(language, 'settingsSubtitle')}
        </p>
      </div>

      {/* Profile Form */}
      <form onSubmit={handleSave} className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-4">
        <h3 className="text-lg font-semibold text-[#0B2545]">
          {t(language, 'profileAndLanguage')}
        </h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="set-name" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'fullNameLabel')}
            </label>
            <input
              id="set-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
            />
          </div>

          <div>
            <label htmlFor="set-email" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'emailLabel')}
            </label>
            <input
              id="set-email"
              value={profile.email}
              disabled
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] px-3.5 text-base text-[#52637A]"
            />
          </div>

          <div>
            <label htmlFor="set-state" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'stateShortLabel')}
            </label>
            <select
              id="set-state"
              value={state}
              onChange={(e) => setState(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base bg-white"
            >
              {INDIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {localizeState(language, st)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="set-city" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'cityLabel')}
            </label>
            <input
              id="set-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
            />
          </div>

          <div>
            <label htmlFor="set-lang" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'appAiLanguageLabel')}
            </label>
            <select
              id="set-lang"
              value={selectedLang}
              onChange={(e) => setSelectedLang(e.target.value as LanguageCode)}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base bg-white"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.nativeLabel} ({opt.label})
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] px-5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] cursor-pointer"
        >
          {saving ? t(language, 'saving') : t(language, 'saveSettingsBtn')}
        </button>
      </form>

      {/* Data Export */}
      <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-3">
        <h3 className="text-lg font-semibold text-[#0B2545]">
          {t(language, 'downloadMyDataTitle')}
        </h3>
        <p className="text-base text-[#52637A]">
          {t(language, 'downloadMyDataDesc')}
        </p>
        <button
          type="button"
          onClick={handleDownloadData}
          className="min-h-[44px] px-4 rounded-lg border border-[#0B2545] text-[#0B2545] text-sm font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-2 cursor-pointer"
        >
          <Download className="w-4 h-4 text-[#0FA3A3]" />
          <span>{t(language, 'downloadMyDataBtn')}</span>
        </button>
      </section>

      {/* Planned Roadmap */}
      <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-4">
        <h3 className="text-lg font-semibold text-[#0B2545]">
          {t(language, 'plannedFeaturesTitle')}
        </h3>
        <div className="grid sm:grid-cols-2 gap-3">
          {plannedItems.map((item, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-3.5 opacity-75 flex items-center justify-between gap-2"
            >
              <span className="text-sm font-medium text-[#52637A]">{item}</span>
              <span className="text-xs font-semibold text-[#5B6B7B] shrink-0">
                {t(language, 'plannedTag')}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* About & Disclaimer */}
      <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-2">
        <h3 className="text-lg font-semibold text-[#0B2545]">
          {t(language, 'aboutPrivacyTitle')}
        </h3>
        <p className="text-base text-[#52637A] leading-relaxed">
          {DISCLAIMER_TEXT[language]}
        </p>
        <p className="text-sm text-[#52637A] leading-relaxed">
          {t(language, 'aboutPrivacyBody')}
        </p>
      </section>

      {/* Delete Account */}
      <form
        onSubmit={handleDeleteAccount}
        className="rounded-xl border border-[#C0392B]/35 bg-white p-6 space-y-3"
      >
        <h3 className="text-lg font-semibold text-[#C0392B]">
          {t(language, 'deleteAccountTitle')}
        </h3>
        <p className="text-base text-[#52637A]">
          {t(language, 'deleteAccountDesc')}
        </p>
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            value={deleteText}
            onChange={(e) => setDeleteText(e.target.value)}
            placeholder={t(language, 'typeDeletePlaceholder')}
            aria-label={t(language, 'deleteAccountTitle')}
            className="min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base font-mono"
          />
          <button
            type="submit"
            disabled={deleteText !== 'DELETE' || deleting}
            className="min-h-[44px] px-5 rounded-lg bg-[#C0392B] text-white text-sm font-semibold hover:bg-[#A63125] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>{deleting ? t(language, 'deletingDots') : t(language, 'deletePermanently')}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

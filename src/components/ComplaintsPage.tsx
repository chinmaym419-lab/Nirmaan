import React, { useEffect, useState } from 'react';
import { Copy, Plus, Sparkles, Wrench } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { localizeDynamicText, t, type LanguageCode } from '../lib/i18n.ts';
import { RiskChip } from './SharedUI.tsx';

interface ComplaintUpdate {
  id: string;
  note: string;
  status: string;
  createdAt: string;
}

interface ComplaintItem {
  id: string;
  title: string;
  category: string;
  description: string;
  priority: 'Low' | 'Medium' | 'High';
  status: 'Open' | 'Landlord notified' | 'In progress' | 'Resolved' | 'Escalated';
  photoDataUrls: string[];
  createdAt: string;
  updates: ComplaintUpdate[];
}

export function ComplaintsPage({
  language,
  onToast,
}: {
  language: LanguageCode;
  onToast: (msg: string) => void;
}) {
  const [items, setItems] = useState<ComplaintItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'All' | 'Open' | 'In progress' | 'Resolved'>('All');
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);

  // New complaint form
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'Plumbing' | 'Electrical' | 'Structural' | 'Appliance' | 'Other'>('Plumbing');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [photos, setPhotos] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Update form
  const [updateNote, setUpdateNote] = useState('');
  const [updateStatus, setUpdateStatus] = useState<ComplaintItem['status']>('Landlord notified');
  const [draftedMessage, setDraftedMessage] = useState<string | null>(null);
  const [drafting, setDrafting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ complaints: ComplaintItem[] }>('/api/complaints');
      setItems(res.complaints);
      if (res.complaints.length > 0 && !selectedId) {
        setSelectedId(res.complaints[0].id);
        setUpdateStatus(res.complaints[0].status);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load complaints.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handlePhotoFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    Array.from(fileList)
      .slice(0, 5 - photos.length)
      .forEach((file) => {
        const reader = new FileReader();
        reader.onload = () => {
          setPhotos((prev) => [...prev, String(reader.result || '')].slice(0, 5));
        };
        reader.readAsDataURL(file);
      });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ complaint: ComplaintItem }>('/api/complaints', {
        method: 'POST',
        body: { title, category, description, priority, photoDataUrls: photos },
      });
      setItems((prev) => [res.complaint, ...prev]);
      setSelectedId(res.complaint.id);
      setShowNew(false);
      setTitle('');
      setDescription('');
      setPhotos([]);
      onToast(t(language, 'saveComplaintBtn'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  const selected = items.find((c) => c.id === selectedId) ?? items[0] ?? null;

  const handleAddUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !updateNote.trim()) return;
    try {
      const res = await apiFetch<{ update: ComplaintUpdate }>(
        `/api/complaints/${selected.id}/updates`,
        {
          method: 'POST',
          body: { note: updateNote.trim(), status: updateStatus },
        },
      );
      setItems((prev) =>
        prev.map((c) =>
          c.id === selected.id
            ? { ...c, status: updateStatus, updates: [...c.updates, res.update] }
            : c,
        ),
      );
      setUpdateNote('');
      onToast(t(language, 'addUpdateBtn'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add update.');
    }
  };

  const handleDraftReminder = async () => {
    if (!selected) return;
    setDrafting(true);
    try {
      const res = await apiFetch<{ draft: string }>(
        `/api/complaints/${selected.id}/draft-reminder`,
        { method: 'POST' },
      );
      setDraftedMessage(res.draft);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not draft message.');
    } finally {
      setDrafting(false);
    }
  };

  const filtered = items.filter((c) => {
    if (filter === 'All') return true;
    if (filter === 'Open') return c.status === 'Open' || c.status === 'Landlord notified';
    if (filter === 'In progress') return c.status === 'In progress' || c.status === 'Escalated';
    return c.status === 'Resolved';
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#0B2545]">
            {t(language, 'navComplaints')}
          </h2>
          <p className="mt-1 text-base text-[#52637A]">
            {t(language, 'complaintsSubtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          className="min-h-[44px] px-5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{t(language, 'newComplaintBtn')}</span>
        </button>
      </div>

      {/* New Complaint Form */}
      {showNew && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-[#0FA3A3]/40 bg-white p-6 space-y-4"
        >
          <h3 className="text-lg font-semibold text-[#0B2545]">
            {t(language, 'logMaintenanceTitle')}
          </h3>
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="cmp-title" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'issueTitleLabel')}
              </label>
              <input
                id="cmp-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t(language, 'issueTitlePlaceholder')}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
              />
            </div>

            <div>
              <label htmlFor="cmp-cat" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'categoryLabel')}
              </label>
              <select
                id="cmp-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as any)}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base bg-white"
              >
                {(['Plumbing', 'Electrical', 'Structural', 'Appliance', 'Other'] as const).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {localizeDynamicText(language, cat)}
                    </option>
                  ),
                )}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="cmp-desc" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'descriptionLabel')}
            </label>
            <textarea
              id="cmp-desc"
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t(language, 'descriptionPlaceholder')}
              className="mt-1.5 w-full rounded-lg border border-[#D9E2EC] p-3 text-base"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label htmlFor="cmp-prio" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'priorityLabel')}
              </label>
              <select
                id="cmp-prio"
                value={priority}
                onChange={(e) => setPriority(e.target.value as any)}
                className="mt-1.5 min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base bg-white"
              >
                <option value="Low">{t(language, 'riskLow')}</option>
                <option value="Medium">{t(language, 'riskMedium')}</option>
                <option value="High">{t(language, 'riskHigh')}</option>
              </select>
            </div>

            <div>
              <span className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'photosUpTo5')}
              </span>
              <label className="mt-1.5 min-h-[44px] px-4 rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] text-sm font-semibold text-[#0B2545] inline-flex items-center cursor-pointer">
                <span>{t(language, 'addPhotosCount', { count: String(photos.length) })}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => handlePhotoFiles(e.target.files)}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] px-5 rounded-lg bg-[#0FA3A3] text-white font-semibold cursor-pointer"
            >
              {submitting ? t(language, 'loggingDots') : t(language, 'saveComplaintBtn')}
            </button>
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="min-h-[44px] px-4 rounded-lg border border-[#D9E2EC] cursor-pointer"
            >
              {t(language, 'cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Filter bar */}
      <div className="flex flex-wrap gap-2">
        {(['All', 'Open', 'In progress', 'Resolved'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`min-h-[40px] px-3.5 rounded-lg text-sm font-semibold border cursor-pointer ${
              filter === f
                ? 'bg-[#0B2545] text-white border-[#0B2545]'
                : 'bg-white text-[#0B2545] border-[#D9E2EC] hover:bg-[#F3F6F9]'
            }`}
          >
            {localizeDynamicText(language, f)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-48 rounded-xl border border-[#D9E2EC] bg-white" />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-[#D9E2EC] bg-white p-8 text-center">
          <Wrench className="w-8 h-8 text-[#0FA3A3] mx-auto" />
          <h3 className="mt-3 text-lg font-semibold text-[#0B2545]">
            {t(language, 'noComplaintsView')}
          </h3>
          <p className="mt-1 text-base text-[#52637A]">
            {t(language, 'noComplaintsViewDesc')}
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left list */}
          <div className="lg:col-span-5 space-y-3">
            {filtered.map((c) => {
              const active = selected?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(c.id);
                    setUpdateStatus(c.status);
                    setDraftedMessage(null);
                  }}
                  className={`w-full text-left rounded-xl border p-4 cursor-pointer ${
                    active ? 'border-[#0FA3A3] bg-white' : 'border-[#D9E2EC] bg-white hover:bg-[#F3F6F9]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-[#52637A]">
                      {localizeDynamicText(language, c.category)}
                    </span>
                    <RiskChip severity={c.priority} lang={language} />
                  </div>
                  <p className="mt-1 text-base font-semibold text-[#0B2545]">
                    {localizeDynamicText(language, c.title)}
                  </p>
                  <p className="mt-1 text-sm text-[#52637A] tabular-nums">
                    {t(language, 'statusLabel')}:{' '}
                    <span className="font-medium text-[#0B2545]">
                      {localizeDynamicText(language, c.status)}
                    </span>{' '}
                    · {new Date(c.createdAt).toLocaleDateString('en-IN')}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right detail & timeline */}
          {selected && (
            <div className="lg:col-span-7 rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-[#52637A]">
                    {localizeDynamicText(language, selected.category)} · {t(language, 'loggedPrefix')}{' '}
                    {new Date(selected.createdAt).toLocaleString('en-IN')}
                  </p>
                  <h3 className="mt-1 text-xl font-semibold text-[#0B2545]">
                    {localizeDynamicText(language, selected.title)}
                  </h3>
                </div>
                <RiskChip severity={selected.priority} lang={language} />
              </div>

              <p className="text-base text-[#52637A] leading-relaxed">
                {localizeDynamicText(language, selected.description)}
              </p>

              {selected.photoDataUrls.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {selected.photoDataUrls.map((src, i) => (
                    <img
                      key={i}
                      src={src}
                      alt={`${localizeDynamicText(language, selected.title)} ${i + 1}`}
                      className="w-full h-28 object-cover rounded-lg border border-[#D9E2EC]"
                    />
                  ))}
                </div>
              )}

              {/* AI Reminder Draft */}
              <div className="pt-2 border-t border-[#D9E2EC] space-y-3">
                <button
                  type="button"
                  onClick={handleDraftReminder}
                  disabled={drafting}
                  className="min-h-[44px] px-4 rounded-lg border border-[#0B2545] text-sm font-semibold text-[#0B2545] hover:bg-[#F3F6F9] inline-flex items-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-[#0FA3A3]" />
                  <span>
                    {drafting ? t(language, 'draftingDots') : t(language, 'draftReminderBtn')}
                  </span>
                </button>
                {draftedMessage && (
                  <div className="rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-4 space-y-2">
                    <p className="text-sm font-semibold text-[#0B2545]">
                      {t(language, 'copyOnlyDraftLabel')}
                    </p>
                    <p className="text-sm text-[#0B2545] whitespace-pre-wrap">{draftedMessage}</p>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(draftedMessage);
                        onToast(t(language, 'copiedBtn'));
                      }}
                      className="min-h-[38px] px-3 rounded-lg bg-[#0FA3A3] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-4 h-4" />
                      <span>{t(language, 'copyDraftBtn')}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Vertical Timeline */}
              <div className="pt-2 border-t border-[#D9E2EC] space-y-3">
                <h4 className="text-base font-semibold text-[#0B2545]">
                  {t(language, 'timelineUpdatesTitle')}
                </h4>
                <ol className="space-y-3">
                  {selected.updates.map((u) => (
                    <li key={u.id} className="rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-3.5">
                      <p className="text-sm font-semibold text-[#0B2545]">
                        {localizeDynamicText(language, u.status)}{' '}
                        <span className="font-normal text-[#52637A] tabular-nums">
                          · {new Date(u.createdAt).toLocaleString('en-IN')}
                        </span>
                      </p>
                      <p className="mt-1 text-sm text-[#52637A]">
                        {localizeDynamicText(language, u.note)}
                      </p>
                    </li>
                  ))}
                </ol>

                <form onSubmit={handleAddUpdate} className="pt-2 space-y-3">
                  <div className="grid sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={updateNote}
                      onChange={(e) => setUpdateNote(e.target.value)}
                      placeholder={t(language, 'addUpdatePlaceholder')}
                      aria-label={t(language, 'timelineUpdatesTitle')}
                      className="sm:col-span-2 min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
                    />
                    <select
                      value={updateStatus}
                      onChange={(e) => setUpdateStatus(e.target.value as any)}
                      aria-label={t(language, 'statusLabel')}
                      className="min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base bg-white"
                    >
                      {(
                        [
                          'Open',
                          'Landlord notified',
                          'In progress',
                          'Resolved',
                          'Escalated',
                        ] as const
                      ).map((st) => (
                        <option key={st} value={st}>
                          {localizeDynamicText(language, st)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 rounded-lg bg-[#0B2545] text-white text-sm font-semibold cursor-pointer"
                  >
                    {t(language, 'addUpdateBtn')}
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

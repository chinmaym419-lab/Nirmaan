import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Mail,
  MessageCircle,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { localizeDynamicText, t, type LanguageCode } from '../lib/i18n.ts';
import { buildNegotiationPdf, triggerDownload } from '../lib/pdfExport.ts';
import { RiskChip } from './SharedUI.tsx';

interface NegotiationItem {
  id: string;
  riskId: string;
  tone: 'Polite' | 'Firm' | 'Short';
  alternativeClause: string;
  reason: string;
  messageText: string;
  channel: 'WhatsApp' | 'Email' | 'Formal letter';
  status:
    | 'Not started'
    | 'Message sent'
    | 'Landlord agreed'
    | 'Landlord refused'
    | 'Compromise';
  note: string;
  updatedDate: string;
  agreementName: string;
  landlordName: string;
  clauseNo: string | null;
  risk: {
    id: string;
    title: string;
    severity: 'High' | 'Medium' | 'Low';
    why: string;
    quotedText: string;
    category: string;
  };
}

export function NegotiationPage({
  language,
  initialRiskId,
  onNavigate,
  onToast,
}: {
  language: LanguageCode;
  initialRiskId?: string | null;
  onNavigate: (path: string) => void;
  onToast: (msg: string) => void;
}) {
  const [items, setItems] = useState<NegotiationItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ negotiations: NegotiationItem[] }>('/api/negotiations');
      setItems(res.negotiations);
      if (initialRiskId) {
        const match = res.negotiations.find((n) => n.riskId === initialRiskId);
        setSelectedId(match?.id ?? res.negotiations[0]?.id ?? null);
      } else if (res.negotiations.length > 0 && !selectedId) {
        setSelectedId(res.negotiations[0].id);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load negotiations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [initialRiskId]);

  const selected = items.find((i) => i.id === selectedId) ?? items[0] ?? null;

  const updateLocal = (patch: Partial<NegotiationItem>) => {
    if (!selected) return;
    setItems((prev) =>
      prev.map((i) => (i.id === selected.id ? { ...i, ...patch } : i)),
    );
  };

  const handleSave = async (override?: Partial<NegotiationItem>) => {
    if (!selected) return;
    setSaving(true);
    const merged = { ...selected, ...override };
    try {
      await apiFetch(`/api/negotiations/${selected.id}`, {
        method: 'PATCH',
        body: {
          tone: merged.tone,
          channel: merged.channel,
          alternativeClause: merged.alternativeClause,
          messageText: merged.messageText,
          status: merged.status,
          note: merged.note,
          updatedDate: merged.updatedDate || new Date().toISOString().slice(0, 10),
        },
      });
      if (override) updateLocal(override);
      onToast(t(language, 'saveTrackerEdits'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerate = async (
    toneOverride?: NegotiationItem['tone'],
    channelOverride?: NegotiationItem['channel'],
  ) => {
    if (!selected) return;
    setRegenerating(true);
    const tone = toneOverride ?? selected.tone;
    const channel = channelOverride ?? selected.channel;
    try {
      const res = await apiFetch<{ negotiation: Partial<NegotiationItem> }>(
        `/api/negotiations/${selected.id}/regenerate`,
        { method: 'POST', body: { tone, channel } },
      );
      updateLocal({
        tone,
        channel,
        alternativeClause: res.negotiation.alternativeClause ?? selected.alternativeClause,
        reason: res.negotiation.reason ?? selected.reason,
        messageText: res.negotiation.messageText ?? selected.messageText,
      });
      onToast(
        `${t(language, 'regenerateBtn')} (${localizeDynamicText(language, tone)} · ${localizeDynamicText(language, channel)})`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not regenerate draft.');
    } finally {
      setRegenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected.messageText);
      setCopied(true);
      onToast(t(language, 'copiedBtn'));
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast('Copy failed.');
    }
  };

  const handleDownloadPdf = () => {
    if (!selected) return;
    const pdf = buildNegotiationPdf({
      agreementName: selected.agreementName,
      clauseNo: selected.clauseNo,
      riskTitle: selected.risk.title,
      originalClause: selected.risk.quotedText,
      alternativeClause: selected.alternativeClause,
      reason: selected.reason,
      messageText: selected.messageText,
    });
    triggerDownload(pdf.blobUrl, pdf.fileName);
    onToast(t(language, 'downloadAsPdf'));
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-[#0B2545]">
          {t(language, 'navNegotiation')}
        </h2>
        <p className="mt-1 text-base text-[#52637A]">
          {t(language, 'negotiationSubtitle')}
        </p>
      </div>

      {/* Mandatory control banner */}
      <div className="rounded-xl border border-[#0FA3A3]/40 bg-white px-5 py-3.5 text-sm font-medium text-[#0B2545]">
        {t(language, 'negotiationBanner')}
      </div>

      {loading ? (
        <div className="h-64 rounded-xl border border-[#D9E2EC] bg-white" />
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-[#D9E2EC] bg-white p-8 text-center">
          <MessageSquare className="w-8 h-8 text-[#0FA3A3] mx-auto" />
          <h3 className="mt-3 text-xl font-semibold text-[#0B2545]">
            {t(language, 'noNegotiationsTitle')}
          </h3>
          <p className="mt-2 text-base text-[#52637A] max-w-md mx-auto">
            {t(language, 'noNegotiationsDesc')}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/agreements')}
            className="mt-5 min-h-[44px] px-5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] cursor-pointer"
          >
            {t(language, 'goToAgreements')}
          </button>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left list */}
          <aside className="lg:col-span-4 space-y-2.5">
            {items.map((item) => {
              const active = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0FA3A3] bg-white'
                      : 'border-[#D9E2EC] bg-white hover:bg-[#F3F6F9]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#52637A]">
                      {item.clauseNo
                        ? `${t(language, 'clauseLabel')} ${item.clauseNo}`
                        : localizeDynamicText(language, item.risk.category)}
                    </span>
                    <RiskChip severity={item.risk.severity} lang={language} />
                  </div>
                  <p className="mt-1.5 text-base font-semibold text-[#0B2545]">
                    {localizeDynamicText(language, item.risk.title)}
                  </p>
                  <p className="mt-1.5 text-sm text-[#52637A]">
                    {t(language, 'statusLabel')}:{' '}
                    <span className="font-medium text-[#0B2545]">
                      {localizeDynamicText(language, item.status)}
                    </span>{' '}
                    · {t(language, 'demoManualLabel')}
                  </p>
                </button>
              );
            })}
          </aside>

          {/* Right workspace */}
          {selected && (
            <div className="lg:col-span-8 space-y-5">
              {/* Block 1 & 2: Original clause + Why */}
              <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xl font-semibold text-[#0B2545]">
                    {localizeDynamicText(language, selected.risk.title)}
                  </h3>
                  <RiskChip severity={selected.risk.severity} lang={language} />
                </div>

                <div>
                  <p className="text-sm font-semibold text-[#0B2545]">
                    {t(language, 'originalClauseHeading')}
                  </p>
                  <p className="mt-1.5 rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-3.5 text-base text-[#0B2545]">
                    “{selected.risk.quotedText}”
                  </p>
                </div>

                <div>
                  <p className="text-sm font-semibold text-[#0B2545]">
                    {t(language, 'whyProblemHeading')}
                  </p>
                  <p className="mt-1 text-base text-[#52637A] leading-relaxed">
                    {selected.risk.why}
                  </p>
                </div>
              </section>

              {/* Block 3: Alternative clause */}
              <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h4 className="text-lg font-semibold text-[#0B2545]">
                    {t(language, 'alternativeClauseHeading')}
                  </h4>
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="neg-tone" className="text-sm font-medium text-[#52637A]">
                      {t(language, 'toneLabel')}:
                    </label>
                    <select
                      id="neg-tone"
                      value={selected.tone}
                      onChange={(e) => {
                        const nextTone = e.target.value as NegotiationItem['tone'];
                        updateLocal({ tone: nextTone });
                      }}
                      className="min-h-[40px] rounded-lg border border-[#D9E2EC] px-3 text-sm bg-white"
                    >
                      <option value="Polite">{localizeDynamicText(language, 'Polite')}</option>
                      <option value="Firm">{localizeDynamicText(language, 'Firm')}</option>
                      <option value="Short">{localizeDynamicText(language, 'Short')}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRegenerate()}
                      disabled={regenerating}
                      className="min-h-[40px] px-3.5 rounded-lg border border-[#0B2545] text-sm font-semibold text-[#0B2545] hover:bg-[#F3F6F9] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-4 h-4 ${regenerating ? 'animate-spin' : ''}`} />
                      <span>
                        {regenerating ? t(language, 'draftingDots') : t(language, 'regenerateBtn')}
                      </span>
                    </button>
                  </div>
                </div>

                <textarea
                  rows={4}
                  value={selected.alternativeClause}
                  onChange={(e) => updateLocal({ alternativeClause: e.target.value })}
                  aria-label={t(language, 'alternativeClauseHeading')}
                  className="w-full rounded-lg border border-[#D9E2EC] p-3.5 text-base leading-relaxed"
                />
                <p className="text-sm text-[#52637A]">
                  <span className="font-semibold text-[#0B2545]">
                    {t(language, 'reasonForChange')}:{' '}
                  </span>
                  {selected.reason}
                </p>
              </section>

              {/* Message to landlord */}
              <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h4 className="text-lg font-semibold text-[#0B2545]">
                    {t(language, 'messageToLandlord')}
                  </h4>
                  <div className="inline-flex rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-0.5">
                    {(['WhatsApp', 'Email', 'Formal letter'] as const).map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => handleRegenerate(selected.tone, ch)}
                        className={`px-3 py-1.5 rounded-md text-sm font-medium cursor-pointer ${
                          selected.channel === ch
                            ? 'bg-[#0B2545] text-white'
                            : 'text-[#0B2545] hover:bg-white'
                        }`}
                      >
                        {localizeDynamicText(language, ch)}
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  rows={5}
                  value={selected.messageText}
                  onChange={(e) => updateLocal({ messageText: e.target.value })}
                  aria-label={t(language, 'messageToLandlord')}
                  className="w-full rounded-lg border border-[#D9E2EC] p-3.5 text-base leading-relaxed"
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="min-h-[44px] px-4 rounded-lg bg-[#0FA3A3] text-white text-sm font-semibold hover:bg-[#0B8282] inline-flex items-center gap-2 cursor-pointer"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? t(language, 'copiedBtn') : t(language, 'copyBtn')}</span>
                  </button>

                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(selected.messageText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] text-sm font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4 text-[#0FA3A3]" />
                    <span>{t(language, 'openInWhatsapp')}</span>
                  </a>

                  <a
                    href={`mailto:?subject=${encodeURIComponent(`Rental agreement clause discussion: ${selected.risk.title}`)}&body=${encodeURIComponent(selected.messageText)}`}
                    className="min-h-[44px] px-4 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] text-sm font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-2"
                  >
                    <Mail className="w-4 h-4 text-[#0FA3A3]" />
                    <span>{t(language, 'openInEmail')}</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="min-h-[44px] px-4 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] text-sm font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#0FA3A3]" />
                    <span>{t(language, 'downloadAsPdf')}</span>
                  </button>
                </div>
              </section>

              {/* Negotiation Tracker */}
              <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-lg font-semibold text-[#0B2545]">
                    {t(language, 'negotiationTrackerTitle')}
                  </h4>
                  <span className="text-sm text-[#52637A]">
                    {t(language, 'demoUpdatedManually')}
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="neg-status" className="block text-sm font-medium text-[#0B2545]">
                      {t(language, 'landlordResponseStatus')}
                    </label>
                    <select
                      id="neg-status"
                      value={selected.status}
                      onChange={(e) =>
                        updateLocal({
                          status: e.target.value as NegotiationItem['status'],
                        })
                      }
                      className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base bg-white"
                    >
                      {(
                        [
                          'Not started',
                          'Message sent',
                          'Landlord agreed',
                          'Landlord refused',
                          'Compromise',
                        ] as const
                      ).map((st) => (
                        <option key={st} value={st}>
                          {localizeDynamicText(language, st)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="neg-date" className="block text-sm font-medium text-[#0B2545]">
                      {t(language, 'dateLabel')}
                    </label>
                    <input
                      id="neg-date"
                      type="date"
                      value={selected.updatedDate}
                      onChange={(e) => updateLocal({ updatedDate: e.target.value })}
                      className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="neg-note" className="block text-sm font-medium text-[#0B2545]">
                    {t(language, 'noteLabel')}
                  </label>
                  <input
                    id="neg-note"
                    type="text"
                    value={selected.note}
                    onChange={(e) => updateLocal({ note: e.target.value })}
                    placeholder={t(language, 'negotiationNotePlaceholder')}
                    className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleSave()}
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-lg bg-[#0B2545] text-white text-sm font-semibold hover:bg-[#163A63] cursor-pointer disabled:opacity-60"
                >
                  {saving ? t(language, 'saving') : t(language, 'saveTrackerEdits')}
                </button>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

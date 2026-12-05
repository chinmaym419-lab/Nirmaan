import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  Download,
  Edit3,
  ExternalLink,
  FolderPlus,
  MessageSquare,
  RefreshCw,
  Search,
  Square,
} from 'lucide-react';
import { apiFetch, getDriveAccessToken } from '../lib/api.ts';
import {
  DISCLAIMER_TEXT,
  TERM_LABELS,
  localizeDynamicText,
  localizeState,
  t,
  type LanguageCode,
} from '../lib/i18n.ts';
import { buildAgreementReportPdf, triggerDownload } from '../lib/pdfExport.ts';
import { ConfirmModal, RiskChip } from './SharedUI.tsx';

interface ReportData {
  agreement: {
    id: string;
    name: string;
    state: string;
    status: string;
    landlordName: string;
    extractedText: string;
    modelVersion: string;
    isSample: boolean;
  };
  terms: Array<{
    id: string;
    key: string;
    value: string | null;
    unit: string | null;
    sourceQuote: string;
    page: number;
    confidence: string;
    userEdited: boolean;
  }>;
  clauses: Array<{
    id: string;
    clauseNo: string;
    heading: string;
    text: string;
    page: number;
  }>;
  risks: Array<{
    id: string;
    clauseId: string | null;
    ruleId: string;
    category: string;
    title: string;
    severity: 'High' | 'Medium' | 'Low';
    why: string;
    quotedText: string;
    legalStatus: 'verified_source' | 'no_verified_source' | 'not_applicable';
    legalEntry: {
      id: string;
      title: string;
      summary: string;
      sourceName: string;
      sourceUrl: string | null;
      retrievedOn: string | null;
    } | null;
    confidence: string;
    negotiateFlag: boolean;
  }>;
  checklist: Array<{
    id: string;
    question: string;
    reason: string;
    priority: 'High' | 'Medium' | 'Low';
  }>;
  stateHasVerifiedEntries: boolean;
  verifiedGazetteReferences: Array<{
    id: string;
    title: string;
    summary: string;
    sourceName: string;
    sourceUrl: string | null;
    retrievedOn: string | null;
  }>;
}

export function AgreementReportPage({
  agreementId,
  language,
  onNavigate,
  onConnectDrive,
  onToast,
}: {
  agreementId: string;
  language: LanguageCode;
  onNavigate: (path: string) => void;
  onConnectDrive: () => Promise<boolean>;
  onToast: (msg: string) => void;
}) {
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'summary' | 'risks' | 'fulltext' | 'checklist'>('risks');
  const [riskFilter, setRiskFilter] = useState<'All' | 'High' | 'Medium' | 'Low' | 'Needs legal check'>('All');

  // Edit term state
  const [editingTermId, setEditingTermId] = useState<string | null>(null);
  const [editTermVal, setEditTermVal] = useState('');

  // Edit raw text & reanalyse
  const [editingRawText, setEditingRawText] = useState(false);
  const [rawTextDraft, setRawTextDraft] = useState('');
  const [reanalysing, setReanalysing] = useState(false);

  // Semantic search (gemini-embedding-2)
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchMatches, setSearchMatches] = useState<
    Array<{ id: string; clauseNo: string; heading: string; text: string; page: number; score: number }>
  >([]);

  // Checklist local checked state
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});

  // Save to Google Drive confirmation modal
  const [driveConfirmOpen, setDriveConfirmOpen] = useState(false);
  const [savingDrive, setSavingDrive] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ReportData>(`/api/agreements/${agreementId}`);
      setData(res);
      setRawTextDraft(res.agreement.extractedText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [agreementId]);

  const handleSaveTerm = async (termId: string) => {
    try {
      const res = await apiFetch<{ term: ReportData['terms'][0] }>(
        `/api/agreements/${agreementId}/terms/${termId}`,
        { method: 'PATCH', body: { value: editTermVal.trim() || null } },
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              terms: prev.terms.map((item) =>
                item.id === termId ? res.term : item,
              ),
            }
          : prev,
      );
      setEditingTermId(null);
      onToast(t(language, 'save'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update term.');
    }
  };

  const handleNegotiate = async (riskId: string) => {
    try {
      await apiFetch(`/api/risks/${riskId}/negotiate`, { method: 'POST' });
      onNavigate(`/negotiation?risk=${riskId}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not open negotiation draft.');
    }
  };

  const handleSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await apiFetch<{
        matches: Array<{
          id: string;
          clauseNo: string;
          heading: string;
          text: string;
          page: number;
          score: number;
        }>;
      }>(`/api/agreements/${agreementId}/semantic-search`, {
        method: 'POST',
        body: { query: searchQuery.trim() },
      });
      setSearchMatches(res.matches);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleDownloadPdf = () => {
    if (!data) return;
    const pdf = buildAgreementReportPdf({
      agreementName: data.agreement.name,
      state: data.agreement.state,
      landlordName: data.agreement.landlordName,
      terms: data.terms,
      risks: data.risks,
    });
    triggerDownload(pdf.blobUrl, pdf.fileName);
    onToast(t(language, 'downloadPdf'));
  };

  const handleConfirmSaveToDrive = async () => {
    if (!data) return;
    setSavingDrive(true);
    try {
      if (!getDriveAccessToken()) {
        const ok = await onConnectDrive();
        if (!ok) {
          setDriveConfirmOpen(false);
          return;
        }
      }
      const pdf = buildAgreementReportPdf({
        agreementName: data.agreement.name,
        state: data.agreement.state,
        landlordName: data.agreement.landlordName,
        terms: data.terms,
        risks: data.risks,
      });
      await apiFetch('/api/drive/export', {
        method: 'POST',
        includeDriveToken: true,
        body: {
          fileName: pdf.fileName,
          mimeType: 'application/pdf',
          base64Content: pdf.base64,
        },
      });
      setDriveConfirmOpen(false);
      onToast(`${t(language, 'saveToDrive')}: ${pdf.fileName}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : t(language, 'toastDriveFailed'));
    } finally {
      setSavingDrive(false);
    }
  };

  const handleReanalyse = async () => {
    setReanalysing(true);
    try {
      await apiFetch(`/api/agreements/${agreementId}/reanalyse`, {
        method: 'POST',
        body: { extractedText: rawTextDraft },
      });
      setEditingRawText(false);
      await load();
      onToast(t(language, 'toastSampleReady'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Re-analysis failed.');
    } finally {
      setReanalysing(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-xl border border-[#D9E2EC] bg-white" />
        <div className="h-64 rounded-xl border border-[#D9E2EC] bg-white" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-[#C0392B]/30 bg-white p-6">
        <p className="text-base text-[#C0392B]">{error || 'Report unavailable.'}</p>
        <button
          type="button"
          onClick={() => onNavigate('/agreements')}
          className="mt-4 min-h-[44px] px-4 rounded-lg bg-[#0FA3A3] text-white font-medium cursor-pointer"
        >
          {t(language, 'backToAgreements')}
        </button>
      </div>
    );
  }

  const highCount = data.risks.filter((r) => r.severity === 'High').length;
  const medCount = data.risks.filter((r) => r.severity === 'Medium').length;
  const lowCount = data.risks.filter((r) => r.severity === 'Low').length;

  const filteredRisks = data.risks.filter((r) => {
    if (riskFilter === 'All') return true;
    if (riskFilter === 'Needs legal check') return r.legalStatus === 'no_verified_source';
    return r.severity === riskFilter;
  });

  const risksByClauseId = new Map<string, ReportData['risks'][0]>();
  for (const r of data.risks) {
    if (r.clauseId && !risksByClauseId.has(r.clauseId)) {
      risksByClauseId.set(r.clauseId, r);
    }
  }

  const filterLabels: Record<typeof riskFilter, string> = {
    All: t(language, 'filterAll'),
    High: t(language, 'riskHigh'),
    Medium: t(language, 'riskMedium'),
    Low: t(language, 'riskLow'),
    'Needs legal check': t(language, 'filterNeedsLegalCheck'),
  };

  const stateDisplay = localizeState(language, data.agreement.state);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-[#D9E2EC] bg-white p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div>
            <p className="text-sm text-[#52637A]">
              {stateDisplay} · {t(language, 'statusLabel')}:{' '}
              {localizeDynamicText(language, data.agreement.status)}
              {data.agreement.isSample ? ` · ${t(language, 'sampleResultTag')}` : ''}
            </p>
            <h2 className="mt-1 text-2xl font-bold text-[#0B2545]">
              {localizeDynamicText(language, data.agreement.name)}
            </h2>
            <p className="mt-2 text-sm text-[#52637A]">
              {DISCLAIMER_TEXT[language]}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="min-h-[44px] px-4 rounded-lg bg-[#0FA3A3] text-white text-sm font-semibold hover:bg-[#0B8282] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{t(language, 'downloadPdf')}</span>
            </button>
            <button
              type="button"
              onClick={() => setDriveConfirmOpen(true)}
              className="min-h-[44px] px-4 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] text-sm font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <FolderPlus className="w-4 h-4 text-[#0FA3A3]" />
              <span>{t(language, 'saveToDrive')}</span>
            </button>
          </div>
        </div>

        {/* Global unverified-state banner */}
        {!data.stateHasVerifiedEntries && (
          <div className="mt-4 rounded-lg border border-[#E67E22]/40 bg-[#E67E22]/8 px-4 py-3 text-sm text-[#0B2545]">
            {t(language, 'unverifiedStateBanner', { state: stateDisplay })}
          </div>
        )}

        {/* Official attached Gazette Reference */}
        {data.verifiedGazetteReferences.length > 0 && (
          <div className="mt-3 rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] px-4 py-3 text-sm text-[#0B2545] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <span className="font-semibold">
                {t(language, 'verifiedGazetteOnFile')} ({stateDisplay}):{' '}
              </span>
              <span className="text-[#52637A]">
                {data.verifiedGazetteReferences[0].title} (
                {data.verifiedGazetteReferences[0].retrievedOn})
              </span>
            </div>
            {data.verifiedGazetteReferences[0].sourceUrl && (
              <a
                href={data.verifiedGazetteReferences[0].sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#0FA3A3] hover:underline whitespace-nowrap shrink-0"
              >
                <span>{t(language, 'viewGazettePdf')}</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>
        )}
      </section>

      {/* Smart Semantic Search across agreement clauses */}
      <section className="rounded-xl border border-[#D9E2EC] bg-white p-4 sm:p-5">
        <form onSubmit={handleSemanticSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-[#52637A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(language, 'semanticSearchPlaceholder')}
              aria-label={t(language, 'findMatchingClauses')}
              className="w-full min-h-[44px] rounded-lg border border-[#D9E2EC] pl-11 pr-4 text-base"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="min-h-[44px] px-5 rounded-lg bg-[#0B2545] text-white text-sm font-semibold hover:bg-[#163A63] whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {searching ? t(language, 'matchingDots') : t(language, 'findMatchingClauses')}
          </button>
        </form>
        {searchMatches.length > 0 && (
          <div className="mt-4 space-y-2 border-t border-[#D9E2EC] pt-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[#0B2545]">
                {t(language, 'topSemanticMatches')} ({searchMatches.length})
              </p>
              <button
                type="button"
                onClick={() => setSearchMatches([])}
                className="text-sm text-[#52637A] hover:underline cursor-pointer"
              >
                {t(language, 'clear')}
              </button>
            </div>
            {searchMatches.map((m) => (
              <div key={m.id} className="rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-3">
                <p className="text-sm font-semibold text-[#0B2545] tabular-nums">
                  {t(language, 'clauseLabel')} {m.clauseNo} · {m.heading} · {t(language, 'pageLabel')} {m.page} ·{' '}
                  {t(language, 'matchScoreLabel')} {Math.round(Math.max(0, m.score) * 100)}%
                </p>
                <p className="mt-1 text-sm text-[#52637A]">{m.text}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4 Report Tabs */}
      <div role="tablist" aria-label={t(language, 'navAgreementReport')} className="flex flex-wrap gap-2 border-b border-[#D9E2EC] pb-2">
        {[
          { id: 'summary' as const, label: t(language, 'tabSummary') },
          { id: 'risks' as const, label: `${t(language, 'tabRisks')} (${data.risks.length})` },
          { id: 'fulltext' as const, label: `${t(language, 'tabFullText')} (${data.clauses.length})` },
          { id: 'checklist' as const, label: `${t(language, 'tabChecklist')} (${data.checklist.length})` },
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] px-4 rounded-lg text-base font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#0B2545] text-white'
                  : 'bg-white border border-[#D9E2EC] text-[#0B2545] hover:bg-[#F3F6F9]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: SUMMARY */}
      {activeTab === 'summary' && (
        <div className="grid md:grid-cols-2 gap-4">
          {data.terms.map((term) => {
            const label = TERM_LABELS[term.key]?.[language] || term.key.replace(/_/g, ' ');
            const isNotFound = !term.value || term.confidence === 'not_found';
            const isEditing = editingTermId === term.id;
            return (
              <div key={term.id} className="rounded-xl border border-[#D9E2EC] bg-white p-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold text-[#0B2545]">{label}</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTermId(term.id);
                      setEditTermVal(term.value || '');
                    }}
                    aria-label={`${t(language, 'edit')} ${label}`}
                    className="min-h-[36px] px-2.5 rounded-lg border border-[#D9E2EC] text-sm text-[#0B2545] hover:bg-[#F3F6F9] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>{t(language, 'edit')}</span>
                  </button>
                </div>

                {isEditing ? (
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={editTermVal}
                      onChange={(e) => setEditTermVal(e.target.value)}
                      className="flex-1 min-h-[40px] rounded-lg border border-[#D9E2EC] px-3 text-base"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveTerm(term.id)}
                      className="min-h-[40px] px-4 rounded-lg bg-[#0FA3A3] text-white text-sm font-semibold cursor-pointer"
                    >
                      {t(language, 'save')}
                    </button>
                  </div>
                ) : (
                  <p
                    className={`mt-2 text-lg font-semibold tabular-nums ${
                      isNotFound ? 'text-[#5B6B7B] font-normal' : 'text-[#0B2545]'
                    }`}
                  >
                    {isNotFound
                      ? t(language, 'notMentionedInAgreement')
                      : `${term.value}${term.unit ? ` (${term.unit})` : ''}`}
                  </p>
                )}

                {term.sourceQuote && (
                  <p className="mt-2.5 text-sm text-[#52637A] bg-[#F3F6F9] rounded-lg p-2.5">
                    “{term.sourceQuote}”
                  </p>
                )}

                <p className="mt-2.5 text-sm text-[#52637A] tabular-nums">
                  {t(language, 'pageLabel')} {term.page} · {t(language, 'confidenceLabel')}:{' '}
                  {localizeDynamicText(language, term.confidence)}
                  {term.userEdited ? ` · ${t(language, 'editedByYou')}` : ''}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 2: RISKS */}
      {activeTab === 'risks' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <RiskChip severity="High" count={highCount} lang={language} />
              <RiskChip severity="Medium" count={medCount} lang={language} />
              <RiskChip severity="Low" count={lowCount} lang={language} />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(['All', 'High', 'Medium', 'Low', 'Needs legal check'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setRiskFilter(f)}
                  className={`min-h-[40px] px-3 rounded-lg text-sm font-medium border cursor-pointer ${
                    riskFilter === f
                      ? 'bg-[#0B2545] text-white border-[#0B2545]'
                      : 'bg-white text-[#0B2545] border-[#D9E2EC] hover:bg-[#F3F6F9]'
                  }`}
                >
                  {filterLabels[f]}
                </button>
              ))}
            </div>
          </div>

          {filteredRisks.length === 0 ? (
            <div className="rounded-xl border border-[#D9E2EC] bg-white p-6 text-base text-[#52637A]">
              {t(language, 'noRisksMatchFilter')}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredRisks.map((risk) => (
                <article
                  key={risk.id}
                  id={`risk-${risk.id}`}
                  className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div>
                      <p className="text-sm text-[#52637A]">
                        {localizeDynamicText(language, risk.category)} · {t(language, 'confidenceLabel')}:{' '}
                        {localizeDynamicText(language, risk.confidence)}
                      </p>
                      <h3 className="mt-0.5 text-lg font-semibold text-[#0B2545]">
                        {localizeDynamicText(language, risk.title)}
                      </h3>
                    </div>
                    <RiskChip severity={risk.severity} lang={language} />
                  </div>

                  {risk.quotedText && (
                    <div className="rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-3.5 text-sm text-[#0B2545]">
                      <span className="font-semibold">{t(language, 'sourceClauseLabel')}: </span>“
                      {risk.quotedText}”
                    </div>
                  )}

                  <div>
                    <p className="text-sm font-semibold text-[#0B2545]">
                      {t(language, 'whyMayBeRisk')}
                    </p>
                    <p className="mt-1 text-base text-[#52637A] leading-relaxed">
                      {risk.why}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-3.5 text-sm">
                    <p className="font-semibold text-[#0B2545]">{t(language, 'legalCheckLabel')}</p>
                    {risk.legalStatus === 'verified_source' && risk.legalEntry ? (
                      <div className="mt-1 space-y-1 text-[#0B2545]">
                        <p className="font-medium">{risk.legalEntry.title}</p>
                        <p className="text-[#52637A]">{risk.legalEntry.summary}</p>
                        <p className="text-[#52637A]">
                          {t(language, 'sourceLabel')}: {risk.legalEntry.sourceName} ·{' '}
                          {t(language, 'verifiedLabel')} {risk.legalEntry.retrievedOn}
                          {risk.legalEntry.sourceUrl && (
                            <>
                              {' · '}
                              <a
                                href={risk.legalEntry.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#0FA3A3] font-semibold underline"
                              >
                                {t(language, 'viewSource')}
                              </a>
                            </>
                          )}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-1 text-[#52637A]">
                        {t(language, 'noVerifiedSourceLine', { state: stateDisplay })}
                      </p>
                    )}
                  </div>

                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => handleNegotiate(risk.id)}
                      className="min-h-[44px] px-4 rounded-lg bg-[#0FA3A3] text-white text-sm font-semibold hover:bg-[#0B8282] inline-flex items-center gap-2 cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4" />
                      <span>{t(language, 'negotiateClause')}</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: FULL TEXT */}
      {activeTab === 'fulltext' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-base text-[#52637A]">
              {t(language, 'fullTextHint')}
            </p>
            <button
              type="button"
              onClick={() => setEditingRawText((v) => !v)}
              className="min-h-[44px] px-4 rounded-lg border border-[#D9E2EC] bg-white text-sm font-semibold text-[#0B2545] hover:bg-[#F3F6F9] inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 text-[#0FA3A3]" />
              <span>
                {editingRawText ? t(language, 'cancelEditing') : t(language, 'looksWrongEdit')}
              </span>
            </button>
          </div>

          {editingRawText ? (
            <div className="rounded-xl border border-[#D9E2EC] bg-white p-5 space-y-4">
              <textarea
                rows={14}
                value={rawTextDraft}
                onChange={(e) => setRawTextDraft(e.target.value)}
                className="w-full rounded-lg border border-[#D9E2EC] p-3.5 text-base font-mono"
              />
              <button
                type="button"
                onClick={handleReanalyse}
                disabled={reanalysing}
                className="min-h-[44px] px-5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] cursor-pointer disabled:opacity-60"
              >
                {reanalysing ? t(language, 'reanalysingDots') : t(language, 'saveAndReanalyse')}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {data.clauses.map((c) => {
                const flaggedRisk = risksByClauseId.get(c.id);
                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border p-5 ${
                      flaggedRisk
                        ? 'border-[#E67E22] bg-[#E67E22]/5'
                        : 'border-[#D9E2EC] bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#0B2545] tabular-nums">
                        {t(language, 'clauseLabel')} {c.clauseNo} · {c.heading} ·{' '}
                        {t(language, 'pageLabel')} {c.page}
                      </p>
                      {flaggedRisk && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('risks');
                            setRiskFilter('All');
                            window.setTimeout(() => {
                              document
                                .getElementById(`risk-${flaggedRisk.id}`)
                                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }, 80);
                          }}
                          className="inline-flex items-center gap-2 text-sm font-semibold text-[#0FA3A3] hover:underline cursor-pointer"
                        >
                          <RiskChip severity={flaggedRisk.severity} lang={language} />
                          <span>{t(language, 'viewRiskDetails')}</span>
                        </button>
                      )}
                    </div>
                    <p className="mt-2 text-base text-[#0B2545] whitespace-pre-wrap leading-relaxed">
                      {c.text}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PRE-SIGNING CHECKLIST */}
      {activeTab === 'checklist' && (
        <div className="rounded-xl border border-[#D9E2EC] bg-white divide-y divide-[#D9E2EC]">
          {data.checklist.map((item) => {
            const done = Boolean(checkedIds[item.id]);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  setCheckedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                }
                className="w-full text-left p-5 flex items-start gap-3.5 hover:bg-[#F3F6F9]/60 cursor-pointer"
              >
                {done ? (
                  <CheckSquare className="w-5 h-5 text-[#0FA3A3] mt-0.5 shrink-0" />
                ) : (
                  <Square className="w-5 h-5 text-[#52637A] mt-0.5 shrink-0" />
                )}
                <div className="flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p
                      className={`text-base font-medium ${
                        done ? 'line-through text-[#52637A]' : 'text-[#0B2545]'
                      }`}
                    >
                      {item.question}
                    </p>
                    <RiskChip severity={item.priority} lang={language} />
                  </div>
                  <p className="mt-1 text-sm text-[#52637A]">{item.reason}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={driveConfirmOpen}
        title={t(language, 'saveDriveReportTitle')}
        message={t(language, 'saveDriveReportMsg', {
          fileName: `${data.agreement.name}_Report.pdf`,
        })}
        confirmLabel={t(language, 'saveToDrive')}
        cancelLabel={t(language, 'cancel')}
        busyLabel={t(language, 'working')}
        busy={savingDrive}
        onConfirm={handleConfirmSaveToDrive}
        onCancel={() => setDriveConfirmOpen(false)}
      />
    </div>
  );
}

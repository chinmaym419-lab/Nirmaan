import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  FolderOpen,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, ApiError, getDriveAccessToken } from '../lib/api.ts';
import { INDIAN_STATES } from '../lib/sampleData.ts';
import {
  localizeDynamicText,
  localizeState,
  t,
  type LanguageCode,
} from '../lib/i18n.ts';
import { ConfirmModal, RiskChip, type UserProfile } from './SharedUI.tsx';

interface AgreementListItem {
  id: string;
  name: string;
  propertyName: string;
  state: string;
  status: string;
  isSample: boolean;
  createdAt: string;
  riskCounts: { high: number; medium: number; low: number };
}

export function AgreementsListPage({
  language,
  onNavigate,
  onTrySample,
  busySample,
  onToast,
}: {
  language: LanguageCode;
  onNavigate: (path: string) => void;
  onTrySample: () => void;
  busySample: boolean;
  onToast: (msg: string) => void;
}) {
  const [items, setItems] = useState<AgreementListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AgreementListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ agreements: AgreementListItem[] }>('/api/agreements');
      setItems(res.agreements);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load agreements.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRename = async (id: string) => {
    if (!renameValue.trim()) return;
    try {
      await apiFetch(`/api/agreements/${id}`, {
        method: 'PATCH',
        body: { name: renameValue.trim() },
      });
      setItems((prev) =>
        prev.map((a) => (a.id === id ? { ...a, name: renameValue.trim() } : a)),
      );
      setRenamingId(null);
      onToast(t(language, 'save'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not rename.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/agreements/${deleteTarget.id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((a) => a.id !== deleteTarget.id));
      setDeleteTarget(null);
      onToast(t(language, 'deletePermanently'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete agreement.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#0B2545]">
            {t(language, 'navAgreements')}
          </h2>
          <p className="mt-1 text-base text-[#52637A]">
            {t(language, 'agreementsSub')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/agreements/new')}
          className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t(language, 'uploadAgreementBtn')}
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          <div className="h-24 rounded-xl border border-[#D9E2EC] bg-white" />
          <div className="h-24 rounded-xl border border-[#D9E2EC] bg-white" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-[#C0392B]/30 bg-white p-6">
          <p className="text-base text-[#C0392B]">{error}</p>
          <button
            type="button"
            onClick={load}
            className="mt-4 min-h-[44px] px-4 rounded-lg bg-[#0FA3A3] text-white font-medium cursor-pointer"
          >
            {t(language, 'tryAgain')}
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-[#D9E2EC] bg-white p-8 text-center">
          <FileText className="w-8 h-8 text-[#0FA3A3] mx-auto" />
          <h3 className="mt-3 text-xl font-semibold text-[#0B2545]">
            {t(language, 'noAgreementsTitle')}
          </h3>
          <p className="mt-2 text-base text-[#52637A] max-w-md mx-auto">
            {t(language, 'noAgreementsDesc')}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/agreements/new')}
              className="min-h-[44px] px-5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] cursor-pointer"
            >
              {t(language, 'uploadAgreementBtn')}
            </button>
            <button
              type="button"
              onClick={onTrySample}
              disabled={busySample}
              className="min-h-[44px] px-5 rounded-lg border border-[#0B2545] text-[#0B2545] font-semibold hover:bg-[#F3F6F9] cursor-pointer"
            >
              {busySample ? t(language, 'loading') : t(language, 'trySampleAgreement')}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((agr) => (
            <div
              key={agr.id}
              className="rounded-xl border border-[#D9E2EC] bg-white p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                {renamingId === agr.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      className="min-h-[40px] flex-1 max-w-md rounded-lg border border-[#D9E2EC] px-3 text-base"
                      aria-label={t(language, 'rename')}
                    />
                    <button
                      type="button"
                      onClick={() => handleRename(agr.id)}
                      className="min-h-[40px] px-4 rounded-lg bg-[#0FA3A3] text-white text-sm font-semibold cursor-pointer"
                    >
                      {t(language, 'save')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingId(null)}
                      className="min-h-[40px] px-3 rounded-lg border border-[#D9E2EC] text-sm cursor-pointer"
                    >
                      {t(language, 'cancel')}
                    </button>
                  </div>
                ) : (
                  <h3 className="text-lg font-semibold text-[#0B2545] truncate">
                    {localizeDynamicText(language, agr.name)}
                  </h3>
                )}

                <p className="mt-1 text-sm text-[#52637A] tabular-nums">
                  {localizeDynamicText(language, agr.propertyName)} · {localizeState(language, agr.state)} ·{' '}
                  {t(language, 'uploadedOn')}{' '}
                  {new Date(agr.createdAt).toLocaleDateString('en-IN')} · {t(language, 'statusLabel')}:{' '}
                  <span className="font-medium text-[#0B2545]">
                    {localizeDynamicText(language, agr.status)}
                  </span>
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  <RiskChip severity="High" count={agr.riskCounts.high} lang={language} />
                  <RiskChip severity="Medium" count={agr.riskCounts.medium} lang={language} />
                  <RiskChip severity="Low" count={agr.riskCounts.low} lang={language} />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate(`/agreements/${agr.id}`)}
                  className="min-h-[44px] px-4 rounded-lg bg-[#0FA3A3] text-white text-sm font-semibold hover:bg-[#0B8282] cursor-pointer"
                >
                  {t(language, 'openReport')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingId(agr.id);
                    setRenameValue(agr.name);
                  }}
                  aria-label={`${t(language, 'rename')} ${agr.name}`}
                  className="min-h-[44px] px-3.5 rounded-lg border border-[#D9E2EC] text-sm font-medium text-[#0B2545] hover:bg-[#F3F6F9] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>{t(language, 'rename')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(agr)}
                  aria-label={`${t(language, 'delete')} ${agr.name}`}
                  className="min-h-[44px] px-3.5 rounded-lg border border-[#D9E2EC] text-sm font-medium text-[#C0392B] hover:bg-[#C0392B]/5 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{t(language, 'delete')}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={t(language, 'deleteAgreementTitle')}
        message={t(language, 'deleteAgreementMsg')}
        confirmLabel={t(language, 'deletePermanently')}
        cancelLabel={t(language, 'cancel')}
        busyLabel={t(language, 'working')}
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
}

export function UploadAgreementPage({
  profile,
  language,
  onNavigate,
  onTrySample,
  onConnectDrive,
  onToast,
}: {
  profile: UserProfile;
  language: LanguageCode;
  onNavigate: (path: string) => void;
  onTrySample: () => void;
  onConnectDrive: () => Promise<boolean>;
  onToast: (msg: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [state, setState] = useState(profile.state || 'Karnataka');
  const [landlordName, setLandlordName] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [manualMode, setManualMode] = useState(false);

  const [processingStep, setProcessingStep] = useState<number | null>(null);
  const [failedStep, setFailedStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Needs review editable extracted text screen
  const [reviewAgreementId, setReviewAgreementId] = useState<string | null>(null);
  const [reviewText, setReviewText] = useState('');
  const [reanalysing, setReanalysing] = useState(false);

  // Google Drive picker state
  const [driveOpen, setDriveOpen] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);

  const steps = [
    t(language, 'procStep1'),
    t(language, 'procStep2'),
    t(language, 'procStep3'),
    t(language, 'procStep4'),
    t(language, 'procStep5'),
  ];

  const handleFileSelected = (selected: File | null) => {
    setError(null);
    if (!selected) return;
    const allowed = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'text/plain',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ];
    if (!allowed.includes(selected.type)) {
      setError(t(language, 'fileLimitHint'));
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setError(t(language, 'fileLimitHint'));
      return;
    }
    setFile(selected);
    if (!name) setName(selected.name.replace(/\.[^.]+$/, ''));
  };

  const readFileBase64 = (f: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        resolve(res.includes(',') ? res.split(',')[1] : res);
      };
      reader.onerror = () => reject(new Error('Could not read file from your device.'));
      reader.readAsDataURL(f);
    });

  const handleAnalyse = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFailedStep(null);

    if (!file && !pastedText.trim()) {
      setError(t(language, 'selectAgreementFile'));
      return;
    }

    setProcessingStep(0);
    const timer = window.setInterval(() => {
      setProcessingStep((prev) => (prev !== null && prev < 3 ? prev + 1 : prev));
    }, 1800);

    try {
      let fileBase64: string | undefined;
      if (file) {
        fileBase64 = await readFileBase64(file);
      }
      setProcessingStep(1);
      const res = await apiFetch<{
        agreement: { id: string; extractedText: string };
        needsReview: boolean;
      }>('/api/agreements/upload', {
        method: 'POST',
        body: {
          name: name.trim() || file?.name.replace(/\.[^.]+$/, '') || 'Rental Agreement',
          state,
          landlordName: landlordName.trim(),
          fileName: file?.name,
          mimeType: file?.type || 'text/plain',
          fileSize: file?.size || pastedText.length,
          fileBase64,
          pastedText: pastedText.trim() || undefined,
        },
      });

      window.clearInterval(timer);
      setProcessingStep(4);

      if (res.needsReview) {
        setProcessingStep(null);
        setReviewAgreementId(res.agreement.id);
        setReviewText(res.agreement.extractedText);
        return;
      }

      onToast(t(language, 'toastSampleReady'));
      onNavigate(`/agreements/${res.agreement.id}`);
    } catch (err) {
      window.clearInterval(timer);
      setProcessingStep(null);
      if (err instanceof ApiError && err.failedStep) {
        setFailedStep(err.failedStep);
      } else {
        setFailedStep(t(language, 'procStep5'));
      }
      setError(
        err instanceof Error
          ? err.message
          : 'We could not analyse this agreement.',
      );
    }
  };

  const handleContinueFromReview = async () => {
    if (!reviewAgreementId) return;
    setReanalysing(true);
    setError(null);
    try {
      await apiFetch(`/api/agreements/${reviewAgreementId}/reanalyse`, {
        method: 'POST',
        body: { extractedText: reviewText },
      });
      onToast(t(language, 'toastSampleReady'));
      onNavigate(`/agreements/${reviewAgreementId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not continue analysis.');
    } finally {
      setReanalysing(false);
    }
  };

  const handleOpenDrive = async () => {
    setError(null);
    if (!getDriveAccessToken()) {
      const ok = await onConnectDrive();
      if (!ok) return;
    }
    setDriveOpen(true);
    setLoadingDrive(true);
    try {
      const res = await apiFetch<{ files: DriveFile[] }>('/api/drive/files', {
        includeDriveToken: true,
      });
      setDriveFiles(res.files);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t(language, 'toastDriveFailed'),
      );
      setDriveOpen(false);
    } finally {
      setLoadingDrive(false);
    }
  };

  const handleImportDriveFile = async (df: DriveFile) => {
    setDriveOpen(false);
    setProcessingStep(1);
    setError(null);
    try {
      const res = await apiFetch<{
        agreement: { id: string; extractedText: string };
        needsReview: boolean;
      }>('/api/drive/import', {
        method: 'POST',
        includeDriveToken: true,
        body: {
          fileId: df.id,
          fileName: df.name,
          mimeType: df.mimeType,
          state,
          landlordName: landlordName.trim(),
        },
      });
      setProcessingStep(null);
      if (res.needsReview) {
        setReviewAgreementId(res.agreement.id);
        setReviewText(res.agreement.extractedText);
        return;
      }
      onToast(`${t(language, 'importAndAnalyse')}: ${df.name}`);
      onNavigate(`/agreements/${res.agreement.id}`);
    } catch (err) {
      setProcessingStep(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not import this Google Drive file.',
      );
    }
  };

  // Check Extracted Text screen
  if (reviewAgreementId) {
    return (
      <div className="max-w-3xl space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-[#0B2545]">
            {t(language, 'checkExtractedTextTitle')}
          </h2>
          <p className="mt-1 text-base text-[#52637A]">
            {t(language, 'checkExtractedTextDesc')}
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-[#C0392B]/30 bg-white p-4 text-sm text-[#C0392B]">
            {error}
          </div>
        )}

        <div className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-4">
          <label htmlFor="review-extracted-text" className="block text-sm font-semibold text-[#0B2545]">
            {t(language, 'agreementTextEditable')}
          </label>
          <textarea
            id="review-extracted-text"
            rows={12}
            value={reviewText}
            onChange={(e) => setReviewText(e.target.value)}
            className="w-full rounded-lg border border-[#D9E2EC] p-3.5 text-base font-mono leading-relaxed"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleContinueFromReview}
              disabled={reanalysing || reviewText.trim().length < 20}
              className="min-h-[44px] px-5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] cursor-pointer disabled:opacity-60"
            >
              {reanalysing ? t(language, 'analysingDots') : t(language, 'continueAnalysis')}
            </button>
            <button
              type="button"
              onClick={() => setReviewAgreementId(null)}
              className="min-h-[44px] px-4 rounded-lg border border-[#D9E2EC] text-[#0B2545] font-medium cursor-pointer"
            >
              {t(language, 'uploadAnotherFile')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Live Processing screen
  if (processingStep !== null) {
    return (
      <div className="max-w-xl mx-auto rounded-xl border border-[#D9E2EC] bg-white p-6 sm:p-8">
        <h2 className="text-2xl font-bold text-[#0B2545]">
          {t(language, 'analysingAgreementTitle')}
        </h2>
        <p className="mt-1.5 text-base text-[#52637A]">
          {t(language, 'analysingPrivacyNote')}
        </p>

        <ol className="mt-6 space-y-3.5">
          {steps.map((label, idx) => {
            const done = idx < processingStep;
            const current = idx === processingStep;
            return (
              <li key={idx} className="flex items-center gap-3 text-base">
                {done ? (
                  <CheckCircle2 className="w-5 h-5 text-[#0FA3A3] shrink-0" />
                ) : current ? (
                  <Loader2 className="w-5 h-5 text-[#0FA3A3] animate-spin shrink-0" />
                ) : (
                  <Clock className="w-5 h-5 text-[#D9E2EC] shrink-0" />
                )}
                <span className={done || current ? 'font-medium text-[#0B2545]' : 'text-[#52637A]'}>
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#0B2545]">
            {t(language, 'uploadAgreementBtn')}
          </h2>
          <p className="mt-1 text-base text-[#52637A]">
            {t(language, 'uploadSubtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={onTrySample}
          className="min-h-[44px] px-4 rounded-lg border border-[#0B2545] bg-white text-sm font-semibold text-[#0B2545] hover:bg-[#F3F6F9] whitespace-nowrap cursor-pointer"
        >
          {t(language, 'trySampleAgreement')}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[#C0392B]/30 bg-white p-4 space-y-2"
        >
          <p className="text-base font-medium text-[#C0392B]">
            {failedStep ? `${t(language, 'stepFailedPrefix')} (${failedStep}): ` : ''}
            {error}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setManualMode(true)}
              className="text-sm font-semibold text-[#0FA3A3] hover:underline cursor-pointer"
            >
              {t(language, 'editTextManually')}
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleAnalyse} className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-6">
        {/* File Drop / Pick / Photo / Drive */}
        <div className="rounded-xl border-2 border-dashed border-[#D9E2EC] bg-[#F3F6F9] p-6 text-center">
          <Upload className="w-7 h-7 text-[#0FA3A3] mx-auto" />
          <p className="mt-2 text-base font-semibold text-[#0B2545]">
            {file
              ? `${file.name} (${(file.size / 1024).toFixed(0)} KB)`
              : t(language, 'selectAgreementFile')}
          </p>
          <p className="mt-1 text-sm text-[#52637A]">
            {t(language, 'fileLimitHint')}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
            <label className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0B2545] text-white text-sm font-semibold hover:bg-[#163A63] inline-flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>{t(language, 'chooseFile')}</span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx,.pptx,.txt"
                onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>

            <label className="min-h-[44px] px-4 py-2.5 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] text-sm font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-2 cursor-pointer">
              <Camera className="w-4 h-4 text-[#0FA3A3]" />
              <span>{t(language, 'takePhoto')}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              onClick={handleOpenDrive}
              className="min-h-[44px] px-4 py-2.5 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] text-sm font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-2 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4 text-[#0FA3A3]" />
              <span>{t(language, 'importGoogleDrive')}</span>
            </button>
          </div>
        </div>

        {/* Google Drive Picker Drawer */}
        {driveOpen && (
          <div className="rounded-xl border border-[#0FA3A3]/40 bg-[#F3F6F9] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0B2545]">
                {t(language, 'chooseDriveFile')}
              </h3>
              <button
                type="button"
                onClick={() => setDriveOpen(false)}
                className="text-sm font-medium text-[#52637A] hover:text-[#0B2545] cursor-pointer"
              >
                {t(language, 'close')}
              </button>
            </div>
            {loadingDrive ? (
              <p className="text-sm text-[#52637A]">{t(language, 'loadingDriveFiles')}</p>
            ) : driveFiles.length === 0 ? (
              <p className="text-sm text-[#52637A]">
                {t(language, 'noDriveFiles')}
              </p>
            ) : (
              <div className="divide-y divide-[#D9E2EC] rounded-lg border border-[#D9E2EC] bg-white max-h-60 overflow-y-auto">
                {driveFiles.map((df) => (
                  <button
                    key={df.id}
                    type="button"
                    onClick={() => handleImportDriveFile(df)}
                    className="w-full text-left px-4 py-3 hover:bg-[#F3F6F9] flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <span className="text-sm font-medium text-[#0B2545] truncate">
                      {df.name}
                    </span>
                    <span className="text-xs font-semibold text-[#0FA3A3] shrink-0">
                      {t(language, 'importAndAnalyse')}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Optional paste text mode */}
        <div>
          <button
            type="button"
            onClick={() => setManualMode((v) => !v)}
            className="text-sm font-semibold text-[#0FA3A3] hover:underline cursor-pointer"
          >
            {manualMode ? t(language, 'hidePasteBox') : t(language, 'pasteTextDirectly')}
          </button>
          {manualMode && (
            <textarea
              rows={7}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder={t(language, 'pasteTextPlaceholder')}
              className="mt-2 w-full rounded-lg border border-[#D9E2EC] p-3.5 text-base"
            />
          )}
        </div>

        {/* Metadata fields */}
        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="agr-nick" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'agreementNickname')}
            </label>
            <input
              id="agr-nick"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t(language, 'agreementNicknamePlaceholder')}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base"
            />
          </div>

          <div>
            <label htmlFor="agr-state" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'stateShortLabel')}
            </label>
            <select
              id="agr-state"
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
            <label htmlFor="agr-landlord" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'landlordNameOptional')}
            </label>
            <input
              id="agr-landlord"
              type="text"
              value={landlordName}
              onChange={(e) => setLandlordName(e.target.value)}
              placeholder={t(language, 'landlordPlaceholder')}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base"
            />
          </div>
        </div>

        <button
          type="submit"
          className="min-h-[48px] px-6 rounded-lg bg-[#0FA3A3] text-white font-semibold text-base hover:bg-[#0B8282] cursor-pointer"
        >
          {t(language, 'analyseAgreementBtn')}
        </button>
      </form>
    </div>
  );
}

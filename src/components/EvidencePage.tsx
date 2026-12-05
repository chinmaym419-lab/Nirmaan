import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  Columns2,
  Download,
  FolderPlus,
  Home,
  Lock,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, getDriveAccessToken } from '../lib/api.ts';
import { INDIAN_STATES } from '../lib/sampleData.ts';
import {
  localizeDynamicText,
  localizeState,
  t,
  type LanguageCode,
} from '../lib/i18n.ts';
import { buildEvidenceReportPdf, triggerDownload } from '../lib/pdfExport.ts';
import { ConfirmModal, type UserProfile } from './SharedUI.tsx';

interface EvidencePhoto {
  id: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  serverTimestamp: string;
  deviceTimestamp: string;
  sha256Hash: string;
  caption: string;
}

interface EvidenceItem {
  id: string;
  phase: 'move_in' | 'move_out';
  room: string;
  item: string;
  status: 'not_done' | 'done' | 'issue_found';
  notes: string;
  finalised: boolean;
  photos: EvidencePhoto[];
}

interface PropertyInfo {
  id: string;
  nickname: string;
  address: string;
  state: string;
  city: string;
  landlordName: string;
  moveInDate: string;
  moveInFinalised: boolean;
  moveInFinalisedAt: string | null;
  landlordDeductionsNote: string;
}

interface AiComparisonResult {
  summary: string;
  visibleChanges: string[];
  wearAssessment: string;
}

/**
 * Reads an image file and compresses large smartphone photos (> 1.2 MB)
 * to max 1600px JPEG (0.85) so uploads stay fast and reliable under server limits.
 */
async function preparePhotoDataUrl(
  file: File,
): Promise<{ dataUrl: string; mimeType: string }> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });

  // Small images or SVGs don't need canvas re-encoding
  if (file.size <= 1.2 * 1024 * 1024 || file.type === 'image/svg+xml') {
    return { dataUrl: rawDataUrl, mimeType: file.type || 'image/jpeg' };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1600;
      let width = img.width;
      let height = img.height;
      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: rawDataUrl, mimeType: file.type || 'image/jpeg' });
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const compressed = canvas.toDataURL('image/jpeg', 0.85);
      resolve({ dataUrl: compressed, mimeType: 'image/jpeg' });
    };
    img.onerror = () =>
      resolve({ dataUrl: rawDataUrl, mimeType: file.type || 'image/jpeg' });
    img.src = rawDataUrl;
  });
}

function BeforeAfterSlider({
  moveInPhoto,
  moveOutPhoto,
  roomLabel,
  language,
}: {
  moveInPhoto: EvidencePhoto;
  moveOutPhoto: EvidencePhoto;
  roomLabel: string;
  language: LanguageCode;
}) {
  const [splitPct, setSplitPct] = useState(50);

  return (
    <div className="space-y-2.5">
      <div className="relative w-full h-64 sm:h-72 rounded-xl overflow-hidden border border-[#D9E2EC] bg-[#F3F6F9] select-none">
        {/* Right / Bottom layer: Move-out photo */}
        <img
          src={moveOutPhoto.dataUrl}
          alt={`${roomLabel} — ${t(language, 'tabMoveOut')}`}
          className="absolute inset-0 w-full h-full object-cover"
        />

        {/* Left / Top clipped layer: Move-in photo */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
        >
          <img
            src={moveInPhoto.dataUrl}
            alt={`${roomLabel} — ${t(language, 'tabMoveIn')}`}
            className="absolute inset-0 w-full h-full object-cover"
          />
        </div>

        {/* Vertical divider line */}
        <div
          aria-hidden="true"
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow pointer-events-none"
          style={{ left: `${splitPct}%` }}
        >
          <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-[#0B2545] text-white border-2 border-white flex items-center justify-center">
            <ArrowLeftRight className="w-4 h-4" />
          </div>
        </div>

        {/* Corner tags */}
        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#0B2545]/85 text-white text-xs font-semibold">
          {t(language, 'tabMoveIn')}
        </span>
        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-[#0FA3A3]/90 text-white text-xs font-semibold">
          {t(language, 'tabMoveOut')}
        </span>

        {/* Accessible range input overlaid */}
        <input
          type="range"
          min={0}
          max={100}
          value={splitPct}
          onChange={(e) => setSplitPct(Number(e.target.value))}
          aria-label={t(language, 'compareModeSlider')}
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
        />
      </div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#52637A]">
        <span>{t(language, 'sliderDragHint')}</span>
        <span className="font-mono tabular-nums">
          {t(language, 'tabMoveIn')}: {splitPct}% · {t(language, 'tabMoveOut')}: {100 - splitPct}%
        </span>
      </div>
    </div>
  );
}

export function EvidencePage({
  profile,
  language,
  onConnectDrive,
  onToast,
}: {
  profile: UserProfile;
  language: LanguageCode;
  onConnectDrive: () => Promise<boolean>;
  onToast: (msg: string) => void;
}) {
  const [property, setProperty] = useState<PropertyInfo | null>(null);
  const [items, setItems] = useState<EvidenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'move_in' | 'move_out' | 'compare'>('move_in');
  const [uploadingItemId, setUploadingItemId] = useState<string | null>(null);
  const [finaliseOpen, setFinaliseOpen] = useState(false);
  const [finalising, setFinalising] = useState(false);
  const [deductionsNote, setDeductionsNote] = useState('');
  const [driveConfirmOpen, setDriveConfirmOpen] = useState(false);
  const [savingDrive, setSavingDrive] = useState(false);

  // Compare view controls
  const [compareFilter, setCompareFilter] = useState<'all' | 'ready' | 'issues'>('all');
  const [compareViewMode, setCompareViewMode] = useState<Record<string, 'side' | 'slider'>>({});
  const [aiComparingId, setAiComparingId] = useState<string | null>(null);
  const [aiResults, setAiResults] = useState<Record<string, AiComparisonResult>>({});

  // Add property empty-state form
  const [nickname, setNickname] = useState('');
  const [address, setAddress] = useState('');
  const [state, setState] = useState(profile.state || 'Karnataka');
  const [city, setCity] = useState(profile.city || 'Bengaluru');
  const [landlordName, setLandlordName] = useState('');
  const [moveInDate, setMoveInDate] = useState(new Date().toISOString().slice(0, 10));
  const [creatingProp, setCreatingProp] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        property: PropertyInfo | null;
        items: EvidenceItem[];
      }>('/api/evidence');
      setProperty(res.property);
      setItems(res.items);
      setDeductionsNote(res.property?.landlordDeductionsNote || '');
    } catch (err) {
      onToast(err instanceof Error ? err.message : t(language, 'errLoadDashboard'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreateProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingProp(true);
    try {
      await apiFetch('/api/properties', {
        method: 'POST',
        body: { nickname, address, state, city, landlordName, moveInDate },
      });
      await load();
      onToast(t(language, 'toastHomeAdded'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save home details.');
    } finally {
      setCreatingProp(false);
    }
  };

  const handleUpdateItem = async (
    itemId: string,
    patch: { status?: EvidenceItem['status']; notes?: string },
  ) => {
    setItems((prev) => prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it)));
    try {
      await apiFetch(`/api/evidence/items/${itemId}`, {
        method: 'PATCH',
        body: patch,
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update item.');
    }
  };

  const handlePhotoUpload = async (itemId: string, file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast(t(language, 'toastInvalidImage'));
      return;
    }

    setUploadingItemId(itemId);
    try {
      const { dataUrl, mimeType } = await preparePhotoDataUrl(file);
      if (dataUrl.length > 9.5 * 1024 * 1024) {
        onToast(t(language, 'toastImageTooLarge'));
        return;
      }

      const res = await apiFetch<{ photo: EvidencePhoto }>(
        `/api/evidence/items/${itemId}/photos`,
        {
          method: 'POST',
          body: {
            fileName: file.name,
            mimeType,
            dataUrl,
            deviceTimestamp: new Date(file.lastModified || Date.now()).toISOString(),
            caption: '',
          },
        },
      );
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? {
                ...it,
                status: it.status === 'not_done' ? 'done' : it.status,
                photos: [res.photo, ...it.photos],
              }
            : it,
        ),
      );
      onToast(t(language, 'toastPhotoSaved'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not upload photo.');
    } finally {
      setUploadingItemId(null);
    }
  };

  const handleDeletePhoto = async (itemId: string, photoId: string) => {
    try {
      await apiFetch(`/api/evidence/photos/${photoId}`, { method: 'DELETE' });
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? { ...it, photos: it.photos.filter((p) => p.id !== photoId) }
            : it,
        ),
      );
      onToast(t(language, 'toastPhotoRemoved'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove photo.');
    }
  };

  const handleFinaliseMoveIn = async () => {
    if (!property) return;
    setFinalising(true);
    try {
      await apiFetch('/api/evidence/finalise', {
        method: 'POST',
        body: { propertyId: property.id },
      });
      setFinaliseOpen(false);
      await load();
      onToast(t(language, 'toastMoveInFinalised'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not finalise move-in.');
    } finally {
      setFinalising(false);
    }
  };

  const handleSaveDeductions = async () => {
    if (!property) return;
    try {
      await apiFetch('/api/evidence/deductions', {
        method: 'PATCH',
        body: { propertyId: property.id, landlordDeductionsNote: deductionsNote },
      });
      onToast(t(language, 'toastDeductionsSaved'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save notes.');
    }
  };

  const handleExportPdf = () => {
    if (!property) return;
    const pdf = buildEvidenceReportPdf({ property, items });
    triggerDownload(pdf.blobUrl, pdf.fileName);
    onToast(t(language, 'toastEvidencePdfDone'));
  };

  const handleConfirmDriveSave = async () => {
    if (!property) return;
    setSavingDrive(true);
    try {
      if (!getDriveAccessToken()) {
        const ok = await onConnectDrive();
        if (!ok) {
          setDriveConfirmOpen(false);
          return;
        }
      }
      const pdf = buildEvidenceReportPdf({ property, items });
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

  const handleCompareWithAi = async (mi: EvidenceItem, mo: EvidenceItem) => {
    setAiComparingId(mi.id);
    try {
      const res = await apiFetch<{ comparison: AiComparisonResult }>(
        '/api/evidence/compare',
        {
          method: 'POST',
          body: {
            moveInItemId: mi.id,
            moveOutItemId: mo.id,
            moveInPhotoId: mi.photos[0]?.id,
            moveOutPhotoId: mo.photos[0]?.id,
            language,
          },
        },
      );
      setAiResults((prev) => ({ ...prev, [mi.id]: res.comparison }));
      onToast(t(language, 'toastAiCompareDone'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not compare photos.');
    } finally {
      setAiComparingId(null);
    }
  };

  const jumpToCompareRoom = (roomKey: string) => {
    setCompareFilter('all');
    setTab('compare');
    window.setTimeout(() => {
      document
        .getElementById(`compare-${roomKey}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const moveInItems = useMemo(
    () => items.filter((i) => i.phase === 'move_in'),
    [items],
  );
  const moveOutItems = useMemo(
    () => items.filter((i) => i.phase === 'move_out'),
    [items],
  );

  // Pair Move-in and Move-out items reliably by room+item key
  const pairedRooms = useMemo(() => {
    const moveOutByKey = new Map<string, EvidenceItem>();
    for (const mo of moveOutItems) {
      moveOutByKey.set(`${mo.room}::${mo.item}`, mo);
    }
    return moveInItems.map((mi, idx) => {
      const key = `${mi.room}::${mi.item}`;
      const mo = moveOutByKey.get(key) ?? moveOutItems[idx] ?? null;
      return { key, mi, mo };
    });
  }, [moveInItems, moveOutItems]);

  const readyToCompareCount = pairedRooms.filter(
    (p) => p.mi.photos.length > 0 && (p.mo?.photos.length ?? 0) > 0,
  ).length;

  const filteredComparePairs = pairedRooms.filter((p) => {
    if (compareFilter === 'ready') {
      return p.mi.photos.length > 0 && (p.mo?.photos.length ?? 0) > 0;
    }
    if (compareFilter === 'issues') {
      return p.mi.status === 'issue_found' || p.mo?.status === 'issue_found';
    }
    return true;
  });

  if (loading) {
    return <div className="h-64 rounded-xl border border-[#D9E2EC] bg-white" />;
  }

  // Empty state: Add your rented home
  if (!property) {
    return (
      <div className="max-w-xl space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-[#0B2545]">
            {t(language, 'navEvidence')}
          </h2>
          <p className="mt-1 text-base text-[#52637A]">
            {t(language, 'evidenceEmptyDesc')}
          </p>
        </div>

        <form
          onSubmit={handleCreateProperty}
          className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-[#0FA3A3]">
            <Home className="w-5 h-5" />
            <h3 className="text-lg font-semibold text-[#0B2545]">
              {t(language, 'addRentedHome')}
            </h3>
          </div>

          <div>
            <label htmlFor="prop-nick" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'homeNickname')}
            </label>
            <input
              id="prop-nick"
              required
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder={t(language, 'homeNicknamePlaceholder')}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
            />
          </div>

          <div>
            <label htmlFor="prop-addr" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'addressLabel')}
            </label>
            <input
              id="prop-addr"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={t(language, 'addressPlaceholder')}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prop-state" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'stateLabel')}
              </label>
              <select
                id="prop-state"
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
              <label htmlFor="prop-city" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'cityLabel')}
              </label>
              <input
                id="prop-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prop-landlord" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'landlordNameOptional')}
              </label>
              <input
                id="prop-landlord"
                value={landlordName}
                onChange={(e) => setLandlordName(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3.5 text-base"
              />
            </div>
            <div>
              <label htmlFor="prop-date" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'moveInDateLabel')}
              </label>
              <input
                id="prop-date"
                type="date"
                value={moveInDate}
                onChange={(e) => setMoveInDate(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={creatingProp}
            className="min-h-[48px] px-6 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] cursor-pointer disabled:opacity-60"
          >
            {creatingProp
              ? t(language, 'creatingChecklist')
              : t(language, 'createMoveInChecklist')}
          </button>
        </form>
      </div>
    );
  }

  const activeItems = tab === 'move_in' ? moveInItems : moveOutItems;

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          <p className="text-sm text-[#52637A]">
            {localizeState(language, property.city)}, {localizeState(language, property.state)} ·{' '}
            {t(language, 'moveInDateLabel')}: {property.moveInDate || t(language, 'notSet')}
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#0B2545]">
            {localizeDynamicText(language, property.nickname)}
          </h2>
          <p className="mt-1 text-sm text-[#52637A]">
            {localizeDynamicText(language, property.address)}
          </p>
          {property.moveInFinalised && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0FA3A3]">
              <Lock className="w-4 h-4" />
              <span>
                {t(language, 'moveInFinalisedBanner')} (
                {property.moveInFinalisedAt
                  ? new Date(property.moveInFinalisedAt).toLocaleString('en-IN')
                  : t(language, 'lockedLabel')}
                )
              </span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!property.moveInFinalised && (
            <button
              type="button"
              onClick={() => setFinaliseOpen(true)}
              className="min-h-[44px] px-4 rounded-lg border border-[#0B2545] bg-white text-[#0B2545] text-sm font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4 text-[#0FA3A3]" />
              <span>{t(language, 'finaliseMoveInBtn')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportPdf}
            className="min-h-[44px] px-4 rounded-lg bg-[#0FA3A3] text-white text-sm font-semibold hover:bg-[#0B8282] inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{t(language, 'exportEvidencePdf')}</span>
          </button>
          <button
            type="button"
            onClick={() => setDriveConfirmOpen(true)}
            className="min-h-[44px] px-4 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] text-sm font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-2 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 text-[#0FA3A3]" />
            <span>{t(language, 'saveToDrive')}</span>
          </button>
        </div>
      </section>

      <p className="text-sm text-[#52637A]">{t(language, 'evidencePdfNotice')}</p>

      {/* Tabs: Move-in | Move-out | Compare */}
      <div role="tablist" className="flex flex-wrap gap-2">
        {[
          {
            id: 'move_in' as const,
            label: `${t(language, 'tabMoveIn')} (${moveInItems.filter((i) => i.status !== 'not_done').length}/${moveInItems.length})`,
          },
          {
            id: 'move_out' as const,
            label: `${t(language, 'tabMoveOut')} (${moveOutItems.filter((i) => i.status !== 'not_done').length}/${moveOutItems.length})`,
          },
          {
            id: 'compare' as const,
            label: `${t(language, 'tabCompare')} (${readyToCompareCount}/${pairedRooms.length})`,
          },
        ].map((tItem) => (
          <button
            key={tItem.id}
            role="tab"
            type="button"
            aria-selected={tab === tItem.id}
            onClick={() => setTab(tItem.id)}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold cursor-pointer ${
              tab === tItem.id
                ? 'bg-[#0B2545] text-white'
                : 'bg-white border border-[#D9E2EC] text-[#0B2545] hover:bg-[#F3F6F9]'
            }`}
          >
            {tItem.label}
          </button>
        ))}
      </div>

      {tab === 'compare' ? (
        <div className="space-y-5">
          {/* Deductions Note */}
          <section className="rounded-xl border border-[#D9E2EC] bg-white p-5 space-y-3">
            <label htmlFor="deductions-note" className="block text-base font-semibold text-[#0B2545]">
              {t(language, 'deductionsHeading')}
            </label>
            <textarea
              id="deductions-note"
              rows={3}
              value={deductionsNote}
              onChange={(e) => setDeductionsNote(e.target.value)}
              placeholder={t(language, 'deductionsPlaceholder')}
              className="w-full rounded-lg border border-[#D9E2EC] p-3 text-base"
            />
            <button
              type="button"
              onClick={handleSaveDeductions}
              className="min-h-[44px] px-4 rounded-lg bg-[#0B2545] text-white text-sm font-semibold hover:bg-[#163A63] cursor-pointer"
            >
              {t(language, 'saveDeductionNotes')}
            </button>
          </section>

          {/* Summary + Filter bar */}
          <div className="rounded-xl border border-[#D9E2EC] bg-white p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <p className="text-sm font-medium text-[#0B2545]">
              {t(language, 'compareStatsSummary', {
                both: String(readyToCompareCount),
                total: String(pairedRooms.length),
              })}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: t(language, 'evidenceFilterAll') },
                  { id: 'ready', label: t(language, 'evidenceFilterReady') },
                  { id: 'issues', label: t(language, 'evidenceFilterIssues') },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setCompareFilter(f.id)}
                  className={`min-h-[38px] px-3 rounded-lg text-sm font-medium border cursor-pointer ${
                    compareFilter === f.id
                      ? 'bg-[#0B2545] text-white border-[#0B2545]'
                      : 'bg-white text-[#0B2545] border-[#D9E2EC] hover:bg-[#F3F6F9]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {filteredComparePairs.map(({ key, mi, mo }) => {
              const roomTitle = `${localizeDynamicText(language, mi.room)} — ${localizeDynamicText(language, mi.item)}`;
              const hasBothPhotos = mi.photos.length > 0 && Boolean(mo && mo.photos.length > 0);
              const mode = compareViewMode[mi.id] ?? 'side';
              const aiResult = aiResults[mi.id];

              return (
                <div
                  key={mi.id}
                  id={`compare-${key}`}
                  className="rounded-xl border border-[#D9E2EC] bg-white p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#0FA3A3]">
                        {localizeDynamicText(language, mi.room)}
                      </p>
                      <h3 className="text-base font-semibold text-[#0B2545]">
                        {localizeDynamicText(language, mi.item)}
                      </h3>
                    </div>

                    {hasBothPhotos && mo && (
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setCompareViewMode((prev) => ({ ...prev, [mi.id]: 'side' }))
                            }
                            className={`min-h-[36px] px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              mode === 'side'
                                ? 'bg-[#0B2545] text-white'
                                : 'text-[#0B2545] hover:bg-white'
                            }`}
                          >
                            <Columns2 className="w-3.5 h-3.5" />
                            <span>{t(language, 'compareModeSideBySide')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCompareViewMode((prev) => ({ ...prev, [mi.id]: 'slider' }))
                            }
                            className={`min-h-[36px] px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              mode === 'slider'
                                ? 'bg-[#0B2545] text-white'
                                : 'text-[#0B2545] hover:bg-white'
                            }`}
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>{t(language, 'compareModeSlider')}</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCompareWithAi(mi, mo)}
                          disabled={aiComparingId === mi.id}
                          className="min-h-[38px] px-3.5 rounded-lg bg-[#0FA3A3] text-white text-xs font-semibold hover:bg-[#0B8282] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>
                            {aiComparingId === mi.id
                              ? t(language, 'comparingWithAi')
                              : t(language, 'compareWithAiBtn')}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Interactive Before/After Slider when selected & both photos exist */}
                  {hasBothPhotos && mo && mode === 'slider' ? (
                    <BeforeAfterSlider
                      moveInPhoto={mi.photos[0]}
                      moveOutPhoto={mo.photos[0]}
                      roomLabel={roomTitle}
                      language={language}
                    />
                  ) : (
                    <div className="grid md:grid-cols-2 gap-4">
                      {/* Move-in column */}
                      <div className="rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[#0B2545]">
                            {t(language, 'tabMoveIn')} ({localizeDynamicText(language, mi.status)})
                          </p>
                          <label className="min-h-[34px] px-3 rounded-lg bg-[#0B2545] text-white text-xs font-semibold hover:bg-[#163A63] inline-flex items-center gap-1.5 cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {uploadingItemId === mi.id
                                ? t(language, 'uploadingPhoto')
                                : t(language, 'uploadMoveInPhotoBtn')}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={uploadingItemId === mi.id}
                              onChange={(e) => {
                                const f = e.target.files?.[0] ?? null;
                                e.target.value = '';
                                handlePhotoUpload(mi.id, f);
                              }}
                              className="sr-only"
                            />
                          </label>
                        </div>

                        <p className="text-sm text-[#52637A]">
                          {mi.notes ? localizeDynamicText(language, mi.notes) : t(language, 'noNotes')}
                        </p>

                        {mi.photos.length > 0 ? (
                          <div className="space-y-2">
                            {mi.photos.map((ph) => (
                              <div key={ph.id} className="rounded-lg border border-[#D9E2EC] bg-white p-2">
                                <img
                                  src={ph.dataUrl}
                                  alt={`${roomTitle} — ${t(language, 'tabMoveIn')}`}
                                  className="w-full h-44 object-cover rounded"
                                />
                                <p className="mt-1.5 text-xs text-[#52637A] font-mono tabular-nums">
                                  {t(language, 'serverTimeLabel')}:{' '}
                                  {new Date(ph.serverTimestamp).toLocaleString('en-IN')}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-[#52637A]">{t(language, 'noMoveInPhoto')}</p>
                        )}
                      </div>

                      {/* Move-out column */}
                      <div className="rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[#0B2545]">
                            {t(language, 'tabMoveOut')} (
                            {localizeDynamicText(language, mo?.status ?? 'not_done')})
                          </p>
                          {mo && (
                            <label className="min-h-[34px] px-3 rounded-lg bg-[#0FA3A3] text-white text-xs font-semibold hover:bg-[#0B8282] inline-flex items-center gap-1.5 cursor-pointer">
                              <Upload className="w-3.5 h-3.5" />
                              <span>
                                {uploadingItemId === mo.id
                                  ? t(language, 'uploadingPhoto')
                                  : t(language, 'uploadMoveOutPhotoBtn')}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={uploadingItemId === mo.id}
                                onChange={(e) => {
                                  const f = e.target.files?.[0] ?? null;
                                  e.target.value = '';
                                  handlePhotoUpload(mo.id, f);
                                }}
                                className="sr-only"
                              />
                            </label>
                          )}
                        </div>

                        <p className="text-sm text-[#52637A]">
                          {mo?.notes ? localizeDynamicText(language, mo.notes) : t(language, 'noNotes')}
                        </p>

                        {mo && mo.photos.length > 0 ? (
                          <div className="space-y-2">
                            {mo.photos.map((ph) => (
                              <div key={ph.id} className="rounded-lg border border-[#D9E2EC] bg-white p-2">
                                <img
                                  src={ph.dataUrl}
                                  alt={`${roomTitle} — ${t(language, 'tabMoveOut')}`}
                                  className="w-full h-44 object-cover rounded"
                                />
                                <p className="mt-1.5 text-xs text-[#52637A] font-mono tabular-nums">
                                  {t(language, 'serverTimeLabel')}:{' '}
                                  {new Date(ph.serverTimestamp).toLocaleString('en-IN')}
                                </p>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-[#52637A]">{t(language, 'noMoveOutPhoto')}</p>
                        )}
                      </div>
                    </div>
                  )}

                  {!hasBothPhotos && (
                    <p className="text-xs text-[#52637A]">{t(language, 'compareBothNeeded')}</p>
                  )}

                  {/* AI Visual Condition Comparison Output */}
                  {aiResult && (
                    <div className="rounded-lg border border-[#0FA3A3]/40 bg-[#F3F6F9] p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-[#0B2545]">
                        <Sparkles className="w-4 h-4 text-[#0FA3A3]" />
                        <h4 className="text-sm font-semibold">{t(language, 'aiComparisonTitle')}</h4>
                      </div>
                      <p className="text-sm text-[#0B2545] leading-relaxed">{aiResult.summary}</p>
                      {aiResult.visibleChanges.length > 0 && (
                        <div>
                          <p className="text-xs font-semibold text-[#52637A]">
                            {t(language, 'aiVisibleChanges')}:
                          </p>
                          <ul className="mt-1 list-disc list-inside space-y-1 text-sm text-[#52637A]">
                            {aiResult.visibleChanges.map((change, idx) => (
                              <li key={idx}>{change}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {aiResult.wearAssessment && (
                        <p className="text-xs text-[#52637A] border-t border-[#D9E2EC] pt-2">
                          <span className="font-semibold text-[#0B2545]">
                            {t(language, 'aiWearAssessment')}:{' '}
                          </span>
                          {aiResult.wearAssessment}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {activeItems.map((it) => {
            const lockedMoveIn = it.phase === 'move_in' && property.moveInFinalised;
            const isUploading = uploadingItemId === it.id;
            const roomKey = `${it.room}::${it.item}`;
            return (
              <div
                key={it.id}
                className="rounded-xl border border-[#D9E2EC] bg-white p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#0FA3A3]">
                      {localizeDynamicText(language, it.room)}
                    </p>
                    <h3 className="text-base font-semibold text-[#0B2545]">
                      {localizeDynamicText(language, it.item)}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`${t(language, 'statusLabel')} ${it.room} ${it.item}`}
                      value={it.status}
                      disabled={lockedMoveIn}
                      onChange={(e) =>
                        handleUpdateItem(it.id, {
                          status: e.target.value as EvidenceItem['status'],
                        })
                      }
                      className="min-h-[40px] rounded-lg border border-[#D9E2EC] px-3 text-sm bg-white disabled:opacity-60"
                    >
                      <option value="not_done">{localizeDynamicText(language, 'not_done')}</option>
                      <option value="done">{localizeDynamicText(language, 'done')}</option>
                      <option value="issue_found">
                        {localizeDynamicText(language, 'issue_found')}
                      </option>
                    </select>

                    {/* Primary Upload Photo button (Gallery / File Picker — NO capture attribute) */}
                    <label className="min-h-[40px] px-3.5 rounded-lg bg-[#0B2545] text-white text-sm font-semibold hover:bg-[#163A63] inline-flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-4 h-4" />
                      <span>
                        {isUploading
                          ? t(language, 'uploadingPhoto')
                          : t(language, 'uploadPhotoBtn')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isUploading}
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          e.target.value = '';
                          handlePhotoUpload(it.id, f);
                        }}
                        className="sr-only"
                      />
                    </label>

                    {/* Optional Camera Capture button for mobile */}
                    <label className="min-h-[40px] px-3.5 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] text-sm font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-1.5 cursor-pointer">
                      <Camera className="w-4 h-4 text-[#0FA3A3]" />
                      <span>{t(language, 'takePhotoBtn')}</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        disabled={isUploading}
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          e.target.value = '';
                          handlePhotoUpload(it.id, f);
                        }}
                        className="sr-only"
                      />
                    </label>

                    {/* Quick jump to Compare view for this room */}
                    <button
                      type="button"
                      onClick={() => jumpToCompareRoom(roomKey)}
                      className="min-h-[40px] px-3 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] text-sm font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeftRight className="w-4 h-4 text-[#0FA3A3]" />
                      <span>{t(language, 'compareRoomBtn')}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <input
                    type="text"
                    value={it.notes}
                    disabled={lockedMoveIn}
                    onChange={(e) => handleUpdateItem(it.id, { notes: e.target.value })}
                    placeholder={t(language, 'conditionNotePlaceholder')}
                    aria-label={`${t(language, 'noteLabel')} ${it.room} ${it.item}`}
                    className="w-full min-h-[42px] rounded-lg border border-[#D9E2EC] px-3.5 text-sm disabled:bg-[#F3F6F9]"
                  />
                </div>

                {it.photos.length > 0 && (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {it.photos.map((ph) => (
                      <div
                        key={ph.id}
                        className="rounded-lg border border-[#D9E2EC] bg-[#F3F6F9] p-2.5 space-y-1.5"
                      >
                        <img
                          src={ph.dataUrl}
                          alt={`${localizeDynamicText(language, it.room)} — ${ph.fileName}`}
                          className="w-full h-36 object-cover rounded border border-[#D9E2EC]"
                        />
                        <p className="text-xs font-medium text-[#0B2545] truncate">
                          {ph.fileName}
                        </p>
                        <p className="text-xs text-[#0B2545] font-mono tabular-nums">
                          {t(language, 'serverTimeLabel')}:{' '}
                          {new Date(ph.serverTimestamp).toLocaleString('en-IN')}
                        </p>
                        <p className="text-xs text-[#52637A] font-mono tabular-nums truncate">
                          {t(language, 'deviceTimeLabel')}: {ph.deviceTimestamp || 'N/A'}
                        </p>
                        <p className="text-xs text-[#52637A] font-mono truncate">
                          SHA-256: {ph.sha256Hash.slice(0, 18)}…
                        </p>
                        {!lockedMoveIn && (
                          <button
                            type="button"
                            onClick={() => handleDeletePhoto(it.id, ph.id)}
                            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#C0392B] hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t(language, 'removePhoto')}</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={finaliseOpen}
        title={t(language, 'finaliseModalTitle')}
        message={t(language, 'finaliseModalMsg')}
        confirmLabel={t(language, 'finaliseModalConfirm')}
        cancelLabel={t(language, 'cancel')}
        busyLabel={t(language, 'working')}
        busy={finalising}
        onConfirm={handleFinaliseMoveIn}
        onCancel={() => setFinaliseOpen(false)}
      />

      <ConfirmModal
        open={driveConfirmOpen}
        title={t(language, 'saveDriveEvidenceTitle')}
        message={t(language, 'saveDriveEvidenceMsg', {
          name: localizeDynamicText(language, property.nickname),
        })}
        confirmLabel={t(language, 'saveToDrive')}
        cancelLabel={t(language, 'cancel')}
        busyLabel={t(language, 'working')}
        busy={savingDrive}
        onConfirm={handleConfirmDriveSave}
        onCancel={() => setDriveConfirmOpen(false)}
      />
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Camera,
  FileText,
  IndianRupee,
  Sparkles,
  Upload,
  Wrench,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  localizeDynamicText,
  localizeState,
  t,
  type LanguageCode,
} from '../lib/i18n.ts';
import { RiskChip, type UserProfile } from './SharedUI.tsx';

interface DashboardData {
  isFirstTimeEmpty: boolean;
  nextActions: Array<{
    title: string;
    linkPath: string;
    severity: 'High' | 'Medium' | 'Low';
  }>;
  latestAgreement: {
    id: string;
    name: string;
    state: string;
    status: string;
    isSample: boolean;
    riskSummary: { high: number; medium: number; low: number };
  } | null;
  evidenceProgress: {
    hasProperty: boolean;
    propertyName: string | null;
    done: number;
    total: number;
    finalised: boolean;
  };
  rentSummary: {
    monthlyRent: number;
    dueDay: number;
    landlordName: string;
    lastPayment: { month: string; amount: number; paidOn: string } | null;
  } | null;
  complaintsSummary: {
    openCount: number;
    latest: { id: string; title: string; status: string } | null;
  };
  unreadRemindersCount: number;
}

export function DashboardPage({
  profile,
  language,
  onNavigate,
  onTrySample,
  busySample,
}: {
  profile: UserProfile;
  language: LanguageCode;
  onNavigate: (path: string) => void;
  onTrySample: () => void;
  busySample: boolean;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(language, 'errLoadDashboard'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const firstName = profile.fullName.split(' ')[0] || t(language, 'tenantFallback');

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 rounded-lg bg-[#D9E2EC]/70" />
        <div className="h-44 rounded-xl border border-[#D9E2EC] bg-white" />
        <div className="grid sm:grid-cols-3 gap-4">
          <div className="h-32 rounded-xl border border-[#D9E2EC] bg-white" />
          <div className="h-32 rounded-xl border border-[#D9E2EC] bg-white" />
          <div className="h-32 rounded-xl border border-[#D9E2EC] bg-white" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-[#C0392B]/30 bg-white p-6">
        <p className="text-base font-medium text-[#C0392B]">
          {error || t(language, 'errLoadDashboard')}
        </p>
        <button
          type="button"
          onClick={load}
          className="mt-4 min-h-[44px] px-4 rounded-lg bg-[#0FA3A3] text-white font-medium cursor-pointer"
        >
          {t(language, 'tryAgain')}
        </button>
      </div>
    );
  }

  // First-time empty state
  if (data.isFirstTimeEmpty) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545]">
            {t(language, 'welcomeHi')}, {firstName}
          </h2>
          <p className="mt-1 text-base text-[#52637A]">
            {localizeState(language, profile.city)}, {localizeState(language, profile.state)} ·{' '}
            {t(language, 'dashboardEmptySub')}
          </p>
        </div>

        <section
          className={`rounded-xl border bg-white p-6 sm:p-8 ${
            profile.firstGoal === 'review' ? 'border-[#0FA3A3]' : 'border-[#D9E2EC]'
          }`}
        >
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-xl bg-[#F3F6F9] text-[#0FA3A3] shrink-0">
              <Upload className="w-6 h-6" />
            </div>
            <div className="flex-1">
              <h3 className="text-xl font-semibold text-[#0B2545]">
                {t(language, 'uploadFirstTitle')}
              </h3>
              <p className="mt-2 text-base text-[#52637A] max-w-2xl leading-relaxed">
                {t(language, 'uploadFirstDesc')}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('/agreements/new')}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] cursor-pointer"
                >
                  {t(language, 'uploadAgreementBtn')}
                </button>
                <button
                  type="button"
                  onClick={onTrySample}
                  disabled={busySample}
                  className="min-h-[44px] px-2 text-base font-medium text-[#0FA3A3] hover:underline cursor-pointer disabled:opacity-60"
                >
                  {busySample ? t(language, 'loadingSample') : t(language, 'trySampleAgreement')}
                </button>
              </div>
            </div>
          </div>
        </section>

        <div className="grid md:grid-cols-3 gap-5">
          {[
            {
              goal: 'evidence',
              path: '/evidence',
              title: t(language, 'navEvidence'),
              desc: t(language, 'dashCardEvidenceDesc'),
              icon: Camera,
            },
            {
              goal: 'rent',
              path: '/rent',
              title: t(language, 'navRent'),
              desc: t(language, 'dashCardRentDesc'),
              icon: IndianRupee,
            },
            {
              goal: 'ask',
              path: '/ask',
              title: t(language, 'navAskAi'),
              desc: t(language, 'dashCardAskDesc'),
              icon: Sparkles,
            },
          ].map((card) => {
            const Icon = card.icon;
            const highlighted = profile.firstGoal === card.goal;
            return (
              <button
                key={card.path}
                type="button"
                onClick={() => onNavigate(card.path)}
                className={`text-left rounded-xl border bg-white p-5 hover:bg-[#F3F6F9]/50 transition-colors cursor-pointer ${
                  highlighted ? 'border-[#0FA3A3]' : 'border-[#D9E2EC]'
                }`}
              >
                <Icon className="w-5 h-5 text-[#0FA3A3]" />
                <h3 className="mt-3 text-lg font-semibold text-[#0B2545]">{card.title}</h3>
                <p className="mt-1.5 text-base text-[#52637A]">{card.desc}</p>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Returning-user layout
  const pct =
    data.evidenceProgress.total > 0
      ? Math.round((data.evidenceProgress.done / data.evidenceProgress.total) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545]">
            {t(language, 'welcomeHi')}, {firstName}
          </h2>
          <p className="mt-1 text-base text-[#52637A]">
            {localizeState(language, profile.city)}, {localizeState(language, profile.state)} ·{' '}
            {t(language, 'dashboardReturningSub')}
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

      {/* 1. Next actions strip */}
      {data.nextActions.length > 0 && (
        <section aria-label="Next actions" className="grid md:grid-cols-3 gap-4">
          {data.nextActions.map((act, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => onNavigate(act.linkPath)}
              className="text-left rounded-xl border border-[#D9E2EC] bg-white p-4 hover:border-[#0FA3A3] transition-colors flex items-center justify-between gap-3 cursor-pointer"
            >
              <div>
                <RiskChip severity={act.severity} lang={language} />
                <p className="mt-2 text-base font-medium text-[#0B2545]">
                  {localizeDynamicText(language, act.title)}
                </p>
              </div>
              <ArrowRight className="w-5 h-5 text-[#52637A] shrink-0" />
            </button>
          ))}
        </section>
      )}

      {/* 2. Latest Agreement card */}
      <section className="rounded-xl border border-[#D9E2EC] bg-white p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm text-[#52637A]">
              <FileText className="w-4 h-4 text-[#0FA3A3]" />
              <span>{t(language, 'latestAgreementTitle')}</span>
              {data.latestAgreement?.isSample && <span>· {t(language, 'sampleLabel')}</span>}
            </div>
            <h3 className="mt-1.5 text-xl font-semibold text-[#0B2545]">
              {data.latestAgreement
                ? localizeDynamicText(language, data.latestAgreement.name)
                : t(language, 'noAgreementYet')}
            </h3>
            {data.latestAgreement && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <RiskChip
                  severity="High"
                  count={data.latestAgreement.riskSummary.high}
                  lang={language}
                />
                <RiskChip
                  severity="Medium"
                  count={data.latestAgreement.riskSummary.medium}
                  lang={language}
                />
                <RiskChip
                  severity="Low"
                  count={data.latestAgreement.riskSummary.low}
                  lang={language}
                />
              </div>
            )}
          </div>
          {data.latestAgreement ? (
            <button
              type="button"
              onClick={() => onNavigate(`/agreements/${data.latestAgreement!.id}`)}
              className="min-h-[44px] px-5 py-2.5 rounded-lg border border-[#0B2545] bg-white text-[#0B2545] font-semibold hover:bg-[#F3F6F9] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(language, 'openReport')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('/agreements/new')}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(language, 'uploadAgreementBtn')}
            </button>
          )}
        </div>
      </section>

      {/* 3, 4, 5: Deposit Protection, Rent, Open Complaints */}
      <div className="grid lg:grid-cols-3 gap-5">
        <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm text-[#52637A]">
              <Camera className="w-4 h-4 text-[#0FA3A3]" />
              <span>{t(language, 'depositProtection')}</span>
            </div>
            <h3 className="mt-2 text-lg font-semibold text-[#0B2545] tabular-nums">
              {t(language, 'moveInProgressText', {
                done: String(data.evidenceProgress.done),
                total: String(data.evidenceProgress.total),
              })}
            </h3>
            <div className="mt-3 h-2.5 w-full rounded-full bg-[#F3F6F9] overflow-hidden border border-[#D9E2EC]">
              <div
                className="h-full bg-[#0FA3A3]"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-2 text-sm text-[#52637A]">
              {data.evidenceProgress.finalised
                ? t(language, 'moveInLockedNote')
                : t(language, 'moveInUnlockNote')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/evidence')}
            className="mt-5 min-h-[44px] w-full rounded-lg border border-[#D9E2EC] text-[#0B2545] font-semibold hover:bg-[#F3F6F9] cursor-pointer"
          >
            {t(language, 'continueChecklist')}
          </button>
        </section>

        <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm text-[#52637A]">
              <IndianRupee className="w-4 h-4 text-[#0FA3A3]" />
              <span>{t(language, 'rentTrackerTitle')}</span>
            </div>
            {data.rentSummary ? (
              <>
                <h3 className="mt-2 text-lg font-semibold text-[#0B2545] tabular-nums">
                  ₹{data.rentSummary.monthlyRent.toLocaleString('en-IN')} ·{' '}
                  {t(language, 'dueDayText', { day: String(data.rentSummary.dueDay) })}
                </h3>
                <p className="mt-2 text-sm text-[#52637A] tabular-nums">
                  {data.rentSummary.lastPayment
                    ? t(language, 'lastPaymentText', {
                        amount: data.rentSummary.lastPayment.amount.toLocaleString('en-IN'),
                        month: data.rentSummary.lastPayment.month,
                        paidOn: data.rentSummary.lastPayment.paidOn,
                      })
                    : t(language, 'noRentLogged')}
                </p>
              </>
            ) : (
              <>
                <h3 className="mt-2 text-lg font-semibold text-[#0B2545]">
                  {t(language, 'noRentPlan')}
                </h3>
                <p className="mt-2 text-sm text-[#52637A]">
                  {t(language, 'noRentPlanDesc')}
                </p>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/rent')}
            className="mt-5 min-h-[44px] w-full rounded-lg border border-[#D9E2EC] text-[#0B2545] font-semibold hover:bg-[#F3F6F9] cursor-pointer"
          >
            {t(language, 'logPayment')}
          </button>
        </section>

        <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm text-[#52637A]">
              <Wrench className="w-4 h-4 text-[#0FA3A3]" />
              <span>{t(language, 'openComplaintsTitle')}</span>
            </div>
            <h3 className="mt-2 text-lg font-semibold text-[#0B2545] tabular-nums">
              {data.complaintsSummary.openCount === 1
                ? t(language, 'openIssueSingle')
                : t(language, 'openIssuesCount', {
                    count: String(data.complaintsSummary.openCount),
                  })}
            </h3>
            <p className="mt-2 text-sm text-[#52637A]">
              {data.complaintsSummary.latest
                ? t(language, 'latestComplaintText', {
                    title: localizeDynamicText(language, data.complaintsSummary.latest.title),
                    status: localizeDynamicText(language, data.complaintsSummary.latest.status),
                  })
                : t(language, 'noComplaintsYet')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/complaints')}
            className="mt-5 min-h-[44px] w-full rounded-lg border border-[#D9E2EC] text-[#0B2545] font-semibold hover:bg-[#F3F6F9] cursor-pointer"
          >
            {t(language, 'viewComplaints')}
          </button>
        </section>
      </div>
    </div>
  );
}

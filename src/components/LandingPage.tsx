import React, { useState } from 'react';
import {
  Camera,
  ChevronDown,
  FileText,
  IndianRupee,
  MessageSquare,
  Shield,
  Sparkles,
  Upload,
  Wrench,
} from 'lucide-react';
import { t, type LanguageCode } from '../lib/i18n.ts';
import { DisclaimerFooter, LanguageSwitcher, RiskChip } from './SharedUI.tsx';

export function LandingPage({
  language,
  onLanguageChange,
  onNavigate,
  onTrySample,
  busySample,
}: {
  language: LanguageCode;
  onLanguageChange: (lang: LanguageCode) => void;
  onNavigate: (path: string) => void;
  onTrySample: () => void;
  busySample: boolean;
}) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const features = [
    {
      title: t(language, 'feat1Title'),
      desc: t(language, 'feat1Desc'),
      icon: FileText,
      planned: false,
    },
    {
      title: t(language, 'feat2Title'),
      desc: t(language, 'feat2Desc'),
      icon: Shield,
      planned: false,
    },
    {
      title: t(language, 'feat3Title'),
      desc: t(language, 'feat3Desc'),
      icon: MessageSquare,
      planned: false,
    },
    {
      title: t(language, 'feat4Title'),
      desc: t(language, 'feat4Desc'),
      icon: Camera,
      planned: false,
    },
    {
      title: t(language, 'feat5Title'),
      desc: t(language, 'feat5Desc'),
      icon: IndianRupee,
      planned: false,
    },
    {
      title: t(language, 'feat6Title'),
      desc: t(language, 'feat6Desc'),
      icon: Sparkles,
      planned: false,
    },
    {
      title: t(language, 'feat7Title'),
      desc: t(language, 'feat7Desc'),
      icon: Wrench,
      planned: true,
    },
    {
      title: t(language, 'feat8Title'),
      desc: t(language, 'feat8Desc'),
      icon: FileText,
      planned: true,
    },
    {
      title: t(language, 'feat9Title'),
      desc: t(language, 'feat9Desc'),
      icon: Shield,
      planned: true,
    },
  ];

  const faqs = [
    { q: t(language, 'faq1Q'), a: t(language, 'faq1A') },
    { q: t(language, 'faq2Q'), a: t(language, 'faq2A') },
    { q: t(language, 'faq3Q'), a: t(language, 'faq3A') },
    { q: t(language, 'faq4Q'), a: t(language, 'faq4A') },
    { q: t(language, 'faq5Q'), a: t(language, 'faq5A') },
  ];

  return (
    <div className="min-h-screen bg-[#F3F6F9] text-[#0B2545] flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-[#D9E2EC]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#top"
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-[#0B2545] whitespace-nowrap shrink-0"
          >
            <Shield className="w-5 h-5 text-[#0FA3A3]" aria-hidden="true" />
            <span>{t(language, 'brandName')}</span>
          </a>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#52637A]">
            <a href="#how-it-works" className="hover:text-[#0B2545] whitespace-nowrap shrink-0">
              {t(language, 'navHowItWorks')}
            </a>
            <a href="#features" className="hover:text-[#0B2545] whitespace-nowrap shrink-0">
              {t(language, 'navFeatures')}
            </a>
            <a href="#faq" className="hover:text-[#0B2545] whitespace-nowrap shrink-0">
              {t(language, 'navFaq')}
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <LanguageSwitcher language={language} onChange={onLanguageChange} compact />
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="min-h-[40px] px-3 py-2 text-sm font-medium text-[#0B2545] hover:text-[#0FA3A3] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(language, 'logIn')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/signup')}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0FA3A3] text-white text-sm font-medium hover:bg-[#0B8282] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(language, 'getStarted')}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero */}
        <section className="bg-white border-b border-[#D9E2EC]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7">
              <p className="text-sm font-medium text-[#52637A]">
                {t(language, 'brandName')} · {t(language, 'brandTag')}
              </p>
              <h1 className="mt-3 text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[#0B2545] leading-tight">
                {t(language, 'heroHeadline')}
              </h1>
              <p className="mt-4 text-base sm:text-lg text-[#52637A] leading-relaxed max-w-2xl">
                {t(language, 'heroSubtext')}
              </p>

              <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('/signup')}
                  className="min-h-[48px] px-6 py-3 rounded-lg bg-[#0FA3A3] text-white font-semibold text-base hover:bg-[#0B8282] transition-colors whitespace-nowrap cursor-pointer"
                >
                  {t(language, 'getStartedFree')}
                </button>
                <button
                  type="button"
                  onClick={onTrySample}
                  disabled={busySample}
                  className="min-h-[48px] px-6 py-3 rounded-lg border border-[#0B2545] bg-white text-[#0B2545] font-semibold text-base hover:bg-[#F3F6F9] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {busySample ? t(language, 'loadingSample') : t(language, 'trySampleAgreement')}
                </button>
              </div>
              <p className="mt-4 text-sm text-[#52637A]">
                {t(language, 'heroHint')}
              </p>
            </div>

            {/* Static Sample Risk Report Preview (What you get) */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-[#D9E2EC] bg-[#F3F6F9] p-5">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#D9E2EC]">
                  <div>
                    <p className="text-sm font-semibold text-[#0B2545]">
                      {t(language, 'sampleCardTitle')}
                    </p>
                    <p className="text-sm text-[#52637A]">
                      {t(language, 'sampleCardMeta')}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-[#52637A] border border-[#D9E2EC] bg-white px-2.5 py-0.5 rounded-md">
                    {t(language, 'sampleLabel')}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <RiskChip severity="High" count={3} lang={language} />
                  <RiskChip severity="Medium" count={8} lang={language} />
                  <RiskChip severity="Low" count={1} lang={language} />
                </div>

                <div className="mt-4 space-y-3">
                  <div className="rounded-lg border border-[#D9E2EC] bg-white p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#0B2545]">
                        {t(language, 'sampleCardClause1Title')}
                      </p>
                      <RiskChip severity="High" lang={language} />
                    </div>
                    <p className="mt-1.5 text-sm text-[#52637A]">
                      {t(language, 'sampleCardClause1Quote')}
                    </p>
                    <p className="mt-1.5 text-sm text-[#0B2545]">
                      {t(language, 'sampleCardClause1Note')}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#D9E2EC] bg-white p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#0B2545]">
                        {t(language, 'sampleCardClause2Title')}
                      </p>
                      <RiskChip severity="High" lang={language} />
                    </div>
                    <p className="mt-1.5 text-sm text-[#52637A]">
                      {t(language, 'sampleCardClause2Note')}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works (4 steps) */}
        <section id="how-it-works" className="max-w-6xl mx-auto px-4 sm:px-6 py-14">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545]">
            {t(language, 'howItWorksTitle')}
          </h2>
          <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              { num: '01', title: t(language, 'step1Title'), desc: t(language, 'step1Desc'), icon: Upload },
              { num: '02', title: t(language, 'step2Title'), desc: t(language, 'step2Desc'), icon: FileText },
              { num: '03', title: t(language, 'step3Title'), desc: t(language, 'step3Desc'), icon: MessageSquare },
              { num: '04', title: t(language, 'step4Title'), desc: t(language, 'step4Desc'), icon: Camera },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.num}
                  className="rounded-xl border border-[#D9E2EC] bg-white p-5"
                >
                  <div className="flex items-center gap-2.5 text-[#0FA3A3]">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                    <span className="text-sm font-semibold text-[#52637A] tabular-nums">
                      {step.num}
                    </span>
                  </div>
                  <h3 className="mt-3 text-lg font-semibold text-[#0B2545]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-base text-[#52637A] leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Features (9 cards, Planned clearly marked) */}
        <section id="features" className="bg-white border-y border-[#D9E2EC]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545]">
              {t(language, 'featuresTitle')}
            </h2>
            <p className="mt-2 text-base text-[#52637A]">
              {t(language, 'featuresSubtitle')}
            </p>
            <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {features.map((f, idx) => {
                const Icon = f.icon;
                return (
                  <div
                    key={idx}
                    className={`rounded-xl border border-[#D9E2EC] p-5 ${
                      f.planned ? 'bg-[#F3F6F9] opacity-75' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Icon
                        className={`w-5 h-5 shrink-0 ${
                          f.planned ? 'text-[#5B6B7B]' : 'text-[#0FA3A3]'
                        }`}
                        aria-hidden="true"
                      />
                      {f.planned && (
                        <span className="text-sm font-medium text-[#5B6B7B]">
                          {t(language, 'plannedTag')}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-3 text-lg font-semibold text-[#0B2545]">
                      {f.title}
                    </h3>
                    <p className="mt-2 text-base text-[#52637A] leading-relaxed">
                      {f.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Trust & Privacy */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14">
          <div className="rounded-xl border border-[#D9E2EC] bg-white p-6 sm:p-8">
            <h2 className="text-2xl font-bold text-[#0B2545]">
              {t(language, 'trustTitle')}
            </h2>
            <ul className="mt-5 grid md:grid-cols-3 gap-6">
              {[t(language, 'trust1'), t(language, 'trust2'), t(language, 'trust3')].map(
                (bullet, idx) => (
                  <li key={idx} className="text-base text-[#52637A] leading-relaxed">
                    <span className="block text-sm font-semibold text-[#0B2545] mb-1">
                      0{idx + 1}.
                    </span>
                    {bullet}
                  </li>
                ),
              )}
            </ul>
          </div>
        </section>

        {/* FAQ (5 questions) */}
        <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 pb-14">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0B2545]">
            {t(language, 'faqTitle')}
          </h2>
          <div className="mt-6 divide-y divide-[#D9E2EC] rounded-xl border border-[#D9E2EC] bg-white">
            {faqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx} className="p-5">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left font-semibold text-base text-[#0B2545] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-5 h-5 text-[#52637A] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-3 text-base text-[#52637A] leading-relaxed">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <DisclaimerFooter language={language} />
    </div>
  );
}

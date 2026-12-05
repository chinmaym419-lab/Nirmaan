import React, { useEffect, useState } from 'react';
import { Bell, Download, IndianRupee, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { localizeDynamicText, t, type LanguageCode } from '../lib/i18n.ts';
import { buildRentReceiptPdf, triggerDownload } from '../lib/pdfExport.ts';
import type { UserProfile } from './SharedUI.tsx';

interface RentPlan {
  id: string;
  monthlyRent: number;
  dueDay: number;
  landlordName: string;
  landlordPan: string;
  startDate: string;
  endDate: string;
}

interface RentPayment {
  id: string;
  month: string;
  amount: number;
  paidOn: string;
  method: string;
  reference: string;
  receiptNo: string;
  status: string;
}

export function RentPage({
  profile,
  language,
  onRefreshReminders,
  onToast,
}: {
  profile: UserProfile;
  language: LanguageCode;
  onRefreshReminders: () => void;
  onToast: (msg: string) => void;
}) {
  const [plan, setPlan] = useState<RentPlan | null>(null);
  const [payments, setPayments] = useState<RentPayment[]>([]);
  const [propertyAddress, setPropertyAddress] = useState('');
  const [loading, setLoading] = useState(true);

  // Plan edit fields
  const [monthlyRent, setMonthlyRent] = useState('12000');
  const [dueDay, setDueDay] = useState('5');
  const [landlordName, setLandlordName] = useState('');
  const [landlordPan, setLandlordPan] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [savingPlan, setSavingPlan] = useState(false);

  // Log payment form
  const [showLogForm, setShowLogForm] = useState(false);
  const [payMonth, setPayMonth] = useState(new Date().toISOString().slice(0, 7));
  const [payAmount, setPayAmount] = useState('12000');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState<'UPI' | 'Cash' | 'Bank transfer' | 'Other'>('UPI');
  const [payRef, setPayRef] = useState('');
  const [loggingPay, setLoggingPay] = useState(false);

  // Demo reminders
  const [notifyRent3d, setNotifyRent3d] = useState(false);
  const [notifyRentDue, setNotifyRentDue] = useState(false);
  const [notifyExpiryDays, setNotifyExpiryDays] = useState(30);
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        plan: RentPlan | null;
        payments: RentPayment[];
        property: { address: string } | null;
        preferences: {
          notifyRent3d: boolean;
          notifyRentDue: boolean;
          notifyExpiryDays: number;
        };
      }>('/api/rent');
      setPlan(res.plan);
      setPayments(res.payments);
      setPropertyAddress(res.property?.address || `${profile.city}, ${profile.state}`);
      if (res.plan) {
        setMonthlyRent(String(res.plan.monthlyRent));
        setDueDay(String(res.plan.dueDay));
        setLandlordName(res.plan.landlordName);
        setLandlordPan(res.plan.landlordPan);
        setStartDate(res.plan.startDate);
        setEndDate(res.plan.endDate);
        setPayAmount(String(res.plan.monthlyRent));
      }
      setNotifyRent3d(res.preferences.notifyRent3d);
      setNotifyRentDue(res.preferences.notifyRentDue);
      setNotifyExpiryDays(res.preferences.notifyExpiryDays);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load rent records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingPlan(true);
    try {
      const res = await apiFetch<{ plan: RentPlan }>('/api/rent/plan', {
        method: 'POST',
        body: {
          monthlyRent: Number(monthlyRent),
          dueDay: Number(dueDay),
          landlordName,
          landlordPan,
          startDate,
          endDate,
        },
      });
      setPlan(res.plan);
      setPayAmount(String(res.plan.monthlyRent));
      onToast(t(language, 'saveRentPlanBtn'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save rent plan.');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleLogPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan) {
      setError(t(language, 'noRentPlanDesc'));
      return;
    }
    setLoggingPay(true);
    setError(null);
    try {
      const res = await apiFetch<{ payment: RentPayment }>('/api/rent/payments', {
        method: 'POST',
        body: {
          rentPlanId: plan.id,
          month: payMonth,
          amount: Number(payAmount),
          paidOn: payDate,
          method: payMethod,
          reference: payRef,
          status: 'paid',
        },
      });
      setPayments((prev) => [res.payment, ...prev]);
      setShowLogForm(false);
      setPayRef('');
      onToast(`${t(language, 'savePaymentBtn')} (${res.payment.receiptNo})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log payment.');
    } finally {
      setLoggingPay(false);
    }
  };

  const handleDownloadReceipt = (p: RentPayment) => {
    const pdf = buildRentReceiptPdf({
      receiptNo: p.receiptNo || `NELE-${p.month}`,
      tenantName: profile.fullName,
      landlordName: plan?.landlordName || 'Landlord',
      landlordPan: plan?.landlordPan || undefined,
      propertyAddress,
      month: p.month,
      amount: p.amount,
      paidOn: p.paidOn,
      method: p.method,
      reference: p.reference,
    });
    triggerDownload(pdf.blobUrl, pdf.fileName);
    onToast(`${t(language, 'generateReceiptBtn')}: ${p.receiptNo}`);
  };

  const handleSaveReminders = async () => {
    try {
      const res = await apiFetch<{ message: string }>('/api/rent/reminders', {
        method: 'POST',
        body: { notifyRent3d, notifyRentDue, notifyExpiryDays },
      });
      setReminderNotice(res.message);
      onRefreshReminders();
      onToast(t(language, 'scheduleRemindersBtn'));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not schedule reminder.');
    }
  };

  if (loading) {
    return <div className="h-64 rounded-xl border border-[#D9E2EC] bg-white" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-[#0B2545]">{t(language, 'navRent')}</h2>
          <p className="mt-1 text-base text-[#52637A]">
            {t(language, 'rentSubtitle')}
          </p>
        </div>
        {plan && (
          <button
            type="button"
            onClick={() => setShowLogForm((v) => !v)}
            className="min-h-[44px] px-5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t(language, 'logPayment')}</span>
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-[#C0392B]/30 bg-white p-4 text-sm text-[#C0392B]">
          {error}
        </div>
      )}

      {/* Rent Plan Card */}
      <section className="rounded-xl border border-[#D9E2EC] bg-white p-6">
        <div className="flex items-center gap-2 mb-4">
          <IndianRupee className="w-5 h-5 text-[#0FA3A3]" />
          <h3 className="text-lg font-semibold text-[#0B2545]">
            {t(language, 'rentPlanTitle')}
          </h3>
        </div>
        <form onSubmit={handleSavePlan} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label htmlFor="rp-amount" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'monthlyRentLabel')}
            </label>
            <input
              id="rp-amount"
              type="number"
              min="1"
              required
              value={monthlyRent}
              onChange={(e) => setMonthlyRent(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="rp-day" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'dueDayOfMonthLabel')}
            </label>
            <input
              id="rp-day"
              type="number"
              min="1"
              max="31"
              required
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="rp-landlord" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'landlordNameLabel')}
            </label>
            <input
              id="rp-landlord"
              type="text"
              value={landlordName}
              onChange={(e) => setLandlordName(e.target.value)}
              placeholder={t(language, 'landlordPlaceholder')}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base"
            />
          </div>

          <div>
            <label htmlFor="rp-pan" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'landlordPanLabel')}
            </label>
            <input
              id="rp-pan"
              type="text"
              value={landlordPan}
              onChange={(e) => setLandlordPan(e.target.value.toUpperCase())}
              placeholder={t(language, 'landlordPanPlaceholder')}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base font-mono"
            />
            <p className="mt-1 text-xs text-[#52637A]">{t(language, 'receiptTaxNote')}</p>
          </div>

          <div>
            <label htmlFor="rp-start" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'startDateLabel')}
            </label>
            <input
              id="rp-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="rp-end" className="block text-sm font-medium text-[#0B2545]">
              {t(language, 'endDateLabel')}
            </label>
            <input
              id="rp-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base tabular-nums"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <button
              type="submit"
              disabled={savingPlan}
              className="min-h-[44px] px-5 rounded-lg bg-[#0B2545] text-white text-sm font-semibold hover:bg-[#163A63] cursor-pointer disabled:opacity-60"
            >
              {savingPlan ? t(language, 'saving') : t(language, 'saveRentPlanBtn')}
            </button>
          </div>
        </form>
      </section>

      {/* Log payment form */}
      {showLogForm && (
        <section className="rounded-xl border border-[#0FA3A3]/40 bg-white p-6">
          <h3 className="text-lg font-semibold text-[#0B2545]">
            {t(language, 'logRentPaymentTitle')}
          </h3>
          <form onSubmit={handleLogPayment} className="mt-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="pay-month" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'rentMonthLabel')}
              </label>
              <input
                id="pay-month"
                type="month"
                required
                value={payMonth}
                onChange={(e) => setPayMonth(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="pay-amount" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'amountPaidLabel')}
              </label>
              <input
                id="pay-amount"
                type="number"
                min="1"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="pay-date" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'datePaidLabel')}
              </label>
              <input
                id="pay-date"
                type="date"
                required
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="pay-method" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'paymentMethodLabel')}
              </label>
              <select
                id="pay-method"
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as any)}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base bg-white"
              >
                <option value="UPI">{localizeDynamicText(language, 'UPI')}</option>
                <option value="Bank transfer">{localizeDynamicText(language, 'Bank transfer')}</option>
                <option value="Cash">{localizeDynamicText(language, 'Cash')}</option>
                <option value="Other">{localizeDynamicText(language, 'Other')}</option>
              </select>
            </div>

            <div>
              <label htmlFor="pay-ref" className="block text-sm font-medium text-[#0B2545]">
                {t(language, 'utrRefLabel')}
              </label>
              <input
                id="pay-ref"
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder={t(language, 'utrRefPlaceholder')}
                className="mt-1.5 w-full min-h-[44px] rounded-lg border border-[#D9E2EC] px-3 text-base font-mono"
              />
            </div>

            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={loggingPay}
                className="min-h-[44px] px-5 rounded-lg bg-[#0FA3A3] text-white font-semibold hover:bg-[#0B8282] cursor-pointer"
              >
                {loggingPay ? t(language, 'saving') : t(language, 'savePaymentBtn')}
              </button>
              <button
                type="button"
                onClick={() => setShowLogForm(false)}
                className="min-h-[44px] px-4 rounded-lg border border-[#D9E2EC] text-[#0B2545] cursor-pointer"
              >
                {t(language, 'cancel')}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Payments Table / Stacked Cards */}
      <section className="rounded-xl border border-[#D9E2EC] bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-[#D9E2EC] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-[#0B2545]">
            {t(language, 'paymentHistoryTitle')}
          </h3>
          <span className="text-sm text-[#52637A]">{t(language, 'receiptTaxNote')}</span>
        </div>

        {payments.length === 0 ? (
          <div className="p-6 text-base text-[#52637A]">
            {t(language, 'noPaymentsEmpty')}
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#D9E2EC] bg-[#F3F6F9] text-sm text-[#52637A]">
                    <th className="py-3 px-4 font-semibold">{t(language, 'colMonth')}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t(language, 'colAmount')}</th>
                    <th className="py-3 px-4 font-semibold">{t(language, 'colPaidOn')}</th>
                    <th className="py-3 px-4 font-semibold">{t(language, 'colMethodRef')}</th>
                    <th className="py-3 px-4 font-semibold">{t(language, 'colReceipt')}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t(language, 'colAction')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D9E2EC] text-sm">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F3F6F9]/50">
                      <td className="py-3.5 px-4 font-semibold text-[#0B2545] tabular-nums">{p.month}</td>
                      <td className="py-3.5 px-4 text-right font-semibold text-[#0B2545] tabular-nums">
                        ₹{p.amount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-4 text-[#52637A] tabular-nums">{p.paidOn}</td>
                      <td className="py-3.5 px-4 text-[#52637A]">
                        {localizeDynamicText(language, p.method)}
                        {p.reference ? ` · ${p.reference}` : ''}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[#52637A]">{p.receiptNo}</td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDownloadReceipt(p)}
                          className="min-h-[38px] px-3 rounded-lg border border-[#D9E2EC] bg-white text-[#0B2545] font-semibold hover:bg-[#F3F6F9] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-4 h-4 text-[#0FA3A3]" />
                          <span>{t(language, 'generateReceiptBtn')}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked cards */}
            <div className="md:hidden divide-y divide-[#D9E2EC]">
              {payments.map((p) => (
                <div key={p.id} className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#0B2545] tabular-nums">{p.month}</span>
                    <span className="font-bold text-[#0B2545] tabular-nums">
                      ₹{p.amount.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <p className="text-sm text-[#52637A] tabular-nums">
                    {t(language, 'paidPrefix')} {p.paidOn} · {localizeDynamicText(language, p.method)}{' '}
                    {p.reference ? `· ${p.reference}` : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDownloadReceipt(p)}
                    className="min-h-[44px] w-full rounded-lg border border-[#D9E2EC] text-sm font-semibold text-[#0B2545] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#0FA3A3]" />
                    <span>
                      {t(language, 'generateReceiptBtn')} ({p.receiptNo})
                    </span>
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Reminders (Demo: in-app only) */}
      <section className="rounded-xl border border-[#D9E2EC] bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#0FA3A3]" />
            <h3 className="text-lg font-semibold text-[#0B2545]">
              {t(language, 'rentRemindersTitle')}
            </h3>
          </div>
          <span className="text-sm text-[#52637A]">
            {t(language, 'rentRemindersDemoNote')}
          </span>
        </div>

        <div className="space-y-3">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyRent3d}
              onChange={(e) => setNotifyRent3d(e.target.checked)}
              className="h-5 w-5 accent-[#0FA3A3]"
            />
            <span className="text-base text-[#0B2545]">{t(language, 'remind3DaysBefore')}</span>
          </label>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyRentDue}
              onChange={(e) => setNotifyRentDue(e.target.checked)}
              className="h-5 w-5 accent-[#0FA3A3]"
            />
            <span className="text-base text-[#0B2545]">{t(language, 'remindOnDueDate')}</span>
          </label>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label htmlFor="expiry-alert" className="text-base text-[#0B2545]">
              {t(language, 'agreementExpiryAlert')}:
            </label>
            <select
              id="expiry-alert"
              value={notifyExpiryDays}
              onChange={(e) => setNotifyExpiryDays(Number(e.target.value))}
              className="min-h-[42px] rounded-lg border border-[#D9E2EC] px-3 text-base bg-white"
            >
              <option value={0}>{t(language, 'expiryOff')}</option>
              <option value={60}>{t(language, 'expiry60Days')}</option>
              <option value={30}>{t(language, 'expiry30Days')}</option>
              <option value={7}>{t(language, 'expiry7Days')}</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={handleSaveReminders}
            className="min-h-[44px] px-5 rounded-lg bg-[#0FA3A3] text-white text-sm font-semibold hover:bg-[#0B8282] cursor-pointer"
          >
            {t(language, 'scheduleRemindersBtn')}
          </button>
          {reminderNotice && (
            <p className="text-sm font-medium text-[#0FA3A3]">{reminderNotice}</p>
          )}
        </div>
      </section>
    </div>
  );
}

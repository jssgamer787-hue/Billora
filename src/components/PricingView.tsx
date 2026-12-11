import React, { useState } from 'react';
import { Calendar, Check, ShieldCheck, Sparkles } from 'lucide-react';
import type { BillingCycle, BusinessProfile, PaidPlanId } from '../types/borebill';
import {
  BOREBILL_PLANS,
  MERCHANT_UPI_ID,
  calculatePlanPrice,
  formatINR,
} from '../utils/billing';
import { Tilt3DCard } from './Tilt3DCard';

interface PricingViewProps {
  business: BusinessProfile;
  onSelectPlanForPayment: (planId: PaidPlanId, cycle: BillingCycle) => void;
}

const PLAN_ORDER: PaidPlanId[] = ['starter', 'growth', 'enterprise'];

export function PricingView({ business, onSelectPlanForPayment }: PricingViewProps) {
  const [viewMode, setViewMode] = useState<'both' | 'monthly' | 'yearly'>('both');

  const renderPlanGrid = (cycle: BillingCycle) => (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch billora-3d-stage">
      {PLAN_ORDER.map((planId) => {
        const plan = BOREBILL_PLANS[planId];
        const calc = calculatePlanPrice(planId, cycle);
        const isCurrent =
          business.activePlan === planId &&
          business.billingCycle === cycle &&
          business.autopayStatus === 'active' &&
          !business.accessSuspended;
        const isPending =
          business.activePlan === planId &&
          business.billingCycle === cycle &&
          business.autopayStatus === 'pending';

        return (
          <Tilt3DCard
            key={`${cycle}-${planId}`}
            maxTilt={3}
            className={`bg-white rounded-2xl p-6 flex flex-col justify-between border ${
              plan.popular
                ? 'border-[#5643E8] ring-2 ring-[#5643E8]/20'
                : 'border-[#E6E8F0]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-xs mb-2">
                <span className="font-semibold text-slate-500">
                  {plan.tierLabel}
                </span>
                {plan.popular && (
                  <span className="font-bold text-[#EF6820]">Most Popular</span>
                )}
              </div>

              <h4 className="text-xl font-extrabold text-[#17182B]">
                {plan.name} {cycle === 'yearly' ? 'Annual' : 'Monthly'}
              </h4>
              <p className="text-xs text-slate-600 mt-1 min-h-[32px]">{plan.audience}</p>

              <div className="mt-4 pb-4 border-b border-slate-200">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="text-3xl font-extrabold font-mono tabular-nums text-[#17182B]"
                    data-testid={`plan-price-${cycle}-${planId}`}
                  >
                    {formatINR(calc.payableAmount, false)}
                  </span>
                  <span className="text-xs text-slate-500">
                    / {cycle === 'yearly' ? 'year' : 'month'}
                  </span>
                  {cycle === 'yearly' && (
                    <span className="ml-1.5 text-xs font-mono line-through text-slate-400">
                      {formatINR(calc.annualWithoutDiscount, false)}
                    </span>
                  )}
                </div>

                {cycle === 'yearly' ? (
                  <p className="mt-1.5 text-xs text-emerald-700 font-semibold font-mono">
                    Only {formatINR(calc.effectiveMonthlyPrice, false)}/mo · Save{' '}
                    {formatINR(calc.savingsAmount, false)} (20% off)
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-slate-500 font-mono">
                    Auto-debited monthly via UPI Autopay
                  </p>
                )}
              </div>

              <ul className="mt-4 space-y-2 text-xs text-slate-700">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#5643E8] shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onSelectPlanForPayment(planId, cycle)}
                data-testid={`pay-plan-${cycle}-${planId}`}
                className={`billora-3d-btn w-full py-2.5 px-4 text-sm font-bold rounded-full whitespace-nowrap ${
                  plan.popular
                    ? 'bg-[#EF6820] text-white hover:bg-[#D85814]'
                    : 'bg-[#4C3CCE] text-white hover:bg-[#3828B0]'
                }`}
              >
                {isCurrent
                  ? 'Active Plan · Renew / Modify'
                  : isPending
                    ? 'Verification Pending · Re-submit UTR'
                    : `Pay ${formatINR(calc.payableAmount, false)} via UPI Autopay`}
              </button>
            </div>
          </Tilt3DCard>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-9">
      {/* Clean Section Header & Package View Filter */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-xl">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-[#17182B] tracking-tight">
            Simple, Transparent Monthly &amp; Yearly Plans
          </h2>
          <p className="text-sm text-slate-600 mt-1.5">
            Every plan includes Canva &amp; Raw Bills, Dynamic UPI QR, Barcode POS, WhatsApp Sharing &amp; Cloud Sync. Settled via UPI Autopay ({MERCHANT_UPI_ID}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-white rounded-full border border-[#E6E8F0] shadow-xs max-w-full">
          <button
            type="button"
            onClick={() => setViewMode('both')}
            className={`px-4 py-2 text-xs font-bold rounded-full transition-colors whitespace-nowrap ${
              viewMode === 'both'
                ? 'bg-[#14152E] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#17182B]'
            }`}
          >
            All Plans
          </button>
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`px-4 py-2 text-xs font-bold rounded-full transition-colors whitespace-nowrap ${
              viewMode === 'monthly'
                ? 'bg-[#5643E8] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#17182B]'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setViewMode('yearly')}
            className={`px-4 py-2 text-xs font-bold rounded-full transition-colors whitespace-nowrap ${
              viewMode === 'yearly'
                ? 'bg-[#EF6820] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#17182B]'
            }`}
          >
            Yearly (20% Off)
          </button>
        </div>
      </div>

      {/* SECTION 1: SEPARATE MONTHLY PACKAGES */}
      {(viewMode === 'both' || viewMode === 'monthly') && (
        <section id="billora-monthly-packages" data-testid="monthly-packages-section" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E8F0] pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#F3F1FF] border border-[#DCD6FE] flex items-center justify-center text-[#5643E8]">
                <Calendar className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-[#17182B]">
                  01. Monthly Packages
                </h3>
                <p className="text-xs text-slate-500">
                  Flexible 30-day UPI Autopay billing · Cancel or switch anytime
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold text-[#4C3CCE]">
              ₹150 / ₹300 / ₹450 per month
            </span>
          </div>
          {renderPlanGrid('monthly')}
        </section>
      )}

      {/* SECTION 2: SEPARATE YEARLY PACKAGES (FLAT 20% OFF) */}
      {(viewMode === 'both' || viewMode === 'yearly') && (
        <section id="billora-yearly-packages" data-testid="yearly-packages-section" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E8F0] pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#14152E] text-white flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-amber-300" />
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-[#17182B]">
                  02. Yearly Packages (Flat 20% Off)
                </h3>
                <p className="text-xs text-slate-500">
                  Save ₹360 to ₹1,080 per year with uninterrupted GST billing &amp; cloud sync
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold text-emerald-700">
              ₹1,440 / ₹2,880 / ₹4,320 per year
            </span>
          </div>
          {renderPlanGrid('yearly')}
        </section>
      )}

      {/* Compact Plan Comparison Matrix */}
      <div className="bg-white border border-[#E6E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-[#E6E8F0] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#17182B]">Plan Comparison</h3>
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-[#5643E8]" />
            <span>Revoke UPI Autopay anytime from your UPI app</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8F9FD] border-b border-[#E6E8F0] text-slate-500">
                <th className="py-3 px-6 text-left font-semibold">Capability</th>
                <th className="py-3 px-4 text-left font-semibold">Starter</th>
                <th className="py-3 px-4 text-left font-bold text-[#4C3CCE]">Growth</th>
                <th className="py-3 px-4 text-left font-semibold">Enterprise</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              <tr>
                <td className="py-3 px-6 font-medium text-[#17182B]">Monthly Auto-Debit</td>
                <td className="py-3 px-4 font-mono font-semibold">₹150 / mo</td>
                <td className="py-3 px-4 font-mono font-bold text-[#4C3CCE]">₹300 / mo</td>
                <td className="py-3 px-4 font-mono font-semibold">₹450 / mo</td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#17182B]">Yearly (20% Off)</td>
                <td className="py-3 px-4 font-mono font-semibold text-emerald-700">₹1,440 / yr</td>
                <td className="py-3 px-4 font-mono font-semibold text-emerald-700">₹2,880 / yr</td>
                <td className="py-3 px-4 font-mono font-semibold text-emerald-700">₹4,320 / yr</td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#17182B]">Businesses &amp; Staff</td>
                <td className="py-3 px-4">
                  {BOREBILL_PLANS.starter.limits.businesses} · {BOREBILL_PLANS.starter.limits.users}
                </td>
                <td className="py-3 px-4">
                  {BOREBILL_PLANS.growth.limits.businesses} · {BOREBILL_PLANS.growth.limits.users}
                </td>
                <td className="py-3 px-4">
                  {BOREBILL_PLANS.enterprise.limits.businesses} · {BOREBILL_PLANS.enterprise.limits.users}
                </td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#17182B]">Barcode &amp; Devices</td>
                <td className="py-3 px-4">{BOREBILL_PLANS.starter.limits.barcodeMode}</td>
                <td className="py-3 px-4">{BOREBILL_PLANS.growth.limits.barcodeMode}</td>
                <td className="py-3 px-4">{BOREBILL_PLANS.enterprise.limits.barcodeMode}</td>
              </tr>
              <tr>
                <td className="py-3 px-6 font-medium text-[#17182B]">GST &amp; Accounting</td>
                <td className="py-3 px-4">{BOREBILL_PLANS.starter.limits.gstReports}</td>
                <td className="py-3 px-4">{BOREBILL_PLANS.growth.limits.gstReports}</td>
                <td className="py-3 px-4">{BOREBILL_PLANS.enterprise.limits.gstReports}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

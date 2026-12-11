import React from 'react';
import { ArrowRight, Check, Globe, Layers, Lock } from 'lucide-react';
import type { AppRoute, BusinessProfile, IndustryEdition, PaidPlanId } from '../types/borebill';
import { ECOSYSTEM_MODULES, INDUSTRY_EDITIONS } from '../data/seedData';
import { hasPlanAccess } from '../utils/billing';
import { DemoVideoPlayer } from './DemoVideoPlayer';

interface EcosystemViewProps {
  business: BusinessProfile;
  onNavigate: (route: AppRoute) => void;
  onApplyIndustryEdition: (edition: IndustryEdition) => void;
  onRequirePaidPlan: (planId: PaidPlanId, reason: string) => void;
}

const DOMAIN_BREAKPOINTS = [
  { host: 'app.billora.in/', path: '/', purpose: 'Business Dashboard & Daily Cashbook' },
  { host: 'pos.billora.in/pos', path: '/pos', purpose: 'High-Speed USB / Camera Barcode POS Counter' },
  { host: 'app.billora.in/invoices', path: '/invoices', purpose: 'GST Tax Invoices, Quotations & Challans' },
  { host: 'app.billora.in/inventory', path: '/inventory', purpose: 'Stock Control & EAN-13 Barcode Label Studio' },
  { host: 'app.billora.in/parties', path: '/parties', purpose: 'Customer & Supplier Khata Ledger' },
  { host: 'app.billora.in/reports', path: '/reports', purpose: 'GSTR-1, Stock Valuation & P&L Analytics' },
  { host: 'app.billora.in/bill-designer', path: '/bill-designer', purpose: 'Shop Logo, Custom Bill Template & Dynamic QR' },
  { host: 'ai.billora.in/billora-ai', path: '/billora-ai', purpose: 'Billora AI Multilingual Daily Sales Summarizer' },
  { host: 'pay.billora.in/pricing', path: '/pricing', purpose: 'Plans (₹150 / ₹300 / ₹450) & UPI Autopay' },
  { host: 'billora.in/terms', path: '/terms', purpose: 'Legal Terms, Privacy, Refund & Cookie Policies' },
];

export function EcosystemView({
  business,
  onNavigate,
  onApplyIndustryEdition,
  onRequirePaidPlan,
}: EcosystemViewProps) {
  return (
    <div className="space-y-8">
      {/* Ecosystem Overview Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-[#1C92F1] mb-1">The Billora Software Suite</p>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            One unified billing, barcode POS, and GST accounting ecosystem for Indian businesses
          </h2>
          <p className="text-sm text-slate-600 mt-2">
            Every Billora module shares a single real-time stock, barcode, and GST ledger across Web Cloud, installable Desktop/Mobile App, and thermal billing counters.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('pricing')}
          className="px-4 py-2.5 bg-[#1C92F1] text-white text-sm font-semibold rounded-lg hover:bg-[#127CD4] transition-colors whitespace-nowrap"
        >
          Compare Plans (From ₹150/mo)
        </button>
      </div>

      {/* Interactive How-to-Use Demo Video */}
      <DemoVideoPlayer />

      {/* 6 Software Editions Grid */}
      <section>
        <div className="mb-4">
          <h3 className="text-lg font-bold text-slate-900">Billora Software Applications</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Launch any module directly in your workspace or activate higher-tier capabilities via UPI Autopay.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {ECOSYSTEM_MODULES.map((mod) => {
            const unlocked = hasPlanAccess(business.activePlan, mod.minPlan) || mod.minPlan === 'starter';
            return (
              <div
                key={mod.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-2">
                    <span className="font-medium text-[#1C92F1]">{mod.category}</span>
                    <span className="font-mono uppercase text-[11px]">{mod.minPlan}+</span>
                  </div>
                  <h4 className="text-base font-bold text-slate-900">{mod.title}</h4>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{mod.description}</p>

                  <ul className="mt-3.5 space-y-1.5 text-xs text-slate-700">
                    {mod.highlights.map((h) => (
                      <li key={h} className="flex items-center gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 truncate">
                    {mod.platforms.join(' · ')}
                  </span>
                  {unlocked ? (
                    <button
                      type="button"
                      onClick={() => onNavigate(mod.targetRoute)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#1C92F1] hover:text-[#0B3A66] whitespace-nowrap shrink-0"
                    >
                      Launch
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onRequirePaidPlan(
                          mod.minPlan === 'trial' ? 'starter' : mod.minPlan,
                          `${mod.title} requires the Billora ${mod.minPlan.toUpperCase()} subscription.`
                        )
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-[#1C92F1] whitespace-nowrap shrink-0"
                    >
                      <Lock className="w-3 h-3" />
                      Unlock
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Industry Editions Selector */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center gap-2 mb-1">
          <Layers className="w-4 h-4 text-[#1C92F1]" />
          <h3 className="text-lg font-bold text-slate-900">Industry-Specific Billing Editions</h3>
        </div>
        <p className="text-xs text-slate-500 mb-5">
          Switch your workspace preset to load GST slabs and EAN-13 barcode sample SKUs tailored to your retail category.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {INDUSTRY_EDITIONS.map((ed) => {
            const active = business.industryEdition === ed.id;
            return (
              <div
                key={ed.id}
                className={`p-4 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                  active ? 'border-[#1C92F1] bg-[#EFF7FF]/50' : 'border-slate-200 bg-white'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-900">{ed.name}</h4>
                    <span className="text-[11px] font-mono text-slate-500">{ed.gstFocus}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{ed.summary}</p>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">
                    {ed.sampleItems.length > 0
                      ? `Adds ${ed.sampleItems.length} industry barcode SKUs`
                      : 'Default 10 supermarket barcode SKUs active'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onApplyIndustryEdition(ed)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#0B3A66] text-white'
                        : 'border border-slate-200 text-slate-700 hover:border-[#1C92F1] hover:text-[#1C92F1]'
                    }`}
                  >
                    {active ? 'Active Edition' : 'Activate Edition'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Domain Breakpoints & Clean URL Routing Directory */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#1C92F1]" />
            <h3 className="text-sm font-bold text-slate-900">
              Billora Domain Breakpoints &amp; Endpoint Architecture
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-500">Clean History Routing · 404 Guard Active</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-5 text-left font-medium">Domain Breakpoint</th>
                <th className="py-2.5 px-3 text-left font-medium">Route Path</th>
                <th className="py-2.5 px-5 text-left font-medium">Assigned Workspace Module</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {DOMAIN_BREAKPOINTS.map((bp) => (
                <tr key={bp.path} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-5 font-mono font-medium text-[#0B3A66]">{bp.host}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-600">{bp.path}</td>
                  <td className="py-2.5 px-5 text-slate-700">{bp.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

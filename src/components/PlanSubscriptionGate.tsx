import React, { useState } from 'react';
import {
  ArrowRight,
  Ban,
  Boxes,
  Check,
  CheckCircle2,
  Download,
  FileImage,
  FileText,
  Languages,
  Lock,
  MessageCircle,
  Play,
  QrCode,
  ScanBarcode,
  ShieldCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AppRoute,
  AutopayPayment,
  BillingCycle,
  BusinessProfile,
  PaidPlanId,
} from '../types/borebill';
import {
  BOREBILL_PLANS,
  MERCHANT_UPI_ID,
  calculatePlanPrice,
  formatINR,
  isPaymentPendingConfirmation,
} from '../utils/billing';
import { BilloraLogo } from './BilloraLogo';
import { PricingView } from './PricingView';
import { DemoVideoPlayer } from './DemoVideoPlayer';
import { PWAInstallButton } from '../hooks/usePWAInstall';
import { DownloadShowcaseModal } from './DownloadShowcaseModal';

interface PlanSubscriptionGateProps {
  business: BusinessProfile;
  pendingPayment?: AutopayPayment | null;
  authUser: User | null;
  localShopSession: { identifier: string; verifiedViaOtp: boolean } | null;
  attemptedRouteLabel?: string;
  onSelectPlanForPayment: (planId: PaidPlanId, cycle: BillingCycle) => void;
  onOpenAuth: () => void;
  onNavigate: (route: AppRoute) => void;
}

interface CorePillar {
  num: string;
  kicker: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  previewTitle: string;
  previewRows: { label: string; meta: string; value: string; note: string }[];
  footerNote: string;
}

const CORE_PILLARS: CorePillar[] = [
  {
    num: '01',
    kicker: 'GST & Custom Canva Invoicing',
    title: 'Create GST, Raw & Canva Bills in 8 Seconds',
    description:
      'Generate verified GST invoices, clean logo-free raw bills, or upload your own Canva bill template with automatic HSN codes, shop address, and live payment QR.',
    icon: FileText,
    previewTitle: 'Tax Invoice · INV-2026-0148',
    previewRows: [
      { label: 'Basmati Rice 25kg', meta: 'HSN 1006 · 2 Bags', value: '₹3,400', note: '5% GST' },
      { label: 'Refined Cooking Oil 5L', meta: 'HSN 1512 · 3 Cans', value: '₹2,160', note: '5% GST' },
      { label: 'Organic Toor Dal 5kg', meta: 'HSN 0713 · 4 Packs', value: '₹3,120', note: '0% GST' },
    ],
    footerNote: 'Prints cleanly on A4, A5 & 58mm / 80mm thermal rolls',
  },
  {
    num: '02',
    kicker: 'Barcode Counter POS & Stock',
    title: 'Scan Barcodes. Auto-Update Inventory.',
    description:
      'Connect USB or Bluetooth barcode guns and phone camera scanning for instant price lookup, automatic stock deduction, low-stock alerts, and EAN-13 label printing.',
    icon: ScanBarcode,
    previewTitle: 'Counter POS · Live Inventory Sync',
    previewRows: [
      { label: 'Wireless Earbuds Pro', meta: 'EAN 8901058001129 · 42 PCS', value: '₹2,499', note: 'In Stock' },
      { label: 'Fast Charger 65W GaN', meta: 'EAN 8901491101831 · 4 PCS', value: '₹1,299', note: 'Low Stock' },
      { label: 'Braided USB-C Cable', meta: 'EAN 8901063141224 · 68 PCS', value: '₹399', note: 'In Stock' },
    ],
    footerNote: 'Works with USB HID guns, Serial scanners & thermal printers',
  },
  {
    num: '03',
    kicker: 'WhatsApp Bills & Party Khata',
    title: 'Collect 97% Payments Faster via Dynamic QR',
    description:
      'Share itemized bills directly to customer WhatsApp in one tap with exact-amount Dynamic UPI QR codes and live customer/supplier Khata balances.',
    icon: MessageCircle,
    previewTitle: 'Direct WhatsApp Dispatch & Khata',
    previewRows: [
      { label: 'Ramesh Traders', meta: 'Bill #1042 · Sent on WhatsApp', value: '₹12,540', note: 'Paid UPI' },
      { label: 'Shree Enterprises', meta: 'Exact-amount Dynamic QR', value: '₹8,750', note: 'Paid UPI' },
      { label: 'Karan General Store', meta: 'Khata balance due', value: '₹4,200', note: 'Pending' },
    ],
    footerNote: 'Zero manual typing — customer phone & total auto-filled',
  },
  {
    num: '04',
    kicker: 'GST Reports & Multilingual AI',
    title: 'Daily Analytics & AI Briefs in Your Language',
    description:
      'Verify GSTIN against the Govt GST Portal, export CA-ready GSTR-1/3B registers, and read daily sales summaries in Hindi, Gujarati, Marathi, Tamil & English.',
    icon: Languages,
    previewTitle: 'GSTR Exports & Billora AI Desk',
    previewRows: [
      { label: 'GSTR-1 & GSTR-3B Register', meta: 'B2B / B2C Tax Split Ready', value: 'CSV / JSON', note: 'CA Ready' },
      { label: 'Daily & Monthly Sales Graph', meta: '14-Day & 6-Month Live View', value: 'Real-Time', note: 'Updated' },
      { label: 'Billora AI Shop Summary', meta: '18+ Indian & Global Languages', value: '1-Click', note: 'Active' },
    ],
    footerNote: 'Cloud-backed workspace accessible on Phone & Desktop',
  },
];

export function PlanSubscriptionGate({
  business,
  pendingPayment,
  authUser,
  localShopSession,
  attemptedRouteLabel,
  onSelectPlanForPayment,
  onOpenAuth,
  onNavigate,
}: PlanSubscriptionGateProps) {
  const [downloadModalTab, setDownloadModalTab] = useState<
    'desktop' | 'mobile' | 'hardware' | 'calculator' | null
  >(null);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [billPrintTab, setBillPrintTab] = useState<'a4' | 'thermal' | 'canva'>('a4');
  const [activePillarIdx, setActivePillarIdx] = useState<number>(0);

  const signedInLabel =
    authUser?.displayName || authUser?.email || localShopSession?.identifier || null;
  const suspendedPlanId: PaidPlanId =
    business.activePlan === 'trial' ? 'growth' : business.activePlan;
  const suspendedPricing = calculatePlanPrice(suspendedPlanId, business.billingCycle);
  const awaitingAdminConfirm = isPaymentPendingConfirmation(business);

  const activePillar = CORE_PILLARS[activePillarIdx] || CORE_PILLARS[0];

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-white text-[#17182B] flex flex-col overflow-x-hidden">
      {/* Subtle Pastel Top Offer Strip (Clean mybillbook.in signature) */}
      <div className="bg-gradient-to-r from-[#E6D6FA] via-[#F9E1D6] to-[#FCE5A6] border-b border-black/5 px-4 py-2 text-center text-xs font-medium text-[#17182B]">
        <span>Save 20% on Yearly Plans — starting at ₹120/month</span>
        <button
          type="button"
          onClick={() => scrollToSection('billora-plans')}
          className="ml-2 font-bold text-[#4C3CCE] underline underline-offset-2 hover:text-[#2B1E8C] inline-flex items-center gap-1"
        >
          View Plans
          <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {/* Single-Row 3-Zone Crisp White Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-[#E6E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="flex items-center gap-2 text-left shrink-0"
            >
              <BilloraLogo size={32} />
              <span className="text-xl font-extrabold tracking-tight text-[#17182B] whitespace-nowrap">
                Bill<span className="text-[#EF6820]">ora</span>
              </span>
            </button>

            <span className="hidden md:block h-5 w-px bg-slate-200" aria-hidden="true" />

            <nav
              aria-label="Public navigation"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-700"
            >
              <a href="#billora-templates" className="hover:text-[#4C3CCE] whitespace-nowrap">
                Bill Formats
              </a>
              <a href="#billora-features" className="hover:text-[#4C3CCE] whitespace-nowrap">
                Features
              </a>
              <a href="#billora-plans" className="hover:text-[#4C3CCE] whitespace-nowrap">
                Pricing
              </a>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="hover:text-[#4C3CCE] whitespace-nowrap"
              >
                Contact
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 hover:text-[#4C3CCE] whitespace-nowrap"
            >
              <UserCircle2 className="w-4 h-4 text-[#4C3CCE] shrink-0" />
              <span>{signedInLabel ? signedInLabel.slice(0, 14) : 'Login'}</span>
            </button>

            <PWAInstallButton
              compact
              className="!rounded-full !bg-[#1B1D29] hover:!bg-[#4C3CCE] !text-white !border-0 !px-4 !py-2 !text-xs !font-bold"
            />
          </div>
        </div>
      </header>

      {/* Admin Suspension / Payment Pending Banners (Shown only when active) */}
      {(business.accessSuspended || awaitingAdminConfirm) && (
        <div className="bg-[#F4F5FA] border-b border-[#E6E8F0] px-4 sm:px-6 py-4">
          <div className="max-w-7xl mx-auto space-y-4">
            {business.accessSuspended && (
              <section
                data-testid="account-suspended-banner"
                className="bg-red-50 border-2 border-red-300 rounded-2xl p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 shadow-sm"
              >
                <div className="space-y-1.5 max-w-2xl">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-red-800 bg-white border border-red-200 px-3 py-1 rounded-md">
                    <Ban className="w-4 h-4 text-red-600" />
                    <span>App Usage Stopped by Billora Admin — Payment Required</span>
                  </div>
                  <h2 className="text-lg font-extrabold text-red-950">
                    Billing Access Paused for {business.businessName}
                  </h2>
                  <p className="text-sm text-red-900 leading-relaxed">
                    {business.suspendedReason ||
                      `Your monthly Billora subscription is unpaid. Settle ${formatINR(suspendedPricing.payableAmount, false)} via UPI Autopay (${MERCHANT_UPI_ID}) to resume access.`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectPlanForPayment(suspendedPlanId, business.billingCycle)}
                    className="billora-3d-btn px-4 py-2.5 bg-red-600 text-white text-xs font-bold rounded-full hover:bg-red-700 whitespace-nowrap"
                  >
                    Pay {formatINR(suspendedPricing.payableAmount, false)} &amp; Restore Access
                  </button>
                  <a
                    href={`https://wa.me/919265964077?text=${encodeURIComponent(
                      `Hi Billora Admin, my shop (${business.businessName}) access is stopped due to unpaid bill. Please help me restore access.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 text-white text-xs font-bold rounded-full hover:bg-emerald-700 transition-colors whitespace-nowrap"
                  >
                    <MessageCircle className="w-4 h-4" />
                    WhatsApp Admin (9265964077)
                  </a>
                </div>
              </section>
            )}

            {awaitingAdminConfirm && (
              <section
                data-testid="payment-pending-banner"
                className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 shadow-sm"
              >
                <div className="space-y-1.5 max-w-2xl">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-900 bg-white border border-amber-200 px-3 py-1 rounded-md">
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                    <span>Payment Submitted — Waiting for Billora Admin Confirmation</span>
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-900">
                    Admin Verification In Progress{business.businessName ? ` for ${business.businessName}` : ''}
                  </h2>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    We received your UPI Autopay request for{' '}
                    <strong>
                      Billora {BOREBILL_PLANS[suspendedPlanId].name} ({business.billingCycle})
                    </strong>
                    . Once Admin confirms your payment to{' '}
                    <span className="font-mono font-semibold">{MERCHANT_UPI_ID}</span>, your{' '}
                    <strong>Account &amp; Bill Setup</strong> unlocks automatically.
                  </p>
                  {pendingPayment && (
                    <p className="text-xs font-mono text-amber-900">
                      UTR: {pendingPayment.utrNumber} · Amount: {formatINR(pendingPayment.amount, false)} · Payer: {pendingPayment.payerUpiId}
                    </p>
                  )}
                </div>
                <a
                  href={`https://wa.me/919265964077?text=${encodeURIComponent(
                    `Hi Billora Admin, I submitted payment for ${business.businessName || 'my shop'} (${BOREBILL_PLANS[suspendedPlanId].name} ${business.billingCycle}${pendingPayment ? `, UTR: ${pendingPayment.utrNumber}` : ''}). Please confirm my payment.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 text-white text-xs font-bold rounded-full hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="w-4 h-4" />
                  WhatsApp Admin (9265964077)
                </a>
              </section>
            )}
          </div>
        </div>
      )}

      {/* SECTION 1: Clean, High-Impact Royal Indigo Hero (Zero Visual Clutter) */}
      <section className="relative billora-hero-indigo text-white overflow-hidden">
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 600"
          fill="none"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.08] object-cover"
          preserveAspectRatio="none"
        >
          <path d="M-80 140C240 40 460 280 780 160C1080 50 1280 230 1520 120" stroke="white" strokeWidth="2" />
          <path d="M-80 320C220 220 480 430 820 320C1120 220 1320 390 1520 290" stroke="white" strokeWidth="2" />
          <path d="M-80 490C280 400 540 570 880 470C1180 380 1360 520 1520 450" stroke="white" strokeWidth="2" />
        </svg>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Left Hero Copy (Focused 2-CTA Hierarchy) */}
          <div className="lg:col-span-6 space-y-6">
            {attemptedRouteLabel && (
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/12 text-xs font-semibold text-indigo-100">
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                <span>Choose a plan below to unlock {attemptedRouteLabel}</span>
              </div>
            )}

            <h1 className="text-4xl sm:text-[46px] lg:text-[50px] font-extrabold tracking-tight leading-[1.1] text-white">
              Best GST Billing Software for Small Businesses in India
            </h1>

            <ul className="space-y-3 text-base text-indigo-50/95">
              <li className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-[#22C55E] text-white flex items-center justify-center shrink-0">
                  <Check className="w-3 h-3 stroke-[3]" />
                </span>
                <span>
                  Create GST, Raw &amp; Canva bills in <strong className="text-white">8 seconds</strong>
                </span>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-[#22C55E] text-white flex items-center justify-center shrink-0">
                  <Check className="w-3 h-3 stroke-[3]" />
                </span>
                <span>
                  Scan barcodes &amp; update inventory <strong className="text-white">2.8x faster</strong>
                </span>
              </li>
              <li className="flex items-center gap-3">
                <span className="w-5 h-5 rounded-full bg-[#22C55E] text-white flex items-center justify-center shrink-0">
                  <Check className="w-3 h-3 stroke-[3]" />
                </span>
                <span>
                  Collect <strong className="text-white">97% payments</strong> via Dynamic UPI QR &amp; WhatsApp
                </span>
              </li>
            </ul>

            {/* Strictly 2 Clean Pill CTAs */}
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <a
                href="#billora-plans"
                className="inline-flex items-center gap-2 px-7 py-3.5 bg-[#EF6820] hover:bg-[#D85814] text-white text-sm font-bold rounded-full shadow-lg shadow-black/20 transition-all hover:-translate-y-0.5 whitespace-nowrap"
              >
                Start Billing Now
                <ArrowRight className="w-4 h-4" />
              </a>

              <button
                type="button"
                onClick={() => setDownloadModalTab('desktop')}
                data-testid="open-download-showcase-btn"
                className="inline-flex items-center gap-2 px-6 py-3.5 border border-white/75 bg-white/5 hover:bg-white/15 text-white text-sm font-semibold rounded-full transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Download Phone &amp; PC App
              </button>
            </div>

            {/* Clean Borderless Trust Line (Zero Pill Clutter) */}
            <div className="pt-5 border-t border-white/15 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-indigo-100/90">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-300" />
                Govt GST Verified
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-amber-300" />
                Thermal 80mm &amp; A4 Print
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-sky-300" />
                1-Tap Phone &amp; PC App
              </span>
            </div>
          </div>

          {/* Right Hero Visual: Clean Unobstructed Shop Dashboard Preview */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl p-4 sm:p-5 bg-white/10 backdrop-blur-xs border border-white/20 shadow-2xl space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-300" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  <span className="ml-2 text-xs font-semibold text-indigo-100">
                    Billora Shop Dashboard
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EF6820] hover:bg-[#D85814] text-white text-[11px] font-bold transition-colors cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-white" />
                  Watch 30s Demo
                </button>
              </div>

              {/* Clean, Legible Unobstructed Dashboard Preview */}
              <div className="rounded-xl bg-[#F4F5FA] overflow-hidden grid grid-cols-12 text-[#17182B] shadow-2xl border border-white/20">
                {/* Dark Navy-Indigo Sidebar */}
                <div className="col-span-4 bg-[#14152E] text-white p-3.5 space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#EF6820] to-[#F59E0B] text-[10px] font-extrabold flex items-center justify-center shrink-0">
                      SK
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold truncate leading-tight">Shree Krishna</p>
                      <p className="text-[9px] text-indigo-300 font-mono truncate">+91 98250 11223</p>
                    </div>
                  </div>
                  <div className="bg-white text-[#4C3CCE] text-[10px] font-extrabold py-1.5 px-2.5 rounded-full text-center shadow-xs">
                    + Create Invoice
                  </div>
                  <div className="space-y-1 text-[10px] text-indigo-200/80">
                    <div className="bg-[#5643E8] text-white px-2.5 py-1.5 rounded-lg font-bold">
                      Dashboard
                    </div>
                    <div className="px-2.5 py-1">Parties &amp; Khata</div>
                    <div className="px-2.5 py-1">Items &amp; Stock</div>
                    <div className="px-2.5 py-1">Counter POS</div>
                    <div className="px-2.5 py-1">Bill Designer</div>
                  </div>
                </div>

                {/* Clean Light Canvas */}
                <div className="col-span-8 p-3.5 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-[#F2FBF5] border border-[#C6EED3] rounded-xl p-2.5">
                      <p className="text-[10px] font-semibold text-emerald-800">To Collect</p>
                      <p className="text-sm font-mono font-extrabold text-emerald-700 tabular-nums mt-0.5">
                        ₹10,200
                      </p>
                    </div>
                    <div className="bg-[#FFF5F5] border border-[#FED7D7] rounded-xl p-2.5">
                      <p className="text-[10px] font-semibold text-red-700">To Pay</p>
                      <p className="text-sm font-mono font-extrabold text-red-600 tabular-nums mt-0.5">
                        ₹5,000
                      </p>
                    </div>
                  </div>

                  <div className="bg-white border border-[#E6E8F0] rounded-xl p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-bold text-[#17182B]">Latest Transactions</p>
                      <span className="text-[9px] font-semibold text-[#5643E8]">Live Sync</span>
                    </div>
                    <div className="flex justify-between items-center text-[10px] border-b border-slate-100 pb-1">
                      <span className="font-medium text-slate-700 truncate">INV-1042 · Ramesh Traders</span>
                      <span className="font-mono font-bold text-emerald-700 tabular-nums">₹12,540</span>
                    </div>
                    <div className="flex justify-between items-center text-[10px] border-b border-slate-100 pb-1">
                      <span className="font-medium text-slate-700 truncate">INV-1043 · Shree Mart</span>
                      <span className="font-mono font-bold text-[#17182B] tabular-nums">₹8,750</span>
                    </div>
                    <div className="flex justify-between items-center text-[10px]">
                      <span className="font-medium text-slate-700 truncate">POS-1044 · Counter UPI</span>
                      <span className="font-mono font-bold text-[#5643E8] tabular-nums">₹1,480</span>
                    </div>
                  </div>

                  <div className="bg-gradient-to-r from-[#F2EEFF] to-[#FFF4E8] border border-[#DCD6FE] rounded-xl px-3 py-2 flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-extrabold text-[#4C3CCE]">
                        Plans starting at ₹150/mo
                      </p>
                      <p className="text-[9px] text-slate-600">
                        Canva Bills · Barcode POS · Dynamic QR
                      </p>
                    </div>
                    <QrCode className="w-6 h-6 text-[#4C3CCE] shrink-0" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="flex-1 billora-view-enter">
        {/* SECTION 2: Customised Bill Formats (Clean Editorial Showcase) */}
        <section id="billora-templates" className="bg-white py-16 border-b border-[#ECEEF5]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-9">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
              <div className="max-w-2xl space-y-2">
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#17182B] tracking-tight">
                  Create Customised Bills With Your{' '}
                  <span className="text-[#4C3CCE]">Brand &amp; Canva Design</span>
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Choose a clean Canva-style basic bill, a logo-free raw cash memo, or upload your own Canva invoice with your shop address, contact details, and Dynamic UPI QR.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Invoice print formats"
                className="inline-flex items-center p-1 bg-[#F4F5FA] border border-[#E6E8F0] rounded-full shrink-0 self-start md:self-auto"
              >
                {(
                  [
                    { id: 'a4', label: 'A4 Prints' },
                    { id: 'thermal', label: 'Thermal 80mm' },
                    { id: 'canva', label: 'Custom Canva' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={billPrintTab === tab.id}
                    onClick={() => setBillPrintTab(tab.id)}
                    className={`px-4 py-2 text-xs font-bold rounded-full transition-colors whitespace-nowrap ${
                      billPrintTab === tab.id
                        ? 'bg-[#5643E8] text-white shadow-xs'
                        : 'text-slate-600 hover:text-[#17182B]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Specimen 1: Canva-Style Basic Bill */}
              <div className="bg-[#FAFAFE] border border-[#E6E8F0] rounded-2xl p-5 space-y-4 hover:border-[#5643E8]/50 transition-colors">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#17182B]">Canva-Style Basic Bill</span>
                  <span className="text-[11px] font-mono text-[#4C3CCE]">
                    {billPrintTab === 'thermal' ? '80mm Roll' : 'A4 Clean'}
                  </span>
                </div>
                <div
                  className={`border border-slate-200 rounded-xl overflow-hidden bg-white text-[11px] shadow-xs mx-auto ${
                    billPrintTab === 'thermal' ? 'max-w-[230px]' : 'w-full'
                  }`}
                >
                  <div className="h-2 bg-[#4C3CCE]" />
                  <div className="p-3.5 space-y-2.5">
                    <div className="flex justify-between items-start border-b border-slate-100 pb-2">
                      <div>
                        <p className="font-extrabold text-[#17182B] text-xs">YOUR SHOP NAME</p>
                        <p className="text-[10px] text-slate-500">Main Market · +91 98765 43210</p>
                      </div>
                      <span className="font-bold text-[#4C3CCE] text-[10px]">INVOICE</span>
                    </div>
                    <div className="space-y-1 text-[10px]">
                      <div className="flex justify-between">
                        <span className="text-slate-600">Basmati Rice 5kg × 1</span>
                        <span className="font-mono font-semibold">₹540.00</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">Cooking Oil 1L × 1</span>
                        <span className="font-mono font-semibold">₹145.00</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                      <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                        <QrCode className="w-4 h-4 text-[#4C3CCE]" />
                        Dynamic QR
                      </span>
                      <span className="px-2.5 py-1 rounded bg-[#4C3CCE] text-white font-mono font-bold">
                        ₹685.00
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Specimen 2: Raw Bill Without Logo */}
              <div className="bg-[#FAFAFE] border border-[#E6E8F0] rounded-2xl p-5 space-y-4 hover:border-[#5643E8]/50 transition-colors">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#17182B]">Raw Bill Without Logo</span>
                  <span className="text-[11px] font-mono text-slate-500">Logo-Free</span>
                </div>
                <div
                  className={`border border-slate-300 rounded-xl p-3.5 bg-white text-[11px] space-y-2.5 shadow-xs mx-auto ${
                    billPrintTab === 'thermal' ? 'max-w-[230px]' : 'w-full'
                  }`}
                >
                  <div className="text-center border-b border-dashed border-slate-300 pb-2">
                    <p className="font-extrabold text-slate-900 text-xs">SHREE LAXMI KIRANA</p>
                    <p className="text-[10px] text-slate-500">
                      Shop 12, Ring Road · Ph: 98765 00001
                    </p>
                  </div>
                  <div className="space-y-1 text-[10px] font-mono">
                    <div className="flex justify-between">
                      <span>1. Sugar 2kg</span>
                      <span>₹96.00</span>
                    </div>
                    <div className="flex justify-between">
                      <span>2. Tea Powder 500g</span>
                      <span>₹260.00</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-dashed border-slate-300">
                    <span className="text-[10px] text-slate-600">Address + Payment QR</span>
                    <span className="font-mono font-bold text-slate-900">₹356.00</span>
                  </div>
                </div>
              </div>

              {/* Specimen 3: Place Your Own Made Canva Bill */}
              <div
                className={`border rounded-2xl p-5 space-y-4 transition-colors ${
                  billPrintTab === 'canva'
                    ? 'bg-[#F3F1FF] border-[#5643E8]'
                    : 'bg-[#FAFAFE] border-[#E6E8F0] hover:border-[#5643E8]/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#17182B]">Place Your Own Made Bill</span>
                  <span className="text-[11px] font-mono text-[#EF6820] font-semibold">Canva PNG/JPG</span>
                </div>
                <div className="border-2 border-dashed border-[#5643E8]/40 rounded-xl p-4 bg-white text-center space-y-2 min-h-[146px] flex flex-col items-center justify-center">
                  <div className="w-10 h-10 rounded-xl bg-[#F3F1FF] text-[#4C3CCE] flex items-center justify-center">
                    <FileImage className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#17182B]">Upload Your Own Canva Design</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Use as letterhead banner or full-page bill background with live line-items.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: 4 Core Capabilities (Clean Interactive 01-04 Split — Zero Pill Clutter) */}
        <section id="billora-features" className="bg-[#F8F9FD] py-16 border-b border-[#ECEEF5]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-9">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#17182B] tracking-tight">
                Everything Your Shop Counter Needs — Nothing You Don’t
              </h2>
              <p className="text-sm text-slate-600 mt-2">
                Click any capability below to inspect how Billora speeds up daily billing, inventory, and payment collection.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left 6 cols: Clean 01-04 Interactive Selector */}
              <div className="lg:col-span-6 divide-y divide-slate-200/80 bg-white border border-[#E6E8F0] rounded-2xl overflow-hidden shadow-xs">
                {CORE_PILLARS.map((pillar, idx) => {
                  const isActive = idx === activePillarIdx;
                  return (
                    <button
                      key={pillar.num}
                      type="button"
                      onClick={() => setActivePillarIdx(idx)}
                      aria-pressed={isActive}
                      className={`w-full text-left px-6 py-5 transition-colors relative ${
                        isActive ? 'bg-[#F8F7FF]' : 'bg-white hover:bg-slate-50/70'
                      }`}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-4 bottom-4 w-1 rounded-r-full bg-[#5643E8]"
                        />
                      )}
                      <div className="flex items-start gap-4">
                        <span
                          className={`text-xl font-extrabold font-mono tabular-nums leading-none mt-0.5 ${
                            isActive ? 'text-[#5643E8]' : 'text-slate-300'
                          }`}
                        >
                          {pillar.num}
                        </span>
                        <div className="flex-1 min-w-0 space-y-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            {pillar.kicker}
                          </p>
                          <h3
                            className={`text-base font-bold ${
                              isActive ? 'text-[#17182B]' : 'text-slate-700'
                            }`}
                          >
                            {pillar.title}
                          </h3>
                          {isActive && (
                            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed pt-1">
                              {pillar.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right 6 cols: Clean Interactive Module Preview */}
              <div className="lg:col-span-6 lg:sticky lg:top-24">
                <div className="bg-[#14152E] rounded-3xl p-5 shadow-2xl border border-[#2C2F5C]">
                  <div className="bg-white rounded-2xl overflow-hidden shadow-lg">
                    <div className="bg-[#4C3CCE] text-white px-5 py-3.5 flex items-center justify-between">
                      <span className="text-sm font-bold truncate">
                        {activePillar.previewTitle}
                      </span>
                      <span className="text-[11px] font-mono text-indigo-100">
                        {activePillar.num} / 04
                      </span>
                    </div>

                    <div className="p-5 space-y-3">
                      {activePillar.previewRows.map((row) => (
                        <div
                          key={row.label}
                          className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-[#ECEEF5] bg-[#FAFAFE]"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#17182B] truncate">
                              {row.label}
                            </p>
                            <p className="text-xs text-slate-500 truncate">{row.meta}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="text-sm font-mono font-bold text-[#17182B] tabular-nums">
                              {row.value}
                            </p>
                            <span className="text-[11px] font-semibold text-emerald-700">
                              {row.note}
                            </span>
                          </div>
                        </div>
                      ))}

                      <div className="pt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 text-xs">
                        <span className="font-medium text-slate-600 flex items-center gap-1.5">
                          <Boxes className="w-4 h-4 text-[#5643E8]" />
                          {activePillar.footerNote}
                        </span>
                        <button
                          type="button"
                          onClick={() => scrollToSection('billora-plans')}
                          className="font-bold text-[#EF6820] hover:underline whitespace-nowrap"
                        >
                          See Plans →
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: Separate Monthly & Yearly Packages (₹150/₹300/₹450 & 20% Off Yearly) */}
        <section id="billora-plans" className="bg-[#F4F5FA] py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <PricingView
              business={business}
              onSelectPlanForPayment={onSelectPlanForPayment}
            />
          </div>
        </section>

        {/* SECTION 5: Clean Final Conversion Band */}
        <section className="bg-white border-t border-[#ECEEF5] py-12">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 text-center space-y-5">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#17182B] tracking-tight">
              Ready to Switch to Faster GST Billing?
            </h2>
            <p className="text-sm text-slate-600 max-w-xl mx-auto">
              Pick a Monthly or Yearly plan starting at ₹150/mo, set up your Canva or raw bill in 2 minutes, and start billing from phone or PC.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => scrollToSection('billora-plans')}
                className="inline-flex items-center gap-2 px-6 py-3 bg-[#EF6820] hover:bg-[#D85814] text-white text-sm font-bold rounded-full shadow-md transition-colors"
              >
                Choose Your Plan
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDemoModalOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-3 border border-[#E6E8F0] hover:border-[#4C3CCE] text-[#17182B] hover:text-[#4C3CCE] text-sm font-semibold rounded-full transition-colors"
              >
                <Play className="w-4 h-4 text-[#4C3CCE]" />
                Watch 30s Demo
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet, Clean Dark Footer (Zero Admin Links) */}
      <footer className="bg-[#14152E] text-indigo-100 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 text-xs">
          <div className="flex items-center gap-2.5">
            <BilloraLogo size={24} />
            <span className="text-base font-extrabold text-white">
              Bill<span className="text-[#EF6820]">ora</span>
            </span>
            <span className="text-indigo-200/70">· GST Billing, Barcode POS &amp; Custom Canva Bills</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-indigo-200">
            <button
              type="button"
              onClick={() => setDownloadModalTab('mobile')}
              className="hover:text-white font-semibold text-amber-300"
            >
              Download App
            </button>
            <button type="button" onClick={() => onNavigate('terms')} className="hover:text-white">
              Terms
            </button>
            <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-white">
              Privacy
            </button>
            <button
              type="button"
              onClick={() => onNavigate('refund-policy')}
              className="hover:text-white"
            >
              Refund Policy
            </button>
            <button type="button" onClick={() => onNavigate('cookies')} className="hover:text-white">
              Cookies
            </button>
            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className="hover:text-white font-semibold text-emerald-300"
            >
              WhatsApp 9265964077
            </button>
            <button type="button" onClick={() => onNavigate('sitemap')} className="hover:text-white">
              Sitemap
            </button>
          </div>
        </div>
      </footer>

      {/* Interactive Download, Hardware & ROI Modal */}
      {downloadModalTab && (
        <DownloadShowcaseModal
          initialTab={downloadModalTab}
          onClose={() => setDownloadModalTab(null)}
          onChoosePlan={() => scrollToSection('billora-plans')}
        />
      )}

      {/* On-Demand Interactive 30s Demo Video Modal (keeps landing page sleek & fast) */}
      {demoModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Billora Interactive Demo Video"
        >
          <div className="relative max-w-5xl w-full bg-white rounded-2xl shadow-2xl overflow-hidden billora-modal-pop">
            <button
              type="button"
              onClick={() => setDemoModalOpen(false)}
              aria-label="Close demo video"
              className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-slate-900/80 text-white hover:bg-slate-900 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="p-2 sm:p-4">
              <DemoVideoPlayer />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

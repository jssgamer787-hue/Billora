import React from 'react';
import { ArrowLeft, Cookie, FileText, Globe, RotateCcw, Shield } from 'lucide-react';
import type { AppRoute } from '../types/borebill';
import { MERCHANT_UPI_ID } from '../utils/billing';
import { BilloraLogo } from './BilloraLogo';

interface LegalPageProps {
  route: 'terms' | 'privacy' | 'refund-policy' | 'cookies' | 'sitemap';
  onNavigate: (route: AppRoute) => void;
}

export function LegalAndSitemapPage({ route, onNavigate }: LegalPageProps) {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#1C92F1]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Billora Workspace
        </button>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {(
            [
              ['terms', 'Terms'],
              ['privacy', 'Privacy'],
              ['refund-policy', 'Refund Policy'],
              ['cookies', 'Cookies'],
              ['sitemap', 'Sitemap'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className={`font-medium transition-colors ${
                route === id ? 'text-[#1C92F1] underline underline-offset-4' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <article className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6 text-sm text-slate-700 leading-relaxed">
        {route === 'terms' && (
          <>
            <div className="pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1C92F1] mb-1">
                <FileText className="w-4 h-4" />
                <span>Legal Agreement · Effective December 2026</span>
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Billora Terms &amp; Conditions</h1>
            </div>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">1. Scope of Billora Services</h2>
              <p>
                Billora provides cloud and offline-sync GST billing, barcode POS, inventory tracking, party khata ledgers, and GSTR-1 reporting software for Indian businesses. By registering or issuing bills on Billora, you agree to comply with applicable Indian GST and IT regulations.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">2. Subscription Pricing &amp; UPI Autopay</h2>
              <p>
                Paid Billora subscriptions are offered across three tiers: Starter (₹150/month), Growth (₹300/month), and Enterprise (₹450/month). Annual plans carry a 20% discount (₹1,440/year, ₹2,880/year, and ₹4,320/year respectively). Recurring subscription payments are collected via NPCI UPI Autopay routed to Billora&apos;s verified merchant VPA <span className="font-mono font-semibold text-slate-900">{MERCHANT_UPI_ID}</span>.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">3. Merchant Tax &amp; Accounting Responsibility</h2>
              <p>
                Billora calculates CGST, SGST, and IGST automatically based on the HSN codes, GST slabs, and Place of Supply configured by your business. You remain solely responsible for verifying tax rates and filing official returns on the GSTN portal.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">4. Account Integrity &amp; Governing Law</h2>
              <p>
                Submitting fabricated UTR numbers or attempting to bypass plan metering results in immediate suspension of cloud sync. These terms are governed by the laws of India, with jurisdiction in Mumbai, Maharashtra.
              </p>
            </section>
          </>
        )}

        {route === 'privacy' && (
          <>
            <div className="pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1C92F1] mb-1">
                <Shield className="w-4 h-4" />
                <span>DPDP Act Compliant · Updated December 2026</span>
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Billora Privacy Policy</h1>
            </div>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">1. Business &amp; Customer Data We Store</h2>
              <p>
                When you sign in to Billora Cloud Sync, we store your business profile (name, GSTIN, address, phone, email), inventory catalog, barcode records, party khata ledgers, invoices, and UPI Autopay mandate references strictly scoped to your authenticated user ID in Google Cloud Firestore.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">2. Strict Tenant Isolation &amp; Zero Data Resale</h2>
              <p>
                Your invoices, pricing margins, and customer phone numbers are protected by owner-only Firestore security rules. Billora never sells, rents, or shares your customer lists or GST turnover data with third-party advertisers or competitors.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">3. Camera &amp; Hardware Permissions</h2>
              <p>
                Camera access is requested solely when you activate the Camera Barcode Scanner in POS mode. Video frames are decoded locally in your browser to read EAN-13/Code128 barcodes and are never recorded or uploaded to any server.
              </p>
            </section>
          </>
        )}

        {route === 'refund-policy' && (
          <>
            <div className="pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1C92F1] mb-1">
                <RotateCcw className="w-4 h-4" />
                <span>Billing &amp; Cancellation Guarantee</span>
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Refund &amp; Cancellation Policy</h1>
            </div>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">1. 7-Day Refund Window on Yearly Plans</h2>
              <p>
                First-time purchases of any Billora Yearly plan (Starter ₹1,440, Growth ₹2,880, Enterprise ₹4,320) are eligible for a 100% refund if requested within 7 calendar days of payment verification, provided fewer than 25 GST tax invoices have been generated.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">2. Monthly Subscriptions &amp; UPI Autopay Cancellation</h2>
              <p>
                Monthly plans (₹150, ₹300, ₹450) are non-refundable once the billing period begins, but you may pause or revoke your recurring UPI Autopay mandate at any time from your UPI app (Junio, GPay, PhonePe, Paytm, or BHIM) under the &ldquo;Autopay / Mandates&rdquo; menu at least 24 hours before the next debit date.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">3. Duplicate Payments &amp; Settlement Timeline</h2>
              <p>
                If a duplicate debit occurs to <span className="font-mono font-semibold">{MERCHANT_UPI_ID}</span>, share both UTR numbers with Billora Support. Verified refunds are credited back to the originating UPI handle within 5 to 7 working days.
              </p>
            </section>
          </>
        )}

        {route === 'cookies' && (
          <>
            <div className="pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1C92F1] mb-1">
                <Cookie className="w-4 h-4" />
                <span>Browser Storage &amp; Preferences</span>
              </div>
              <h1 className="text-2xl font-bold text-slate-900">Cookie &amp; Local Storage Policy</h1>
            </div>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">1. Essential Functional Storage</h2>
              <p>
                Billora uses essential browser cookies and local storage to keep your Google Cloud authentication session active, preserve unsaved POS cart drafts, remember your thermal printer layout (50×25mm or A4), and store your offline working ledger when disconnected.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="text-base font-bold text-slate-900">2. Preference Cookies</h2>
              <p>
                Optional preference storage remembers your selected industry edition (Kirana, Pharmacy, Electronics, Garments), scanner beep toggle, and billing cadence toggle (Monthly vs Yearly). You can opt into Essential Only at any time from the Cookie Consent bar.
              </p>
            </section>
          </>
        )}

        {route === 'sitemap' && (
          <>
            <div className="pb-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1C92F1] mb-1">
                  <Globe className="w-4 h-4" />
                  <span>Billora Public Directory · XML at /sitemap.xml</span>
                </div>
                <h1 className="text-2xl font-bold text-slate-900">Billora Sitemap</h1>
              </div>
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-mono font-semibold text-[#1C92F1] hover:underline"
              >
                View sitemap.xml
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
              <div className="space-y-2.5">
                <h2 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-200">
                  Billing &amp; POS Workspace
                </h2>
                <ul className="space-y-2 text-xs">
                  <li>
                    <button type="button" onClick={() => onNavigate('dashboard')} className="text-[#1C92F1] hover:underline font-medium">
                      Business Dashboard (/)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('pos')} className="text-[#1C92F1] hover:underline font-medium">
                      Barcode POS Counter (/pos)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('invoices')} className="text-[#1C92F1] hover:underline font-medium">
                      Sales &amp; GST Invoices (/invoices)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('inventory')} className="text-[#1C92F1] hover:underline font-medium">
                      Inventory &amp; Barcode Labels (/inventory)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('parties')} className="text-[#1C92F1] hover:underline font-medium">
                      Parties &amp; Khata Ledger (/parties)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('reports')} className="text-[#1C92F1] hover:underline font-medium">
                      GSTR-1 &amp; Business Reports (/reports)
                    </button>
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <h2 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-200">
                  Software Suite &amp; Pricing
                </h2>
                <ul className="space-y-2 text-xs">
                  <li>
                    <button type="button" onClick={() => onNavigate('bill-designer')} className="text-[#1C92F1] hover:underline font-medium">
                      Shop Logo, Bill Designer &amp; Dynamic QR (/bill-designer)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('billora-ai')} className="text-[#1C92F1] hover:underline font-medium">
                      Billora AI Multilingual Sales Summary (/billora-ai)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('ecosystem')} className="text-[#1C92F1] hover:underline font-medium">
                      Billora Software Ecosystem (/ecosystem)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('pricing')} className="text-[#1C92F1] hover:underline font-medium">
                      Plans &amp; UPI Autopay Pricing (/pricing)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('contact')} className="text-emerald-700 hover:underline font-semibold">
                      Contact Us — WhatsApp 9265964077 (/contact)
                    </button>
                  </li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <h2 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-200">
                  Legal &amp; Compliance
                </h2>
                <ul className="space-y-2 text-xs">
                  <li>
                    <button type="button" onClick={() => onNavigate('terms')} className="text-[#1C92F1] hover:underline font-medium">
                      Terms &amp; Conditions (/terms)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('privacy')} className="text-[#1C92F1] hover:underline font-medium">
                      Privacy Policy (/privacy)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('refund-policy')} className="text-[#1C92F1] hover:underline font-medium">
                      Refund &amp; Cancellation Policy (/refund-policy)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('cookies')} className="text-[#1C92F1] hover:underline font-medium">
                      Cookie Policy (/cookies)
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onNavigate('sitemap')} className="text-[#1C92F1] hover:underline font-medium">
                      HTML Sitemap (/sitemap)
                    </button>
                  </li>
                </ul>
              </div>
            </div>
          </>
        )}
      </article>
    </div>
  );
}

interface NotFoundPageProps {
  attemptedPath: string;
  onNavigate: (route: AppRoute) => void;
}

export function NotFoundPage({ attemptedPath, onNavigate }: NotFoundPageProps) {
  return (
    <div className="min-h-[72vh] flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
        <div className="flex justify-center mb-4">
          <BilloraLogo size={48} />
        </div>
        <p className="text-xs font-mono font-semibold text-[#1C92F1] tracking-wider">
          HTTP 404 · DOMAIN BREAKPOINT NOT FOUND
        </p>
        <h1 className="text-3xl font-extrabold text-slate-900 mt-2">Page Not Found</h1>
        <p className="text-sm text-slate-600 mt-2">
          The route <span className="font-mono text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">{attemptedPath}</span> does not match any active Billora billing endpoint.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="px-4 py-2.5 bg-[#1C92F1] text-white text-sm font-semibold rounded-lg hover:bg-[#127CD4] transition-colors"
          >
            Go to Dashboard
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="px-4 py-2.5 border border-slate-200 text-slate-700 text-sm font-semibold rounded-lg hover:border-[#1C92F1] hover:text-[#1C92F1]"
          >
            Open Barcode POS
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sitemap')}
            className="px-4 py-2.5 border border-slate-200 text-slate-700 text-sm font-semibold rounded-lg hover:border-[#1C92F1] hover:text-[#1C92F1]"
          >
            View Sitemap
          </button>
        </div>
      </div>
    </div>
  );
}

interface CookieBannerProps {
  onAccept: (level: 'all' | 'essential') => void;
  onOpenCookiePolicy: () => void;
}

export function CookieConsentBanner({ onAccept, onOpenCookiePolicy }: CookieBannerProps) {
  return (
    <div
      role="region"
      aria-label="Cookie consent"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-40 bg-white border border-slate-200 rounded-xl shadow-lg p-4 flex flex-col gap-3"
    >
      <div className="text-xs text-slate-600 leading-relaxed">
        <span className="font-semibold text-slate-900">Billora uses cookies &amp; local storage</span>{' '}
        to keep your GST session, barcode printer settings, and offline drafts intact.{' '}
        <button
          type="button"
          onClick={onOpenCookiePolicy}
          className="text-[#1C92F1] font-medium underline"
        >
          Cookie Policy
        </button>
      </div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onAccept('essential')}
          className="px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
        >
          Essential Only
        </button>
        <button
          type="button"
          onClick={() => onAccept('all')}
          className="px-3.5 py-1.5 text-xs font-semibold bg-[#1C92F1] text-white rounded-lg hover:bg-[#127CD4]"
        >
          Accept All
        </button>
      </div>
    </div>
  );
}

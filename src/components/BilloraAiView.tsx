import React, { useMemo, useState } from 'react';
import { Check, Copy, Languages, Loader2, Sparkles } from 'lucide-react';
import type {
  BusinessProfile,
  InventoryItem,
  Invoice,
  Party,
} from '../types/borebill';
import { formatINR } from '../utils/billing';

interface BilloraAiViewProps {
  business: BusinessProfile;
  items: InventoryItem[];
  parties: Party[];
  invoices: Invoice[];
  onSummaryGenerated: () => void;
}

const PRESET_LANGUAGES = [
  'English',
  'Hindi (हिन्दी)',
  'Gujarati (ગુજરાતી)',
  'Marathi (मराठी)',
  'Tamil (தமிழ்)',
  'Telugu (తెలుగు)',
  'Kannada (ಕನ್ನಡ)',
  'Malayalam (മലയാളം)',
  'Bengali (বাংলা)',
  'Punjabi (ਪੰਜਾਬੀ)',
  'Odia (ଓଡ଼ିଆ)',
  'Assamese (অসমীয়া)',
  'Urdu (اردو)',
  'Hinglish',
  'Spanish (Español)',
  'French (Français)',
  'Arabic (العربية)',
  'German (Deutsch)',
];

export function BilloraAiView({
  business,
  items,
  parties,
  invoices,
  onSummaryGenerated,
}: BilloraAiViewProps) {
  const [selectedLang, setSelectedLang] = useState<string>('Hindi (हिन्दी)');
  const [customLanguage, setCustomLanguage] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [summary, setSummary] = useState<string>('');
  const [generatedLang, setGeneratedLang] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const salesMetrics = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const salesInvoices = invoices.filter(
      (i) => i.invoiceType === 'tax_invoice' || i.invoiceType === 'pos_receipt'
    );
    const todayInvoices = salesInvoices.filter((i) => i.date === today);
    const totalRevenue = salesInvoices.reduce((s, i) => s + i.grandTotal, 0);
    const todayRevenue = todayInvoices.reduce((s, i) => s + i.grandTotal, 0);
    const totalGst = salesInvoices.reduce((s, i) => s + i.totalTax, 0);

    const byPaymentMode: Record<string, number> = { cash: 0, upi: 0, card: 0, credit: 0 };
    const itemQtyMap = new Map<string, { name: string; qty: number; revenue: number }>();

    for (const inv of salesInvoices) {
      byPaymentMode[inv.paymentMode] = (byPaymentMode[inv.paymentMode] || 0) + inv.grandTotal;
      for (const line of inv.items) {
        const cur = itemQtyMap.get(line.name) || { name: line.name, qty: 0, revenue: 0 };
        cur.qty += line.qty;
        cur.revenue += line.lineTotal;
        itemQtyMap.set(line.name, cur);
      }
    }

    const topItems = Array.from(itemQtyMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
    const lowStock = items
      .filter((i) => i.stockQty <= i.lowStockAlert)
      .map((i) => ({ name: i.name, stockQty: i.stockQty, unit: i.unit }));
    const toCollect = parties.reduce((s, p) => (p.balance > 0 ? s + p.balance : s), 0);

    return {
      todayDate: today,
      todayBillCount: todayInvoices.length,
      todayRevenue,
      totalRecordedBills: salesInvoices.length,
      totalRecordedRevenue: totalRevenue,
      totalGstCollected: totalGst,
      paymentSplitINR: byPaymentMode,
      receivablesToCollectINR: toCollect,
      topSellingItems: topItems,
      lowStockAlerts: lowStock,
    };
  }, [invoices, items, parties]);

  const activeLanguage = customLanguage.trim() || selectedLang;

  const handleGenerateSummary = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/billora-ai/summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: activeLanguage,
          businessName: business.businessName,
          dateLabel: salesMetrics.todayDate,
          metrics: salesMetrics,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not generate summary right now.');
        return;
      }
      setSummary(data.summary || '');
      setGeneratedLang(data.language || activeLanguage);
      onSummaryGenerated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Network error while connecting to Billora AI server.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!summary) return;
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 5 Cols: Language Selection & Data Snapshot */}
      <div className="lg:col-span-5 space-y-5">
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Languages className="w-5 h-5 text-[#1C92F1]" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Billora AI Daily Sales Summarizer
              </h2>
              <p className="text-xs text-slate-500">
                Summarize your shop&apos;s daily sales, GST &amp; stock alerts in any language.
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700 mb-2">
              Choose Indian or Global Language ({PRESET_LANGUAGES.length}+ built-in)
            </p>
            <div className="grid grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-1">
              {PRESET_LANGUAGES.map((lang) => {
                const active = !customLanguage.trim() && selectedLang === lang;
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      setSelectedLang(lang);
                      setCustomLanguage('');
                    }}
                    className={`px-2.5 py-2 text-left text-xs font-medium rounded-lg border transition-colors truncate ${
                      active
                        ? 'border-[#1C92F1] bg-[#EFF7FF] text-[#0B3A66] font-semibold'
                        : 'border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="custom-ai-lang" className="block text-xs font-medium text-slate-700 mb-1">
              Or type any other language (e.g. Bhojpuri, Konkani, Japanese, Nepali)
            </label>
            <input
              id="custom-ai-lang"
              type="text"
              value={customLanguage}
              onChange={(e) => setCustomLanguage(e.target.value)}
              placeholder="Enter any language..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
            />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerateSummary()}
            className="w-full py-2.5 px-4 bg-[#1C92F1] text-white text-sm font-semibold rounded-lg hover:bg-[#127CD4] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {loading
              ? `Summarizing in ${activeLanguage}...`
              : `Generate Daily Summary in ${activeLanguage}`}
          </button>
        </section>

        {/* Live Store Data Sent to Billora AI */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-xs">
          <h3 className="text-sm font-bold text-slate-900">Store Data Included in Briefing</h3>
          <div className="flex justify-between text-slate-600">
            <span>Today&apos;s Sales ({salesMetrics.todayBillCount} bills)</span>
            <span className="font-mono font-semibold text-slate-900">
              {formatINR(salesMetrics.todayRevenue)}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Total Ledger Sales ({salesMetrics.totalRecordedBills} bills)</span>
            <span className="font-mono font-semibold text-slate-900">
              {formatINR(salesMetrics.totalRecordedRevenue)}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>GST Tax Collected</span>
            <span className="font-mono font-semibold text-slate-900">
              {formatINR(salesMetrics.totalGstCollected)}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Customer Receivables (To Collect)</span>
            <span className="font-mono font-semibold text-emerald-700">
              {formatINR(salesMetrics.receivablesToCollectINR)}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Low Stock Reorder Alerts</span>
            <span className="font-mono font-semibold text-amber-700">
              {salesMetrics.lowStockAlerts.length} items
            </span>
          </div>
        </section>
      </div>

      {/* Right 7 Cols: Generated Multilingual AI Report */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl min-h-[420px] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {generatedLang
                ? `Daily Sales Summary — ${generatedLang}`
                : 'Your Daily Shopkeeper Briefing'}
            </h3>
            <p className="text-xs text-slate-500">
              {business.businessName} · Ready to read or share on WhatsApp
            </p>
          </div>
          {summary && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 bg-white rounded-lg text-slate-700 hover:border-[#1C92F1] hover:text-[#1C92F1]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy for WhatsApp'}
            </button>
          )}
        </div>

        <div className="p-6 flex-1">
          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 leading-relaxed">
              <p className="font-semibold mb-1">Billora AI Notice</p>
              <p>{error}</p>
            </div>
          )}

          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-center space-y-3 text-slate-500">
              <Loader2 className="w-7 h-7 text-[#1C92F1] animate-spin" />
              <p className="text-sm font-medium text-slate-700">
                Preparing your shop briefing in {activeLanguage}...
              </p>
            </div>
          ) : summary ? (
            <div
              className="whitespace-pre-wrap text-sm text-slate-800 leading-7"
              data-testid="billora-ai-output"
            >
              {summary}
            </div>
          ) : (
            <div className="py-14 text-center max-w-md mx-auto space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                Select any language and click &ldquo;Generate Daily Summary&rdquo;
              </p>
              <p className="text-xs text-slate-500">
                Billora AI reads your real POS receipts, GST invoices, payment split (Cash/UPI/Credit), receivables, and low-stock items to write a concise closing-time summary in the shopkeeper&apos;s own language.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

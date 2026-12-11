import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  MessageCircle,
  Printer,
  QrCode,
  ScanBarcode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { formatINR } from '../utils/billing';
import { BilloraLogo } from './BilloraLogo';
import { Tilt3DCard } from './Tilt3DCard';

interface DownloadShowcaseModalProps {
  initialTab?: 'desktop' | 'mobile' | 'hardware' | 'calculator';
  onClose: () => void;
  onChoosePlan: () => void;
}

const PLATFORM_TABS = [
  {
    id: 'desktop' as const,
    label: 'Windows & Mac POS',
    icon: Laptop,
    headline: 'Install Billora Desktop App (Offline Counter Ready)',
    subtitle: 'Runs like native billing software on Windows 10/11 & macOS with zero lag, F2/F4 shortcuts, and direct thermal/A4 printing.',
    highlights: [
      'Instant barcode gun auto-entry (<20ms scan latency)',
      'Works offline during internet outages with auto cloud sync',
      '1-click GSTR-1 / GSTR-3B CA CSV export & Govt GST verification',
    ],
    installNote: 'Click "Install Billora Now" below or click the Install icon in Chrome / Edge address bar.',
  },
  {
    id: 'mobile' as const,
    label: 'Android & iOS App',
    icon: Smartphone,
    headline: 'Carry Your Complete Shop Khata & Billing in Your Pocket',
    subtitle: 'Create GST bills on mobile, scan barcodes with phone camera, and send bills directly to customer WhatsApp in 1 tap.',
    highlights: [
      'Direct WhatsApp bill sharing with unique per-bill Dynamic UPI QR',
      'Live daily & monthly revenue charts + low-stock alerts',
      'Billora AI daily business summary in Hindi, Gujarati, Marathi & 18+ languages',
    ],
    installNote: 'On Android Chrome tap Menu -> Install App. On iPhone Safari tap Share -> Add to Home Screen.',
  },
  {
    id: 'hardware' as const,
    label: 'Scanner & Printer Hub',
    icon: Printer,
    headline: 'Plug-and-Play Barcode Gun & Thermal Printer Ecosystem',
    subtitle: 'Connect USB/2.4GHz HID scanners, COM serial guns, WebUSB & Bluetooth 58mm/80mm thermal printers without complex drivers.',
    highlights: [
      'Live hardware connectivity dashboard for scanner, printer & GST portal',
      'Auto-print ESC/POS receipts with shop logo & scannable dynamic QR',
      'Bulk EAN-13 barcode sticker studio for custom store items',
    ],
    installNote: 'Supported natively inside Chrome & Edge desktop / Android browsers.',
  },
  {
    id: 'calculator' as const,
    label: 'Shop ROI Calculator',
    icon: Zap,
    headline: 'See How Much Time & Money Billora Saves Your Shop',
    subtitle: 'Move the slider to match your daily counter volume and compare manual billing vs Billora Barcode POS.',
    highlights: [
      '3x faster checkout with barcode gun + F2/F4 counter shortcuts',
      'Zero GST calculation errors & instant WhatsApp payment reminders',
      'Starts at just ₹120/mo on yearly billing (20% flat savings)',
    ],
    installNote: 'Activate any Monthly (from ₹150/mo) or Yearly (from ₹1,440/yr) plan to begin immediately.',
  },
];

export function DownloadShowcaseModal({
  initialTab = 'desktop',
  onClose,
  onChoosePlan,
}: DownloadShowcaseModalProps) {
  const [activeTab, setActiveTab] = useState<'desktop' | 'mobile' | 'hardware' | 'calculator'>(
    initialTab
  );
  const [dailyBills, setDailyBills] = useState(65);
  const [installFeedback, setInstallFeedback] = useState('');
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const currentTab = PLATFORM_TABS.find((t) => t.id === activeTab) || PLATFORM_TABS[0];

  const roiStats = useMemo(() => {
    const monthlyBills = dailyBills * 28;
    const hoursSavedPerMonth = Math.round((monthlyBills * 45) / 3600);
    const recoveredCreditPerMonth = Math.round(dailyBills * 145);
    return { monthlyBills, hoursSavedPerMonth, recoveredCreditPerMonth };
  }, [dailyBills]);

  const handleInstallNow = async () => {
    if (isInstalled) {
      setInstallFeedback('Billora App is already installed on this device!');
      return;
    }
    if (isInstallable) {
      const ok = await install();
      setInstallFeedback(
        ok
          ? 'Billora App installed! Launch it directly from your Home Screen or Desktop.'
          : 'Install prompt dismissed — you can install anytime from your browser bar.'
      );
      return;
    }
    setInstallFeedback(
      isIOS
        ? 'In Safari, tap Share -> "Add to Home Screen" to install Billora instantly.'
        : 'In Chrome/Edge, click the Install App icon in the address bar (or Menu -> Install Billora).'
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-showcase-title"
    >
      <div className="billora-modal-pop bg-white border border-slate-200 rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl my-auto">
        {/* Header */}
        <div className="bg-[#0B3A66] text-white px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BilloraLogo size={34} />
            <div>
              <h2 id="download-showcase-title" className="text-base font-bold leading-tight">
                Download Billora — Multi-Device GST Billing SaaS Ecosystem
              </h2>
              <p className="text-xs text-sky-200 mt-0.5">
                Windows · macOS · Android · iOS · Offline Web POS · Barcode &amp; Thermal Hardware
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close download modal"
            onClick={onClose}
            className="p-1.5 rounded-lg text-sky-200 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Interactive Platform Switcher */}
        <div className="px-6 pt-4 pb-2 border-b border-slate-200 bg-[#F4F7FB] flex flex-wrap gap-2">
          {PLATFORM_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1C92F1] text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:border-[#1C92F1] hover:text-[#1C92F1]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Main 3D Split Content */}
        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left: Interactive 3D Visual Device / ROI Stage */}
          <div className="lg:col-span-6 billora-3d-stage">
            <Tilt3DCard
              maxTilt={6}
              className="bg-gradient-to-br from-[#0B3A66] via-[#0F4C81] to-[#1C92F1] text-white rounded-2xl p-5 border border-sky-400/30"
            >
              {activeTab === 'calculator' ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-sky-100">
                    <span className="font-semibold">Interactive Counter Speed Estimator</span>
                    <span className="font-mono font-bold text-white">{dailyBills} bills/day</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={400}
                    step={5}
                    aria-label="Average daily bills"
                    value={dailyBills}
                    onChange={(e) => setDailyBills(Number(e.target.value))}
                    className="w-full accent-white cursor-pointer"
                  />
                  <div className="grid grid-cols-3 gap-2.5 pt-1">
                    <div className="bg-white/12 border border-white/15 rounded-xl p-3">
                      <p className="text-[11px] text-sky-100">Monthly Bills</p>
                      <p className="text-lg font-bold font-mono tabular-nums mt-0.5">
                        {roiStats.monthlyBills.toLocaleString('en-IN')}
                      </p>
                    </div>
                    <div className="bg-white/12 border border-white/15 rounded-xl p-3">
                      <p className="text-[11px] text-sky-100">Time Saved</p>
                      <p className="text-lg font-bold font-mono tabular-nums mt-0.5">
                        {roiStats.hoursSavedPerMonth} hrs/mo
                      </p>
                    </div>
                    <div className="bg-white/12 border border-white/15 rounded-xl p-3">
                      <p className="text-[11px] text-sky-100">Faster Khata</p>
                      <p className="text-lg font-bold font-mono tabular-nums mt-0.5">
                        {formatINR(roiStats.recoveredCreditPerMonth, false)}
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-sky-100 leading-relaxed">
                    Switching from manual paper bills to Billora Barcode POS + WhatsApp Dynamic QR cuts checkout wait times by over 60%.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs text-sky-100">
                    <span className="font-semibold">{currentTab.label} Live Workspace</span>
                    <span className="font-mono text-[11px]">myBillBook-Speed UI</span>
                  </div>
                  {/* 3D Sculpted Counter Preview Card */}
                  <div className="bg-white text-slate-900 rounded-xl p-4 shadow-xl space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                      <div>
                        <p className="text-xs font-extrabold text-[#0B3A66]">Shree Ganesh Supermart</p>
                        <p className="text-[11px] text-slate-500 font-mono">INV #BLR/26-27/1042 · GST Verified</p>
                      </div>
                      <QrCode className="w-8 h-8 text-[#1C92F1]" />
                    </div>
                    <div className="space-y-1.5 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-700">Basmati Rice 5kg × 1</span>
                        <span className="font-mono font-semibold tabular-nums">₹540.00</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-700">Fortune Sunlite Oil 1L × 2</span>
                        <span className="font-mono font-semibold tabular-nums">₹276.00</span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-slate-100 font-bold text-[#0B3A66]">
                        <span>Grand Total (Dynamic UPI QR)</span>
                        <span className="font-mono tabular-nums">₹857.00</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-[10px] font-semibold text-center pt-1">
                      <div className="bg-[#EFF7FF] text-[#0B3A66] py-1.5 rounded-md flex items-center justify-center gap-1">
                        <ScanBarcode className="w-3 h-3 text-[#1C92F1]" />
                        HID Scan
                      </div>
                      <div className="bg-emerald-50 text-emerald-800 py-1.5 rounded-md flex items-center justify-center gap-1">
                        <MessageCircle className="w-3 h-3 text-emerald-600" />
                        WhatsApp
                      </div>
                      <div className="bg-slate-100 text-slate-800 py-1.5 rounded-md flex items-center justify-center gap-1">
                        <Printer className="w-3 h-3 text-slate-600" />
                        80mm Print
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </Tilt3DCard>
          </div>

          {/* Right: Copy + Install / Plan Actions */}
          <div className="lg:col-span-6 space-y-4">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900 leading-snug">
                {currentTab.headline}
              </h3>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                {currentTab.subtitle}
              </p>
            </div>

            <ul className="space-y-2 text-xs text-slate-700">
              {currentTab.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#1C92F1] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
              {installFeedback || currentTab.installNote}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleInstallNow()}
                data-testid="modal-install-billora-btn"
                className="billora-3d-btn inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#1C92F1] text-white text-xs font-bold rounded-lg hover:bg-[#127CD4] whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                {isInstalled ? 'Installed on Device' : 'Download / Install Web App'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onChoosePlan();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#0B3A66] text-white text-xs font-bold rounded-lg hover:bg-[#1C92F1] transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" />
                View Monthly &amp; Yearly Plans
              </button>
              <a
                href="https://wa.me/919265964077?text=Hi%20Billora%20Team%2C%20I%20want%20to%20download%20and%20activate%20Billora%20for%20my%20shop."
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold rounded-lg hover:bg-emerald-100 whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp 9265964077
              </a>
            </div>
          </div>
        </div>

        {/* Footer Trust Line */}
        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#1C92F1]" />
            <span>Govt GST Portal Verified Invoicing · Encrypted Cloud Backup · UPI Autopay (9265964077@junio)</span>
          </div>
          <span className="font-mono font-semibold text-[#0B3A66]">From ₹150/mo or ₹1,440/yr</span>
        </div>
      </div>
    </div>
  );
}

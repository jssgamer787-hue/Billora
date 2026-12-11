import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Monitor,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __billoraInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? window.__billoraInstallPrompt || null : null
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));
    setIsAndroid(/android/.test(ua));
    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    if (window.__billoraInstallPrompt) {
      setDeferredPrompt(window.__billoraInstallPrompt);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__billoraInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleReady = () => {
      if (window.__billoraInstallPrompt) {
        setDeferredPrompt(window.__billoraInstallPrompt);
      }
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      window.__billoraInstallPrompt = null;
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('billora-install-ready', handleReady);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('billora-install-ready', handleReady);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const install = async () => {
    const promptToUse = deferredPrompt || window.__billoraInstallPrompt || null;
    if (!promptToUse) return false;
    await promptToUse.prompt();
    const { outcome } = await promptToUse.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      window.__billoraInstallPrompt = null;
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isAndroid,
    isInIframe,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return isOnline;
}

export function PWAInstallButton({
  compact = false,
  className = '',
  onOpenCustomModal,
}: {
  compact?: boolean;
  className?: string;
  onOpenCustomModal?: () => void;
}) {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [deviceTab, setDeviceTab] = useState<'android' | 'ios' | 'desktop'>('android');
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (isIOS) setDeviceTab('ios');
    else if (isAndroid) setDeviceTab('android');
    else setDeviceTab('android');
  }, [isAndroid, isIOS]);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    if (onOpenCustomModal) {
      onOpenCustomModal();
    } else {
      setGuideOpen(true);
    }
  };

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        data-testid="pwa-install-btn"
        className={`${
          compact
            ? 'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#0B3A66] border border-[#BCE0FD] bg-[#EFF7FF] rounded-lg hover:bg-[#DCEEFF] transition-colors whitespace-nowrap shrink-0'
            : 'w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#0B3A66] border border-[#BCE0FD] bg-[#EFF7FF] rounded-lg hover:bg-[#DCEEFF] transition-colors whitespace-nowrap'
        } ${className}`.trim()}
      >
        <Download className="w-3.5 h-3.5 text-[#1C92F1] shrink-0" />
        {compact ? (
          <>
            <span className="sm:hidden">Install App</span>
            <span className="hidden sm:inline">Install Billora App</span>
          </>
        ) : (
          'Install Billora on Phone / PC'
        )}
      </button>

      {guideOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-slate-900/55 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
          >
          <div className="billora-modal-pop bg-white border border-slate-200 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
            <div className="bg-[#0B3A66] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-[#1C92F1]" />
                <h2 id="pwa-install-guide-title" className="text-sm font-bold">
                  Install Billora on Your Phone or PC
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close install guide"
                onClick={() => setGuideOpen(false)}
                className="p-1 text-sky-200 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Device Selector */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setDeviceTab('android')}
                  className={`py-1.5 rounded-md transition-colors ${
                    deviceTab === 'android' ? 'bg-white text-[#0B3A66] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Android Phone
                </button>
                <button
                  type="button"
                  onClick={() => setDeviceTab('ios')}
                  className={`py-1.5 rounded-md transition-colors ${
                    deviceTab === 'ios' ? 'bg-white text-[#0B3A66] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  iPhone (iOS)
                </button>
                <button
                  type="button"
                  onClick={() => setDeviceTab('desktop')}
                  className={`py-1.5 rounded-md transition-colors ${
                    deviceTab === 'desktop' ? 'bg-white text-[#0B3A66] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Windows / Mac
                </button>
              </div>

              {deviceTab === 'android' && (
                <div className="space-y-2.5 text-xs text-slate-700">
                  <p className="font-semibold text-slate-900">
                    Install Billora directly on your Android phone (Chrome / Edge / Samsung):
                  </p>
                  <ol className="space-y-2 list-decimal list-inside leading-relaxed">
                    <li>Open this page in <strong>Google Chrome</strong> on your phone.</li>
                    <li>Tap the <strong>3-dot menu (⋮)</strong> at the top-right corner of Chrome.</li>
                    <li>Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>) and confirm <strong>Install</strong>.</li>
                  </ol>
                </div>
              )}

              {deviceTab === 'ios' && (
                <div className="space-y-2.5 text-xs text-slate-700">
                  <p className="font-semibold text-slate-900">
                    Install Billora on your iPhone or iPad (Safari):
                  </p>
                  <ol className="space-y-2 list-decimal list-inside leading-relaxed">
                    <li>Open Billora in <strong>Safari</strong> on your iPhone.</li>
                    <li>Tap the <strong>Share icon</strong> (square with upward arrow) in the bottom bar.</li>
                    <li>Scroll down, tap <strong>Add to Home Screen</strong>, and tap <strong>Add</strong>.</li>
                  </ol>
                </div>
              )}

              {deviceTab === 'desktop' && (
                <div className="space-y-2.5 text-xs text-slate-700">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Monitor className="w-4 h-4 text-[#1C92F1]" />
                    Install Billora on Windows / Mac Desktop Counter:
                  </p>
                  <ol className="space-y-2 list-decimal list-inside leading-relaxed">
                    <li>In Chrome or Edge, click the <strong>Install icon</strong> in the top-right address bar.</li>
                    <li>Click <strong>Install</strong> to create a standalone Desktop shortcut with offline POS caching.</li>
                  </ol>
                </div>
              )}

              {/* Direct Phone Open / Copy Link Helper (crucial when inside preview iframe or WhatsApp browser) */}
              <div className="p-3 bg-[#EFF7FF] border border-[#BCE0FD] rounded-xl space-y-2 text-xs">
                <p className="font-semibold text-[#0B3A66]">
                  {isInIframe
                    ? 'Opened inside preview frame? Open directly in your phone browser to install:'
                    : 'Share or open this link directly in Chrome / Safari on your phone:'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#BCE0FD] text-[#0B3A66] font-semibold rounded-lg hover:bg-sky-50"
                  >
                    {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedUrl ? 'Link Copied!' : 'Copy Phone Install Link'}
                  </button>
                  <a
                    href={appUrl || '/'}
                    target="_top"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1C92F1] text-white font-semibold rounded-lg hover:bg-[#127CD4]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Standalone App
                  </a>
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  className="px-4 py-2 bg-[#0B3A66] text-white text-xs font-semibold rounded-lg hover:bg-[#1C92F1]"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline Mode — Billing continues using cached local ledger</span>
    </div>
  );
}

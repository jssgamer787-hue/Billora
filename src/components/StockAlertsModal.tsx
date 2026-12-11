import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Laptop,
  PackagePlus,
  Smartphone,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  BrowserNotificationPermission,
  LowStockAlertItem,
  StockAlertPrefs,
} from '../utils/stockAlerts';

interface StockAlertsModalProps {
  isOpen: boolean;
  alerts: LowStockAlertItem[];
  permission: BrowserNotificationPermission;
  prefs: StockAlertPrefs;
  onClose: () => void;
  onRequestPermission: () => Promise<void>;
  onUpdatePrefs: (next: StockAlertPrefs) => void;
  onSendTestNotification: () => Promise<void>;
  onQuickRestock: (itemId: string, addQty: number) => void;
  onOpenInventory: () => void;
}

export function StockAlertsModal({
  isOpen,
  alerts,
  permission,
  prefs,
  onClose,
  onRequestPermission,
  onUpdatePrefs,
  onSendTestNotification,
  onQuickRestock,
  onOpenInventory,
}: StockAlertsModalProps) {
  const [testing, setTesting] = useState(false);

  if (!isOpen) return null;

  const outCount = alerts.filter((a) => a.severity === 'out').length;
  const lowCount = alerts.length - outCount;

  const handleTest = async () => {
    setTesting(true);
    try {
      await onSendTestNotification();
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile and PC Stock Alert Notifications"
      data-testid="stock-alerts-modal"
    >
      <div className="bg-white border border-[#EAECEF] rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl billora-modal-pop">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#F0F1F4] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                alerts.length > 0
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              <BellRing className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#111827]">
                Stock Alert Notifications (Mobile &amp; PC)
              </h2>
              <p className="text-xs text-[#6B7280]">
                {alerts.length > 0
                  ? `${outCount} out of stock · ${lowCount} running low`
                  : 'All catalog items are stocked above alert thresholds'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Stock Alerts dialog"
            className="p-2 text-[#6B7280] hover:text-[#111827] hover:bg-[#F5F5F7] rounded-xl"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Mobile & PC Push Notification Controls */}
          <div className="p-4 rounded-2xl border border-[#EAECEF] bg-[#F8F9FB] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
                  <Smartphone className="w-4 h-4 text-[#5643E8]" />
                  <Laptop className="w-4 h-4 text-[#5643E8]" />
                  <span>Instant Device Push Alerts</span>
                </div>
                <p className="text-xs text-[#6B7280]">
                  {permission === 'granted'
                    ? 'Enabled on this device. You will get an OS popup on Mobile & PC whenever stock runs low.'
                    : permission === 'denied'
                      ? 'Browser notifications are blocked. Allow notifications in browser site settings, or rely on in-app alerts.'
                      : permission === 'unsupported'
                        ? 'This browser uses in-app & sound stock alerts. Install Billora PWA on Android/Desktop for OS push popups.'
                        : 'Allow notifications to get instant Mobile & PC popups when items run low during billing.'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {permission !== 'granted' && permission !== 'unsupported' && (
                  <button
                    type="button"
                    data-testid="enable-device-stock-alerts-btn"
                    onClick={() => void onRequestPermission()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#5643E8] hover:bg-[#4C3CCE] text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    Enable Alerts
                  </button>
                )}
                <button
                  type="button"
                  data-testid="test-stock-alert-btn"
                  disabled={testing}
                  onClick={() => void handleTest()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  {testing ? 'Sending...' : 'Test Alert'}
                </button>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#EAECEF] flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer text-[#374151] font-medium">
                <input
                  type="checkbox"
                  checked={prefs.osAlertsEnabled}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, osAlertsEnabled: e.target.checked })
                  }
                  className="rounded border-slate-300 text-[#5643E8]"
                />
                {prefs.osAlertsEnabled ? (
                  <Bell className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <BellOff className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>Auto-notify on Mobile &amp; PC</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer text-[#374151] font-medium">
                <input
                  type="checkbox"
                  checked={prefs.soundEnabled}
                  onChange={(e) =>
                    onUpdatePrefs({ ...prefs, soundEnabled: e.target.checked })
                  }
                  className="rounded border-slate-300 text-[#5643E8]"
                />
                {prefs.soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-[#5643E8]" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>Alert chime sound</span>
              </label>
            </div>
          </div>

          {/* Live Low Stock Items Queue */}
          <div className="border border-[#EAECEF] rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#F0F1F4] flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#111827]">
                Low &amp; Out-of-Stock Items ({alerts.length})
              </h3>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenInventory();
                }}
                className="text-xs font-semibold text-[#5643E8] hover:underline"
              >
                Open Full Stock
              </button>
            </div>

            {alerts.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-2">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
                <p className="text-sm font-semibold text-[#111827]">All Stock Levels Healthy</p>
                <p className="text-xs text-[#6B7280] max-w-sm mx-auto">
                  When any product drops to or below its Low Stock Alert limit during billing or sync, Billora will immediately alert you on mobile and PC.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#F0F1F4] max-h-72 overflow-y-auto">
                {alerts.map(({ item, severity }) => (
                  <div
                    key={item.id}
                    data-testid={`low-stock-alert-row-${item.id}`}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          severity === 'out' ? 'text-red-600' : 'text-amber-600'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#111827] truncate">
                          {item.name}
                        </p>
                        <p className="text-[11px] font-mono text-[#6B7280] tabular-nums">
                          {severity === 'out' ? (
                            <span className="text-red-600 font-semibold">Out of stock (0 {item.unit})</span>
                          ) : (
                            <span className="text-amber-700 font-semibold">
                              Only {item.stockQty} {item.unit} left
                            </span>
                          )}{' '}
                          · Alert at ≤ {item.lowStockAlert}
                        </p>
                      </div>
                    </div>

                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        data-testid={`quick-restock-10-${item.id}`}
                        onClick={() => onQuickRestock(item.id, 10)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#111827] hover:bg-[#374151] text-white text-[11px] font-semibold rounded-xl transition-colors"
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                        +10 {item.unit}
                      </button>
                      <button
                        type="button"
                        onClick={() => onQuickRestock(item.id, 25)}
                        className="px-2.5 py-1.5 bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-[11px] font-semibold rounded-xl transition-colors"
                      >
                        +25
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

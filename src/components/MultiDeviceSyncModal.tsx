import React, { useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  Laptop,
  RefreshCw,
  Smartphone,
  Tablet,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CloudSyncState, SyncedDevice } from '../types/borebill';
import type { LocalDeviceIdentity } from '../utils/syncUtils';
import { UpiQrSvg } from './BarcodeSvg';

interface MultiDeviceSyncModalProps {
  isOpen: boolean;
  authUser: User | null;
  syncState: CloudSyncState;
  lastSyncedLabel: string | null;
  currentDevice: LocalDeviceIdentity;
  syncedDevices: SyncedDevice[];
  counts: {
    items: number;
    parties: number;
    invoices: number;
  };
  onClose: () => void;
  onSignInGoogle: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onRenameCurrentDevice: (nextName: string) => Promise<void>;
  onRemoveDevice: (deviceId: string) => Promise<void>;
}

function DeviceIcon({ type, className = 'w-4 h-4' }: { type: SyncedDevice['deviceType']; className?: string }) {
  if (type === 'mobile') return <Smartphone className={className} />;
  if (type === 'tablet') return <Tablet className={className} />;
  return <Laptop className={className} />;
}

export function MultiDeviceSyncModal({
  isOpen,
  authUser,
  syncState,
  lastSyncedLabel,
  currentDevice,
  syncedDevices,
  counts,
  onClose,
  onSignInGoogle,
  onSyncNow,
  onRenameCurrentDevice,
  onRemoveDevice,
}: MultiDeviceSyncModalProps) {
  const [deviceNameDraft, setDeviceNameDraft] = useState(currentDevice.deviceName);
  const [syncingNow, setSyncingNow] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!isOpen) return null;

  const pairUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const effectiveDevices: SyncedDevice[] =
    authUser && syncedDevices.length > 0
      ? syncedDevices
      : [
          {
            id: currentDevice.deviceId,
            ownerId: authUser?.uid || 'local',
            deviceName: currentDevice.deviceName,
            deviceType: currentDevice.deviceType,
            platform: currentDevice.platform,
            browser: currentDevice.browser,
            lastSyncedAt: new Date().toISOString(),
          },
        ];

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = deviceNameDraft.trim();
    if (!trimmed) return;
    setSavingName(true);
    try {
      await onRenameCurrentDevice(trimmed);
    } finally {
      setSavingName(false);
    }
  };

  const handleManualSync = async () => {
    setSyncingNow(true);
    try {
      await onSyncNow();
    } finally {
      setSyncingNow(false);
    }
  };

  const handleCopyPairUrl = async () => {
    if (!pairUrl) return;
    try {
      await navigator.clipboard.writeText(pairUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Multi-Device Cloud Sync"
      data-testid="multi-device-sync-modal"
    >
      <div className="bg-white border border-[#EAECEF] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl billora-modal-pop">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#F0F1F4] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                authUser
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-[#F3F1FF] text-[#5643E8] border border-[#E5E0FF]'
              }`}
            >
              {syncState === 'offline' ? (
                <CloudOff className="w-4 h-4" />
              ) : (
                <Cloud className="w-4 h-4" />
              )}
            </span>
            <div>
              <h2 className="text-base font-bold text-[#111827]">Multi-Device Cloud Sync</h2>
              <p className="text-xs text-[#6B7280]">
                {authUser
                  ? `Live Firestore sync active for ${authUser.email || authUser.displayName}`
                  : 'Sign in with Google to sync stock, QR codes, Khata & bills across Mobile, Tablet & PC'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Multi-Device Sync dialog"
            className="p-2 text-[#6B7280] hover:text-[#111827] hover:bg-[#F5F5F7] rounded-xl"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Cloud Sync Status & Primary CTA */}
          <div className="p-4 rounded-2xl border border-[#EAECEF] bg-[#F8F9FB] flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
                <span>
                  {authUser
                    ? syncState === 'offline'
                      ? 'Offline Mode (Auto-sync queued)'
                      : 'Real-Time Cloud Sync Connected'
                    : 'Local + Same-Browser Tab Sync Only'}
                </span>
              </div>
              <p className="text-xs text-[#6B7280]">
                {authUser ? (
                  <>
                    Synced data: <strong className="text-[#111827] tabular-nums">{counts.items}</strong> items ·{' '}
                    <strong className="text-[#111827] tabular-nums">{counts.parties}</strong> parties ·{' '}
                    <strong className="text-[#111827] tabular-nums">{counts.invoices}</strong> bills
                    {lastSyncedLabel ? ` · Last synced ${lastSyncedLabel}` : ''}
                  </>
                ) : (
                  'Changes already sync across tabs on this device. Sign in with the same Google account on your phone and counter PC for instant cloud sync.'
                )}
              </p>
            </div>

            {authUser ? (
              <button
                type="button"
                data-testid="sync-now-cloud-btn"
                disabled={syncingNow}
                onClick={() => void handleManualSync()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-semibold rounded-xl disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
                {syncingNow ? 'Syncing...' : 'Sync Now & Push Local'}
              </button>
            ) : (
              <button
                type="button"
                data-testid="enable-google-sync-btn"
                onClick={() => void onSignInGoogle()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#5643E8] hover:bg-[#4C3CCE] text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap"
              >
                <Cloud className="w-3.5 h-3.5" />
                Sign In with Google to Sync
              </button>
            )}
          </div>

          {/* Rename This Device */}
          <form onSubmit={(e) => void handleRenameSubmit(e)} className="space-y-2">
            <label
              htmlFor="current-device-name"
              className="block text-xs font-semibold text-[#374151]"
            >
              This Device Label
            </label>
            <div className="flex items-center gap-2">
              <input
                id="current-device-name"
                data-testid="device-name-input"
                type="text"
                maxLength={80}
                value={deviceNameDraft}
                onChange={(e) => setDeviceNameDraft(e.target.value)}
                placeholder="e.g. Main Billing Counter PC or Owner Phone"
                className="flex-1 px-3 py-2 text-sm border border-[#E5E7EB] rounded-xl focus:outline-none focus:border-[#5643E8]"
              />
              <button
                type="submit"
                disabled={savingName || !deviceNameDraft.trim()}
                data-testid="save-device-name-btn"
                className="px-3.5 py-2 bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold rounded-xl disabled:opacity-50 whitespace-nowrap"
              >
                {savingName ? 'Saving...' : 'Save Label'}
              </button>
            </div>
          </form>

          {/* Connected Devices + Pair Another Device Split */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <div className="md:col-span-3 border border-[#EAECEF] rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#F0F1F4] flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#111827]">
                  Connected Devices ({effectiveDevices.length})
                </h3>
                <span className="text-[11px] text-[#6B7280]">Live updates</span>
              </div>
              <div className="divide-y divide-[#F0F1F4] max-h-56 overflow-y-auto">
                {effectiveDevices.map((dev) => {
                  const isThisDevice = dev.id === currentDevice.deviceId;
                  return (
                    <div
                      key={dev.id}
                      data-testid={`synced-device-row-${dev.id}`}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-xl bg-[#F5F5F7] text-[#111827] flex items-center justify-center shrink-0">
                          <DeviceIcon type={dev.deviceType} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#111827] truncate">
                            {dev.deviceName}
                            {isThisDevice ? ' · This device' : ''}
                          </p>
                          <p className="text-[11px] text-[#6B7280] truncate">
                            {dev.platform} · {dev.browser}
                          </p>
                        </div>
                      </div>
                      {!isThisDevice && authUser && (
                        <button
                          type="button"
                          onClick={() => void onRemoveDevice(dev.id)}
                          aria-label={`Remove ${dev.deviceName}`}
                          className="p-1.5 text-[#9CA3AF] hover:text-red-600 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pair Another Phone / PC via QR */}
            <div className="md:col-span-2 border border-[#EAECEF] rounded-2xl p-4 flex flex-col items-center justify-between text-center gap-3 bg-[#FAFAFC]">
              <div>
                <h3 className="text-xs font-bold text-[#111827]">Open on Phone / 2nd PC</h3>
                <p className="text-[11px] text-[#6B7280] mt-0.5">
                  Scan QR &amp; sign in with the same Google account.
                </p>
              </div>
              {pairUrl && (
                <div className="p-2 bg-white border border-[#EAECEF] rounded-xl">
                  <UpiQrSvg uri={pairUrl} size={108} />
                </div>
              )}
              <button
                type="button"
                onClick={() => void handleCopyPairUrl()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] text-xs font-semibold rounded-xl transition-colors"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUrl ? 'Link Copied' : 'Copy App Link'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { BusinessProfile } from '../types/borebill';
import { OFFICIAL_GST_PORTAL_URL, validateIndianGstin } from '../utils/gstVerification';

interface GstVerifyModalProps {
  business: BusinessProfile;
  onVerified: (result: {
    gstin: string;
    stateLabel: string;
    legalName: string;
    source: 'govt_portal_live' | 'govt_portal_confirmed';
  }) => void;
  onClose: () => void;
}

interface ServerVerifyResponse {
  valid: boolean;
  status: 'invalid' | 'verified_live' | 'inactive_on_portal' | 'portal_confirmation_required';
  gstin?: string;
  stateCode?: string;
  stateName?: string;
  stateLabel?: string;
  panNumber?: string;
  entityType?: string;
  legalName?: string;
  tradeName?: string;
  taxpayerStatus?: string;
  portalUrl?: string;
  message?: string;
  error?: string;
}

export function GstVerifyModal({
  business,
  onVerified,
  onClose,
}: GstVerifyModalProps) {
  const [gstinInput, setGstinInput] = useState(business.gstin || '');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [checkResult, setCheckResult] = useState<ServerVerifyResponse | null>(null);
  const [legalNameInput, setLegalNameInput] = useState(
    business.gstLegalName || business.businessName
  );
  const [confirmedOnPortal, setConfirmedOnPortal] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCheckWithGovtPortal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setCheckResult(null);

    const localCheck = validateIndianGstin(gstinInput);
    if (!localCheck.valid) {
      setError(localCheck.error || 'Invalid 15-digit Indian GSTIN.');
      return;
    }

    setChecking(true);
    try {
      const res = await fetch('/api/gst/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gstin: localCheck.normalized }),
      });
      const data = (await res.json()) as ServerVerifyResponse;

      if (!res.ok || !data.valid) {
        setError(data.error || 'GSTIN failed official validation.');
        return;
      }

      setCheckResult(data);
      if (data.tradeName || data.legalName) {
        setLegalNameInput(data.tradeName || data.legalName || business.businessName);
      }

      if (data.status === 'verified_live' && data.gstin && data.stateLabel) {
        onVerified({
          gstin: data.gstin,
          stateLabel: data.stateLabel,
          legalName: data.tradeName || data.legalName || business.businessName,
          source: 'govt_portal_live',
        });
      } else if (data.status === 'inactive_on_portal') {
        setError(
          data.message || 'This GSTIN is inactive/cancelled on the Govt GST Portal and cannot be used to charge GST.'
        );
      }
    } catch {
      // Fallback to client-side Mod-36 checksum + direct official portal confirmation
      setCheckResult({
        valid: true,
        status: 'portal_confirmation_required',
        gstin: localCheck.normalized,
        stateCode: localCheck.stateCode,
        stateName: localCheck.stateName,
        stateLabel: localCheck.stateLabel,
        panNumber: localCheck.panNumber,
        entityType: localCheck.entityType,
        portalUrl: OFFICIAL_GST_PORTAL_URL,
        message:
          'GSTIN Mod-36 checksum and State Code validated. Open services.gst.gov.in below to confirm Active status.',
      });
    } finally {
      setChecking(false);
    }
  };

  const handleConfirmPortalApproval = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkResult?.gstin || !checkResult.stateLabel) return;
    if (!legalNameInput.trim()) {
      setError('Enter the Legal / Trade Name shown on the Govt GST Portal.');
      return;
    }
    if (!confirmedOnPortal) {
      setError('Please verify your GSTIN on services.gst.gov.in and tick the confirmation box.');
      return;
    }
    onVerified({
      gstin: checkResult.gstin,
      stateLabel: checkResult.stateLabel,
      legalName: legalNameInput.trim(),
      source: 'govt_portal_confirmed',
    });
  };

  const handleCopyGstin = async () => {
    const clean = (checkResult?.gstin || gstinInput).trim().toUpperCase();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gst-verify-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-[#0B3A66] text-white">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-sky-300" />
            <div>
              <h2 id="gst-verify-title" className="text-base font-bold">
                Verify Shop GSTIN with Govt GST Portal
              </h2>
              <p className="text-xs text-sky-200">
                Required before charging CGST / SGST / IGST on customer bills
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close GSTIN verification modal"
            className="p-1.5 text-sky-200 hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs font-medium text-red-700 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Step 1: Enter GSTIN & Run Official Mod-36 + Govt Portal Check */}
          <form onSubmit={handleCheckWithGovtPortal} className="space-y-3">
            <div>
              <label htmlFor="gst-verify-input" className="block text-xs font-semibold text-slate-700 mb-1">
                Step 1: Enter Your 15-Digit Shop GSTIN *
              </label>
              <div className="flex gap-2">
                <input
                  id="gst-verify-input"
                  type="text"
                  maxLength={15}
                  required
                  value={gstinInput}
                  onChange={(e) => {
                    setGstinInput(e.target.value.toUpperCase());
                    setCheckResult(null);
                    setError('');
                  }}
                  placeholder="e.g. 27AABCS1429B1Z..."
                  className="flex-1 px-3 py-2 text-sm font-mono uppercase tracking-wider border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                />
                <button
                  type="submit"
                  disabled={checking}
                  className="px-4 py-2 bg-[#1C92F1] text-white text-xs font-semibold rounded-lg hover:bg-[#127CD4] disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  {checking ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Checking...
                    </>
                  ) : (
                    'Check Govt Portal'
                  )}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Billora verifies State Code, PAN entity, official GSTN Mod-36 checksum, and Govt GST Portal taxpayer status.
              </p>
            </div>
          </form>

          {/* Step 2: Govt Portal Result & Official Confirmation */}
          {checkResult && checkResult.status === 'portal_confirmation_required' && (
            <form
              onSubmit={handleConfirmPortalApproval}
              className="p-4 bg-[#EFF7FF] border border-[#BCE0FD] rounded-xl space-y-3.5 text-xs"
            >
              <div className="flex items-start gap-2 text-[#0B3A66]">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Official GSTN Mod-36 Checksum &amp; State Verified</p>
                  <p className="text-slate-600 mt-0.5">{checkResult.message}</p>
                </div>
              </div>

              {/* Parsed Official GSTIN Metadata */}
              <div className="grid grid-cols-2 gap-2 bg-white border border-[#BCE0FD] rounded-lg p-3 font-mono text-[11px]">
                <div>
                  <span className="text-slate-500 block font-sans">GSTIN</span>
                  <strong className="text-slate-900">{checkResult.gstin}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">State / Jurisdiction</span>
                  <strong className="text-slate-900">{checkResult.stateLabel}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">PAN Number</span>
                  <strong className="text-slate-900">{checkResult.panNumber}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">Entity Type</span>
                  <strong className="text-slate-900 font-sans">{checkResult.entityType}</strong>
                </div>
              </div>

              {/* Direct Official Govt Portal Verification Link */}
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={checkResult.portalUrl || OFFICIAL_GST_PORTAL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#0B3A66] text-white font-semibold rounded-lg hover:bg-[#1C92F1] transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Official Govt GST Portal (services.gst.gov.in)
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyGstin()}
                  className="inline-flex items-center gap-1 px-2.5 py-2 bg-white border border-slate-300 text-slate-700 font-semibold rounded-lg hover:bg-slate-50"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy GSTIN'}
                </button>
              </div>

              <div>
                <label
                  htmlFor="gst-legal-name"
                  className="block font-semibold text-slate-800 mb-1"
                >
                  Step 2: Legal / Trade Name Confirmed on Govt GST Portal *
                </label>
                <div className="relative">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="gst-legal-name"
                    type="text"
                    required
                    value={legalNameInput}
                    onChange={(e) => setLegalNameInput(e.target.value)}
                    placeholder="Exact trade name shown on services.gst.gov.in"
                    className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 bg-white rounded-lg focus:outline-none focus:border-[#1C92F1]"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={confirmedOnPortal}
                  onChange={(e) => setConfirmedOnPortal(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#1C92F1]"
                />
                <span>
                  I confirm that GSTIN <strong className="font-mono">{checkResult.gstin}</strong> is shown as <strong>Active</strong> on the official Government GST Portal (<span className="font-mono">services.gst.gov.in</span>) and I am authorized to charge GST on bills.
                </span>
              </label>

              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-emerald-600 text-white text-xs font-bold rounded-lg hover:bg-emerald-700 transition-colors"
              >
                Approve &amp; Enable GST Charges on Bills
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

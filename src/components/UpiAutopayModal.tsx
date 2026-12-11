import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Lock, ShieldCheck, X } from 'lucide-react';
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
  buildUpiAutopayUri,
  calculatePlanPrice,
  computeNextDebitDate,
  formatINR,
  generateMandateId,
  validateUpiId,
  validateUtrNumber,
} from '../utils/billing';
import { UpiQrSvg } from './BarcodeSvg';

interface UpiAutopayModalProps {
  planId: PaidPlanId;
  initialCycle: BillingCycle;
  reason?: string;
  business: BusinessProfile;
  onClose: () => void;
  onNavigateLegal: (route: AppRoute) => void;
  onSubmitPayment: (payment: AutopayPayment) => void;
}

export function UpiAutopayModal({
  planId,
  initialCycle,
  reason,
  business,
  onClose,
  onNavigateLegal,
  onSubmitPayment,
}: UpiAutopayModalProps) {
  const [selectedPlan, setSelectedPlan] = useState<PaidPlanId>(planId);
  const [cycle, setCycle] = useState<BillingCycle>(initialCycle);
  const [mandateId] = useState<string>(() => generateMandateId(planId));
  const [shopNameInput, setShopNameInput] = useState(business.businessName || '');
  const [customerEmailInput, setCustomerEmailInput] = useState(business.email || '');
  const [payerUpiId, setPayerUpiId] = useState('');
  const [utrNumber, setUtrNumber] = useState('');
  const [acceptedMandate, setAcceptedMandate] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const pricing = useMemo(
    () => calculatePlanPrice(selectedPlan, cycle),
    [selectedPlan, cycle]
  );

  const upiData = useMemo(
    () => buildUpiAutopayUri({ planId: selectedPlan, billingCycle: cycle, mandateId }),
    [selectedPlan, cycle, mandateId]
  );

  const nextDebitDate = useMemo(() => computeNextDebitDate(cycle), [cycle]);

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(MERCHANT_UPI_ID);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!shopNameInput.trim()) {
      setError('Enter your Shop / Business Name so Admin can verify and unlock your account.');
      return;
    }
    if (!validateUpiId(payerUpiId)) {
      setError('Enter a valid payer UPI ID (example: yourname@okhdfcbank or shop@ybl).');
      return;
    }
    if (!validateUtrNumber(utrNumber)) {
      setError('Enter the 12-digit alphanumeric UPI UTR / Reference number from your payment app.');
      return;
    }
    if (!acceptedMandate) {
      setError('Please accept the UPI Autopay recurring mandate, Terms, and Refund Policy.');
      return;
    }

    const payment: AutopayPayment = {
      id: `pay-${Date.now()}`,
      ownerId: business.ownerId,
      businessName: shopNameInput.trim(),
      customerEmail: customerEmailInput.trim() || 'merchant@billora.in',
      planId: selectedPlan,
      billingCycle: cycle,
      amount: pricing.payableAmount,
      merchantUpiId: MERCHANT_UPI_ID,
      payerUpiId: payerUpiId.trim(),
      utrNumber: utrNumber.trim().toUpperCase(),
      mandateId,
      status: 'pending',
      nextDebitDate,
      createdAt: new Date().toISOString().slice(0, 10),
    };

    onSubmitPayment(payment);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upi-autopay-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-[#0B3A66] text-white flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-sky-200 font-medium">
              <Lock className="w-3.5 h-3.5" />
              <span>Billora UPI Autopay Checkout · NPCI Recurring Mandate</span>
            </div>
            <h2 id="upi-autopay-title" className="text-lg font-bold mt-0.5">
              Subscribe to Billora {BOREBILL_PLANS[selectedPlan].name} Plan
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close UPI Autopay checkout"
            onClick={onClose}
            className="p-1.5 text-sky-200 hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {reason && (
            <div className="px-4 py-3 bg-[#EFF7FF] border border-[#BCE0FD] rounded-lg text-xs text-[#0B3A66] font-medium">
              {reason}
            </div>
          )}

          {/* Plan & Cycle Quick Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['starter', 'growth', 'enterprise'] as const).map((pid) => (
                <button
                  key={pid}
                  type="button"
                  onClick={() => setSelectedPlan(pid)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    selectedPlan === pid
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {BOREBILL_PLANS[pid].name} (₹{BOREBILL_PLANS[pid].monthlyPrice}/m)
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setCycle('monthly')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  cycle === 'monthly' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setCycle('yearly')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  cycle === 'yearly' ? 'bg-[#1C92F1] text-white shadow-xs' : 'text-slate-600'
                }`}
              >
                Yearly (20% Off)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            {/* Left Column: QR Code & UPI ID 9265964077@junio */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col items-center text-center">
              <p className="text-xs font-semibold text-slate-600 mb-3">
                Step 1: Scan with Junio, GPay, PhonePe, Paytm or BHIM
              </p>

              <UpiQrSvg uri={upiData.upiUri} size={184} />

              <div className="mt-4 w-full bg-white border border-slate-200 rounded-lg p-3">
                <p className="text-[11px] text-slate-500">Merchant UPI Autopay ID</p>
                <div className="mt-1 flex items-center justify-center gap-2">
                  <span
                    className="font-mono text-sm font-bold text-[#0B3A66]"
                    data-testid="merchant-upi-id"
                  >
                    {MERCHANT_UPI_ID}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-200 rounded text-slate-700 hover:border-[#1C92F1] hover:text-[#1C92F1]"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div className="mt-3 w-full text-xs space-y-1 text-left bg-white border border-slate-200 rounded-lg p-3">
                <div className="flex justify-between">
                  <span className="text-slate-500">Payable Now</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatINR(pricing.payableAmount, false)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Autopay Mandate</span>
                  <span className="font-mono text-slate-700 capitalize">{cycle}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Mandate Ref</span>
                  <span className="font-mono text-slate-700">{mandateId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Next Auto-Debit</span>
                  <span className="font-mono text-slate-700">{nextDebitDate}</span>
                </div>
              </div>

              <a
                href={upiData.upiUri}
                className="mt-3 w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-[#1C92F1] border border-[#BCE0FD] bg-[#EFF7FF] rounded-lg hover:bg-[#DCEEFF] transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Directly in UPI App
              </a>
            </div>

            {/* Right Column: Confirm Autopay UTR & Activate */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Step 2: Submit Payment UTR for Admin Confirmation
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  After approving the ₹{pricing.payableAmount} payment/mandate to{' '}
                  <span className="font-mono font-medium text-slate-800">{MERCHANT_UPI_ID}</span>,
                  submit your UTR below. Once Billora Admin confirms your payment, your Account &amp; Raw Bill Setup will unlock immediately.
                </p>
              </div>

              {error && (
                <div className="p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="checkout-shop-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Shop / Business Name *
                  </label>
                  <input
                    id="checkout-shop-name"
                    type="text"
                    required
                    value={shopNameInput}
                    onChange={(e) => setShopNameInput(e.target.value)}
                    placeholder="e.g. Shree Laxmi Store"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                  />
                </div>
                <div>
                  <label htmlFor="checkout-shop-email" className="block text-xs font-medium text-slate-700 mb-1">
                    Contact Email (Optional)
                  </label>
                  <input
                    id="checkout-shop-email"
                    type="email"
                    value={customerEmailInput}
                    onChange={(e) => setCustomerEmailInput(e.target.value)}
                    placeholder="owner@yourshop.in"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="payer-upi" className="block text-xs font-medium text-slate-700 mb-1">
                  Your Payer UPI ID *
                </label>
                <input
                  id="payer-upi"
                  type="text"
                  required
                  value={payerUpiId}
                  onChange={(e) => setPayerUpiId(e.target.value)}
                  placeholder="e.g. shreeganesh@okhdfcbank"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                />
              </div>

              <div>
                <label htmlFor="utr-number" className="block text-xs font-medium text-slate-700 mb-1">
                  12-Digit UPI UTR / Reference Number *
                </label>
                <input
                  id="utr-number"
                  type="text"
                  required
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  placeholder="e.g. 434918273645"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Found in your UPI app transaction receipt (10–24 alphanumeric characters).
                </p>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedMandate}
                  onChange={(e) => setAcceptedMandate(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#1C92F1] focus:ring-[#1C92F1]"
                />
                <span>
                  I authorize Billora recurring UPI Autopay ({formatINR(pricing.payableAmount, false)}{' '}
                  {cycle}) to <span className="font-mono">{MERCHANT_UPI_ID}</span> and agree to the{' '}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateLegal('terms');
                    }}
                    className="text-[#1C92F1] underline"
                  >
                    Terms
                  </button>{' '}
                  &amp;{' '}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateLegal('refund-policy');
                    }}
                    className="text-[#1C92F1] underline"
                  >
                    Refund Policy
                  </button>
                  .
                </span>
              </label>

              <button
                type="submit"
                className="w-full py-3 px-4 bg-[#1C92F1] text-white text-sm font-semibold rounded-lg hover:bg-[#127CD4] transition-colors flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                Submit {BOREBILL_PLANS[selectedPlan].name} Payment for Admin Confirmation
              </button>

              <p className="text-[11px] text-slate-500 text-center">
                Your UTR is queued for Billora Admin confirmation. Account &amp; Raw Bill Setup opens immediately upon approval.
              </p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

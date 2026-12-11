import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  FileImage,
  FileText,
  ImagePlus,
  Layers,
  Mail,
  MapPin,
  Phone,
  QrCode,
  Receipt,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BillDesignSettings,
  BillQrMode,
  BillTemplateStyle,
  BusinessProfile,
  Invoice,
} from '../types/borebill';
import {
  BOREBILL_PLANS,
  buildDynamicBillUpiUri,
  formatINR,
  validateUpiId,
} from '../utils/billing';
import { BilloraLogo } from './BilloraLogo';
import { UpiQrSvg } from './BarcodeSvg';
import { PrintableBillSheet } from './PrintableBillSheet';

const INDIAN_STATES = [
  'Andhra Pradesh (37)',
  'Assam (18)',
  'Bihar (10)',
  'Chhattisgarh (22)',
  'Delhi (07)',
  'Goa (30)',
  'Gujarat (24)',
  'Haryana (06)',
  'Himachal Pradesh (02)',
  'Jammu & Kashmir (01)',
  'Jharkhand (20)',
  'Karnataka (29)',
  'Kerala (32)',
  'Madhya Pradesh (23)',
  'Maharashtra (27)',
  'Odisha (21)',
  'Punjab (03)',
  'Rajasthan (08)',
  'Tamil Nadu (33)',
  'Telangana (36)',
  'Uttar Pradesh (09)',
  'Uttarakhand (05)',
  'West Bengal (19)',
];

const ACCENT_PRESETS = [
  { label: 'Navy', hex: '#0B3A66' },
  { label: 'Azure', hex: '#1C92F1' },
  { label: 'Slate', hex: '#1E293B' },
  { label: 'Emerald', hex: '#15803D' },
  { label: 'Crimson', hex: '#B91C1C' },
];

interface AccountSetupWizardProps {
  business: BusinessProfile;
  billDesign: BillDesignSettings;
  onCompleteSetup: (
    updatedBusiness: BusinessProfile,
    updatedBillDesign: BillDesignSettings
  ) => void;
}

export function AccountSetupWizard({
  business,
  billDesign,
  onCompleteSetup,
}: AccountSetupWizardProps) {
  const [businessName, setBusinessName] = useState(business.businessName || '');
  const [address, setAddress] = useState(business.address || '');
  const [phone, setPhone] = useState(business.phone || '');
  const [email, setEmail] = useState(business.email || '');
  const [stateCode, setStateCode] = useState(business.stateCode || 'Maharashtra (27)');
  const [gstin, setGstin] = useState(business.gstin || '');

  // Bill template: Canva-Style Basic Bill (default), Raw Bill Without Logo, or Customer's Own Made Bill (Canva / Upload)
  const [templateStyle, setTemplateStyle] = useState<BillTemplateStyle>(
    billDesign.templateStyle || 'canva-basic'
  );
  const [accentColor, setAccentColor] = useState<string>(billDesign.accentColor || '#0B3A66');
  const [customBillTemplateDataUrl, setCustomBillTemplateDataUrl] = useState<string | undefined>(
    billDesign.customBillTemplateDataUrl
  );
  const [customBillLayoutMode, setCustomBillLayoutMode] = useState<
    'header-banner' | 'full-background'
  >(billDesign.customBillLayoutMode || 'header-banner');

  // Raw Bill without logo by default; shopkeeper can opt-in and upload their logo
  const [billLogoMode, setBillLogoMode] = useState<'raw-no-logo' | 'with-logo'>(
    billDesign.showLogo && billDesign.customLogoDataUrl ? 'with-logo' : 'raw-no-logo'
  );
  const [customLogoDataUrl, setCustomLogoDataUrl] = useState<string | undefined>(
    billDesign.customLogoDataUrl
  );

  // Payment QR settings
  const [shopUpiId, setShopUpiId] = useState(billDesign.shopUpiId || '');
  const [customQrImageDataUrl, setCustomQrImageDataUrl] = useState<string | undefined>(
    billDesign.customQrImageDataUrl
  );
  const [qrMode, setQrMode] = useState<BillQrMode>(billDesign.qrMode || 'dynamic');
  const [showShopUpiQr, setShowShopUpiQr] = useState<boolean>(
    Boolean(billDesign.showShopUpiQr || billDesign.shopUpiId || billDesign.customQrImageDataUrl)
  );
  const [signatoryName, setSignatoryName] = useState(billDesign.signatoryName || '');
  const [termsText, setTermsText] = useState(
    billDesign.termsText || 'Thank you for shopping with us.'
  );

  const [previewFormat, setPreviewFormat] = useState<'a4' | 'thermal'>('a4');
  const [formError, setFormError] = useState('');

  const activePlanName =
    business.activePlan !== 'trial' ? BOREBILL_PLANS[business.activePlan].name : 'Starter';

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'logo' | 'qr' | 'canva-bill'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const maxBytes = target === 'canva-bill' ? 3_500_000 : 1_500_000;
    if (file.size > maxBytes) {
      setFormError(
        target === 'canva-bill'
          ? 'Please choose a Canva / custom bill image smaller than 3.5 MB (PNG, JPG, or WebP).'
          : 'Please choose an image smaller than 1.5 MB (PNG, JPG, or SVG).'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormError('');
        if (target === 'logo') {
          setCustomLogoDataUrl(reader.result);
          setBillLogoMode('with-logo');
        } else if (target === 'canva-bill') {
          setCustomBillTemplateDataUrl(reader.result);
          setTemplateStyle('custom-canva-upload');
        } else {
          setCustomQrImageDataUrl(reader.result);
          setShowShopUpiQr(true);
          if (!shopUpiId.trim()) {
            setQrMode('uploaded');
          } else {
            setQrMode('both');
          }
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const liveDynamicQr = useMemo(() => {
    if (!shopUpiId.trim() || !validateUpiId(shopUpiId)) return null;
    return buildDynamicBillUpiUri({
      shopUpiId: shopUpiId.trim(),
      shopName: businessName.trim() || 'Your Shop Name',
      invoiceNumber: 'INV-0001',
      amount: 685,
    });
  }, [shopUpiId, businessName]);

  const effectiveShowLogo = billLogoMode === 'with-logo' && Boolean(customLogoDataUrl);
  const effectiveShowDynamicQr =
    showShopUpiQr && Boolean(liveDynamicQr) && (qrMode === 'dynamic' || qrMode === 'both');
  const effectiveShowUploadedQr =
    showShopUpiQr && Boolean(customQrImageDataUrl) && (qrMode === 'uploaded' || qrMode === 'both');

  const previewBusiness: BusinessProfile = useMemo(
    () => ({
      ...business,
      businessName,
      address,
      phone,
      email,
      stateCode,
      gstin,
    }),
    [business, businessName, address, phone, email, stateCode, gstin]
  );

  const previewBillDesign: BillDesignSettings = useMemo(
    () => ({
      ...billDesign,
      templateStyle,
      accentColor,
      showLogo: effectiveShowLogo,
      customLogoDataUrl: effectiveShowLogo ? customLogoDataUrl : undefined,
      customBillTemplateDataUrl,
      customBillLayoutMode,
      customQrImageDataUrl,
      shopUpiId: shopUpiId.trim(),
      qrMode,
      showShopUpiQr,
      signatoryName,
      termsText: termsText.trim() || 'Thank you for shopping with us.',
      showGstSummary: Boolean(gstin.trim()),
    }),
    [
      billDesign,
      templateStyle,
      accentColor,
      effectiveShowLogo,
      customLogoDataUrl,
      customBillTemplateDataUrl,
      customBillLayoutMode,
      customQrImageDataUrl,
      shopUpiId,
      qrMode,
      showShopUpiQr,
      signatoryName,
      termsText,
      gstin,
    ]
  );

  const previewSampleInvoice: Invoice = useMemo(
    () => ({
      id: 'preview-setup-inv',
      ownerId: business.ownerId,
      invoiceNumber: 'INV-0001',
      invoiceType: 'tax_invoice',
      partyId: 'party-walkin',
      partyName: 'Walk-in Customer',
      partyGstin: '',
      placeOfSupply: stateCode,
      isInterState: false,
      date: new Date().toISOString().slice(0, 10),
      status: 'paid',
      paymentMode: 'upi',
      items: [
        {
          itemId: 'sample-1',
          name: 'Sample Store Item 1',
          barcode: '8901058001129',
          hsnCode: '1006',
          qty: 1,
          unit: 'PCS',
          rate: 540,
          discountPct: 0,
          gstRate: 0,
          taxableValue: 540,
          taxAmount: 0,
          lineTotal: 540,
        },
        {
          itemId: 'sample-2',
          name: 'Sample Store Item 2',
          barcode: '8901491101831',
          hsnCode: '2106',
          qty: 1,
          unit: 'PCS',
          rate: 145,
          discountPct: 0,
          gstRate: 0,
          taxableValue: 145,
          taxAmount: 0,
          lineTotal: 145,
        },
      ],
      subtotal: 685,
      totalTax: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      discount: 0,
      roundOff: 0,
      grandTotal: 685,
      paidAmount: 685,
      balanceDue: 0,
    }),
    [business.ownerId, stateCode]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!businessName.trim()) {
      setFormError('Please enter your Shop / Business Name to print on your bills.');
      return;
    }
    if (!address.trim()) {
      setFormError('Please enter your Shop Address so it appears on your bill.');
      return;
    }
    if (!phone.trim() || phone.replace(/\D/g, '').length < 8) {
      setFormError('Please enter a valid Contact Phone Number for customer bills.');
      return;
    }
    if (shopUpiId.trim() && !validateUpiId(shopUpiId)) {
      setFormError(
        'Enter a valid Shop UPI ID (example: myshop@okhdfcbank or store@ybl) or leave it blank.'
      );
      return;
    }

    const updatedBusiness: BusinessProfile = {
      ...business,
      businessName: businessName.trim(),
      address: address.trim(),
      phone: phone.trim(),
      email: email.trim(),
      stateCode,
      gstin: gstin.trim().toUpperCase(),
      accountSetupCompleted: true,
    };

    const hasAnyQr = Boolean(
      (shopUpiId.trim() && validateUpiId(shopUpiId)) || customQrImageDataUrl
    );
    const resolvedQrMode: BillQrMode =
      qrMode === 'uploaded' && !customQrImageDataUrl
        ? 'dynamic'
        : qrMode === 'dynamic' && !shopUpiId.trim() && customQrImageDataUrl
          ? 'uploaded'
          : qrMode;

    const finalTemplateStyle: BillTemplateStyle =
      templateStyle === 'custom-canva-upload' && !customBillTemplateDataUrl
        ? 'canva-basic'
        : templateStyle;

    const updatedBillDesign: BillDesignSettings = {
      ...billDesign,
      templateStyle: finalTemplateStyle,
      accentColor,
      showLogo: effectiveShowLogo,
      customLogoDataUrl: effectiveShowLogo ? customLogoDataUrl : undefined,
      customBillTemplateDataUrl,
      customBillLayoutMode,
      customQrImageDataUrl,
      shopUpiId: shopUpiId.trim(),
      qrMode: resolvedQrMode,
      showShopUpiQr: showShopUpiQr && hasAnyQr,
      signatoryName: signatoryName.trim(),
      termsText: termsText.trim() || 'Thank you for shopping with us.',
    };

    onCompleteSetup(updatedBusiness, updatedBillDesign);
  };

  return (
    <div
      className="min-h-screen bg-[#F4F5FA] flex flex-col"
      data-testid="account-setup-wizard"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#14152E] text-white border-b border-white/10 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <BilloraLogo size={32} />
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
              Billora Account &amp; Bill Design Setup
            </h1>
            <p className="text-[11px] text-indigo-200 truncate">
              Payment Confirmed · Billora {activePlanName} ({business.billingCycle})
            </p>
          </div>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-semibold shrink-0">
          <CheckCircle2 className="w-4 h-4" />
          <span className="hidden sm:inline">Admin Payment Confirmed</span>
          <span className="sm:hidden">Confirmed</span>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 billora-view-enter">
        {/* Progress Intro Strip */}
        <div className="mb-6 bg-white border border-[#E6E8F0] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 billora-3d-card">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#5643E8]">
              One-Time Account Onboarding
            </p>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#17182B] mt-0.5">
              Set Up Your Shop Profile, Canva / Raw Bill Design, Optional Logo &amp; Payment QR
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Use our Canva-style basic bill, a clean raw bill without logo, or upload your own Canva-designed bill template. Everything updates live on the right.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="px-2.5 py-1 rounded-lg bg-[#F3F1FF] text-[#4C3CCE] border border-[#DCD6FE]">
              1. Shop &amp; Contact
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#F3F1FF] text-[#4C3CCE] border border-[#DCD6FE]">
              2. Canva / Raw Bill &amp; Logo
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#F3F1FF] text-[#4C3CCE] border border-[#DCD6FE]">
              3. Payment QR
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN (7 cols): Setup Form */}
          <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-5">
            {formError && (
              <div
                role="alert"
                className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700"
              >
                {formError}
              </div>
            )}

            {/* Step 1: Shop Address & Contact Details */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 billora-3d-card">
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                <div className="w-8 h-8 rounded-lg bg-[#EFF7FF] text-[#1C92F1] flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    1. Shop Identity, Address &amp; Contact Details
                  </h3>
                  <p className="text-xs text-slate-500">
                    Printed cleanly at the top of every customer bill and thermal receipt
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="setup-shop-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Shop / Business Name *
                  </label>
                  <input
                    id="setup-shop-name"
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Shree Laxmi Kirana & General Store"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1] focus:ring-2 focus:ring-[#1C92F1]/15"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="setup-shop-address"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Full Shop Address (Printed on Bill) *
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <textarea
                      id="setup-shop-address"
                      rows={2}
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Shop No., Street / Market, City, State, Pincode"
                      className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1] focus:ring-2 focus:ring-[#1C92F1]/15"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="setup-shop-phone"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Contact Phone / WhatsApp Number *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="setup-shop-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g. +91 98765 43210"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="setup-shop-email"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Contact Email (Optional)
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="setup-shop-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g. billing@yourshop.in"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="setup-shop-state"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    State / Place of Supply
                  </label>
                  <select
                    id="setup-shop-state"
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#1C92F1]"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="setup-shop-gstin"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    GSTIN (Optional — Verify Later on Govt Portal)
                  </label>
                  <input
                    id="setup-shop-gstin"
                    type="text"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                    placeholder="Leave blank for non-GST / raw bills"
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                  />
                </div>
              </div>
            </section>

            {/* Step 2: Bill Design Style (Canva-Style Basic, Raw Bill Without Logo, or Customer's Own Made Canva Bill) + Optional Logo */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 billora-3d-card">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#EFF7FF] text-[#1C92F1] flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      2. Choose Bill Design (Canva Basic, Raw Bill, or Your Own Made Bill)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Start with our clean Canva-style basic bill, a raw bill without logo, or place your own Canva invoice design
                    </p>
                  </div>
                </div>
                <a
                  href="https://www.canva.com/invoices/templates/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#0B3A66] bg-[#EFF7FF] border border-[#BCE0FD] rounded-lg hover:bg-[#DCEEFF] whitespace-nowrap"
                >
                  Open Canva Templates
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {/* 3-Card Bill Design Picker */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  data-testid="setup-tpl-canva-basic"
                  aria-pressed={templateStyle === 'canva-basic'}
                  onClick={() => setTemplateStyle('canva-basic')}
                  className={`p-3.5 rounded-xl border-2 text-left transition-all ${
                    templateStyle === 'canva-basic'
                      ? 'border-[#1C92F1] bg-[#EFF7FF]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-[#0B3A66]">
                      Canva-Style Basic Bill
                    </span>
                    {templateStyle === 'canva-basic' && (
                      <CheckCircle2 className="w-4 h-4 text-[#1C92F1] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                    Modern Canva editorial invoice with accent ribbon, clean cards &amp; bold total bar.
                  </p>
                </button>

                <button
                  type="button"
                  data-testid="setup-tpl-raw-clean"
                  aria-pressed={templateStyle === 'raw-clean'}
                  onClick={() => {
                    setTemplateStyle('raw-clean');
                    setBillLogoMode('raw-no-logo');
                  }}
                  className={`p-3.5 rounded-xl border-2 text-left transition-all ${
                    templateStyle === 'raw-clean'
                      ? 'border-[#1C92F1] bg-[#EFF7FF]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-[#0B3A66]">
                      Raw Bill Without Logo
                    </span>
                    {templateStyle === 'raw-clean' && (
                      <CheckCircle2 className="w-4 h-4 text-[#1C92F1] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                    Minimal logo-free cash memo with just your shop address, contact &amp; payment QR.
                  </p>
                </button>

                <button
                  type="button"
                  data-testid="setup-tpl-custom-canva"
                  aria-pressed={templateStyle === 'custom-canva-upload'}
                  onClick={() => setTemplateStyle('custom-canva-upload')}
                  className={`p-3.5 rounded-xl border-2 text-left transition-all ${
                    templateStyle === 'custom-canva-upload'
                      ? 'border-[#1C92F1] bg-[#EFF7FF]'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-[#0B3A66]">
                      Place My Own Made Bill
                    </span>
                    {templateStyle === 'custom-canva-upload' && (
                      <CheckCircle2 className="w-4 h-4 text-[#1C92F1] shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                    Upload your own Canva-made bill PNG/JPG as letterhead banner or full-page background.
                  </p>
                </button>
              </div>

              {/* Accent Swatches for Canva-Style Basic Bill */}
              {templateStyle === 'canva-basic' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-semibold text-slate-600 mr-1">Bill Color:</span>
                  {ACCENT_PRESETS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setAccentColor(c.hex)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg border ${
                        accentColor === c.hex
                          ? 'border-[#0B3A66] bg-[#EFF7FF] text-[#0B3A66]'
                          : 'border-slate-200 text-slate-600 bg-white'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-sm border border-black/10"
                        style={{ backgroundColor: c.hex }}
                      />
                      {c.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Customer's Own Made Bill / Canva Export Upload Panel */}
              {templateStyle === 'custom-canva-upload' && (
                <div className="p-4 bg-[#EFF7FF]/70 border border-[#BCE0FD] rounded-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-lg bg-white border border-[#BCE0FD] flex items-center justify-center overflow-hidden shrink-0">
                        {customBillTemplateDataUrl ? (
                          <img
                            src={customBillTemplateDataUrl}
                            alt="Uploaded Canva bill design"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <FileImage className="w-5 h-5 text-[#1C92F1]" />
                        )}
                      </div>
                      <div className="text-xs min-w-0">
                        <p className="font-bold text-[#0B3A66]">
                          {customBillTemplateDataUrl
                            ? 'Your Own Made Bill / Canva Design Ready'
                            : 'Upload Your Own Made Bill (Canva PNG / JPG / WebP)'}
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Export your invoice from Canva (Share → Download → PNG/JPG) and place it directly here.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label
                        htmlFor="setup-canva-bill-upload"
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#0B3A66] text-white text-xs font-semibold rounded-lg hover:bg-[#1C92F1] cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {customBillTemplateDataUrl ? 'Replace Bill Design' : 'Upload Canva / Custom Bill'}
                      </label>
                      <input
                        id="setup-canva-bill-upload"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleImageUpload(e, 'canva-bill')}
                        className="hidden"
                      />
                      {customBillTemplateDataUrl && (
                        <button
                          type="button"
                          onClick={() => setCustomBillTemplateDataUrl(undefined)}
                          className="p-2 border border-red-200 text-red-600 bg-white rounded-lg hover:bg-red-50"
                          aria-label="Remove custom Canva bill"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Layout Placement Mode */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#BCE0FD]/70">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B3A66]">
                      <Layers className="w-3.5 h-3.5 text-[#1C92F1]" />
                      Placement Mode:
                    </span>
                    <button
                      type="button"
                      data-testid="setup-canva-mode-header"
                      onClick={() => setCustomBillLayoutMode('header-banner')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                        customBillLayoutMode === 'header-banner'
                          ? 'bg-[#0B3A66] text-white border-[#0B3A66]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      Header Letterhead Banner
                    </button>
                    <button
                      type="button"
                      data-testid="setup-canva-mode-bg"
                      onClick={() => setCustomBillLayoutMode('full-background')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                        customBillLayoutMode === 'full-background'
                          ? 'bg-[#0B3A66] text-white border-[#0B3A66]'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      Full-Page Bill Background
                    </button>
                  </div>
                </div>
              )}

              {/* Optional Shop Logo Controls (Raw No-Logo vs Add Shop Logo) */}
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Shop Logo Option (Optional — Leave Off for Logo-Free Raw Bill)
                  </span>
                  <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-xs font-semibold">
                    <button
                      type="button"
                      data-testid="setup-raw-bill-btn"
                      aria-pressed={billLogoMode === 'raw-no-logo'}
                      onClick={() => setBillLogoMode('raw-no-logo')}
                      className={`px-2.5 py-1 rounded-md transition-colors ${
                        billLogoMode === 'raw-no-logo'
                          ? 'bg-white text-[#0B3A66] shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      No Logo (Raw)
                    </button>
                    <button
                      type="button"
                      data-testid="setup-add-logo-btn"
                      aria-pressed={billLogoMode === 'with-logo'}
                      onClick={() => setBillLogoMode('with-logo')}
                      className={`px-2.5 py-1 rounded-md transition-colors ${
                        billLogoMode === 'with-logo'
                          ? 'bg-white text-[#0B3A66] shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Add Shop Logo
                    </button>
                  </div>
                </div>

                {billLogoMode === 'with-logo' && (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                        {customLogoDataUrl ? (
                          <img
                            src={customLogoDataUrl}
                            alt="Uploaded shop logo"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <ImagePlus className="w-5 h-5 text-slate-400" />
                        )}
                      </div>
                      <div className="text-xs">
                        <p className="font-semibold text-slate-900">
                          {customLogoDataUrl ? 'Custom Shop Logo Ready' : 'Upload Your Shop Logo'}
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          PNG, JPG, or SVG (max 1.5 MB). Prints beside your shop address.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="setup-logo-upload"
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#0B3A66] text-white text-xs font-semibold rounded-lg hover:bg-[#1C92F1] cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {customLogoDataUrl ? 'Change Logo' : 'Upload Logo'}
                      </label>
                      <input
                        id="setup-logo-upload"
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={(e) => handleImageUpload(e, 'logo')}
                        className="hidden"
                      />
                      {customLogoDataUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomLogoDataUrl(undefined);
                            setBillLogoMode('raw-no-logo');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-2 border border-red-200 text-red-600 bg-white text-xs font-semibold rounded-lg hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Step 3: Add Shop Payment QR to the Bill */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 billora-3d-card">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#EFF7FF] text-[#1C92F1] flex items-center justify-center">
                    <QrCode className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      3. Add Your Payment QR to the Bill
                    </h3>
                    <p className="text-xs text-slate-500">
                      Enter your Shop UPI ID for auto-amount Dynamic QR, upload your own QR poster, or both
                    </p>
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={showShopUpiQr}
                    onChange={(e) => setShowShopUpiQr(e.target.checked)}
                    className="rounded border-slate-300 text-[#1C92F1]"
                  />
                  Show QR on Bills
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="setup-shop-upi"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Your Shop UPI ID (For Live Dynamic Bill QR)
                  </label>
                  <input
                    id="setup-shop-upi"
                    type="text"
                    value={shopUpiId}
                    onChange={(e) => {
                      const next = e.target.value;
                      setShopUpiId(next);
                      if (next.trim()) {
                        setShowShopUpiQr(true);
                        if (qrMode === 'uploaded' && !customQrImageDataUrl) {
                          setQrMode('dynamic');
                        }
                      }
                    }}
                    placeholder="e.g. myshop@okhdfcbank"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Automatically locks the exact customer bill amount inside every QR scan.
                  </p>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-1">
                    Or Upload Your Own Shop QR Image
                  </span>
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="setup-qr-upload"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 border border-dashed border-[#1C92F1] bg-[#EFF7FF] text-[#0B3A66] text-xs font-semibold rounded-lg hover:bg-[#DCEEFF] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#1C92F1]" />
                      {customQrImageDataUrl ? 'Replace Shop QR Image' : 'Upload QR Image (PNG/JPG)'}
                    </label>
                    <input
                      id="setup-qr-upload"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleImageUpload(e, 'qr')}
                      className="hidden"
                    />
                    {customQrImageDataUrl && (
                      <button
                        type="button"
                        onClick={() => setCustomQrImageDataUrl(undefined)}
                        aria-label="Remove uploaded QR"
                        className="p-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    PhonePe, Google Pay, Paytm, or BharatPe merchant QR image.
                  </p>
                </div>
              </div>

              {showShopUpiQr && (
                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                    QR Display Mode on Printed Bills
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'dynamic', label: 'Dynamic UPI QR' },
                        { id: 'uploaded', label: 'Uploaded QR' },
                        { id: 'both', label: 'Show Both QRs' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setQrMode(opt.id)}
                        className={`py-2 px-2.5 text-xs font-semibold rounded-lg border transition-colors ${
                          qrMode === opt.id
                            ? 'bg-[#0B3A66] text-white border-[#0B3A66]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-[#1C92F1]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <label
                    htmlFor="setup-signatory"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Authorized Signatory (Optional)
                  </label>
                  <input
                    id="setup-signatory"
                    type="text"
                    value={signatoryName}
                    onChange={(e) => setSignatoryName(e.target.value)}
                    placeholder="Owner / Cashier Name"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="setup-terms"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Bill Footer Note
                  </label>
                  <input
                    id="setup-terms"
                    type="text"
                    value={termsText}
                    onChange={(e) => setTermsText(e.target.value)}
                    placeholder="e.g. Thank you for shopping with us."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                  />
                </div>
              </div>
            </section>

            {/* Primary Save & Unlock Workspace CTA */}
            <button
              type="submit"
              data-testid="complete-account-setup-btn"
              className="billora-3d-btn w-full py-3.5 px-6 bg-[#1C92F1] hover:bg-[#127CD4] text-white text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              Save Account &amp; Bill Design — Open Billora Workspace
            </button>
          </form>

          {/* RIGHT COLUMN (5 cols): Live Interactive Customer Bill Preview */}
          <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-3">
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden billora-3d-card">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#0B3A66]">
                    Live Customer Bill Preview
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {templateStyle === 'custom-canva-upload'
                      ? 'Your Custom Canva / Uploaded Bill'
                      : templateStyle === 'canva-basic'
                        ? effectiveShowLogo
                          ? 'Canva-Style Basic Bill (With Logo)'
                          : 'Canva-Style Basic Bill (No Logo)'
                        : 'Raw Bill (Clean Without Logo)'}
                  </p>
                </div>
                <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setPreviewFormat('a4')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${
                      previewFormat === 'a4' ? 'bg-white text-[#0B3A66] shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    <FileText className="w-3 h-3" />
                    A4 Bill
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewFormat('thermal')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${
                      previewFormat === 'thermal'
                        ? 'bg-white text-[#0B3A66] shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <Receipt className="w-3 h-3" />
                    Thermal
                  </button>
                </div>
              </div>

              <div className="p-4 bg-slate-100/70 flex justify-center">
                {previewFormat === 'a4' ? (
                  <PrintableBillSheet
                    testId="raw-bill-preview"
                    business={previewBusiness}
                    billDesign={previewBillDesign}
                    invoice={previewSampleInvoice}
                    compact
                  />
                ) : (
                  /* 80mm Thermal Receipt Preview */
                  <div
                    data-testid="raw-bill-preview"
                    className="w-[270px] bg-white border border-slate-300 p-4 font-mono text-[11px] text-slate-900 shadow-sm"
                  >
                    <div className="text-center pb-2.5 border-b border-dashed border-slate-300 flex flex-col items-center">
                      {effectiveShowLogo && customLogoDataUrl && (
                        <img
                          src={customLogoDataUrl}
                          alt="Shop logo preview"
                          data-testid="bill-custom-logo-img"
                          className="w-10 h-10 object-contain mb-1.5"
                        />
                      )}
                      <p className="font-bold text-xs">
                        {businessName.trim() || 'YOUR SHOP NAME'}
                      </p>
                      <p className="text-[10px] text-slate-600 mt-0.5">
                        {address.trim() || 'Your Shop Address'}
                      </p>
                      <p className="text-[10px] text-slate-600">
                        {phone.trim() || '+91 XXXXX XXXXX'}
                        {email.trim() ? ` · ${email.trim()}` : ''}
                      </p>
                    </div>
                    <div className="py-2 border-b border-dashed border-slate-300 space-y-1">
                      <div className="flex justify-between">
                        <span>Sample Item 1 x1</span>
                        <span>₹540.00</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Sample Item 2 x1</span>
                        <span>₹145.00</span>
                      </div>
                    </div>
                    <div className="py-2 flex justify-between font-bold text-xs">
                      <span>NET PAYABLE</span>
                      <span>₹685.00</span>
                    </div>
                    <div
                      data-testid="raw-bill-qr-slot"
                      className="pt-2 border-t border-dashed border-slate-300 flex flex-col items-center text-center"
                    >
                      {effectiveShowDynamicQr && liveDynamicQr ? (
                        <>
                          <p className="text-[9px] font-bold mb-1">
                            SCAN TO PAY {formatINR(liveDynamicQr.amount, false)}
                          </p>
                          <UpiQrSvg uri={liveDynamicQr.upiUri} size={96} />
                          <p className="text-[9px] text-slate-600 mt-1">{shopUpiId.trim()}</p>
                        </>
                      ) : effectiveShowUploadedQr && customQrImageDataUrl ? (
                        <>
                          <p className="text-[9px] font-bold mb-1">SCAN SHOP QR</p>
                          <img
                            src={customQrImageDataUrl}
                            alt="Uploaded Shop QR"
                            data-testid="raw-bill-uploaded-qr-img"
                            className="w-24 h-24 object-contain border border-slate-200 p-0.5"
                          />
                        </>
                      ) : (
                        <p className="text-[9px] text-slate-400">
                          QR will appear here once added
                        </p>
                      )}
                    </div>
                    <p className="text-center text-[9px] text-slate-500 mt-2.5 pt-2 border-t border-dashed border-slate-300">
                      {termsText.trim() || 'Thank you for shopping with us.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

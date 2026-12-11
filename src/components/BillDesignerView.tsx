import React, { useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  FileImage,
  ImagePlus,
  Layers,
  Lock,
  Palette,
  Printer,
  QrCode,
  RotateCcw,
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
import { PrintableBillSheet } from './PrintableBillSheet';

interface BillDesignerViewProps {
  business: BusinessProfile;
  billDesign: BillDesignSettings;
  sampleInvoice?: Invoice;
  onUpdateBusiness: (next: BusinessProfile) => void;
  onUpdateBillDesign: (next: BillDesignSettings) => void;
  onOpenPrinterConnect?: () => void;
  onOpenGstVerify?: () => void;
}

const ACCENT_PRESETS = [
  { label: 'Deep Navy', hex: '#0B3A66' },
  { label: 'Billora Azure', hex: '#1C92F1' },
  { label: 'Ledger Slate', hex: '#1E293B' },
  { label: 'Forest Green', hex: '#15803D' },
  { label: 'Classic Crimson', hex: '#B91C1C' },
];

const TEMPLATE_OPTIONS: { id: BillTemplateStyle; name: string; desc: string }[] = [
  {
    id: 'canva-basic',
    name: 'Canva-Style Basic Bill',
    desc: 'Editorial Canva invoice with dual-tone ribbon & clean cards',
  },
  {
    id: 'raw-clean',
    name: 'Raw Bill (No Logo)',
    desc: 'Clean logo-free cash memo with address, contact & QR',
  },
  {
    id: 'custom-canva-upload',
    name: 'My Own Made Bill (Canva)',
    desc: 'Place your Canva-exported PNG/JPG bill letterhead or full page',
  },
  { id: 'classic', name: 'Classic GST', desc: 'Traditional Indian bordered tax invoice' },
  { id: 'modern-azure', name: 'Modern Header', desc: 'Colored top header band with shop details' },
  { id: 'compact-retail', name: 'Compact Retail', desc: 'Dense single-page supermarket layout' },
  { id: 'minimal-ledger', name: 'Minimal Ledger', desc: 'Ink-saving monochrome-friendly layout' },
];

const QR_MODES: { id: BillQrMode; label: string; desc: string }[] = [
  {
    id: 'dynamic',
    label: 'Dynamic Per-Bill QR',
    desc: 'Auto-generates a unique QR for every bill with exact ₹ amount & bill ref',
  },
  {
    id: 'uploaded',
    label: 'My Uploaded QR Image',
    desc: 'Prints your uploaded GPay / PhonePe / Paytm / Bank QR sticker',
  },
  {
    id: 'both',
    label: 'Both (Dynamic + Custom)',
    desc: 'Prints unique dynamic bill QR alongside your uploaded shop QR',
  },
];

export function BillDesignerView({
  business,
  billDesign,
  sampleInvoice,
  onUpdateBusiness,
  onUpdateBillDesign,
  onOpenPrinterConnect,
  onOpenGstVerify,
}: BillDesignerViewProps) {
  const [savedToast, setSavedToast] = useState(false);

  const triggerSaved = () => {
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2200);
  };

  const resizeImageUpload = (
    file: File,
    maxDim: number,
    onDone: (dataUrl: string) => void
  ) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        onDone(canvas.toDataURL('image/png'));
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImageUpload(file, 260, (dataUrl) => {
      onUpdateBillDesign({ ...billDesign, customLogoDataUrl: dataUrl, showLogo: true });
      triggerSaved();
    });
  };

  const handleCustomQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImageUpload(file, 360, (dataUrl) => {
      onUpdateBillDesign({
        ...billDesign,
        customQrImageDataUrl: dataUrl,
        showShopUpiQr: true,
        qrMode:
          billDesign.qrMode === 'dynamic' && !billDesign.shopUpiId.trim()
            ? 'uploaded'
            : billDesign.qrMode === 'dynamic'
              ? 'both'
              : billDesign.qrMode,
      });
      triggerSaved();
    });
  };

  const handleCanvaBillUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resizeImageUpload(file, 1400, (dataUrl) => {
      onUpdateBillDesign({
        ...billDesign,
        templateStyle: 'custom-canva-upload',
        customBillTemplateDataUrl: dataUrl,
      });
      triggerSaved();
    });
  };

  const previewInvoice: Invoice = useMemo(() => {
    if (sampleInvoice) return sampleInvoice;
    return {
      id: 'designer-preview-1',
      ownerId: business.ownerId,
      invoiceNumber: 'INV-0001',
      invoiceType: 'tax_invoice',
      partyId: 'party-walkin',
      partyName: 'Walk-in Customer',
      partyGstin: '',
      placeOfSupply: business.stateCode || 'Maharashtra (27)',
      isInterState: false,
      date: new Date().toISOString().slice(0, 10),
      status: 'paid',
      paymentMode: 'upi',
      items: [
        {
          itemId: 'p1',
          name: 'Sample Store Product 1',
          barcode: '8901058001129',
          hsnCode: '1006',
          qty: 2,
          unit: 'PCS',
          rate: 540,
          discountPct: 0,
          gstRate: business.gstVerified ? 5 : 0,
          taxableValue: 1080,
          taxAmount: business.gstVerified ? 54 : 0,
          lineTotal: business.gstVerified ? 1134 : 1080,
        },
        {
          itemId: 'p2',
          name: 'Sample Store Product 2',
          barcode: '8901491101831',
          hsnCode: '2106',
          qty: 1,
          unit: 'PCS',
          rate: 220,
          discountPct: 0,
          gstRate: business.gstVerified ? 5 : 0,
          taxableValue: 220,
          taxAmount: business.gstVerified ? 11 : 0,
          lineTotal: business.gstVerified ? 231 : 220,
        },
      ],
      subtotal: 1300,
      totalTax: business.gstVerified ? 65 : 0,
      cgst: business.gstVerified ? 32.5 : 0,
      sgst: business.gstVerified ? 32.5 : 0,
      igst: 0,
      discount: 0,
      roundOff: 0,
      grandTotal: business.gstVerified ? 1365 : 1300,
      paidAmount: business.gstVerified ? 1365 : 1300,
      balanceDue: 0,
    };
  }, [sampleInvoice, business.ownerId, business.stateCode, business.gstVerified]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 6 Cols: Shop Identity + Canva / Own-Made Bill + QR Controls */}
      <div className="lg:col-span-6 space-y-5">
        {/* Shop Profile & Optional Personal Logo */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 billora-3d-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Shop Profile, Address, Contact &amp; Optional Logo
              </h2>
              <p className="text-xs text-slate-500">
                Leave logo empty for a clean raw bill, or upload your shop logo anytime.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {savedToast && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <Check className="w-3.5 h-3.5" />
                  Saved
                </span>
              )}
              {onOpenPrinterConnect && (
                <button
                  type="button"
                  onClick={onOpenPrinterConnect}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:border-[#1C92F1] hover:text-[#1C92F1]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Connect Printer
                </button>
              )}
            </div>
          </div>

          {/* Personal Shop Logo Upload (No forced Billora logo) */}
          <div className="flex items-center gap-4 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="w-14 h-14 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
              {billDesign.customLogoDataUrl ? (
                <img
                  src={billDesign.customLogoDataUrl}
                  alt="Custom shop logo"
                  className="w-full h-full object-contain p-1"
                />
              ) : (
                <ImagePlus className="w-5 h-5 text-slate-400" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-slate-900">
                {billDesign.customLogoDataUrl
                  ? 'Personal Shop Logo Uploaded'
                  : 'No Logo (Raw Bill Mode)'}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Optional: upload your shop PNG/JPG logo, or keep bills clean without logo.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1C92F1] text-white text-xs font-semibold rounded-md hover:bg-[#127CD4] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {billDesign.customLogoDataUrl ? 'Change Shop Logo' : 'Upload Shop Logo'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="sr-only"
                  />
                </label>
                {billDesign.customLogoDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBillDesign({
                        ...billDesign,
                        customLogoDataUrl: undefined,
                        showLogo: false,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 bg-white rounded-md hover:text-red-600"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Remove Logo
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label htmlFor="shop-name" className="block text-xs font-medium text-slate-700 mb-1">
                Shop / Business Name
              </label>
              <input
                id="shop-name"
                type="text"
                value={business.businessName}
                onChange={(e) => {
                  onUpdateBusiness({ ...business, businessName: e.target.value });
                  triggerSaved();
                }}
                placeholder="Enter your shop name"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label htmlFor="shop-gstin" className="block text-xs font-medium text-slate-700">
                  Shop GSTIN (Govt Portal Confirmation Required for GST Charges)
                </label>
                {business.gstVerified ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Verified on Govt GST Portal
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                    <Lock className="w-3 h-3" />
                    Unverified — GST Locked at 0%
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <input
                  id="shop-gstin"
                  type="text"
                  maxLength={15}
                  value={business.gstin}
                  onChange={(e) => {
                    onUpdateBusiness({
                      ...business,
                      gstin: e.target.value.toUpperCase(),
                      gstVerified: false,
                    });
                    triggerSaved();
                  }}
                  placeholder="Optional 15-character GSTIN"
                  className="flex-1 px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
                />
                {onOpenGstVerify && (
                  <button
                    type="button"
                    onClick={onOpenGstVerify}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                      business.gstVerified
                        ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-[#0B3A66] text-white hover:bg-[#1C92F1]'
                    }`}
                  >
                    {business.gstVerified ? 'Re-Verify GSTIN' : 'Verify on Govt Portal'}
                  </button>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="shop-phone" className="block text-xs font-medium text-slate-700 mb-1">
                Shop Mobile / Contact
              </label>
              <input
                id="shop-phone"
                type="text"
                value={business.phone}
                onChange={(e) => {
                  onUpdateBusiness({ ...business, phone: e.target.value });
                  triggerSaved();
                }}
                placeholder="+91 98765 43210"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
              />
            </div>

            <div>
              <label htmlFor="shop-email" className="block text-xs font-medium text-slate-700 mb-1">
                Contact Email
              </label>
              <input
                id="shop-email"
                type="email"
                value={business.email}
                onChange={(e) => {
                  onUpdateBusiness({ ...business, email: e.target.value });
                  triggerSaved();
                }}
                placeholder="billing@yourshop.in"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="shop-address" className="block text-xs font-medium text-slate-700 mb-1">
                Shop Full Address
              </label>
              <textarea
                id="shop-address"
                rows={2}
                value={business.address}
                onChange={(e) => {
                  onUpdateBusiness({ ...business, address: e.target.value });
                  triggerSaved();
                }}
                placeholder="Shop No., Street / Market, City, Pincode"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
              />
            </div>

            <div>
              <label htmlFor="shop-upi" className="block text-xs font-medium text-slate-700 mb-1">
                Shop Customer Payment UPI ID
              </label>
              <input
                id="shop-upi"
                type="text"
                value={billDesign.shopUpiId}
                onChange={(e) => {
                  onUpdateBillDesign({
                    ...billDesign,
                    shopUpiId: e.target.value,
                    showShopUpiQr: e.target.value.trim() ? true : billDesign.showShopUpiQr,
                  });
                  triggerSaved();
                }}
                placeholder="yourshop@okhdfcbank"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
              />
            </div>

            <div>
              <label htmlFor="shop-signatory" className="block text-xs font-medium text-slate-700 mb-1">
                Authorized Signatory Name
              </label>
              <input
                id="shop-signatory"
                type="text"
                value={billDesign.signatoryName}
                onChange={(e) => {
                  onUpdateBillDesign({ ...billDesign, signatoryName: e.target.value });
                  triggerSaved();
                }}
                placeholder="Owner / Cashier Name"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#1C92F1]"
              />
            </div>
          </div>
        </section>

        {/* Place Customer's Own Made Bill / Canva Bill Design */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 billora-3d-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#1C92F1]" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Place Your Own Made Bill / Canva Design
                </h2>
                <p className="text-xs text-slate-500">
                  Create a bill design in Canva (or Photoshop/CorelDraw), export PNG/JPG, and upload it here.
                </p>
              </div>
            </div>
            <a
              href="https://www.canva.com/invoices/templates/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#EFF7FF] border border-[#BCE0FD] text-[#0B3A66] text-xs font-semibold rounded-lg hover:bg-[#DCEEFF] whitespace-nowrap"
            >
              Design on Canva
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                  {billDesign.customBillTemplateDataUrl ? (
                    <img
                      src={billDesign.customBillTemplateDataUrl}
                      alt="Uploaded custom Canva bill"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <FileImage className="w-5 h-5 text-slate-400" />
                  )}
                </div>
                <div className="text-xs min-w-0">
                  <p className="font-semibold text-slate-900">
                    {billDesign.customBillTemplateDataUrl
                      ? 'Custom Canva / Own-Made Bill Uploaded'
                      : 'Upload Your Own Bill Template (PNG / JPG / WebP)'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Works as a top letterhead banner or full-page bill background under your dynamic items &amp; QR.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B3A66] text-white text-xs font-semibold rounded-lg hover:bg-[#1C92F1] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {billDesign.customBillTemplateDataUrl ? 'Replace Bill' : 'Upload Canva Bill'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleCanvaBillUpload}
                    className="sr-only"
                  />
                </label>
                {billDesign.customBillTemplateDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateBillDesign({
                        ...billDesign,
                        customBillTemplateDataUrl: undefined,
                        templateStyle:
                          billDesign.templateStyle === 'custom-canva-upload'
                            ? 'canva-basic'
                            : billDesign.templateStyle,
                      })
                    }
                    className="p-1.5 border border-red-200 text-red-600 bg-white rounded-lg hover:bg-red-50"
                    aria-label="Remove uploaded custom bill"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                <Layers className="w-3.5 h-3.5 text-[#1C92F1]" />
                Layout Mode:
              </span>
              <button
                type="button"
                onClick={() => {
                  onUpdateBillDesign({
                    ...billDesign,
                    templateStyle: 'custom-canva-upload',
                    customBillLayoutMode: 'header-banner',
                  });
                  triggerSaved();
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                  (billDesign.customBillLayoutMode || 'header-banner') === 'header-banner'
                    ? 'bg-[#0B3A66] text-white border-[#0B3A66]'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                Header Letterhead Banner
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateBillDesign({
                    ...billDesign,
                    templateStyle: 'custom-canva-upload',
                    customBillLayoutMode: 'full-background',
                  });
                  triggerSaved();
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border ${
                  billDesign.customBillLayoutMode === 'full-background'
                    ? 'bg-[#0B3A66] text-white border-[#0B3A66]'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                Full-Page Bill Background
              </button>
            </div>
          </div>
        </section>

        {/* Bill Template & Layout Designer */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 billora-3d-card">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#1C92F1]" />
            <h2 className="text-base font-bold text-slate-900">Design Your Bill Template</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {TEMPLATE_OPTIONS.map((tpl) => {
              const active = billDesign.templateStyle === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    onUpdateBillDesign({ ...billDesign, templateStyle: tpl.id });
                    triggerSaved();
                  }}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    active
                      ? 'border-[#1C92F1] bg-[#EFF7FF]'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900">{tpl.name}</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{tpl.desc}</p>
                </button>
              );
            })}
          </div>

          {/* Accent Color */}
          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">Invoice Brand Color</p>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENT_PRESETS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => {
                    onUpdateBillDesign({ ...billDesign, accentColor: c.hex });
                    triggerSaved();
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border ${
                    billDesign.accentColor === c.hex
                      ? 'border-slate-900 bg-slate-50 text-slate-900'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-sm border border-black/10"
                    style={{ backgroundColor: c.hex }}
                  />
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bill Sections Toggle */}
          <div className="grid grid-cols-2 gap-2.5 text-xs pt-1">
            {(
              [
                ['showLogo', 'Show Uploaded Logo'],
                ['showHsnColumn', 'Show HSN / Barcode'],
                ['showGstSummary', 'Show CGST/SGST Split'],
                ['showShopUpiQr', 'Print Shop Payment QR'],
                ['showSignatureBox', 'Show Signature Block'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={billDesign[key]}
                  onChange={(e) => {
                    onUpdateBillDesign({ ...billDesign, [key]: e.target.checked });
                    triggerSaved();
                  }}
                  className="rounded border-slate-300 text-[#1C92F1] focus:ring-[#1C92F1]"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          {/* Custom Payment QR & Dynamic Per-Bill QR Settings */}
          <div className="p-3.5 bg-[#EFF7FF]/60 border border-[#BCE0FD] rounded-lg space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#1C92F1]" />
                <div>
                  <p className="text-xs font-bold text-[#0B3A66]">
                    Bill Payment QR Code (Dynamic Unique Per-Bill + Custom QR)
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Every invoice automatically generates a unique Dynamic UPI QR with exact rupee amount &amp; bill number, or prints your uploaded QR.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {QR_MODES.map((qm) => {
                const active = billDesign.qrMode === qm.id;
                return (
                  <button
                    key={qm.id}
                    type="button"
                    onClick={() => {
                      onUpdateBillDesign({ ...billDesign, qrMode: qm.id, showShopUpiQr: true });
                      triggerSaved();
                    }}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-[#1C92F1] bg-white ring-1 ring-[#1C92F1]'
                        : 'border-slate-200 bg-white/70 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">{qm.label}</p>
                    <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">{qm.desc}</p>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#BCE0FD] text-[#0B3A66] text-xs font-semibold rounded-md hover:bg-[#EFF7FF] cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#1C92F1]" />
                {billDesign.customQrImageDataUrl
                  ? 'Replace Uploaded Shop QR'
                  : 'Upload My Shop QR Image'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleCustomQrUpload}
                  className="sr-only"
                />
              </label>
              {billDesign.customQrImageDataUrl && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBillDesign({ ...billDesign, customQrImageDataUrl: undefined })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 bg-white rounded-md hover:text-red-600"
                >
                  <RotateCcw className="w-3 h-3" />
                  Remove Uploaded QR
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label
                htmlFor="default-print-fmt"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Default Print Format
              </label>
              <select
                id="default-print-fmt"
                value={billDesign.defaultPrintFormat}
                onChange={(e) =>
                  onUpdateBillDesign({
                    ...billDesign,
                    defaultPrintFormat: e.target.value as 'a4' | 'thermal',
                  })
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="a4">A4 Full Invoice / Canva Bill</option>
                <option value="thermal">Thermal POS Receipt (80mm / 58mm)</option>
              </select>
            </div>
            <div>
              <label htmlFor="bill-terms" className="block text-xs font-medium text-slate-700 mb-1">
                Invoice Footer Terms
              </label>
              <input
                id="bill-terms"
                type="text"
                value={billDesign.termsText}
                onChange={(e) =>
                  onUpdateBillDesign({ ...billDesign, termsText: e.target.value })
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Right 6 Cols: Live WYSIWYG Bill Preview using Shared PrintableBillSheet */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 sticky top-20 billora-3d-card">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900">
            Live Invoice Preview (Used on All Your Bills)
          </h3>
          <span className="text-xs font-mono text-slate-500">
            {billDesign.templateStyle} · {billDesign.defaultPrintFormat.toUpperCase()}
          </span>
        </div>

        <PrintableBillSheet
          testId="live-bill-preview"
          business={business}
          billDesign={billDesign}
          invoice={previewInvoice}
          compact
        />
      </div>
    </div>
  );
}

import React from 'react';
import { QrCode } from 'lucide-react';
import type { BillDesignSettings, BusinessProfile, Invoice } from '../types/borebill';
import { buildDynamicBillUpiUri, formatINR, validateUpiId } from '../utils/billing';
import { UpiQrSvg } from './BarcodeSvg';

interface PrintableBillSheetProps {
  id?: string;
  testId?: string;
  business: BusinessProfile;
  billDesign: BillDesignSettings;
  invoice: Invoice;
  compact?: boolean;
}

export function PrintableBillSheet({
  id,
  testId,
  business,
  billDesign,
  invoice,
  compact = false,
}: PrintableBillSheetProps) {
  const accent = billDesign.accentColor || '#0B3A66';
  const style = billDesign.templateStyle || 'canva-basic';
  const isCanvaBasic = style === 'canva-basic';
  const isRawClean = style === 'raw-clean';
  const isCustomUpload = style === 'custom-canva-upload';
  const isModernHeader = style === 'modern-azure';
  const isClassicHeader = style === 'classic';

  const hasCustomTemplateImg = Boolean(billDesign.customBillTemplateDataUrl);
  const isFullBgCustom =
    isCustomUpload &&
    hasCustomTemplateImg &&
    billDesign.customBillLayoutMode === 'full-background';
  const isHeaderBannerCustom =
    isCustomUpload &&
    hasCustomTemplateImg &&
    billDesign.customBillLayoutMode !== 'full-background';

  // Raw bill discipline: only show logo when enabled AND shopkeeper actually uploaded their logo
  const shouldShowShopLogo = Boolean(billDesign.showLogo && billDesign.customLogoDataUrl);

  const payableNow = invoice.balanceDue > 0 ? invoice.balanceDue : invoice.grandTotal;
  const dynamicQr =
    billDesign.shopUpiId.trim() && validateUpiId(billDesign.shopUpiId)
      ? buildDynamicBillUpiUri({
          shopUpiId: billDesign.shopUpiId.trim(),
          shopName: business.businessName || 'Shop',
          invoiceNumber: invoice.invoiceNumber,
          amount: payableNow,
        })
      : null;

  const showDynamicQr =
    billDesign.showShopUpiQr &&
    Boolean(dynamicQr) &&
    (billDesign.qrMode === 'dynamic' || billDesign.qrMode === 'both');
  const showUploadedQr =
    billDesign.showShopUpiQr &&
    Boolean(billDesign.customQrImageDataUrl) &&
    (billDesign.qrMode === 'uploaded' || billDesign.qrMode === 'both');

  const docTitle =
    invoice.invoiceType === 'quotation'
      ? 'QUOTATION'
      : invoice.invoiceType === 'challan'
        ? 'DELIVERY CHALLAN'
        : isRawClean && !business.gstin
          ? 'CASH MEMO / BILL'
          : 'INVOICE';

  const pad = compact ? 'p-4' : 'p-6 sm:p-7';

  return (
    <div
      id={id}
      data-testid={testId}
      className="relative bg-white border border-slate-300 rounded-lg overflow-hidden text-slate-900 shadow-sm w-full"
    >
      {/* Full-Page Customer Canva / Own-Made Bill Background */}
      {isFullBgCustom && billDesign.customBillTemplateDataUrl && (
        <img
          src={billDesign.customBillTemplateDataUrl}
          alt="Customer custom Canva bill background"
          data-testid="custom-canva-bill-img"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none opacity-35"
        />
      )}

      <div className={`relative z-10 ${isFullBgCustom ? 'bg-white/75 backdrop-blur-[0.5px]' : ''}`}>
        {/* Canva-Style Basic Top Dual-Tone Ribbon */}
        {isCanvaBasic && (
          <div className="h-2.5 w-full flex">
            <div className="flex-1" style={{ backgroundColor: accent }} />
            <div className="w-24 bg-[#1C92F1]" />
            <div className="w-10 bg-sky-200" />
          </div>
        )}

        {/* Custom Canva Letterhead Banner at Top */}
        {isHeaderBannerCustom && billDesign.customBillTemplateDataUrl && (
          <div className="w-full border-b border-slate-200 bg-white">
            <img
              src={billDesign.customBillTemplateDataUrl}
              alt="Customer custom Canva bill letterhead"
              data-testid="custom-canva-bill-img"
              className="w-full max-h-40 object-contain mx-auto"
            />
          </div>
        )}

        {/* Header Block: Shop Name, Address, Contact Details & Optional Logo */}
        <div
          className={`${compact ? 'px-4 py-4' : 'px-6 sm:px-7 py-5'} flex items-start justify-between gap-4 border-b border-slate-200`}
          style={
            isModernHeader
              ? { backgroundColor: accent, color: '#ffffff' }
              : isClassicHeader
                ? { borderTop: `4px solid ${accent}` }
                : undefined
          }
        >
          <div className="flex items-start gap-3 min-w-0">
            {shouldShowShopLogo && billDesign.customLogoDataUrl && (
              <div className="w-12 h-12 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                <img
                  src={billDesign.customLogoDataUrl}
                  alt={business.businessName || 'Shop Logo'}
                  data-testid="bill-custom-logo-img"
                  className="w-full h-full object-contain p-0.5"
                />
              </div>
            )}

            <div className="min-w-0">
              <h3
                className={`${compact ? 'text-base' : 'text-lg'} font-extrabold leading-tight`}
                style={isCanvaBasic ? { color: accent } : undefined}
              >
                {business.businessName.trim() || (
                  <span className="text-slate-400 italic font-semibold">Your Shop Name</span>
                )}
              </h3>
              <p
                className={`text-xs mt-1 max-w-sm leading-snug ${
                  isModernHeader ? 'text-white/90' : 'text-slate-600'
                }`}
              >
                {business.address.trim() || (
                  <span className="text-slate-400 italic">Shop Address</span>
                )}
              </p>
              <p
                className={`text-[11px] font-mono mt-1 ${
                  isModernHeader ? 'text-white/90' : 'text-slate-700'
                }`}
              >
                {business.phone.trim() ? `Ph: ${business.phone.trim()}` : 'Ph: +91 XXXXX XXXXX'}
                {business.email.trim() ? ` · ${business.email.trim()}` : ''}
              </p>
              {business.gstin.trim() && (
                <p
                  className={`text-[11px] font-mono mt-0.5 ${
                    isModernHeader ? 'text-white/85' : 'text-slate-500'
                  }`}
                >
                  GSTIN: {business.gstin.trim()}
                </p>
              )}
            </div>
          </div>

          <div className="text-right shrink-0">
            <p
              className={`${
                isCanvaBasic ? 'text-xl font-black tracking-tight' : 'text-xs font-bold uppercase tracking-wider'
              }`}
              style={!isModernHeader ? { color: accent } : undefined}
            >
              {docTitle}
            </p>
            <p className="text-xs font-mono font-bold mt-1">{invoice.invoiceNumber}</p>
            <p
              className={`text-[11px] font-mono mt-0.5 ${
                isModernHeader ? 'text-white/85' : 'text-slate-500'
              }`}
            >
              Date: {invoice.date}
            </p>
            <span
              className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                isModernHeader
                  ? 'bg-white/20 text-white'
                  : invoice.status === 'paid'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
              }`}
            >
              {invoice.status}
            </span>
          </div>
        </div>

        {/* Main Body */}
        <div className={`${pad} space-y-4`}>
          {/* Canva-Style Two-Column Info Cards (Bill To & Invoice Details) */}
          <div
            className={`grid grid-cols-2 gap-3 text-xs ${
              isCanvaBasic
                ? ''
                : 'pb-3 border-b border-slate-200'
            }`}
          >
            <div
              className={
                isCanvaBasic
                  ? 'p-3 rounded-lg bg-slate-50 border border-slate-200/80'
                  : ''
              }
            >
              <p
                className="text-[10px] font-bold uppercase tracking-wider mb-1"
                style={{ color: isCanvaBasic ? accent : '#64748b' }}
              >
                Bill To
              </p>
              <p className="font-bold text-slate-900 text-xs sm:text-sm">{invoice.partyName}</p>
              {invoice.partyGstin && (
                <p className="font-mono text-[11px] text-slate-600 mt-0.5">
                  GSTIN: {invoice.partyGstin}
                </p>
              )}
            </div>

            <div
              className={
                isCanvaBasic
                  ? 'p-3 rounded-lg bg-slate-50 border border-slate-200/80 text-right'
                  : 'text-right'
              }
            >
              <p
                className="text-[10px] font-bold uppercase tracking-wider mb-1"
                style={{ color: isCanvaBasic ? accent : '#64748b' }}
              >
                Place of Supply &amp; Payment
              </p>
              <p className="font-semibold text-slate-900">{invoice.placeOfSupply}</p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Mode: {invoice.paymentMode.toUpperCase()} ·{' '}
                {invoice.isInterState ? 'IGST' : 'CGST + SGST'}
              </p>
            </div>
          </div>

          {/* Item Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr
                  className={
                    isCanvaBasic
                      ? 'text-white'
                      : 'border-b-2 border-slate-200'
                  }
                  style={
                    isCanvaBasic
                      ? { backgroundColor: accent }
                      : { color: isRawClean ? '#0f172a' : accent }
                  }
                >
                  <th className="py-2 px-2 text-left font-semibold">#</th>
                  <th className="py-2 px-2 text-left font-semibold">Item Description</th>
                  {billDesign.showHsnColumn && !compact && (
                    <th className="py-2 px-2 text-left font-semibold">HSN</th>
                  )}
                  <th className="py-2 px-2 text-right font-semibold">Qty</th>
                  <th className="py-2 px-2 text-right font-semibold">Rate</th>
                  {billDesign.showGstSummary && !compact && (
                    <th className="py-2 px-2 text-right font-semibold">GST</th>
                  )}
                  <th className="py-2 px-2 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {invoice.items.map((line, idx) => (
                  <tr
                    key={`${line.itemId}-${idx}`}
                    className={isCanvaBasic && idx % 2 === 1 ? 'bg-slate-50/80' : ''}
                  >
                    <td className="py-2 px-2 font-mono text-slate-500">{idx + 1}</td>
                    <td className="py-2 px-2 font-medium text-slate-900">{line.name}</td>
                    {billDesign.showHsnColumn && !compact && (
                      <td className="py-2 px-2 font-mono text-[11px] text-slate-500">
                        {line.hsnCode || '—'}
                      </td>
                    )}
                    <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {line.qty} {line.unit}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatINR(line.rate)}
                    </td>
                    {billDesign.showGstSummary && !compact && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {line.gstRate}%
                      </td>
                    )}
                    <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                      {formatINR(line.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer: Payment QR + Terms + Totals + Signatory */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2.5 max-w-xs">
              {(showDynamicQr || showUploadedQr) ? (
                <div className="flex flex-wrap items-start gap-2.5" data-testid="bill-qr-block">
                  {showDynamicQr && dynamicQr && (
                    <div
                      className="p-2 bg-slate-50 border border-slate-200 rounded-lg text-center"
                      data-testid="invoice-dynamic-qr"
                    >
                      <UpiQrSvg uri={dynamicQr.upiUri} size={compact ? 74 : 88} />
                      <p className="text-[10px] font-bold text-[#0B3A66] mt-1 flex items-center justify-center gap-1">
                        <QrCode className="w-3 h-3" />
                        Scan to Pay
                      </p>
                      <p className="text-[10px] font-mono font-bold text-slate-900">
                        {formatINR(dynamicQr.amount)}
                      </p>
                      <p className="text-[8px] font-mono text-slate-500 truncate max-w-[100px]">
                        {billDesign.shopUpiId}
                      </p>
                    </div>
                  )}
                  {showUploadedQr && billDesign.customQrImageDataUrl && (
                    <div
                      className="p-2 bg-slate-50 border border-slate-200 rounded-lg text-center"
                      data-testid="invoice-uploaded-qr"
                    >
                      <img
                        src={billDesign.customQrImageDataUrl}
                        alt="Shop Payment QR"
                        className={`${compact ? 'w-[74px] h-[74px]' : 'w-[88px] h-[88px]'} object-contain bg-white rounded border border-slate-200 p-0.5`}
                      />
                      <p className="text-[10px] font-semibold text-slate-700 mt-1">
                        Shop Payment QR
                      </p>
                    </div>
                  )}
                </div>
              ) : compact ? (
                <div className="p-2.5 border border-dashed border-slate-300 rounded-lg text-[10px] text-slate-500">
                  Add your Shop UPI ID or upload a QR image to show your payment QR here.
                </div>
              ) : null}

              <div className="text-[11px] text-slate-500">
                <p className="font-semibold text-slate-700">Terms &amp; Notes</p>
                <p className="mt-0.5">{invoice.notes || billDesign.termsText || 'Thank you for your business.'}</p>
              </div>
            </div>

            <div className={`${compact ? 'w-48' : 'w-60'} space-y-1.5 text-xs ml-auto`}>
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatINR(invoice.subtotal)}</span>
              </div>
              {billDesign.showGstSummary && (
                invoice.isInterState ? (
                  <div className="flex justify-between text-slate-600">
                    <span>IGST</span>
                    <span className="font-mono tabular-nums">{formatINR(invoice.igst)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between text-slate-600">
                      <span>CGST</span>
                      <span className="font-mono tabular-nums">{formatINR(invoice.cgst)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>SGST</span>
                      <span className="font-mono tabular-nums">{formatINR(invoice.sgst)}</span>
                    </div>
                  </>
                )
              )}
              {invoice.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono tabular-nums">-{formatINR(invoice.discount)}</span>
                </div>
              )}

              <div
                className={`flex justify-between items-center text-sm font-extrabold mt-1.5 ${
                  isCanvaBasic
                    ? 'px-3 py-2 rounded-lg text-white'
                    : 'pt-2 border-t border-slate-300 text-slate-900'
                }`}
                style={isCanvaBasic ? { backgroundColor: accent } : undefined}
              >
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">{formatINR(invoice.grandTotal)}</span>
              </div>

              {!compact && (
                <div className="flex justify-between text-[11px] text-slate-600 pt-1">
                  <span>Amount Paid</span>
                  <span className="font-mono tabular-nums">{formatINR(invoice.paidAmount)}</span>
                </div>
              )}
              {invoice.balanceDue > 0 && (
                <div className="flex justify-between text-[11px] text-red-600 font-semibold">
                  <span>Balance Due</span>
                  <span className="font-mono tabular-nums">{formatINR(invoice.balanceDue)}</span>
                </div>
              )}

              {billDesign.showSignatureBox && (
                <div className="pt-6 text-right text-[10px] text-slate-600">
                  <div className="border-t border-slate-300 pt-1">
                    For{' '}
                    <span className="font-semibold text-slate-900">
                      {business.businessName.trim() || 'Your Shop'}
                    </span>
                    <div className="text-[10px] text-slate-500">
                      {billDesign.signatoryName.trim() || 'Authorized Signatory'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

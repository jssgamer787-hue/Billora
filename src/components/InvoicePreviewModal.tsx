import React, { useMemo, useState } from 'react';
import { CheckCircle2, MessageCircle, Printer, QrCode, Usb, X } from 'lucide-react';
import type { BillDesignSettings, BusinessProfile, Invoice } from '../types/borebill';
import { buildDynamicBillUpiUri, buildWhatsAppBillUrl, formatINR } from '../utils/billing';
import {
  type ConnectedPrinterInfo,
  buildEscPosReceiptBytes,
  sendRawBytesToConnectedPrinter,
  triggerDirectWebPrint,
} from '../utils/printer';
import { UpiQrSvg } from './BarcodeSvg';
import { PrintableBillSheet } from './PrintableBillSheet';

interface InvoicePreviewModalProps {
  invoice: Invoice;
  business: BusinessProfile;
  billDesign: BillDesignSettings;
  customerPhone?: string;
  connectedPrinter: ConnectedPrinterInfo | null;
  onOpenPrinterConnect: () => void;
  onBillPrinted?: () => void;
  onClose: () => void;
  onMarkPaid?: (invoiceId: string) => void;
}

export function InvoicePreviewModal({
  invoice,
  business,
  billDesign,
  customerPhone = '',
  connectedPrinter,
  onOpenPrinterConnect,
  onBillPrinted,
  onClose,
  onMarkPaid,
}: InvoicePreviewModalProps) {
  const [format, setFormat] = useState<'a4' | 'thermal-80' | 'thermal-58'>(() => {
    if (invoice.invoiceType === 'pos_receipt' || billDesign.defaultPrintFormat === 'thermal') {
      return billDesign.thermalPaperWidth === '58mm' ? 'thermal-58' : 'thermal-80';
    }
    return 'a4';
  });
  const [printStatus, setPrintStatus] = useState<string>('');
  const [whatsAppPhone, setWhatsAppPhone] = useState<string>(customerPhone);

  // Dynamic per-bill unique UPI QR encoding exact payable amount & invoice reference
  const dynamicQr = useMemo(() => {
    if (!billDesign.shopUpiId.trim()) return null;
    const payable = invoice.balanceDue > 0 ? invoice.balanceDue : invoice.grandTotal;
    return buildDynamicBillUpiUri({
      shopUpiId: billDesign.shopUpiId,
      shopName: business.businessName,
      invoiceNumber: invoice.invoiceNumber,
      amount: payable,
    });
  }, [billDesign.shopUpiId, business.businessName, invoice.invoiceNumber, invoice.balanceDue, invoice.grandTotal]);

  const whatsAppData = useMemo(
    () =>
      buildWhatsAppBillUrl({
        invoice,
        businessName: business.businessName,
        businessGstin: business.gstin,
        businessPhone: business.phone,
        shopUpiId: billDesign.showShopUpiQr ? billDesign.shopUpiId : undefined,
        customerPhone: whatsAppPhone,
      }),
    [invoice, business, billDesign.showShopUpiQr, billDesign.shopUpiId, whatsAppPhone]
  );

  const showDynamicQr =
    billDesign.showShopUpiQr &&
    Boolean(dynamicQr) &&
    (billDesign.qrMode === 'dynamic' || billDesign.qrMode === 'both');

  const showUploadedQr =
    billDesign.showShopUpiQr &&
    Boolean(billDesign.customQrImageDataUrl) &&
    (billDesign.qrMode === 'uploaded' || billDesign.qrMode === 'both');

  const handlePrintDirect = async () => {
    setPrintStatus('');
    // If a USB or Bluetooth ESC/POS thermal printer is connected and user chose thermal format, push raw ESC/POS bytes directly!
    if (
      connectedPrinter &&
      connectedPrinter.transport !== 'browser' &&
      format !== 'a4'
    ) {
      try {
        const bytes = buildEscPosReceiptBytes({
          invoice,
          business,
          billDesign,
          paperWidth: format === 'thermal-58' ? '58mm' : '80mm',
        });
        const ok = await sendRawBytesToConnectedPrinter(bytes);
        if (ok) {
          setPrintStatus(`Printed directly to ${connectedPrinter.name} (${format.replace('thermal-', '')}mm ESC/POS).`);
          onBillPrinted?.();
          return;
        }
      } catch (err) {
        setPrintStatus(
          err instanceof Error
            ? `Direct printer error (${err.message}). Opening browser print dialog...`
            : 'Direct thermal print failed. Opening browser print dialog...'
        );
      }
    }
    onBillPrinted?.();
    triggerDirectWebPrint();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-preview-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Modal Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="invoice-preview-title" className="text-sm font-bold text-slate-900 font-mono">
              {invoice.invoiceNumber}
            </h2>
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-200/70 rounded-lg">
              {(
                [
                  ['a4', 'A4 Invoice'],
                  ['thermal-80', '80mm Thermal'],
                  ['thermal-58', '58mm Thermal'],
                ] as const
              ).map(([fmt, label]) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setFormat(fmt)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    format === fmt
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenPrinterConnect}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-semibold rounded-lg hover:border-[#1C92F1] hover:text-[#1C92F1] whitespace-nowrap"
            >
              <Usb className="w-3.5 h-3.5" />
              {connectedPrinter ? connectedPrinter.name.slice(0, 18) : 'Connect Printer'}
            </button>
            {invoice.status !== 'paid' && onMarkPaid && (
              <button
                type="button"
                onClick={() => onMarkPaid(invoice.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark Paid
              </button>
            )}
            <button
              type="button"
              onClick={() => void handlePrintDirect()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#1C92F1] text-white text-xs font-semibold rounded-lg hover:bg-[#127CD4] transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Bill Now
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice preview"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Direct WhatsApp Bill Share Strip */}
        <div className="px-5 py-2.5 bg-emerald-50/70 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <MessageCircle className="w-4 h-4 text-emerald-700 shrink-0" />
            <label htmlFor="whatsapp-bill-phone" className="text-xs font-semibold text-emerald-900 whitespace-nowrap">
              Send Bill on WhatsApp:
            </label>
            <input
              id="whatsapp-bill-phone"
              type="tel"
              value={whatsAppPhone}
              onChange={(e) => setWhatsAppPhone(e.target.value)}
              placeholder="Customer 10-digit WhatsApp No."
              className="flex-1 max-w-[210px] px-2.5 py-1 text-xs font-mono border border-emerald-300 bg-white rounded-md focus:outline-none focus:border-emerald-600"
            />
          </div>
          <a
            href={whatsAppData.url}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="send-whatsapp-bill-btn"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Send to WhatsApp
          </a>
        </div>

        {printStatus && (
          <div className="px-5 py-2 bg-[#EFF7FF] border-b border-[#BCE0FD] text-xs font-medium text-[#0B3A66]">
            {printStatus}
          </div>
        )}

        {/* Printable Bill Canvas */}
        <div className="p-6 overflow-y-auto bg-slate-100/70 flex justify-center">
          {format === 'a4' ? (
            <div className="w-full max-w-[680px]">
              <PrintableBillSheet
                id="billora-print-area"
                testId="invoice-a4-sheet"
                business={business}
                billDesign={billDesign}
                invoice={invoice}
              />
            </div>
          ) : (
            /* 80mm or 58mm Thermal POS Receipt (No forced Billora logo — logo shown only if shopkeeper added one) */
            <div
              id="billora-print-area"
              className={`bg-white border border-slate-200 p-4 font-mono text-xs text-slate-900 ${
                format === 'thermal-58' ? 'w-[240px] text-[11px]' : 'w-[320px]'
              }`}
            >
              <div className="text-center pb-3 border-b border-dashed border-slate-300 flex flex-col items-center">
                {billDesign.showLogo && billDesign.customLogoDataUrl && (
                  <div className="mb-1.5">
                    <img
                      src={billDesign.customLogoDataUrl}
                      alt={business.businessName || 'Shop Logo'}
                      data-testid="bill-custom-logo-img"
                      className="w-10 h-10 object-contain mx-auto"
                    />
                  </div>
                )}
                <p className="font-bold text-sm leading-tight">
                  {business.businessName || 'Shop Bill'}
                </p>
                {business.address && (
                  <p className="text-[10px] text-slate-600 mt-0.5">{business.address}</p>
                )}
                <p className="text-[10px] text-slate-600">
                  {business.phone ? `Ph: ${business.phone}` : ''}
                  {business.email ? ` · ${business.email}` : ''}
                </p>
                {business.gstin && (
                  <p className="text-[10px] text-slate-600">GSTIN: {business.gstin}</p>
                )}
              </div>

              <div className="py-2 border-b border-dashed border-slate-300 space-y-0.5 text-[11px]">
                <div className="flex justify-between">
                  <span>Bill: {invoice.invoiceNumber}</span>
                  <span>{invoice.date}</span>
                </div>
                <div className="flex justify-between">
                  <span className="truncate max-w-[160px]">Party: {invoice.partyName}</span>
                  <span>{invoice.paymentMode.toUpperCase()}</span>
                </div>
              </div>

              <div className="py-2 border-b border-dashed border-slate-300 space-y-2">
                {invoice.items.map((line, i) => (
                  <div key={`${line.itemId}-${i}`}>
                    <div className="font-semibold truncate">{line.name}</div>
                    <div className="flex justify-between text-[11px] text-slate-600">
                      <span>
                        {line.qty} × {formatINR(line.rate, false)} (GST {line.gstRate}%)
                      </span>
                      <span className="font-semibold text-slate-900">
                        {formatINR(line.lineTotal)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="py-2 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Taxable</span>
                  <span>{formatINR(invoice.subtotal)}</span>
                </div>
                {billDesign.showGstSummary && (
                  <div className="flex justify-between">
                    <span>Total GST</span>
                    <span>{formatINR(invoice.totalTax)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold pt-1 border-t border-slate-200">
                  <span>NET PAYABLE</span>
                  <span>{formatINR(invoice.grandTotal)}</span>
                </div>
              </div>

              {/* Dynamic Per-Bill QR on Thermal Slip */}
              {(showDynamicQr || showUploadedQr) && (
                <div
                  className="mt-2 pt-3 border-t border-dashed border-slate-300 flex flex-col items-center text-center"
                  data-testid="thermal-dynamic-qr"
                >
                  {showDynamicQr && dynamicQr ? (
                    <>
                      <p className="text-[10px] font-bold mb-1.5">
                        SCAN TO PAY {formatINR(dynamicQr.amount)}
                      </p>
                      <UpiQrSvg uri={dynamicQr.upiUri} size={format === 'thermal-58' ? 104 : 124} />
                      <p className="text-[10px] text-slate-600 mt-1">{billDesign.shopUpiId}</p>
                      <p className="text-[9px] text-slate-500">Ref: {dynamicQr.transactionRef}</p>
                    </>
                  ) : showUploadedQr && billDesign.customQrImageDataUrl ? (
                    <>
                      <p className="text-[10px] font-bold mb-1.5">SCAN SHOP PAYMENT QR</p>
                      <img
                        src={billDesign.customQrImageDataUrl}
                        alt="Custom Shop QR"
                        className="w-28 h-28 object-contain border border-slate-200 p-1"
                      />
                    </>
                  ) : null}
                </div>
              )}

              <p className="text-center text-[10px] text-slate-500 mt-3 pt-2 border-t border-dashed border-slate-300">
                {billDesign.termsText}
                <br />
                Thank you! · Billed on Billora
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

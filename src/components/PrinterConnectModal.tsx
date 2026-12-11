import React, { useState } from 'react';
import {
  Bluetooth,
  Cable,
  CheckCircle2,
  Inbox,
  Printer,
  RefreshCw,
  Unplug,
  Usb,
  X,
} from 'lucide-react';
import type { BillDesignSettings, BusinessProfile, Invoice } from '../types/borebill';
import {
  type ConnectedPrinterInfo,
  buildEscPosReceiptBytes,
  buildHardwareTestReceiptBytes,
  connectBluetoothThermalPrinter,
  connectSerialThermalPrinter,
  connectUsbThermalPrinter,
  disconnectDirectPrinter,
  isWebBluetoothSupported,
  isWebSerialPrinterSupported,
  isWebUsbSupported,
  sendRawBytesToConnectedPrinter,
  triggerCashDrawerKick,
  triggerDirectWebPrint,
  tryReconnectPairedPrinter,
} from '../utils/printer';

interface PrinterConnectModalProps {
  business: BusinessProfile;
  billDesign: BillDesignSettings;
  connectedPrinter: ConnectedPrinterInfo | null;
  sampleInvoice?: Invoice;
  onUpdateBillDesign: (next: BillDesignSettings) => void;
  onPrinterChange: (printer: ConnectedPrinterInfo | null) => void;
  onClose: () => void;
}

export function PrinterConnectModal({
  business,
  billDesign,
  connectedPrinter,
  sampleInvoice,
  onUpdateBillDesign,
  onPrinterChange,
  onClose,
}: PrinterConnectModalProps) {
  const [busy, setBusy] = useState(false);
  const [baudRate, setBaudRate] = useState<number>(9600);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const usbSupported = isWebUsbSupported();
  const serialSupported = isWebSerialPrinterSupported();
  const btSupported = isWebBluetoothSupported();

  const handleConnectUsb = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const info = await connectUsbThermalPrinter(billDesign.thermalPaperWidth);
      onPrinterChange(info);
      setMessage({
        type: 'success',
        text: `Connected to ${info.name} via Direct USB ESC/POS (${info.paperWidth}).`,
      });
    } catch (err) {
      setMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not pair USB printer. Try Serial/COM port or Direct Browser Print.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConnectSerial = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const info = await connectSerialThermalPrinter(billDesign.thermalPaperWidth, baudRate);
      onPrinterChange(info);
      setMessage({
        type: 'success',
        text: `Connected to ${info.name} via Web Serial ESC/POS (${baudRate} baud, ${info.paperWidth}).`,
      });
    } catch (err) {
      setMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Could not open Serial/COM printer port. Try USB or Direct OS Print.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConnectBluetooth = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const info = await connectBluetoothThermalPrinter(billDesign.thermalPaperWidth);
      onPrinterChange(info);
      setMessage({
        type: 'success',
        text: `Connected to ${info.name} via Bluetooth ESC/POS (${info.paperWidth}).`,
      });
    } catch (err) {
      setMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Bluetooth pairing cancelled or unavailable. You can still print via Browser / OS Print.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReconnectSaved = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const info = await tryReconnectPairedPrinter(billDesign.thermalPaperWidth, baudRate);
      if (info) {
        onPrinterChange(info);
        setMessage({
          type: 'success',
          text: `Reconnected previously paired printer: ${info.name}.`,
        });
      } else {
        setMessage({
          type: 'error',
          text: 'No previously authorized USB or Serial thermal printer found. Pair a device below.',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSelectBrowserPrinter = () => {
    onPrinterChange({
      transport: 'browser',
      name: `System / Wi-Fi Printer (${billDesign.defaultPrintFormat === 'a4' ? 'A4' : billDesign.thermalPaperWidth})`,
      paperWidth: billDesign.defaultPrintFormat === 'a4' ? 'a4' : billDesign.thermalPaperWidth,
      connectedAt: new Date().toLocaleTimeString(),
    });
    setMessage({
      type: 'success',
      text: 'Direct Browser / OS Printer mode selected. Works with any USB, Wi-Fi, LAN, or Thermal driver installed on your device.',
    });
  };

  const handleDisconnect = async () => {
    await disconnectDirectPrinter();
    onPrinterChange(null);
    setMessage({ type: 'success', text: 'Printer disconnected.' });
  };

  const handleCashDrawerKick = async () => {
    setMessage(null);
    try {
      const sent = await triggerCashDrawerKick(2);
      if (sent) {
        setMessage({
          type: 'success',
          text: 'Sent RJ11 Cash Drawer Open pulse (ESC p 0) to connected thermal printer.',
        });
      } else {
        setMessage({
          type: 'error',
          text: 'Connect a USB, Serial, or Bluetooth thermal printer first to pop the RJ11 cash drawer.',
        });
      }
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Cash drawer trigger failed.',
      });
    }
  };

  const handleTestPrint = async () => {
    setMessage(null);
    if (connectedPrinter && connectedPrinter.transport !== 'browser') {
      try {
        const bytes = sampleInvoice
          ? buildEscPosReceiptBytes({
              invoice: sampleInvoice,
              business,
              billDesign,
              paperWidth: billDesign.thermalPaperWidth,
            })
          : buildHardwareTestReceiptBytes({
              shopName: business.businessName || 'Billora Shop',
              paperWidth: billDesign.thermalPaperWidth,
              transportLabel: connectedPrinter.transport,
            });
        const sent = await sendRawBytesToConnectedPrinter(bytes);
        if (sent) {
          setMessage({
            type: 'success',
            text: `Sent ESC/POS self-test slip (${bytes.length} bytes) directly to ${connectedPrinter.name}.`,
          });
          return;
        }
      } catch (err) {
        setMessage({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Direct ESC/POS transfer failed. Falling back to browser print.',
        });
      }
    }
    triggerDirectWebPrint();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111827]/55 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="printer-manager-title"
      data-testid="printer-connect-modal"
    >
      <div className="bg-white border border-[#EAECEF] rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl billora-modal-pop">
        <div className="px-5 py-4 border-b border-[#F0F1F4] flex items-center justify-between bg-[#FAFAFB]">
          <div>
            <h2 id="printer-manager-title" className="text-base font-bold text-[#111827]">
              Thermal Printer &amp; Cash Drawer Hardware
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Connect USB, Serial/COM, Bluetooth ESC/POS thermal printers, RJ11 cash drawer, or A4 Wi-Fi printers.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close printer settings"
            onClick={onClose}
            className="p-1.5 text-[#6B7280] hover:text-[#111827]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {connectedPrinter ? (
            <div className="p-3.5 bg-[#CCF5DF]/65 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-emerald-950 truncate">
                    Connected: {connectedPrinter.name}
                  </p>
                  <p className="text-[11px] font-mono text-emerald-800 uppercase">
                    {connectedPrinter.transport} · Paper {connectedPrinter.paperWidth}
                    {connectedPrinter.baudRate ? ` · ${connectedPrinter.baudRate} bps` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 shrink-0"
              >
                <Unplug className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#F7F7F8] border border-[#EAECEF] text-xs">
              <span className="text-[#4B5563]">Previously paired a USB or Serial printer?</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReconnectSaved()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#EAECEF] font-semibold text-[#111827] hover:bg-[#EFEFF2] shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                Auto-Reconnect
              </button>
            </div>
          )}

          {message && (
            <div
              className={`p-3 text-xs rounded-xl border font-medium ${
                message.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {message.text}
            </div>
          )}

          {/* Paper Width, Baud Rate & Auto-Print Preferences */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="printer-paper-width" className="block text-xs font-medium text-[#374151] mb-1">
                Thermal Roll Width
              </label>
              <select
                id="printer-paper-width"
                value={billDesign.thermalPaperWidth}
                onChange={(e) =>
                  onUpdateBillDesign({
                    ...billDesign,
                    thermalPaperWidth: e.target.value as '80mm' | '58mm',
                  })
                }
                className="w-full px-3 py-2 text-xs border border-[#EAECEF] rounded-xl bg-white"
              >
                <option value="80mm">80 mm (3-inch)</option>
                <option value="58mm">58 mm (2-inch)</option>
              </select>
            </div>
            <div>
              <label htmlFor="printer-default-mode" className="block text-xs font-medium text-[#374151] mb-1">
                Default Print Format
              </label>
              <select
                id="printer-default-mode"
                value={billDesign.defaultPrintFormat}
                onChange={(e) =>
                  onUpdateBillDesign({
                    ...billDesign,
                    defaultPrintFormat: e.target.value as 'a4' | 'thermal',
                  })
                }
                className="w-full px-3 py-2 text-xs border border-[#EAECEF] rounded-xl bg-white"
              >
                <option value="thermal">Thermal Slip (80/58mm)</option>
                <option value="a4">A4 Full Tax Invoice</option>
              </select>
            </div>
            <div>
              <label htmlFor="printer-serial-baud" className="block text-xs font-medium text-[#374151] mb-1">
                Serial Baud Rate
              </label>
              <select
                id="printer-serial-baud"
                value={baudRate}
                onChange={(e) => setBaudRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs font-mono border border-[#EAECEF] rounded-xl bg-white"
              >
                <option value={9600}>9600 bps</option>
                <option value={19200}>19200 bps</option>
                <option value={38400}>38400 bps</option>
                <option value={115200}>115200 bps</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 p-3 bg-[#F7F7F8] border border-[#EAECEF] rounded-xl text-xs text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={billDesign.autoPrintPos}
              onChange={(e) =>
                onUpdateBillDesign({ ...billDesign, autoPrintPos: e.target.checked })
              }
              className="rounded border-slate-300 text-[#111827]"
            />
            <span>
              <strong>Auto-Print immediately</strong> after completing a Barcode POS bill
            </span>
          </label>

          {/* 4 Hardware Connection Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConnectUsb()}
              className="p-3.5 border border-[#EAECEF] rounded-xl hover:border-[#111827] hover:bg-[#FAFAFB] transition-colors flex items-start gap-3 text-left"
            >
              <div className="w-8 h-8 rounded-lg bg-[#DDD8FE] text-[#312E81] flex items-center justify-center shrink-0">
                <Usb className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#111827]">USB Thermal (WebUSB)</p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">
                  {usbSupported ? 'Epson, TVS, Rugtek, Xprinter direct' : 'Chrome/Edge desktop'}
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConnectSerial()}
              className="p-3.5 border border-[#EAECEF] rounded-xl hover:border-[#111827] hover:bg-[#FAFAFB] transition-colors flex items-start gap-3 text-left"
            >
              <div className="w-8 h-8 rounded-lg bg-[#FCE8C8] text-[#92400E] flex items-center justify-center shrink-0">
                <Cable className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#111827]">Serial / COM / BT-SPP</p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">
                  {serialSupported ? 'RS-232 / CH340 / COM thermal port' : 'Chrome/Edge desktop'}
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConnectBluetooth()}
              className="p-3.5 border border-[#EAECEF] rounded-xl hover:border-[#111827] hover:bg-[#FAFAFB] transition-colors flex items-start gap-3 text-left"
            >
              <div className="w-8 h-8 rounded-lg bg-[#D7F0FF] text-[#075985] flex items-center justify-center shrink-0">
                <Bluetooth className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#111827]">Bluetooth LE Thermal</p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">
                  {btSupported ? 'Portable 58mm / 80mm wireless' : 'Use Chrome/Android BLE'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={handleSelectBrowserPrinter}
              className="p-3.5 border border-[#EAECEF] rounded-xl hover:border-[#111827] hover:bg-[#FAFAFB] transition-colors flex items-start gap-3 text-left"
            >
              <div className="w-8 h-8 rounded-lg bg-[#CCF5DF] text-[#065F46] flex items-center justify-center shrink-0">
                <Printer className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#111827]">System / Wi-Fi / A4 Print</p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">
                  Any HP, Canon, Epson or OS driver
                </p>
              </div>
            </button>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#F0F1F4] bg-[#FAFAFB] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleTestPrint()}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#EAECEF] bg-white text-[#111827] text-xs font-semibold rounded-xl hover:bg-[#F5F5F7]"
            >
              <Printer className="w-3.5 h-3.5" />
              Self-Test Print
            </button>
            <button
              type="button"
              data-testid="open-cash-drawer-btn"
              onClick={() => void handleCashDrawerKick()}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#EAECEF] bg-white text-[#111827] text-xs font-semibold rounded-xl hover:bg-[#F5F5F7]"
            >
              <Inbox className="w-3.5 h-3.5" />
              Open Cash Drawer
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[#111827] text-white text-xs font-semibold rounded-xl hover:bg-[#374151]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

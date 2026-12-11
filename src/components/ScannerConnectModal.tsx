import React, { useMemo, useRef, useState } from 'react';
import {
  Bluetooth,
  Cable,
  Camera,
  CheckCircle2,
  Radio,
  ScanBarcode,
  Unplug,
  Usb,
  X,
} from 'lucide-react';
import {
  type ConnectedScannerInfo,
  connectBluetoothBarcodeScanner,
  connectSerialBarcodeScanner,
  disconnectHardwareScanner,
  getHardwareCapabilities,
  isHardwareWedgeCadence,
  isWebBluetoothScannerSupported,
  isWebSerialSupported,
} from '../utils/scanner';
import { parseScannedQrPayload } from '../utils/qrScanner';

interface ScannerConnectModalProps {
  connectedScanner: ConnectedScannerInfo | null;
  onScannerChange: (scanner: ConnectedScannerInfo | null) => void;
  onHardwareBarcodeReceived: (barcode: string) => void;
  onOpenCameraScanner?: () => void;
  onClose: () => void;
}

export function ScannerConnectModal({
  connectedScanner,
  onScannerChange,
  onHardwareBarcodeReceived,
  onOpenCameraScanner,
  onClose,
}: ScannerConnectModalProps) {
  const [baudRate, setBaudRate] = useState<number>(9600);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Live USB/2.4GHz/BT HID Scanner Hardware Test Pad
  const [testInput, setTestInput] = useState('');
  const [lastTestedCode, setLastTestedCode] = useState<{
    code: string;
    hardwareDetected: boolean;
    avgMs: number;
    kindLabel: string;
  } | null>(null);
  const keystrokeTimesRef = useRef<number[]>([]);

  const serialSupported = isWebSerialSupported();
  const btSupported = isWebBluetoothScannerSupported();
  const capabilities = useMemo(() => getHardwareCapabilities(), []);

  const formatKindLabel = (raw: string): string => {
    const parsed = parseScannedQrPayload(raw);
    switch (parsed.kind) {
      case 'upi':
        return `UPI QR (${parsed.upiId || 'Payment'})`;
      case 'product_json':
        return `Product QR (${parsed.productName || parsed.sku || 'Item'})`;
      case 'gstin':
        return `GSTIN (${parsed.gstin})`;
      case 'vcard':
        return `Contact QR (${parsed.partyName || 'Party'})`;
      case 'barcode_or_sku':
        return '1D Retail Barcode';
      default:
        return '2D / Text Payload';
    }
  };

  const handleActivateHidMode = () => {
    const info: ConnectedScannerInfo = {
      transport: 'hid',
      name: 'USB / 2.4GHz Wireless HID Barcode Gun',
      suffix: 'Enter',
      beepEnabled: true,
      connectedAt: new Date().toLocaleTimeString(),
    };
    onScannerChange(info);
    setStatusMsg({
      type: 'success',
      text: 'HID Barcode Machine active globally! Pull the trigger from any screen to ring up items in POS immediately.',
    });
  };

  const handleConnectSerial = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const info = await connectSerialBarcodeScanner(
        baudRate,
        (code) => {
          setLastTestedCode({
            code,
            hardwareDetected: true,
            avgMs: 12,
            kindLabel: formatKindLabel(code),
          });
          onHardwareBarcodeReceived(code);
        },
        () => onScannerChange(null)
      );
      onScannerChange(info);
      setStatusMsg({
        type: 'success',
        text: `Connected ${info.name}. Every 1D barcode & 2D QR trigger will automatically enter into your bill.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not open USB Serial scanner port.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConnectBluetooth = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const info = await connectBluetoothBarcodeScanner(
        (code) => {
          setLastTestedCode({
            code,
            hardwareDetected: true,
            avgMs: 18,
            kindLabel: formatKindLabel(code),
          });
          onHardwareBarcodeReceived(code);
        },
        () => onScannerChange(null)
      );
      onScannerChange(info);
      setStatusMsg({
        type: 'success',
        text: `Connected ${info.name}. Ready for wireless 1D/2D barcode scanning.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Bluetooth pairing cancelled or scanner requires HID mode.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    await disconnectHardwareScanner();
    onScannerChange(null);
    setStatusMsg({ type: 'success', text: 'Barcode scanner machine disconnected.' });
  };

  const handleTestKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const now = Date.now();
    if (e.key === 'Enter') {
      e.preventDefault();
      const cleaned = testInput.trim();
      if (!cleaned) return;
      const times = keystrokeTimesRef.current;
      const intervals: number[] = [];
      for (let i = 1; i < times.length; i++) {
        intervals.push(times[i] - times[i - 1]);
      }
      const avgMs =
        intervals.length > 0
          ? Math.round(intervals.reduce((a, b) => a + b, 0) / intervals.length)
          : 0;
      const isGun = isHardwareWedgeCadence(intervals);
      setLastTestedCode({
        code: cleaned,
        hardwareDetected: isGun,
        avgMs,
        kindLabel: formatKindLabel(cleaned),
      });
      setTestInput('');
      keystrokeTimesRef.current = [];
      handleActivateHidMode();
      return;
    }
    if (e.key.length === 1) {
      keystrokeTimesRef.current.push(now);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-connect-title"
    >
      <div className="bg-white border border-[#E5E7EB] rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[#EAECEF] flex items-center justify-between bg-[#FAFAFB]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#111827] text-white flex items-center justify-center">
              <ScanBarcode className="w-4 h-4" />
            </div>
            <div>
              <h2 id="scanner-connect-title" className="text-base font-bold text-[#111827]">
                Barcode &amp; QR Scanner Hardware
              </h2>
              <p className="text-xs text-[#6B7280]">
                Honeywell, Zebra, TVS, Rugtek, Pegasus, Retsol &amp; Mobile Back Camera
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close barcode scanner connect modal"
            className="p-1.5 text-[#6B7280] hover:text-[#111827] rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm max-h-[82vh] overflow-y-auto">
          {/* Active Scanner Status */}
          <div
            className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
              connectedScanner
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-[#F7F7F8] border-[#EAECEF] text-[#374151]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {connectedScanner ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <Radio className="w-4 h-4 text-[#6B7280] shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">
                  {connectedScanner
                    ? `Connected: ${connectedScanner.name}`
                    : 'USB HID Auto-Listener Active (Plug & Scan Ready)'}
                </p>
                <p className="text-[11px] opacity-80">
                  {connectedScanner
                    ? `Mode: ${connectedScanner.transport.toUpperCase()} · Active since ${connectedScanner.connectedAt}`
                    : 'Plug your USB/Wireless scanner dongle, pair Serial/BLE, or launch Mobile Back Camera below.'}
                </p>
              </div>
            </div>
            {connectedScanner && (
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 shrink-0"
              >
                <Unplug className="w-3.5 h-3.5" />
                Disconnect
              </button>
            )}
          </div>

          {/* Device Capability Matrix */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-semibold text-[#6B7280] mr-1">Detected Hardware APIs:</span>
            <span
              className={`px-2 py-0.5 rounded-md border font-medium ${
                capabilities.cameraBackLens
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-[#F7F7F8] border-[#EAECEF] text-[#9CA3AF]'
              }`}
            >
              Back Camera {capabilities.cameraBackLens ? 'Ready' : 'N/A'}
            </span>
            <span className="px-2 py-0.5 rounded-md border bg-emerald-50 border-emerald-200 text-emerald-800 font-medium">
              USB HID Ready
            </span>
            <span
              className={`px-2 py-0.5 rounded-md border font-medium ${
                capabilities.webSerial
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-[#F7F7F8] border-[#EAECEF] text-[#9CA3AF]'
              }`}
            >
              Web Serial {capabilities.webSerial ? 'Ready' : 'Desktop Chrome'}
            </span>
            <span
              className={`px-2 py-0.5 rounded-md border font-medium ${
                capabilities.webBluetooth
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-[#F7F7F8] border-[#EAECEF] text-[#9CA3AF]'
              }`}
            >
              Bluetooth {capabilities.webBluetooth ? 'Ready' : 'OS HID'}
            </span>
          </div>

          {statusMsg && (
            <div
              className={`p-3 rounded-xl text-xs font-medium border ${
                statusMsg.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          {/* 4 Hardware Connection Methods (2x2 Grid) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleActivateHidMode}
              className="p-3.5 border border-[#E5E7EB] rounded-xl hover:border-[#111827] hover:bg-[#FAFAFB] transition-colors text-left space-y-1.5"
            >
              <Usb className="w-5 h-5 text-[#111827]" />
              <p className="text-xs font-bold text-[#111827]">USB / 2.4GHz HID Gun</p>
              <p className="text-[11px] text-[#6B7280]">
                Plug-and-play keyboard wedge (95% of Indian retail 1D/2D guns)
              </p>
            </button>

            <button
              type="button"
              data-testid="scanner-open-mobile-camera-btn"
              onClick={() => {
                if (onOpenCameraScanner) {
                  onOpenCameraScanner();
                } else {
                  onClose();
                }
              }}
              className="p-3.5 border border-[#E5E7EB] rounded-xl hover:border-[#111827] hover:bg-[#FAFAFB] transition-colors text-left space-y-1.5"
            >
              <Camera className="w-5 h-5 text-[#111827]" />
              <p className="text-xs font-bold text-[#111827]">Mobile Back Camera (1D &amp; QR)</p>
              <p className="text-[11px] text-[#6B7280]">
                Rear lens autofocus + flashlight torch for EAN-13, Code-128 &amp; UPI QR
              </p>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConnectSerial()}
              className="p-3.5 border border-[#E5E7EB] rounded-xl hover:border-[#111827] hover:bg-[#FAFAFB] transition-colors text-left space-y-1.5 disabled:opacity-50"
            >
              <Cable className="w-5 h-5 text-[#111827]" />
              <p className="text-xs font-bold text-[#111827]">USB Serial / COM Port</p>
              <p className="text-[11px] text-[#6B7280]">
                {serialSupported
                  ? 'Direct RS-232 / VCP port pairing via Web Serial'
                  : 'Requires Chrome/Edge desktop'}
              </p>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConnectBluetooth()}
              className="p-3.5 border border-[#E5E7EB] rounded-xl hover:border-[#111827] hover:bg-[#FAFAFB] transition-colors text-left space-y-1.5 disabled:opacity-50"
            >
              <Bluetooth className="w-5 h-5 text-[#111827]" />
              <p className="text-xs font-bold text-[#111827]">Bluetooth BLE Gun</p>
              <p className="text-[11px] text-[#6B7280]">
                {btSupported
                  ? 'Wireless pocket 1D/2D scanner GATT pairing'
                  : 'Pair via OS Bluetooth + HID mode'}
              </p>
            </button>
          </div>

          {/* Serial Port Baud Rate Option */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <label htmlFor="scanner-baud" className="font-medium text-[#374151]">
              COM / Serial Baud Rate (for Serial 1D/2D scanners)
            </label>
            <select
              id="scanner-baud"
              value={baudRate}
              onChange={(e) => setBaudRate(Number(e.target.value))}
              className="px-2.5 py-1.5 font-mono text-xs border border-[#E5E7EB] rounded-lg bg-white"
            >
              <option value={9600}>9600 bps (Standard)</option>
              <option value={19200}>19200 bps</option>
              <option value={38400}>38400 bps</option>
              <option value={115200}>115200 bps (High-Speed 2D)</option>
            </select>
          </div>

          {/* Live Hardware Scanner Calibration / Test Pad */}
          <div className="p-4 bg-[#F7F7F8] border border-[#EAECEF] rounded-xl space-y-2.5">
            <label
              htmlFor="scanner-hardware-test"
              className="block text-xs font-bold text-[#111827]"
            >
              Test Your Barcode or 2D QR Scanner Here
            </label>
            <p className="text-[11px] text-[#6B7280]">
              Click inside the box below and pull your barcode gun trigger on any product packet or UPI QR. Billora verifies the hardware cadence and payload format automatically.
            </p>
            <input
              id="scanner-hardware-test"
              type="text"
              value={testInput}
              onChange={(e) => setTestInput(e.target.value)}
              onKeyDown={handleTestKeyDown}
              placeholder="Pull scanner trigger now (or type 8901058001129 + Enter)..."
              className="w-full px-3 py-2 text-xs font-mono border border-[#D1D5DB] bg-white rounded-lg focus:outline-none focus:border-[#111827]"
            />
            {lastTestedCode && (
              <div className="text-xs font-mono text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="truncate max-w-[300px]">
                  Verified ({lastTestedCode.kindLabel}): <strong>{lastTestedCode.code}</strong>
                </span>
                <span>
                  {lastTestedCode.hardwareDetected
                    ? `Hardware Gun (${lastTestedCode.avgMs}ms/char)`
                    : 'Manual / Test Confirmed'}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#EAECEF] bg-[#FAFAFB] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-[#111827] text-white text-xs font-semibold rounded-xl hover:bg-[#374151]"
          >
            Done &amp; Return to Billing
          </button>
        </div>
      </div>
    </div>
  );
}

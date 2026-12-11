import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  Boxes,
  Camera,
  CheckCircle2,
  FilePlus2,
  Flashlight,
  ImageUp,
  QrCode,
  RefreshCw,
  ScanLine,
  ShoppingCart,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  BusinessProfile,
  InventoryItem,
  Invoice,
  Party,
} from '../types/borebill';
import {
  calculateInvoiceTotals,
  formatINR,
  generateEan13Barcode as generateValidEan13,
} from '../utils/billing';
import {
  isRawUniqueCodeString,
  matchQrToInventory,
  parseScannedQrPayload,
  type ParsedQrPayload,
} from '../utils/qrScanner';
import { resolvePreferredBackCameraConstraints } from '../utils/scanner';

interface ScanQrModalProps {
  isOpen: boolean;
  business: BusinessProfile;
  items: InventoryItem[];
  invoiceCount: number;
  onClose: () => void;
  onSendToPos: (code: string) => void;
  onAddItem: (item: InventoryItem) => void;
  onAddParty: (party: Party) => void;
  onCreateInvoice: (invoice: Invoice) => void;
  onSetShopUpiId: (upiId: string) => void;
  onRestockItem: (itemId: string, nextQty: number) => void;
  onBarcodeScanned: () => void;
}

function createMultiFormatHints(): Map<DecodeHintType, unknown> {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.ITF,
    BarcodeFormat.QR_CODE,
    BarcodeFormat.DATA_MATRIX,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return hints;
}

async function decodeImageElementBarcodeOrQr(img: HTMLImageElement): Promise<string | null> {
  // 1. Try ZXing multi-format decoder (1D barcodes + 2D QR)
  try {
    const reader = new BrowserMultiFormatReader(createMultiFormatHints());
    const result = await reader.decodeFromImageElement(img);
    const txt = result?.getText()?.trim();
    if (txt) return txt;
  } catch {
    // Fallback to jsQR below
  }

  // 2. Fallback to jsQR for high-density QR images
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || 400) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || 400) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  const decoded = jsQR(imageData.data, width, height, {
    inversionAttempts: 'attemptBoth',
  });
  return decoded?.data ? decoded.data.trim() : null;
}

function playScanSuccessTone(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1850;
    gain.gain.value = 0.07;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
  } catch {
    // Audio blocked before gesture
  }
}

export function ScanQrModal({
  isOpen,
  business,
  items,
  invoiceCount,
  onClose,
  onSendToPos,
  onAddItem,
  onAddParty,
  onCreateInvoice,
  onSetShopUpiId,
  onRestockItem,
  onBarcodeScanned,
}: ScanQrModalProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualQrInput, setManualQrInput] = useState('');
  const [parsed, setParsed] = useState<ParsedQrPayload | null>(null);
  const [actionMessage, setActionMessage] = useState('');
  const [quickPrice, setQuickPrice] = useState('');
  const [quickItemName, setQuickItemName] = useState('');
  const [quickAmount, setQuickAmount] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeVideoTrackRef = useRef<MediaStreamTrack | null>(null);
  const lastDecodedRef = useRef<string>('');

  const handleDecodedRaw = useCallback(
    (rawValue: string) => {
      const trimmed = rawValue.trim();
      if (!trimmed) return;
      const result = parseScannedQrPayload(trimmed);
      setParsed(result);
      setActionMessage('');
      setQuickItemName(
        result.productName && !isRawUniqueCodeString(result.productName)
          ? result.productName
          : ''
      );
      setQuickPrice(result.price !== undefined ? String(result.price) : '');
      setQuickAmount(result.amount !== undefined ? String(result.amount) : '');
      onBarcodeScanned();
      playScanSuccessTone();
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(45);
        } catch {
          // Ignore vibrate restrictions
        }
      }
    },
    [onBarcodeScanned]
  );

  // Stop camera and reset state when modal closes
  useEffect(() => {
    if (!isOpen) {
      setCameraActive(false);
      setCameraError(null);
      setActionMessage('');
      setTorchOn(false);
      setTorchSupported(false);
      lastDecodedRef.current = '';
    } else {
      setFacingMode('environment');
      setCameraActive(true);
    }
  }, [isOpen]);

  // Live Mobile Back Camera + Universal 1D Barcode (ZXing) + 2D QR (ZXing + jsQR + BarcodeDetector)
  useEffect(() => {
    if (!isOpen || !cameraActive) return;

    let stream: MediaStream | null = null;
    let cancelled = false;
    let zxingStop: (() => void) | null = null;
    let timerId: number | null = null;

    const startCamera = async () => {
      setCameraError(null);
      setTorchOn(false);
      setTorchSupported(false);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Live back camera is unavailable in this browser context. Tap "Take Barcode / QR Photo" or scan with a hardware gun below.'
        );
        return;
      }

      try {
        const videoConstraints: MediaTrackConstraints =
          facingMode === 'environment'
            ? await resolvePreferredBackCameraConstraints()
            : { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } };

        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: videoConstraints,
            audio: false,
          });
        } catch {
          // Safe fallback if exact deviceId failed
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facingMode } },
            audio: false,
          });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const videoTrack = stream.getVideoTracks()[0] || null;
        activeVideoTrackRef.current = videoTrack;

        // Detect back-camera torch / continuous autofocus capabilities on mobile
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
            focusMode?: string[];
          };
          if (caps.torch) {
            setTorchSupported(true);
          }
          if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
            void videoTrack
              .applyConstraints({
                advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
              })
              .catch(() => undefined);
          }
        }

        const videoEl = videoRef.current;
        if (!videoEl) return;
        videoEl.srcObject = stream;
        await videoEl.play();

        const triggerSuccess = (code: string) => {
          const clean = code.trim();
          if (!clean || clean === lastDecodedRef.current || cancelled) return;
          lastDecodedRef.current = clean;
          setCameraActive(false);
          handleDecodedRaw(clean);
        };

        // Engine A: ZXing BrowserMultiFormatReader (decodes 1D EAN-13/UPC/Code-128 + 2D QR on iOS & Android!)
        try {
          const reader = new BrowserMultiFormatReader(createMultiFormatHints(), {
            delayBetweenScanAttempts: 160,
            delayBetweenScanSuccess: 500,
          });
          const controls = await reader.decodeFromStream(stream, videoEl, (result) => {
            if (result && !cancelled) {
              triggerSuccess(result.getText());
            }
          });
          zxingStop = () => controls.stop();
        } catch {
          // Continue with jsQR + native BarcodeDetector engines below
        }

        // Engine B: Native BarcodeDetector + jsQR fast frame assist
        const BarcodeDetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => {
              detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
            };
          }
        ).BarcodeDetector;

        const nativeDetector = BarcodeDetectorCtor
          ? new BarcodeDetectorCtor({
              formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'],
            })
          : null;

        const scanFrame = async () => {
          if (cancelled || !videoRef.current) return;
          const v = videoRef.current;

          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            if (nativeDetector) {
              try {
                const results = await nativeDetector.detect(v);
                const firstVal = results[0]?.rawValue?.trim();
                if (firstVal) {
                  triggerSuccess(firstVal);
                  return;
                }
              } catch {
                // Ignore transient frame error
              }
            }

            const canvas = canvasRef.current;
            if (canvas) {
              const targetW = Math.min(640, v.videoWidth);
              const targetH = Math.round((v.videoHeight / v.videoWidth) * targetW);
              if (canvas.width !== targetW) canvas.width = targetW;
              if (canvas.height !== targetH) canvas.height = targetH;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, targetW, targetH);
                const imgData = ctx.getImageData(0, 0, targetW, targetH);
                const qr = jsQR(imgData.data, targetW, targetH, {
                  inversionAttempts: 'dontInvert',
                });
                if (qr?.data) {
                  triggerSuccess(qr.data);
                  return;
                }
              }
            }
          }

          if (!cancelled) {
            timerId = window.setTimeout(() => {
              void scanFrame();
            }, 200);
          }
        };

        void scanFrame();
      } catch {
        setCameraError(
          'Back camera permission blocked or no camera detected. Tap "Take Barcode / QR Photo" below or enter/scan with a USB/BT gun.'
        );
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (zxingStop) {
        try {
          zxingStop();
        } catch {
          // ignore
        }
      }
      activeVideoTrackRef.current = null;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [isOpen, cameraActive, facingMode, handleDecodedRaw]);

  const handleToggleTorch = async () => {
    const track = activeVideoTrackRef.current;
    if (!track) return;
    const nextState = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextState } as MediaTrackConstraintSet],
      });
      setTorchOn(nextState);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleUploadQrImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        void decodeImageElementBarcodeOrQr(img).then((decoded) => {
          if (decoded) {
            lastDecodedRef.current = decoded;
            setCameraActive(false);
            handleDecodedRaw(decoded);
          } else {
            setCameraError(
              'Could not detect a clear Barcode or QR code in that photo. Hold the phone steady in good light and try again.'
            );
          }
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleManualParse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualQrInput.trim()) return;
    lastDecodedRef.current = manualQrInput.trim();
    setCameraActive(false);
    handleDecodedRaw(manualQrInput.trim());
    setManualQrInput('');
  };

  if (!isOpen) return null;

  const matchedItem = parsed ? matchQrToInventory(parsed, items) : null;

  const handleSaveScannedProduct = (alsoBillInPos: boolean) => {
    if (!parsed) return;
    const typedName = quickItemName.trim();
    if (!typedName) {
      setActionMessage('Please enter a Product Name first so the bill shows the product name instead of the unique QR number.');
      return;
    }
    const salePrice = Math.max(0, Number(quickPrice) || parsed.price || 0);
    const barcode =
      parsed.barcode ||
      (/^[A-Za-z0-9-]{4,32}$/.test(parsed.raw) ? parsed.raw : generateValidEan13());
    const sku = (parsed.sku || `QR-${Math.floor(1000 + Math.random() * 9000)}`).toUpperCase();

    const newItem: InventoryItem = {
      id: `item-qr-${Date.now()}`,
      ownerId: business.ownerId,
      name: typedName,
      sku,
      barcode,
      qrCode: parsed.raw,
      hsnCode: parsed.hsnCode || '9999',
      category: 'Scanned',
      unit: parsed.unit || 'PCS',
      salePrice,
      purchasePrice: parsed.purchasePrice ?? Number((salePrice * 0.78).toFixed(2)),
      mrp: salePrice,
      gstRate: business.gstVerified ? parsed.gstRate ?? 0 : 0,
      stockQty: Math.max(1, parsed.qty || 10),
      lowStockAlert: 5,
    };

    onAddItem(newItem);
    if (alsoBillInPos) {
      onSendToPos(newItem.qrCode || newItem.barcode);
      onClose();
    } else {
      setActionMessage(`Saved "${newItem.name}" (${formatINR(newItem.salePrice)}) to Items & Stock. Scanning this QR in billing will show "${newItem.name}".`);
    }
  };

  const handleSaveScannedParty = () => {
    if (!parsed) return;
    const partyName = (parsed.partyName || parsed.payeeName || parsed.gstin || 'Scanned Party').trim();
    const newParty: Party = {
      id: `party-qr-${Date.now()}`,
      ownerId: business.ownerId,
      name: partyName,
      type: parsed.kind === 'upi' ? 'supplier' : 'customer',
      phone: parsed.phone || '',
      gstin: parsed.gstin || '',
      address: parsed.address || (parsed.upiId ? `UPI: ${parsed.upiId}` : ''),
      stateCode: business.stateCode || 'Gujarat (24)',
      balance: 0,
    };
    onAddParty(newParty);
    setActionMessage(`Added "${newParty.name}" to Parties & Khata.`);
  };

  const handleRecordScannedUpiSale = () => {
    if (!parsed) return;
    const amt = Math.max(1, Number(quickAmount) || parsed.amount || 0);
    if (amt <= 0) return;

    const calc = calculateInvoiceTotals(
      [
        {
          itemId: `qr-upi-${Date.now()}`,
          name: parsed.note || `QR Payment · ${parsed.payeeName || parsed.upiId || 'Counter'}`,
          barcode: '',
          hsnCode: '',
          qty: 1,
          unit: 'PCS',
          rate: amt,
          discountPct: 0,
          gstRate: 0,
        },
      ],
      false
    );

    const inv: Invoice = {
      id: `inv-qr-${Date.now()}`,
      ownerId: business.ownerId,
      invoiceNumber: `INV-${new Date().getFullYear()}-${String(invoiceCount + 1).padStart(4, '0')}`,
      invoiceType: 'pos_receipt',
      partyId: `qr-party-${Date.now()}`,
      partyName: parsed.payeeName || parsed.upiId || 'QR Customer',
      partyGstin: '',
      placeOfSupply: business.stateCode,
      isInterState: false,
      date: new Date().toISOString().slice(0, 10),
      status: 'paid',
      paymentMode: 'upi',
      items: calc.items,
      subtotal: calc.subtotal,
      totalTax: calc.totalTax,
      cgst: calc.cgst,
      sgst: calc.sgst,
      igst: calc.igst,
      discount: 0,
      roundOff: calc.roundOff,
      grandTotal: calc.grandTotal,
      paidAmount: calc.grandTotal,
      balanceDue: 0,
      notes: parsed.upiId ? `Scanned UPI QR: ${parsed.upiId}` : 'Scanned QR entry',
    };

    onCreateInvoice(inv);
    setActionMessage(`Recorded ${inv.invoiceNumber} (${formatINR(inv.grandTotal)}) via QR scan.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111827]/65 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-qr-modal-title"
      data-testid="scan-qr-modal"
    >
      <div className="bg-white border border-[#EAECEF] rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden my-auto billora-modal-pop">
        {/* Header */}
        <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 id="scan-qr-modal-title" className="text-base font-bold tracking-tight">
                Mobile Back Camera · Barcode &amp; QR Scanner
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Scans 1D product barcodes (EAN-13 / Code-128 / UPC) &amp; 2D QR codes (UPI, Product, GSTIN) directly.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR scanner"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Live Back Camera Viewfinder */}
          {!parsed && (
            <div className="space-y-3">
              <div className="relative rounded-2xl overflow-hidden bg-[#0B0D14] border border-slate-800 aspect-[16/10] flex items-center justify-center">
                {cameraActive && !cameraError ? (
                  <>
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className="w-full h-full object-cover"
                    />
                    <canvas ref={canvasRef} className="hidden" />
                    {/* Clean Dual Barcode + QR Reticle */}
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-56 h-36 border-2 border-[#EF6820] rounded-2xl shadow-[0_0_0_9999px_rgba(11,13,20,0.45)] flex items-center justify-center">
                        <ScanLine className="w-48 h-6 text-[#EF6820]/90 animate-pulse" />
                      </div>
                    </div>
                    <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2">
                      <span className="px-2.5 py-1 rounded-full bg-black/65 text-[11px] font-semibold text-white">
                        {facingMode === 'environment' ? 'Back Camera Active' : 'Front Camera Active'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {torchSupported && (
                          <button
                            type="button"
                            onClick={() => void handleToggleTorch()}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors ${
                              torchOn
                                ? 'bg-amber-400 text-[#111827]'
                                : 'bg-black/65 text-white hover:bg-black/80'
                            }`}
                          >
                            <Flashlight className="w-3 h-3" />
                            {torchOn ? 'Flash On' : 'Flash'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 text-[#111827] text-[11px] font-bold hover:bg-white"
                        >
                          <RefreshCw className="w-3 h-3" />
                          {facingMode === 'environment' ? 'Front' : 'Back'}
                        </button>
                      </div>
                    </div>
                    <div className="absolute bottom-2.5 inset-x-3 text-center">
                      <span className="px-3 py-1 rounded-full bg-black/65 text-[11px] font-medium text-white">
                        Align product barcode or QR inside frame — auto-detects instantly
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="p-6 text-center space-y-3">
                    <Camera className="w-9 h-9 text-slate-300 mx-auto" />
                    <p className="text-xs text-slate-200 max-w-sm mx-auto leading-relaxed">
                      {cameraError || 'Back camera paused. Tap Start Back Camera or capture a photo.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        lastDecodedRef.current = '';
                        setFacingMode('environment');
                        setCameraError(null);
                        setCameraActive(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#111827] hover:bg-slate-100 text-xs font-bold"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Start Back Camera
                    </button>
                  </div>
                )}
              </div>

              {/* Mobile Native Back Camera Capture + Hardware / Direct Payload Input */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleUploadQrImage}
                  className="hidden"
                  data-testid="qr-image-upload-input"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#EAECEF] bg-[#F7F7F8] hover:bg-[#EFEFF2] text-[#111827] text-xs font-semibold transition-colors"
                >
                  <ImageUp className="w-4 h-4 shrink-0" />
                  Take / Upload Barcode or QR Photo
                </button>

                <form onSubmit={handleManualParse} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={manualQrInput}
                    onChange={(e) => setManualQrInput(e.target.value)}
                    placeholder="Scan 1D/2D gun or paste barcode/QR"
                    data-testid="qr-manual-payload-input"
                    className="flex-1 min-w-0 px-3 py-2.5 text-xs font-mono border border-[#EAECEF] rounded-xl focus:outline-none focus:border-[#111827]"
                  />
                  <button
                    type="submit"
                    data-testid="qr-manual-parse-btn"
                    className="px-3.5 py-2.5 rounded-xl bg-[#111827] hover:bg-[#374151] text-white text-xs font-semibold shrink-0 transition-colors"
                  >
                    Decode
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Decoded Barcode / QR Result & Smart 1-Tap Counter Actions */}
          {parsed && (
            <div data-testid="qr-decoded-result" className="space-y-4">
              <div className="rounded-2xl bg-[#F7F7F8] border border-[#EAECEF] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    {parsed.kind === 'upi'
                      ? 'UPI Payment QR Detected'
                      : parsed.kind === 'product_json'
                        ? 'Product QR Detected'
                        : parsed.kind === 'vcard'
                          ? 'Contact / Customer QR Detected'
                          : parsed.kind === 'gstin'
                            ? 'Indian GSTIN QR Detected'
                            : matchedItem
                              ? 'Matched Inventory Product'
                              : 'Product Barcode / QR Decoded'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      lastDecodedRef.current = '';
                      setParsed(null);
                      setActionMessage('');
                      setCameraActive(true);
                    }}
                    className="text-xs font-semibold text-[#5643E8] hover:underline"
                  >
                    Scan Another
                  </button>
                </div>

                <p className="text-xs font-mono text-slate-600 break-all bg-white border border-[#EAECEF] rounded-xl px-3 py-2">
                  {parsed.raw}
                </p>

                {parsed.kind === 'upi' && (
                  <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                    <div className="bg-white rounded-xl border border-[#EAECEF] p-2.5">
                      <span className="text-[11px] text-slate-500 block">UPI ID</span>
                      <span className="font-mono font-bold text-[#111827]">{parsed.upiId}</span>
                    </div>
                    <div className="bg-white rounded-xl border border-[#EAECEF] p-2.5">
                      <span className="text-[11px] text-slate-500 block">Name</span>
                      <span className="font-bold text-[#111827]">{parsed.payeeName || '—'}</span>
                    </div>
                  </div>
                )}

                {matchedItem && (
                  <div className="rounded-xl bg-[#CCF5DF] p-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[#064E3B]">{matchedItem.name}</p>
                      <p className="text-xs font-mono text-[#065F46]">
                        {formatINR(matchedItem.salePrice)} · Stock: {matchedItem.stockQty} {matchedItem.unit} · SKU {matchedItem.sku}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        data-testid="qr-add-to-pos-btn"
                        onClick={() => {
                          onSendToPos(matchedItem.qrCode || matchedItem.barcode);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#111827] hover:bg-[#374151] text-white text-xs font-semibold"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        Bill in POS
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onRestockItem(matchedItem.id, matchedItem.stockQty + 1);
                          setActionMessage(`Restocked "${matchedItem.name}" (+1 ${matchedItem.unit}).`);
                        }}
                        className="px-2.5 py-2 rounded-xl bg-white text-[#065F46] text-xs font-bold hover:bg-emerald-50"
                      >
                        +1 Stock
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {actionMessage && (
                <div
                  data-testid="qr-action-notice"
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{actionMessage}</span>
                </div>
              )}

              {/* Actions for UPI QR */}
              {parsed.kind === 'upi' && parsed.upiId && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <label htmlFor="qr-upi-amount" className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                      Amount (₹) for Entry:
                    </label>
                    <input
                      id="qr-upi-amount"
                      type="number"
                      min={1}
                      step="0.01"
                      value={quickAmount}
                      onChange={(e) => setQuickAmount(e.target.value)}
                      placeholder="e.g. 500"
                      className="w-32 px-3 py-1.5 text-sm font-mono border border-[#EAECEF] rounded-xl"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      data-testid="qr-set-shop-upi-btn"
                      onClick={() => {
                        onSetShopUpiId(parsed.upiId!);
                        setActionMessage(`Saved ${parsed.upiId} as your Shop Bill Payment QR.`);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#111827] hover:bg-[#374151] text-white text-xs font-semibold"
                    >
                      <Wallet className="w-3.5 h-3.5 shrink-0" />
                      Set as My Shop QR
                    </button>
                    <button
                      type="button"
                      data-testid="qr-record-upi-sale-btn"
                      onClick={handleRecordScannedUpiSale}
                      disabled={!Number(quickAmount) && !parsed.amount}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#EF6820] hover:bg-[#D95914] disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
                      Record Paid Entry
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveScannedParty}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-[#EAECEF] bg-white hover:bg-[#F7F7F8] text-[#111827] text-xs font-semibold"
                    >
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      Save as Party
                    </button>
                  </div>
                </div>
              )}

              {/* Actions for New Product Barcode / QR */}
              {!matchedItem &&
                (parsed.kind === 'product_json' ||
                  parsed.kind === 'barcode_or_sku' ||
                  parsed.kind === 'text') && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label htmlFor="qr-prod-name" className="block text-xs font-semibold text-slate-700 mb-1">
                          Product Name
                        </label>
                        <input
                          id="qr-prod-name"
                          type="text"
                          value={quickItemName}
                          onChange={(e) => setQuickItemName(e.target.value)}
                          placeholder="Enter item name"
                          className="w-full px-3 py-2 text-xs border border-[#EAECEF] rounded-xl"
                        />
                      </div>
                      <div>
                        <label htmlFor="qr-prod-price" className="block text-xs font-semibold text-slate-700 mb-1">
                          Selling Price (₹)
                        </label>
                        <input
                          id="qr-prod-price"
                          type="number"
                          min={0}
                          step="0.01"
                          value={quickPrice}
                          onChange={(e) => setQuickPrice(e.target.value)}
                          placeholder="e.g. 250"
                          className="w-full px-3 py-2 text-xs font-mono border border-[#EAECEF] rounded-xl"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        data-testid="qr-save-and-bill-btn"
                        onClick={() => handleSaveScannedProduct(true)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#111827] hover:bg-[#374151] text-white text-xs font-semibold"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        Save &amp; Bill in POS
                      </button>
                      <button
                        type="button"
                        data-testid="qr-save-stock-btn"
                        onClick={() => handleSaveScannedProduct(false)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#EAECEF] bg-[#F7F7F8] hover:bg-[#EFEFF2] text-[#111827] text-xs font-semibold"
                      >
                        <Boxes className="w-3.5 h-3.5" />
                        Save to Stock Only
                      </button>
                    </div>
                  </div>
                )}

              {/* Actions for vCard / GSTIN QR */}
              {(parsed.kind === 'vcard' || parsed.kind === 'gstin') && (
                <button
                  type="button"
                  data-testid="qr-save-party-btn"
                  onClick={handleSaveScannedParty}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#111827] hover:bg-[#374151] text-white text-xs font-semibold"
                >
                  <Users className="w-4 h-4" />
                  Save {parsed.partyName || parsed.gstin} to Parties &amp; Khata
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

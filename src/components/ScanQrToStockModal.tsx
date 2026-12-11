import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  Boxes,
  Camera,
  CheckCircle2,
  Flashlight,
  ImageUp,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  SwitchCamera,
  X,
} from 'lucide-react';
import type { BusinessProfile, InventoryItem, StockAdjustmentLog } from '../types/borebill';
import {
  findItemByBarcode,
  formatINR,
  generateEan13Barcode,
} from '../utils/billing';
import {
  isRawUniqueCodeString,
  matchQrToInventory,
  parseScannedQrPayload,
} from '../utils/qrScanner';
import { parsePriceAndProductInput } from '../utils/priceTagParser';
import { resolvePreferredBackCameraConstraints } from '../utils/scanner';

interface ScanQrToStockModalProps {
  isOpen: boolean;
  business: BusinessProfile;
  items: InventoryItem[];
  lastHardwareScan?: { code: string; seq: number } | null;
  onClose: () => void;
  onAddItem: (item: InventoryItem) => void;
  onEditItem: (item: InventoryItem) => void;
  onUpdateStock: (
    itemId: string,
    newQty: number,
    reason?: StockAdjustmentLog['reason']
  ) => void;
}

function createStockScannerHints(): Map<DecodeHintType, unknown> {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.QR_CODE,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.ITF,
    BarcodeFormat.DATA_MATRIX,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return hints;
}

async function decodeImageQrOrBarcode(img: HTMLImageElement): Promise<string | null> {
  try {
    const reader = new BrowserMultiFormatReader(createStockScannerHints());
    const result = await reader.decodeFromImageElement(img);
    const txt = result?.getText()?.trim();
    if (txt) return txt;
  } catch {
    // Fallback to jsQR
  }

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
  const decoded = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
  return decoded?.data ? decoded.data.trim() : null;
}

function playConfirmBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1720;
    gain.gain.value = 0.07;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
  } catch {
    // ignore audio restrictions
  }
}

export function ScanQrToStockModal({
  isOpen,
  business,
  items,
  lastHardwareScan,
  onClose,
  onAddItem,
  onEditItem,
  onUpdateStock,
}: ScanQrToStockModalProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [manualScanInput, setManualScanInput] = useState('');
  const [scannedQrCode, setScannedQrCode] = useState('');
  const [matchedExisting, setMatchedExisting] = useState<InventoryItem | null>(null);

  // Product details form
  const [productName, setProductName] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [stockQty, setStockQty] = useState('10');
  const [addMoreQty, setAddMoreQty] = useState('10');
  const [unit, setUnit] = useState('PCS');
  const [category, setCategory] = useState('General');
  const [gstRate, setGstRate] = useState(0);
  const [formError, setFormError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const activeTrackRef = useRef<MediaStreamTrack | null>(null);
  const lastDecodedRef = useRef<string>('');
  const lastSeqRef = useRef<number>(lastHardwareScan?.seq || 0);

  const applyScannedCode = useCallback(
    (rawValue: string) => {
      const cleaned = rawValue.trim();
      if (!cleaned) return;
      setScannedQrCode(cleaned);
      setCameraActive(false);
      setFormError('');
      setSavedNotice('');
      playConfirmBeep();

      // Check if this exact QR or barcode is already saved in stock
      const parsedQr = parseScannedQrPayload(cleaned);
      const existing =
        findItemByBarcode(items, cleaned) || matchQrToInventory(parsedQr, items);

      if (existing) {
        setMatchedExisting(existing);
        setProductName(existing.name);
        setSalePrice(String(existing.salePrice));
        setPurchasePrice(String(existing.purchasePrice));
        setStockQty(String(existing.stockQty));
        setAddMoreQty('10');
        setUnit(existing.unit);
        setCategory(existing.category);
        setGstRate(existing.gstRate);
        return;
      }

      setMatchedExisting(null);
      // Only pre-fill Product Name if the QR explicitly contained a real human product name —
      // NEVER put a raw unique number/code/URL into Product Name!
      const parsedPrice = parsePriceAndProductInput(cleaned);
      const suggestedName =
        parsedQr.productName && !isRawUniqueCodeString(parsedQr.productName)
          ? parsedQr.productName
          : parsedPrice.productName && !isRawUniqueCodeString(parsedPrice.productName)
            ? parsedPrice.productName
            : '';
      const suggestedPrice = parsedQr.price ?? parsedPrice.price;

      setProductName(suggestedName);
      setSalePrice(suggestedPrice && suggestedPrice > 0 ? String(suggestedPrice) : '');
      setPurchasePrice('');
      setStockQty('10');
      setUnit(parsedQr.unit || parsedPrice.unit || 'PCS');
      setCategory('General');
      setGstRate(business.gstVerified ? parsedQr.gstRate ?? 0 : 0);

      window.setTimeout(() => {
        nameInputRef.current?.focus();
      }, 60);
    },
    [business.gstVerified, items]
  );

  // Reset state whenever modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      setCameraActive(false);
      setCameraError(null);
      setTorchOn(false);
      setTorchSupported(false);
      setScannedQrCode('');
      setMatchedExisting(null);
      setManualScanInput('');
      setFormError('');
      setSavedNotice('');
      lastDecodedRef.current = '';
    } else {
      setFacingMode('environment');
      setCameraActive(true);
      lastSeqRef.current = lastHardwareScan?.seq || 0;
    }
  }, [isOpen]);

  // Listen to USB/Bluetooth hardware scanner while modal is open
  useEffect(() => {
    if (!isOpen || !lastHardwareScan || lastHardwareScan.seq === lastSeqRef.current) return;
    lastSeqRef.current = lastHardwareScan.seq;
    applyScannedCode(lastHardwareScan.code);
  }, [isOpen, lastHardwareScan, applyScannedCode]);

  // Live Mobile Back Camera QR + Barcode Scanner
  useEffect(() => {
    if (!isOpen || !cameraActive || scannedQrCode) return;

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
          'Live back camera is unavailable here. Use "Take / Upload QR Photo" or scan/type the product QR code below.'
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
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facingMode } },
            audio: false,
          });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const track = stream.getVideoTracks()[0] || null;
        activeTrackRef.current = track;

        if (track && typeof track.getCapabilities === 'function') {
          const caps = track.getCapabilities() as MediaTrackCapabilities & {
            torch?: boolean;
            focusMode?: string[];
          };
          if (caps.torch) setTorchSupported(true);
          if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
            void track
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
          applyScannedCode(clean);
        };

        try {
          const reader = new BrowserMultiFormatReader(createStockScannerHints(), {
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
          // continue with jsQR + BarcodeDetector
        }

        const BarcodeDetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => {
              detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
            };
          }
        ).BarcodeDetector;

        const nativeDetector = BarcodeDetectorCtor
          ? new BarcodeDetectorCtor({
              formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e'],
            })
          : null;

        const scanFrame = async () => {
          if (cancelled || !videoRef.current) return;
          const v = videoRef.current;

          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            if (nativeDetector) {
              try {
                const results = await nativeDetector.detect(v);
                const first = results[0]?.rawValue?.trim();
                if (first) {
                  triggerSuccess(first);
                  return;
                }
              } catch {
                // ignore transient frame error
              }
            }

            const canvas = canvasRef.current;
            if (canvas) {
              const w = Math.min(640, v.videoWidth);
              const h = Math.round((v.videoHeight / v.videoWidth) * w);
              if (canvas.width !== w) canvas.width = w;
              if (canvas.height !== h) canvas.height = h;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, w, h);
                const imgData = ctx.getImageData(0, 0, w, h);
                const qr = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
                if (qr?.data) {
                  triggerSuccess(qr.data);
                  return;
                }
              }
            }
          }

          if (!cancelled) {
            timerId = window.setTimeout(() => void scanFrame(), 200);
          }
        };

        void scanFrame();
      } catch {
        if (!cancelled) {
          setCameraError(
            'Back camera permission declined or unavailable. Take a QR photo or scan/enter the unique product QR code below.'
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      try {
        zxingStop?.();
      } catch {
        // ignore
      }
      activeTrackRef.current = null;
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [isOpen, cameraActive, facingMode, scannedQrCode, applyScannedCode]);

  const handleToggleTorch = async () => {
    const track = activeTrackRef.current;
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleUploadQrPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        void decodeImageQrOrBarcode(img).then((decoded) => {
          if (decoded) {
            lastDecodedRef.current = decoded;
            applyScannedCode(decoded);
          } else {
            setCameraError(
              'No QR or barcode detected in that photo. Hold closer in good lighting and try again.'
            );
          }
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleManualScanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualScanInput.trim()) return;
    lastDecodedRef.current = manualScanInput.trim();
    applyScannedCode(manualScanInput.trim());
    setManualScanInput('');
  };

  const resetForNextScan = () => {
    lastDecodedRef.current = '';
    setScannedQrCode('');
    setMatchedExisting(null);
    setProductName('');
    setSalePrice('');
    setPurchasePrice('');
    setStockQty('10');
    setFormError('');
    setCameraActive(true);
  };

  const saveProduct = (scanNext: boolean) => {
    setFormError('');
    const cleanName = productName.trim();
    if (!cleanName) {
      setFormError('Please give this product a clear Product Name (so it shows on bills instead of the unique QR number).');
      nameInputRef.current?.focus();
      return;
    }
    const numericSale = Number(salePrice);
    if (!Number.isFinite(numericSale) || numericSale <= 0) {
      setFormError('Enter a valid Sale Price greater than ₹0.');
      return;
    }

    const numericPurchase = Number(purchasePrice);
    const cleanPurchase =
      purchasePrice.trim() !== '' && Number.isFinite(numericPurchase) && numericPurchase >= 0
        ? numericPurchase
        : Number((numericSale * 0.8).toFixed(2));
    const parsedQr = parseScannedQrPayload(scannedQrCode);
    const barcodeValue =
      parsedQr.barcode ||
      (/^[A-Za-z0-9-]{4,32}$/.test(scannedQrCode) ? scannedQrCode : generateEan13Barcode());

    if (matchedExisting) {
      const addedQty = Math.max(0, Number(addMoreQty) || 0);
      const updatedItem: InventoryItem = {
        ...matchedExisting,
        name: cleanName,
        qrCode: scannedQrCode,
        salePrice: numericSale,
        purchasePrice: cleanPurchase,
        mrp: Math.max(matchedExisting.mrp, numericSale),
        unit,
        category: category.trim() || 'General',
        gstRate: business.gstVerified ? gstRate : 0,
        stockQty: matchedExisting.stockQty + addedQty,
      };
      onEditItem(updatedItem);
      if (addedQty > 0) {
        onUpdateStock(matchedExisting.id, updatedItem.stockQty, 'Purchase In');
      }
      setSavedNotice(
        `Updated "${updatedItem.name}" (+${addedQty} ${updatedItem.unit}). Scanning this QR while billing will show "${updatedItem.name}".`
      );
    } else {
      const newItem: InventoryItem = {
        id: `item-qr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        ownerId: business.ownerId,
        name: cleanName,
        sku: (parsedQr.sku || `QR-${Math.floor(1000 + Math.random() * 9000)}`).toUpperCase(),
        barcode: barcodeValue,
        qrCode: scannedQrCode,
        hsnCode: parsedQr.hsnCode || '2106',
        category: category.trim() || 'General',
        unit,
        salePrice: numericSale,
        purchasePrice: cleanPurchase,
        mrp: numericSale,
        gstRate: business.gstVerified ? gstRate : 0,
        stockQty: Math.max(0, Number(stockQty) || 0),
        lowStockAlert: 5,
      };
      onAddItem(newItem);
      setSavedNotice(
        `Saved "${newItem.name}" (${newItem.stockQty} ${newItem.unit} @ ${formatINR(newItem.salePrice)}) to Stock! Scanning this same QR while making a bill will show "${newItem.name}".`
      );
    }

    if (scanNext) {
      resetForNextScan();
    } else {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111827]/65 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-qr-stock-title"
      data-testid="scan-qr-to-stock-modal"
    >
      <div className="bg-white border border-[#EAECEF] rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden my-auto billora-modal-pop">
        {/* Header */}
        <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 id="scan-qr-stock-title" className="text-base font-bold tracking-tight">
                Scan Product QR &amp; Add to Stock
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Scan any product QR/barcode and give it a Product Name. While making a bill, scanning it will show the Product Name — not the unique number.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scan QR to stock modal"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {savedNotice && (
            <div
              data-testid="stock-qr-saved-notice"
              className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{savedNotice}</span>
            </div>
          )}

          {/* Step 1: Scan QR via Mobile Back Camera, Photo, or Hardware Gun */}
          {!scannedQrCode ? (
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
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-56 h-36 border-2 border-[#1C92F1] rounded-2xl shadow-[0_0_0_9999px_rgba(11,13,20,0.45)] flex items-center justify-center">
                        <ScanLine className="w-48 h-6 text-[#1C92F1] animate-pulse" />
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
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              torchOn ? 'bg-amber-400 text-[#111827]' : 'bg-black/65 text-white'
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/95 text-[#111827] text-[11px] font-bold"
                        >
                          <SwitchCamera className="w-3 h-3" />
                          {facingMode === 'environment' ? 'Front' : 'Back'}
                        </button>
                      </div>
                    </div>
                    <div className="absolute bottom-2.5 inset-x-3 text-center">
                      <span className="px-3 py-1 rounded-full bg-black/65 text-[11px] font-medium text-white">
                        Point back camera at product QR or barcode to link it to stock
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="p-6 text-center space-y-3">
                    <Camera className="w-9 h-9 text-slate-300 mx-auto" />
                    <p className="text-xs text-slate-200 max-w-sm mx-auto leading-relaxed">
                      {cameraError || 'Tap Start Back Camera or scan/enter a product QR code below.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setFacingMode('environment');
                        setCameraError(null);
                        setCameraActive(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#111827] text-xs font-bold hover:bg-slate-100"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Start Back Camera
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleUploadQrPhoto}
                  className="hidden"
                  data-testid="stock-qr-photo-input"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#EAECEF] bg-[#F7F7F8] hover:bg-[#EFEFF2] text-[#111827] text-xs font-semibold"
                >
                  <ImageUp className="w-4 h-4 shrink-0" />
                  Take / Upload QR Photo
                </button>

                <form onSubmit={handleManualScanSubmit} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={manualScanInput}
                    onChange={(e) => setManualScanInput(e.target.value)}
                    placeholder="Scan with gun or enter QR code"
                    data-testid="stock-qr-manual-input"
                    aria-label="Scan or enter product QR code"
                    className="flex-1 min-w-0 px-3 py-2.5 text-xs font-mono border border-[#EAECEF] rounded-xl focus:outline-none focus:border-[#111827]"
                  />
                  <button
                    type="submit"
                    data-testid="stock-qr-capture-btn"
                    className="px-3.5 py-2.5 rounded-xl bg-[#111827] hover:bg-[#374151] text-white text-xs font-semibold shrink-0"
                  >
                    Use QR
                  </button>
                </form>
              </div>
            </div>
          ) : (
            /* Step 2: Give Scanned QR a Product Name, Price & Opening Stock */
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveProduct(false);
              }}
              className="space-y-4"
            >
              {/* Linked QR Code Reference Pill */}
              <div
                data-testid="stock-qr-linked-badge"
                className={`rounded-xl border p-3.5 space-y-1.5 ${
                  matchedExisting
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-[#F3F1FF] border-[#DDD6FE]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#111827]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    {matchedExisting
                      ? `Already Linked in Stock: ${matchedExisting.name}`
                      : 'Product QR Scanned & Linked'}
                  </span>
                  <button
                    type="button"
                    onClick={resetForNextScan}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#5643E8] hover:underline"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Rescan QR
                  </button>
                </div>
                <p className="text-[11px] font-mono text-slate-600 bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5 break-all">
                  Unique QR Code: <strong className="text-slate-900">{scannedQrCode}</strong>
                </p>
                <p className="text-[11px] text-slate-600">
                  When you scan this QR while making a bill, Billora will automatically print and display your{' '}
                  <strong className="text-[#111827]">Product Name</strong> below instead of this unique code.
                </p>
              </div>

              {formError && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="stock-qr-product-name"
                    className="block text-xs font-semibold text-slate-800 mb-1"
                  >
                    Give Product a Name (Shown on Bills) *
                  </label>
                  <input
                    ref={nameInputRef}
                    id="stock-qr-product-name"
                    data-testid="stock-qr-product-name"
                    type="text"
                    required
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="e.g. Tata Tea Gold 500g / Amul Butter 500g"
                    className="w-full px-3.5 py-2.5 text-sm font-medium border border-slate-300 rounded-xl focus:outline-none focus:border-[#111827]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="stock-qr-sale-price"
                    className="block text-xs font-semibold text-slate-800 mb-1"
                  >
                    Selling Price (₹) *
                  </label>
                  <input
                    id="stock-qr-sale-price"
                    data-testid="stock-qr-sale-price"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    placeholder="e.g. 285"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-[#111827]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="stock-qr-qty"
                    className="block text-xs font-semibold text-slate-800 mb-1"
                  >
                    {matchedExisting
                      ? `Add More Stock (Current: ${matchedExisting.stockQty} ${matchedExisting.unit})`
                      : 'Opening Stock Qty'}
                  </label>
                  <input
                    id="stock-qr-qty"
                    data-testid="stock-qr-qty"
                    type="number"
                    min="0"
                    step="1"
                    value={matchedExisting ? addMoreQty : stockQty}
                    onChange={(e) =>
                      matchedExisting
                        ? setAddMoreQty(e.target.value)
                        : setStockQty(e.target.value)
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl focus:outline-none focus:border-[#111827]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="stock-qr-purchase-price"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Purchase Price (₹, optional)
                  </label>
                  <input
                    id="stock-qr-purchase-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={purchasePrice}
                    onChange={(e) => setPurchasePrice(e.target.value)}
                    placeholder="Auto-est. if blank"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="stock-qr-unit" className="block text-xs font-medium text-slate-700 mb-1">
                      Unit
                    </label>
                    <select
                      id="stock-qr-unit"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-xl bg-white"
                    >
                      {['PCS', 'PKT', 'BAG', 'KG', 'LTR', 'BTL', 'BOX', 'STR'].map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="stock-qr-gst" className="block text-xs font-medium text-slate-700 mb-1">
                      GST %
                    </label>
                    <select
                      id="stock-qr-gst"
                      value={business.gstVerified ? gstRate : 0}
                      disabled={!business.gstVerified}
                      onChange={(e) => setGstRate(Number(e.target.value))}
                      className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-xl bg-white disabled:bg-slate-50 disabled:text-slate-400"
                    >
                      {[0, 5, 12, 18, 28].map((r) => (
                        <option key={r} value={r}>
                          {r}%
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  data-testid="stock-qr-save-next-btn"
                  onClick={() => saveProduct(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#EAECEF] bg-[#F7F7F8] hover:bg-[#EFEFF2] text-[#111827] text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save &amp; Scan Next QR
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-testid="stock-qr-save-btn"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#5643E8] hover:bg-[#4C3CCE] text-white text-xs font-semibold"
                  >
                    <Boxes className="w-3.5 h-3.5" />
                    {matchedExisting ? 'Update Name & Stock' : 'Save Product to Stock'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
